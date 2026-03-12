import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type FormEvent,
  type ReactNode,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  type ApiError,
  apiRequest,
  type ProjectMember,
  useSession
} from "../auth/session";
import { ProjectMembers } from "../projects/project-members";
import { ProjectSettings } from "../projects/project-settings";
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
  updateBoardColumn,
  updateBoardSubtask,
  updateBoardTask
} from "./board-api";
import {
  buildBoardState,
  describeActiveTask,
  getColumnReorderPayload,
  getColumnTasks,
  getTaskMovePayload,
  moveColumnPreview,
  moveTaskPreview,
  sortByOrderKey
} from "./dnd/board-state";
import { connectBoardSocket } from "./socket-client";
import { accentOptions, getAccentLineClass, getAccentShellClass } from "./board-theme";
import { TaskCard } from "./task-card";
import { TaskModal } from "./task-modal";

type DragMeta =
  | {
      type: "column";
      columnId: string;
    }
  | {
      type: "task";
      taskId: string;
    }
  | null;

function countOpenTasks(tasks: BoardTask[]) {
  return tasks.length;
}

function ColumnOverlay({
  column
}: {
  column: BoardColumn;
}) {
  return (
    <div className="w-[330px] rounded-[1.9rem] border border-accent-lime/30 bg-[#0f171c]/98 p-4 shadow-[0_28px_90px_rgba(143,227,136,0.16)] ring-1 ring-accent-lime/25">
      <div className={`h-1.5 rounded-full bg-gradient-to-r ${getAccentLineClass(column.accentColor)}`} />
      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <div
            className={`inline-flex rounded-full border px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] ${getAccentShellClass(column.accentColor)}`}
          >
            {column.accentColor}
          </div>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white">
            {column.name}
          </h2>
        </div>
        <span className="rounded-full border border-accent-lime/35 px-3 py-2 text-[0.68rem] uppercase tracking-[0.18em] text-accent-lime">
          Dragging
        </span>
      </div>
    </div>
  );
}

function SortableColumn({
  column,
  children
}: {
  column: BoardColumn;
  children: (props: {
    dragHandleProps: Record<string, unknown>;
    isDragging: boolean;
    setNodeRef: (element: HTMLElement | null) => void;
    style: React.CSSProperties;
  }) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
    data: {
      type: "column",
      columnId: column.id
    }
  });

  return children({
    dragHandleProps: {
      ...attributes,
      ...listeners
    },
    isDragging,
    setNodeRef,
    style: {
      transform: CSS.Transform.toString(transform),
      transition
    }
  });
}

