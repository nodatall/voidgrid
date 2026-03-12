import { createHash, randomBytes } from "node:crypto";

import type { PrismaClient } from "@prisma/client";
import type { CookieOptions, Request, Response } from "express";

import { prisma } from "../../lib/prisma.js";
import { SESSION_COOKIE_NAME, SESSION_TTL_MS, shouldUseSecureCookies } from "./config.js";

type AuthUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: Date;
};

export type AuthSession = {
  sessionId: string;
  user: AuthUser;
};

export type AuthenticatedRequest = Request & {
  auth: AuthSession;
};

function getSessionPepper() {
  return process.env.SESSION_TOKEN_PEPPER ?? "voidgrid-dev-pepper";
}

export function hashSessionToken(token: string) {
  return createHash("sha256")
    .update(`${getSessionPepper()}:${token}`)
    .digest("hex");
}

export function buildSessionToken() {
  return randomBytes(32).toString("base64url");
}

export function getSessionCookieOptions(expiresAt = new Date(Date.now() + SESSION_TTL_MS)): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(),
    path: "/",
    expires: expiresAt
  };
}

export function clearSessionCookie(response: Response) {
  response.clearCookie(SESSION_COOKIE_NAME, {
    ...getSessionCookieOptions(new Date(0)),
    expires: new Date(0)
  });
}

export async function createSessionForUser(prisma: PrismaClient, userId: string) {
  const token = buildSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt
    }
  });

  return {
    id: session.id,
    token,
    expiresAt
  };
}

export async function resolveSessionFromRequest(request: Request) {
  const token =
    typeof request.cookies?.[SESSION_COOKIE_NAME] === "string"
      ? request.cookies[SESSION_COOKIE_NAME]
      : null;

  return resolveSessionToken(token);
}

export async function resolveSessionToken(token: string | null) {
  if (!token) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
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

  if (!session) {
    return null;
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({
      where: { id: session.id }
    });

    return null;
  }

  return {
    sessionId: session.id,
    user: session.user
  };
}
