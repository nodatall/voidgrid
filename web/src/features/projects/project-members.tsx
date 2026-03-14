import { type FormEvent, useState } from "react";

import type { ProjectMember } from "../auth/session";

export function ProjectMembers({
  members,
  canManageMembers,
  currentUserId,
  addMemberPending,
  removePendingUserId,
  errorMessage,
  onAddMember,
  onRemoveMember
}: {
  members: ProjectMember[];
  canManageMembers: boolean;
  currentUserId: string | undefined;
  addMemberPending: boolean;
  removePendingUserId: string | null;
  errorMessage: string | null;
  onAddMember: (email: string) => void;
  onRemoveMember: (userId: string) => void;
}) {
  const [email, setEmail] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onAddMember(email);
    setEmail("");
  }

  return (
    <section className="rounded-2xl border border-frame bg-surface-raised/90 p-5 shadow-[0_10px_28px_rgba(0,0,0,0.16)]">
      <div className="mb-5">
        <p className="text-lg font-medium text-white">Project members</p>
        <p className="mt-2 text-sm text-ink-muted">
          {canManageMembers
            ? "Add existing users by email and remove non-owner members."
            : "Only project owners can manage membership."}
        </p>
      </div>

      {canManageMembers ? (
        <form className="mb-5 flex flex-col gap-3 sm:flex-row" onSubmit={handleSubmit}>
          <label className="flex-1 text-sm text-ink-muted">
            <span className="mb-2 block">Member email</span>
            <input
              className="w-full rounded-xl border border-frame bg-canvas/80 px-4 py-3 text-base text-ink outline-none transition focus:border-accent-lime/70"
              value={email}
              placeholder="member@voidgrid.dev"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <button
            className="rounded-xl bg-accent-lime px-4 py-3 text-sm font-semibold text-canvas transition hover:brightness-110 disabled:opacity-60 sm:self-end"
            disabled={addMemberPending}
            type="submit"
          >
            {addMemberPending ? "Adding..." : "Add member"}
          </button>
        </form>
      ) : null}

      {errorMessage ? (
        <p className="mb-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMessage}
        </p>
      ) : null}

      <div className="space-y-3">
        {members.map((member) => {
          const isCurrentUser = member.id === currentUserId;
          const canRemove = canManageMembers && member.role !== "OWNER";

          return (
            <article
              key={member.id}
              className="flex flex-col gap-4 rounded-xl border border-frame bg-canvas/50 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-base font-medium text-white">
                  {member.name}
                  {isCurrentUser ? " (you)" : ""}
                </p>
                <p className="mt-1 text-sm text-ink-muted">{member.email}</p>
                <p className="mt-2 text-xs uppercase tracking-[0.18em] text-ink-muted">
                  {member.role}
                </p>
              </div>
              {canRemove ? (
                <button
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-200 transition hover:border-rose-400/60"
                  disabled={removePendingUserId === member.id}
                  onClick={() => onRemoveMember(member.id)}
                  type="button"
                >
                  {removePendingUserId === member.id ? "Removing..." : "Remove member"}
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