function SortableTask({
  task,
  children
}: {
  task: BoardTask;
  children: (props: {
    setNodeRef: (element: HTMLDivElement | null) => void;
    style: React.CSSProperties;
    isDragging: boolean;
    dragProps: Record<string, unknown>;
  }) => ReactNode;
}) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: {
      type: "task",
      taskId: task.id,
      columnId: task.columnId
    }
  });

  return children({
    setNodeRef,
    style: {
      transform: CSS.Transform.toString(transform),
      transition
    },
    isDragging,
    dragProps: {
      ...listeners
    }
  });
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
  const [boardState, setBoardState] = useState<BoardSnapshot | null>(null);
  const [activeDrag, setActiveDrag] = useState<DragMeta>(null);
  const rollbackSnapshotRef = useRef<BoardSnapshot | null>(null);

  const syncBoardState = (snapshot: BoardSnapshot) => {
    queryClient.setQueryData(["board", projectId], snapshot);
    startTransition(() => {
      setBoardState(buildBoardState(snapshot));
    });
  };

  useEffect(() => {
    if (!boardQuery.data) {
      return;
    }

    startTransition(() => {
      setBoardState(buildBoardState(boardQuery.data));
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
  const project = board?.project;
  const members = board?.members ?? [];
  const columns = sortByOrderKey(board?.columns ?? []);
  const tasks = board?.tasks ?? [];
  const currentUserId = sessionQuery.data?.user?.id;
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const canManageMembers = project?.role === "OWNER";
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 8
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 160,
        tolerance: 6
      }
    })
  );

  const tasksByColumn = useMemo(() => {
    const grouped = new Map<string, BoardTask[]>();

    for (const column of columns) {
      grouped.set(column.id, getColumnTasks(board ?? buildBoardState({
        project: project!,
        members,
        columns,
        tasks
      }), column.id));
    }

    return grouped;
  }, [board, columns, members, project, tasks]);

  const activeTask = activeDrag?.type === "task" && board ? describeActiveTask(board, activeDrag.taskId) : null;
  const activeColumn =
    activeDrag?.type === "column"
      ? columns.find((column) => column.id === activeDrag.columnId) ?? null
      : null;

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

  function handleDragStart(event: DragStartEvent) {
    if (!board) {
      return;
    }

    rollbackSnapshotRef.current = board;

    const dragType = event.active.data.current?.type;

    if (dragType === "column") {
      setActiveDrag({
        type: "column",
        columnId: String(event.active.id)
      });

      return;
    }

    if (dragType === "task") {
      setActiveDrag({
        type: "task",
        taskId: String(event.active.id)
      });
    }
  }

  function handleDragOver(event: DragOverEvent) {
    if (!board || !event.over) {
      return;
    }

    const activeType = event.active.data.current?.type;
    const overType = event.over.data.current?.type;

    if (activeType === "column" && overType === "column") {
      setBoardState((current) =>
        current ? moveColumnPreview(current, String(event.active.id), String(event.over?.id)) : current
      );
    }

    if (activeType === "task") {
      const targetColumnId =
        overType === "task"
          ? String(event.over.data.current?.columnId)
          : overType === "column"
            ? String(event.over.id)
            : null;

      if (!targetColumnId) {
        return;
      }

      setBoardState((current) =>
        current
          ? moveTaskPreview(
              current,
              String(event.active.id),
              targetColumnId,
              overType === "task" ? String(event.over?.id) : null
            )
          : current
      );
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!board || !rollbackSnapshotRef.current) {
      setActiveDrag(null);
      return;
    }

    if (!event.over) {
      setBoardState(rollbackSnapshotRef.current);
      rollbackSnapshotRef.current = null;
      setActiveDrag(null);
      return;
    }

    const activeType = event.active.data.current?.type;
    const overType = event.over.data.current?.type;

    if (activeType === "column" && overType === "column") {
      const nextBoard = moveColumnPreview(
        board,
        String(event.active.id),
        String(event.over.id)
      );
      const payload = getColumnReorderPayload(nextBoard.columns, String(event.active.id));

      setBoardState(nextBoard);

      if (payload && payload.columnId !== payload.beforeColumnId) {
        columnReorderMutation.mutate(payload);
      } else {
        rollbackSnapshotRef.current = null;
      }
    }

    if (activeType === "task") {
      const targetColumnId =
        overType === "task"
          ? String(event.over.data.current?.columnId)
          : overType === "column"
            ? String(event.over.id)
            : null;

      if (!targetColumnId) {
        setBoardState(rollbackSnapshotRef.current);
        rollbackSnapshotRef.current = null;
        setActiveDrag(null);
        return;
      }

      const nextBoard = moveTaskPreview(
        board,
        String(event.active.id),
        targetColumnId,
        overType === "task" ? String(event.over.id) : null
      );
      const payload = getTaskMovePayload(nextBoard, String(event.active.id));

      setBoardState(nextBoard);

      if (payload) {
        taskMoveMutation.mutate({
          taskId: String(event.active.id),
          ...payload
        });
      } else {
        rollbackSnapshotRef.current = null;
      }
    }

    setActiveDrag(null);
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
        <section className="rounded-[2rem] border border-frame bg-surface/92 p-6 shadow-panel backdrop-blur sm:p-8">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="space-y-4">
              <Link className="text-sm text-accent-lime" to="/">
                Back to projects
              </Link>
              <div>
                <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-accent-lime">
                  Board workspace
                </span>
                <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                  {project.name}
                </h1>
                <p className="mt-3 max-w-3xl text-base leading-7 text-ink-muted">
                  {project.description ||
                    "The project surface is board-first now. Track flow, edit tasks, and keep project access close at hand."}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <article className="rounded-[1.4rem] border border-frame bg-canvas/55 px-4 py-4">
                <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">Members</p>
                <p className="mt-2 text-2xl font-semibold text-white">{project.memberCount}</p>
              </article>
              <article className="rounded-[1.4rem] border border-frame bg-canvas/55 px-4 py-4">
                <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">Columns</p>
                <p className="mt-2 text-2xl font-semibold text-white">{columns.length}</p>
              </article>
              <article className="rounded-[1.4rem] border border-frame bg-canvas/55 px-4 py-4">
                <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">Open tasks</p>
                <p className="mt-2 text-2xl font-semibold text-white">{countOpenTasks(tasks)}</p>
              </article>
            </div>
          </div>
        </section>

        {boardError ? (
          <p className="rounded-[1.4rem] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {boardError}
          </p>
        ) : null}

        <section className="rounded-[2rem] border border-frame/80 bg-surface/78 p-5 shadow-panel backdrop-blur">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg font-medium text-white">Kanban board</p>
              <p className="mt-2 text-sm text-ink-muted">
                Drag columns and cards directly. Local state moves first, then reconciles back to the server.
              </p>
            </div>
            <button
              className="rounded-2xl border border-frame bg-surface-raised px-4 py-3 text-sm font-medium text-ink transition hover:border-accent-lime/50 hover:text-white"
              onClick={() => setShowCreateColumn((current) => !current)}
              type="button"
            >
              {showCreateColumn ? "Close column form" : "Add column"}
            </button>
          </div>

          {showCreateColumn ? (
            <form
              className="mb-5 grid gap-3 rounded-[1.6rem] border border-frame bg-canvas/45 p-4 md:grid-cols-[1fr_180px_auto]"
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
                className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                onChange={(event) => setNewColumnName(event.target.value)}
                placeholder="Column name"
                required
                value={newColumnName}
              />
              <select
                className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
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
                className="rounded-2xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
                disabled={createColumnMutation.isPending}
                type="submit"
              >
                {createColumnMutation.isPending ? "Creating..." : "Create column"}
              </button>
            </form>
          ) : null}

          <DndContext
            collisionDetection={pointerWithin}
            onDragEnd={handleDragEnd}
            onDragOver={handleDragOver}
            onDragStart={handleDragStart}
            sensors={sensors}
          >
            <div className="board-scroll overflow-x-auto pb-2">
              <SortableContext
                items={columns.map((column) => column.id)}
                strategy={horizontalListSortingStrategy}
              >
                <div className="flex min-w-full items-start gap-5">
                  {columns.map((column) => {
                    const columnTasks = tasksByColumn.get(column.id) ?? [];
                    const isEditingColumn = editingColumnId === column.id;

                    return (
                      <SortableColumn key={column.id} column={column}>
                        {({ dragHandleProps, isDragging, setNodeRef, style }) => (
                          <section
                            className={`w-[330px] min-w-[330px] rounded-[1.9rem] border border-white/6 bg-[#0f171c]/95 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.32)] ${isDragging ? "opacity-80 ring-1 ring-accent-lime/30" : ""}`}
                            ref={setNodeRef}
                            style={style}
                          >
                            <div
                              className={`h-1.5 rounded-full bg-gradient-to-r ${getAccentLineClass(column.accentColor)}`}
                            />

                            {isEditingColumn ? (
                              <form
                                className="mt-4 space-y-3"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  setBoardError(null);
                                  updateColumnMutation.mutate({
                                    columnId: column.id,
                                    name: editingColumnName,
                                    accentColor: editingColumnColor
                                  });
                                }}
                              >
                                <input
                                  className="w-full rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                                  onChange={(event) => setEditingColumnName(event.target.value)}
                                  required
                                  value={editingColumnName}
                                />
                                <div className="flex gap-3">
                                  <select
                                    className="min-w-0 flex-1 rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
                                    onChange={(event) => setEditingColumnColor(event.target.value)}
                                    value={editingColumnColor}
                                  >
                                    {accentOptions.map((option) => (
                                      <option key={option} value={option}>
                                        {option}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    className="rounded-2xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas"
                                    disabled={updateColumnMutation.isPending}
                                    type="submit"
                                  >
                                    Save
                                  </button>
                                </div>
                                <button
                                  className="text-sm text-ink-muted"
                                  onClick={() => setEditingColumnId(null)}
                                  type="button"
                                >
                                  Cancel
                                </button>
                              </form>
                            ) : (
                              <div className="mt-4">
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <div
                                      className={`inline-flex rounded-full border px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] ${getAccentShellClass(column.accentColor)}`}
                                    >
                                      {column.accentColor}
                                    </div>
                                    <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white">
                                      {column.name}
                                    </h2>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <button
                                      className="rounded-full border border-accent-lime/30 px-3 py-2 text-xs uppercase tracking-[0.18em] text-accent-lime transition hover:border-accent-lime/55"
                                      type="button"
                                      {...dragHandleProps}
                                    >
                                      Drag
                                    </button>
                                    <button
                                      aria-label={`Edit ${column.name}`}
                                      className="rounded-full border border-frame px-3 py-2 text-xs uppercase tracking-[0.18em] text-ink-muted transition hover:border-accent-lime/40 hover:text-white"
                                      onClick={() => {
                                        setBoardError(null);
                                        setEditingColumnId(column.id);
                                        setEditingColumnName(column.name);
                                        setEditingColumnColor(column.accentColor);
                                      }}
                                      type="button"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      aria-label={`Delete ${column.name}`}
                                      className="rounded-full border border-rose-500/30 px-3 py-2 text-xs uppercase tracking-[0.18em] text-rose-200 transition hover:border-rose-400/60"
                                      onClick={() => {
                                        setBoardError(null);
                                        deleteColumnMutation.mutate(column.id);
                                      }}
                                      type="button"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-ink-muted">
                                  {columnTasks.length} cards
                                </p>
                              </div>
                            )}

                            <button
                              className="mt-4 w-full rounded-2xl border border-dashed border-frame bg-canvas/40 px-4 py-3 text-sm font-medium text-ink-muted transition hover:border-accent-lime/45 hover:text-white"
                              onClick={() => {
                                setTaskError(null);
                                setSelectedTaskId(null);
                                setCreateTaskColumnId(column.id);
                              }}
                              type="button"
                            >
                              New task
                            </button>

                            <SortableContext
                              items={columnTasks.map((task) => task.id)}
                              strategy={verticalListSortingStrategy}
                            >
                              <div className="mt-4 space-y-3">
                                {columnTasks.length === 0 ? (
                                  <div className="rounded-[1.4rem] border border-dashed border-frame bg-canvas/35 px-4 py-8 text-center text-sm text-ink-muted">
                                    No tasks in this column yet.
                                  </div>
                                ) : null}
                                {columnTasks.map((task) => (
                                  <SortableTask key={task.id} task={task}>
                                    {({ setNodeRef, style: taskStyle, isDragging: isTaskDragging, dragProps }) => (
                                      <div ref={setNodeRef} style={taskStyle} {...dragProps}>
                                        <TaskCard
                                          dragging={isTaskDragging}
                                          members={members}
                                          onOpen={() => {
                                            setTaskError(null);
                                            setCreateTaskColumnId(null);
                                            setSelectedTaskId(task.id);
                                          }}
                                          task={task}
                                        />
                                      </div>
                                    )}
                                  </SortableTask>
                                ))}
                              </div>
                            </SortableContext>
                          </section>
                        )}
                      </SortableColumn>
                    );
                  })}
                </div>
              </SortableContext>
            </div>

            <DragOverlay>
              {activeTask ? (
                <div className="w-[300px]">
                  <TaskCard dragging members={members} onOpen={() => undefined} task={activeTask} />
                </div>
              ) : activeColumn ? (
                <ColumnOverlay column={activeColumn} />
              ) : null}
            </DragOverlay>
          </DndContext>
        </section>

        <div className="grid gap-6 xl:grid-cols-[0.82fr_1.18fr]">
          <ProjectSettings
            canDeleteProject={canManageMembers}
            deletePending={deleteProjectMutation.isPending}
            errorMessage={settingsError}
            onDelete={() => {
              setSettingsError(null);
              deleteProjectMutation.mutate();
            }}
            project={project}
          />
          <ProjectMembers
            addMemberPending={addMemberMutation.isPending}
            canManageMembers={canManageMembers}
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
      </section>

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
