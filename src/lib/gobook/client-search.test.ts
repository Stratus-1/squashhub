import { describe, it, expect } from "vitest";
import { confidentMatch, sharesNameWord, goBookMembershipNumber, goBookSearchParameter, goBookSearchTerms, rankCandidates, surnameTerms } from "./client-search";

const c = (clientId: number, firstName: string, lastName: string, emailMatch = false) => ({ clientId, firstName, lastName, isActive: true, emailMatch });

describe("GoBook client search", () => {
  it("ignores Snr/Jnr and tries each part of a double surname", () => {
    expect(surnameTerms("Richard Rilanco - Coetsee Snr")).toEqual(["Coetsee", "Rilanco"]);
    expect(surnameTerms("Rico Rilanco - Coetsee Jnr")).toEqual(["Coetsee", "Rilanco"]);
  });

  it("keeps Afrikaans surname particles together", () => {
    expect(surnameTerms("Anja van der Merwe")[0]).toBe("van der Merwe");
  });

  it("searches by email first when no membership number is available", () => {
    expect(goBookSearchTerms("Barend Lourens", "barend@x.co.za")).toEqual(["barend@x.co.za", "Lourens"]);
    expect(goBookSearchTerms("Barend Lourens", "")).toEqual(["Lourens"]);
  });

  it("uses the numeric part of a prefixed club membership number", () => {
    expect(goBookMembershipNumber("DSC12426")).toBe("12426");
    expect(goBookSearchTerms("Albert Van Zyl", "albert@example.com", "DSC12426")).toEqual([
      "12426", "albert@example.com", "Van Zyl", "Zyl",
    ]);
    expect(goBookSearchParameter("12426")).toBe("membershipNumber");
  });

  it("never derives a GoBook number from an internal visitor marker", () => {
    expect(goBookMembershipNumber("visitor:d4fc4ed4-ff3f-4280-91dc-8d00636186bd")).toBe("");
    expect(goBookSearchTerms("Cameron Garvey", "", "visitor:d4fc4ed4-ff3f-4280-91dc-8d00636186bd")).toEqual(["Garvey"]);
  });

  it("links Richard Rilanco-Coetsee Snr to Richard Coetsee found by his email", () => {
    const list = [c(11827, "Johan", "Coetsee"), c(4249, "Richard", "Coetsee", true), c(4945, "RICO", "COETSEE")];
    expect(rankCandidates("Richard Rilanco - Coetsee Snr", list)[0].clientId).toBe(4249);
    expect(confidentMatch("Richard Rilanco - Coetsee Snr", list)?.clientId).toBe(4249);
  });

  it("never auto-links when two GoBook accounts share the same email and name", () => {
    const list = [c(4437, "Barend", "Lourens", true), c(5212, "Barend", "Lourens ", true)];
    expect(confidentMatch("Barend Lourens", list)).toBeNull();
  });

  it("does not link on surname alone", () => {
    expect(confidentMatch("Rico Rilanco - Coetsee Jnr", [c(4249, "Richard", "Coetsee")])).toBeNull();
  });

  it("links a GoBook record captured surname-first when the email matches", () => {
    const list = [c(27885, "Marais", "Melinda", true), c(1464, "Jaco", "Marais")];
    expect(confidentMatch("Melinda Marais", list)?.clientId).toBe(27885);
  });

  it("accepts a short first name with the same email (Steve / Steven)", () => {
    const list = [c(10203, "steven", "hulme", true), c(274, "STEVEN", "HULME"), c(9898, "Steven", "Hulme")];
    expect(confidentMatch("Steve Hulme (Snr)", list)?.clientId).toBe(10203);
  });

  it("does not treat a different family member on the same email as a match", () => {
    expect(confidentMatch("Ulrich Strydom", [c(20820, "Andreas", "Strydom", true)])).toBeNull();
    expect(confidentMatch("Rico Rilanco - Coetsee Jnr", [c(4249, "Richard", "Coetsee", true)])).toBeNull();
  });

  it("links one active membership-number match even when GoBook names are reversed", () => {
    const list = [{ ...c(7687, "Van Zyl", "Albert"), membershipMatch: true }];
    expect(confidentMatch("Albert Van Zyl", list)?.clientId).toBe(7687);
  });

  it("requires a manual choice when a membership number returns two active accounts", () => {
    const list = [
      { ...c(7687, "Van Zyl", "Albert"), membershipMatch: true },
      { ...c(7688, "Albert", "Van Zyl"), membershipMatch: true },
    ];
    expect(confidentMatch("Albert Van Zyl", list)).toBeNull();
  });

  it("prefers the unique membership-number account over a different exact-name account", () => {
    const list = [
      { ...c(7687, "Van Zyl", "Albert"), membershipMatch: true },
      c(9999, "Albert", "Van Zyl"),
    ];
    expect(confidentMatch("Albert Van Zyl", list)?.clientId).toBe(7687);
  });
  it("never links a member number that belongs to somebody with a different name", () => {
    // SquashHub gave Michelle Arpin 3894; in Court Manager 3894 is Christian Reeve.
    expect(confidentMatch("Michelle Arpin", [{ ...c(28013, "Christian", "Reeve"), membershipMatch: true }])).toBeNull();
    // An event account that happens to hold the same number as a junior.
    expect(confidentMatch("Catelin Robson", [{ ...c(12, "", "Winter League 2026"), membershipMatch: true }])).toBeNull();
  });

  it("falls back to the exact-name account when the number points at somebody else", () => {
    const list = [{ ...c(28013, "Christian", "Reeve"), membershipMatch: true }, c(555, "Michelle", "Arpin")];
    expect(confidentMatch("Michelle Arpin", list)?.clientId).toBe(555);
  });

  it("treats names as shared in either order and ignores particles", () => {
    expect(sharesNameWord("Albert Van Zyl", "Van Zyl", "Albert")).toBe(true);
    expect(sharesNameWord("Pieter van Wyk", "Johan", "van Zyl")).toBe(false);
    expect(sharesNameWord("Dané Coetzee", "Dane'", "Coetzee")).toBe(true);
  });
});
