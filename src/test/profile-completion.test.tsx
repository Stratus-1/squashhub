import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberHomeNotices, MoreHomeNotices } from "@/components/MemberHomeNotices";
import { ProfileCompletionMeter } from "@/components/ProfileCompletionMeter";

const db = vi.hoisted(() => ({ member: {} as Record<string, unknown>, club: {} as Record<string, unknown> }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: null }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: { club: db.club } }), useMyClubMember: () => ({ data: db.member }) }));

const login = { name: "Sam Example", phone: null as string | null };
const complete = { id: "m", name: "Sam Example", phone: "+27821234567", gender: "Men" };
const onAction = vi.fn();
const home = (member: object, profile = login) => {
  db.member = member as Record<string, unknown>;
  return render(
    <MemoryRouter><MemberHomeNotices memberId="m">
      <section data-testid="top"><ProfileCompletionMeter notice profile={profile} onAction={onAction} /></section>
      <MoreHomeNotices />
    </MemberHomeNotices></MemoryRouter>);
};
const top = () => screen.getByTestId("top").textContent;

describe("The reminder to complete your profile", () => {
  beforeEach(() => { localStorage.clear(); db.club = {}; onAction.mockClear(); });

  it("is gone once the form is filled in, although the login's own record has no phone number", () => {
    home(complete);
    expect(screen.queryByTestId("home-notice")).toBeNull();
  });

  it("does not ask for what is optional, or what only the club can fill in", () => {
    home({ ...complete, address: null, id_number: null, club_member_number: null, fee_category_id: null });
    expect(screen.queryByTestId("home-notice")).toBeNull();
  });

  it("says what is missing, and opens the form", () => {
    home({ ...complete, phone: " ", gender: null });
    expect(top()).toContain("Missing: mobile number, gender group");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onAction).toHaveBeenCalledWith("edit");
  });

  it("asks for a real name", () => {
    home({ ...complete, name: "New Player" });
    expect(top()).toContain("Missing: your name");
  });

  it("stays hidden when the app opens again, until something else is missing", () => {
    const first = home({ ...complete, gender: null });
    fireEvent.click(screen.getByRole("button", { name: "Hide: Complete your profile" }));
    expect(top()).toBe("");
    first.unmount();
    const second = home({ ...complete, gender: null });
    expect(top()).toBe("");
    expect(screen.getByText("1 more notice")).toBeInTheDocument();
    second.unmount();
    home({ ...complete, gender: null, phone: null });
    expect(top()).toContain("Complete your profile");
  });

  it("asks for face enrolment last, and only where the club requires it", () => {
    db.club = { face_enrolment_required: true };
    const first = home({ ...complete, gender: null });
    expect(top()).toContain("Complete your profile");
    first.unmount();
    const second = home(complete);
    fireEvent.click(screen.getByRole("button", { name: "Enrol" }));
    expect(onAction).toHaveBeenCalledWith("face");
    second.unmount();
    home({ ...complete, avatar_url: "face.jpg" });
    expect(screen.queryByTestId("home-notice")).toBeNull();
  });
});
