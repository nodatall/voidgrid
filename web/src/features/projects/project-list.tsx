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
        className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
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
        <div className="rounded-[2rem] border border-frame bg-surface/90 p-6 shadow-panel backdrop-blur sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-4">
              <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-accent-lime">
                Project Workspace
              </span>
              <div>
                <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                  Your projects
                </h1>
                <p className="mt-3 max-w-2xl text-base leading-7 text-ink-muted">
                  Signed in as {user?.name}. Create a new board or open an
                  existing project to continue the Kanban flow.
                </p>
              </div>
            </div>
            <button
              className="rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/60 hover:text-white"
              onClick={() => logoutMutation.mutate()}
              type="button"
            >
              Log out
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-[2rem] border border-frame bg-surface/85 p-6 shadow-panel">
            <div className="mb-5">
              <p className="text-lg font-medium text-white">Project index</p>
              <p className="mt-2 text-sm text-ink-muted">
                Open any existing workspace or create your first project to open
                the board shell.
              </p>
            </div>
            {projectsQuery.isLoading ? (
              <p className="text-sm text-ink-muted">Loading projects...</p>
            ) : projects.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-frame px-4 py-5 text-sm text-ink-muted">
                Create your first project to open the board workspace.
              </p>
            ) : (
              <div className="space-y-3">
                {projects.map((project) => (
                  <article
                    key={project.id}
                    className="rounded-2xl border border-frame bg-surface-raised/80 p-4"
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
                    <Link
                      className="mt-4 inline-flex text-sm font-medium text-accent-lime"
                      to={`/projects/${project.id}`}
                    >
                      Open {project.name}
                    </Link>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[2rem] border border-frame bg-surface-raised/90 p-6 shadow-panel">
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
                  className="min-h-28 rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  value={description}
                  placeholder="Optional context for the workspace."
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              {errorMessage ? (
                <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {errorMessage}
                </p>
              ) : null}
              <button
                className="rounded-2xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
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
