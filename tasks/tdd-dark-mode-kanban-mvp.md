# Dark-Mode Kanban MVP TDD

## Plain-Language Summary
We will build one web app and one Node server that share the same site address in production. The database is the source of truth for users, projects, columns, tasks, subtasks, memberships, and sessions. The browser updates the board right away when someone drags or edits something, and the server then confirms the change and pushes the final board update to everyone else looking at that project.

## Technical Summary
Create an npm workspace monorepo with `web/` and `api/`. The frontend is a React/Vite SPA using React Router, TanStack Query, React Hook Form, Zod, Tailwind CSS variables, and `dnd-kit`. The backend is an Express + Socket.IO TypeScript service using Prisma with PostgreSQL, Zod request validation, bcrypt password hashing, cookie-backed sessions stored in Postgres, and normalized board events emitted after successful commits. Local development uses separate dev servers with a Vite proxy to the API; production serves both app and API behind one origin.

## Scope Alignment to PRD
- Covers all PRD functional requirements `FR-001` through `FR-012`.
- Resolves two source-plan gaps explicitly: project deletion is implemented as an owner-only endpoint, and task labels are handled inside task create/update payloads instead of a standalone label API.
- Keeps non-goals intact by excluding comments, notifications, invitation emails, alternative views, nested subtasks, and advanced presence features.

## Current Technical Diagnosis
- The repository currently contains planning skills only; there is no application scaffold, package manifest, schema, or test harness.
- Because the workspace is greenfield, execution must establish project structure, local developer tooling, schema migrations, and test entrypoints before feature work can be integrated safely.

## Architecture / Approach
- Root workspace:
  - `package.json` with npm workspaces for `web` and `api`.
  - Shared scripts for install, dev, test, lint, Prisma migration, and Playwright.
  - `docker-compose.yml` for local PostgreSQL.
- `web/`:
  - React SPA with route shells for `/login`, `/register`, `/`, and `/projects/:projectId`.
  - TanStack Query for auth/project/board data fetching and cache invalidation.
  - Socket.IO client subscribed only while a project board route is active.
  - `dnd-kit` sortable contexts for columns and per-column task lists with drag overlay and auto-scroll.
- `api/`:
  - Express REST API plus Socket.IO on the same HTTP server.
  - Auth middleware resolving the session cookie to `req.user`.
  - Route handlers organized by auth, projects, columns, tasks, and subtasks.
  - Service layer for membership checks, reorder key generation, and event emission after transaction commit.
- Database:
  - PostgreSQL as the only source of truth.
  - Prisma schema and migrations for all core entities.
  - Fractional order keys generated server-side for every reorder mutation.

## System Boundaries / Source of Truth
- PostgreSQL is the source of truth for auth, membership, board structure, and all persisted ordering.
- The API is the only writer to the database and the only emitter of Socket.IO board events.
- The frontend may perform optimistic updates locally, but it must reconcile against server responses and socket payloads.
- Sessions are stateful and database-backed; the browser stores only the opaque cookie token.
- Real-time covers board-state synchronization only, not collaborative presence or conflict-resolution UIs.

