import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  attachClosestEdge,
  extractClosestEdge
} from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { getReorderDestinationIndex } from "@atlaskit/pragmatic-drag-and-drop-hitbox/util/get-reorder-destination-index";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { preserveOffsetOnSource } from "@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import type { DropTargetRecord, Input } from "@atlaskit/pragmatic-drag-and-drop/types";
import {
  type ButtonHTMLAttributes,
  type FocusEvent,
  type FormEvent,
  type MutableRefObject,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router-dom";

import { ModalShell } from "../../components/modal-shell";
import {
  type ApiError,
  apiRequest,
  fetchProjects,
  type Project,
  type ProjectMember,
  useSession
} from "../auth/session";
import { ProjectMembers } from "../projects/project-members";
import {
  type BoardColumn,
  type BoardSnapshot,
  type BoardTask,
  createBoardColumn,
  createBoardSubtask,
  createBoardTask,
  deleteBoardColumn,
  deleteBoardSubtask,
  deleteBoardTask,
  fetchBoardSnapshot,
  moveBoardTask,
  reorderBoardColumns,
  updateBoardProject,
  updateBoardColumn,
  updateBoardSubtask,
  updateBoardTask
} from "./board-api";
import {
  buildBoardState,
  getColumnReorderPayload,
  getColumnTasks,
  getTaskMovePayload,
  moveTaskByLocation,
  reorderColumnsByIndex,
  sortByOrderKey
} from "./dnd/board-state";
import { connectBoardSocket } from "./socket-client";
import {
  accentOptions,
  formatDueDate,
  getAccentLineClass,
  getAccentSwatchClass,
  getAvatarClass,
  initialsForName
} from "./board-theme";
import { TaskCard } from "./task-card";
import { TaskModal } from "./task-modal";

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

function PersonPlusIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 7a5 5 0 0 1 10 0M15.5 6.25h4m-2-2v4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M4 6.25h12M4 10h12M4 13.75h12"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M6.5 3.75v2.5M13.5 3.75v2.5M4.75 8.25h10.5M5.5 5.75h9a1.25 1.25 0 0 1 1.25 1.25v7.25A1.25 1.25 0 0 1 14.5 15.5h-9a1.25 1.25 0 0 1-1.25-1.25V7A1.25 1.25 0 0 1 5.5 5.75Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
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

function IconButton({
  ariaLabel,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  ariaLabel: string;
}) {
  return (
    <button
      aria-label={ariaLabel}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-frame bg-canvas/55 text-ink-muted transition hover:border-accent-lime/45 hover:text-white ${className ?? ""}`}
      type="button"
      {...props}
    >
      {children}
    </button>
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

type TaskDragData = {
  kind: "task";
  projectId: string;
  taskId: string;
  columnId: string;
  index: number;
};

type TaskDropData = TaskDragData;

type ColumnDragData = {
  kind: "column";
  projectId: string;
  columnId: string;
  index: number;
};

type ColumnDropData = ColumnDragData;

type ColumnBodyDropData = {
  kind: "column-body";
  projectId: string;
  columnId: string;
};

type QuickCreateTaskDraft = {
  columnId: string;
  title: string;
  dueDate: string;
  assigneeId: string | null;
  isAssigneePickerOpen: boolean;
  isDueDatePickerOpen: boolean;
};

function isTaskDragData(data: Record<string | symbol, unknown>): data is TaskDragData {
  return data.kind === "task";
}

function isColumnDragData(data: Record<string | symbol, unknown>): data is ColumnDragData {
  return data.kind === "column";
}

function isColumnBodyDropData(
  data: Record<string | symbol, unknown>
): data is ColumnBodyDropData {
  return data.kind === "column-body";
}

function getTaskLocationFromSnapshot(snapshot: BoardSnapshot, taskId: string) {
  const task = snapshot.tasks.find((candidate) => candidate.id === taskId);

  if (!task) {
    return null;
  }

  const columnTasks = getColumnTasks(snapshot, task.columnId);
  const index = columnTasks.findIndex((candidate) => candidate.id === taskId);

  if (index === -1) {
    return null;
  }

  return {
    columnId: task.columnId,
    index
  };
}

function getColumnIndexFromSnapshot(snapshot: BoardSnapshot, columnId: string) {
  return sortByOrderKey(snapshot.columns).findIndex((column) => column.id === columnId);
}

function renderNativePreview(
  element: HTMLElement,
  nativeSetDragImage: DataTransfer["setDragImage"] | null,
  input: Input
) {
  if (!nativeSetDragImage) {
    return;
  }

  setCustomNativeDragPreview({
    nativeSetDragImage,
    getOffset: preserveOffsetOnSource({
      element,
      input
    }),
    render: ({ container }) => {
      const rect = element.getBoundingClientRect();
      const clone = element.cloneNode(true) as HTMLElement;

      clone.style.boxSizing = "border-box";
      clone.style.width = `${rect.width}px`;
      clone.style.height = `${rect.height}px`;
      clone.style.margin = "0";
      clone.style.transform = "none";
      clone.style.pointerEvents = "none";
      container.appendChild(clone);

      return () => {
        container.textContent = "";
      };
    }
  });
}

function getTaskDestination(args: {
  snapshot: BoardSnapshot;
  source: TaskDragData;
  dropTargets: DropTargetRecord[];
}): {
  columnId: string;
  index: number;
  key: string;
} | null {
  const target = args.dropTargets.find(
    (record) => isTaskDragData(record.data) || isColumnBodyDropData(record.data)
  );

  if (!target) {
    return null;
  }

  if (isTaskDragData(target.data)) {
    const closestEdge = extractClosestEdge(target.data);
    const destinationIndex =
      target.data.columnId === args.source.columnId
        ? getReorderDestinationIndex({
            startIndex: args.source.index,
            indexOfTarget: target.data.index,
            closestEdgeOfTarget: closestEdge,
            axis: "vertical"
          })
        : target.data.index + (closestEdge === "bottom" ? 1 : 0);

    return {
      columnId: target.data.columnId,
      index: destinationIndex,
      key: `task:${target.data.taskId}:${closestEdge ?? "none"}`
    };
  }

  if (!isColumnBodyDropData(target.data)) {
    return null;
  }

  const destinationIndex = getColumnTasks(args.snapshot, target.data.columnId).length;

  return {
    columnId: target.data.columnId,
    index: destinationIndex,
    key: `column-body:${target.data.columnId}:${destinationIndex}`
  };
}

function getColumnDestination(args: {
  source: ColumnDragData;
  dropTargets: DropTargetRecord[];
}): {
  index: number;
  key: string;
} | null {
  const target = args.dropTargets.find((record) => isColumnDragData(record.data));

  if (!target || !isColumnDragData(target.data)) {
    return null;
  }

  const closestEdge = extractClosestEdge(target.data);

  return {
    index: getReorderDestinationIndex({
      startIndex: args.source.index,
      indexOfTarget: target.data.index,
      closestEdgeOfTarget: closestEdge,
      axis: "horizontal"
    }),
    key: `column:${target.data.columnId}:${closestEdge ?? "none"}`
  };
}

function useTaskElementDnd(args: {
  taskId: string;
  projectId: string;
  boardRef: MutableRefObject<BoardSnapshot | null>;
  dragBaseSnapshotRef: MutableRefObject<BoardSnapshot | null>;
  isDragDisabled: boolean;
}) {
  const elementRef = useRef<HTMLButtonElement | null>(null);
  const disabledRef = useRef(args.isDragDisabled);

  useEffect(() => {
    disabledRef.current = args.isDragDisabled;
  }, [args.isDragDisabled]);

  useEffect(() => {
    const element = elementRef.current;

    if (!element) {
      return;
    }

    return combine(
      draggable({
        element,
        canDrag: () => !disabledRef.current,
        getInitialData: () => {
          const snapshot = args.boardRef.current;
          const location = snapshot ? getTaskLocationFromSnapshot(snapshot, args.taskId) : null;

          return {
            kind: "task",
            projectId: args.projectId,
            taskId: args.taskId,
            columnId: location?.columnId ?? "",
            index: location?.index ?? -1
          } satisfies TaskDragData;
        },
        onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
          renderNativePreview(element, nativeSetDragImage, location.current.input);
        }
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) =>
          !disabledRef.current &&
          isTaskDragData(source.data) &&
          source.data.projectId === args.projectId &&
          source.data.taskId !== args.taskId,
        getData: ({ input, element }) => {
          const snapshot = args.dragBaseSnapshotRef.current ?? args.boardRef.current;
          const location = snapshot ? getTaskLocationFromSnapshot(snapshot, args.taskId) : null;
          const data = {
            kind: "task",
            projectId: args.projectId,
            taskId: args.taskId,
            columnId: location?.columnId ?? "",
            index: location?.index ?? -1
          } satisfies TaskDropData;

          return attachClosestEdge(data, {
            input,
            element,
            allowedEdges: ["top", "bottom"]
          });
        },
        getIsSticky: () => true
      })
    );
  }, [args.boardRef, args.dragBaseSnapshotRef, args.projectId, args.taskId]);

  return elementRef;
}

function useColumnElementDnd(args: {
  columnId: string;
  projectId: string;
  boardRef: MutableRefObject<BoardSnapshot | null>;
  dragBaseSnapshotRef: MutableRefObject<BoardSnapshot | null>;
  isDragDisabled: boolean;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const handleRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const disabledRef = useRef(args.isDragDisabled);

  useEffect(() => {
    disabledRef.current = args.isDragDisabled;
  }, [args.isDragDisabled]);

  useEffect(() => {
    const sectionElement = sectionRef.current;
    const handleElement = handleRef.current;
    const bodyElement = bodyRef.current;

    if (!sectionElement || !handleElement || !bodyElement) {
      return;
    }

    return combine(
      draggable({
        element: sectionElement,
        dragHandle: handleElement,
        canDrag: () => !disabledRef.current,
        getInitialData: () => {
          const snapshot = args.boardRef.current;

          return {
            kind: "column",
            projectId: args.projectId,
            columnId: args.columnId,
            index: snapshot ? getColumnIndexFromSnapshot(snapshot, args.columnId) : -1
          } satisfies ColumnDragData;
        },
        onGenerateDragPreview: ({ nativeSetDragImage, location }) => {
          renderNativePreview(sectionElement, nativeSetDragImage, location.current.input);
        }
      }),
      dropTargetForElements({
        element: sectionElement,
        canDrop: ({ source }) =>
          !disabledRef.current &&
          isColumnDragData(source.data) &&
          source.data.projectId === args.projectId &&
          source.data.columnId !== args.columnId,
        getData: ({ input, element }) => {
          const snapshot = args.dragBaseSnapshotRef.current ?? args.boardRef.current;
          const data = {
            kind: "column",
            projectId: args.projectId,
            columnId: args.columnId,
            index: snapshot ? getColumnIndexFromSnapshot(snapshot, args.columnId) : -1
          } satisfies ColumnDropData;

          return attachClosestEdge(data, {
            input,
            element,
            allowedEdges: ["left", "right"]
          });
        },
        getIsSticky: () => true
      }),
      dropTargetForElements({
        element: bodyElement,
        canDrop: ({ source }) =>
          !disabledRef.current &&
          isTaskDragData(source.data) &&
          source.data.projectId === args.projectId,
        getData: () =>
          ({
            kind: "column-body",
            projectId: args.projectId,
            columnId: args.columnId
          }) satisfies ColumnBodyDropData,
        getIsSticky: () => true
      })
    );
  }, [
    args.boardRef,
    args.columnId,
    args.dragBaseSnapshotRef,
    args.isDragDisabled,
    args.projectId
  ]);

  return {
    bodyRef,
    handleRef,
    sectionRef
  };
}

function BoardTaskCard(props: {
  projectId: string;
  task: BoardTask;
  members: ProjectMember[];
  boardRef: MutableRefObject<BoardSnapshot | null>;
  dragBaseSnapshotRef: MutableRefObject<BoardSnapshot | null>;
  isDragDisabled: boolean;
  isDragging: boolean;
  onOpen: () => void;
  onToggleComplete: (nextValue: boolean) => void;
}) {
  const ref = useTaskElementDnd({
    taskId: props.task.id,
    projectId: props.projectId,
    boardRef: props.boardRef,
    dragBaseSnapshotRef: props.dragBaseSnapshotRef,
    isDragDisabled: props.isDragDisabled
  });

  return (
    <TaskCard
      className={props.isDragging ? "opacity-45" : undefined}
      data-board-task-id={props.task.id}
      dragging={props.isDragging}
      members={props.members}
      onOpen={props.onOpen}
      onToggleComplete={props.onToggleComplete}
      ref={ref}
      task={props.task}
    />
  );
}

function QuickCreateTaskCard(props: {
  columnName: string;
  draft: QuickCreateTaskDraft;
  members: ProjectMember[];
  saving: boolean;
  onCancel: () => void;
  onChange: (draft: QuickCreateTaskDraft) => void;
  onSubmit: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const assignedMember =
    props.members.find((member) => member.id === props.draft.assigneeId) ?? null;
  const dueLabel = formatDueDate(props.draft.dueDate || null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const nextFocusTarget = event.relatedTarget as Node | null;

    if (nextFocusTarget && rootRef.current?.contains(nextFocusTarget)) {
      return;
    }

    if (props.saving) {
      return;
    }

    if (props.draft.title.trim()) {
      props.onSubmit();
      return;
    }

    props.onCancel();
  }

  return (
    <div
      className="rounded-xl border border-white/16 bg-white/[0.035] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.16)]"
      onBlur={handleBlur}
      ref={rootRef}
    >
      <input
        aria-label={`Task name for ${props.columnName}`}
        className="w-full bg-transparent text-base font-medium text-white outline-none placeholder:text-ink-muted"
        disabled={props.saving}
        onChange={(event) =>
          props.onChange({
            ...props.draft,
            title: event.target.value
          })
        }
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();

            if (props.draft.title.trim()) {
              props.onSubmit();
            }
          }

          if (event.key === "Escape") {
            event.preventDefault();
            props.onCancel();
          }
        }}
        placeholder="Write a task name"
        ref={inputRef}
        value={props.draft.title}
      />

      <div className="mt-4 flex items-center gap-2">
        <button
          aria-label={assignedMember ? `Assigned to ${assignedMember.name}` : "Assign task"}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
            assignedMember
              ? `${getAvatarClass(assignedMember.avatarColor)}`
              : "border-frame bg-canvas/55 text-ink-muted hover:border-accent-lime/45 hover:text-white"
          }`}
          disabled={props.saving}
          onClick={() =>
            props.onChange({
              ...props.draft,
              isAssigneePickerOpen: !props.draft.isAssigneePickerOpen,
              isDueDatePickerOpen: false
            })
          }
          type="button"
        >
          {assignedMember ? initialsForName(assignedMember.name) : <PersonIcon />}
        </button>
        <button
          aria-label={dueLabel ? `Due ${dueLabel}` : "Set due date"}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
            dueLabel
              ? "border-cyan-300/35 bg-cyan-400/12 text-cyan-100"
              : "border-frame bg-canvas/55 text-ink-muted hover:border-accent-lime/45 hover:text-white"
          }`}
          disabled={props.saving}
          onClick={() =>
            props.onChange({
              ...props.draft,
              isDueDatePickerOpen: !props.draft.isDueDatePickerOpen,
              isAssigneePickerOpen: false
            })
          }
          type="button"
        >
          <CalendarIcon />
        </button>
      </div>

      {props.draft.isAssigneePickerOpen ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {props.members.map((member) => {
            const selected = member.id === props.draft.assigneeId;

            return (
              <button
                aria-label={`Assign ${member.name}`}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition ${
                  selected
                    ? "border-accent-lime/40 bg-accent-lime/10 text-white"
                    : "border-frame bg-canvas/55 text-ink-muted hover:border-white/18 hover:text-white"
                }`}
                key={member.id}
                onClick={() =>
                  props.onChange({
                    ...props.draft,
                    assigneeId: selected ? null : member.id,
                    isAssigneePickerOpen: false
                  })
                }
                type="button"
              >
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full border text-[0.65rem] font-semibold uppercase ${getAvatarClass(member.avatarColor)}`}
                >
                  {initialsForName(member.name)}
                </span>
                <span className="max-w-28 truncate">{member.name}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {props.draft.isDueDatePickerOpen ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            aria-label={`Due date for ${props.columnName}`}
            className="h-10 rounded-xl border border-frame bg-canvas/75 px-3 text-sm text-ink outline-none transition focus:border-accent-lime/70"
            disabled={props.saving}
            onChange={(event) =>
              props.onChange({
                ...props.draft,
                dueDate: event.target.value
              })
            }
            type="date"
            value={props.draft.dueDate}
          />
          {props.draft.dueDate ? (
            <button
              className="text-xs font-medium uppercase tracking-[0.18em] text-ink-muted transition hover:text-white"
              disabled={props.saving}
              onClick={() =>
                props.onChange({
                  ...props.draft,
                  dueDate: "",
                  isDueDatePickerOpen: false
                })
              }
              type="button"
            >
              Clear
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function BoardColumnCard(props: {
  projectId: string;
  column: BoardColumn;
  columnTasks: BoardTask[];
  members: ProjectMember[];
  boardRef: MutableRefObject<BoardSnapshot | null>;
  dragBaseSnapshotRef: MutableRefObject<BoardSnapshot | null>;
  isDragDisabled: boolean;
  isDragging: boolean;
  activeTaskDragId: string | null;
  onCreateTask: () => void;
  quickCreateDraft: QuickCreateTaskDraft | null;
  quickCreateSaving: boolean;
  onCancelQuickCreate: () => void;
  onChangeQuickCreate: (draft: QuickCreateTaskDraft) => void;
  onSubmitQuickCreate: () => void;
  onStartEdit: () => void;
  onOpenTask: (taskId: string) => void;
  onToggleTaskComplete: (taskId: string, nextValue: boolean) => void;
}) {
  const { bodyRef, handleRef, sectionRef } = useColumnElementDnd({
    columnId: props.column.id,
    projectId: props.projectId,
    boardRef: props.boardRef,
    dragBaseSnapshotRef: props.dragBaseSnapshotRef,
    isDragDisabled: props.isDragDisabled
  });

  return (
    <section
      className={`w-[330px] min-w-[330px] rounded-2xl border border-white/6 bg-[#0f171c]/95 p-4 shadow-[0_10px_28px_rgba(0,0,0,0.18)] ${props.isDragging ? "ring-1 ring-accent-lime/30 opacity-70" : ""}`}
      data-board-column-id={props.column.id}
      ref={sectionRef}
    >
      <div
        className={`h-1.5 rounded-full bg-gradient-to-r ${getAccentLineClass(props.column.accentColor)}`}
      />

      <div className="mt-4">
        <div className="flex items-start justify-between gap-3">
          <div
            className="min-w-0 flex-1 cursor-grab active:cursor-grabbing"
            ref={handleRef}
          >
            <button
              className="max-w-full cursor-text text-left text-2xl font-semibold tracking-tight text-white transition hover:text-accent-lime"
              onClick={props.onStartEdit}
              type="button"
            >
              <span className="block truncate">{props.column.name}</span>
            </button>
          </div>
          <IconButton
            ariaLabel={`New task in ${props.column.name}`}
            onClick={props.onCreateTask}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <PlusIcon />
          </IconButton>
        </div>
      </div>

      <div
        className="mt-4 min-h-24 space-y-3 rounded-xl"
        data-board-column-body-id={props.column.id}
        ref={bodyRef}
      >
        {props.quickCreateDraft ? (
          <QuickCreateTaskCard
            columnName={props.column.name}
            draft={props.quickCreateDraft}
            members={props.members}
            onCancel={props.onCancelQuickCreate}
            onChange={props.onChangeQuickCreate}
            onSubmit={props.onSubmitQuickCreate}
            saving={props.quickCreateSaving}
          />
        ) : null}
        {props.columnTasks.length === 0 && !props.quickCreateDraft ? (
          <div className="rounded-xl border border-dashed border-frame bg-canvas/35 px-4 py-8 text-center text-sm text-ink-muted">
            No tasks in this column yet.
          </div>
        ) : null}
        {props.columnTasks.map((task) => (
          <BoardTaskCard
            boardRef={props.boardRef}
            dragBaseSnapshotRef={props.dragBaseSnapshotRef}
            isDragDisabled={props.isDragDisabled}
            isDragging={props.activeTaskDragId === task.id}
            key={task.id}
            members={props.members}
            onOpen={() => props.onOpenTask(task.id)}
            onToggleComplete={(nextValue) => props.onToggleTaskComplete(task.id, nextValue)}
            projectId={props.projectId}
            task={task}
          />
        ))}
      </div>
    </section>
  );
}

