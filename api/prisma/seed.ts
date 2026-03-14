import "dotenv/config";

import { fileURLToPath } from "node:url";

import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();

const DEMO_PASSWORD_HASH =
  "$2b$10$Dptn4km0O9bWw0N8g2fK6ufrKQYtuN3M5FyvWnD1JLP9hw3rroW5C";

export const DEFAULT_PROJECT_COLUMNS = [
  { name: "To Do", accentColor: "lime", orderKey: "a0" },
  { name: "In Progress", accentColor: "cyan", orderKey: "a1" },
  { name: "Done", accentColor: "violet", orderKey: "a2" }
] as const;

export async function seedDefaultColumns(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.column.createMany({
    skipDuplicates: true,
    data: DEFAULT_PROJECT_COLUMNS.map((column) => ({
      ...column,
      projectId
    }))
  });
}

export async function seedDevelopmentProject() {
  const [owner, member] = await Promise.all([
    prisma.user.upsert({
      where: { email: "owner@voidgrid.dev" },
      update: { name: "Owner One", avatarColor: "lime" },
      create: {
        email: "owner@voidgrid.dev",
        name: "Owner One",
        passwordHash: DEMO_PASSWORD_HASH,
        avatarColor: "lime"
      }
    }),
    prisma.user.upsert({
      where: { email: "member@voidgrid.dev" },
      update: { name: "Member Two", avatarColor: "cyan" },
      create: {
        email: "member@voidgrid.dev",
        name: "Member Two",
        passwordHash: DEMO_PASSWORD_HASH,
        avatarColor: "cyan"
      }
    })
  ]);

  const existingProject = await prisma.project.findFirst({
    where: {
      name: "Voidgrid Demo Project",
      ownerId: owner.id
    }
  });

  if (existingProject) {
    await prisma.$transaction(async (tx) => {
      await tx.projectMember.createMany({
        skipDuplicates: true,
        data: [
          { projectId: existingProject.id, userId: owner.id, role: "OWNER" },
          { projectId: existingProject.id, userId: member.id, role: "MEMBER" }
        ]
      });

      await seedDefaultColumns(tx, existingProject.id);
    });

    return existingProject;
  }

  return prisma.$transaction(async (tx) => {
    const project =
      existingProject ??
      (await tx.project.create({
        data: {
          name: "Voidgrid Demo Project",
          description: "Development seed project for the dark-mode Kanban MVP.",
          ownerId: owner.id
        }
      }));

    await tx.projectMember.createMany({
      skipDuplicates: true,
      data: [
        { projectId: project.id, userId: owner.id, role: "OWNER" },
        { projectId: project.id, userId: member.id, role: "MEMBER" }
      ]
    });

    await seedDefaultColumns(tx, project.id);

    return project;
  });
}

async function main() {
  const project = await seedDevelopmentProject();

  console.log(`Seeded project ${project.name} (${project.id})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .catch(async (error) => {
      console.error("Prisma seed failed", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
