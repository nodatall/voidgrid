import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "./app";

describe("App", () => {
  it("renders the workspace foundation scaffold", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: "Voidgrid is wired for a dark-mode Kanban build."
      })
    ).toBeInTheDocument();

    expect(screen.getByText(/Dockerized Postgres/i)).toBeInTheDocument();
  });
});
