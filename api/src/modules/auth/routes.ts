import { compare, hash } from "bcrypt";
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { HttpError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { SESSION_COOKIE_NAME } from "./config.js";
import { attachAuthSession } from "./middleware.js";
import {
  clearSessionCookie,
  createSessionForUser,
  getSessionCookieOptions,
  hashSessionToken
} from "./session.js";

const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128)
});

function serializeUser(user: {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarColor: user.avatarColor,
    createdAt: user.createdAt.toISOString()
  };
}

authRouter.use(attachAuthSession);

authRouter.post("/register", async (request, response, next) => {
  try {
    const input = registerSchema.parse(request.body);
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true }
    });

    if (existingUser) {
      throw new HttpError(409, "EMAIL_IN_USE", "That email is already registered.");
    }

    const passwordHash = await hash(input.password, 10);

    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash
      }
    });

    const session = await createSessionForUser(prisma, user.id);

    response.cookie(
      SESSION_COOKIE_NAME,
      session.token,
      getSessionCookieOptions(session.expiresAt)
    );

    response.status(201).json({
      user: serializeUser(user)
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      next(new HttpError(409, "EMAIL_IN_USE", "That email is already registered."));

      return;
    }

    next(error);
  }
});

authRouter.post("/login", async (request, response, next) => {
  try {
    const input = loginSchema.parse(request.body);
    const user = await prisma.user.findUnique({
      where: { email: input.email }
    });

    if (!user) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const isValidPassword = await compare(input.password, user.passwordHash);

    if (!isValidPassword) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const session = await createSessionForUser(prisma, user.id);

    response.cookie(
      SESSION_COOKIE_NAME,
      session.token,
      getSessionCookieOptions(session.expiresAt)
    );

    response.json({
      user: serializeUser(user)
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", async (request, response, next) => {
  try {
    const token =
      typeof request.cookies?.[SESSION_COOKIE_NAME] === "string"
        ? request.cookies[SESSION_COOKIE_NAME]
        : null;

    if (token) {
      await prisma.session.deleteMany({
        where: {
          tokenHash: hashSessionToken(token)
        }
      });
    }

    clearSessionCookie(response);
    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

authRouter.get("/me", async (_request, response, next) => {
  try {
    const auth = response.locals.auth;

    if (!auth?.user) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
    }

    response.json({
      user: serializeUser(auth.user)
    });
  } catch (error) {
    next(error);
  }
});

export { authRouter };