export function BoardProjectPage({
  projectId
}: {
  projectId: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionQuery = useSession();
  const boardQuery = useQuery({
    queryKey: ["board", projectId],
    queryFn: () => fetchBoardSnapshot(projectId),
    enabled: Boolean(projectId)
  });
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects
  });
  const [memberError, setMemberError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [quickCreateTaskDraft, setQuickCreateTaskDraft] = useState<QuickCreateTaskDraft | null>(
    null
  );
  const [showCreateColumn, setShowCreateColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState("");
  const [newColumnColor, setNewColumnColor] = useState<string>("lime");
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnName, setEditingColumnName] = useState("");
  const [editingColumnColor, setEditingColumnColor] = useState<string>("lime");
  const [isProjectDialogOpen, setIsProjectDialogOpen] = useState(false);
  const [isProjectSwitcherOpen, setIsProjectSwitcherOpen] = useState(false);
  const [isProjectCreateOpen, setIsProjectCreateOpen] = useState(false);
  const [isProjectNameEditing, setIsProjectNameEditing] = useState(false);
  const [isMembersDialogOpen, setIsMembersDialogOpen] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const [projectDescriptionDraft, setProjectDescriptionDraft] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDescription, setNewProjectDescription] = useState("");
  const [isConfirmingProjectDelete, setIsConfirmingProjectDelete] = useState(false);
  const [boardState, setBoardState] = useState<BoardSnapshot | null>(null);
  const [activeTaskDragId, setActiveTaskDragId] = useState<string | null>(null);
  const [activeColumnDragId, setActiveColumnDragId] = useState<string | null>(null);
  const boardRef = useRef<BoardSnapshot | null>(null);
  const rollbackSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragBaseSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragPreviewSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragPreviewLocationRef = useRef<string | null>(null);
  const projectNameInputRef = useRef<HTMLInputElement | null>(null);

  const clearDragState = () => {
    dragBaseSnapshotRef.current = null;
    dragPreviewSnapshotRef.current = null;
    dragPreviewLocationRef.current = null;
    setActiveTaskDragId(null);
    setActiveColumnDragId(null);
  };

  const syncBoardState = (snapshot: BoardSnapshot) => {
    const nextBoard = buildBoardState(snapshot);
    rollbackSnapshotRef.current = null;
    clearDragState();
    queryClient.setQueryData(["board", projectId], snapshot);
    startTransition(() => {
      setBoardState(nextBoard);
    });
  };

  function updateLocalBoardSnapshot(
    updater: (snapshot: BoardSnapshot) => BoardSnapshot | null
  ) {
    const snapshot = boardRef.current;

    if (!snapshot) {
      return;
    }

    const nextSnapshot = updater(snapshot);

    if (!nextSnapshot) {
      return;
    }

    syncBoardState(nextSnapshot);
  }

  useEffect(() => {
    if (!boardQuery.data) {
      return;
    }

    const nextBoard = buildBoardState(boardQuery.data);
    rollbackSnapshotRef.current = null;
    clearDragState();
    startTransition(() => {
      setBoardState(nextBoard);
    });
  }, [boardQuery.data]);

  async function refreshBoard() {
    const nextSnapshot = await queryClient.fetchQuery({
      queryKey: ["board", projectId],
      queryFn: () => fetchBoardSnapshot(projectId)
    });

    syncBoardState(nextSnapshot);
    return nextSnapshot;
  }

  useEffect(() => {
    if (!projectId) {
      return;
    }

    return connectBoardSocket({
      projectId,
      onHydrated: (snapshot) => {
        syncBoardState(snapshot);
      },
      onBoardChanged: () => {
        void refreshBoard();
      },
      onProjectDeleted: () => {
        queryClient.setQueryData<{ projects: Project[] }>(["projects"], (current) => ({
          projects: (current?.projects ?? []).filter((item) => item.id !== projectId)
        }));
        queryClient.removeQueries({
          queryKey: ["board", projectId]
        });
        navigate("/", { replace: true });
      }
    });
  }, [navigate, projectId, queryClient]);

  const board = boardState ?? (boardQuery.data ? buildBoardState(boardQuery.data) : null);
  boardRef.current = board;
  const project = board?.project;
  const projects = projectsQuery.data?.projects ?? [];
  const members = board?.members ?? [];
  const columns = sortByOrderKey(board?.columns ?? []);
  const tasks = board?.tasks ?? [];
  const currentUserId = sessionQuery.data?.user?.id;
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const editingColumn = columns.find((column) => column.id === editingColumnId) ?? null;
  const canManageProject = project?.role === "OWNER";
  const availableLabels = useMemo(() => {
    const deduped = new Map<string, { text: string; color: string }>();

    for (const task of tasks) {
      for (const label of task.labels) {
        const key = label.text.trim().toLowerCase();

        if (!key || deduped.has(key)) {
          continue;
        }

        deduped.set(key, {
          text: label.text,
          color: label.color
        });
      }
    }

    return [...deduped.values()].sort((left, right) => left.text.localeCompare(right.text));
  }, [tasks]);

  const tasksByColumn = useMemo(() => {
    const grouped = new Map<string, BoardTask[]>();

    if (!board) {
      return grouped;
    }

    for (const column of columns) {
      grouped.set(column.id, getColumnTasks(board, column.id));
    }

    return grouped;
  }, [board, columns]);

  const createProjectMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ project: Project }>("/projects", {
        method: "POST",
        body: JSON.stringify({
          name: newProjectName,
          description: newProjectDescription
        })
      }),
    onSuccess: (payload) => {
      queryClient.setQueryData<{ projects: Project[] }>(["projects"], (current) => ({
        projects: [payload.project, ...(current?.projects ?? [])]
      }));
      setNewProjectName("");
      setNewProjectDescription("");
      setBoardError(null);
      setIsProjectSwitcherOpen(false);
      navigate(`/projects/${payload.project.id}`, { replace: true });
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);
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
      queryClient.removeQueries({
        queryKey: ["board"]
      });
      navigate("/login", { replace: true });
    }
  });

  const addMemberMutation = useMutation({
    mutationFn: async (email: string) =>
      apiRequest<{ member: ProjectMember }>(`/projects/${projectId}/members`, {
        method: "POST",
        body: JSON.stringify({ email })
      }),
    onSuccess: async () => {
      setMemberError(null);
      await Promise.all([
        refreshBoard(),
        queryClient.invalidateQueries({ queryKey: ["projects"] })
      ]);
    },
    onError: (error: ApiError) => {
      setMemberError(error.message);
    }
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (userId: string) =>
      apiRequest<void>(`/projects/${projectId}/members/${userId}`, {
        method: "DELETE"
      }),
    onSuccess: async () => {
      setMemberError(null);
      await Promise.all([
        refreshBoard(),
        queryClient.invalidateQueries({ queryKey: ["projects"] })
      ]);
    },
    onError: (error: ApiError) => {
      setMemberError(error.message);
    }
  });

  const deleteProjectMutation = useMutation({
    mutationFn: async () =>
      apiRequest<void>(`/projects/${projectId}`, {
        method: "DELETE"
      }),
    onSuccess: async () => {
      setSettingsError(null);
      await queryClient.invalidateQueries({
        queryKey: ["projects"]
      });
      queryClient.removeQueries({
        queryKey: ["board", projectId]
      });
      navigate("/", { replace: true });
    },
    onError: (error: ApiError) => {
      setSettingsError(error.message);
    }
  });

  const updateProjectMutation = useMutation({
    mutationFn: async (input: { name: string; description: string }) =>
      updateBoardProject(projectId, {
        name: input.name,
        description: input.description.trim() || null
      }),
    onSuccess: async () => {
      setSettingsError(null);
      setIsProjectDialogOpen(false);
      setIsConfirmingProjectDelete(false);
      await Promise.all([
        refreshBoard(),
        queryClient.invalidateQueries({
          queryKey: ["projects"]
        })
      ]);
    },
    onError: (error: ApiError) => {
      setSettingsError(error.message);
    }
  });

  const createColumnMutation = useMutation({
    mutationFn: async (input: { name: string; accentColor: string }) =>
      createBoardColumn(projectId, input),
    onSuccess: async () => {
      setBoardError(null);
      setShowCreateColumn(false);
      setNewColumnName("");
      setNewColumnColor("lime");
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);
    }
  });

  const updateColumnMutation = useMutation({
    mutationFn: async (input: { columnId: string; name: string; accentColor: string }) =>
      updateBoardColumn(input.columnId, {
        name: input.name,
        accentColor: input.accentColor
      }),
    onSuccess: async () => {
      setBoardError(null);
      setEditingColumnId(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);
    }
  });

  const columnReorderMutation = useMutation({
    mutationFn: async (input: {
      columnId: string;
      beforeColumnId?: string | null;
      afterColumnId?: string | null;
    }) => reorderBoardColumns(projectId, input),
    onSuccess: async () => {
      setBoardError(null);
      rollbackSnapshotRef.current = null;
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);

      if (rollbackSnapshotRef.current) {
        setBoardState(rollbackSnapshotRef.current);
        rollbackSnapshotRef.current = null;
      }
    }
  });

  const deleteColumnMutation = useMutation({
    mutationFn: async (columnId: string) => deleteBoardColumn(columnId),
    onSuccess: async () => {
      setBoardError(null);
      setEditingColumnId(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);
    }
  });

  const taskSaveMutation = useMutation({
    mutationFn: async ({
      taskId,
      input
    }: {
      taskId?: string;
      optimisticTaskId?: string;
      quickCreateDraft?: QuickCreateTaskDraft | null;
      input: {
        columnId: string;
        title: string;
        description: string | null;
        dueDate: string | null;
        assigneeIds: string[];
        labels: Array<{
          text: string;
          color: string;
        }>;
      };
    }) => {
      if (taskId) {
        return updateBoardTask(taskId, {
          title: input.title,
          description: input.description,
          dueDate: input.dueDate,
          assigneeIds: input.assigneeIds,
          labels: input.labels
        });
      }

      return createBoardTask(projectId, input);
    },
    onSuccess: async (payload, variables) => {
      setTaskError(null);
      setSelectedTaskId(null);
      setQuickCreateTaskDraft(null);

      if (variables.taskId) {
        updateLocalBoardSnapshot((snapshot) => ({
          ...snapshot,
          tasks: snapshot.tasks.map((task) =>
            task.id === variables.taskId ? payload.task : task
          )
        }));
        return;
      }

      if (variables.optimisticTaskId) {
        updateLocalBoardSnapshot((snapshot) => ({
          ...snapshot,
          tasks: snapshot.tasks.map((task) =>
            task.id === variables.optimisticTaskId ? payload.task : task
          )
        }));
        return;
      }

      await refreshBoard();
    },
    onError: (error: ApiError, variables) => {
      if (variables.optimisticTaskId) {
        updateLocalBoardSnapshot((snapshot) => ({
          ...snapshot,
          tasks: snapshot.tasks.filter((task) => task.id !== variables.optimisticTaskId)
        }));
        setQuickCreateTaskDraft(variables.quickCreateDraft ?? null);
      }

      setTaskError(error.message);
    }
  });

  const taskCompletionMutation = useMutation({
    mutationFn: async (input: { taskId: string; isCompleted: boolean }) =>
      updateBoardTask(input.taskId, {
        isCompleted: input.isCompleted
      }),
    onSuccess: async () => {
      setTaskError(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setTaskError(error.message);
    }
  });

  const taskMoveMutation = useMutation({
    mutationFn: async (input: {
      taskId: string;
      targetColumnId: string;
      beforeTaskId?: string | null;
      afterTaskId?: string | null;
    }) =>
      moveBoardTask(input.taskId, {
        targetColumnId: input.targetColumnId,
        beforeTaskId: input.beforeTaskId,
        afterTaskId: input.afterTaskId
      }),
    onSuccess: async () => {
      setBoardError(null);
      rollbackSnapshotRef.current = null;
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setBoardError(error.message);

      if (rollbackSnapshotRef.current) {
        setBoardState(rollbackSnapshotRef.current);
        rollbackSnapshotRef.current = null;
      }
    }
  });

  const deleteTaskMutation = useMutation({
    mutationFn: async (taskId: string) => deleteBoardTask(taskId),
    onSuccess: async () => {
      setTaskError(null);
      setSelectedTaskId(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setTaskError(error.message);
    }
  });

  const createSubtaskMutation = useMutation({
    mutationFn: async (input: { taskId: string; title: string }) =>
      createBoardSubtask(input.taskId, input.title),
    onSuccess: async () => {
      setTaskError(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setTaskError(error.message);
    }
  });

  const updateSubtaskMutation = useMutation({
    mutationFn: async ({
      subtaskId,
      input
    }: {
      subtaskId: string;
      input: {
        title?: string;
        isCompleted?: boolean;
      };
    }) => updateBoardSubtask(subtaskId, input),
    onSuccess: async () => {
      setTaskError(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setTaskError(error.message);
    }
  });

  const deleteSubtaskMutation = useMutation({
    mutationFn: async (subtaskId: string) => deleteBoardSubtask(subtaskId),
    onSuccess: async () => {
      setTaskError(null);
      await refreshBoard();
    },
    onError: (error: ApiError) => {
      setTaskError(error.message);
    }
  });
  const taskMoveMutateRef = useRef(taskMoveMutation.mutate);
  const columnReorderMutateRef = useRef(columnReorderMutation.mutate);
  const isBoardMovePending = columnReorderMutation.isPending || taskMoveMutation.isPending;

  useEffect(() => {
    taskMoveMutateRef.current = taskMoveMutation.mutate;
  }, [taskMoveMutation.mutate]);

  useEffect(() => {
    columnReorderMutateRef.current = columnReorderMutation.mutate;
  }, [columnReorderMutation.mutate]);

  useEffect(() => {
    if (!projectId) {
      return;
    }

    function applyPreview(snapshot: BoardSnapshot) {
      flushSync(() => {
        setBoardState(snapshot);
      });
    }

    function previewTaskDrag(source: TaskDragData, dropTargets: DropTargetRecord[]) {
      const baseBoard = dragBaseSnapshotRef.current ?? boardRef.current;

      if (!baseBoard) {
        return;
      }

      const destination = getTaskDestination({
        snapshot: baseBoard,
        source,
        dropTargets
      });

      if (!destination) {
        if (dragPreviewLocationRef.current === null) {
          return;
        }

        dragPreviewSnapshotRef.current = null;
        dragPreviewLocationRef.current = null;
        applyPreview(baseBoard);
        return;
      }

      if (dragPreviewLocationRef.current === destination.key) {
        return;
      }

      const nextBoard = moveTaskByLocation(
        baseBoard,
        source.taskId,
        source.columnId,
        source.index,
        destination.columnId,
        destination.index
      );

      dragPreviewLocationRef.current = destination.key;
      dragPreviewSnapshotRef.current = nextBoard === baseBoard ? null : nextBoard;
      applyPreview(nextBoard);
    }

    function previewColumnDrag(source: ColumnDragData, dropTargets: DropTargetRecord[]) {
      const baseBoard = dragBaseSnapshotRef.current ?? boardRef.current;

      if (!baseBoard) {
        return;
      }

      const destination = getColumnDestination({
        source,
        dropTargets
      });

      if (!destination) {
        if (dragPreviewLocationRef.current === null) {
          return;
        }

        dragPreviewSnapshotRef.current = null;
        dragPreviewLocationRef.current = null;
        applyPreview(baseBoard);
        return;
      }

      if (dragPreviewLocationRef.current === destination.key) {
        return;
      }

      const nextBoard = reorderColumnsByIndex(baseBoard, source.index, destination.index);

      dragPreviewLocationRef.current = destination.key;
      dragPreviewSnapshotRef.current = nextBoard === baseBoard ? null : nextBoard;
      applyPreview(nextBoard);
    }

    function clearPreviewRefs() {
      dragBaseSnapshotRef.current = null;
      dragPreviewSnapshotRef.current = null;
      dragPreviewLocationRef.current = null;
      setActiveTaskDragId(null);
      setActiveColumnDragId(null);
    }

    return monitorForElements({
      canMonitor: ({ source }) =>
        (isTaskDragData(source.data) || isColumnDragData(source.data)) &&
        source.data.projectId === projectId,
      onDragStart: ({ source }) => {
        const baseBoard = boardRef.current;

        if (!baseBoard) {
          return;
        }

        rollbackSnapshotRef.current = null;
        dragBaseSnapshotRef.current = baseBoard;
        dragPreviewSnapshotRef.current = null;
        dragPreviewLocationRef.current = null;

        if (isTaskDragData(source.data)) {
          setActiveTaskDragId(source.data.taskId);
          setActiveColumnDragId(null);
          return;
        }

        if (isColumnDragData(source.data)) {
          setActiveColumnDragId(source.data.columnId);
          setActiveTaskDragId(null);
        }
      },
      onDropTargetChange: ({ source, location }) => {
        if (isTaskDragData(source.data)) {
          previewTaskDrag(source.data, location.current.dropTargets);
          return;
        }

        if (isColumnDragData(source.data)) {
          previewColumnDrag(source.data, location.current.dropTargets);
        }
      },
      onDrag: ({ source, location }) => {
        if (isTaskDragData(source.data)) {
          previewTaskDrag(source.data, location.current.dropTargets);
          return;
        }

        if (isColumnDragData(source.data)) {
          previewColumnDrag(source.data, location.current.dropTargets);
        }
      },
      onDrop: ({ source, location }) => {
        const baseBoard = dragBaseSnapshotRef.current ?? boardRef.current;
        const previewSnapshot = dragPreviewSnapshotRef.current;

        clearPreviewRefs();

        if (!baseBoard) {
          return;
        }

        if (isColumnDragData(source.data)) {
          const destination = getColumnDestination({
            source: source.data,
            dropTargets: location.current.dropTargets
          });

          if (!destination) {
            applyPreview(baseBoard);
            return;
          }

          const nextBoard =
            previewSnapshot ?? reorderColumnsByIndex(baseBoard, source.data.index, destination.index);
          const payload = getColumnReorderPayload(nextBoard.columns, source.data.columnId);

          if (!payload) {
            applyPreview(baseBoard);
            return;
          }

          rollbackSnapshotRef.current = baseBoard;
          applyPreview(nextBoard);
          columnReorderMutateRef.current(payload);
          return;
        }

        if (!isTaskDragData(source.data)) {
          return;
        }

        const destination = getTaskDestination({
          snapshot: baseBoard,
          source: source.data,
          dropTargets: location.current.dropTargets
        });

        if (!destination) {
          applyPreview(baseBoard);
          return;
        }

        const nextBoard =
          previewSnapshot ??
          moveTaskByLocation(
            baseBoard,
            source.data.taskId,
            source.data.columnId,
            source.data.index,
            destination.columnId,
            destination.index
          );
        const payload = getTaskMovePayload(nextBoard, source.data.taskId);
        const previousPayload = getTaskMovePayload(baseBoard, source.data.taskId);

        if (!payload || JSON.stringify(payload) === JSON.stringify(previousPayload)) {
          applyPreview(baseBoard);
          return;
        }

        rollbackSnapshotRef.current = baseBoard;
        applyPreview(nextBoard);
        taskMoveMutateRef.current({
          taskId: source.data.taskId,
          ...payload
        });
      }
    });
  }, [projectId]);

  function openProjectDialog() {
    if (!project) {
      return;
    }

    setSettingsError(null);
    setProjectNameDraft(project.name);
    setProjectDescriptionDraft(project.description ?? "");
    setIsProjectNameEditing(false);
    setIsConfirmingProjectDelete(false);
    setIsProjectDialogOpen(true);
  }

  function closeProjectSwitcher() {
    setIsProjectSwitcherOpen(false);
    setIsProjectCreateOpen(false);
    setNewProjectName("");
    setNewProjectDescription("");
    setBoardError(null);
  }

  function closeProjectDialog() {
    setIsProjectDialogOpen(false);
    setIsProjectNameEditing(false);
    setIsConfirmingProjectDelete(false);
    setSettingsError(null);
  }

  function closeColumnDialog() {
    setEditingColumnId(null);
    setBoardError(null);
  }

  function closeCreateColumnDialog() {
    setShowCreateColumn(false);
    setBoardError(null);
    setNewColumnName("");
    setNewColumnColor("lime");
  }

  useEffect(() => {
    if (!isProjectDialogOpen || !isProjectNameEditing) {
      return;
    }

    projectNameInputRef.current?.focus();
    projectNameInputRef.current?.select();
  }, [isProjectDialogOpen, isProjectNameEditing]);

  function openQuickCreateTask(columnId: string) {
    setTaskError(null);
    setSelectedTaskId(null);
    setQuickCreateTaskDraft({
      columnId,
      title: "",
      dueDate: "",
      assigneeId: null,
      isAssigneePickerOpen: false,
      isDueDatePickerOpen: false
    });
  }

  function closeQuickCreateTask() {
    setQuickCreateTaskDraft(null);
    setTaskError(null);
  }

  function submitQuickCreateTask() {
    if (!quickCreateTaskDraft?.title.trim()) {
      closeQuickCreateTask();
      return;
    }

    const optimisticTaskId = `draft-task-${Date.now()}`;
    const draft = quickCreateTaskDraft;

    updateLocalBoardSnapshot((snapshot) => ({
      ...snapshot,
      tasks: [
        {
          id: optimisticTaskId,
          projectId,
          columnId: draft.columnId,
          createdById: currentUserId ?? "local-user",
          title: draft.title.trim(),
          description: null,
          dueDate: draft.dueDate || null,
          isCompleted: false,
          orderKey: "000000000000",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          labels: [],
          assigneeIds: draft.assigneeId ? [draft.assigneeId] : [],
          subtaskCount: 0,
          completedSubtaskCount: 0,
          subtasks: []
        },
        ...snapshot.tasks
      ]
    }));

    setQuickCreateTaskDraft(null);
    setTaskError(null);
    taskSaveMutation.mutate({
      optimisticTaskId,
      quickCreateDraft: draft,
      input: {
        columnId: draft.columnId,
        title: draft.title.trim(),
        description: null,
        dueDate: draft.dueDate || null,
        assigneeIds: draft.assigneeId ? [draft.assigneeId] : [],
        labels: []
      }
    });
  }

  if (boardQuery.isLoading && !board) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="rounded-full border border-frame bg-surface/80 px-4 py-2 text-sm text-ink-muted">
          Loading board workspace...
        </p>
      </main>
    );
  }

  if (!project || !board) {
    return (
      <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-10">
        <section className="mx-auto flex max-w-5xl flex-col gap-6 rounded-[2rem] border border-frame bg-surface/90 p-8 shadow-panel backdrop-blur">
          <Link className="text-sm text-accent-lime" to="/">
            Back to projects
          </Link>
          <div className="space-y-3">
            <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-accent-lime">
              Project shell
            </span>
            <h1 className="text-4xl font-semibold tracking-tight text-white">
              Project unavailable
            </h1>
            <p className="max-w-2xl text-base leading-7 text-ink-muted">
              This project could not be loaded or you no longer have access to it.
            </p>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-10">
      <div className="fixed right-4 top-4 z-40 sm:right-6 sm:top-6">
        <button
          className="rounded-xl border border-frame bg-surface-raised/88 px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent-lime/60 hover:text-white"
          onClick={() => logoutMutation.mutate()}
          type="button"
        >
          Log out
        </button>
      </div>

      <section className="mx-auto flex max-w-[1500px] flex-col gap-6">
        {boardError ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {boardError}
          </p>
        ) : null}

        <section className="rounded-2xl border border-frame/80 bg-surface/78 p-5 shadow-panel backdrop-blur">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <IconButton
                ariaLabel="Open project switcher"
                onClick={() => {
                  setBoardError(null);
                  setIsProjectSwitcherOpen(true);
                }}
              >
                <MenuIcon />
              </IconButton>
              <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                <button
                  className="truncate text-left transition hover:text-accent-lime"
                  onClick={openProjectDialog}
                  type="button"
                >
                  {project.name}
                </button>
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                ariaLabel="Open project members"
                onClick={() => setIsMembersDialogOpen(true)}
              >
                <PersonPlusIcon />
              </IconButton>
              <IconButton
                ariaLabel="Add column"
                onClick={() => {
                  setBoardError(null);
                  setShowCreateColumn(true);
                }}
              >
                <PlusIcon />
              </IconButton>
            </div>
          </div>

          <div className="board-scroll overflow-x-auto pb-2">
            <div className="flex min-w-full items-start gap-5">
              {columns.map((column) => {
                const columnTasks = tasksByColumn.get(column.id) ?? [];
                const isEditingColumn = editingColumnId === column.id;

                return (
                  <BoardColumnCard
                    activeTaskDragId={activeTaskDragId}
                    boardRef={boardRef}
                    column={column}
                    columnTasks={columnTasks}
                    dragBaseSnapshotRef={dragBaseSnapshotRef}
                    isDragDisabled={isEditingColumn || isBoardMovePending}
                    isDragging={activeColumnDragId === column.id}
                    key={column.id}
                    members={members}
                    onCancelQuickCreate={closeQuickCreateTask}
                    onChangeQuickCreate={setQuickCreateTaskDraft}
                    onCreateTask={() => openQuickCreateTask(column.id)}
                    onOpenTask={(taskId) => {
                      setTaskError(null);
                      setQuickCreateTaskDraft(null);
                      setSelectedTaskId(taskId);
                    }}
                    onSubmitQuickCreate={submitQuickCreateTask}
                    onToggleTaskComplete={(taskId, nextValue) => {
                      setTaskError(null);
                      taskCompletionMutation.mutate({
                        taskId,
                        isCompleted: nextValue
                      });
                    }}
                    onStartEdit={() => {
                      setBoardError(null);
                      setEditingColumnId(column.id);
                      setEditingColumnName(column.name);
                      setEditingColumnColor(column.accentColor);
                    }}
                    projectId={projectId}
                    quickCreateDraft={
                      quickCreateTaskDraft?.columnId === column.id ? quickCreateTaskDraft : null
                    }
                    quickCreateSaving={taskSaveMutation.isPending && !selectedTaskId}
                  />
                );
              })}
            </div>
          </div>
        </section>
      </section>

      {showCreateColumn ? (
        <ModalShell
          onClose={closeCreateColumnDialog}
          panelClassName="max-w-xl"
        >
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-white">Create column</h2>
          </div>

          <form
            className="mt-8 space-y-5"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              setBoardError(null);
              createColumnMutation.mutate({
                name: newColumnName,
                accentColor: newColumnColor
              });
            }}
          >
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Column name</span>
              <input
                className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setNewColumnName(event.target.value)}
                placeholder="Column name"
                required
                value={newColumnName}
              />
            </label>

            <div>
              <span className="mb-2 block text-sm text-ink-muted">Color</span>
              <ColorSwatchPicker
                labelPrefix="Use column color"
                onChange={setNewColumnColor}
                value={newColumnColor}
              />
            </div>

            {boardError ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {boardError}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-3">
              <button
                className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
                onClick={closeCreateColumnDialog}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={createColumnMutation.isPending || !newColumnName.trim()}
                type="submit"
              >
                {createColumnMutation.isPending ? "Creating..." : "Create column"}
              </button>
            </div>
          </form>
        </ModalShell>
      ) : null}

      {editingColumn ? (
        <ModalShell onClose={closeColumnDialog} panelClassName="max-w-xl">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-white">
              {editingColumn.name}
            </h2>
          </div>

          <form
            className="mt-8 space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              setBoardError(null);
              updateColumnMutation.mutate({
                columnId: editingColumn.id,
                name: editingColumnName,
                accentColor: editingColumnColor
              });
            }}
          >
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Column name</span>
              <input
                className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setEditingColumnName(event.target.value)}
                required
                value={editingColumnName}
              />
            </label>

            <div>
              <span className="mb-2 block text-sm text-ink-muted">Color</span>
              <ColorSwatchPicker
                labelPrefix="Use column color"
                onChange={setEditingColumnColor}
                value={editingColumnColor}
              />
            </div>

            {boardError ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {boardError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <IconButton
                ariaLabel={`Delete ${editingColumn.name}`}
                className="border-rose-500/30 text-rose-200 hover:border-rose-400/60"
                onClick={() => {
                  setBoardError(null);
                  deleteColumnMutation.mutate(editingColumn.id);
                }}
              >
                <TrashIcon />
              </IconButton>
              <div className="flex flex-wrap gap-3">
                <button
                  className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
                  onClick={closeColumnDialog}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                  disabled={
                    updateColumnMutation.isPending ||
                    !editingColumnName.trim() ||
                    (editingColumnName.trim() === editingColumn.name &&
                      editingColumnColor === editingColumn.accentColor)
                  }
                  type="submit"
                >
                  {updateColumnMutation.isPending ? "Saving..." : "Save column"}
                </button>
              </div>
            </div>
          </form>
        </ModalShell>
      ) : null}

      {isProjectSwitcherOpen ? (
        <ModalShell onClose={closeProjectSwitcher} panelClassName="max-w-xl">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-3xl font-semibold tracking-tight text-white">Projects</h2>
              <button
                aria-label={
                  isProjectCreateOpen ? "Hide create project form" : "Show create project form"
                }
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-frame bg-canvas/55 text-ink-muted transition hover:border-accent-lime/45 hover:text-white"
                onClick={() => {
                  setBoardError(null);
                  setIsProjectCreateOpen((current) => !current);
                }}
                type="button"
              >
                <PlusIcon />
              </button>
            </div>
          </div>

          <div className="mt-8 space-y-5">
            <div
              className={`overflow-hidden transition-all duration-200 ${
                isProjectCreateOpen ? "max-h-[24rem] opacity-100" : "max-h-0 opacity-0"
              }`}
            >
              <form
                className="space-y-4 pb-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setBoardError(null);
                  createProjectMutation.mutate();
                }}
              >
                <label className="flex flex-col gap-2 text-sm text-ink-muted">
                  <span>Project name</span>
                  <input
                    className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                    onChange={(event) => setNewProjectName(event.target.value)}
                    placeholder="Platform Rewrite"
                    value={newProjectName}
                  />
                </label>
                <label className="flex flex-col gap-2 text-sm text-ink-muted">
                  <span>Description</span>
                  <textarea
                    className="min-h-24 rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                    onChange={(event) => setNewProjectDescription(event.target.value)}
                    placeholder="Optional context for the workspace."
                    value={newProjectDescription}
                  />
                </label>
                <div className="flex justify-end">
                  <button
                    className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                    disabled={createProjectMutation.isPending || !newProjectName.trim()}
                    type="submit"
                  >
                    {createProjectMutation.isPending ? "Creating..." : "Create project"}
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-3">
              {projectsQuery.isLoading ? (
                <p className="text-sm text-ink-muted">Loading projects...</p>
              ) : (
                projects.map((item) => (
                  <button
                    className={`block w-full rounded-xl border p-4 text-left transition ${
                      item.id === project.id
                        ? "border-accent-lime/40 bg-accent-lime/8"
                        : "border-frame bg-surface-raised/80 hover:border-accent-lime/45 hover:bg-surface-raised"
                    }`}
                    key={item.id}
                    onClick={() => {
                      closeProjectSwitcher();
                      navigate(`/projects/${item.id}`);
                    }}
                    type="button"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="text-base font-medium text-white">{item.name}</p>
                        {item.description ? (
                          <p className="mt-1 text-sm text-ink-muted">{item.description}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-ink-muted">
                        <span>{item.role}</span>
                        <span>{item.memberCount} members</span>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </ModalShell>
      ) : null}

      {isProjectDialogOpen ? (
        <ModalShell onClose={closeProjectDialog} panelClassName="max-w-xl">
          <div>
            {canManageProject ? (
              isProjectNameEditing ? (
                <input
                  aria-label="Project name"
                  className="w-full rounded-2xl border border-transparent bg-transparent px-0 text-3xl font-semibold tracking-tight text-white outline-none transition placeholder:text-white/35 focus:border-frame/80 focus:bg-canvas/35 focus:px-4"
                  onBlur={() => setIsProjectNameEditing(false)}
                  onChange={(event) => setProjectNameDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setProjectNameDraft(project.name);
                      setIsProjectNameEditing(false);
                    }
                  }}
                  ref={projectNameInputRef}
                  value={projectNameDraft}
                />
              ) : (
                <button
                  className="text-left text-3xl font-semibold tracking-tight text-white transition hover:text-accent-lime"
                  onClick={() => setIsProjectNameEditing(true)}
                  type="button"
                >
                  {projectNameDraft}
                </button>
              )
            ) : (
              <h2 className="text-3xl font-semibold tracking-tight text-white">{project.name}</h2>
            )}
          </div>

          <form
            className="mt-8 space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              setSettingsError(null);
              updateProjectMutation.mutate({
                name: projectNameDraft.trim(),
                description: projectDescriptionDraft
              });
            }}
          >
            <label className="flex flex-col gap-2 text-sm text-ink-muted">
              <span>Description</span>
              <textarea
                className="min-h-32 rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70 disabled:cursor-default disabled:opacity-70"
                disabled={!canManageProject}
                onChange={(event) => setProjectDescriptionDraft(event.target.value)}
                placeholder="Add some context for this workspace."
                value={projectDescriptionDraft}
              />
            </label>

            {settingsError ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {settingsError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-3">
                <button
                  className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
                  onClick={closeProjectDialog}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                  disabled={
                    !canManageProject ||
                    updateProjectMutation.isPending ||
                    !projectNameDraft.trim() ||
                    (projectNameDraft.trim() === project.name &&
                      projectDescriptionDraft.trim() === (project.description ?? ""))
                  }
                  type="submit"
                >
                  {updateProjectMutation.isPending ? "Saving..." : "Save project"}
                </button>
              </div>

              {canManageProject ? (
                isConfirmingProjectDelete ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-rose-200">Delete this project?</p>
                    <button
                      className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-white/12 hover:bg-white/6 hover:text-white active:bg-white/10"
                      onClick={() => setIsConfirmingProjectDelete(false)}
                      type="button"
                    >
                      Keep it
                    </button>
                    <button
                      className="rounded-xl bg-rose-500 px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                      disabled={deleteProjectMutation.isPending}
                      onClick={() => {
                        setSettingsError(null);
                        deleteProjectMutation.mutate();
                      }}
                      type="button"
                    >
                      {deleteProjectMutation.isPending ? "Deleting..." : "Confirm delete"}
                    </button>
                  </div>
                ) : (
                  <button
                    className="rounded-xl border border-rose-500/35 px-4 py-3 text-sm font-medium text-rose-200 transition hover:border-rose-400/60"
                    onClick={() => setIsConfirmingProjectDelete(true)}
                    type="button"
                  >
                    Delete project
                  </button>
                )
              ) : null}
            </div>
          </form>
        </ModalShell>
      ) : null}

      {isMembersDialogOpen ? (
        <ModalShell
          onClose={() => setIsMembersDialogOpen(false)}
          panelClassName="max-w-2xl"
        >
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-lime">
              Members
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">
              {project.name}
            </h2>
          </div>

          <ProjectMembers
            addMemberPending={addMemberMutation.isPending}
            canManageMembers={canManageProject}
            currentUserId={currentUserId}
            errorMessage={memberError}
            members={members}
            onAddMember={(email) => {
              setMemberError(null);
              addMemberMutation.mutate(email);
            }}
            onRemoveMember={(userId) => {
              setMemberError(null);
              removeMemberMutation.mutate(userId);
            }}
            removePendingUserId={
              removeMemberMutation.isPending ? removeMemberMutation.variables ?? null : null
            }
          />
        </ModalShell>
      ) : null}

      <TaskModal
        availableLabels={availableLabels}
        columns={columns}
        defaultColumnId={selectedTask?.columnId ?? null}
        deleting={deleteTaskMutation.isPending}
        errorMessage={taskError}
        key={selectedTaskId ?? "task-modal"}
        members={members}
        onClose={() => {
          setSelectedTaskId(null);
          setTaskError(null);
        }}
        onCreateSubtask={(taskId, title) => {
          setTaskError(null);
          createSubtaskMutation.mutate({ taskId, title });
        }}
        onDelete={(taskId) => {
          setTaskError(null);
          deleteTaskMutation.mutate(taskId);
        }}
        onDeleteSubtask={(subtaskId) => {
          setTaskError(null);
          deleteSubtaskMutation.mutate(subtaskId);
        }}
        onSave={(input, taskId) => {
          setTaskError(null);
          taskSaveMutation.mutate({
            taskId,
            input
          });
        }}
        onUpdateSubtask={(subtaskId, input) => {
          setTaskError(null);
          updateSubtaskMutation.mutate({
            subtaskId,
            input
          });
        }}
        open={Boolean(selectedTaskId)}
        saving={taskSaveMutation.isPending}
        task={selectedTask}
      />
    </main>
  );
}
