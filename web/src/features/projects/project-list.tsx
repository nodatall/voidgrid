import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { ModalShell } from "../../components/modal-shell";
import {
  type ApiError,
  apiRequest,
  fetchProjects,
  type Project,
  useSession
} from "../auth/session";
import { BoardProjectPage } from "../board/board-page";

function PlusIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M10 4.25v11.5M4.25 10h11.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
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
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        value={value}
      />
    </label>
  );
}

export function ProjectListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useSession();
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects
  });
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);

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
      setIsCreateProjectOpen(false);
      queryClient.setQueryData<{ projects: Project[] }>(["projects"], (current) => ({
        projects: [payload.project, ...(current?.projects ?? [])]
      }));
      navigate(`/projects/${payload.project.id}`, { replace: true });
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

  function closeCreateProjectModal() {
    setIsCreateProjectOpen(false);
    setErrorMessage(null);
    setName("");
    setDescription("");
  }

  function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    createProjectMutation.mutate();
  }

  const projects = projectsQuery.data?.projects ?? [];

  if (projectsQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="rounded-full border border-frame bg-surface/80 px-4 py-2 text-sm text-ink-muted">
          Loading projects...
        </p>
      </main>
    );
  }

  if (projects.length > 0) {
    return <Navigate replace to={`/projects/${projects[0].id}`} />;
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-10">
      <section className="mx-auto max-w-6xl">
        <section className="rounded-2xl border border-frame bg-surface/85 p-6 shadow-panel">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-white">Projects</h1>
            <div className="flex items-center gap-2">
              <button
                className="rounded-xl border border-frame bg-surface-raised/85 px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent-lime/60 hover:text-white"
                onClick={() => logoutMutation.mutate()}
                type="button"
              >
                Log out
              </button>
              <button
                aria-label="Create project"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-frame bg-surface-raised/85 text-ink-muted transition hover:border-accent-lime/50 hover:bg-surface-raised hover:text-white"
                onClick={() => {
                  setErrorMessage(null);
                  setIsCreateProjectOpen(true);
                }}
                type="button"
              >
                <PlusIcon />
              </button>
            </div>
          </div>

          {projects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-frame px-4 py-5 text-sm text-ink-muted">
              No projects yet.
            </p>
          ) : (
            <div className="space-y-3">
              {projects.map((project) => (
                <Link
                  className="block rounded-xl border border-frame bg-surface-raised/80 p-4 transition hover:border-accent-lime/45 hover:bg-surface-raised"
                  key={project.id}
                  to={`/projects/${project.id}`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-base font-medium text-white">{project.name}</p>
                      {project.description ? (
                        <p className="mt-1 text-sm text-ink-muted">{project.description}</p>
                      ) : null}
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
      </section>

      {isCreateProjectOpen ? (
        <ModalShell onClose={closeCreateProjectModal} panelClassName="max-w-xl">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-white">Create project</h2>
            <p className="mt-2 text-sm text-ink-muted">
              New projects seed the default MVP board columns automatically.
            </p>
          </div>
          <form className="mt-8 flex flex-col gap-4" onSubmit={handleCreateProject}>
            <Field
              label="Project name"
              onChange={setName}
              placeholder="Platform Rewrite"
              value={name}
            />
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Description</span>
              <textarea
                className="min-h-28 rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Optional context for the workspace."
                value={description}
              />
            </label>
            {errorMessage ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {errorMessage}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
                onClick={closeCreateProjectModal}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={createProjectMutation.isPending}
                type="submit"
              >
                {createProjectMutation.isPending ? "Creating..." : "Create project"}
              </button>
            </div>
          </form>
        </ModalShell>
      ) : null}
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
