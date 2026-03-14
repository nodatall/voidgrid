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
import {
  attachAuthSession,
  requireAuthenticatedUser
} from "../../auth/middleware.js";
import type { AuthSession } from "../../auth/session.js";

const subtasksRouter = Router();

const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160)
});

const updateSubtaskSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    isCompleted: z.boolean().optional()
  })
  .refine(
    (input) => input.title !== undefined || input.isCompleted !== undefined,
    "At least one field must be updated."
  );

const reorderSubtasksSchema = z.object({
  subtaskId: z.string().min(1),
  beforeSubtaskId: z.string().min(1).nullable().optional(),
  afterSubtaskId: z.string().min(1).nullable().optional()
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

function serializeSubtask(subtask: {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  orderKey: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: subtask.id,
    taskId: subtask.taskId,
    title: subtask.title,
    isCompleted: subtask.isCompleted,
    orderKey: subtask.orderKey,
    createdAt: subtask.createdAt.toISOString(),
    updatedAt: subtask.updatedAt.toISOString()
  };
}

async function requireTaskMember(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({
    where: {
      id: taskId
    }
  });

  if (!task) {
    throw new HttpError(404, "TASK_NOT_FOUND", "Task not found.");
  }

  const membership = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId: task.projectId,
        userId
      }
    }
  });

  if (!membership) {
    throw new HttpError(403, "FORBIDDEN", "Project access is not allowed.");
  }

  return task;
}

async function requireSubtaskMember(subtaskId: string, userId: string) {
  const subtask = await prisma.subtask.findUnique({
    where: {
      id: subtaskId
    },
    include: {
      task: true
    }
  });

  if (!subtask) {
    throw new HttpError(404, "SUBTASK_NOT_FOUND", "Subtask not found.");
  }

  const membership = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId: subtask.task.projectId,
        userId
      }
    }
  });

  if (!membership) {
    throw new HttpError(403, "FORBIDDEN", "Project access is not allowed.");
  }

  return subtask;
}

subtasksRouter.use(attachAuthSession);
subtasksRouter.use(requireAuthenticatedUser);

subtasksRouter.post("/tasks/:taskId/subtasks", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const input = createSubtaskSchema.parse(request.body);
    await requireTaskMember(request.params.taskId, auth.user.id);

    const existingSubtasks = await prisma.subtask.findMany({
      where: {
        taskId: request.params.taskId
      }
    });

    let nextOrderKey = getOrderKeyBetween(
      existingSubtasks
        .slice()
        .sort((left, right) => left.orderKey.localeCompare(right.orderKey))
        .at(-1)?.orderKey ?? null,
      null
    );

    if (!nextOrderKey) {
      const rebalancedSubtasks = rebalanceOrderKeys(existingSubtasks);

      if (rebalancedSubtasks.length > 0) {
        await prisma.$transaction(
          rebalancedSubtasks.map((item, index) =>
            prisma.subtask.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: buildTemporaryOrderKey(item.id, index)
              }
            })
          )
        );

        await prisma.$transaction(
          rebalancedSubtasks.map((item) =>
            prisma.subtask.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: item.orderKey
              }
            })
          )
        );
      }

      nextOrderKey = getRebalancedOrderKey(rebalancedSubtasks.length);
    }

    const subtask = await prisma.subtask.create({
      data: {
        taskId: request.params.taskId,
        title: input.title,
        orderKey: nextOrderKey
      }
    });

    const serializedSubtask = serializeSubtask(subtask);
    const task = await prisma.task.findUniqueOrThrow({
      where: { id: subtask.taskId },
      select: {
        projectId: true
      }
    });

    emitBoardEvent(task.projectId, "subtask:changed", {
      projectId: task.projectId,
      taskId: subtask.taskId,
      action: "created",
      subtask: serializedSubtask
    });

    response.status(201).json({
      subtask: serializedSubtask
    });
  } catch (error) {
    next(error);
  }
});

subtasksRouter.patch("/subtasks/:subtaskId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const input = updateSubtaskSchema.parse(request.body);
    const subtask = await requireSubtaskMember(request.params.subtaskId, auth.user.id);

    const updatedSubtask = await prisma.subtask.update({
      where: {
        id: subtask.id
      },
      data: {
        title: input.title ?? subtask.title,
        isCompleted: input.isCompleted ?? subtask.isCompleted
      }
    });

    const serializedSubtask = serializeSubtask(updatedSubtask);

    emitBoardEvent(subtask.task.projectId, "subtask:changed", {
      projectId: subtask.task.projectId,
      taskId: updatedSubtask.taskId,
      action: "updated",
      subtask: serializedSubtask
    });

    response.json({
      subtask: serializedSubtask
    });
  } catch (error) {
    next(error);
  }
});

