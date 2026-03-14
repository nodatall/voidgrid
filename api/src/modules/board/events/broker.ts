import type { Server as SocketServer } from "socket.io";

let boardSocketServer: SocketServer | null = null;

export function getProjectRoom(projectId: string) {
  return `project:${projectId}`;
}

export function registerBoardSocketServer(io: SocketServer) {
  boardSocketServer = io;
}

export function clearBoardSocketServer() {
  boardSocketServer = null;
}

export function emitBoardEvent<T>(projectId: string, event: string, payload: T) {
  boardSocketServer?.to(getProjectRoom(projectId)).emit(event, payload);
}
