import { ProjectRole } from "@prisma/client";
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

const tasksRouter = Router();

const labelSchema = z.object({
  text: z.string().trim().min(1).max(32),
  color: z.string().trim().min(1).max(32)
});

const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Invalid date-only value");

const createTaskSchema = z.object({
  columnId: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  description: z
    .string()
    .trim()
    .max(5000)
    .optional()
    .nullable()
    .transform((value) => value || null),
  dueDate: dueDateSchema.optional().nullable(),
  isCompleted: z.boolean().optional().default(false),
  assigneeIds: z.array(z.string().min(1)).max(20).optional().default([]),
  labels: z.array(labelSchema).max(12).optional().default([])
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z
    .string()
    .trim()
    .max(5000)
    .optional()
    .nullable()
    .transform((value) => (value === undefined ? undefined : value || null)),
  dueDate: dueDateSchema.optional().nullable(),
  isCompleted: z.boolean().optional(),
  assigneeIds: z.array(z.string().min(1)).max(20).optional(),
  labels: z.array(labelSchema).max(12).optional()
});

const moveTaskSchema = z.object({
  targetColumnId: z.string().min(1),
  beforeTaskId: z.string().min(1).nullable().optional(),
  afterTaskId: z.string().min(1).nullable().optional()
});

type ProjectMemberUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: Date;
};

type SerializedTask = {
  id: string;
  projectId: string;
  columnId: string;
  createdById: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  isCompleted: boolean;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
  labels: Array<{
    id: string;
    text: string;
    color: string;
    createdAt: string;
  }>;
  assigneeIds: string[];
  subtaskCount: number;
  completedSubtaskCount: number;
  subtasks: Array<{
    id: string;
    title: string;
    isCompleted: boolean;
    orderKey: string;
    createdAt: string;
    updatedAt: string;
  }>;
};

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

function serializeProject(project: {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  createdAt: Date;
  memberships: Array<{ role: ProjectRole }>;
  _count: { memberships: number };
}) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    role: project.memberships[0]?.role ?? ProjectRole.MEMBER,
    memberCount: project._count.memberships,
    createdAt: project.createdAt.toISOString()
  };
}

