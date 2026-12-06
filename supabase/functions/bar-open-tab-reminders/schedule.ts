// When an automatic open-tab reminder is due. Pure, shared with the tests.
// First reminder: the day after the tab was opened (the caller only passes
// tabs opened before today). Then every `everyDays` days, at most `max` times.
export type ReminderRule = { sendHour: number; everyDays: number; max: number };

const dayNumber = (isoDate: string) => Math.round(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);

/** The hourly run sends in the chosen hour, or the hour after if that run was missed. */
export function isSendHour(hourNow: number, sendHour: number): boolean {
  return hourNow === sendHour || hourNow === sendHour + 1;
}

/** `sentDates` = dates (YYYY-MM-DD) on which this tab was already reminded on this channel. */
export function reminderDue(today: string, rule: ReminderRule, sentDates: string[]): boolean {
  if (sentDates.length >= rule.max) return false;
  if (sentDates.length === 0) return true;
  const last = sentDates.reduce((a, b) => (a > b ? a : b));
  return dayNumber(today) - dayNumber(last) >= rule.everyDays;
}
