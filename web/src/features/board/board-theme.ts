export const accentOptions = [
  "lime",
  "cyan",
  "violet",
  "amber",
  "rose",
  "orange",
  "blue"
] as const;

export type AccentColor = (typeof accentOptions)[number];

const accentShellClassMap: Record<AccentColor, string> = {
  lime: "border-lime-400/30 bg-lime-400/10 text-lime-100 shadow-[0_0_0_1px_rgba(163,230,53,0.08)]",
  cyan: "border-cyan-400/30 bg-cyan-400/10 text-cyan-100 shadow-[0_0_0_1px_rgba(34,211,238,0.08)]",
  violet:
    "border-violet-400/30 bg-violet-400/10 text-violet-100 shadow-[0_0_0_1px_rgba(167,139,250,0.08)]",
  amber:
    "border-amber-400/30 bg-amber-400/10 text-amber-100 shadow-[0_0_0_1px_rgba(251,191,36,0.08)]",
  rose: "border-rose-400/30 bg-rose-400/10 text-rose-100 shadow-[0_0_0_1px_rgba(251,113,133,0.08)]",
  orange:
    "border-orange-400/30 bg-orange-400/10 text-orange-100 shadow-[0_0_0_1px_rgba(251,146,60,0.08)]",
  blue: "border-blue-400/30 bg-blue-400/10 text-blue-100 shadow-[0_0_0_1px_rgba(96,165,250,0.08)]"
};

const accentSwatchClassMap: Record<AccentColor, string> = {
  lime: "bg-lime-400",
  cyan: "bg-cyan-400",
  violet: "bg-violet-400",
  amber: "bg-amber-400",
  rose: "bg-rose-400",
  orange: "bg-orange-400",
  blue: "bg-blue-400"
};

const labelClassMap: Record<AccentColor, string> = {
  lime: "border-lime-300/35 bg-lime-400/12 text-lime-100",
  cyan: "border-cyan-300/35 bg-cyan-400/12 text-cyan-100",
  violet: "border-violet-300/35 bg-violet-400/12 text-violet-100",
  amber: "border-amber-300/35 bg-amber-400/12 text-amber-100",
  rose: "border-rose-300/35 bg-rose-400/12 text-rose-100",
  orange: "border-orange-300/35 bg-orange-400/12 text-orange-100",
  blue: "border-blue-300/35 bg-blue-400/12 text-blue-100"
};

const accentLineClassMap: Record<AccentColor, string> = {
  lime: "from-lime-300/90 via-lime-400/70 to-lime-500/20",
  cyan: "from-cyan-300/90 via-cyan-400/70 to-cyan-500/20",
  violet: "from-violet-300/90 via-violet-400/70 to-violet-500/20",
  amber: "from-amber-300/90 via-amber-400/70 to-amber-500/20",
  rose: "from-rose-300/90 via-rose-400/70 to-rose-500/20",
  orange: "from-orange-300/90 via-orange-400/70 to-orange-500/20",
  blue: "from-blue-300/90 via-blue-400/70 to-blue-500/20"
};

const avatarClassMap: Record<AccentColor, string> = {
  lime: "border-lime-300/35 bg-lime-400/15 text-lime-100",
  cyan: "border-cyan-300/35 bg-cyan-400/15 text-cyan-100",
  violet: "border-violet-300/35 bg-violet-400/15 text-violet-100",
  amber: "border-amber-300/35 bg-amber-400/15 text-amber-100",
  rose: "border-rose-300/35 bg-rose-400/15 text-rose-100",
  orange: "border-orange-300/35 bg-orange-400/15 text-orange-100",
  blue: "border-blue-300/35 bg-blue-400/15 text-blue-100"
};

export function getAccentShellClass(color: string) {
  return accentShellClassMap[(color as AccentColor) ?? "lime"] ?? accentShellClassMap.lime;
}

export function getAccentLineClass(color: string) {
  return accentLineClassMap[(color as AccentColor) ?? "lime"] ?? accentLineClassMap.lime;
}

export function getLabelClass(color: string) {
  return labelClassMap[(color as AccentColor) ?? "lime"] ?? labelClassMap.lime;
}

export function getAccentSwatchClass(color: string) {
  return accentSwatchClassMap[(color as AccentColor) ?? "lime"] ?? accentSwatchClassMap.lime;
}

export function getAvatarClass(color: string) {
  return avatarClassMap[(color as AccentColor) ?? "lime"] ?? avatarClassMap.lime;
}

export function formatDueDate(value: string | null) {
  if (!value) {
    return null;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function getDueDateTone(value: string | null) {
  if (!value) {
    return "border-frame bg-canvas/70 text-ink-muted";
  }

  const today = new Date();
  const todayOnly = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const dueOnly = Date.parse(`${value}T00:00:00.000Z`);
  const dayDelta = Math.round((dueOnly - todayOnly) / 86_400_000);

  if (dayDelta < 0) {
    return "border-rose-400/30 bg-rose-500/10 text-rose-100";
  }

  if (dayDelta <= 2) {
    return "border-amber-400/30 bg-amber-500/10 text-amber-100";
  }

  return "border-cyan-400/30 bg-cyan-500/10 text-cyan-100";
}

export function initialsForName(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0]?.toUpperCase() ?? "")
    .join("");
}
