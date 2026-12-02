/** Court allocation is deferred to Manage only where that page is available. */
export function setupDaySteps(managedCourts: boolean): Array<"Dates" | "Courts"> {
  return managedCourts ? [] : ["Dates", "Courts"];
}

/** Invitation dates are metadata, not a command to add or move playing days. */
export function tournamentDateRange(answers: { periodStart?: string; periodEnd?: string; days?: Array<{ date: string }> }) {
  const dates = (answers.days ?? []).map((d) => d.date).filter(Boolean).sort();
  return { start: answers.periodStart || dates[0] || "", end: answers.periodEnd || dates[dates.length - 1] || "" };
}

export function dateRangeValid(start?: string, end?: string) {
  return !start || !end || end >= start;
}