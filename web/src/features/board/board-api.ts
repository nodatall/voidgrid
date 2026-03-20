import { apiRequest, type ProjectDetail, type ProjectMember } from "../auth/session";

export type BoardColumn = {
  id: string;
  projectId: string;
  name: string;
  accentColor: string;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
};

export type BoardTaskLabel = {
  id: string;
  text: string;
  color: string;
  createdAt: string;
};

export type BoardSubtask = {
  id: string;
  taskId?: string;
  title: string;
  isCompleted: boolean;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
};

export type BoardTask = {
  id: string;
  projectId: string;
  columnId: string;
  createdById: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  isCompleted: boolean;
  orderKey: string;
  createdAt: string;
  updatedAt: string;
  labels: BoardTaskLabel[];
  assigneeIds: string[];
  subtaskCount: number;
  completedSubtaskCount: number;
  subtasks: BoardSubtask[];
};

export type BoardSnapshot = {
  project: ProjectDetail;
  members: ProjectMember[];
  columns: BoardColumn[];
  tasks: BoardTask[];
};

export type TaskMutationInput = {
  columnId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  isCompleted?: boolean;
  assigneeIds: string[];
  labels: Array<{
    text: string;
    color: string;
  }>;
};

export type TaskUpdateInput = {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  isCompleted?: boolean;
  assigneeIds?: string[];
  labels?: Array<{
    text: string;
    color: string;
  }>;
};

export async function fetchBoardSnapshot(projectId: string) {
  return apiRequest<BoardSnapshot>(`/projects/${projectId}/board`);
}

export async function updateBoardProject(
  projectId: string,
  input: {
    name: string;
    description?: string | null;
  }
) {
  return apiRequest<{ project: ProjectDetail }>(`/projects/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function createBoardColumn(
  projectId: string,
  input: {
    name: string;
    accentColor: string;
  }
) {
  return apiRequest<{ column: BoardColumn }>(`/projects/${projectId}/columns`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateBoardColumn(
  columnId: string,
  input: {
    name?: string;
    accentColor?: string;
  }
) {
  return apiRequest<{ column: BoardColumn }>(`/columns/${columnId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function reorderBoardColumns(
  projectId: string,
  input: {
    columnId: string;
    beforeColumnId?: string | null;
    afterColumnId?: string | null;
  }
) {
  return apiRequest<{ column: BoardColumn }>(`/projects/${projectId}/columns/reorder`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteBoardColumn(columnId: string) {
  return apiRequest<void>(`/columns/${columnId}`, {
    method: "DELETE"
  });
}

export async function createBoardTask(projectId: string, input: TaskMutationInput) {
  return apiRequest<{ task: BoardTask }>(`/projects/${projectId}/tasks`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateBoardTask(taskId: string, input: TaskUpdateInput) {
  return apiRequest<{ task: BoardTask }>(`/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function moveBoardTask(
  taskId: string,
  input: {
    targetColumnId: string;
    beforeTaskId?: string | null;
    afterTaskId?: string | null;
  }
) {
  return apiRequest<{ task: BoardTask }>(`/tasks/${taskId}/move`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteBoardTask(taskId: string) {
  return apiRequest<void>(`/tasks/${taskId}`, {
    method: "DELETE"
  });
}

export async function createBoardSubtask(taskId: string, title: string) {
  return apiRequest<{ subtask: BoardSubtask }>(`/tasks/${taskId}/subtasks`, {
    method: "POST",
    body: JSON.stringify({ title })
  });
}

export async function updateBoardSubtask(
  subtaskId: string,
  input: {
    title?: string;
    isCompleted?: boolean;
  }
) {
  return apiRequest<{ subtask: BoardSubtask }>(`/subtasks/${subtaskId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function deleteBoardSubtask(subtaskId: string) {
  return apiRequest<void>(`/subtasks/${subtaskId}`, {
    method: "DELETE"
  });
}
