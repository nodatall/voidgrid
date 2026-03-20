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
  getLabelClass,
  initialsForName
} from "./board-theme";

type TaskCardProps = {
  task: BoardTask;
  members: ProjectMember[];
  onOpen: () => void;
  onToggleComplete: (nextValue: boolean) => void;
  dragging?: boolean;
  className?: string;
  style?: CSSProperties;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">;

export const TaskCard = forwardRef<HTMLButtonElement, TaskCardProps>(function TaskCard(
  {
    task,
    members,
    onOpen,
    onToggleComplete,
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
      className={`group relative flex w-full flex-col gap-4 overflow-hidden rounded-xl border border-frame/90 bg-canvas/95 p-4 text-left shadow-[0_8px_22px_rgba(0,0,0,0.16)] transition hover:-translate-y-0.5 hover:border-white/12 hover:bg-surface-raised/95 ${task.isCompleted ? "border-frame/70 bg-[#18252b]" : ""} ${dragging ? "border-accent-lime/45 shadow-[0_12px_32px_rgba(143,227,136,0.12)] ring-1 ring-accent-lime/35" : ""} ${className ?? ""}`}
      onClick={onOpen}
      ref={ref}
      style={style}
      type="button"
    >
      {task.isCompleted ? (
        <div className="pointer-events-none absolute inset-0 bg-white/[0.07] backdrop-opacity-100" />
      ) : null}

      <div className="relative z-10 flex items-start justify-between gap-3">
        <div>
          <p className={`text-base font-semibold tracking-tight ${task.isCompleted ? "text-ink" : "text-white"}`}>
            {task.title}
          </p>
          {task.labels.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {task.labels.map((label) => (
                <span
                  className={`rounded-full border px-2.5 py-1 text-[0.65rem] font-medium uppercase tracking-[0.18em] ${getLabelClass(label.color)}`}
                  key={label.id}
                >
                  {label.text}
                </span>
              ))}
            </div>
          ) : null}
          {task.description ? (
            <p
              className={`mt-2 line-clamp-3 text-sm leading-6 ${task.isCompleted ? "text-ink-muted/85" : "text-ink-muted"}`}
            >
              {task.description}
            </p>
          ) : null}
        </div>
        <span
          aria-checked={task.isCompleted}
          aria-label={task.isCompleted ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
            task.isCompleted
              ? "border-accent-lime/50 bg-accent-lime text-canvas"
              : "border-frame bg-canvas/70 text-transparent hover:border-accent-lime/40"
          }`}
          onKeyDown={(event) => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              onToggleComplete(!task.isCompleted);
            }
          }}
          onClick={(event) => {
            event.stopPropagation();
            onToggleComplete(!task.isCompleted);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          role="checkbox"
          tabIndex={0}
        >
          <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none">
            <path
              d="m3.5 8 2.6 2.6L12.5 4.2"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
          </svg>
        </span>
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-2">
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
        <div className="relative z-10 flex flex-wrap items-center gap-3">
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
        </div>
      ) : null}
    </button>
  );
});
