import { once } from "node:events";
import type { AddressInfo } from "node:net";

import request from "supertest";
import { io as createClient, type Socket } from "socket.io-client";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it
} from "vitest";

import { prisma } from "../src/lib/prisma.js";
import { createApp } from "../src/app.js";
import { buildServer } from "../src/server.js";
import {
  ensureTestDatabase,
  resetDatabase,
  shadowDatabaseUrl,
  testDatabaseUrl
} from "./helpers/database.js";

process.env.DATABASE_URL ??= testDatabaseUrl;
process.env.SHADOW_DATABASE_URL ??= shadowDatabaseUrl;
process.env.NODE_ENV = "test";

async function registerUser(name: string, email: string) {
  const response = await request(createApp()).post("/auth/register").send({
    name,
    email,
    password: "password123"
  });

  expect(response.status).toBe(201);

  return {
    cookie: response.headers["set-cookie"][0].split(";")[0]
  };
}

async function createProject(ownerCookie: string, name = "Realtime Project") {
  const response = await request(createApp())
    .post("/projects")
    .set("Cookie", ownerCookie)
    .send({ name });

  expect(response.status).toBe(201);

  return response.body.project.id as string;
}

async function addMember(
  ownerCookie: string,
  projectId: string,
  email: string
) {
  const response = await request(createApp())
    .post(`/projects/${projectId}/members`)
    .set("Cookie", ownerCookie)
    .send({ email });

  expect(response.status).toBe(201);
}

function connectSocket(baseUrl: string, cookie: string) {
  return createClient(baseUrl, {
    transports: ["websocket"],
    autoConnect: false,
    forceNew: true,
    extraHeaders: {
      Cookie: cookie
    }
  });
}

async function waitForConnect(socket: Socket) {
  socket.connect();
  await new Promise<void>((resolve) => {
    socket.once("connect", () => resolve());
  });
}

function onceEvent<T>(socket: Socket, event: string) {
  return new Promise<T>((resolve) => {
    socket.once(event, resolve);
  });
}

describe("realtime board", () => {
  const server = buildServer();
  let baseUrl = "";

  beforeAll(async () => {
    await ensureTestDatabase();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    server.close();
    await prisma.$disconnect();
  });

  it("broadcasts column, task, subtask, and project deletion events to a second session", async () => {
    const owner = await registerUser("Owner User", "owner@voidgrid.dev");
    const member = await registerUser("Member User", "member@voidgrid.dev");
    const projectId = await createProject(owner.cookie, "Realtime Events");

    await addMember(owner.cookie, projectId, "member@voidgrid.dev");

    const memberSocket = connectSocket(baseUrl, member.cookie);
    await waitForConnect(memberSocket);

    const hydrated = onceEvent(memberSocket, "project:hydrated");
    await new Promise<void>((resolve) => {
      memberSocket.emit("project:join", { projectId }, () => resolve());
    });
    await hydrated;

    const columnCreated = onceEvent<{
      projectId: string;
      column: { id: string; name: string };
    }>(memberSocket, "column:created");
    const createColumnResponse = await request(createApp())
      .post(`/projects/${projectId}/columns`)
      .set("Cookie", owner.cookie)
      .send({
        name: "Realtime QA",
        accentColor: "blue"
      });

    expect(createColumnResponse.status).toBe(201);
    await expect(columnCreated).resolves.toMatchObject({
      projectId,
      column: {
        id: createColumnResponse.body.column.id,
        name: "Realtime QA"
      }
    });

    const [todoColumn] = await prisma.column.findMany({
      where: { projectId },
      orderBy: {
        orderKey: "asc"
      }
    });

    const taskCreated = onceEvent<{
      projectId: string;
      task: { id: string; title: string };
    }>(memberSocket, "task:created");
    const createTaskResponse = await request(createApp())
      .post(`/projects/${projectId}/tasks`)
      .set("Cookie", owner.cookie)
      .send({
        columnId: todoColumn!.id,
        title: "Realtime task"
      });

    expect(createTaskResponse.status).toBe(201);
    await expect(taskCreated).resolves.toMatchObject({
      projectId,
      task: {
        id: createTaskResponse.body.task.id,
        title: "Realtime task"
      }
    });

    const taskId = createTaskResponse.body.task.id as string;

    const subtaskChanged = onceEvent<{
      projectId: string;
      taskId: string;
      action: string;
      subtask: { id: string; title: string; isCompleted: boolean };
    }>(memberSocket, "subtask:changed");
    const createSubtaskResponse = await request(createApp())
      .post(`/tasks/${taskId}/subtasks`)
      .set("Cookie", owner.cookie)
      .send({
        title: "Realtime subtask"
      });

    expect(createSubtaskResponse.status).toBe(201);
    await expect(subtaskChanged).resolves.toMatchObject({
      projectId,
      taskId,
      action: "created",
      subtask: {
        id: createSubtaskResponse.body.subtask.id,
        title: "Realtime subtask",
        isCompleted: false
      }
    });

    const deletedProject = onceEvent<{ projectId: string }>(
      memberSocket,
      "project:deleted"
    );
    const deleteProjectResponse = await request(createApp())
      .delete(`/projects/${projectId}`)
      .set("Cookie", owner.cookie);

    expect(deleteProjectResponse.status).toBe(204);
    await expect(deletedProject).resolves.toEqual({
      projectId
    });

    memberSocket.close();
  });

  it("does not emit board events when a mutation fails", async () => {
    const owner = await registerUser("Owner User", "owner@voidgrid.dev");
    const member = await registerUser("Member User", "member@voidgrid.dev");
    const projectId = await createProject(owner.cookie, "Realtime Failures");

    await addMember(owner.cookie, projectId, "member@voidgrid.dev");

    const [todoColumn] = await prisma.column.findMany({
      where: { projectId },
      orderBy: {
        orderKey: "asc"
      }
    });
    const ownerUser = await prisma.user.findUniqueOrThrow({
      where: {
        email: "owner@voidgrid.dev"
      }
    });

    await prisma.task.create({
      data: {
        projectId,
        columnId: todoColumn!.id,
        createdById: ownerUser.id,
        title: "Existing task",
        orderKey: "000000001024"
      }
    });

    const memberSocket = connectSocket(baseUrl, member.cookie);
    await waitForConnect(memberSocket);
    const hydrated = onceEvent(memberSocket, "project:hydrated");
    await new Promise<void>((resolve) => {
      memberSocket.emit("project:join", { projectId }, () => resolve());
    });
    await hydrated;

    let receivedEvent = false;
    memberSocket.once("column:deleted", () => {
      receivedEvent = true;
    });

    const deleteResponse = await request(createApp())
      .delete(`/columns/${todoColumn!.id}`)
      .set("Cookie", owner.cookie);

    expect(deleteResponse.status).toBe(400);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(receivedEvent).toBe(false);

    memberSocket.close();
  });
});
