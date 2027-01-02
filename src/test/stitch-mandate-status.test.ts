import { describe, expect, it } from "vitest";
import { mapStitchMandateStatus } from "../../supabase/functions/_shared/stitch-mandate-status";

// The app only learns that a monthly payment has stopped by reading Stitch's
// own status. Two failure states mean opposite things, so getting them mixed up
// either kills a payment Stitch is still retrying, or leaves a dead one showing
// as active forever.
describe("Stitch recurring arrangement status mapping", () => {
  it("treats a permanent failure as no longer collecting", () => {
    expect(mapStitchMandateStatus("FAILED")).toBe("failed");
  });

  it("keeps the arrangement alive when Stitch says it will retry itself", () => {
    expect(mapStitchMandateStatus("FAILED_AND_WILL_RETRY")).toBe("active");
  });

  it("does not read UNAUTHORISED as AUTHORISED", () => {
    expect(mapStitchMandateStatus("UNAUTHORISED")).toBe("pending");
  });

  it("maps a completed authorisation to active and a cancellation to cancelled", () => {
    expect(mapStitchMandateStatus("AUTHORISED")).toBe("active");
    expect(mapStitchMandateStatus("CANCELLED")).toBe("cancelled");
  });

  it("leaves an unknown status alone instead of guessing", () => {
    expect(mapStitchMandateStatus("SOMETHING_NEW")).toBeNull();
  });
});
