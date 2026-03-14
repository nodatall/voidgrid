import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";
import { createApp } from "../src/app.js";
import {
  ensureTestDatabase,
  resetDatabase,
  shadowDatabaseUrl,
  testDatabaseUrl
} from "./helpers/database.js";

process.env.DATABASE_URL ??= testDatabaseUrl;
process.env.SHADOW_DATABASE_URL ??= shadowDatabaseUrl;
process.env.NODE_ENV = "test";

describe("auth routes", () => {
  beforeAll(async () => {
    await ensureTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("registers a user, stores a hashed session, and restores the session with /auth/me", async () => {
    const agent = request.agent(createApp());

    const registerResponse = await agent.post("/auth/register").send({
      name: "Ada Lovelace",
      email: "ADA@Voidgrid.dev",
      password: "password123"
    });

    expect(registerResponse.status).toBe(201);
    expect(registerResponse.body.user).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@voidgrid.dev"
    });
    expect(registerResponse.headers["set-cookie"][0]).toContain(
      "voidgrid_session="
    );

    const session = await prisma.session.findFirstOrThrow({
      include: {
        user: true
      }
    });

    expect(session.user.passwordHash).not.toBe("password123");
    expect(session.tokenHash).not.toContain("voidgrid_session");
    expect(session.user.email).toBe("ada@voidgrid.dev");
    expect(registerResponse.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(registerResponse.headers["set-cookie"][0]).toContain("SameSite=Lax");
    expect(registerResponse.headers["set-cookie"][0]).not.toContain("Secure");

    const meResponse = await agent.get("/auth/me");

    expect(meResponse.status).toBe(200);
    expect(meResponse.body.user).toMatchObject({
      name: "Ada Lovelace",
      email: "ada@voidgrid.dev"
    });
  });

  it("logs a user in and out with valid credentials", async () => {
    const agent = request.agent(createApp());

    await agent.post("/auth/register").send({
      name: "Linus Torvalds",
      email: "linus@voidgrid.dev",
      password: "password123"
    });

    const logoutResponse = await agent.post("/auth/logout");
    expect(logoutResponse.status).toBe(204);

    const loginResponse = await agent.post("/auth/login").send({
      email: "linus@voidgrid.dev",
      password: "password123"
    });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.user.email).toBe("linus@voidgrid.dev");

    const meResponse = await agent.get("/auth/me");
    expect(meResponse.status).toBe(200);

    const secondLogoutResponse = await agent.post("/auth/logout");
    expect(secondLogoutResponse.status).toBe(204);

    const unauthorizedMeResponse = await agent.get("/auth/me");
    expect(unauthorizedMeResponse.status).toBe(401);
  });

  it("rejects invalid credentials and unauthorized session restore", async () => {
    const app = createApp();

    await request(app).post("/auth/register").send({
      name: "Grace Hopper",
      email: "grace@voidgrid.dev",
      password: "password123"
    });

    const invalidLogin = await request(app).post("/auth/login").send({
      email: "grace@voidgrid.dev",
      password: "wrongpass1"
    });

    expect(invalidLogin.status).toBe(401);
    expect(invalidLogin.body.error).toBe("INVALID_CREDENTIALS");

    const meResponse = await request(app).get("/auth/me");

    expect(meResponse.status).toBe(401);
    expect(meResponse.body.error).toBe("UNAUTHORIZED");
  });

  it("rejects duplicate registration attempts for the same normalized email", async () => {
    const app = createApp();

    const firstResponse = await request(app).post("/auth/register").send({
      name: "Margaret Hamilton",
      email: "  margaret@voidgrid.dev  ",
      password: "password123"
    });

    const duplicateResponse = await request(app).post("/auth/register").send({
      name: "Margaret Hamilton",
      email: "margaret@voidgrid.dev",
      password: "password123"
    });

    expect(firstResponse.status).toBe(201);
    expect(duplicateResponse.status).toBe(409);
    expect(duplicateResponse.body.error).toBe("EMAIL_IN_USE");
  });

  it("allows secure cookies to be forced through configuration", async () => {
    const previousSecureSetting = process.env.SESSION_COOKIE_SECURE;
    process.env.SESSION_COOKIE_SECURE = "true";

    try {
      const response = await request(createApp()).post("/auth/register").send({
        name: "Joan Clarke",
        email: "joan@voidgrid.dev",
        password: "password123"
      });

      expect(response.status).toBe(201);
      expect(response.headers["set-cookie"][0]).toContain("Secure");
    } finally {
      if (previousSecureSetting === undefined) {
        delete process.env.SESSION_COOKIE_SECURE;
      } else {
        process.env.SESSION_COOKIE_SECURE = previousSecureSetting;
      }
    }
  });
});
