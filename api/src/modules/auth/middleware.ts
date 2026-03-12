import type { CookieOptions, NextFunction, Request, Response } from "express";

import { HttpError } from "../../lib/errors.js";
import { SESSION_COOKIE_NAME } from "./config.js";
import {
  clearSessionCookie,
  getSessionCookieOptions,
  type AuthenticatedRequest,
  resolveSessionFromRequest
} from "./session.js";

export async function attachAuthSession(
  request: Request,
  response: Response,
  next: NextFunction
) {
  try {
    const auth = await resolveSessionFromRequest(request);

    if (!auth) {
      response.locals.auth = null;
      next();

      return;
    }

    response.locals.auth = auth;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuthenticatedUser(
  request: Request,
  response: Response,
  next: NextFunction
): asserts request is AuthenticatedRequest {
  const auth = response.locals.auth;

  if (!auth?.user) {
    next(new HttpError(401, "UNAUTHORIZED", "Authentication is required."));

    return;
  }

  request.auth = auth;
  next();
}

export function getAuthCookieOptions(): CookieOptions {
  return getSessionCookieOptions();
}

export { clearSessionCookie, SESSION_COOKIE_NAME };
