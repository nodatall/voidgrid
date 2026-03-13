import "dotenv/config";

import { createServer } from "node:http";

import { createApp } from "./app.js";
import { attachBoardSocketServer } from "./modules/board/socket.js";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 4000);

export function buildServer() {
  const server = createServer(createApp());

  attachBoardSocketServer(server);

  return server;
}

if (import.meta.filename === process.argv[1]) {
  buildServer().listen(port, host, () => {
    console.log(`Voidgrid API scaffold ready at http://${host}:${port}`);
  });
}
