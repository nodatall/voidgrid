import type { AuthSession } from "../modules/auth/session.js";

declare global {
  namespace Express {
    interface Locals {
      auth: AuthSession | null;
    }

    interface Request {
      auth?: AuthSession;
    }
  }
}

export {};
