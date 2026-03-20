import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppRouter } from "./app/router";
import {
  buildBoardState,
  getColumnReorderPayload,
  getColumnTasks,
  getTaskMovePayload,
  moveTaskByLocation,
  reorderColumnsByIndex
} from "./features/board/dnd/board-state";

const socketHarness = vi.hoisted(() => ({
  latestOptions: null as
    | {
        onHydrated: (snapshot: unknown) => void;
        onBoardChanged: () => void;
        onProjectDeleted: () => void;
      }
    | null
}));

vi.mock("./features/board/socket-client", () => ({
  connectBoardSocket: (options: typeof socketHarness.latestOptions) => {
    socketHarness.latestOptions = options;

    return () => {
      socketHarness.latestOptions = null;
    };
  }
}));

type MockUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
};

type MockProject = {
  id: string;
  name: string;
  description: string | null;
  role: string;
  memberCount: number;
  createdAt: string;
  ownerId?: string;
};

type MockProjectMember = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: string;
  createdAt: string;
};

type MockBoardColumn = {
  id: string;
  projectId: string;
  name: string;
  accentColor: string;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
};

type MockTaskLabel = {
  id: string;
  text: string;
  color: string;
  createdAt: string;
};

type MockBoardSubtask = {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
};

type MockBoardTask = {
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
  labels: MockTaskLabel[];
  assigneeIds: string[];
  subtasks: MockBoardSubtask[];
};

type MockServerState = {
  sessionUser: MockUser | null;
  users: MockUser[];
  passwords: Record<string, string>;
  projects: MockProject[];
  projectMembers: Record<string, MockProjectMember[]>;
  projectColumns: Record<string, MockBoardColumn[]>;
  projectTasks: Record<string, MockBoardTask[]>;
};

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false
      }
    }
  });
}

function renderRouter(initialEntries: string[] = ["/"]) {
  const queryClient = createQueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}

function emptyResponse(status = 204) {
  return new Response(null, { status });
}

function nextOrderKey(index: number) {
  return String(index + 1).padStart(4, "0");
}

function orderKeyBefore(orderKey: string | null) {
  if (!orderKey) {
    return nextOrderKey(0);
  }

  const value = Number.parseInt(orderKey, 10);
  return String(Math.max(0, value - 1)).padStart(4, "0");
}

function seedDefaultColumns(projectId: string): MockBoardColumn[] {
  const createdAt = "2026-03-12T00:00:00.000Z";

  return [
    {
      id: `${projectId}-column-1`,
      projectId,
      name: "To Do",
      accentColor: "lime",
      orderKey: nextOrderKey(0),
      createdAt,
      updatedAt: createdAt
    },
    {
      id: `${projectId}-column-2`,
      projectId,
      name: "In Progress",
      accentColor: "cyan",
      orderKey: nextOrderKey(1),
      createdAt,
      updatedAt: createdAt
    },
    {
      id: `${projectId}-column-3`,
      projectId,
      name: "Done",
      accentColor: "violet",
      orderKey: nextOrderKey(2),
      createdAt,
      updatedAt: createdAt
    }
  ];
}

