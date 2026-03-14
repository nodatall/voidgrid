import { Router } from "express";
import { z } from "zod";

import { HttpError } from "../../../lib/errors.js";
import {
  buildTemporaryOrderKey,
  getOrderKeyBetween,
  getRebalancedOrderKey,
  rebalanceOrderKeys
} from "../../../lib/orderKeys.js";
import { prisma } from "../../../lib/prisma.js";
import { emitBoardEvent } from "../events/broker.js";
import { attachAuthSession, requireAuthenticatedUser } from "../../auth/middleware.js";
import type { AuthSession } from "../../auth/session.js";

const columnsRouter = Router();

const accentColorSchema = z.enum([
  "lime",
  "cyan",
  "violet",
  "amber",
  "rose",
  "orange",
  "blue"
]);

const createColumnSchema = z.object({
  name: z.string().trim().min(1).max(80),
  accentColor: accentColorSchema
});

const updateColumnSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  accentColor: accentColorSchema.optional()
});

const reorderColumnsSchema = z.object({
  columnId: z.string().min(1),
  beforeColumnId: z.string().min(1).nullable().optional(),
  afterColumnId: z.string().min(1).nullable().optional()
});

function getRequiredAuth(response: {
  locals: {
    auth: AuthSession | null;
  };
}) {
  const auth = response.locals.auth;

  if (!auth) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }

  return auth;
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

async function requireProjectMember(projectId: string, userId: string) {
  const [project, membership] = await Promise.all([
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
    })
  ]);

  if (!project) {
    throw new HttpError(404, "PROJECT_NOT_FOUND", "Project not found.");
  }

  if (!membership) {
    throw new HttpError(403, "FORBIDDEN", "Project access is not allowed.");
  }

  return project;
}

async function requireColumnMember(columnId: string, userId: string) {
  const column = await prisma.column.findUnique({
    where: { id: columnId }
  });

  if (!column) {
    throw new HttpError(404, "COLUMN_NOT_FOUND", "Column not found.");
  }

  await requireProjectMember(column.projectId, userId);

  return column;
}

columnsRouter.use(attachAuthSession);
columnsRouter.use(requireAuthenticatedUser);

columnsRouter.post("/projects/:projectId/columns", async (request, response, next) => {
  try {
    const input = createColumnSchema.parse(request.body);
    const auth = getRequiredAuth(response);
    await requireProjectMember(request.params.projectId, auth.user.id);

    const existingColumns = await prisma.column.findMany({
      where: {
        projectId: request.params.projectId
      }
    });

    let nextOrderKey = getOrderKeyBetween(
      existingColumns
        .slice()
        .sort((left, right) => left.orderKey.localeCompare(right.orderKey))
        .at(-1)?.orderKey ?? null,
      null
    );

    if (!nextOrderKey) {
      const rebalancedColumns = rebalanceOrderKeys(existingColumns);

      if (rebalancedColumns.length > 0) {
        await prisma.$transaction(
          rebalancedColumns.map((column, index) =>
            prisma.column.update({
              where: { id: column.id },
              data: { orderKey: buildTemporaryOrderKey(column.id, index) }
            })
          )
        );

        await prisma.$transaction(
          rebalancedColumns.map((column) =>
            prisma.column.update({
              where: { id: column.id },
              data: { orderKey: column.orderKey }
            })
          )
        );
      }

      nextOrderKey = getRebalancedOrderKey(rebalancedColumns.length);
    }

    const column = await prisma.column.create({
      data: {
        projectId: request.params.projectId,
        name: input.name,
        accentColor: input.accentColor,
        orderKey: nextOrderKey
      }
    });

    emitBoardEvent(request.params.projectId, "column:created", {
      projectId: request.params.projectId,
      column: serializeColumn(column)
    });

    response.status(201).json({
      column: serializeColumn(column)
    });
  } catch (error) {
    next(error);
  }
});

columnsRouter.patch("/columns/:columnId", async (request, response, next) => {
  try {
    const input = updateColumnSchema.parse(request.body);
    const auth = getRequiredAuth(response);
    const column = await requireColumnMember(request.params.columnId, auth.user.id);

    const updatedColumn = await prisma.column.update({
      where: {
        id: column.id
      },
      data: {
        name: input.name ?? column.name,
        accentColor: input.accentColor ?? column.accentColor
      }
    });

    emitBoardEvent(updatedColumn.projectId, "column:updated", {
      projectId: updatedColumn.projectId,
      column: serializeColumn(updatedColumn)
    });

    response.json({
      column: serializeColumn(updatedColumn)
    });
  } catch (error) {
    next(error);
  }
});

