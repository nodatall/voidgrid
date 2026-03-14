import {
  type BoardColumn,
  type BoardTask,
  type BoardSnapshot
} from "../board-api";

function nextLocalOrderKey(index: number) {
  return `local-${String(index + 1).padStart(4, "0")}`;
}

export function sortByOrderKey<T extends { orderKey: string }>(items: T[]) {
  return [...items].sort((left, right) => left.orderKey.localeCompare(right.orderKey));
}

export function buildBoardState(snapshot: BoardSnapshot): BoardSnapshot {
  return {
    ...snapshot,
    columns: sortByOrderKey(snapshot.columns),
    tasks: sortByOrderKey(snapshot.tasks).map((task) => ({
      ...task,
      subtasks: sortByOrderKey(task.subtasks)
    }))
  };
}

export function getColumnTasks(snapshot: BoardSnapshot, columnId: string) {
  return sortByOrderKey(snapshot.tasks.filter((task) => task.columnId === columnId));
}

function updateColumnTasks(
  snapshot: BoardSnapshot,
  nextTasksByColumn: Map<string, BoardTask[]>
) {
  if (nextTasksByColumn.size === 0) {
    return snapshot;
  }

  const changedColumnIds = new Set(nextTasksByColumn.keys());
  const untouchedTasks = snapshot.tasks.filter((task) => !changedColumnIds.has(task.columnId));
  const nextTasks = [...untouchedTasks];

  for (const [columnId, tasks] of nextTasksByColumn.entries()) {
    nextTasks.push(
      ...tasks.map((task, index) => ({
        ...task,
        columnId,
        orderKey: nextLocalOrderKey(index)
      }))
    );
  }

  return buildBoardState({
    ...snapshot,
    tasks: nextTasks
  });
}

export function reorderColumnsByIndex(
  snapshot: BoardSnapshot,
  sourceIndex: number,
  destinationIndex: number
) {
  if (sourceIndex === destinationIndex) {
    return snapshot;
  }

  const columns = sortByOrderKey(snapshot.columns);
  const nextColumns = [...columns];
  const [movedColumn] = nextColumns.splice(sourceIndex, 1);

  if (!movedColumn) {
    return snapshot;
  }

  nextColumns.splice(destinationIndex, 0, movedColumn);

  return {
    ...snapshot,
    columns: nextColumns.map((column, index) => ({
      ...column,
      orderKey: nextLocalOrderKey(index)
    }))
  };
}

export function moveTaskByLocation(
  snapshot: BoardSnapshot,
  taskId: string,
  sourceColumnId: string,
  sourceIndex: number,
  destinationColumnId: string,
  destinationIndex: number
) {
  if (sourceColumnId === destinationColumnId && sourceIndex === destinationIndex) {
    return snapshot;
  }

  const sourceTasks = getColumnTasks(snapshot, sourceColumnId);
  const destinationTasks =
    sourceColumnId === destinationColumnId
      ? sourceTasks
      : getColumnTasks(snapshot, destinationColumnId);
  const taskAtSourceIndex = sourceTasks[sourceIndex];
  const activeTask =
    taskAtSourceIndex?.id === taskId
      ? taskAtSourceIndex
      : snapshot.tasks.find((task) => task.id === taskId);

  if (!activeTask) {
    return snapshot;
  }

  if (sourceColumnId === destinationColumnId) {
    const nextColumnTasks = [...sourceTasks];
    const [movedTask] = nextColumnTasks.splice(sourceIndex, 1);

    if (!movedTask) {
      return snapshot;
    }

    nextColumnTasks.splice(destinationIndex, 0, movedTask);

    return updateColumnTasks(
      snapshot,
      new Map([[sourceColumnId, nextColumnTasks]])
    );
  }

  const nextSourceTasks = [...sourceTasks];
  const sourceTaskIndex = nextSourceTasks.findIndex((task) => task.id === taskId);

  if (sourceTaskIndex === -1) {
    return snapshot;
  }

  const [movedTask] = nextSourceTasks.splice(sourceTaskIndex, 1);

  if (!movedTask) {
    return snapshot;
  }

  const nextDestinationTasks = [...destinationTasks];
  nextDestinationTasks.splice(destinationIndex, 0, {
    ...movedTask,
    columnId: destinationColumnId
  });

  return updateColumnTasks(
    snapshot,
    new Map([
      [sourceColumnId, nextSourceTasks],
      [destinationColumnId, nextDestinationTasks]
    ])
  );
}

export function getTaskMovePayload(snapshot: BoardSnapshot, taskId: string) {
  const task = snapshot.tasks.find((candidate) => candidate.id === taskId);

  if (!task) {
    return null;
  }

  const columnTasks = getColumnTasks(snapshot, task.columnId);
  const index = columnTasks.findIndex((candidate) => candidate.id === taskId);

  return {
    targetColumnId: task.columnId,
    beforeTaskId: columnTasks[index + 1]?.id ?? null,
    afterTaskId: columnTasks[index - 1]?.id ?? null
  };
}

export function getColumnReorderPayload(
  columns: BoardColumn[],
  columnId: string
) {
  const orderedColumns = sortByOrderKey(columns);
  const index = orderedColumns.findIndex((column) => column.id === columnId);

  if (index === -1) {
    return null;
  }

  return {
    columnId,
    beforeColumnId: orderedColumns[index + 1]?.id ?? null,
    afterColumnId: orderedColumns[index - 1]?.id ?? null
  };
}
