export function formatPerformanceHours(
  value: number | string | null | undefined,
  aliases?: {
    hours_completed?: number | string | null;
    logged_hours?: number | string | null;
    total_logged_hours?: number | string | null;
  },
): string {
  const candidates = [
    value,
    aliases?.hours_completed,
    aliases?.logged_hours,
    aliases?.total_logged_hours,
  ];
  const hours = candidates
    .map(candidate => Number(candidate ?? Number.NaN))
    .find(candidate => Number.isFinite(candidate));
  return `${Math.max(0, hours ?? 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} hrs`;
}
