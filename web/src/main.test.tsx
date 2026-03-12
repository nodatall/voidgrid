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
  ownerId?: string;
};

type MockProjectMember = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: string;
  createdAt: string;
};

type MockServerState = {
  sessionUser: MockUser | null;
  users: MockUser[];
  passwords: Record<string, string>;
  projects: MockProject[];
  projectMembers: Record<string, MockProjectMember[]>;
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
    projectMembers: {},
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
        createdAt: "2026-03-12T00:00:00.000Z",
        ownerId: state.sessionUser.id
      };

      state.projects = [project, ...state.projects];
      state.projectMembers[project.id] = [
        {
          id: state.sessionUser.id,
          name: state.sessionUser.name,
          email: state.sessionUser.email,
          avatarColor: state.sessionUser.avatarColor,
          role: "OWNER",
          createdAt: state.sessionUser.createdAt
        }
      ];

      return jsonResponse({ project }, 201);
    }

    if (url.startsWith("/projects/") && method === "GET") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = url.split("/")[2];
      const project = state.projects.find((candidate) => candidate.id === projectId);

      if (!project) {
        return jsonResponse({ error: "PROJECT_NOT_FOUND" }, 404);
      }

      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (!currentMember) {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      return jsonResponse({
        project: {
          ...project,
          role: currentMember.role,
          ownerId: project.ownerId ?? members.find((member) => member.role === "OWNER")?.id
        },
        members
      });
    }

    const addMemberMatch = url.match(/^\/projects\/([^/]+)\/members$/);

    if (addMemberMatch && method === "POST") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = addMemberMatch[1];
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const email = body.email.trim().toLowerCase();
      const user = state.users.find((candidate) => candidate.email === email);

      if (!user) {
        return jsonResponse({ error: "USER_NOT_FOUND" }, 404);
      }

      if (members.some((member) => member.id === user.id)) {
        return jsonResponse({ error: "MEMBER_EXISTS" }, 409);
      }

      const member = {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarColor: user.avatarColor,
        role: "MEMBER",
        createdAt: user.createdAt
      };

      state.projectMembers[projectId] = [...members, member];
      state.projects = state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              memberCount: project.memberCount + 1
            }
          : project
      );

      return jsonResponse({ member }, 201);
    }

    const removeMemberMatch = url.match(/^\/projects\/([^/]+)\/members\/([^/]+)$/);

    if (removeMemberMatch && method === "DELETE") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const [, projectId, userId] = removeMemberMatch;
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      const targetMember = members.find((member) => member.id === userId);

      if (!targetMember) {
        return jsonResponse({ error: "MEMBER_NOT_FOUND" }, 404);
      }

      if (targetMember.role === "OWNER") {
        return jsonResponse({ error: "OWNER_REMOVAL_FORBIDDEN" }, 400);
      }

      state.projectMembers[projectId] = members.filter((member) => member.id !== userId);
      state.projects = state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              memberCount: Math.max(1, project.memberCount - 1)
            }
          : project
      );

      return emptyResponse();
    }

    const deleteProjectMatch = url.match(/^\/projects\/([^/]+)$/);

    if (deleteProjectMatch && method === "DELETE") {
      if (!state.sessionUser) {
        return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      }

      const projectId = deleteProjectMatch[1];
      const members = state.projectMembers[projectId] ?? [];
      const currentMember = members.find((member) => member.id === state.sessionUser?.id);

      if (currentMember?.role !== "OWNER") {
        return jsonResponse({ error: "FORBIDDEN" }, 403);
      }

      state.projects = state.projects.filter((project) => project.id !== projectId);
      delete state.projectMembers[projectId];

      return emptyResponse();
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
          createdAt: "2026-03-11T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-existing": [
          {
            id: "user-1",
            name: "Grace Hopper",
            email: "grace@voidgrid.dev",
            avatarColor: "cyan",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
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
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Linus Torvalds",
            email: "linus@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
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

  it("shows owner-only member management and project deletion controls", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-1",
        name: "Owner User",
        email: "owner@voidgrid.dev",
        avatarColor: "lime",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "user-2",
          name: "Member User",
          email: "member@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "owner@voidgrid.dev": "password123",
        "member@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "OWNER",
          memberCount: 1,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });
    const user = userEvent.setup();

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();

    await user.type(
      await screen.findByLabelText(/member email/i),
      "member@voidgrid.dev"
    );
    await user.click(screen.getByRole("button", { name: /add member/i }));

    expect(await screen.findByText(/member user/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove member/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /delete project/i }));
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    expect(
      await screen.findByRole("heading", { name: /your projects/i })
    ).toBeInTheDocument();
  });

  it("hides owner-only controls from non-owner members", async () => {
    installFetchMock({
      sessionUser: {
        id: "user-2",
        name: "Member User",
        email: "member@voidgrid.dev",
        avatarColor: "cyan",
        createdAt: "2026-03-12T00:00:00.000Z"
      },
      users: [
        {
          id: "user-1",
          name: "Owner User",
          email: "owner@voidgrid.dev",
          avatarColor: "lime",
          createdAt: "2026-03-12T00:00:00.000Z"
        },
        {
          id: "user-2",
          name: "Member User",
          email: "member@voidgrid.dev",
          avatarColor: "cyan",
          createdAt: "2026-03-12T00:00:00.000Z"
        }
      ],
      passwords: {
        "member@voidgrid.dev": "password123"
      },
      projects: [
        {
          id: "project-1",
          name: "Ops Migration",
          description: "Existing workspace",
          role: "MEMBER",
          memberCount: 2,
          createdAt: "2026-03-12T00:00:00.000Z",
          ownerId: "user-1"
        }
      ],
      projectMembers: {
        "project-1": [
          {
            id: "user-1",
            name: "Owner User",
            email: "owner@voidgrid.dev",
            avatarColor: "lime",
            role: "OWNER",
            createdAt: "2026-03-12T00:00:00.000Z"
          },
          {
            id: "user-2",
            name: "Member User",
            email: "member@voidgrid.dev",
            avatarColor: "cyan",
            role: "MEMBER",
            createdAt: "2026-03-12T00:00:00.000Z"
          }
        ]
      }
    });

    renderRouter(["/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: /ops migration/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add member/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /remove member/i })).not.toBeInTheDocument();
  });
});
