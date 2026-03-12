import { type FormEvent, useEffect, useMemo, useState } from "react";

import type { ProjectMember } from "../auth/session";
import {
  type BoardColumn,
  type BoardTask,
  type TaskMutationInput
} from "./board-api";
import { accentOptions, getLabelClass } from "./board-theme";

type EditableLabel = {
  id: string;
  text: string;
  color: string;
};

function normalizeLabels(
  labels: Array<{
    id?: string;
    text: string;
    color: string;
  }>
) {
  return labels
    .map((label, index) => ({
      id: label.id ?? `draft-${index}`,
      text: label.text.trim(),
      color: label.color
    }))
    .filter((label) => label.text.length > 0)
    .slice(0, 12);
}

export function TaskModal({
  columns,
  members,
  open,
  task,
  defaultColumnId,
  errorMessage,
  saving,
  deleting,
  onClose,
  onSave,
  onDelete,
  onCreateSubtask,
  onUpdateSubtask,
  onDeleteSubtask
}: {
  columns: BoardColumn[];
  members: ProjectMember[];
  open: boolean;
  task: BoardTask | null;
  defaultColumnId: string | null;
  errorMessage: string | null;
  saving: boolean;
  deleting: boolean;
  onClose: () => void;
  onSave: (input: TaskMutationInput, taskId?: string) => void;
  onDelete: (taskId: string) => void;
  onCreateSubtask: (taskId: string, title: string) => void;
  onUpdateSubtask: (
    subtaskId: string,
    input: {
      title?: string;
      isCompleted?: boolean;
    }
  ) => void;
  onDeleteSubtask: (subtaskId: string) => void;
}) {
  const [columnId, setColumnId] = useState(defaultColumnId ?? columns[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [labels, setLabels] = useState<EditableLabel[]>([]);
  const [labelText, setLabelText] = useState("");
  const [labelColor, setLabelColor] = useState<string>("lime");
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) {
      return;
    }

    setColumnId(task?.columnId ?? defaultColumnId ?? columns[0]?.id ?? "");
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setDueDate(task?.dueDate ?? "");
    setAssigneeIds(task?.assigneeIds ?? []);
    setLabels(
      normalizeLabels(
        task?.labels.map((label) => ({
          id: label.id,
          text: label.text,
          color: label.color
        })) ?? []
      )
    );
    setLabelText("");
    setLabelColor("lime");
    setSubtaskTitle("");
    setSubtaskDrafts(
      Object.fromEntries(
        (task?.subtasks ?? []).map((subtask) => [subtask.id, subtask.title])
      )
    );
  }, [columns, defaultColumnId, open, task]);

  const modalTitle = task ? `Edit ${task.title}` : "Create task";
  const submitLabel = task ? "Save changes" : "Create task";
  const selectedColumn = useMemo(
    () => columns.find((column) => column.id === columnId) ?? null,
    [columnId, columns]
  );

  if (!open) {
    return null;
  }

  function toggleAssignee(userId: string) {
    setAssigneeIds((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId]
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    onSave(
      {
        columnId,
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        dueDate: dueDate || null,
        assigneeIds,
        labels: labels.map((label) => ({
          text: label.text,
          color: label.color
        }))
      },
      task?.id
    );
  }

  function addLabel() {
    const nextText = labelText.trim();

    if (!nextText) {
      return;
    }

    setLabels((current) =>
      normalizeLabels([
        ...current,
        {
          id: `draft-${current.length + 1}`,
          text: nextText,
          color: labelColor
        }
      ])
    );
    setLabelText("");
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-8 backdrop-blur-sm sm:px-6"
      role="dialog"
    >
      <div className="w-full max-w-3xl rounded-[2rem] border border-white/8 bg-surface/95 p-6 shadow-[0_40px_120px_rgba(0,0,0,0.5)] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-lime">
              Task editor
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">
              {modalTitle}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">
              {selectedColumn
                ? `Working inside ${selectedColumn.name}.`
                : "Configure task details, people, and subtasks."}
            </p>
          </div>
          <button
            className="rounded-full border border-frame px-4 py-2 text-sm text-ink-muted transition hover:border-white/12 hover:text-white"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Task title</span>
              <input
                className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ship board workspace"
                required
                value={title}
              />
            </label>

            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Column</span>
              <select
                className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                disabled={Boolean(task)}
                onChange={(event) => setColumnId(event.target.value)}
                value={columnId}
              >
                {columns.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-2 text-sm text-ink-muted">
            <span>Description</span>
            <textarea
              className="min-h-36 rounded-[1.5rem] border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe the work, expected outcome, or rollout notes."
              value={description}
            />
          </label>

          <div className="grid gap-5 lg:grid-cols-[0.75fr_1.25fr]">
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Due date</span>
              <input
                className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setDueDate(event.target.value)}
                type="date"
                value={dueDate}
              />
            </label>

            <fieldset className="rounded-[1.5rem] border border-frame bg-canvas/45 p-4">
              <legend className="px-2 text-sm text-ink-muted">Assignees</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {members.map((member) => (
                  <label
                    key={member.id}
                    className="flex items-center gap-3 rounded-2xl border border-frame/80 bg-surface-raised/60 px-3 py-3 text-sm text-ink"
                  >
                    <input
                      checked={assigneeIds.includes(member.id)}
                      onChange={() => toggleAssignee(member.id)}
                      type="checkbox"
                    />
                    <span>
                      {member.name}
                      <span className="ml-2 text-xs uppercase tracking-[0.18em] text-ink-muted">
                        {member.role}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <section className="rounded-[1.5rem] border border-frame bg-canvas/45 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-1 text-sm text-ink-muted">
                <span className="mb-2 block">Labels</span>
                <input
                  className="w-full rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  onChange={(event) => setLabelText(event.target.value)}
                  placeholder="Frontend"
                  value={labelText}
                />
              </label>
              <label className="text-sm text-ink-muted">
                <span className="mb-2 block">Tone</span>
                <select
                  className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  onChange={(event) => setLabelColor(event.target.value)}
                  value={labelColor}
                >
                  {accentOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/50 hover:text-white"
                onClick={addLabel}
                type="button"
              >
                Add label
              </button>
            </div>

            {labels.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {labels.map((label) => (
                  <button
                    key={label.id}
                    className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] ${getLabelClass(label.color)}`}
                    onClick={() =>
                      setLabels((current) => current.filter((item) => item.id !== label.id))
                    }
                    type="button"
                  >
                    {label.text} ×
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-ink-muted">
                No labels yet. Add concise context pills for the card surface.
              </p>
            )}
          </section>

          {task ? (
            <section className="rounded-[1.5rem] border border-frame bg-canvas/45 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <label className="min-w-0 flex-1 text-sm text-ink-muted">
                  <span className="mb-2 block">Subtasks</span>
                  <input
                    className="w-full rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                    onChange={(event) => setSubtaskTitle(event.target.value)}
                    placeholder="Write smoke test"
                    value={subtaskTitle}
                  />
                </label>
                <button
                  className="rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/50 hover:text-white"
                  onClick={() => {
                    const nextTitle = subtaskTitle.trim();

                    if (!nextTitle || !task) {
                      return;
                    }

                    onCreateSubtask(task.id, nextTitle);
                    setSubtaskTitle("");
                  }}
                  type="button"
                >
                  Add subtask
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {task.subtasks.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    No subtasks yet. Break the work down here for visible card progress.
                  </p>
                ) : null}
                {task.subtasks.map((subtask) => (
                  <div
                    key={subtask.id}
                    className="flex flex-wrap items-center gap-3 rounded-2xl border border-frame/80 bg-surface-raised/60 px-3 py-3"
                  >
                    <input
                      checked={subtask.isCompleted}
                      onChange={(event) =>
                        onUpdateSubtask(subtask.id, {
                          isCompleted: event.target.checked
                        })
                      }
                      type="checkbox"
                    />
                    <input
                      className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
                      onBlur={(event) => {
                        const nextValue = event.target.value.trim();

                        if (nextValue && nextValue !== subtask.title) {
                          onUpdateSubtask(subtask.id, {
                            title: nextValue
                          });
                        }
                      }}
                      onChange={(event) =>
                        setSubtaskDrafts((current) => ({
                          ...current,
                          [subtask.id]: event.target.value
                        }))
                      }
                      value={subtaskDrafts[subtask.id] ?? subtask.title}
                    />
                    <button
                      className="rounded-full border border-rose-500/35 px-3 py-1 text-xs uppercase tracking-[0.18em] text-rose-200"
                      onClick={() => onDeleteSubtask(subtask.id)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {errorMessage ? (
            <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {errorMessage}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-between gap-3">
            <div>
              {task ? (
                <button
                  className="rounded-2xl border border-rose-500/35 px-4 py-3 text-sm font-medium text-rose-200 transition hover:border-rose-400/60"
                  disabled={deleting}
                  onClick={() => onDelete(task.id)}
                  type="button"
                >
                  {deleting ? "Deleting..." : "Delete task"}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                className="rounded-2xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:text-white"
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-2xl bg-accent-lime px-5 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={saving}
                type="submit"
              >
                {saving ? "Saving..." : submitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
