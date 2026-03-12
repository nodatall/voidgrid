See `skills/shared/references/execution/task-management.md` for execution workflow and review guidelines.

# Dark-Mode Kanban MVP

## Scope Summary
- Build a greenfield same-origin React + Express + PostgreSQL Kanban app with auth, projects, memberships, board CRUD, realtime sync, and dark responsive UI.
- Highest-risk areas are session-backed Socket.IO auth, fractional indexing reorder behavior, optimistic drag reconciliation, and keeping permission checks consistent across REST and sockets.

## Relevant Files
- `package.json` - Root workspace scripts and npm workspaces.
- `docker-compose.yml` - Local PostgreSQL bootstrap.
- `web/src/main.tsx` - SPA bootstrapping and router mounting.
- `web/src/app/router.tsx` - Route definitions and auth-aware navigation.
- `web/src/features/auth/*` - Login, registration, session restore, and logout UI state.
- `web/src/features/projects/*` - Project list, create project flow, and member management UI.
- `web/src/features/board/*` - Board rendering, drag/drop, task modal, realtime sync, and optimistic updates.
- `web/src/styles/theme.css` - Dark-mode design tokens and layout styles.
- `api/src/server.ts` - Express + Socket.IO server bootstrap.
- `api/src/app.ts` - Middleware, routes, cookie parsing, and error handling.
- `api/src/modules/auth/*` - Session creation, auth middleware, and auth routes.
- `api/src/modules/projects/*` - Project CRUD, memberships, and ownership checks.
- `api/src/modules/board/*` - Columns, tasks, subtasks, reorder services, and socket event emission.
- `api/src/lib/orderKeys.ts` - Fractional indexing helpers and optional rebalance utility.
- `api/prisma/schema.prisma` - Core data model and relations.
- `api/tests/**/*.test.ts` - Backend and realtime integration coverage.
- `web/src/**/*.test.tsx` - Frontend component/integration coverage.
- `tests/e2e/kanban-smoke.spec.ts` - Browser smoke coverage for the MVP flow.

## Task Ordering Notes
- Scaffold and schema land first so every later task builds on stable workspace and database contracts.
- Auth and membership must be complete before board mutations or socket authorization.
- Realtime comes after REST board flows are stable to avoid debugging transport issues before data correctness.
- End-to-end coverage and final polish should run only after both the board and socket behaviors are integrated.

## Tasks
- [x] 1.0 Scaffold the workspace and local development foundation
  - covers_prd: `FR-001`, `FR-002`, `FR-009`
  - covers_tdd: `TDR-001`, `TDR-002`
  - [x] 1.1 Create the npm workspace structure, root scripts, TypeScript configs, and initial `web/` + `api/` app entrypoints.
    - covers_prd: `FR-001`
    - covers_tdd: `TDR-001`, `TDR-002`
    - output: `package.json`, `web/package.json`, `api/package.json`, `web/src/main.tsx`, `api/src/server.ts`
    - verify: `npm test`
    - done_when: Root workspace installs cleanly, both apps have bootable entrypoints, and the shared test command runs without missing-script failures.
  - [x] 1.2 Add local infrastructure and base tooling for PostgreSQL, Tailwind theme tokens, linting, and Playwright/Vitest harnesses.
    - covers_prd: `FR-009`, `FR-010`
    - covers_tdd: `TDR-001`, `TDR-012`
    - output: `docker-compose.yml`, `web/src/styles/theme.css`, `playwright.config.ts`, `vitest.config.ts`
    - verify: `npm test`
    - done_when: Local Postgres can be started from the repo, the frontend theme token file exists, and test runners are wired into workspace scripts.

