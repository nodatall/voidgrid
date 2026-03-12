import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppRouter } from "./app/router";

type MockUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
};

type MockProject = {
  id: string;
  name: string;
  description: string | null;
  role: string;
  memberCount: number;
  createdAt: string;
};

type MockServerState = {
  sessionUser: MockUser | null;
  users: MockUser[];
  passwords: Record<string, string>;
  projects: MockProject[];
};

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false
      }
    }
  });
}

function renderRouter(initialEntries: string[] = ["/"]) {
  const queryClient = createQueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}

function emptyResponse(status = 204) {
  return new Response(null, { status });
}

function installFetchMock(initialState?: Partial<MockServerState>) {
  const state: MockServerState = {
    sessionUser: null,
    users: [],
    passwords: {},
    projects: [],
    ...initialState
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const body =
      init?.body && typeof init.body === "string"
        ? JSON.parse(init.body)
        : undefined;

    if (url === "/auth/me" && method === "GET") {
      if (!state.sessionUser) {
        return jsonResponse(
          {
            error: "UNAUTHORIZED"
          },
          401
        );
      }

      return jsonResponse({ user: state.sessionUser });
    }

    if (url === "/auth/register" && method === "POST") {
      const email = body.email.trim().toLowerCase();

      if (state.users.some((user) => user.email === email)) {
        return jsonResponse({ error: "EMAIL_IN_USE" }, 409);
      }

      const user = {
        id: `user-${state.users.length + 1}`,
        name: body.name,
        email,
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      };

      state.users.push(user);
      state.passwords[email] = body.password;
      state.sessionUser = user;

      return jsonResponse({ user }, 201);
    }

    if (url === "/auth/login" && method === "POST") {
      const email = body.email.trim().toLowerCase();
      const user = state.users.find((candidate) => candidate.email === email);

      if (!user || state.passwords[email] !== body.password) {
        return jsonResponse({ error: "INVALID_CREDENTIALS" }, 401);
      }

      state.sessionUser = user;

      return jsonResponse({ user });
    }

    if (url === "/auth/logout" && method === "POST") {
      state.sessionUser = null;

      return emptyResponse();
    }

    if (url === "/projects" && method === "GET") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      return jsonResponse({ projects: state.projects });
    }

    if (url === "/projects" && method === "POST") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const project = {
        id: `project-${state.projects.length + 1}`,
        name: body.name,
        description: body.description?.trim() || null,
        role: "OWNER",
        memberCount: 1,
        createdAt: "2026-03-12T00:00:00.000Z"
      };

      state.projects = [project, ...state.projects];

      return jsonResponse({ project }, 201);
    }

    return jsonResponse({ error: "NOT_IMPLEMENTED", url, method }, 500);
  });

  vi.stubGlobal("fetch", fetchMock);

  return {
    fetchMock,
    state
  };
}

describe("frontend auth and project routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("registers a user, restores the session, and lands on the project workspace", async () => {
    installFetchMock();
    const user = userEvent.setup();

    renderRouter(["/register"]);

    await user.type(await screen.findByLabelText(/name/i), "Ada Lovelace");
    await user.type(await screen.findByLabelText(/^email$/i), "ada@voidgrid.dev");
    await user.type(await screen.findByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(
      await screen.findByRole("heading", { name: /your projects/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/create your first project to open the board workspace/i)
    ).toBeInTheDocument();
  });

  it("restores an authenticated session and allows project creation from the home route", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Grace Hopper",
        email: "grace@voidgrid.dev",
        avatarColor: "cyan",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Grace Hopper",
          email: "grace@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "grace@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-existing",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "OWNER",
          memberCount: 3,
          createdAt: "2026-03-11T00:00:00.000Z"
        }
      ]
    });
    const user = userEvent.setup();

    renderRouter(["/"]);

    expect(
      await screen.findByRole("heading", { name: /your projects/i })
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /open ops migration/i })).toBeInTheDocument();

    await user.type(await screen.findByLabelText(/project name/i), "Dark Launch");
    await user.type(
      await screen.findByLabelText(/description/i),
      "Release coordination board"
    );
    await user.click(screen.getByRole("button", { name: /create project/i }));

    expect(
      await screen.findByRole("link", { name: /open dark launch/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/release coordination board/i)).toBeInTheDocument();
  });

  it("logs in an existing user from the login route and shows project navigation", async () => {
    installFetchMock({
      users: [
        {
          id: "user-1",
          name: "Linus Torvalds",
          email: "linus@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "linus@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Kernel Rewrite",
          description: null,
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ]
    });
    const user = userEvent.setup();

    renderRouter(["/login"]);

    await user.type(await screen.findByLabelText(/^email$/i), "linus@voidgrid.dev");
    await user.type(await screen.findByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("link", { name: /open kernel rewrite/i })
    ).toBeInTheDocument();
  });

  it("clears the session on logout and returns to the login screen", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Margaret Hamilton",
        email: "margaret@voidgrid.dev",
        avatarColor: "amber",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Margaret Hamilton",
          email: "margaret@voidgrid.dev",
          avatarColor: "amber",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "margaret@voidgrid.dev": "password123"
      }
    });
    const user = userEvent.setup();

    renderRouter(["/"]);
    await screen.findByRole("heading", { name: /your projects/i });

    await user.click(screen.getByRole("button", { name: /log out/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /welcome back/i })
      ).toBeInTheDocument();
    });
  });
});
