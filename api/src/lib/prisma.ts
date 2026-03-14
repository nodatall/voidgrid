import "dotenv/config";

import { PrismaClient } from "@prisma/client";

declare global {
  var __voidgridPrisma__: PrismaClient | undefined;
}

export const prisma =
  globalThis.__voidgridPrisma__ ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : process.env.NODE_ENV === "test"
          ? []
          : ["error"]
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__voidgridPrisma__ = prisma;
}
