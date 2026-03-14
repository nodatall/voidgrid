# Dark-Mode Kanban MVP PRD

## Plain-Language Summary
This app lets a small team sign in, create a project, and organize work on a dark Kanban board. Each project starts with three columns, people can add more, and tasks can be dragged around, assigned to teammates, given a due date, and split into simple subtasks. When two people have the same board open, they should both see board changes show up quickly without refreshing.

## Target User / Audience
- Small teams that already know each other and can self-register before being added to a project.
- Users who primarily manage work visually on a Kanban board instead of in tables, inboxes, or chat threads.
- Desktop users first, with tablet and mobile support good enough to read and drag cards on smaller screens.

## Problem Statement
Teams need a focused place to track project work without extra surfaces such as list views, comments, notifications, or invitation flows. The MVP should solve board-based project setup, task management, and lightweight collaboration while keeping the interface visually polished and operationally simple.

## Current-State / Product Diagnosis
- The repository is greenfield; there is no existing frontend, backend, schema, auth flow, or deployment structure.
- The MVP needs product rules, API behavior, and implementation defaults locked now so execution can proceed without inventing missing behavior mid-build.

## Product Goal
Ship a dark-themed Kanban application where authenticated users can create projects, manage columns and tasks, collaborate with registered teammates in real time, and rely on smooth drag-and-drop interactions that persist correctly.

## Success Criteria
- A new user can register, log in, create a project, and land on a default three-column board.
- A project owner can add an already-registered teammate by email and remove non-owner members.
- Any project member can create, edit, assign, reorder, and move tasks without page reloads.
- Two open sessions on the same project stay in sync for board updates without manual refresh.
- The board is fully usable on desktop and remains readable and draggable on tablet/mobile.

## Explicit Non-Goals
- List, table, calendar, or timeline views.
- Comments, activity feeds, attachments, notifications, reminders, or email invitations.
- Nested subtasks, recurring tasks, start/end date ranges, or multiple due dates.
- Presence indicators, live cursors, typing indicators, or collaborative editing conflict UI.
- Multi-owner roles, role customization, or permission settings beyond `owner` and `member`.

## User Stories or Primary User Outcomes
- As a new user, I can create an account, sign in, and return to my session without logging in again immediately.
- As a project owner, I can create a project that starts with a usable default board and invite existing users onto it.
- As a project member, I can add and edit tasks with descriptions, labels, due dates, subtasks, and assignees from the current project.
- As a project member, I can drag tasks between columns and see nearby cards shift smoothly in place.
- As any board viewer, I can see changes from another session appear on the board quickly without refreshing.
- As a project owner, I can delete a project when it is no longer needed.

## Functional Requirements (`FR-*`)
- `FR-001` Authentication must support email/password registration, login, logout, and restoring the current user from an existing session.
- `FR-002` Users must be able to create projects, view their project list, open a project, and receive a default board with `To Do`, `In Progress`, and `Done`.
- `FR-003` Project owners must be able to add already-registered users by email and remove non-owner members from a project.
- `FR-004` Project owners must be able to delete a project.
- `FR-005` Project members must be able to create, rename, recolor, reorder, and delete columns, with deletion blocked when the column is not empty and when it would leave the project with zero columns.
- `FR-006` Project members must be able to create, view, edit, move, and delete tasks within a project board.
- `FR-007` Tasks must support one description, one due date, zero or more lightweight labels, zero or more assignees from the current project, and one-level subtasks.
- `FR-008` Project members must be able to create, edit, reorder, complete, and delete subtasks, and task cards must show subtask progress.
- `FR-009` The primary project experience must be a horizontally scrollable Kanban board only, with no list/table toggle anywhere in the MVP.
- `FR-010` The board UI must follow the dark visual direction: near-black background, elevated charcoal surfaces, column accent colors, stacked avatars, due-date chips, label pills, and a visible active-drag treatment.
- `FR-011` Project members must see basic real-time board synchronization across open sessions for task, subtask, and column changes.
- `FR-012` Permission rules must enforce that any member can manage board content, only owners can manage membership or project deletion, and assignees must be current project members.

## Acceptance Criteria
- `FR-001`: Users can register with name, email, and password; log in with the same credentials; call logout successfully; and refresh the app into an authenticated state through `GET /auth/me`.
- `FR-002`: Creating a project immediately creates three reorderable default columns and shows the project in the creator's project list.
- `FR-003`: Adding a member by email succeeds only for existing users, owners cannot remove themselves through the member-removal action, and removed users lose project access immediately.
- `FR-004`: Project deletion requires owner permissions, removes the project from project lists, and closes access for any open project sessions.
- `FR-005`: Members can add columns, rename them, change accent colors from the approved palette, reorder them, and delete only empty columns while preserving at least one remaining column.
- `FR-006`: Members can create tasks inside a chosen column, edit task fields later, drag tasks within or across columns, and reload to see the same persisted task order.
- `FR-007`: Task forms reject invalid due dates, reject assignee selections outside the project, and persist labels as lightweight metadata edited in the task modal rather than through a separate label manager.
- `FR-008`: Subtasks stay single-level only, can be reordered independently, and the task tile shows completed versus total subtasks.
- `FR-009`: The project page remains a Kanban board on all supported viewport sizes, with horizontal scrolling instead of switching to another layout mode.
- `FR-010`: Dragging a card shows an overlay, glow treatment, placeholder gap, and shifting nearby tiles; cards remain readable on small screens.
- `FR-011`: When two sessions view the same project, task create/update/move, column reorder, and subtask completion appear in the second session without a full page refresh.
- `FR-012`: Unauthorized users cannot access project data, non-owners cannot mutate membership or delete projects, and members can mutate board content only within projects they belong to.

## Product Rules / UX Rules / Content Rules
- The board is the only project work surface in v1.
- New projects seed `To Do`, `In Progress`, and `Done`; all three are editable and reorderable after creation.
- At least one column must always exist for a project.
- Due dates are single date-only values in v1, not datetime ranges.
- Labels exist only to support task card styling and quick categorization; they do not become a standalone taxonomy feature in v1.
- Membership is email-based but limited to users who already registered themselves.
- The owner role is singular per project in v1; ownership transfer is out of scope.
- Project deletion is a destructive owner-only action that requires explicit confirmation in the UI.

## Constraints and Defaults
- Production deploys the web app, API, and Socket.IO endpoint behind the same origin.
- The app uses a React + TypeScript + Vite frontend and a Node + TypeScript + Express API backed by PostgreSQL.
- Reordering uses fractional indexing `orderKey` strings for columns, tasks, and subtasks.
- Authentication uses opaque session cookies backed by a database session table rather than JWTs.
- The MVP is desktop-first but must remain usable on tablet/mobile without changing the core interaction model.
- Default column accent colors map to a fixed token palette rather than arbitrary user-supplied colors.

## Success Metrics / Guardrails
- Core smoke flow succeeds: register two users, create a project, add the second user, create and move tasks, reorder a column, reload, and observe persisted state.
- No MVP flow introduces views or systems that are explicitly out of scope.
- Real-time sync correctness is prioritized over advanced collaborative polish.
- The initial implementation should stay simple enough that a single codebase can evolve without immediate service splitting or event-bus complexity.
