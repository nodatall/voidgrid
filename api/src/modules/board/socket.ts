import type { Server as HttpServer } from "node:http";

import { ProjectRole } from "@prisma/client";
import { Server as SocketServer, type Socket } from "socket.io";

import { HttpError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { SESSION_COOKIE_NAME } from "../auth/config.js";
import {
  clearBoardSocketServer,
  getProjectRoom,
  registerBoardSocketServer
} from "./events/broker.js";
import {
  type AuthSession,
  resolveSessionToken
} from "../auth/session.js";

type ProjectMemberUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: Date;
};

type ProjectJoinPayload = {
  projectId: string;
};

type ProjectJoinAck = {
  ok: boolean;
  error?: string;
};

type HydratedBoardPayload = {
  project: {
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    role: ProjectRole;
    memberCount: number;
    createdAt: string;
  };
  members: Array<{
    id: string;
    name: string;
    email: string;
    avatarColor: string;
    role: ProjectRole;
    createdAt: string;
  }>;
  columns: Array<{
    id: string;
    projectId: string;
    name: string;
    accentColor: string;
    orderKey: string;
    createdAt: string;
    updatedAt: string;
  }>;
  tasks: Array<{
    id: string;
    projectId: string;
    columnId: string;
    createdById: string;
    title: string;
    description: string | null;
    dueDate: string | null;
    isCompleted: boolean;
    orderKey: string;
    createdAt: string;
    updatedAt: string;
    labels: Array<{
      id: string;
      text: string;
      color: string;
      createdAt: string;
    }>;
    assigneeIds: string[];
    subtaskCount: number;
    completedSubtaskCount: number;
    subtasks: Array<{
      id: string;
      title: string;
      isCompleted: boolean;
      orderKey: string;
      createdAt: string;
      updatedAt: string;
    }>;
  }>;
};

type BoardSocketData = {
  auth: AuthSession;
};

function parseCookieHeader(cookieHeader: string | undefined) {
  if (!cookieHeader) {
    return {};
  }

  return cookieHeader
    .split(";")
    .map((segment) => segment.trim())
    .filter(Boolean)
    .reduce<Record<string, string>>((cookies, segment) => {
      const separatorIndex = segment.indexOf("=");

      if (separatorIndex === -1) {
        return cookies;
      }

      const key = segment.slice(0, separatorIndex).trim();
      const value = segment.slice(separatorIndex + 1).trim();

      cookies[key] = decodeURIComponent(value);

      return cookies;
    }, {});
}

function serializeMember(member: {
  role: ProjectRole;
  user: ProjectMemberUser;
}) {
  return {
    id: member.user.id,
    name: member.user.name,
    email: member.user.email,
    avatarColor: member.user.avatarColor,
    role: member.role,
    createdAt: member.user.createdAt.toISOString()
  };
}

function serializeColumn(column: {
  id: string;
  projectId: string;
  name: string;
  accentColor: string;
  orderKey: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: column.id,
    projectId: column.projectId,
    name: column.name,
    accentColor: column.accentColor,
    orderKey: column.orderKey,
    createdAt: column.createdAt.toISOString(),
    updatedAt: column.updatedAt.toISOString()
  };
}

function serializeTask(task: {
  id: string;
  projectId: string;
  columnId: string;
  createdById: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  isCompleted: boolean;
  orderKey: string;
  createdAt: Date;
  updatedAt: Date;
  labels: Array<{
    id: string;
    text: string;
    color: string;
    createdAt: Date;
  }>;
  assigneeLinks: Array<{
    userId: string;
  }>;
  subtasks: Array<{
    id: string;
    title: string;
    isCompleted: boolean;
    orderKey: string;
    createdAt: Date;
    updatedAt: Date;
  }>;
}) {
  return {
    id: task.id,
    projectId: task.projectId,
    columnId: task.columnId,
    createdById: task.createdById,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
    isCompleted: task.isCompleted,
    orderKey: task.orderKey,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    labels: task.labels.map((label) => ({
      id: label.id,
      text: label.text,
      color: label.color,
      createdAt: label.createdAt.toISOString()
    })),
    assigneeIds: task.assigneeLinks.map((assignee) => assignee.userId),
    subtaskCount: task.subtasks.length,
    completedSubtaskCount: task.subtasks.filter((subtask) => subtask.isCompleted)
      .length,
    subtasks: task.subtasks.map((subtask) => ({
      id: subtask.id,
      title: subtask.title,
      isCompleted: subtask.isCompleted,
      orderKey: subtask.orderKey,
      createdAt: subtask.createdAt.toISOString(),
      updatedAt: subtask.updatedAt.toISOString()
    }))
  };
}

async function getBoardSnapshot(
  projectId: string,
  userId: string
): Promise<HydratedBoardPayload> {
  const [project, membership, members, columns, tasks] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId }
    }),
    prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId,
          userId
        }
      }
    }),
    prisma.projectMember.findMany({
      where: { projectId },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarColor: true,
            createdAt: true
          }
        }
      }
    }),
    prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    }),
    prisma.task.findMany({
      where: { projectId },
      orderBy: [{ columnId: "asc" }, { orderKey: "asc" }],
      include: {
        labels: { orderBy: { createdAt: "asc" } },
        assigneeLinks: { orderBy: { assignedAt: "asc" } },
        subtasks: { orderBy: { orderKey: "asc" } }
      }
    })
  ]);

  if (!project) {
    throw new HttpError(404, "PROJECT_NOT_FOUND", "Project not found.");
  }

  if (!membership) {
    throw new HttpError(403, "FORBIDDEN", "Project access is not allowed.");
  }

  return {
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      ownerId: project.ownerId,
      role: membership.role,
      memberCount: members.length,
      createdAt: project.createdAt.toISOString()
    },
    members: members.map(serializeMember),
    columns: columns.map(serializeColumn),
    tasks: tasks.map(serializeTask)
  };
}

async function authenticateSocket(socket: Socket) {
  const cookies = parseCookieHeader(socket.handshake.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME] ?? null;
  const auth = await resolveSessionToken(token);

  if (!auth) {
    throw new Error("UNAUTHORIZED");
  }

  return auth;
}

async function handleProjectJoin(
  socket: Socket,
  payload: ProjectJoinPayload,
  ack?: (result: ProjectJoinAck) => void
) {
  try {
    const auth = (socket.data as BoardSocketData).auth;
    const snapshot = await getBoardSnapshot(payload.projectId, auth.user.id);

    await socket.join(getProjectRoom(payload.projectId));
    socket.emit("project:hydrated", snapshot);
    ack?.({ ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      ack?.({
        ok: false,
        error: error.code
      });

      return;
    }

    ack?.({
      ok: false,
      error: "INTERNAL_SERVER_ERROR"
    });
  }
}

export function attachBoardSocketServer(server: HttpServer) {
  const io = new SocketServer(server, {
    cors: {
      origin: true,
      credentials: true
    }
  });

  registerBoardSocketServer(io);

  io.on("close", () => {
    clearBoardSocketServer();
  });

  io.use(async (socket, next) => {
    try {
      (socket.data as BoardSocketData).auth = await authenticateSocket(socket);
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    socket.on("project:join", (payload: ProjectJoinPayload, ack?: (result: ProjectJoinAck) => void) => {
      void handleProjectJoin(socket, payload, ack);
    });
  });

  return io;
}
