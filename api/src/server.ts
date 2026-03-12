import { createServer } from "node:http";

import { createApp } from "./app.js";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 4000);

export function buildServer() {
  return createServer(createApp());
}

if (import.meta.filename === process.argv[1]) {
  buildServer().listen(port, host, () => {
    console.log(`Voidgrid API scaffold ready at http://${host}:${port}`);
  });
}
