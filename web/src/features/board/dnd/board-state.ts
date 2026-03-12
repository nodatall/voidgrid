import {
  type BoardColumn,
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

export function moveColumnPreview(
  snapshot: BoardSnapshot,
  activeColumnId: string,
  overColumnId: string
) {
  if (activeColumnId === overColumnId) {
    return snapshot;
  }

  const columns = sortByOrderKey(snapshot.columns);
  const activeIndex = columns.findIndex((column) => column.id === activeColumnId);
  const overIndex = columns.findIndex((column) => column.id === overColumnId);

  if (activeIndex === -1 || overIndex === -1) {
    return snapshot;
  }

  const nextColumns = [...columns];
  const [activeColumn] = nextColumns.splice(activeIndex, 1);
  nextColumns.splice(overIndex, 0, activeColumn);

  return {
    ...snapshot,
    columns: nextColumns.map((column, index) => ({
      ...column,
      orderKey: nextLocalOrderKey(index)
    }))
  };
}

export function moveTaskPreview(
  snapshot: BoardSnapshot,
  activeTaskId: string,
  targetColumnId: string,
  overTaskId?: string | null
) {
  const activeTask = snapshot.tasks.find((task) => task.id === activeTaskId);

  if (!activeTask) {
    return snapshot;
  }

  const tasks = snapshot.tasks.filter((task) => task.id !== activeTaskId);
  const targetColumnTasks = sortByOrderKey(
    tasks.filter((task) => task.columnId === targetColumnId)
  );
  const otherTasks = tasks.filter((task) => task.columnId !== targetColumnId);
  const insertionIndex = overTaskId
    ? targetColumnTasks.findIndex((task) => task.id === overTaskId)
    : targetColumnTasks.length;

  const nextTargetTasks = [...targetColumnTasks];
  nextTargetTasks.splice(
    insertionIndex === -1 ? nextTargetTasks.length : insertionIndex,
    0,
    {
      ...activeTask,
      columnId: targetColumnId
    }
  );

  const nextTasks = [
    ...otherTasks,
    ...nextTargetTasks.map((task, index) => ({
      ...task,
      orderKey: nextLocalOrderKey(index)
    }))
  ];

  const touchedColumns = new Set([activeTask.columnId, targetColumnId]);

  return {
    ...snapshot,
    tasks: nextTasks.map((task) => {
      if (!touchedColumns.has(task.columnId)) {
        return task;
      }

      const columnTasks = sortByOrderKey(
        nextTasks.filter((candidate) => candidate.columnId === task.columnId)
      );
      const nextIndex = columnTasks.findIndex((candidate) => candidate.id === task.id);

      return {
        ...task,
        orderKey: nextLocalOrderKey(nextIndex)
      };
    })
  };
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

export function describeActiveTask(snapshot: BoardSnapshot, taskId: string) {
  return snapshot.tasks.find((task) => task.id === taskId) ?? null;
}
