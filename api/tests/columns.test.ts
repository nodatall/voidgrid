import request from "supertest";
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
  const agent = request.agent(createApp());
  const response = await agent.post("/auth/register").send({
    name,
    email,
    password: "password123"
  });

  expect(response.status).toBe(201);

  return agent;
}

async function createProject(agent: ReturnType<typeof request.agent>, name = "Board") {
  const response = await agent.post("/projects").send({ name });

  expect(response.status).toBe(201);

  return response.body.project.id as string;
}

describe("column routes", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates, updates, and reorders columns with persisted order keys", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Columns");

    const initialColumns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    const createResponse = await ownerAgent
      .post(`/projects/${projectId}/columns`)
      .send({
        name: "Backlog",
        accentColor: "amber"
      });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.column.name).toBe("Backlog");

    const columnId = createResponse.body.column.id as string;

    const updateResponse = await ownerAgent.patch(`/columns/${columnId}`).send({
      name: "Ready",
      accentColor: "rose"
    });

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.column).toMatchObject({
      name: "Ready",
      accentColor: "rose"
    });

    const reorderResponse = await ownerAgent
      .patch(`/projects/${projectId}/columns/reorder`)
      .send({
        columnId,
        beforeColumnId: initialColumns[0]?.id ?? null
      });

    expect(reorderResponse.status).toBe(200);

    const persistedColumns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    expect(persistedColumns[0]?.id).toBe(columnId);
    expect(
      persistedColumns.map((column) => column.name)
    ).toEqual(["Ready", "To Do", "In Progress", "Done"]);
  });

  it("recovers from invalid and dense order keys during create and reorder", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Recovered order keys");
    const initialColumns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    await prisma.column.update({
      where: { id: initialColumns[0]!.id },
      data: { orderKey: "000000001024" }
    });
    await prisma.column.update({
      where: { id: initialColumns[1]!.id },
      data: { orderKey: "000000001025" }
    });
    await prisma.column.update({
      where: { id: initialColumns[2]!.id },
      data: { orderKey: "bogus-order-key" }
    });

    const createResponse = await ownerAgent
      .post(`/projects/${projectId}/columns`)
      .send({
        name: "Recovered",
        accentColor: "amber"
      });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.column.orderKey).toMatch(/^\d+$/);

    const reorderResponse = await ownerAgent
      .patch(`/projects/${projectId}/columns/reorder`)
      .send({
        columnId: createResponse.body.column.id,
        beforeColumnId: initialColumns[0]!.id
      });

    expect(reorderResponse.status).toBe(200);

    const persistedColumns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    expect(persistedColumns[0]!.id).toBe(createResponse.body.column.id);
    expect(new Set(persistedColumns.map((column) => column.orderKey)).size).toBe(
      persistedColumns.length
    );
    expect(
      persistedColumns.every((column) => /^\d+$/.test(column.orderKey))
    ).toBe(true);
  });

  it("blocks deleting non-empty columns and the last remaining column", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Deletion guards");

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: "owner@voidgrid.dev" }
    });
    const columns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    await prisma.task.create({
      data: {
        projectId,
        columnId: columns[0]!.id,
        createdById: owner.id,
        title: "Seed task",
        orderKey: "000000001024"
      }
    });

    const deleteNonEmptyResponse = await ownerAgent.delete(
      `/columns/${columns[0]!.id}`
    );

    expect(deleteNonEmptyResponse.status).toBe(400);
    expect(deleteNonEmptyResponse.body.error).toBe("COLUMN_NOT_EMPTY");

    await prisma.task.deleteMany({
      where: {
        columnId: columns[0]!.id
      }
    });

    expect((await ownerAgent.delete(`/columns/${columns[1]!.id}`)).status).toBe(204);
    expect((await ownerAgent.delete(`/columns/${columns[2]!.id}`)).status).toBe(204);

    const deleteLastResponse = await ownerAgent.delete(`/columns/${columns[0]!.id}`);

    expect(deleteLastResponse.status).toBe(400);
    expect(deleteLastResponse.body.error).toBe("LAST_COLUMN_FORBIDDEN");
  });

  it("allows project members to manage columns and blocks outsiders", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const memberAgent = await registerUser("Member User", "member@voidgrid.dev");
    const outsiderAgent = await registerUser("Outsider User", "outsider@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Access");

    await ownerAgent.post(`/projects/${projectId}/members`).send({
      email: "member@voidgrid.dev"
    });

    const memberCreateResponse = await memberAgent
      .post(`/projects/${projectId}/columns`)
      .send({
        name: "QA",
        accentColor: "blue"
      });

    expect(memberCreateResponse.status).toBe(201);

    const outsiderCreateResponse = await outsiderAgent
      .post(`/projects/${projectId}/columns`)
      .send({
        name: "Nope",
        accentColor: "orange"
      });

    expect(outsiderCreateResponse.status).toBe(403);
    expect(outsiderCreateResponse.body.error).toBe("FORBIDDEN");

    const unauthenticatedUpdate = await request(createApp())
      .patch(`/columns/${memberCreateResponse.body.column.id}`)
      .send({
        name: "Blocked"
      });

    expect(unauthenticatedUpdate.status).toBe(401);
    expect(unauthenticatedUpdate.body.error).toBe("UNAUTHORIZED");
  });
});
