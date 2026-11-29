import { describe, expect, it } from "vitest";
import { shouldPromptRatingRedo } from "./active-ladder";

describe("rating review after ladder grouping changes", () => {
  it("prompts when separate ladders are mixed successfully", () => {
    expect(shouldPromptRatingRedo(false, true, true)).toBe(true);
  });
  it("prompts when a mixed ladder is separated successfully", () => {
    expect(shouldPromptRatingRedo(true, false, true)).toBe(true);
  });
  it("does not prompt for unchanged grouping", () => {
    expect(shouldPromptRatingRedo(true, true, true)).toBe(false);
    expect(shouldPromptRatingRedo(false, false, true)).toBe(false);
  });
  it("does not prompt when either change fails to save", () => {
    expect(shouldPromptRatingRedo(false, true, false)).toBe(false);
    expect(shouldPromptRatingRedo(true, false, false)).toBe(false);
  });
});