import { Navigate, Outlet, Route, Routes, useLocation, useParams } from "react-router-dom";

import { LoginPage, RegisterPage } from "../features/auth/auth-pages";
import { useSession } from "../features/auth/session";
import { ProjectListPage } from "../features/projects/project-list";

function ProtectedLayout() {
  const location = useLocation();
  const sessionQuery = useSession();

  if (sessionQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="rounded-full border border-frame bg-surface/80 px-4 py-2 text-sm text-ink-muted">
          Restoring workspace session...
        </p>
      </main>
    );
  }

  if (!sessionQuery.data?.user) {
    return <Navigate replace state={{ from: location.pathname }} to="/login" />;
  }

  return <Outlet />;
}

function ProjectShellPage() {
  const { projectId } = useParams();

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-10">
      <section className="mx-auto flex max-w-5xl flex-col gap-6 rounded-[2rem] border border-frame bg-surface/90 p-8 shadow-panel backdrop-blur">
        <a className="text-sm text-accent-lime" href="/">
          Back to projects
        </a>
        <div className="space-y-3">
          <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-accent-lime">
            Project shell
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-white">
            Project {projectId}
          </h1>
          <p className="max-w-2xl text-base leading-7 text-ink-muted">
            The authenticated routing flow is live. Board rendering and member
            controls land in the next frontend subtasks.
          </p>
        </div>
      </section>
    </main>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<ProjectListPage />} />
        <Route path="/projects/:projectId" element={<ProjectShellPage />} />
      </Route>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  );
}
