import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import { LoginPage, RegisterPage } from "../features/auth/auth-pages";
import { useSession } from "../features/auth/session";
import {
  ProjectListPage,
  ProjectShellPage
} from "../features/projects/project-list";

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
