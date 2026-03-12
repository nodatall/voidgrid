## Task 5.4

Implement drag-and-drop, optimistic board updates, and realtime reconciliation for the board-first project page.

### Exact task block
- [ ] 5.4 Implement optimistic column/task drag behavior, socket reconciliation, and rollback handling for failed board mutations.
  - covers_prd: `FR-005`, `FR-006`, `FR-010`, `FR-011`
  - covers_tdd: `TDR-009`, `TDR-010`, `TDR-013`
  - output: `web/src/features/board/dnd/*`, `web/src/features/board/socket-client.ts`, `web/src/**/*.test.tsx`
  - verify: `npm test --workspace web -- board-dnd`
  - done_when: Drag actions animate smoothly, update local state optimistically, reconcile against server payloads, and recover cleanly from failed board mutations.

### Required implementation shape
- Add the missing frontend dependencies for `dnd-kit` and `socket.io-client` in the `web` workspace if required.
- Introduce local board state separate from the server snapshot so column/task order can move immediately before the mutation returns.
- Add horizontal sortable columns and per-column sortable tasks using `dnd-kit`.
- Persist column reorder through `PATCH /projects/:projectId/columns/reorder`.
- Persist task moves through `PATCH /tasks/:taskId/move`.
- Roll back local optimistic drag state when the mutation fails.
- Add a board socket client that joins `project:join`, listens for board events, and reconciles local/query state when other sessions change the board.
- Handle `project:deleted` by returning the user to the project list.

### Guardrails
- Keep the 5.3 task modal and board visuals intact.
- Do not regress column/task CRUD flows that already pass in `5.3`.
- Reuse the existing board snapshot shape from `GET /projects/:projectId/board`.
- Prefer reconciliation against a fresh authoritative board snapshot when event payload-specific merging becomes error-prone.

### Verification target
- `npm test --workspace web -- board-dnd`
- Expect additional build/lint runs and a live browser drag/socket check during main-thread review.