## Dependencies
- Frontend: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod`, `@hookform/resolvers`, `@dnd-kit/core`, `@dnd-kit/sortable`, `socket.io-client`, `tailwindcss`, `vitest`, `@testing-library/react`, `@testing-library/user-event`.
- Backend: `express`, `socket.io`, `prisma`, `@prisma/client`, `zod`, `bcrypt`, `cookie-parser`, `supertest`, `vitest`.
- Tooling: `typescript`, `vite`, `tsx`, `eslint`, `playwright`, Docker for local PostgreSQL.

## Route / API / Public Interface Changes
- Browser routes:
  - `GET /login` renders login form.
  - `GET /register` renders registration form.
  - `GET /` renders authenticated project switcher / project list; unauthenticated users redirect to `/login`.
  - `GET /projects/:projectId` renders the Kanban board shell.
- Auth API:
  - `POST /auth/register`
    - body: `{ name, email, password }`
    - result: sets session cookie, returns `{ user }`
  - `POST /auth/login`
    - body: `{ email, password }`
    - result: sets session cookie, returns `{ user }`
  - `POST /auth/logout`
    - result: clears session cookie and invalidates current session row
  - `GET /auth/me`
    - result: `{ user }` or `401`
- Project API:
  - `GET /projects`
    - result: `{ projects: [{ id, name, description, role, memberCount, createdAt }] }`
  - `POST /projects`
    - body: `{ name, description? }`
    - result: `{ project }` and seeds default columns
  - `GET /projects/:projectId`
    - result: `{ project, members }`
  - `DELETE /projects/:projectId`
    - owner-only; hard deletes project-scoped records
  - `POST /projects/:projectId/members`
    - body: `{ email }`
    - result: `{ member }`
  - `DELETE /projects/:projectId/members/:userId`
    - owner-only; rejects removal of the project owner
- Column API:
  - `POST /projects/:projectId/columns`
    - body: `{ name, accentColor }`
    - result: `{ column }`
  - `PATCH /columns/:columnId`
    - body: `{ name?, accentColor? }`
    - result: `{ column }`
  - `PATCH /projects/:projectId/columns/reorder`
    - body: `{ columnId, beforeColumnId?: string | null, afterColumnId?: string | null }`
    - result: `{ column }`
  - `DELETE /columns/:columnId`
    - rejects when tasks exist in the column or it is the last remaining column
- Task API:
  - `GET /projects/:projectId/board`
    - result: `{ project, members, columns, tasks }`
    - `tasks` items include `labels`, `assigneeIds`, and `subtasks`
  - `POST /projects/:projectId/tasks`
    - body: `{ columnId, title, description?, dueDate?: YYYY-MM-DD | null, assigneeIds?: string[], labels?: [{ text, color }], subtasks?: [{ title }] }`
    - result: `{ task }`
  - `PATCH /tasks/:taskId`
    - body: `{ title?, description?, dueDate?: YYYY-MM-DD | null, assigneeIds?, labels?, subtasks? }`
    - result: `{ task }`
  - `PATCH /tasks/:taskId/move`
    - body: `{ targetColumnId, beforeTaskId?: string | null, afterTaskId?: string | null }`
    - result: `{ task }`
  - `DELETE /tasks/:taskId`
    - result: `204`
- Subtask API:
  - `POST /tasks/:taskId/subtasks`
    - body: `{ title }`
    - result: `{ subtask }`
  - `PATCH /subtasks/:subtaskId`
    - body: `{ title?, isCompleted? }`
    - result: `{ subtask }`
  - `PATCH /tasks/:taskId/subtasks/reorder`
    - body: `{ subtaskId, beforeSubtaskId?: string | null, afterSubtaskId?: string | null }`
    - result: `{ subtask }`
  - `DELETE /subtasks/:subtaskId`
    - result: `204`
- Socket.IO contract:
  - Connection authenticates from the same session cookie used by REST.
  - Client emits `project:join` with `{ projectId }` after board route load.
  - Server emits:
    - `project:hydrated` with full `{ project, members, columns, tasks }` snapshot on room join and reconnect.
    - `project:deleted` with `{ projectId }` when an owner deletes the project.
    - `column:created`, `column:updated`, `column:reordered`, `column:deleted`
    - `task:created`, `task:updated`, `task:moved`, `task:deleted`
    - `subtask:changed`
  - Event payloads always include `projectId` and the affected normalized records.

## Data Model / Schema / Storage Changes
- `User`
  - `id`, `name`, `email` unique, `passwordHash`, `avatarColor`, `createdAt`
- `Session`
  - `id`, `userId`, `tokenHash`, `expiresAt`, `createdAt`
- `Project`
  - `id`, `name`, `description` nullable, `ownerId`, `createdAt`
- `ProjectMember`
  - composite key `projectId + userId`, `role`
- `Column`
  - `id`, `projectId`, `name`, `accentColor`, `orderKey`
- `Task`
  - `id`, `projectId`, `columnId`, `title`, `description` nullable, `dueDate` as SQL `DATE` nullable, `orderKey`, `createdById`, `createdAt`, `updatedAt`
- `TaskLabel`
  - `id`, `taskId`, `text`, `color`
- `TaskAssignee`
  - composite key `taskId + userId`
- `Subtask`
  - `id`, `taskId`, `title`, `isCompleted`, `orderKey`
- Schema defaults and relations:
  - Cascade project deletion through project members, columns, tasks, task labels, task assignees, subtasks, and sessions tied only by foreign keys where applicable.
  - Enforce project-level consistency in application logic: task assignees must belong to the same project; subtasks inherit project scope through their task.
  - `avatarColor` and `accentColor` use a fixed token enum implemented in TypeScript and persisted as strings.

## Technical Requirements (`TDR-*`)
- `TDR-001` Establish an npm workspace with `web/` and `api/`, shared scripts, TypeScript configs, lint/test setup, and local Postgres bootstrap.
- `TDR-002` Run REST and Socket.IO from one Express HTTP server, with production same-origin deployment and a Vite proxy for local development.
- `TDR-003` Model all core entities in Prisma with migrations, foreign keys, and deletion behavior aligned to PRD rules.
- `TDR-004` Implement opaque cookie sessions backed by the `Session` table, storing only hashed session tokens server-side.
- `TDR-005` Generate and persist fractional `orderKey` values server-side for column, task, and subtask reorder operations without bulk renumbering in the common case.
- `TDR-006` Validate every write request with Zod, including email normalization, minimum password length of 8, date-only due date parsing, and membership checks for assignees.
- `TDR-007` Return a normalized board snapshot from `GET /projects/:projectId/board` and `project:hydrated`, with enough data for the client to render columns, tasks, labels, assignees, and subtasks without follow-up fetches.
- `TDR-008` Emit Socket.IO board events only after successful database commits, and include enough record data for clients to reconcile optimistic state.
- `TDR-009` Implement frontend optimistic updates for task move, column reorder, and subtask completion, then reconcile on mutation success or socket refresh.
- `TDR-010` Build the board UI with nested `dnd-kit` sortable contexts, drag overlay, touch and mouse sensors, and horizontal plus vertical auto-scroll.
- `TDR-011` Gate all project and board mutations through membership and ownership checks that match PRD permission rules.
- `TDR-012` Provide automated backend, frontend, realtime, and end-to-end verification for the MVP smoke flow and key negative paths.
- `TDR-013` Handle destructive flows and disconnections cleanly, including expired sessions, deleted projects, invalid room joins, and optimistic update rollback.

## Ingestion / Backfill / Migration / Rollout Plan
- Initial rollout is greenfield only; there is no legacy data backfill.
- Bootstrap order:
  1. Create workspace, env templates, and local Postgres setup.
  2. Add Prisma schema and initial migration.
  3. Build auth and project membership foundations before board UI.
  4. Add realtime after REST board behavior is stable.
  5. Add end-to-end coverage after major flows exist.
- New project creation seeds default columns in a single transaction with project and membership creation.
- Dev and production environment variables must cover database URL, session secret or token pepper, secure-cookie toggle, and allowed origin configuration for development proxying.

## Failure Modes / Recovery / Rollback
- Invalid or expired session cookie:
  - REST returns `401`.
  - Socket handshake rejects connection.
  - Frontend clears cached user state and redirects to login.
- Member removed from project while viewing board:
  - Next REST call returns `403`.
  - Socket room update stops; client redirects to project list after a failed refresh.
- Project deleted while open:
  - Server emits `project:deleted`.
  - Clients leave the room, clear board cache, and redirect to `/`.
- Optimistic drag/update mismatch:
  - Client rolls back from mutation error payload or refreshes from `project:hydrated`.
- Fractional index precision edge case:
  - Provide a server-side rebalancing utility for a single scope when generated keys become too dense; keep it internal and rare.
- Column delete on non-empty column or last column:
  - API returns validation error; UI keeps existing board state and shows inline feedback.

## Operational Readiness
- Production cookies: `HttpOnly`, `SameSite=Lax`, `Secure` enabled outside local development.
- Passwords hashed with bcrypt using a configurable cost factor.
- API logs mutation failures and socket join authorization failures with request-safe metadata.
- Prisma migrations are the only supported schema change path.
- Health of realtime is validated through reconnect-to-hydrate behavior rather than custom presence infrastructure.

## Verification and Test Strategy
- Backend integration tests with Vitest + Supertest:
  - registration, login, logout, `GET /auth/me`
  - project creation and default columns
  - owner-only member add/remove and project deletion
  - empty-column deletion enforcement
  - task create/update/move persistence
  - due-date validation and assignee membership enforcement
- Frontend component/integration tests with Vitest + Testing Library:
  - auth route flow and session restore
  - project switcher rendering and navigation
  - create/edit task modal including labels, assignees, due date, and subtasks
  - subtask progress rendering
  - optimistic task drag and column reorder reconciliation
- Realtime integration tests:
  - two authenticated sessions joined to one project
  - task create/update/move broadcast correctness
  - column reorder broadcast correctness
  - subtask completion broadcast correctness
  - project deletion broadcast correctness
- End-to-end smoke tests with Playwright:
  - register two users
  - create project and add second member
  - create tasks, assign both users, set due date, create subtasks
  - drag task across columns and reorder a column
  - reload and verify persisted state
