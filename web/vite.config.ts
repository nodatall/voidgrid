import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/auth": "http://127.0.0.1:4000",
      "/projects": {
        target: "http://127.0.0.1:4000",
        bypass: (request) => {
          const acceptsHtml = request.headers.accept?.includes("text/html");

          if (request.method === "GET" && acceptsHtml) {
            return "/index.html";
          }
        }
      },
      "/columns": "http://127.0.0.1:4000",
      "/tasks": "http://127.0.0.1:4000",
      "/subtasks": "http://127.0.0.1:4000",
      "/socket.io": {
        target: "http://127.0.0.1:4000",
        ws: true
      }
    }
  }
});
