import { describe, expect, it } from "vitest";
import {
  isTournamentEntryNotification,
  messageWithoutEntryLink,
  notificationEntryLink,
} from "@/lib/notification-actions";

const INVITE_MESSAGE = [
  "Hi Willem,",
  "",
  "You are invited to enter Riverside UI at Riverside Squash Club.",
  "",
  "Categories in this tournament are: Mens A 2 · Singles, Open A 2 · Singles.",
  "",
  "Enter here: https://riverside.squashhub.co.za/i/70b9d5354a844a6f8439306b11b38400513e1a577d7646edbe711a2c6155d433",
  "",
  "Entries close: Fri, 25 Dec",
  "",
  "Championship dates: from Fri, 25 Dec, running until the last planned stage",
].join("\n");

describe("tournament entry invitations in the notification pop-up", () => {
  it("reads the entry link the invitation carries", () => {
    expect(notificationEntryLink(INVITE_MESSAGE)).toBe(
      "https://riverside.squashhub.co.za/i/70b9d5354a844a6f8439306b11b38400513e1a577d7646edbe711a2c6155d433",
    );
    expect(isTournamentEntryNotification({ message: INVITE_MESSAGE })).toBe(true);
  });

  it("drops the untappable entry-link line but keeps the rest of the invitation", () => {
    const shown = messageWithoutEntryLink(INVITE_MESSAGE);

    expect(shown).not.toContain("https://");
    expect(shown).toContain("You are invited to enter Riverside UI at Riverside Squash Club.");
    expect(shown).toContain("Categories in this tournament are: Mens A 2 · Singles, Open A 2 · Singles.");
    expect(shown).toContain("Entries close: Fri, 25 Dec");
    expect(shown).toContain("Championship dates: from Fri, 25 Dec");
    expect(shown).not.toContain("\n\n\n");
  });

  it("leaves a message with no entry link exactly as it is", () => {
    const fixtureChange = "Fixture line-up changed for Round 2.\nPlease check your new start time.";

    expect(notificationEntryLink(fixtureChange)).toBeNull();
    expect(isTournamentEntryNotification({ message: fixtureChange })).toBe(false);
    expect(messageWithoutEntryLink(fixtureChange)).toBe(fixtureChange);
  });

  it("does not treat a bare link, or a link on a line with other words, as an entry invitation", () => {
    expect(notificationEntryLink("See https://riverside.squashhub.co.za/club-champs/abc for details.")).toBeNull();
    expect(notificationEntryLink("Enter here: https://riverside.squashhub.co.za/i/abc\nor call the office")).toBe(
      "https://riverside.squashhub.co.za/i/abc",
    );
  });
});
