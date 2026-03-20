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

describe("task routes", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("hydrates the board and persists task create, update, and delete behavior", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const memberAgent = await registerUser("Member User", "member@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Platform");

    await ownerAgent.post(`/projects/${projectId}/members`).send({
      email: "member@voidgrid.dev"
    });

    const [todoColumn] = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });
    const member = await prisma.user.findUniqueOrThrow({
      where: { email: "member@voidgrid.dev" }
    });

    const createResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Ship board hydration",
      description: "Wire the project board payload.",
      dueDate: "2026-03-20",
      assigneeIds: [member.id],
      labels: [
        { text: "backend", color: "cyan" },
        { text: "mvp", color: "lime" }
      ]
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.task).toMatchObject({
      columnId: todoColumn!.id,
      title: "Ship board hydration",
      description: "Wire the project board payload.",
      dueDate: "2026-03-20",
      isCompleted: false,
      assigneeIds: [member.id]
    });
    expect(createResponse.body.task.labels).toHaveLength(2);

    const taskId = createResponse.body.task.id as string;

    const boardResponse = await memberAgent.get(`/projects/${projectId}/board`);

    expect(boardResponse.status).toBe(200);
    expect(boardResponse.body.project).toMatchObject({
      id: projectId,
      memberCount: 2
    });
    expect(boardResponse.body.members).toHaveLength(2);
    expect(boardResponse.body.columns).toHaveLength(3);
    expect(boardResponse.body.tasks).toHaveLength(1);
    expect(boardResponse.body.tasks[0]).toMatchObject({
      id: taskId,
      title: "Ship board hydration",
      isCompleted: false,
      assigneeIds: [member.id]
    });

    const updateResponse = await ownerAgent.patch(`/tasks/${taskId}`).send({
      title: "Ship board payload",
      description: "",
      dueDate: null,
      isCompleted: true,
      assigneeIds: [],
      labels: [{ text: "api", color: "violet" }]
    });

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.task).toMatchObject({
      title: "Ship board payload",
      description: null,
      dueDate: null,
      isCompleted: true,
      assigneeIds: []
    });
    expect(updateResponse.body.task.labels).toEqual([
      expect.objectContaining({
        text: "api",
        color: "violet"
      })
    ]);

    const persistedTask = await prisma.task.findUniqueOrThrow({
      where: { id: taskId },
      include: {
        labels: true,
        assigneeLinks: true
      }
    });

    expect(persistedTask.labels).toHaveLength(1);
    expect(persistedTask.assigneeLinks).toHaveLength(0);
    expect(persistedTask.isCompleted).toBe(true);

    const deleteResponse = await memberAgent.delete(`/tasks/${taskId}`);

    expect(deleteResponse.status).toBe(204);
    expect(await prisma.task.count()).toBe(0);
  });

  it("moves tasks within and across columns while keeping persisted order", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Task Moves");
    const columns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    const firstTaskResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: columns[0]!.id,
      title: "First task"
    });
    const secondTaskResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: columns[0]!.id,
      title: "Second task"
    });

    const firstTaskId = firstTaskResponse.body.task.id as string;
    const secondTaskId = secondTaskResponse.body.task.id as string;

    const reorderWithinColumn = await ownerAgent.patch(`/tasks/${secondTaskId}/move`).send({
      targetColumnId: columns[0]!.id,
      beforeTaskId: firstTaskId
    });

    expect(reorderWithinColumn.status).toBe(200);

    const reorderedTasks = await prisma.task.findMany({
      where: { columnId: columns[0]!.id },
      orderBy: { orderKey: "asc" }
    });

    expect(reorderedTasks.map((task) => task.id)).toEqual([
      secondTaskId,
      firstTaskId
    ]);

    const moveAcrossColumns = await ownerAgent.patch(`/tasks/${firstTaskId}/move`).send({
      targetColumnId: columns[2]!.id
    });

    expect(moveAcrossColumns.status).toBe(200);
    expect(moveAcrossColumns.body.task.columnId).toBe(columns[2]!.id);

    const movedTask = await prisma.task.findUniqueOrThrow({
      where: { id: firstTaskId }
    });

    expect(movedTask.columnId).toBe(columns[2]!.id);

    const targetColumnTasks = await prisma.task.findMany({
      where: { columnId: columns[2]!.id },
      orderBy: { orderKey: "asc" }
    });

    expect(targetColumnTasks.map((task) => task.id)).toEqual([firstTaskId]);
  });

  it("creates new tasks at the top of the target column", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Top Insert");
    const [todoColumn] = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    const firstTaskResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Existing task"
    });
    const secondTaskResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Newest task"
    });

    expect(firstTaskResponse.status).toBe(201);
    expect(secondTaskResponse.status).toBe(201);

    const orderedTasks = await prisma.task.findMany({
      where: { columnId: todoColumn!.id },
      orderBy: { orderKey: "asc" }
    });

    expect(orderedTasks.map((task) => task.title)).toEqual([
      "Newest task",
      "Existing task"
    ]);
  });

  it("rejects invalid due dates, invalid assignees, and outsider access", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const outsiderAgent = await registerUser("Outsider User", "outsider@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Validation");

    const [todoColumn] = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });
    const outsider = await prisma.user.findUniqueOrThrow({
      where: { email: "outsider@voidgrid.dev" }
    });

    const invalidDateResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Bad date",
      dueDate: "2026-02-31"
    });

    expect(invalidDateResponse.status).toBe(400);
    expect(invalidDateResponse.body.error).toBe("VALIDATION_ERROR");

    const invalidAssigneeResponse = await ownerAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Bad assignee",
      assigneeIds: [outsider.id]
    });

    expect(invalidAssigneeResponse.status).toBe(400);
    expect(invalidAssigneeResponse.body.error).toBe("INVALID_ASSIGNEES");

    const outsiderBoardResponse = await outsiderAgent.get(`/projects/${projectId}/board`);
    expect(outsiderBoardResponse.status).toBe(403);

    const outsiderTaskResponse = await outsiderAgent.post(`/projects/${projectId}/tasks`).send({
      columnId: todoColumn!.id,
      title: "Forbidden task"
    });

    expect(outsiderTaskResponse.status).toBe(403);

    const unauthenticatedDelete = await request(createApp()).delete("/tasks/missing");
    expect(unauthenticatedDelete.status).toBe(401);
  });
});
