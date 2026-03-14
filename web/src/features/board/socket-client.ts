import { io, type Socket } from "socket.io-client";

import type { BoardSnapshot } from "./board-api";

type JoinAck = {
  ok: boolean;
  error?: string;
};

type BoardSocketOptions = {
  projectId: string;
  onHydrated: (snapshot: BoardSnapshot) => void;
  onBoardChanged: () => void;
  onProjectDeleted: () => void;
};

const boardEvents = [
  "project:updated",
  "column:created",
  "column:updated",
  "column:reordered",
  "column:deleted",
  "task:created",
  "task:updated",
  "task:moved",
  "task:deleted",
  "subtask:changed"
] as const;

export function connectBoardSocket({
  projectId,
  onHydrated,
  onBoardChanged,
  onProjectDeleted
}: BoardSocketOptions) {
  const socket: Socket = io("/", {
    autoConnect: false,
    withCredentials: true
  });

  function joinProject() {
    socket.emit("project:join", { projectId }, (result: JoinAck) => {
      if (!result.ok) {
        onBoardChanged();
      }
    });
  }

  socket.on("connect", joinProject);
  socket.on("project:hydrated", onHydrated);
  socket.on("project:deleted", onProjectDeleted);

  for (const event of boardEvents) {
    socket.on(event, onBoardChanged);
  }

  socket.connect();

  return () => {
    socket.off("connect", joinProject);
    socket.off("project:hydrated", onHydrated);
    socket.off("project:deleted", onProjectDeleted);

    for (const event of boardEvents) {
      socket.off(event, onBoardChanged);
    }

    socket.close();
  };
}
