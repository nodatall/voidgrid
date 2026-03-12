import { useQuery } from "@tanstack/react-query";

export type User = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  role: string;
  memberCount: number;
  createdAt: string;
};

export type ProjectMember = {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: string;
  createdAt: string;
};

export type ProjectDetail = Project & {
  ownerId: string;
};

export type ApiError = Error & {
  code?: string;
};

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  if (!response.ok) {
    let message = "Request failed.";
    let code: string | undefined;

    try {
      const payload = (await response.json()) as {
        error?: string;
        message?: string;
      };
      message = payload.message ?? payload.error ?? message;
      code = payload.error;
    } catch {
      message = response.statusText || message;
    }

    const error = new Error(message) as ApiError;
    error.code = code;
    throw error;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function fetchSession() {
  try {
    return await apiRequest<{ user: User | null }>("/auth/me");
  } catch (error) {
    const apiError = error as ApiError;

    if (apiError.code === "UNAUTHORIZED") {
      return { user: null };
    }

    throw error;
  }
}

export async function fetchProjects() {
  return apiRequest<{ projects: Project[] }>("/projects");
}

export async function fetchProjectDetail(projectId: string) {
  return apiRequest<{ project: ProjectDetail; members: ProjectMember[] }>(
    `/projects/${projectId}`
  );
}

export function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: fetchSession
  });
}
