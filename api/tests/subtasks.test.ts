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

async function createTask(
  agent: ReturnType<typeof request.agent>,
  projectId: string,
  title = "Parent task"
) {
  const [column] = await prisma.column.findMany({
    where: { projectId },
    orderBy: { orderKey: "asc" }
  });

  const response = await agent.post(`/projects/${projectId}/tasks`).send({
    columnId: column!.id,
    title
  });

  expect(response.status).toBe(201);

  return response.body.task.id as string;
}

describe("subtask routes", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates, updates, reorders, and deletes subtasks while exposing task progress", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const memberAgent = await registerUser("Member User", "member@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Subtasks");
    const taskId = await createTask(ownerAgent, projectId, "Plan release");

    await ownerAgent.post(`/projects/${projectId}/members`).send({
      email: "member@voidgrid.dev"
    });

    const firstCreate = await ownerAgent.post(`/tasks/${taskId}/subtasks`).send({
      title: "Draft checklist"
    });
    const secondCreate = await ownerAgent.post(`/tasks/${taskId}/subtasks`).send({
      title: "Review rollout"
    });

    expect(firstCreate.status).toBe(201);
    expect(secondCreate.status).toBe(201);

    const firstSubtaskId = firstCreate.body.subtask.id as string;
    const secondSubtaskId = secondCreate.body.subtask.id as string;

    const updatedSubtask = await memberAgent.patch(`/subtasks/${firstSubtaskId}`).send({
      title: "Draft release checklist",
      isCompleted: true
    });

    expect(updatedSubtask.status).toBe(200);
    expect(updatedSubtask.body.subtask).toMatchObject({
      id: firstSubtaskId,
      title: "Draft release checklist",
      isCompleted: true
    });

    const reorderResponse = await ownerAgent
      .patch(`/tasks/${taskId}/subtasks/reorder`)
      .send({
        subtaskId: secondSubtaskId,
        beforeSubtaskId: firstSubtaskId
      });

    expect(reorderResponse.status).toBe(200);
    expect(reorderResponse.body.subtask.id).toBe(secondSubtaskId);

    const boardResponse = await memberAgent.get(`/projects/${projectId}/board`);

    expect(boardResponse.status).toBe(200);
    expect(boardResponse.body.tasks[0]).toMatchObject({
      id: taskId,
      subtaskCount: 2,
      completedSubtaskCount: 1
    });
    expect(
      boardResponse.body.tasks[0].subtasks.map(
        (subtask: { id: string }) => subtask.id
      )
    ).toEqual([secondSubtaskId, firstSubtaskId]);

    const deleteResponse = await ownerAgent.delete(`/subtasks/${firstSubtaskId}`);

    expect(deleteResponse.status).toBe(204);

    const refreshedBoardResponse = await ownerAgent.get(`/projects/${projectId}/board`);

    expect(refreshedBoardResponse.status).toBe(200);
    expect(refreshedBoardResponse.body.tasks[0]).toMatchObject({
      id: taskId,
      subtaskCount: 1,
      completedSubtaskCount: 0
    });
    expect(refreshedBoardResponse.body.tasks[0].subtasks).toHaveLength(1);
  });

  it("rejects outsider and invalid reorder access for subtasks", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const outsiderAgent = await registerUser("Outsider User", "outsider@voidgrid.dev");
    const projectId = await createProject(ownerAgent, "Subtask Access");
    const taskId = await createTask(ownerAgent, projectId, "Secure task");

    const createResponse = await ownerAgent.post(`/tasks/${taskId}/subtasks`).send({
      title: "Protected subtask"
    });

    expect(createResponse.status).toBe(201);

    const subtaskId = createResponse.body.subtask.id as string;

    const outsiderUpdate = await outsiderAgent.patch(`/subtasks/${subtaskId}`).send({
      isCompleted: true
    });

    expect(outsiderUpdate.status).toBe(403);
    expect(outsiderUpdate.body.error).toBe("FORBIDDEN");

    const invalidReorder = await ownerAgent
      .patch(`/tasks/${taskId}/subtasks/reorder`)
      .send({
        subtaskId,
        beforeSubtaskId: "missing-subtask"
      });

    expect(invalidReorder.status).toBe(404);
    expect(invalidReorder.body.error).toBe("SUBTASK_NOT_FOUND");

    const unauthenticatedDelete = await request(createApp()).delete(
      `/subtasks/${subtaskId}`
    );

    expect(unauthenticatedDelete.status).toBe(401);
  });
});
