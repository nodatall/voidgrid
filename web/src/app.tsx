export function App() {
  return (
    <main className="min-h-screen bg-canvas px-6 py-12 text-ink">
      <section className="mx-auto flex max-w-5xl flex-col gap-10 rounded-3xl border border-frame bg-surface/90 p-8 shadow-panel backdrop-blur">
        <div className="flex flex-col gap-4">
          <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-accent-lime">
            Workspace Foundation
          </span>
          <h1 className="max-w-3xl text-5xl font-semibold tracking-tight text-white">
            Voidgrid is wired for a dark-mode Kanban build.
          </h1>
          <p className="max-w-2xl text-base leading-7 text-ink-muted">
            The repo now has the frontend and backend toolchain base, shared
            tests, Playwright configuration, and local PostgreSQL bootstrap
            needed for the Kanban MVP.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <article className="rounded-2xl border border-frame bg-surface-raised p-5">
            <p className="text-sm font-medium text-white">Web</p>
            <p className="mt-2 text-sm text-ink-muted">
              Vite, React, Tailwind theme tokens, and Vitest with jsdom.
            </p>
          </article>
          <article className="rounded-2xl border border-frame bg-surface-raised p-5">
            <p className="text-sm font-medium text-white">API</p>
            <p className="mt-2 text-sm text-ink-muted">
              Express with TypeScript runtime, build output, and request tests.
            </p>
          </article>
          <article className="rounded-2xl border border-frame bg-surface-raised p-5">
            <p className="text-sm font-medium text-white">Tooling</p>
            <p className="mt-2 text-sm text-ink-muted">
              Dockerized Postgres, shared linting, and Playwright E2E harness.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
