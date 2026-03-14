import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { prisma } from "../../src/lib/prisma.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const defaultLocalUser = process.env.USER ?? "postgres";
const dbUser = process.env.PGUSER ?? defaultLocalUser;
const dbPassword = process.env.PGPASSWORD ?? "";
const dbHost = process.env.PGHOST ?? "127.0.0.1";
const dbPort = process.env.PGPORT ?? "5432";
const databaseName = process.env.PGDATABASE ?? "voidgrid_dev";
const shadowDatabaseName =
  process.env.PGSHADOWDATABASE ?? "voidgrid_shadow";

function formatConnectionAuthority(user: string, password: string) {
  const encodedUser = encodeURIComponent(user);

  if (!password) {
    return encodedUser;
  }

  return `${encodedUser}:${encodeURIComponent(password)}`;
}

export const testDatabaseUrl =
  process.env.DATABASE_URL ??
  `postgresql://${formatConnectionAuthority(dbUser, dbPassword)}@${dbHost}:${dbPort}/${databaseName}?schema=public&gssencmode=disable`;

export const shadowDatabaseUrl =
  process.env.SHADOW_DATABASE_URL ??
  `postgresql://${formatConnectionAuthority(dbUser, dbPassword)}@${dbHost}:${dbPort}/${shadowDatabaseName}?schema=public&gssencmode=disable`;

function run(command: string, args: string[]) {
  return execFileSync(command, args, {
    cwd: repoRoot,
    env: {
      ...process.env,
      PGUSER: dbUser,
      PGPASSWORD: dbPassword,
      PGGSSENCMODE: "disable",
      DATABASE_URL: testDatabaseUrl,
      SHADOW_DATABASE_URL: shadowDatabaseUrl
    },
    stdio: "pipe"
  }).toString();
}

function ensureDatabase(name: string) {
  const exists = run("psql", [
    "-h",
    dbHost,
    "-U",
    dbUser,
    "-p",
    dbPort,
    "-d",
    "postgres",
    "-tc",
    `SELECT 1 FROM pg_database WHERE datname = '${name}'`
  ]).trim();

  if (exists !== "1") {
    run("createdb", ["-h", dbHost, "-U", dbUser, "-p", dbPort, name]);
  }
}

export async function ensureTestDatabase() {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.SHADOW_DATABASE_URL = shadowDatabaseUrl;

  ensureDatabase(databaseName);
  ensureDatabase(shadowDatabaseName);
  run("npx", ["prisma", "migrate", "deploy", "--schema", "api/prisma/schema.prisma"]);
}

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Session",
      "TaskAssignee",
      "TaskLabel",
      "Subtask",
      "Task",
      "Column",
      "ProjectMember",
      "Project",
      "User"
    RESTART IDENTITY CASCADE
  `);
}