subtasksRouter.patch(
  "/tasks/:taskId/subtasks/reorder",
  async (request, response, next) => {
    try {
      const auth = getRequiredAuth(response);
      const input = reorderSubtasksSchema.parse(request.body);
      await requireTaskMember(request.params.taskId, auth.user.id);

      const subtasks = await prisma.subtask.findMany({
        where: {
          taskId: request.params.taskId
        },
        orderBy: {
          orderKey: "asc"
        }
      });

      const movedSubtask = subtasks.find(
        (currentSubtask) => currentSubtask.id === input.subtaskId
      );

      if (!movedSubtask) {
        throw new HttpError(404, "SUBTASK_NOT_FOUND", "Subtask not found.");
      }

      const remainingSubtasks = subtasks.filter(
        (currentSubtask) => currentSubtask.id !== input.subtaskId
      );

      if (!input.beforeSubtaskId && !input.afterSubtaskId) {
        response.json({
          subtask: serializeSubtask(movedSubtask)
        });

        return;
      }

      if (input.beforeSubtaskId && input.afterSubtaskId) {
        const beforeIndex = remainingSubtasks.findIndex(
          (currentSubtask) => currentSubtask.id === input.beforeSubtaskId
        );
        const afterIndex = remainingSubtasks.findIndex(
          (currentSubtask) => currentSubtask.id === input.afterSubtaskId
        );

        if (beforeIndex === -1 || afterIndex === -1 || beforeIndex !== afterIndex + 1) {
          throw new HttpError(
            400,
            "INVALID_REORDER_POSITION",
            "Subtask reorder references must describe one insertion point."
          );
        }
      }

      let insertionIndex = remainingSubtasks.length;

      if (input.beforeSubtaskId) {
        insertionIndex = remainingSubtasks.findIndex(
          (currentSubtask) => currentSubtask.id === input.beforeSubtaskId
        );

        if (insertionIndex === -1) {
          throw new HttpError(
            404,
            "SUBTASK_NOT_FOUND",
            "Reorder target subtask not found."
          );
        }
      } else if (input.afterSubtaskId) {
        const afterIndex = remainingSubtasks.findIndex(
          (currentSubtask) => currentSubtask.id === input.afterSubtaskId
        );

        if (afterIndex === -1) {
          throw new HttpError(
            404,
            "SUBTASK_NOT_FOUND",
            "Reorder target subtask not found."
          );
        }

        insertionIndex = afterIndex + 1;
      }

      const reorderedRefs = remainingSubtasks.map((currentSubtask) => ({
        id: currentSubtask.id
      }));
      reorderedRefs.splice(insertionIndex, 0, { id: movedSubtask.id });

      const previousSubtask = reorderedRefs[insertionIndex - 1];
      const nextSubtask = reorderedRefs[insertionIndex + 1];
      const nextOrderKey = getOrderKeyBetween(
        previousSubtask
          ? subtasks.find((currentSubtask) => currentSubtask.id === previousSubtask.id)
              ?.orderKey ?? movedSubtask.orderKey
          : null,
        nextSubtask
          ? subtasks.find((currentSubtask) => currentSubtask.id === nextSubtask.id)
              ?.orderKey ?? movedSubtask.orderKey
          : null
      );

      let updatedSubtask;

      if (nextOrderKey) {
        updatedSubtask = await prisma.subtask.update({
          where: {
            id: movedSubtask.id
          },
          data: {
            orderKey: nextOrderKey
          }
        });
      } else {
        const rebalancedSubtasks = rebalanceOrderKeys(reorderedRefs);

        await prisma.$transaction(
          rebalancedSubtasks.map((item, index) =>
            prisma.subtask.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: buildTemporaryOrderKey(item.id, index)
              }
            })
          )
        );

        await prisma.$transaction(
          rebalancedSubtasks.map((item) =>
            prisma.subtask.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: item.orderKey
              }
            })
          )
        );

        updatedSubtask = await prisma.subtask.findUniqueOrThrow({
          where: {
            id: movedSubtask.id
          }
        });
      }

      const serializedSubtask = serializeSubtask(updatedSubtask);
      const task = await prisma.task.findUniqueOrThrow({
        where: { id: request.params.taskId },
        select: { projectId: true }
      });

      emitBoardEvent(task.projectId, "subtask:changed", {
        projectId: task.projectId,
        taskId: request.params.taskId,
        action: "reordered",
        subtask: serializedSubtask
      });

      response.json({
        subtask: serializedSubtask
      });
    } catch (error) {
      next(error);
    }
  }
);

subtasksRouter.delete("/subtasks/:subtaskId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const subtask = await requireSubtaskMember(request.params.subtaskId, auth.user.id);

    await prisma.subtask.delete({
      where: {
        id: subtask.id
      }
    });

    emitBoardEvent(subtask.task.projectId, "subtask:changed", {
      projectId: subtask.task.projectId,
      taskId: subtask.taskId,
      action: "deleted",
      subtaskId: subtask.id
    });

    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

export { subtasksRouter };
