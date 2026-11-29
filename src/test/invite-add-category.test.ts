import { describe, expect, it } from "vitest";
import {
  additionalInviteDivisions,
  mergedInviteDivisionSelection,
  type InvitePayload,
} from "@/lib/tournaments/invite-link";

const bernice: InvitePayload = {
  found: true,
  champ_id: "no-frills",
  status: "paid",
  confirmed_at: "2026-11-16T10:13:34Z",
  selected_divisions: [3],
  divisions: [
    { group_number: 2, label: "Ladies", match_type: "doubles" },
    { group_number: 3, label: "Mixed", match_type: "doubles" },
  ],
};

describe("adding a category to an existing invitation entry", () => {
  it("offers Bernice Ladies without offering her paid Mixed category again", () => {
    expect(additionalInviteDivisions(bernice).map((d) => d.group_number)).toEqual([2]);
  });

  it("keeps paid Mixed and adds Ladies in one save", () => {
    expect(mergedInviteDivisionSelection(bernice, [2])).toEqual([2, 3]);
  });

  it("ignores a category that is not eligible for this player", () => {
    expect(mergedInviteDivisionSelection(bernice, [2, 99])).toEqual([2, 3]);
  });

  it("does not offer additions after entries close", () => {
    expect(additionalInviteDivisions({ ...bernice, registration_closed: true })).toEqual([]);
  });

  it("does not offer additions to an organiser-managed entry", () => {
    expect(additionalInviteDivisions({ ...bernice, admin_entered: true })).toEqual([]);
  });

  it("does not offer additions for simultaneous single-category events", () => {
    expect(additionalInviteDivisions({ ...bernice, scoring_mode: "time_capped_points" })).toEqual([]);
  });
});
