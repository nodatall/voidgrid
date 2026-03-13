import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  type ApiError,
  apiRequest,
  fetchProjects,
  type Project,
  useSession
} from "../auth/session";
import { BoardProjectPage } from "../board/board-page";

function PersonIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M10 10a3.25 3.25 0 1 0 0-6.5A3.25 3.25 0 0 0 10 10Zm-5.5 6.5a5.5 5.5 0 0 1 11 0"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm text-ink-muted">
      <span>{label}</span>
      <input
        className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function ProjectListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionQuery = useSession();
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects
  });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const createProjectMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ project: Project }>("/projects", {
        method: "POST",
        body: JSON.stringify({ name, description })
      }),
    onSuccess: (payload) => {
      setName("");
      setDescription("");
      setErrorMessage(null);
      queryClient.setQueryData<{ projects: Project[] }>(["projects"], (current) => ({
        projects: [payload.project, ...(current?.projects ?? [])]
      }));
    },
    onError: (error: ApiError) => {
      setErrorMessage(error.message);
    }
  });

  const logoutMutation = useMutation({
    mutationFn: async () =>
      apiRequest<void>("/auth/logout", {
        method: "POST"
      }),
    onSuccess: () => {
      queryClient.setQueryData(["session"], { user: null });
      queryClient.removeQueries({
        queryKey: ["projects"]
      });
      navigate("/login", { replace: true });
    }
  });

  function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    createProjectMutation.mutate();
  }

  const user = sessionQuery.data?.user;
  const projects = projectsQuery.data?.projects ?? [];

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-10">
      <section className="mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex justify-end">
          <div className="relative">
            <button
              aria-label="Open account menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-frame bg-surface-raised/85 text-ink-muted transition hover:border-accent-lime/50 hover:bg-surface-raised hover:text-white"
              onClick={() => setIsUserMenuOpen((current) => !current)}
              type="button"
            >
              <PersonIcon />
            </button>
            {isUserMenuOpen ? (
              <div className="absolute right-0 top-12 z-10 w-64 rounded-xl border border-frame bg-surface/98 p-4 shadow-[0_12px_32px_rgba(0,0,0,0.2)]">
                <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">
                  Logged in as
                </p>
                <p className="mt-2 text-sm font-medium text-white">{user?.name}</p>
                <p className="mt-1 text-sm text-ink-muted">{user?.email}</p>
                <button
                  className="mt-4 w-full rounded-xl border border-frame bg-surface-raised/85 px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/60 hover:text-white"
                  onClick={() => logoutMutation.mutate()}
                  type="button"
                >
                  Log out
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-2xl border border-frame bg-surface/85 p-6 shadow-panel">
            <div className="mb-5">
              <h1 className="text-3xl font-semibold tracking-tight text-white">Projects</h1>
            </div>
            {projectsQuery.isLoading ? (
              <p className="text-sm text-ink-muted">Loading projects...</p>
            ) : projects.length === 0 ? (
              <p className="rounded-xl border border-dashed border-frame px-4 py-5 text-sm text-ink-muted">
                No projects yet.
              </p>
            ) : (
              <div className="space-y-3">
                {projects.map((project) => (
                  <Link
                    key={project.id}
                    className="block rounded-xl border border-frame bg-surface-raised/80 p-4 transition hover:border-accent-lime/45 hover:bg-surface-raised"
                    to={`/projects/${project.id}`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-base font-medium text-white">{project.name}</p>
                        <p className="mt-1 text-sm text-ink-muted">
                          {project.description || "No description yet."}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-ink-muted">
                        <span>{project.role}</span>
                        <span>{project.memberCount} members</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-frame bg-surface-raised/90 p-6 shadow-panel">
            <div className="mb-5">
              <p className="text-lg font-medium text-white">Create project</p>
              <p className="mt-2 text-sm text-ink-muted">
                New projects seed the default MVP board columns automatically.
              </p>
            </div>
            <form className="flex flex-col gap-4" onSubmit={handleCreateProject}>
              <Field
                label="Project name"
                value={name}
                placeholder="Platform Rewrite"
                onChange={setName}
              />
              <label className="flex flex-col gap-2 text-sm text-ink-muted">
                <span>Description</span>
                <textarea
                  className="min-h-28 rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  value={description}
                  placeholder="Optional context for the workspace."
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              {errorMessage ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {errorMessage}
                </p>
              ) : null}
              <button
                className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={createProjectMutation.isPending}
                type="submit"
              >
                {createProjectMutation.isPending ? "Creating..." : "Create project"}
              </button>
            </form>
          </section>
        </div>
      </section>
    </main>
  );
}

export function ProjectShellPage({
  projectId
}: {
  projectId?: string;
}) {
  const params = useParams<{ projectId: string }>();
  const resolvedProjectId = projectId ?? params.projectId;
  if (!resolvedProjectId) {
    return null;
  }

  return <BoardProjectPage projectId={resolvedProjectId} />;
}
