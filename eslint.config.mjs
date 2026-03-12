import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/node_modules/**", "output/**"]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["web/**/*.{ts,tsx}", "web/vite.config.ts", "playwright.config.ts"],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    }
  },
  {
    files: ["api/**/*.{ts,tsx}", "vitest.config.ts", "eslint.config.mjs"],
    languageOptions: {
      globals: {
        ...globals.node
      }
    }
  }
);