function installFetchMock(initialState?: Partial<MockServerState>) {
  const state: MockServerState = {
    sessionUser: null,
    users: [],
    passwords: {},
    projects: [],
    projectMembers: {},
    projectColumns: {},
    projectTasks: {},
    ...initialState
  };

  for (const project of state.projects) {
    state.projectColumns[project.id] ??= seedDefaultColumns(project.id);
    state.projectTasks[project.id] ??= [];
  }

  function requireSession() {
    if (!state.sessionUser) {
      return jsonResponse({ error: "UNAUTHORIZED" }, 401);
    }

    return null;
  }

  function getProject(projectId: string) {
    return state.projects.find((candidate) => candidate.id === projectId);
  }

  function getProjectMembers(projectId: string) {
    return state.projectMembers[projectId] ?? [];
  }

  function getCurrentMembership(projectId: string) {
    return getProjectMembers(projectId).find(
      (member) => member.id === state.sessionUser?.id
    );
  }

  function getProjectColumns(projectId: string) {
    state.projectColumns[projectId] ??= seedDefaultColumns(projectId);
    return [...state.projectColumns[projectId]].sort((left, right) =>
      left.orderKey.localeCompare(right.orderKey)
    );
  }

  function getProjectTasks(projectId: string) {
    state.projectTasks[projectId] ??= [];
    return [...state.projectTasks[projectId]].sort((left, right) => {
      if (left.columnId !== right.columnId) {
        return left.columnId.localeCompare(right.columnId);
      }

      return left.orderKey.localeCompare(right.orderKey);
    });
  }

  function serializeTask(task: MockBoardTask) {
    return {
      ...task,
      labels: [...task.labels],
      assigneeIds: [...task.assigneeIds],
      subtaskCount: task.subtasks.length,
      completedSubtaskCount: task.subtasks.filter((subtask) => subtask.isCompleted).length,
      subtasks: [...task.subtasks].sort((left, right) => left.orderKey.localeCompare(right.orderKey))
    };
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const body =
      init?.body && typeof init.body === "string"
        ? JSON.parse(init.body)
        : undefined;

    if (url === "/auth/me" && method === "GET") {
      if (!state.sessionUser) {
        return jsonResponse(
          {
            error: "UNAUTHORIZED"
          },
          401
        );
      }

      return jsonResponse({ user: state.sessionUser });
    }

    if (url === "/auth/register" && method === "POST") {
      const email = body.email.trim().toLowerCase();

      if (state.users.some((user) => user.email === email)) {
        return jsonResponse({ error: "EMAIL_IN_USE" }, 409);
      }

      const user = {
        id: `user-${state.users.length + 1}`,
        name: body.name,
        email,
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      };

      state.users.push(user);
      state.passwords[email] = body.password;
      state.sessionUser = user;

      return jsonResponse({ user }, 201);
    }

    if (url === "/auth/login" && method === "POST") {
      const email = body.email.trim().toLowerCase();
      const user = state.users.find((candidate) => candidate.email === email);

      if (!user || state.passwords[email] !== body.password) {
        return jsonResponse({ error: "INVALID_CREDENTIALS" }, 401);
      }

      state.sessionUser = user;

      return jsonResponse({ user });
    }

    if (url === "/auth/logout" && method === "POST") {
      state.sessionUser = null;

      return emptyResponse();
    }

    if (url === "/projects" && method === "GET") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      return jsonResponse({ projects: state.projects });
    }

    if (url === "/projects" && method === "POST") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const sessionUser = state.sessionUser!;

      const project = {
        id: `project-${state.projects.length + 1}`,
        name: body.name,
        description: body.description?.trim() || null,
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z",
        ownerId: sessionUser.id
      };

      state.projects = [project, ...state.projects];
      state.projectMembers[project.id] = [
        {
          id: sessionUser.id,
          name: sessionUser.name,
          email: sessionUser.email,
          avatarColor: sessionUser.avatarColor,
          role: "OWNER",
          createdAt: sessionUser.createdAt
        }
      ];
      state.projectColumns[project.id] = seedDefaultColumns(project.id);
      state.projectTasks[project.id] = [];

      return jsonResponse({ project }, 201);
    }

    const boardMatch = url.match(/^\/projects\/([^/]+)\/board$/);

    if (boardMatch && method === "GET") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const projectId = boardMatch[1];
      const project = getProject(projectId);

      if (!project) {
        return jsonResponse({ error: "PROJECT_NOT_FOUND" }, 404);
      }

      const members = getProjectMembers(projectId);
      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      return jsonResponse({
        project: {
          ...project,
          role: currentMember.role
        },
        members,
        columns: getProjectColumns(projectId),
        tasks: getProjectTasks(projectId).map(serializeTask)
      });
    }

    const projectDetailMatch = url.match(/^\/projects\/([^/]+)$/);

    if (projectDetailMatch && method === "GET") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const projectId = projectDetailMatch[1];
      const project = getProject(projectId);

      if (!project) {
        return jsonResponse({ error: "PROJECT_NOT_FOUND" }, 404);
      }

      const members = getProjectMembers(projectId);
      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      return jsonResponse({
        project: {
          ...project,
          role: currentMember.role,
          ownerId: project.ownerId ?? members.find((member) => member.role === "OWNER")?.id
        },
        members
      });
    }

    const createColumnMatch = url.match(/^\/projects\/([^/]+)\/columns$/);

    if (createColumnMatch && method === "POST") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const projectId = createColumnMatch[1];
      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const columns = getProjectColumns(projectId);
      const column = {
        id: `${projectId}-column-${columns.length + 1}`,
        projectId,
        name: body.name.trim(),
        accentColor: body.accentColor,
        orderKey: nextOrderKey(columns.length),
        createdAt: "2026-03-12T00:00:00.000Z",
        updatedAt: "2026-03-12T00:00:00.000Z"
      };

      state.projectColumns[projectId] = [...columns, column];

      return jsonResponse({ column }, 201);
    }

    const updateColumnMatch = url.match(/^\/columns\/([^/]+)$/);

    if (updateColumnMatch && method === "PATCH") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const columnId = updateColumnMatch[1];
      const projectId = Object.keys(state.projectColumns).find((candidateProjectId) =>
        getProjectColumns(candidateProjectId).some((column) => column.id === columnId)
      );

      if (!projectId) {
        return jsonResponse({ error: "COLUMN_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projectColumns[projectId] = getProjectColumns(projectId).map((column) =>
        column.id === columnId
          ? {
              ...column,
              name: body.name?.trim() || column.name,
              accentColor: body.accentColor || column.accentColor,
              updatedAt: "2026-03-12T00:00:00.000Z"
            }
          : column
      );

      return jsonResponse({
        column: state.projectColumns[projectId].find((column) => column.id === columnId)
      });
    }

    if (updateColumnMatch && method === "DELETE") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const columnId = updateColumnMatch[1];
      const projectId = Object.keys(state.projectColumns).find((candidateProjectId) =>
        getProjectColumns(candidateProjectId).some((column) => column.id === columnId)
      );

      if (!projectId) {
        return jsonResponse({ error: "COLUMN_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      if (getProjectColumns(projectId).length <= 1) {
        return jsonResponse({ error: "LAST_COLUMN_FORBIDDEN" }, 400);
      }

      if (getProjectTasks(projectId).some((task) => task.columnId === columnId)) {
        return jsonResponse({ error: "COLUMN_NOT_EMPTY" }, 400);
      }

      state.projectColumns[projectId] = getProjectColumns(projectId).filter(
        (column) => column.id !== columnId
      );

      return emptyResponse();
    }

    const createTaskMatch = url.match(/^\/projects\/([^/]+)\/tasks$/);

    if (createTaskMatch && method === "POST") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const projectId = createTaskMatch[1];
      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const taskCount = getProjectTasks(projectId).length;
      const firstColumnTask = getProjectTasks(projectId)
        .filter((task) => task.columnId === body.columnId)
        .sort((left, right) => left.orderKey.localeCompare(right.orderKey))[0];
      const task = {
        id: `${projectId}-task-${taskCount + 1}`,
        projectId,
        columnId: body.columnId,
        createdById: state.sessionUser!.id,
        title: body.title.trim(),
        description: body.description?.trim() || null,
        dueDate: body.dueDate || null,
        isCompleted: body.isCompleted ?? false,
        orderKey: orderKeyBefore(firstColumnTask?.orderKey ?? null),
        createdAt: "2026-03-12T00:00:00.000Z",
        updatedAt: "2026-03-12T00:00:00.000Z",
        labels: (body.labels ?? []).map((label: { text: string; color: string }, index: number) => ({
          id: `${projectId}-task-${taskCount + 1}-label-${index + 1}`,
          text: label.text,
          color: label.color,
          createdAt: "2026-03-12T00:00:00.000Z"
        })),
        assigneeIds: [...(body.assigneeIds ?? [])],
        subtasks: []
      };

      state.projectTasks[projectId] = [...getProjectTasks(projectId), task];

      return jsonResponse({ task: serializeTask(task) }, 201);
    }

    const updateTaskMatch = url.match(/^\/tasks\/([^/]+)$/);

    if (updateTaskMatch && method === "PATCH") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const taskId = updateTaskMatch[1];
      const projectId = Object.keys(state.projectTasks).find((candidateProjectId) =>
        getProjectTasks(candidateProjectId).some((task) => task.id === taskId)
      );

      if (!projectId) {
        return jsonResponse({ error: "TASK_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projectTasks[projectId] = getProjectTasks(projectId).map((task) =>
        task.id === taskId
          ? {
              ...task,
              title: body.title?.trim() || task.title,
              description:
                body.description === undefined ? task.description : body.description || null,
              dueDate: body.dueDate === undefined ? task.dueDate : body.dueDate,
              isCompleted:
                body.isCompleted === undefined ? task.isCompleted : body.isCompleted,
              assigneeIds: body.assigneeIds ?? task.assigneeIds,
              labels:
                body.labels === undefined
                  ? task.labels
                  : body.labels.map(
                      (label: { text: string; color: string }, index: number) => ({
                        id: `${task.id}-label-${index + 1}`,
                        text: label.text,
                        color: label.color,
                        createdAt: "2026-03-12T00:00:00.000Z"
                      })
                    ),
              updatedAt: "2026-03-12T00:00:00.000Z"
            }
          : task
      );

      const task = state.projectTasks[projectId].find((candidate) => candidate.id === taskId);

      return jsonResponse({ task: serializeTask(task!) });
    }

    if (updateTaskMatch && method === "DELETE") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const taskId = updateTaskMatch[1];
      const projectId = Object.keys(state.projectTasks).find((candidateProjectId) =>
        getProjectTasks(candidateProjectId).some((task) => task.id === taskId)
      );

      if (!projectId) {
        return jsonResponse({ error: "TASK_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projectTasks[projectId] = getProjectTasks(projectId).filter((task) => task.id !== taskId);

      return emptyResponse();
    }

    const createSubtaskMatch = url.match(/^\/tasks\/([^/]+)\/subtasks$/);

    if (createSubtaskMatch && method === "POST") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const taskId = createSubtaskMatch[1];
      const projectId = Object.keys(state.projectTasks).find((candidateProjectId) =>
        getProjectTasks(candidateProjectId).some((task) => task.id === taskId)
      );

      if (!projectId) {
        return jsonResponse({ error: "TASK_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      let createdSubtask: MockBoardSubtask | null = null;

      state.projectTasks[projectId] = getProjectTasks(projectId).map((task) => {
        if (task.id !== taskId) {
          return task;
        }

        createdSubtask = {
          id: `${taskId}-subtask-${task.subtasks.length + 1}`,
          taskId,
          title: body.title.trim(),
          isCompleted: false,
          orderKey: nextOrderKey(task.subtasks.length),
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        };

        return {
          ...task,
          subtasks: [...task.subtasks, createdSubtask]
        };
      });

      return jsonResponse({ subtask: createdSubtask }, 201);
    }

    const updateSubtaskMatch = url.match(/^\/subtasks\/([^/]+)$/);

    if (updateSubtaskMatch && method === "PATCH") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const subtaskId = updateSubtaskMatch[1];
      const projectId = Object.keys(state.projectTasks).find((candidateProjectId) =>
        getProjectTasks(candidateProjectId).some((task) =>
          task.subtasks.some((subtask) => subtask.id === subtaskId)
        )
      );

      if (!projectId) {
        return jsonResponse({ error: "SUBTASK_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      let updatedSubtask: MockBoardSubtask | null = null;

      state.projectTasks[projectId] = getProjectTasks(projectId).map((task) => ({
        ...task,
        subtasks: task.subtasks.map((subtask) => {
          if (subtask.id !== subtaskId) {
            return subtask;
          }

          updatedSubtask = {
            ...subtask,
            title: body.title?.trim() || subtask.title,
            isCompleted:
              body.isCompleted === undefined ? subtask.isCompleted : body.isCompleted,
            updatedAt: "2026-03-12T00:00:00.000Z"
          };

          return updatedSubtask;
        })
      }));

      return jsonResponse({ subtask: updatedSubtask });
    }

    if (updateSubtaskMatch && method === "DELETE") {
      const sessionError = requireSession();

      if (sessionError) {
        return sessionError;
      }

      const subtaskId = updateSubtaskMatch[1];
      const projectId = Object.keys(state.projectTasks).find((candidateProjectId) =>
        getProjectTasks(candidateProjectId).some((task) =>
          task.subtasks.some((subtask) => subtask.id === subtaskId)
        )
      );

      if (!projectId) {
        return jsonResponse({ error: "SUBTASK_NOT_FOUND" }, 404);
      }

      const currentMember = getCurrentMembership(projectId);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projectTasks[projectId] = getProjectTasks(projectId).map((task) => ({
        ...task,
        subtasks: task.subtasks.filter((subtask) => subtask.id !== subtaskId)
      }));

      return emptyResponse();
    }

    const addMemberMatch = url.match(/^\/projects\/([^/]+)\/members$/);

    if (addMemberMatch && method === "POST") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = addMemberMatch[1];
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const email = body.email.trim().toLowerCase();
      const user = state.users.find((candidate) => candidate.email === email);

      if (!user) {
        return jsonResponse({ error: "USER_NOT_FOUND" }, 404);
      }

      if (members.some((member) => member.id === user.id)) {
        return jsonResponse({ error: "MEMBER_EXISTS" }, 409);
      }

      const member = {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarColor: user.avatarColor,
        role: "MEMBER",
        createdAt: user.createdAt
      };

      state.projectMembers[projectId] = [...members, member];
      state.projects = state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              memberCount: project.memberCount + 1
            }
          : project
      );

      return jsonResponse({ member }, 201);
    }

    const removeMemberMatch = url.match(/^\/projects\/([^/]+)\/members\/([^/]+)$/);

    if (removeMemberMatch && method === "DELETE") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const [, projectId, userId] = removeMemberMatch;
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const targetMember = members.find((member) => member.id === userId);

      if (!targetMember) {
        return jsonResponse({ error: "MEMBER_NOT_FOUND" }, 404);
      }

      if (targetMember.role === "OWNER") {
        return jsonResponse({ error: "OWNER_REMOVAL_FORBIDDEN" }, 400);
      }

      state.projectMembers[projectId] = members.filter((member) => member.id !== userId);
      state.projects = state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              memberCount: Math.max(1, project.memberCount - 1)
            }
          : project
      );

      return emptyResponse();
    }

    const updateProjectMatch = url.match(/^\/projects\/([^/]+)$/);

    if (updateProjectMatch && method === "PATCH") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = updateProjectMatch[1];
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projects = state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              name: body.name.trim(),
              description: body.description?.trim() ? body.description.trim() : null
            }
          : project
      );

      const project = state.projects.find((candidate) => candidate.id === projectId);

      if (!project) {
        return jsonResponse({ error: "PROJECT_NOT_FOUND" }, 404);
      }

      return jsonResponse({
        project: {
          ...project,
          ownerId: project.ownerId ?? currentMember.id
        }
      });
    }

    const deleteProjectMatch = url.match(/^\/projects\/([^/]+)$/);

    if (deleteProjectMatch && method === "DELETE") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = deleteProjectMatch[1];
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projects = state.projects.filter((project) => project.id !== projectId);
      delete state.projectMembers[projectId];
      delete state.projectColumns[projectId];
      delete state.projectTasks[projectId];

      return emptyResponse();
    }

    return jsonResponse({ error: "NOT_IMPLEMENTED", url, method }, 500);
  });

  vi.stubGlobal("fetch", fetchMock);

  return {
    fetchMock,
    state
  };
}

