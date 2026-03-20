import { ProjectRole } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";

import { HttpError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { emitBoardEvent } from "../board/events/broker.js";
import type { AuthSession } from "../auth/session.js";
import { requireAuthenticatedUser, attachAuthSession } from "../auth/middleware.js";
import { seedDefaultColumns } from "../../../prisma/seed.js";

const projectsRouter = Router();

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().or(z.literal(""))
});

const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().or(z.literal(""))
});

const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email()
});

function serializeProjectListItem(project: {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  memberships: Array<{ role: ProjectRole }>;
  _count: { memberships: number };
}) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    role: project.memberships[0]?.role ?? ProjectRole.MEMBER,
    memberCount: project._count.memberships,
    createdAt: project.createdAt.toISOString()
  };
}

function serializeProjectDetail(project: {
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
  user: {
    id: string;
    name: string;
    email: string;
    avatarColor: string;
    createdAt: Date;
  };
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

async function getProjectMembership(projectId: string, userId: string) {
  return prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId,
        userId
      }
    }
  });
}

async function requireProjectMembership(projectId: string, userId: string) {
  const [project, membership] = await Promise.all([
    prisma.project.findUnique({
      where: { id: projectId }
    }),
    getProjectMembership(projectId, userId)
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

async function requireProjectOwner(projectId: string, userId: string) {
  const { project, membership } = await requireProjectMembership(projectId, userId);

  if (membership.role !== ProjectRole.OWNER) {
    throw new HttpError(403, "FORBIDDEN", "Only project owners can perform this action.");
  }

  return project;
}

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

projectsRouter.use(attachAuthSession);
projectsRouter.use(requireAuthenticatedUser);

projectsRouter.get("/", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    const projects = await prisma.project.findMany({
      where: {
        memberships: {
          some: {
            userId: auth.user.id
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      include: {
        memberships: {
          where: {
            userId: auth.user.id
          },
          select: {
            role: true
          }
        },
        _count: {
          select: {
            memberships: true
          }
        }
      }
    });

    response.json({
      projects: projects.map(serializeProjectListItem)
    });
  } catch (error) {
    next(error);
  }
});

projectsRouter.post("/", async (request, response, next) => {
  try {
    const input = createProjectSchema.parse(request.body);
    const auth = getRequiredAuth(response);
    const userId = auth.user.id;

    const project = await prisma.$transaction(async (tx) => {
      const createdProject = await tx.project.create({
        data: {
          name: input.name,
          description: input.description || null,
          ownerId: userId
        }
      });

      await tx.projectMember.create({
        data: {
          projectId: createdProject.id,
          userId,
          role: ProjectRole.OWNER
        }
      });

      await seedDefaultColumns(tx, createdProject.id);

      return tx.project.findUniqueOrThrow({
        where: { id: createdProject.id },
        include: {
          memberships: {
            where: {
              userId
            },
            select: {
              role: true
            }
          },
          _count: {
            select: {
              memberships: true
            }
          }
        }
      });
    });

    response.status(201).json({
      project: serializeProjectListItem(project)
    });
  } catch (error) {
    next(error);
  }
});

projectsRouter.get("/:projectId", async (request, response, next) => {
  try {
    const auth = getRequiredAuth(response);
    await requireProjectMembership(request.params.projectId, auth.user.id);

    const project = await prisma.project.findUniqueOrThrow({
      where: {
        id: request.params.projectId
      },
      include: {
        memberships: {
          where: {
            userId: auth.user.id
          },
          select: {
            role: true
          }
        },
        _count: {
          select: {
            memberships: true
          }
        }
      }
    });

    const members = await prisma.projectMember.findMany({
      where: {
        projectId: request.params.projectId
      },
      orderBy: [
        { role: "asc" },
        { createdAt: "asc" }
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
    });

    response.json({
      project: serializeProjectDetail(project),
      members: members.map(serializeMember)
    });
  } catch (error) {
    next(error);
  }
});

projectsRouter.patch("/:projectId", async (request, response, next) => {
  try {
    const input = updateProjectSchema.parse(request.body);
    const auth = getRequiredAuth(response);

    await requireProjectOwner(request.params.projectId, auth.user.id);

    const project = await prisma.project.update({
      where: {
        id: request.params.projectId
      },
      data: {
        name: input.name,
        description: input.description || null
      },
      include: {
        memberships: {
          where: {
            userId: auth.user.id
          },
          select: {
            role: true
          }
        },
        _count: {
          select: {
            memberships: true
          }
        }
      }
    });

    emitBoardEvent(request.params.projectId, "project:updated", {
      projectId: request.params.projectId
    });

    response.json({
      project: serializeProjectDetail(project)
    });
  } catch (error) {
    next(error);
  }
});

projectsRouter.post("/:projectId/members", async (request, response, next) => {
  try {
    const input = addMemberSchema.parse(request.body);
    const project = await requireProjectOwner(
      request.params.projectId,
      getRequiredAuth(response).user.id
    );

    const user = await prisma.user.findUnique({
      where: {
        email: input.email
      }
    });

    if (!user) {
      throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
    }

    const existingMembership = await getProjectMembership(project.id, user.id);

    if (existingMembership) {
      throw new HttpError(409, "MEMBER_EXISTS", "User is already a project member.");
    }

    const member = await prisma.projectMember.create({
      data: {
        projectId: project.id,
        userId: user.id,
        role: ProjectRole.MEMBER
      },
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
    });

    response.status(201).json({
      member: serializeMember(member)
    });
  } catch (error) {
    next(error);
  }
});

projectsRouter.delete(
  "/:projectId/members/:userId",
  async (request, response, next) => {
    try {
      const project = await requireProjectOwner(
        request.params.projectId,
        getRequiredAuth(response).user.id
      );

      if (request.params.userId === project.ownerId) {
        throw new HttpError(
          400,
          "OWNER_REMOVAL_FORBIDDEN",
          "The project owner cannot be removed."
        );
      }

      const existingMembership = await getProjectMembership(
        project.id,
        request.params.userId
      );

      if (!existingMembership) {
        throw new HttpError(404, "MEMBER_NOT_FOUND", "Project member not found.");
      }

      await prisma.projectMember.delete({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: request.params.userId
          }
        }
      });

      response.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

projectsRouter.delete("/:projectId", async (request, response, next) => {
  try {
    await requireProjectOwner(
      request.params.projectId,
      getRequiredAuth(response).user.id
    );

    await prisma.project.delete({
      where: {
        id: request.params.projectId
      }
    });

    emitBoardEvent(request.params.projectId, "project:deleted", {
      projectId: request.params.projectId
    });

    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

export { projectsRouter };
