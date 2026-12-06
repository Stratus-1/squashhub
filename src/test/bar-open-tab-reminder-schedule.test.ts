import { describe, expect, it } from "vitest";
import { isSendHour, reminderDue } from "../../supabase/functions/bar-open-tab-reminders/schedule";
import { openTabReminderText } from "@/lib/bar/open-tab-reminder";

const rule = { sendHour: 9, everyDays: 3, max: 3 };

describe("open tab reminder timing", () => {
  it("sends at the club's chosen hour, not at midnight", () => {
    expect(isSendHour(9, 9)).toBe(true);
    expect(isSendHour(10, 9)).toBe(true); // catch-up if the 09:00 run was missed
    expect(isSendHour(0, 9)).toBe(false);
    expect(isSendHour(8, 9)).toBe(false);
    expect(isSendHour(11, 9)).toBe(false);
  });

  it("first reminder the next day, then every three days", () => {
    expect(reminderDue("2026-12-07", rule, [])).toBe(true);
    expect(reminderDue("2026-12-08", rule, ["2026-12-07"])).toBe(false);
    expect(reminderDue("2026-12-09", rule, ["2026-12-07"])).toBe(false);
    expect(reminderDue("2026-12-10", rule, ["2026-12-07"])).toBe(true);
  });

  it("stops after the maximum number of reminders", () => {
    expect(reminderDue("2026-12-30", rule, ["2026-12-07", "2026-12-10", "2026-12-13"])).toBe(false);
    expect(reminderDue("2026-12-30", { ...rule, max: 5 }, ["2026-12-13", "2026-12-07", "2026-12-10"])).toBe(true);
  });

  it("own-WhatsApp wording names the person, club and amount", () => {
    expect(openTabReminderText({ name: "Hein Hoft", clubName: "Highveld Squash Club", openedAt: "2026-12-05T18:00:00+02:00", amount: "R80.00" }))
      .toBe("Hi Hein, your bar tab at Highveld Squash Club opened on 5 Dec is still open (R80.00). Please settle and close your tab as soon as possible. Thank you.");
  });
});
