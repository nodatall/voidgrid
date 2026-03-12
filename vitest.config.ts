import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    passWithNoTests: false,
    reporters: "default",
    setupFiles: ["./web/src/test/setup.ts", "./api/tests/setup.ts"]
  }
});