function serializeMember(member: {
  role: ProjectRole;
  user: ProjectMemberUser;
}) {
  return {
    id: member.user.id,
    name: member.user.name,
    email: member.user.email,
    avatarColor: member.user.avatarColor,
    role: member.role,
    createdAt: member.user.createdAt.toISOString()
  };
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

function serializeTask(task: {
  id: string;
  projectId: string;
  columnId: string;
  createdById: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  isCompleted: boolean;
  orderKey: string;
  createdAt: Date;
  updatedAt: Date;
  labels: Array<{
    id: string;
    text: string;
    color: string;
    createdAt: Date;
  }>;
  assigneeLinks: Array<{
    userId: string;
  }>;
  subtasks: Array<{
    id: string;
    title: string;
    isCompleted: boolean;
    orderKey: string;
    createdAt: Date;
    updatedAt: Date;
  }>;
}): SerializedTask {
  return {
    id: task.id,
    projectId: task.projectId,
    columnId: task.columnId,
    createdById: task.createdById,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
    isCompleted: task.isCompleted,
    orderKey: task.orderKey,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    labels: task.labels.map((label) => ({
      id: label.id,
      text: label.text,
      color: label.color,
      createdAt: label.createdAt.toISOString()
    })),
    assigneeIds: task.assigneeLinks.map((assignee) => assignee.userId),
    subtaskCount: task.subtasks.length,
    completedSubtaskCount: task.subtasks.filter((subtask) => subtask.isCompleted)
      .length,
    subtasks: task.subtasks.map((subtask) => ({
      id: subtask.id,
      title: subtask.title,
      isCompleted: subtask.isCompleted,
      orderKey: subtask.orderKey,
      createdAt: subtask.createdAt.toISOString(),
      updatedAt: subtask.updatedAt.toISOString()
    }))
  };
}

function normalizeUniqueIds(ids: string[]) {
  return [...new Set(ids)];
}

function toDateOnlyValue(value: string | null | undefined) {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`);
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

  return {
    project,
    membership
  };
}

async function requireProjectColumn(projectId: string, columnId: string) {
  const column = await prisma.column.findUnique({
    where: {
      id: columnId
    }
  });

  if (!column || column.projectId !== projectId) {
    throw new HttpError(404, "COLUMN_NOT_FOUND", "Column not found.");
  }

  return column;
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

  await requireProjectMember(task.projectId, userId);

  return task;
}

async function validateAssigneeIds(projectId: string, assigneeIds: string[]) {
  const uniqueAssigneeIds = normalizeUniqueIds(assigneeIds);

  if (uniqueAssigneeIds.length === 0) {
    return [];
  }

  const memberships = await prisma.projectMember.findMany({
    where: {
      projectId,
      userId: {
        in: uniqueAssigneeIds
      }
    },
    select: {
      userId: true
    }
  });

  if (memberships.length !== uniqueAssigneeIds.length) {
    throw new HttpError(
      400,
      "INVALID_ASSIGNEES",
      "Task assignees must be current project members."
    );
  }

  return uniqueAssigneeIds;
}

async function fetchTask(taskId: string) {
  return prisma.task.findUniqueOrThrow({
    where: {
      id: taskId
    },
    include: {
      labels: {
        orderBy: {
          createdAt: "asc"
        }
      },
      assigneeLinks: {
        orderBy: {
          assignedAt: "asc"
        }
      },
      subtasks: {
        orderBy: {
          orderKey: "asc"
        }
      }
    }
  });
}

tasksRouter.use(attachAuthSession);
tasksRouter.use(requireAuthenticatedUser);

tasksRouter.get("/projects/:projectId/board", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const { project, membership } = await requireProjectMember(
      request.params.projectId,
      auth.user.id
    );

    const [members, columns, tasks] = await Promise.all([
      prisma.projectMember.findMany({
        where: {
          projectId: project.id
        },
        orderBy: [
          {
            role: "asc"
          },
          {
            createdAt: "asc"
          }
        ],
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarColor: true,
              createdAt: true
            }
          }
        }
      }),
      prisma.column.findMany({
        where: {
          projectId: project.id
        },
        orderBy: {
          orderKey: "asc"
        }
      }),
      prisma.task.findMany({
        where: {
          projectId: project.id
        },
        orderBy: [
          {
            columnId: "asc"
          },
          {
            orderKey: "asc"
          }
        ],
        include: {
          labels: {
            orderBy: {
              createdAt: "asc"
            }
          },
          assigneeLinks: {
            orderBy: {
              assignedAt: "asc"
            }
          },
          subtasks: {
            orderBy: {
              orderKey: "asc"
            }
          }
        }
      })
    ]);

    response.json({
      project: serializeProject({
        ...project,
        memberships: [{ role: membership.role }],
        _count: { memberships: members.length }
      }),
      members: members.map(serializeMember),
      columns: columns.map(serializeColumn),
      tasks: tasks.map(serializeTask)
    });
  } catch (error) {
    next(error);
  }
});

tasksRouter.post("/projects/:projectId/tasks", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const input = createTaskSchema.parse(request.body);
    await requireProjectMember(request.params.projectId, auth.user.id);

    const [column, assigneeIds, existingTasks] = await Promise.all([
      requireProjectColumn(request.params.projectId, input.columnId),
      validateAssigneeIds(request.params.projectId, input.assigneeIds),
      prisma.task.findMany({
        where: {
          columnId: input.columnId
        }
      })
    ]);

    const task = await prisma.$transaction(async (tx) => {
      let nextOrderKey = getOrderKeyBetween(
        null,
        existingTasks
          .slice()
          .sort((left, right) => left.orderKey.localeCompare(right.orderKey))[0]?.orderKey ?? null
      );

      if (!nextOrderKey) {
        const rebalancedTasks = rebalanceOrderKeys(existingTasks);

        if (rebalancedTasks.length > 0) {
          for (const [index, item] of rebalancedTasks.entries()) {
            await tx.task.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: buildTemporaryOrderKey(item.id, index)
              }
            });
          }

          for (const item of rebalancedTasks) {
            await tx.task.update({
              where: {
                id: item.id
              },
              data: {
                orderKey: item.orderKey
              }
            });
          }
        }

        nextOrderKey = getOrderKeyBetween(
          null,
          rebalancedTasks[0]?.orderKey ?? null
        ) ?? getRebalancedOrderKey(0);
      }

      const createdTask = await tx.task.create({
        data: {
          projectId: request.params.projectId,
          columnId: column.id,
          createdById: auth.user.id,
          title: input.title,
          description: input.description,
          dueDate: toDateOnlyValue(input.dueDate) ?? null,
          isCompleted: input.isCompleted,
          orderKey: nextOrderKey
        }
      });

      if (input.labels.length > 0) {
        await tx.taskLabel.createMany({
          data: input.labels.map((label) => ({
            taskId: createdTask.id,
            text: label.text,
            color: label.color
          }))
        });
      }

      if (assigneeIds.length > 0) {
        await tx.taskAssignee.createMany({
          data: assigneeIds.map((userId) => ({
            taskId: createdTask.id,
            userId
          }))
        });
      }

      return tx.task.findUniqueOrThrow({
        where: {
          id: createdTask.id
        },
        include: {
          labels: {
            orderBy: {
              createdAt: "asc"
            }
          },
          assigneeLinks: {
            orderBy: {
              assignedAt: "asc"
            }
          },
          subtasks: {
            orderBy: {
              orderKey: "asc"
            }
          }
        }
      });
    });

    const serializedTask = serializeTask(task);

    emitBoardEvent(request.params.projectId, "task:created", {
      projectId: request.params.projectId,
      task: serializedTask
    });

    response.status(201).json({
      task: serializedTask
    });
  } catch (error) {
    next(error);
  }
});

tasksRouter.patch("/tasks/:taskId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const input = updateTaskSchema.parse(request.body);
    const task = await requireTaskMember(request.params.taskId, auth.user.id);
    const assigneeIds =
      input.assigneeIds === undefined
        ? undefined
        : await validateAssigneeIds(task.projectId, input.assigneeIds);

    const updatedTask = await prisma.$transaction(async (tx) => {
      await tx.task.update({
        where: {
          id: task.id
        },
        data: {
          title: input.title ?? task.title,
          description:
            input.description === undefined ? task.description : input.description,
          dueDate:
            input.dueDate === undefined
              ? task.dueDate
              : (toDateOnlyValue(input.dueDate) ?? null),
          isCompleted: input.isCompleted ?? task.isCompleted
        }
      });

      if (input.labels !== undefined) {
        await tx.taskLabel.deleteMany({
          where: {
            taskId: task.id
          }
        });

        if (input.labels.length > 0) {
          await tx.taskLabel.createMany({
            data: input.labels.map((label) => ({
              taskId: task.id,
              text: label.text,
              color: label.color
            }))
          });
        }
      }

      if (assigneeIds !== undefined) {
        await tx.taskAssignee.deleteMany({
          where: {
            taskId: task.id
          }
        });

        if (assigneeIds.length > 0) {
          await tx.taskAssignee.createMany({
            data: assigneeIds.map((userId) => ({
              taskId: task.id,
              userId
            }))
          });
        }
      }

      return tx.task.findUniqueOrThrow({
        where: {
          id: task.id
        },
        include: {
          labels: {
            orderBy: {
              createdAt: "asc"
            }
          },
          assigneeLinks: {
            orderBy: {
              assignedAt: "asc"
            }
          },
          subtasks: {
            orderBy: {
              orderKey: "asc"
            }
          }
        }
      });
    });

    const serializedTask = serializeTask(updatedTask);

    emitBoardEvent(task.projectId, "task:updated", {
      projectId: task.projectId,
      task: serializedTask
    });

    response.json({
      task: serializedTask
    });
  } catch (error) {
    next(error);
  }
});

tasksRouter.patch("/tasks/:taskId/move", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const input = moveTaskSchema.parse(request.body);
    const task = await requireTaskMember(request.params.taskId, auth.user.id);
    const targetColumn = await requireProjectColumn(task.projectId, input.targetColumnId);

    const targetTasks = await prisma.task.findMany({
      where: {
        columnId: targetColumn.id
      },
      orderBy: {
        orderKey: "asc"
      }
    });

    const remainingTasks = targetTasks.filter(
      (currentTask) => currentTask.id !== task.id
    );

    if (input.beforeTaskId && input.afterTaskId) {
      const beforeIndex = remainingTasks.findIndex(
        (currentTask) => currentTask.id === input.beforeTaskId
      );
      const afterIndex = remainingTasks.findIndex(
        (currentTask) => currentTask.id === input.afterTaskId
      );

      if (beforeIndex === -1 || afterIndex === -1 || beforeIndex !== afterIndex + 1) {
        throw new HttpError(
          400,
          "INVALID_REORDER_POSITION",
          "Task reorder references must describe one insertion point."
        );
      }
    }

    let insertionIndex = remainingTasks.length;

    if (input.beforeTaskId) {
      insertionIndex = remainingTasks.findIndex(
        (currentTask) => currentTask.id === input.beforeTaskId
      );

      if (insertionIndex === -1) {
        throw new HttpError(404, "TASK_NOT_FOUND", "Reorder target task not found.");
      }
    } else if (input.afterTaskId) {
      const afterIndex = remainingTasks.findIndex(
        (currentTask) => currentTask.id === input.afterTaskId
      );

      if (afterIndex === -1) {
        throw new HttpError(404, "TASK_NOT_FOUND", "Reorder target task not found.");
      }

      insertionIndex = afterIndex + 1;
    }

    const reorderedTaskRefs = remainingTasks.map((currentTask) => ({
      id: currentTask.id
    }));
    reorderedTaskRefs.splice(insertionIndex, 0, {
      id: task.id
    });

    const previousTask = reorderedTaskRefs[insertionIndex - 1];
    const nextTask = reorderedTaskRefs[insertionIndex + 1];
    const nextOrderKey = getOrderKeyBetween(
      previousTask
        ? targetTasks.find((currentTask) => currentTask.id === previousTask.id)?.orderKey ??
            task.orderKey
        : null,
      nextTask
        ? targetTasks.find((currentTask) => currentTask.id === nextTask.id)?.orderKey ??
            task.orderKey
        : null
    );

    let updatedTask;

    if (nextOrderKey) {
      updatedTask = await prisma.task.update({
        where: {
          id: task.id
        },
        data: {
          columnId: targetColumn.id,
          orderKey: nextOrderKey
        },
        include: {
          labels: {
            orderBy: {
              createdAt: "asc"
            }
          },
          assigneeLinks: {
            orderBy: {
              assignedAt: "asc"
            }
          },
          subtasks: {
            orderBy: {
              orderKey: "asc"
            }
          }
        }
      });
    } else {
      const rebalancedTasks = rebalanceOrderKeys(
        reorderedTaskRefs
      );

      await prisma.$transaction(
        rebalancedTasks.map((item, index) =>
          prisma.task.update({
            where: {
              id: item.id
            },
            data:
              item.id === task.id
                ? {
                    columnId: targetColumn.id,
                    orderKey: buildTemporaryOrderKey(item.id, index)
                  }
                : {
                    orderKey: buildTemporaryOrderKey(item.id, index)
                  }
          })
        )
      );

      await prisma.$transaction(
        rebalancedTasks.map((item) =>
          prisma.task.update({
            where: {
              id: item.id
            },
            data:
              item.id === task.id
                ? {
                    columnId: targetColumn.id,
                    orderKey: item.orderKey
                  }
                : {
                    orderKey: item.orderKey
                  }
          })
        )
      );

      updatedTask = await fetchTask(task.id);
    }

    const serializedTask = serializeTask(updatedTask);

    emitBoardEvent(task.projectId, "task:moved", {
      projectId: task.projectId,
      task: serializedTask
    });

    response.json({
      task: serializedTask
    });
  } catch (error) {
    next(error);
  }
});

tasksRouter.delete("/tasks/:taskId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const task = await requireTaskMember(request.params.taskId, auth.user.id);

    await prisma.task.delete({
      where: {
        id: task.id
      }
    });

    emitBoardEvent(task.projectId, "task:deleted", {
      projectId: task.projectId,
      taskId: task.id
    });

    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

export { tasksRouter };
