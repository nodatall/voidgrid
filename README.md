# Voidgrid

Voidgrid is a dark-mode Kanban MVP built as an npm workspace monorepo with a React/Vite frontend in [`web/`](/Volumes/Code/voidgrid/web) and an Express + Socket.IO + Prisma backend in [`api/`](/Volumes/Code/voidgrid/api).

## Requirements

- Node.js 20+
- npm 10+
- Docker Desktop or another Docker runtime
- PostgreSQL client tools if you want to inspect the database locally

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Start PostgreSQL:

```bash
npm run db:up
```

3. Export the local database URL:

```bash
export DATABASE_URL="postgresql://voidgrid:voidgrid@127.0.0.1:5432/voidgrid?schema=public&gssencmode=disable"
```

4. Generate the Prisma client, apply migrations, and optionally seed the demo project:

```bash
npm run prisma:generate --workspace api
npm run prisma:deploy --workspace api
npm run prisma:seed --workspace api
```

The seed creates demo users like `owner@voidgrid.dev` and `member@voidgrid.dev` with password `password123`.

## Run The App

Start both dev servers from the repo root:

```bash
npm run dev
```

This starts:

- the Vite web app on `http://127.0.0.1:5173`
- the API + Socket.IO server on `http://127.0.0.1:4000`

If you prefer separate terminals:

```bash
DATABASE_URL="postgresql://voidgrid:voidgrid@127.0.0.1:5432/voidgrid?schema=public&gssencmode=disable" npm run dev --workspace api
npm run dev --workspace web
```

## Tests

Run the workspace test suites:

```bash
npm test
```

Run lint:

```bash
npm run lint
```

Run the Playwright smoke flow:

```bash
PLAYWRIGHT_BASE_URL="http://127.0.0.1:5173" npm run test:e2e
```

The smoke test registers two users, creates a project, adds the second user as a member, creates a task and subtask, moves the task across columns, reorders a column, and verifies realtime sync plus persisted board state.

## Cleanup

Stop PostgreSQL when you are done:

```bash
npm run db:down
```
