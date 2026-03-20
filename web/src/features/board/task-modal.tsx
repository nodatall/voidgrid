import { type FormEvent, useEffect, useMemo, useState } from "react";

import { ModalShell } from "../../components/modal-shell";
import type { ProjectMember } from "../auth/session";
import {
  type BoardColumn,
  type BoardTask,
  type TaskMutationInput
} from "./board-api";
import {
  accentOptions,
  getAccentSwatchClass,
  getLabelClass
} from "./board-theme";

type EditableLabel = {
  id: string;
  text: string;
  color: string;
};

type AvailableLabel = {
  text: string;
  color: string;
};

function normalizeLabelKey(value: string) {
  return value.trim().toLowerCase();
}

function normalizeLabels(
  labels: Array<{
    id?: string;
    text: string;
    color: string;
  }>
) {
  const seen = new Set<string>();

  return labels
    .map((label, index) => ({
      id: label.id ?? `draft-${index}`,
      text: label.text.trim(),
      color: label.color
    }))
    .filter((label) => {
      const key = normalizeLabelKey(label.text);

      if (!key || seen.has(key)) {
        return false;
      }

      seen.add(key);

      return true;
    })
    .slice(0, 12);
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none">
      <path
        d="m3.5 8 2.6 2.6L12.5 4.2"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M4.75 6h10.5M8 6V4.75h4V6m-5.5 0 .5 9h6l.5-9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function ColorSwatchPicker({
  value,
  onChange,
  labelPrefix
}: {
  value: string;
  onChange: (color: string) => void;
  labelPrefix: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {accentOptions.map((option) => {
        const active = value === option;

        return (
          <button
            aria-label={`${labelPrefix} ${option}`}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${
              active
                ? "border-white/40 bg-white/8"
                : "border-frame bg-canvas/55 hover:border-white/18"
            }`}
            key={option}
            onClick={() => onChange(option)}
            type="button"
          >
            <span
              className={`h-4 w-4 rounded-full ${getAccentSwatchClass(option)} ${
                active ? "ring-2 ring-white/80 ring-offset-2 ring-offset-canvas" : ""
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export function TaskModal({
  availableLabels,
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
  availableLabels: AvailableLabel[];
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
  const selectedLabelKeys = useMemo(
    () => new Set(labels.map((label) => normalizeLabelKey(label.text))),
    [labels]
  );
  const matchingLabels = useMemo(() => {
    const query = normalizeLabelKey(labelText);

    if (!query) {
      return [];
    }

    return availableLabels
      .filter((label) => {
        const key = normalizeLabelKey(label.text);

        return !selectedLabelKeys.has(key) && key.includes(query);
      })
      .slice(0, 6);
  }, [availableLabels, labelText, selectedLabelKeys]);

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

  function resolveLabelDraft(nextText: string) {
    const trimmed = nextText.trim();

    if (!trimmed) {
      return null;
    }

    const existing = availableLabels.find(
      (label) => normalizeLabelKey(label.text) === normalizeLabelKey(trimmed)
    );

    return {
      text: existing?.text ?? trimmed,
      color: existing?.color ?? labelColor
    };
  }

  function setLabelDraft(nextText: string) {
    setLabelText(nextText);

    const existing = availableLabels.find(
      (label) => normalizeLabelKey(label.text) === normalizeLabelKey(nextText)
    );

    if (existing) {
      setLabelColor(existing.color);
    }
  }

  function addLabel(nextLabel?: AvailableLabel) {
    const resolved = nextLabel ?? resolveLabelDraft(labelText);

    if (!resolved) {
      return;
    }

    setLabels((current) =>
      normalizeLabels([
        ...current,
        {
          id: `draft-${current.length + 1}`,
          text: resolved.text,
          color: resolved.color
        }
      ])
    );
    setLabelText("");
    setLabelColor("lime");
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

  return (
    <ModalShell onClose={onClose} panelClassName="max-w-3xl">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <div>
          <h2 className="sr-only">{modalTitle}</h2>
          <input
            aria-label="Task title"
            className="w-full rounded-2xl border border-transparent bg-transparent px-0 text-3xl font-semibold tracking-tight text-white outline-none transition placeholder:text-white/35 focus:border-frame/80 focus:bg-canvas/35 focus:px-4 sm:text-4xl"
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Task title"
            required
            value={title}
          />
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

        <div className="grid gap-5 md:grid-cols-2">
          <label className="flex flex-col gap-2 text-sm text-ink-muted">
            <span>Due date</span>
            <input
              className="h-14 rounded-2xl border border-frame bg-canvas/80 px-4 text-base text-ink outline-none transition focus:border-accent-lime/70"
              onChange={(event) => setDueDate(event.target.value)}
              type="date"
              value={dueDate}
            />
          </label>

          <section className="flex flex-col gap-2 text-sm text-ink-muted">
            <span>Assignees</span>
            <div className="grid min-h-14 gap-2 rounded-2xl border border-frame bg-canvas/45 p-2 sm:grid-cols-2">
              {members.map((member) => {
                const checked = assigneeIds.includes(member.id);

                return (
                  <label
                    className={`flex min-h-10 items-center gap-3 rounded-xl border px-3 py-2 text-sm transition ${
                      checked
                        ? "border-accent-lime/35 bg-accent-lime/10 text-white"
                        : "border-frame/80 bg-surface-raised/45 text-ink hover:border-white/14"
                    }`}
                    key={member.id}
                  >
                    <input
                      checked={checked}
                      className="sr-only"
                      onChange={() => toggleAssignee(member.id)}
                      type="checkbox"
                    />
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                        checked
                          ? "border-accent-lime/60 bg-accent-lime text-canvas"
                          : "border-frame bg-canvas/70 text-transparent"
                      }`}
                    >
                      <CheckIcon />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{member.name}</span>
                      {member.role !== "OWNER" ? (
                        <span className="text-[0.7rem] uppercase tracking-[0.18em] text-ink-muted">
                          {member.role}
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        <section className="rounded-[1.5rem] border border-frame bg-canvas/45 p-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="space-y-3">
              <label className="block text-sm text-ink-muted">
                <span className="mb-2 block">Labels</span>
                <input
                  className="w-full rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  onChange={(event) => setLabelDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addLabel();
                    }
                  }}
                  placeholder="Frontend"
                  value={labelText}
                />
              </label>

              {matchingLabels.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {matchingLabels.map((label) => (
                    <button
                      className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] ${getLabelClass(label.color)}`}
                      key={`${label.text}-${label.color}`}
                      onClick={() => addLabel(label)}
                      type="button"
                    >
                      {label.text}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-3">
              <div>
                <span className="mb-2 block text-sm text-ink-muted">Color</span>
                <ColorSwatchPicker
                  labelPrefix="Use label color"
                  onChange={setLabelColor}
                  value={labelColor}
                />
              </div>
              <button
                className="w-full rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/50 hover:text-white active:scale-[0.99]"
                onClick={() => addLabel()}
                type="button"
              >
                Add label
              </button>
            </div>
          </div>

          {labels.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {labels.map((label) => (
                <button
                  className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] ${getLabelClass(label.color)}`}
                  key={label.id}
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
                className="rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/50 hover:text-white active:scale-[0.99]"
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
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-frame/80 bg-surface-raised/60 px-3 py-3"
                  key={subtask.id}
                >
                  <label className="flex items-center">
                    <input
                      checked={subtask.isCompleted}
                      className="sr-only"
                      onChange={(event) =>
                        onUpdateSubtask(subtask.id, {
                          isCompleted: event.target.checked
                        })
                      }
                      type="checkbox"
                    />
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                        subtask.isCompleted
                          ? "border-accent-lime/60 bg-accent-lime text-canvas"
                          : "border-frame bg-canvas/70 text-transparent"
                      }`}
                    >
                      <CheckIcon />
                    </span>
                  </label>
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
                    aria-label="Delete subtask"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/35 text-rose-200 transition hover:border-rose-400/60"
                    onClick={() => onDeleteSubtask(subtask.id)}
                    type="button"
                  >
                    <TrashIcon />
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
                aria-label={deleting ? "Deleting task" : "Delete task"}
                className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/35 text-rose-200 transition hover:border-rose-400/60"
                disabled={deleting}
                onClick={() => onDelete(task.id)}
                type="button"
              >
                <TrashIcon />
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              className="rounded-2xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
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
    </ModalShell>
  );
}
