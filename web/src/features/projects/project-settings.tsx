import { useState } from "react";

import type { ProjectDetail } from "../auth/session";

export function ProjectSettings({
  project,
  canDeleteProject,
  errorMessage,
  deletePending,
  onDelete
}: {
  project: ProjectDetail;
  canDeleteProject: boolean;
  errorMessage: string | null;
  deletePending: boolean;
  onDelete: () => void;
}) {
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  return (
    <section className="rounded-[2rem] border border-frame bg-surface-raised/90 p-6 shadow-panel">
      <div className="mb-5">
        <p className="text-lg font-medium text-white">Project settings</p>
        <p className="mt-2 text-sm text-ink-muted">
          {canDeleteProject
            ? "Deletion removes the project for every member and closes access immediately."
            : "Only the project owner can delete this workspace."}
        </p>
      </div>

      <div className="rounded-2xl border border-frame bg-canvas/50 p-4">
        <p className="text-base font-medium text-white">{project.name}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {project.description || "No description yet."}
        </p>
        <p className="mt-3 text-xs uppercase tracking-[0.18em] text-ink-muted">
          {project.role} · {project.memberCount} members
        </p>
      </div>

      {errorMessage ? (
        <p className="mt-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMessage}
        </p>
      ) : null}

      {canDeleteProject ? (
        <div className="mt-5 rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4">
          {isConfirmingDelete ? (
            <div className="space-y-4">
              <p className="text-sm text-rose-200">
                Delete {project.name}? This cannot be undone.
              </p>
              <div className="flex gap-3">
                <button
                  className="rounded-2xl border border-frame px-4 py-3 text-sm font-medium text-ink"
                  onClick={() => setIsConfirmingDelete(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-2xl bg-rose-500 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                  disabled={deletePending}
                  onClick={onDelete}
                  type="button"
                >
                  {deletePending ? "Deleting..." : "Confirm delete"}
                </button>
              </div>
            </div>
          ) : (
            <button
              className="rounded-2xl border border-rose-500/40 px-4 py-3 text-sm font-medium text-rose-200"
              onClick={() => setIsConfirmingDelete(true)}
              type="button"
            >
              Delete project
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