columnsRouter.patch(
  "/projects/:projectId/columns/reorder",
  async (request, response, next) => {
    try {
      const input = reorderColumnsSchema.parse(request.body);
      const auth = getRequiredAuth(response);
      await requireProjectMember(request.params.projectId, auth.user.id);

      const columns = await prisma.column.findMany({
        where: {
          projectId: request.params.projectId
        },
        orderBy: {
          orderKey: "asc"
        }
      });

      const movedColumn = columns.find((column) => column.id === input.columnId);

      if (!movedColumn) {
        throw new HttpError(404, "COLUMN_NOT_FOUND", "Column not found.");
      }

      const remainingColumns = columns.filter((column) => column.id !== input.columnId);

      if (!input.beforeColumnId && !input.afterColumnId) {
        response.json({
          column: serializeColumn(movedColumn)
        });

        return;
      }

      let insertionIndex = remainingColumns.length;

      if (input.beforeColumnId) {
        insertionIndex = remainingColumns.findIndex(
          (column) => column.id === input.beforeColumnId
        );

        if (insertionIndex === -1) {
          throw new HttpError(404, "COLUMN_NOT_FOUND", "Reorder target column not found.");
        }
      } else if (input.afterColumnId) {
        const afterIndex = remainingColumns.findIndex(
          (column) => column.id === input.afterColumnId
        );

        if (afterIndex === -1) {
          throw new HttpError(404, "COLUMN_NOT_FOUND", "Reorder target column not found.");
        }

        insertionIndex = afterIndex + 1;
      }

      if (input.beforeColumnId && input.afterColumnId) {
        const expectedAfterIndex = remainingColumns.findIndex(
          (column) => column.id === input.afterColumnId
        );

        if (expectedAfterIndex === -1 || insertionIndex !== expectedAfterIndex + 1) {
          throw new HttpError(
            400,
            "INVALID_REORDER_POSITION",
            "Column reorder references must describe one insertion point."
          );
        }
      }

      const reorderedColumns = [...remainingColumns];
      reorderedColumns.splice(insertionIndex, 0, movedColumn);

      const previousColumn = reorderedColumns[insertionIndex - 1] ?? null;
      const nextColumn = reorderedColumns[insertionIndex + 1] ?? null;
      const nextOrderKey = getOrderKeyBetween(
        previousColumn?.orderKey ?? null,
        nextColumn?.orderKey ?? null
      );

      let updatedColumn;

      if (nextOrderKey) {
        updatedColumn = await prisma.column.update({
          where: {
            id: movedColumn.id
          },
          data: {
            orderKey: nextOrderKey
          }
        });
      } else {
        const rebalancedColumns = rebalanceOrderKeys(reorderedColumns);

        await prisma.$transaction(
          rebalancedColumns.map((column, index) =>
            prisma.column.update({
              where: { id: column.id },
              data: { orderKey: buildTemporaryOrderKey(column.id, index) }
            })
          )
        );

        await prisma.$transaction(
          rebalancedColumns.map((column) =>
            prisma.column.update({
              where: { id: column.id },
              data: { orderKey: column.orderKey }
            })
          )
        );

        const balancedColumn = rebalancedColumns.find(
          (column) => column.id === movedColumn.id
        );

        updatedColumn = await prisma.column.findUniqueOrThrow({
          where: { id: balancedColumn?.id ?? movedColumn.id }
        });
      }

      const serializedColumn = serializeColumn(updatedColumn);

      emitBoardEvent(request.params.projectId, "column:reordered", {
        projectId: request.params.projectId,
        column: serializedColumn
      });

      response.json({
        column: serializedColumn
      });
    } catch (error) {
      next(error);
    }
  }
);

columnsRouter.delete("/columns/:columnId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const column = await requireColumnMember(request.params.columnId, auth.user.id);

    const [taskCount, columnCount] = await Promise.all([
      prisma.task.count({
        where: {
          columnId: column.id
        }
      }),
      prisma.column.count({
        where: {
          projectId: column.projectId
        }
      })
    ]);

    if (taskCount > 0) {
      throw new HttpError(
        400,
        "COLUMN_NOT_EMPTY",
        "Columns with tasks cannot be deleted."
      );
    }

    if (columnCount <= 1) {
      throw new HttpError(
        400,
        "LAST_COLUMN_FORBIDDEN",
        "Projects must retain at least one column."
      );
    }

    await prisma.column.delete({
      where: {
        id: column.id
      }
    });

    emitBoardEvent(column.projectId, "column:deleted", {
      projectId: column.projectId,
      columnId: column.id
    });

    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

export { columnsRouter };
