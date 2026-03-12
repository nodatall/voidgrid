import cookieParser from "cookie-parser";
import express from "express";
import { ZodError } from "zod";

import { authRouter } from "./modules/auth/routes.js";
import { columnsRouter } from "./modules/board/columns/routes.js";
import { subtasksRouter } from "./modules/board/subtasks/routes.js";
import { tasksRouter } from "./modules/board/tasks/routes.js";
import { projectsRouter } from "./modules/projects/routes.js";

export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(cookieParser());

  app.get("/health", (_request, response) => {
    response.json({
      service: "voidgrid-api",
      status: "ok"
    });
  });

  app.use("/auth", authRouter);
  app.use("/projects", projectsRouter);
  app.use(columnsRouter);
  app.use(tasksRouter);
  app.use(subtasksRouter);

  app.use((error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
    void next;
    if (error instanceof ZodError) {
      response.status(400).json({
        error: "VALIDATION_ERROR",
        details: error.flatten()
      });

      return;
    }

    if (error instanceof Error && "statusCode" in error) {
      response.status((error as { statusCode: number }).statusCode).json({
        error: (error as { name: string }).name,
        message: error.message
      });

      return;
    }

    console.error("Unhandled API error", error);
    response.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred."
    });
  });

  return app;
}
