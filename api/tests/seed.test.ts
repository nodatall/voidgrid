import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_PROJECT_COLUMNS,
  seedDefaultColumns
} from "../prisma/seed.js";

describe("seedDefaultColumns", () => {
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
});
