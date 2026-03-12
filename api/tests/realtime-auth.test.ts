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

function connectSocket(baseUrl: string, cookie?: string) {
  return createClient(baseUrl, {
    transports: ["websocket"],
    autoConnect: false,
    forceNew: true,
    extraHeaders: cookie ? { Cookie: cookie } : undefined
  });
}

async function waitForConnect(socket: Socket) {
  socket.connect();
  await new Promise<void>((resolve) => {
    socket.once("connect", () => resolve());
  });
}

describe("realtime auth", () => {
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

  it("rejects unauthenticated socket connections", async () => {
    const socket = connectSocket(baseUrl);
    const error = await new Promise<Error>((resolve) => {
      socket.on("connect_error", resolve);
      socket.connect();
    });

    expect(error.message).toBe("UNAUTHORIZED");
    socket.close();
  });

  it("hydrates the board for authenticated project members", async () => {
    const owner = await registerUser("Owner User", "owner@voidgrid.dev");
    const member = await registerUser("Member User", "member@voidgrid.dev");
    const projectId = await createProject(owner.cookie, "Realtime Hydrate");

    await addMember(owner.cookie, projectId, "member@voidgrid.dev");

    const [column] = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });
    const memberUser = await prisma.user.findUniqueOrThrow({
      where: { email: "member@voidgrid.dev" }
    });

    const taskResponse = await request(createApp())
      .post(`/projects/${projectId}/tasks`)
      .set("Cookie", owner.cookie)
      .send({
        columnId: column!.id,
        title: "Realtime task",
        assigneeIds: [memberUser.id],
        labels: [{ text: "sync", color: "cyan" }]
      });

    expect(taskResponse.status).toBe(201);

    const socket = connectSocket(baseUrl, member.cookie);
    await waitForConnect(socket);

    const hydrated = await new Promise<{
      project: { id: string; memberCount: number };
      members: unknown[];
      columns: unknown[];
      tasks: Array<{ id: string; assigneeIds: string[] }>;
    }>((resolve) => {
      socket.on("project:hydrated", resolve);
      socket.emit("project:join", { projectId });
    });

    expect(hydrated.project).toMatchObject({
      id: projectId,
      memberCount: 2
    });
    expect(hydrated.members).toHaveLength(2);
    expect(hydrated.columns).toHaveLength(3);
    expect(hydrated.tasks).toEqual([
      expect.objectContaining({
        id: taskResponse.body.task.id,
        assigneeIds: [memberUser.id]
      })
    ]);

    socket.close();
  });

  it("rejects project joins from authenticated outsiders", async () => {
    const owner = await registerUser("Owner User", "owner@voidgrid.dev");
    const outsider = await registerUser("Outsider User", "outsider@voidgrid.dev");
    const projectId = await createProject(owner.cookie, "Realtime Access");

    const socket = connectSocket(baseUrl, outsider.cookie);
    await waitForConnect(socket);

    const joinResult = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      socket.emit("project:join", { projectId }, resolve);
    });

    expect(joinResult).toEqual({
      ok: false,
      error: "FORBIDDEN"
    });

    socket.close();
  });
});
