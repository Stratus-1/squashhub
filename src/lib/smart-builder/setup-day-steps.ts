/** Court allocation is deferred to Manage only where that page is available. */
export function setupDaySteps(managedCourts: boolean): Array<"Dates" | "Courts"> {
  return managedCourts ? ["Dates"] : ["Dates", "Courts"];
}