- [x] 2.0 Build persistence, auth, and project membership foundations
  - covers_prd: `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-012`
  - covers_tdd: `TDR-003`, `TDR-004`, `TDR-006`, `TDR-011`
  - [x] 2.1 Implement the Prisma schema, initial migration, and seed logic for users, sessions, projects, memberships, and default columns.
    - covers_prd: `FR-002`, `FR-005`
    - covers_tdd: `TDR-003`
    - output: `api/prisma/schema.prisma`, `api/prisma/migrations/*`, `api/prisma/seed.ts`
    - verify: `npm test --workspace api`
    - done_when: The database schema migrates successfully and project creation can seed the default columns inside one transaction.
  - [x] 2.2 Implement registration, login, logout, session restore, and auth middleware with hashed session tokens and secure cookie defaults.
    - covers_prd: `FR-001`, `FR-012`
    - covers_tdd: `TDR-004`, `TDR-006`, `TDR-011`
    - output: `api/src/modules/auth/*`, `api/tests/auth.test.ts`
    - verify: `npm test --workspace api -- auth`
    - done_when: Auth endpoints pass integration coverage for register/login/logout/me and unauthorized requests are rejected consistently.
  - [x] 2.3 Implement project list/create/detail, owner-only member management, and owner-only project deletion endpoints.
    - covers_prd: `FR-002`, `FR-003`, `FR-004`, `FR-012`
    - covers_tdd: `TDR-003`, `TDR-006`, `TDR-011`, `TDR-013`
    - output: `api/src/modules/projects/*`, `api/tests/projects.test.ts`
    - verify: `npm test --workspace api -- projects`
    - done_when: Owners can add existing users by email, remove non-owners, delete projects, and non-owners are blocked by integration tests.

- [x] 3.0 Implement board REST behavior and reorder persistence
  - covers_prd: `FR-005`, `FR-006`, `FR-007`, `FR-008`, `FR-012`
  - covers_tdd: `TDR-003`, `TDR-005`, `TDR-006`, `TDR-007`, `TDR-011`, `TDR-013`
  - [x] 3.1 Add column create/update/reorder/delete services with fractional order keys and empty-column/last-column guards.
    - covers_prd: `FR-005`, `FR-012`
    - covers_tdd: `TDR-005`, `TDR-006`, `TDR-011`, `TDR-013`
    - output: `api/src/modules/board/columns/*`, `api/src/lib/orderKeys.ts`, `api/tests/columns.test.ts`
    - verify: `npm test --workspace api -- columns`
    - done_when: Column mutations persist stable order keys, reject invalid deletion cases, and pass reorder persistence coverage.
  - [x] 3.2 Add board hydration plus task create/update/delete/move endpoints, including labels and assignee membership enforcement.
    - covers_prd: `FR-006`, `FR-007`, `FR-012`
    - covers_tdd: `TDR-005`, `TDR-006`, `TDR-007`, `TDR-011`
    - output: `api/src/modules/board/tasks/*`, `api/tests/tasks.test.ts`
    - verify: `npm test --workspace api -- tasks`
    - done_when: The board endpoint returns full render-ready board data and task mutations persist moves, labels, due dates, and valid assignees only.
  - [x] 3.3 Add subtask create/update/reorder/delete behavior and expose task progress data needed by the board UI.
    - covers_prd: `FR-007`, `FR-008`
    - covers_tdd: `TDR-005`, `TDR-007`
    - output: `api/src/modules/board/subtasks/*`, `api/tests/subtasks.test.ts`
    - verify: `npm test --workspace api -- subtasks`
    - done_when: Subtasks stay single-level, can be reordered and completed, and progress counts are available in API responses.

- [x] 4.0 Add realtime board synchronization on top of the stable REST model
  - covers_prd: `FR-004`, `FR-011`, `FR-012`
  - covers_tdd: `TDR-002`, `TDR-007`, `TDR-008`, `TDR-011`, `TDR-013`
  - [x] 4.1 Authenticate Socket.IO connections from the session cookie and implement project room join/hydrate behavior.
    - covers_prd: `FR-011`, `FR-012`
    - covers_tdd: `TDR-002`, `TDR-007`, `TDR-008`, `TDR-011`
    - output: `api/src/modules/board/socket.ts`, `api/tests/realtime-auth.test.ts`
    - verify: `npm test --workspace api -- realtime-auth`
    - done_when: Only authenticated project members can join a project room and every valid join receives a full hydrated board snapshot.
  - [x] 4.2 Emit post-commit board events for column, task, subtask, and project deletion changes, with integration tests for two-session sync.
    - covers_prd: `FR-004`, `FR-011`
    - covers_tdd: `TDR-008`, `TDR-012`, `TDR-013`
    - output: `api/src/modules/board/events/*`, `api/tests/realtime-board.test.ts`
    - verify: `npm test --workspace api -- realtime-board`
    - done_when: A second authenticated session sees board and deletion changes without refresh, and events are emitted only after successful writes.

