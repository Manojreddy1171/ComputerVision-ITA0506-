export function formatCurrency(amount: number | null | undefined, symbol = "₹"): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—";
  return `${symbol}${amount.toLocaleString("en-IN", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function getShelfColorTokens(statusColor: string) {
  switch (statusColor) {
    case "green":
      return {
        badge: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30",
        border: "border-emerald-300 hover:border-emerald-500 dark:border-emerald-800/80 dark:hover:border-emerald-600",
        dot: "bg-emerald-500",
        tint: "bg-emerald-50/40 dark:bg-emerald-950/20",
        hex: "#10B981",
      };
    case "amber":
      return {
        badge: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30",
        border: "border-amber-300 hover:border-amber-500 dark:border-amber-800/80 dark:hover:border-amber-600",
        dot: "bg-amber-500",
        tint: "bg-amber-50/40 dark:bg-amber-950/20",
        hex: "#F59E0B",
      };
    case "red":
      return {
        badge: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-500/30",
        border: "border-red-300 hover:border-red-500 dark:border-red-800/80 dark:hover:border-red-600",
        dot: "bg-red-500",
        tint: "bg-red-50/40 dark:bg-red-950/20",
        hex: "#EF4444",
      };
    case "purple":
      return {
        badge: "bg-purple-50 text-purple-700 ring-purple-600/20 dark:bg-purple-950/60 dark:text-purple-300 dark:ring-purple-500/30",
        border: "border-purple-300 hover:border-purple-500 dark:border-purple-800/80 dark:hover:border-purple-600",
        dot: "bg-purple-500",
        tint: "bg-purple-50/40 dark:bg-purple-950/20",
        hex: "#A855F7",
      };
    default:
      return {
        badge: "bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600/40",
        border: "border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600",
        dot: "bg-slate-400",
        tint: "bg-slate-50/50 dark:bg-slate-900/60",
        hex: "#94A3B8",
      };
  }
}
