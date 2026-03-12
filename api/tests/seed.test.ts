import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "../src/lib/prisma.js";
import {
  ensureTestDatabase,
  resetDatabase,
  shadowDatabaseUrl,
  testDatabaseUrl
} from "./helpers/database.js";

import {
  DEFAULT_PROJECT_COLUMNS,
  seedDevelopmentProject,
  seedDefaultColumns
} from "../prisma/seed.js";

process.env.DATABASE_URL ??= testDatabaseUrl;
process.env.SHADOW_DATABASE_URL ??= shadowDatabaseUrl;
process.env.NODE_ENV = "test";

describe("seedDefaultColumns", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("uses the canonical three-column Kanban defaults", () => {
    expect(DEFAULT_PROJECT_COLUMNS).toEqual([
      { name: "To Do", accentColor: "lime", orderKey: "a0" },
      { name: "In Progress", accentColor: "cyan", orderKey: "a1" },
      { name: "Done", accentColor: "violet", orderKey: "a2" }
    ]);
  });

  it("writes the default columns inside the provided transaction scope", async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 3 });
    const tx = {
      column: {
        createMany
      }
    };

    await seedDefaultColumns(tx as never, "project_123");

    expect(createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: [
        {
          projectId: "project_123",
          name: "To Do",
          accentColor: "lime",
          orderKey: "a0"
        },
        {
          projectId: "project_123",
          name: "In Progress",
          accentColor: "cyan",
          orderKey: "a1"
        },
        {
          projectId: "project_123",
          name: "Done",
          accentColor: "violet",
          orderKey: "a2"
        }
      ]
    });
  });

  it("creates the development project with default memberships and columns", async () => {
    const project = await seedDevelopmentProject();

    const persistedProject = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
      include: {
        memberships: true,
        columns: {
          orderBy: {
            orderKey: "asc"
          }
        }
      }
    });

    expect(persistedProject.memberships).toHaveLength(2);
    expect(
      persistedProject.memberships.map((membership) => membership.role).sort()
    ).toEqual(["MEMBER", "OWNER"]);
    expect(
      persistedProject.columns.map((column) => ({
        name: column.name,
        accentColor: column.accentColor,
        orderKey: column.orderKey
      }))
    ).toEqual(DEFAULT_PROJECT_COLUMNS);
  });
});
