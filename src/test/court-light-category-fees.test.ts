import { describe, expect, it } from "vitest";
import { canonicalLightFeeSplit, lightSessionCharges } from "../../supabase/functions/court-lights/light-fees";
import { memberLightFeePerHour, rulesForCategory, emptyRule } from "@/lib/bookings/category-rules";

const club = { light_fee_per_hour: 42, uses_gobook: false };

describe("light fees per membership type", () => {
  it("keeps the club's existing hourly amount for peak and normal hours until a type differs", () => {
    expect(rulesForCategory(club, emptyRule("premium"))).toMatchObject({
      peak_light_fee_per_hour: 42,
      normal_light_fee_per_hour: 42,
    });
    expect(memberLightFeePerHour(null, club, true)).toBe(42);
    expect(memberLightFeePerHour(null, club, false)).toBe(42);
  });

  it("allows different peak and normal rates for a temporary membership type", () => {
    const temporary = { ...emptyRule("temporary"), peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25 };
    expect(rulesForCategory(club, temporary).peak_light_fee_per_hour).toBe(60);
    expect(rulesForCategory(club, temporary).normal_light_fee_per_hour).toBe(25);
    expect(memberLightFeePerHour({ peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25 }, club, true)).toBe(60);
    expect(memberLightFeePerHour({ peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25 }, club, false)).toBe(25);
  });

  it("a GoBook club ignores category rates and keeps the club standard", () => {
    const temporary = { ...emptyRule("temporary"), peak_light_fee_per_hour: 60, normal_light_fee_per_hour: 25 };
    expect(rulesForCategory({ ...club, uses_gobook: true }, temporary)).toMatchObject({
      peak_light_fee_per_hour: 42,
      normal_light_fee_per_hour: 42,
    });
  });
});

describe("shared light charges use each player's own rate", () => {
  it("charges Premium and Temporary separately for half of a 60-minute game", () => {
    expect(lightSessionCharges({
      durationMinutes: 60,
      bookerFeePerHour: 40,
      opponentFeePerHour: 10,
      feeSplit: "shared",
      hasOpponent: true,
    })).toEqual({ booker: 20, opponent: 5, total: 25 });
  });

  it("rounds each player's own half independently for a 45-minute game", () => {
    expect(lightSessionCharges({
      durationMinutes: 45,
      bookerFeePerHour: 42,
      opponentFeePerHour: 12,
      feeSplit: "shared",
      hasOpponent: true,
    })).toEqual({ booker: 15.75, opponent: 4.5, total: 20.25 });
  });

  it("allows a free booker to share with a paid opponent", () => {
    expect(lightSessionCharges({
      durationMinutes: 60,
      bookerFeePerHour: 0,
      opponentFeePerHour: 30,
      feeSplit: "shared",
      hasOpponent: true,
    })).toEqual({ booker: 0, opponent: 15, total: 15 });
  });

  it("charges only the booker at his own rate when the game is not shared", () => {
    expect(lightSessionCharges({
      durationMinutes: 60,
      bookerFeePerHour: 40,
      opponentFeePerHour: 10,
      feeSplit: "booker",
      hasOpponent: true,
    })).toEqual({ booker: 40, opponent: 0, total: 40 });
  });

  it("an older session without an opponent rate keeps its original equal split", () => {
    expect(lightSessionCharges({
      durationMinutes: 60,
      bookerFeePerHour: 40,
      opponentFeePerHour: null,
      feeSplit: "shared",
      hasOpponent: true,
    })).toEqual({ booker: 20, opponent: 20, total: 40 });
  });
});

describe("bookings saved with the older 'split' value settle as shared", () => {
  it("reads 'split' and 'shared' as shared, and leaves every other saved choice alone", () => {
    expect(["split", "shared", "booker", "attendees", null, undefined].map(canonicalLightFeeSplit))
      .toEqual(["shared", "shared", "booker", "attendees", "booker", "booker"]);
  });

  it("charges each player half at his own rate for a legacy 'split' booking with an opponent", () => {
    expect(lightSessionCharges({
      durationMinutes: 60, bookerFeePerHour: 40, opponentFeePerHour: 10, feeSplit: "split", hasOpponent: true,
    })).toEqual({ booker: 20, opponent: 5, total: 25 });
  });

  it("charges the booker alone when a legacy 'split' booking has no opponent member", () => {
    expect(lightSessionCharges({
      durationMinutes: 60, bookerFeePerHour: 40, opponentFeePerHour: 10, feeSplit: "split", hasOpponent: false,
    })).toEqual({ booker: 40, opponent: 0, total: 40 });
  });
});
