import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";

test("api entrypoint scaffold exists", () => {
  const server = createServer();

  assert.equal(server.status, "ready");
  assert.equal(server.port, 4000);
});
