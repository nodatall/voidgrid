import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("web entrypoint scaffold exists", () => {
  const source = readFileSync(new URL("./main.tsx", import.meta.url), "utf8");

  assert.match(source, /Voidgrid/);
  assert.match(source, /#root/);
});