describe("frontend auth and project routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    socketHarness.latestOptions = null;
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("registers a user, restores the session, and lands on the project workspace", async () => {
    installFetchMock();
    const user = userEvent.setup();

    renderRouter(["/register"]);

    await user.type(await screen.findByLabelText(/name/i), "Ada Lovelace");
    await user.type(await screen.findByLabelText(/^email$/i), "ada@voidgrid.dev");
    await user.type(await screen.findByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(
      await screen.findByRole("heading", { name: /^projects$/i })
    ).toBeInTheDocument();
    expect(await screen.findByText(/no projects yet/i)).toBeInTheDocument();
  });

  it("restores an authenticated session and allows project creation from the home route", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Grace Hopper",
        email: "grace@voidgrid.dev",
        avatarColor: "cyan",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Grace Hopper",
          email: "grace@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "grace@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-existing",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "OWNER",
          memberCount: 3,
          createdAt: "2026-03-11T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-existing": [
          {
            id: "user-1",
            name: "Grace Hopper",
            email: "grace@voidgrid.dev",
            avatarColor: "cyan",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /open project switcher/i }));

    const projectSwitcher = await screen.findByRole("dialog");
    await user.click(
      within(projectSwitcher).getByRole("button", { name: /show create project form/i })
    );
    await user.type(within(projectSwitcher).getByLabelText(/project name/i), "Dark Launch");
    await user.type(
      within(projectSwitcher).getByLabelText(/description/i),
      "Release coordination board"
    );
    await user.click(
      within(projectSwitcher).getByRole("button", { name: /^create project$/i })
    );

    expect(
      await screen.findByRole("heading", { name: /dark launch/i })
    ).toBeInTheDocument();
  });

  it("logs in an existing user from the login route and shows project navigation", async () => {
    installFetchMock({
      users: [
        {
          id: "user-1",
          name: "Linus Torvalds",
          email: "linus@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "linus@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Kernel Rewrite",
          description: null,
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Linus Torvalds",
            email: "linus@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/login"]);

    await user.type(await screen.findByLabelText(/^email$/i), "linus@voidgrid.dev");
    await user.type(await screen.findByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: /kernel rewrite/i })
    ).toBeInTheDocument();
  });

  it("clears the session on logout and returns to the login screen", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Margaret Hamilton",
        email: "margaret@voidgrid.dev",
        avatarColor: "amber",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Margaret Hamilton",
          email: "margaret@voidgrid.dev",
          avatarColor: "amber",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "margaret@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Flight Deck",
          description: null,
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Margaret Hamilton",
            email: "margaret@voidgrid.dev",
            avatarColor: "amber",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/"]);
    await screen.findByRole("heading", { name: /flight deck/i });

    await user.click(screen.getByRole("button", { name: /log out/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /welcome back/i })
      ).toBeInTheDocument();
    });
  });

  it("shows owner-only member management and project deletion controls", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Owner User",
        email: "owner@voidgrid.dev",
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "user-2",
          name: "Member User",
          email: "member@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "owner@voidgrid.dev": "password123",
        "member@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /open project members/i }));
    await user.type(
      await screen.findByLabelText(/member email/i),
      "member@voidgrid.dev"
    );
    await user.click(screen.getByRole("button", { name: /add member/i }));

    expect(await screen.findByText(/member user/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove member/i })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /ops migration/i }));
    await user.click(screen.getByRole("button", { name: /delete project/i }));
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    expect(
      await screen.findByRole("heading", { name: /^projects$/i })
    ).toBeInTheDocument();
  });

  it("hides owner-only controls from non-owner members", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-2",
        name: "Member User",
        email: "member@voidgrid.dev",
        avatarColor: "cyan",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "user-2",
          name: "Member User",
          email: "member@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "member@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "MEMBER",
          memberCount: 2,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          },
          {
            id: "user-2",
            name: "Member User",
            email: "member@voidgrid.dev",
            avatarColor: "cyan",
            role: "MEMBER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });

    const user = userEvent.setup();
    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /open project members/i }));
    expect(screen.queryByRole("button", { name: /add member/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /remove member/i })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /ops migration/i }));
    expect(screen.queryByRole("button", { name: /delete project/i })).not.toBeInTheDocument();
  });

  it("renders the board workspace and updates tasks through the board modal", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Owner User",
        email: "owner@voidgrid.dev",
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "user-2",
          name: "Member User",
          email: "member@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "owner@voidgrid.dev": "password123",
        "member@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "OWNER",
          memberCount: 2,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          },
          {
            id: "user-2",
            name: "Member User",
            email: "member@voidgrid.dev",
            avatarColor: "cyan",
            role: "MEMBER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      },
      projectColumns: {
        "project-1": [
          {
            id: "todo-column",
            projectId: "project-1",
            name: "To Do",
            accentColor: "lime",
            orderKey: "0001",
            createdAt: "2026-03-12T00:00:00.000Z",
            updatedAt: "2026-03-12T00:00:00.000Z"
          },
          {
            id: "progress-column",
            projectId: "project-1",
            name: "In Progress",
            accentColor: "cyan",
            orderKey: "0002",
            createdAt: "2026-03-12T00:00:00.000Z",
            updatedAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      },
      projectTasks: {
        "project-1": [
          {
            id: "task-1",
            projectId: "project-1",
            columnId: "todo-column",
            createdById: "user-1",
            title: "Ship board hydration",
            description: "Wire the first interactive board experience.",
            dueDate: "2026-03-20",
            isCompleted: false,
            orderKey: "0001",
            createdAt: "2026-03-12T00:00:00.000Z",
            updatedAt: "2026-03-12T00:00:00.000Z",
            labels: [
              {
                id: "label-1",
                text: "frontend",
                color: "cyan",
                createdAt: "2026-03-12T00:00:00.000Z"
              }
            ],
            assigneeIds: ["user-2"],
            subtasks: [
              {
                id: "subtask-1",
                taskId: "task-1",
                title: "Draft the shell",
                isCompleted: false,
                orderKey: "0001",
                createdAt: "2026-03-12T00:00:00.000Z",
                updatedAt: "2026-03-12T00:00:00.000Z"
              }
            ]
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ops migration/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^to do$/i })).toBeInTheDocument();
    expect(await screen.findByText(/ship board hydration/i)).toBeInTheDocument();
    const completionToggle = screen.getByRole("checkbox", {
      name: /mark ship board hydration complete/i
    });
    await user.click(completionToggle);
    expect(
      await screen.findByRole("checkbox", { name: /mark ship board hydration incomplete/i })
    ).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: /ops migration/i }));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /ops migration/i }));
    const reopenedProjectDialog = await screen.findByRole("dialog");
    await user.click(within(reopenedProjectDialog).getByRole("button", { name: /ops migration/i }));
    const projectNameInput = within(reopenedProjectDialog).getByLabelText(/project name/i);
    await user.clear(projectNameInput);
    await user.type(projectNameInput, "Ops Control");
    await user.clear(within(reopenedProjectDialog).getByLabelText(/description/i));
    await user.type(
      within(reopenedProjectDialog).getByLabelText(/description/i),
      "Control room for the release board."
    );
    await user.click(within(reopenedProjectDialog).getByRole("button", { name: /save project/i }));

    expect(await screen.findByRole("button", { name: /ops control/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /ops control/i }));
    const updatedProjectDialog = await screen.findByRole("dialog");
    expect(within(updatedProjectDialog).getByLabelText(/description/i)).toHaveValue(
      "Control room for the release board."
    );
    await user.click(within(updatedProjectDialog).getByRole("button", { name: /cancel/i }));

    await user.click(screen.getByText(/ship board hydration/i).closest("button") as HTMLButtonElement);
    await user.clear(await screen.findByLabelText(/task title/i));
    await user.type(screen.getByLabelText(/task title/i), "Ship board workspace");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText(/ship board workspace/i)).toBeInTheDocument();

    await user.click(screen.getByText(/ship board workspace/i).closest("button") as HTMLButtonElement);
    const subtaskField = (await screen.findAllByDisplayValue(/draft the shell/i))[0];
    await user.clear(subtaskField);
    await user.type(subtaskField, "Draft the board shell");
    subtaskField.blur();

    expect(await screen.findByDisplayValue(/draft the board shell/i)).toBeInTheDocument();
  });

  it("supports board column creation and task creation from the kanban surface", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Owner User",
        email: "owner@voidgrid.dev",
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "owner@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Release Train",
          description: "Board-first workspace",
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /release train/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /add column/i }));
    const createColumnDialog = await screen.findByRole("dialog");
    await user.type(within(createColumnDialog).getByPlaceholderText(/column name/i), "QA Sweep");
    await user.click(
      within(createColumnDialog).getByRole("button", { name: /use column color blue/i })
    );
    await user.click(
      within(createColumnDialog).getByRole("button", { name: /^create column$/i })
    );

    expect(await screen.findByRole("button", { name: /^qa sweep$/i })).toBeInTheDocument();

    const qaColumn = screen
      .getByRole("button", { name: /^qa sweep$/i })
      .closest("section");

    expect(qaColumn).not.toBeNull();

    await user.click(
      within(qaColumn as HTMLElement).getByRole("button", { name: /new task/i })
    );
    await user.click(within(qaColumn as HTMLElement).getByRole("button", { name: /assign task/i }));
    await user.click(within(qaColumn as HTMLElement).getByRole("button", { name: /assign owner user/i }));
    await user.click(within(qaColumn as HTMLElement).getByRole("button", { name: /set due date/i }));
    await user.type(
      within(qaColumn as HTMLElement).getByLabelText(/due date for qa sweep/i),
      "2026-03-20"
    );
    await user.type(
      within(qaColumn as HTMLElement).getByLabelText(/task name for qa sweep/i),
      "Board QA pass{enter}"
    );

    expect(await within(qaColumn as HTMLElement).findByText(/board qa pass/i)).toBeInTheDocument();
    expect(
      within(qaColumn as HTMLElement).getByRole("checkbox", { name: /mark board qa pass complete/i })
    ).toBeInTheDocument();
    expect(within(qaColumn as HTMLElement).getByLabelText(/owner user/i)).toBeInTheDocument();
    expect(within(qaColumn as HTMLElement).getByText(/due mar 20/i)).toBeInTheDocument();

    await user.click(
      within(qaColumn as HTMLElement).getByText(/board qa pass/i).closest("button") as HTMLButtonElement
    );
    await user.type(
      screen.getByLabelText(/description/i),
      "Capture visual evidence for the board surface."
    );
    await user.type(screen.getByLabelText(/labels/i), "qa");
    await user.click(screen.getByRole("button", { name: /add label/i }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(within(qaColumn as HTMLElement).getByText(/^qa$/i)).toBeInTheDocument();
    expect(within(qaColumn as HTMLElement).getByText(/capture visual evidence/i)).toBeInTheDocument();

    await user.click(
      within(qaColumn as HTMLElement).getByRole("button", { name: /new task in qa sweep/i })
    );
    await user.type(
      within(qaColumn as HTMLElement).getByLabelText(/task name for qa sweep/i),
      "Hotfix review{enter}"
    );

    const updatedQaColumn = screen
      .getByRole("button", { name: /^qa sweep$/i })
      .closest("section");
    const taskCards = Array.from(
      (updatedQaColumn as HTMLElement).querySelectorAll("[data-board-task-id]")
    );
    expect(taskCards[0]?.textContent).toMatch(/hotfix review/i);
    expect(taskCards[1]?.textContent).toMatch(/board qa pass/i);
  });

  it("board-dnd computes optimistic column and task reorder payloads", () => {
    const snapshot = buildBoardState({
      project: {
        id: "project-1",
        name: "Ops",
        description: null,
        ownerId: "user-1",
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      members: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          role: "OWNER",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      columns: [
        {
          id: "column-a",
          projectId: "project-1",
          name: "To Do",
          accentColor: "lime",
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "column-b",
          projectId: "project-1",
          name: "Done",
          accentColor: "violet",
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      tasks: [
        {
          id: "task-1",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task one",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        {
          id: "task-2",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task two",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        }
      ]
    });

    const reorderedColumns = reorderColumnsByIndex(snapshot, 1, 0);
    expect(reorderedColumns.columns.map((column) => column.id)).toEqual([
      "column-b",
      "column-a"
    ]);
    expect(getColumnReorderPayload(reorderedColumns.columns, "column-b")).toEqual({
      columnId: "column-b",
      beforeColumnId: "column-a",
      afterColumnId: null
    });

    const movedTask = moveTaskByLocation(
      snapshot,
      "task-2",
      "column-a",
      1,
      "column-b",
      0
    );
    expect(movedTask.tasks.find((task) => task.id === "task-2")?.columnId).toBe(
      "column-b"
    );
    expect(getTaskMovePayload(movedTask, "task-2")).toEqual({
      targetColumnId: "column-b",
      beforeTaskId: null,
      afterTaskId: null
    });
  });

  it("board-dnd returns the same snapshot for no-op task drops", () => {
    const snapshot = buildBoardState({
      project: {
        id: "project-1",
        name: "Shipboard",
        description: null,
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z",
        ownerId: "user-1"
      },
      members: [],
      columns: [
        {
          id: "column-a",
          projectId: "project-1",
          name: "To Do",
          accentColor: "lime",
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      tasks: [
        {
          id: "task-1",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task one",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        {
          id: "task-2",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task two",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        }
      ]
    });

    const samePositionDrop = moveTaskByLocation(
      snapshot,
      "task-1",
      "column-a",
      0,
      "column-a",
      0
    );

    expect(samePositionDrop).toBe(snapshot);
  });

  it("board-dnd reorders tasks within a column using source and destination indexes", () => {
    const snapshot = buildBoardState({
      project: {
        id: "project-1",
        name: "Shipboard",
        description: null,
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z",
        ownerId: "user-1"
      },
      members: [],
      columns: [
        {
          id: "column-a",
          projectId: "project-1",
          name: "To Do",
          accentColor: "lime",
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      tasks: [
        {
          id: "task-1",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task one",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        {
          id: "task-2",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task two",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        }
      ]
    });

    const reordered = moveTaskByLocation(
      snapshot,
      "task-2",
      "column-a",
      1,
      "column-a",
      0
    );

    expect(getColumnTasks(reordered, "column-a").map((task) => task.id)).toEqual([
      "task-2",
      "task-1"
    ]);
    expect(getTaskMovePayload(reordered, "task-2")).toEqual({
      targetColumnId: "column-a",
      beforeTaskId: "task-1",
      afterTaskId: null
    });
  });

  it("board-dnd moves tasks between columns using the destination index", () => {
    const snapshot = buildBoardState({
      project: {
        id: "project-1",
        name: "Shipboard",
        description: null,
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z",
        ownerId: "user-1"
      },
      members: [],
      columns: [
        {
          id: "column-a",
          projectId: "project-1",
          name: "To Do",
          accentColor: "lime",
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "column-b",
          projectId: "project-1",
          name: "Done",
          accentColor: "cyan",
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      tasks: [
        {
          id: "task-1",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task one",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        {
          id: "task-2",
          projectId: "project-1",
          columnId: "column-a",
          createdById: "user-1",
          title: "Task two",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0002",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        {
          id: "task-3",
          projectId: "project-1",
          columnId: "column-b",
          createdById: "user-1",
          title: "Task three",
          description: null,
          dueDate: null,
          isCompleted: false,
          orderKey: "0001",
          createdAt: "2026-03-12T00:00:00.000Z",
          updatedAt: "2026-03-12T00:00:00.000Z",
          labels: [],
          assigneeIds: [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        }
      ]
    });

    const moved = moveTaskByLocation(
      snapshot,
      "task-1",
      "column-a",
      0,
      "column-b",
      1
    );

    expect(getColumnTasks(moved, "column-a").map((task) => task.id)).toEqual([
      "task-2"
    ]);
    expect(getColumnTasks(moved, "column-b").map((task) => task.id)).toEqual([
      "task-3",
      "task-1"
    ]);
    expect(getTaskMovePayload(moved, "task-1")).toEqual({
      targetColumnId: "column-b",
      beforeTaskId: null,
      afterTaskId: "task-3"
    });
  });

  it("board-dnd returns to the project list when the socket reports project deletion", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Owner User",
        email: "owner@voidgrid.dev",
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "owner@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Realtime Ops",
          description: "Socket-backed board",
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /realtime ops/i })
    ).toBeInTheDocument();

    await act(async () => {
      socketHarness.latestOptions?.onProjectDeleted();
    });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /^projects$/i })
      ).toBeInTheDocument();
    });
  });
});
