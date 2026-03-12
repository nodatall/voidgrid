import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { type ApiError, apiRequest, useSession, type User } from "./session";

function AuthCard({
  eyebrow,
  title,
  description,
  footer
}: {
  eyebrow: string;
  title: string;
  description: string;
  footer: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6 sm:py-12">
      <section className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-[2rem] border border-frame bg-surface/90 p-8 shadow-panel backdrop-blur sm:p-10">
          <span className="inline-flex w-fit items-center rounded-full border border-accent-lime/40 bg-accent-lime/10 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-accent-lime">
            {eyebrow}
          </span>
          <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-ink-muted">
            {description}
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <article className="rounded-2xl border border-frame bg-surface-raised/80 p-5">
              <p className="text-sm font-medium text-white">Same-session restore</p>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Cookie-backed auth restores your workspace without a manual login on
                refresh.
              </p>
            </article>
            <article className="rounded-2xl border border-frame bg-surface-raised/80 p-5">
              <p className="text-sm font-medium text-white">Board-first projects</p>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Projects open directly into the Kanban shell and start with the
                seeded MVP columns.
              </p>
            </article>
          </div>
        </div>
        <div className="rounded-[2rem] border border-frame bg-surface-raised/95 p-6 shadow-panel sm:p-8">
          {footer}
        </div>
      </section>
    </main>
  );
}

function AuthField({
  label,
  type = "text",
  value,
  onChange,
  placeholder
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm text-ink-muted">
      <span>{label}</span>
      <input
        className="rounded-2xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function useGuestRedirect() {
  const sessionQuery = useSession();

  if (sessionQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <p className="rounded-full border border-frame bg-surface/80 px-4 py-2 text-sm text-ink-muted">
          Checking session...
        </p>
      </main>
    );
  }

  if (sessionQuery.data?.user) {
    return <Navigate replace to="/" />;
  }

  return null;
}

export function LoginPage() {
  const guestRedirect = useGuestRedirect();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      }),
    onSuccess: async (payload) => {
      queryClient.setQueryData(["session"], payload);
      navigate("/", { replace: true });
    },
    onError: (error: ApiError) => {
      setErrorMessage(error.message);
    }
  });

  if (guestRedirect) {
    return guestRedirect;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    loginMutation.mutate();
  }

  return (
    <AuthCard
      eyebrow="Voidgrid Access"
      title="Welcome back."
      description="Sign in to restore your session and jump into the project workspace."
      footer={
        <>
          <div className="mb-6">
            <p className="text-lg font-medium text-white">Sign in</p>
            <p className="mt-2 text-sm text-ink-muted">
              Use the same account you registered from the project owner flow.
            </p>
          </div>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <AuthField
              label="Email"
              type="email"
              value={email}
              placeholder="you@voidgrid.dev"
              onChange={setEmail}
            />
            <AuthField
              label="Password"
              type="password"
              value={password}
              placeholder="At least 8 characters"
              onChange={setPassword}
            />
            {errorMessage ? (
              <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {errorMessage}
              </p>
            ) : null}
            <button
              className="rounded-2xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
              disabled={loginMutation.isPending}
              type="submit"
            >
              {loginMutation.isPending ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="mt-6 text-sm text-ink-muted">
            Need an account?{" "}
            <Link className="text-accent-lime" to="/register">
              Create one
            </Link>
            .
          </p>
        </>
      }
    />
  );
}

export function RegisterPage() {
  const guestRedirect = useGuestRedirect();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const registerMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ user: User }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password })
      }),
    onSuccess: async (payload) => {
      queryClient.setQueryData(["session"], payload);
      navigate("/", { replace: true });
    },
    onError: (error: ApiError) => {
      setErrorMessage(error.message);
    }
  });

  if (guestRedirect) {
    return guestRedirect;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    registerMutation.mutate();
  }

  return (
    <AuthCard
      eyebrow="New Workspace"
      title="Create your Voidgrid account."
      description="Register once, then create projects and land directly on the board workspace."
      footer={
        <>
          <div className="mb-6">
            <p className="text-lg font-medium text-white">Create account</p>
            <p className="mt-2 text-sm text-ink-muted">
              Register with your name, email, and password to seed your first
              project workspace.
            </p>
          </div>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <AuthField
              label="Name"
              value={name}
              placeholder="Ada Lovelace"
              onChange={setName}
            />
            <AuthField
              label="Email"
              type="email"
              value={email}
              placeholder="ada@voidgrid.dev"
              onChange={setEmail}
            />
            <AuthField
              label="Password"
              type="password"
              value={password}
              placeholder="At least 8 characters"
              onChange={setPassword}
            />
            {errorMessage ? (
              <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {errorMessage}
              </p>
            ) : null}
            <button
              className="rounded-2xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60"
              disabled={registerMutation.isPending}
              type="submit"
            >
              {registerMutation.isPending ? "Creating..." : "Create account"}
            </button>
          </form>
          <p className="mt-6 text-sm text-ink-muted">
            Already registered?{" "}
            <Link className="text-accent-lime" to="/login">
              Sign in
            </Link>
            .
          </p>
        </>
      }
    />
  );
}
