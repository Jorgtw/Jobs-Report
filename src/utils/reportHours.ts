/** Work-report hours use clock times, independent of the browser timezone. */
export function calculateReportHours(startTime: string, endTime: string, breakHours: number, manualTotal?: number): number {
  if (manualTotal !== undefined && manualTotal !== null) return Number(manualTotal);

  const toMinutes = (time: string): number | undefined => {
    const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(time);
    if (!match || Number(match[1]) > 23) return undefined;
    return Number(match[1]) * 60 + Number(match[2]) + Number(match[3] || 0) / 60;
  };
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start === undefined || end === undefined) return 0;

  // An end time earlier than the start indicates a shift crossing midnight.
  const elapsedMinutes = end < start ? end + 24 * 60 - start : end - start;
  const pause = Math.max(0, Number(breakHours) || 0);
  return Number(Math.max(0, elapsedMinutes / 60 - pause).toFixed(2));
}
