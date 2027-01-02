/**
 * Whole calendar days from `from` to `to`, both `YYYY-MM-DD`. UTC arithmetic on
 * purpose: neither string carries a zone, so a local-time difference would be
 * off by one either side of a DST change.
 */
export function daysBetweenYMD(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000,
  );
}
