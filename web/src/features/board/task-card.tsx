import type { ProjectMember } from "../auth/session";
import type { BoardTask } from "./board-api";
import {
  formatDueDate,
  getAvatarClass,
  getDueDateTone,
  getLabelClass,
  initialsForName
} from "./board-theme";

export function TaskCard({
  task,
  members,
  onOpen,
  dragging = false
}: {
  task: BoardTask;
  members: ProjectMember[];
  onOpen: () => void;
  dragging?: boolean;
}) {
  const assignees = members.filter((member) => task.assigneeIds.includes(member.id));
  const dueLabel = formatDueDate(task.dueDate);

  return (
    <button
      className={`group flex w-full flex-col gap-4 rounded-[1.4rem] border border-frame/90 bg-canvas/95 p-4 text-left shadow-[0_22px_60px_rgba(0,0,0,0.24)] transition hover:-translate-y-0.5 hover:border-white/12 hover:bg-surface-raised/95 ${dragging ? "border-accent-lime/45 shadow-[0_30px_90px_rgba(143,227,136,0.15)] ring-1 ring-accent-lime/35" : ""}`}
      onClick={onOpen}
      type="button"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {task.labels.map((label) => (
            <span
              key={label.id}
              className={`rounded-full border px-2.5 py-1 text-[0.68rem] font-medium uppercase tracking-[0.18em] ${getLabelClass(label.color)}`}
            >
              {label.text}
            </span>
          ))}
        </div>
        <div>
          <p className="text-base font-semibold tracking-tight text-white">{task.title}</p>
          {task.description ? (
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-ink-muted">
              {task.description}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {dueLabel ? (
          <span
            className={`rounded-full border px-3 py-1 text-[0.7rem] font-medium uppercase tracking-[0.18em] ${getDueDateTone(task.dueDate)}`}
          >
            Due {dueLabel}
          </span>
        ) : null}
        <span className="rounded-full border border-frame bg-surface-raised/85 px-3 py-1 text-[0.7rem] font-medium uppercase tracking-[0.18em] text-ink-muted">
          {task.completedSubtaskCount}/{task.subtaskCount} subtasks
        </span>
      </div>

      {assignees.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex -space-x-2">
            {assignees.slice(0, 4).map((assignee) => (
              <span
                key={assignee.id}
                aria-label={assignee.name}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border text-xs font-semibold uppercase ${getAvatarClass(assignee.avatarColor)}`}
                title={assignee.name}
              >
                {initialsForName(assignee.name)}
              </span>
            ))}
          </div>
          <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">
            {assignees.map((assignee) => assignee.name).join(", ")}
          </p>
        </div>
      ) : (
        <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">
          Unassigned
        </p>
      )}
    </button>
  );
}
