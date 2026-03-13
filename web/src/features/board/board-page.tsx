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

import {
  type ApiError,
  apiRequest,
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
import { accentOptions, getAccentLineClass } from "./board-theme";
import { TaskCard } from "./task-card";
import { TaskModal } from "./task-modal";

function ArrowLeftIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M11.5 4.5 6 10l5.5 5.5M6.75 10h8.25"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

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

function PencilIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="m13.75 3.75 2.5 2.5M5 15l2.25-.25 8-8a1.77 1.77 0 0 0-2.5-2.5l-8 8L5 15Z"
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

function CloseIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="m5.5 5.5 9 9m0-9-9 9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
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
      ref={ref}
      task={props.task}
    />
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
  isEditing: boolean;
  editingColumnName: string;
  editingColumnColor: string;
  updateColumnPending: boolean;
  onEditingColumnNameChange: (value: string) => void;
  onEditingColumnColorChange: (value: string) => void;
  onSubmitEdit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelEdit: () => void;
  onCreateTask: () => void;
  onStartEdit: () => void;
  onDelete: () => void;
  onOpenTask: (taskId: string) => void;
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

      {props.isEditing ? (
        <form className="mt-4 space-y-3" onSubmit={props.onSubmitEdit}>
          <input
            className="w-full rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
            onChange={(event) => props.onEditingColumnNameChange(event.target.value)}
            required
            value={props.editingColumnName}
          />
          <div className="flex gap-3">
            <select
              className="min-w-0 flex-1 rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
              onChange={(event) => props.onEditingColumnColorChange(event.target.value)}
              value={props.editingColumnColor}
            >
              {accentOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <button
              className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110"
              disabled={props.updateColumnPending}
              type="submit"
            >
              Save
            </button>
          </div>
          <button
            className="text-sm text-ink-muted"
            onClick={props.onCancelEdit}
            onPointerDown={(event) => event.stopPropagation()}
            type="button"
          >
            Cancel
          </button>
        </form>
      ) : (
        <>
          <div className="mt-4">
            <div className="flex items-start justify-between gap-3">
              <div
                className="min-w-0 flex-1 cursor-grab active:cursor-grabbing"
                ref={handleRef}
              >
                <h2 className="text-2xl font-semibold tracking-tight text-white">
                  {props.column.name}
                </h2>
                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-ink-muted">
                  {props.columnTasks.length} cards
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <IconButton
                  ariaLabel={`New task in ${props.column.name}`}
                  onClick={props.onCreateTask}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <PlusIcon />
                </IconButton>
                <IconButton
                  ariaLabel={`Edit ${props.column.name}`}
                  onClick={props.onStartEdit}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <PencilIcon />
                </IconButton>
                <IconButton
                  ariaLabel={`Delete ${props.column.name}`}
                  className="border-rose-500/30 text-rose-200 hover:border-rose-400/60"
                  onClick={props.onDelete}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <TrashIcon />
                </IconButton>
              </div>
            </div>
          </div>

          <div
            className="mt-4 min-h-24 space-y-3 rounded-xl"
            data-board-column-body-id={props.column.id}
            ref={bodyRef}
          >
            {props.columnTasks.length === 0 ? (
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
                projectId={props.projectId}
                task={task}
              />
            ))}
          </div>
        </>
      )}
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
  const [memberError, setMemberError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createTaskColumnId, setCreateTaskColumnId] = useState<string | null>(null);
  const [showCreateColumn, setShowCreateColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState("");
  const [newColumnColor, setNewColumnColor] = useState<string>("lime");
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnName, setEditingColumnName] = useState("");
  const [editingColumnColor, setEditingColumnColor] = useState<string>("lime");
  const [isProjectDialogOpen, setIsProjectDialogOpen] = useState(false);
  const [isMembersDialogOpen, setIsMembersDialogOpen] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const [isConfirmingProjectDelete, setIsConfirmingProjectDelete] = useState(false);
  const [boardState, setBoardState] = useState<BoardSnapshot | null>(null);
  const [activeTaskDragId, setActiveTaskDragId] = useState<string | null>(null);
  const [activeColumnDragId, setActiveColumnDragId] = useState<string | null>(null);
  const boardRef = useRef<BoardSnapshot | null>(null);
  const rollbackSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragBaseSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragPreviewSnapshotRef = useRef<BoardSnapshot | null>(null);
  const dragPreviewLocationRef = useRef<string | null>(null);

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
  const members = board?.members ?? [];
  const columns = sortByOrderKey(board?.columns ?? []);
  const tasks = board?.tasks ?? [];
  const currentUserId = sessionQuery.data?.user?.id;
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const canManageProject = project?.role === "OWNER";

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
    mutationFn: async (name: string) =>
      updateBoardProject(projectId, {
        name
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
    onSuccess: async () => {
      setTaskError(null);
      setSelectedTaskId(null);
      setCreateTaskColumnId(null);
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
    setIsConfirmingProjectDelete(false);
    setIsProjectDialogOpen(true);
  }

  function closeProjectDialog() {
    setIsProjectDialogOpen(false);
    setIsConfirmingProjectDelete(false);
    setSettingsError(null);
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
      <section className="mx-auto flex max-w-[1500px] flex-col gap-6">
        {boardError ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {boardError}
          </p>
        ) : null}

        <section className="rounded-2xl border border-frame/80 bg-surface/78 p-5 shadow-panel backdrop-blur">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                aria-label="Back to projects"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-frame bg-canvas/55 text-ink-muted transition hover:border-accent-lime/45 hover:bg-surface-raised/80 hover:text-white"
                to="/"
              >
                <ArrowLeftIcon />
              </Link>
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
                <PersonIcon />
              </IconButton>
              <IconButton
                ariaLabel={showCreateColumn ? "Close column form" : "Add column"}
                onClick={() => setShowCreateColumn((current) => !current)}
              >
                <PlusIcon />
              </IconButton>
            </div>
          </div>

          {showCreateColumn ? (
            <form
              className="mb-5 grid gap-3 rounded-xl border border-frame bg-canvas/45 p-4 md:grid-cols-[1fr_180px_auto]"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                setBoardError(null);
                createColumnMutation.mutate({
                  name: newColumnName,
                  accentColor: newColumnColor
                });
              }}
            >
              <input
                className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setNewColumnName(event.target.value)}
                placeholder="Column name"
                required
                value={newColumnName}
              />
              <select
                className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setNewColumnColor(event.target.value)}
                value={newColumnColor}
              >
                {accentOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <button
                className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={createColumnMutation.isPending}
                type="submit"
              >
                {createColumnMutation.isPending ? "Creating..." : "Create column"}
              </button>
            </form>
          ) : null}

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
                    editingColumnColor={editingColumnColor}
                    editingColumnName={editingColumnName}
                    isDragDisabled={isEditingColumn || isBoardMovePending}
                    isDragging={activeColumnDragId === column.id}
                    isEditing={isEditingColumn}
                    key={column.id}
                    members={members}
                    onCancelEdit={() => setEditingColumnId(null)}
                    onCreateTask={() => {
                      setTaskError(null);
                      setSelectedTaskId(null);
                      setCreateTaskColumnId(column.id);
                    }}
                    onDelete={() => {
                      setBoardError(null);
                      deleteColumnMutation.mutate(column.id);
                    }}
                    onEditingColumnColorChange={setEditingColumnColor}
                    onEditingColumnNameChange={setEditingColumnName}
                    onOpenTask={(taskId) => {
                      setTaskError(null);
                      setCreateTaskColumnId(null);
                      setSelectedTaskId(taskId);
                    }}
                    onStartEdit={() => {
                      setBoardError(null);
                      setEditingColumnId(column.id);
                      setEditingColumnName(column.name);
                      setEditingColumnColor(column.accentColor);
                    }}
                    onSubmitEdit={(event) => {
                      event.preventDefault();
                      setBoardError(null);
                      updateColumnMutation.mutate({
                        columnId: column.id,
                        name: editingColumnName,
                        accentColor: editingColumnColor
                      });
                    }}
                    projectId={projectId}
                    updateColumnPending={updateColumnMutation.isPending}
                  />
                );
              })}
            </div>
          </div>
        </section>
      </section>

      {isProjectDialogOpen ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-8 backdrop-blur-sm sm:px-6"
          role="dialog"
        >
          <div className="w-full max-w-xl rounded-2xl border border-white/8 bg-surface/95 p-6 shadow-[0_18px_48px_rgba(0,0,0,0.24)] sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-lime">
                  Project
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">
                  {project.name}
                </h2>
              </div>
              <IconButton ariaLabel="Close project dialog" onClick={closeProjectDialog}>
                <CloseIcon />
              </IconButton>
            </div>

            <form
              className="mt-8 space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                setSettingsError(null);
                updateProjectMutation.mutate(projectNameDraft.trim());
              }}
            >
              <label className="flex flex-col gap-2 text-sm text-ink-muted">
                <span>Project name</span>
                <input
                  className="rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                  disabled={!canManageProject}
                  onChange={(event) => setProjectNameDraft(event.target.value)}
                  value={projectNameDraft}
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
                    className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/45 hover:text-white"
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
                      projectNameDraft.trim() === project.name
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
                        className="rounded-xl border border-frame px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/45 hover:text-white"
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
          </div>
        </div>
      ) : null}

      {isMembersDialogOpen ? (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-8 backdrop-blur-sm sm:px-6"
          role="dialog"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-white/8 bg-surface/95 p-6 shadow-[0_18px_48px_rgba(0,0,0,0.24)] sm:p-8">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-lime">
                  Members
                </p>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white">
                  {project.name}
                </h2>
              </div>
              <IconButton ariaLabel="Close members dialog" onClick={() => setIsMembersDialogOpen(false)}>
                <CloseIcon />
              </IconButton>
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
          </div>
        </div>
      ) : null}

      <TaskModal
        columns={columns}
        defaultColumnId={createTaskColumnId}
        deleting={deleteTaskMutation.isPending}
        errorMessage={taskError}
        members={members}
        onClose={() => {
          setSelectedTaskId(null);
          setCreateTaskColumnId(null);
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
        open={Boolean(selectedTaskId || createTaskColumnId)}
        saving={taskSaveMutation.isPending}
        task={selectedTask}
      />
    </main>
  );
}