- [ ] 5.0 Build the frontend auth, project, and board experience
  - covers_prd: `FR-001`, `FR-002`, `FR-003`, `FR-005`, `FR-006`, `FR-007`, `FR-008`, `FR-009`, `FR-010`, `FR-011`, `FR-012`
  - covers_tdd: `TDR-002`, `TDR-007`, `TDR-009`, `TDR-010`, `TDR-011`
  - [x] 5.1 Implement routing, session bootstrap, login/register/logout, and the authenticated project list/create flow.
    - covers_prd: `FR-001`, `FR-002`
    - covers_tdd: `TDR-002`, `TDR-009`
    - output: `web/src/app/router.tsx`, `web/src/features/auth/*`, `web/src/features/projects/project-list.tsx`, `web/src/**/*.test.tsx`
    - verify: `npm test --workspace web -- auth`
    - done_when: Users can authenticate, restore sessions on reload, see their projects, and create/open a project from the SPA.
  - [ ] 5.2 Implement owner-only member management and destructive project deletion UX from the project shell.
    - covers_prd: `FR-003`, `FR-004`, `FR-012`
    - covers_tdd: `TDR-009`, `TDR-011`, `TDR-013`
    - output: `web/src/features/projects/project-members.tsx`, `web/src/features/projects/project-settings.tsx`, `web/src/**/*.test.tsx`
    - verify: `npm test --workspace web -- projects`
    - done_when: Owners can add/remove members and delete projects with confirmation, while non-owners only see allowed controls.
  - [ ] 5.3 Implement the Kanban board UI, task modal, subtask progress, label/assignee display, and dark responsive styling.
    - covers_prd: `FR-005`, `FR-006`, `FR-007`, `FR-008`, `FR-009`, `FR-010`
    - covers_tdd: `TDR-007`, `TDR-010`
    - output: `web/src/features/board/*`, `web/src/styles/theme.css`, `web/src/**/*.test.tsx`
    - verify: `npm test --workspace web -- board`
    - done_when: The board renders columns and cards with the required dark visual language, task editing works, and the UI remains usable on small screens.
  - [ ] 5.4 Implement optimistic column/task drag behavior, socket reconciliation, and rollback handling for failed board mutations.
    - covers_prd: `FR-005`, `FR-006`, `FR-010`, `FR-011`
    - covers_tdd: `TDR-009`, `TDR-010`, `TDR-013`
    - output: `web/src/features/board/dnd/*`, `web/src/features/board/socket-client.ts`, `web/src/**/*.test.tsx`
    - verify: `npm test --workspace web -- board-dnd`
    - done_when: Drag actions animate smoothly, update local state optimistically, reconcile against server payloads, and recover cleanly from failed mutations.

- [ ] 6.0 Finish verification, smoke coverage, and handoff readiness
  - covers_prd: `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-005`, `FR-006`, `FR-007`, `FR-008`, `FR-009`, `FR-010`, `FR-011`, `FR-012`
  - covers_tdd: `TDR-012`, `TDR-013`
  - [ ] 6.1 Add Playwright smoke coverage for the full two-user Kanban flow and document required env/setup commands.
    - covers_prd: `FR-001`, `FR-002`, `FR-003`, `FR-006`, `FR-007`, `FR-008`, `FR-010`, `FR-011`
    - covers_tdd: `TDR-012`
    - output: `tests/e2e/kanban-smoke.spec.ts`, `README.md`
    - verify: `npm run test:e2e`
    - done_when: The end-to-end smoke flow covers the MVP journey and the repo documents how to run the stack and tests locally.
  - [ ] 6.2 Run the full test matrix, fix remaining integration issues, and perform final task-plan hygiene before implementation handoff.
    - covers_prd: `FR-001`, `FR-012`
    - covers_tdd: `TDR-012`, `TDR-013`
    - output: `tasks/tasks-plan-dark-mode-kanban-mvp.md`
    - verify: `npm test && npm run test:e2e`
    - done_when: Backend, frontend, realtime, and e2e suites all pass together and the task file reflects final relevant files and verification steps accurately.
