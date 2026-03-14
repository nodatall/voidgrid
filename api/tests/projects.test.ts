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

async function registerUser(
  name: string,
  email: string
) {
  const agent = request.agent(createApp());
  const response = await agent.post("/auth/register").send({
    name,
    email,
    password: "password123"
  });

  expect(response.status).toBe(201);

  return agent;
}

describe("project routes", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates projects, seeds default columns, and lists project details for members", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");

    const createResponse = await ownerAgent.post("/projects").send({
      name: "Platform Rewrite",
      description: "Project shell"
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.project).toMatchObject({
      name: "Platform Rewrite",
      description: "Project shell",
      role: "OWNER",
      memberCount: 1
    });

    const projectId = createResponse.body.project.id as string;

    const storedColumns = await prisma.column.findMany({
      where: { projectId },
      orderBy: { orderKey: "asc" }
    });

    expect(
      storedColumns.map((column) => ({
        name: column.name,
        accentColor: column.accentColor
      }))
    ).toEqual([
      { name: "To Do", accentColor: "lime" },
      { name: "In Progress", accentColor: "cyan" },
      { name: "Done", accentColor: "violet" }
    ]);

    const listResponse = await ownerAgent.get("/projects");
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.projects).toHaveLength(1);

    const detailResponse = await ownerAgent.get(`/projects/${projectId}`);
    expect(detailResponse.status).toBe(200);
    expect(detailResponse.body.project).toMatchObject({
      id: projectId,
      name: "Platform Rewrite",
      role: "OWNER",
      memberCount: 1
    });
    expect(detailResponse.body.members).toHaveLength(1);
  });

  it("lets owners manage members and blocks non-owner membership or deletion changes", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    const memberAgent = await registerUser("Member User", "member@voidgrid.dev");

    const createResponse = await ownerAgent.post("/projects").send({
      name: "Ops Project"
    });
    const projectId = createResponse.body.project.id as string;

    const addMemberResponse = await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({
        email: "member@voidgrid.dev"
      });

    expect(addMemberResponse.status).toBe(201);
    expect(addMemberResponse.body.member).toMatchObject({
      email: "member@voidgrid.dev",
      role: "MEMBER"
    });

    const memberRecord = await prisma.user.findUniqueOrThrow({
      where: { email: "member@voidgrid.dev" }
    });

    const memberDetailResponse = await memberAgent.get(`/projects/${projectId}`);
    expect(memberDetailResponse.status).toBe(200);

    const addMemberAsNonOwner = await memberAgent
      .post(`/projects/${projectId}/members`)
      .send({
        email: "owner@voidgrid.dev"
      });

    expect(addMemberAsNonOwner.status).toBe(403);
    expect(addMemberAsNonOwner.body.error).toBe("FORBIDDEN");

    const ownerRecord = await prisma.user.findUniqueOrThrow({
      where: { email: "owner@voidgrid.dev" }
    });

    const removeOwnerResponse = await ownerAgent.delete(
      `/projects/${projectId}/members/${ownerRecord.id}`
    );

    expect(removeOwnerResponse.status).toBe(400);
    expect(removeOwnerResponse.body.error).toBe("OWNER_REMOVAL_FORBIDDEN");

    const removeMemberResponse = await ownerAgent.delete(
      `/projects/${projectId}/members/${memberRecord.id}`
    );

    expect(removeMemberResponse.status).toBe(204);

    const memberAfterRemoval = await memberAgent.get(`/projects/${projectId}`);
    expect(memberAfterRemoval.status).toBe(403);

    await ownerAgent.post(`/projects/${projectId}/members`).send({
      email: "member@voidgrid.dev"
    });

    const deleteAsNonOwner = await memberAgent.delete(`/projects/${projectId}`);
    expect(deleteAsNonOwner.status).toBe(403);

    const deleteAsOwner = await ownerAgent.delete(`/projects/${projectId}`);
    expect(deleteAsOwner.status).toBe(204);

    const listResponse = await ownerAgent.get("/projects");
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.projects).toHaveLength(0);
  });

  it("rejects unauthorized project access and unknown or duplicate member changes", async () => {
    const ownerAgent = await registerUser("Owner User", "owner@voidgrid.dev");
    await registerUser("Existing User", "existing@voidgrid.dev");

    const createResponse = await ownerAgent.post("/projects").send({
      name: "Compliance"
    });
    const projectId = createResponse.body.project.id as string;

    const unauthorizedList = await request(createApp()).get("/projects");
    expect(unauthorizedList.status).toBe(401);

    const unknownMemberResponse = await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({
        email: "missing@voidgrid.dev"
      });

    expect(unknownMemberResponse.status).toBe(404);
    expect(unknownMemberResponse.body.error).toBe("USER_NOT_FOUND");

    const firstAddResponse = await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({
        email: "existing@voidgrid.dev"
      });

    expect(firstAddResponse.status).toBe(201);

    const duplicateAddResponse = await ownerAgent
      .post(`/projects/${projectId}/members`)
      .send({
        email: "existing@voidgrid.dev"
      });

    expect(duplicateAddResponse.status).toBe(409);
    expect(duplicateAddResponse.body.error).toBe("MEMBER_EXISTS");
  });
});
