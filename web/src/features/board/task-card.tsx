import {
  forwardRef,
  type ButtonHTMLAttributes,
  type CSSProperties
} from "react";

import type { ProjectMember } from "../auth/session";
import type { BoardTask } from "./board-api";
import {
  formatDueDate,
  getAvatarClass,
  getDueDateTone,
  initialsForName
} from "./board-theme";

type TaskCardProps = {
  task: BoardTask;
  members: ProjectMember[];
  onOpen: () => void;
  dragging?: boolean;
  className?: string;
  style?: CSSProperties;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">;

export const TaskCard = forwardRef<HTMLButtonElement, TaskCardProps>(function TaskCard(
  {
    task,
    members,
    onOpen,
    dragging = false,
    className,
    style,
    ...buttonProps
  },
  ref
) {
  const assignees = members.filter((member) => task.assigneeIds.includes(member.id));
  const dueLabel = formatDueDate(task.dueDate);

  return (
    <button
      {...buttonProps}
      className={`group flex w-full flex-col gap-4 rounded-xl border border-frame/90 bg-canvas/95 p-4 text-left shadow-[0_8px_22px_rgba(0,0,0,0.16)] transition hover:-translate-y-0.5 hover:border-white/12 hover:bg-surface-raised/95 ${dragging ? "border-accent-lime/45 shadow-[0_12px_32px_rgba(143,227,136,0.12)] ring-1 ring-accent-lime/35" : ""} ${className ?? ""}`}
      onClick={onOpen}
      ref={ref}
      style={style}
      type="button"
    >
      <div className="space-y-3">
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
        {task.subtaskCount > 0 ? (
          <span className="rounded-full border border-frame bg-surface-raised/85 px-3 py-1 text-[0.7rem] font-medium uppercase tracking-[0.18em] text-ink-muted">
            {task.completedSubtaskCount}/{task.subtaskCount} subtasks
          </span>
        ) : null}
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
      ) : null}
    </button>
  );
});
