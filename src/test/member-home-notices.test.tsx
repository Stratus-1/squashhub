import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { HomeNotice, MAX_HOME_NOTICES, MemberHomeNotices, MoreHomeNotices, useNoticeRoom } from "@/components/MemberHomeNotices";

const home = (ids: string[], memberId = "me") => (
  <MemoryRouter>
    <MemberHomeNotices key={memberId} memberId={memberId}>
      <section aria-label="Top">{ids.map((id) => <HomeNotice key={id} id={id} priority={Number(id)} title={`Notice ${id}`}><button>Answer {id}</button></HomeNotice>)}</section>
      <section aria-label="Below"><MoreHomeNotices /></section>
    </MemberHomeNotices>
  </MemoryRouter>
);
const titles = (region: string) => within(screen.getByRole("region", { name: region })).queryAllByTestId("home-notice").map((row) => row.querySelector("strong")!.textContent);
function GameRoom({ visible }: { visible: boolean }) { useNoticeRoom(visible); return null; }

describe("Notices at the top of the member Home", () => {
  beforeEach(() => localStorage.clear());

  it("shows the two most important and keeps the rest below the courts", () => {
    expect(MAX_HOME_NOTICES).toBe(2);
    render(home(["4", "1", "3", "2"]));
    expect(titles("Top").sort()).toEqual(["Notice 1", "Notice 2"]);
    expect(titles("Below").sort()).toEqual(["Notice 3", "Notice 4"]);
    expect(screen.getByText("2 more notices")).toBeInTheDocument();
  });

  it("hides with one tap, and nothing takes the space that was freed", () => {
    render(home(["1", "2", "3"]));
    fireEvent.click(screen.getByRole("button", { name: "Hide: Notice 1" }));
    expect(titles("Top")).toEqual(["Notice 2"]);
    fireEvent.click(screen.getByRole("button", { name: "Hide: Notice 2" }));
    expect(titles("Top")).toEqual([]);
    // Nothing is lost: each can still be read and answered.
    expect(titles("Below").sort()).toEqual(["Notice 1", "Notice 2", "Notice 3"]);
    expect(within(screen.getByRole("region", { name: "Below" })).getByText("Answer 1")).toBeInTheDocument();
  });

  it("remembers what each member hid, until the notice changes", () => {
    const first = render(home(["1", "2", "3"]));
    fireEvent.click(screen.getByRole("button", { name: "Hide: Notice 1" }));
    first.unmount();
    const { rerender } = render(home(["1", "2", "3"]));
    expect(titles("Top").sort()).toEqual(["Notice 2", "Notice 3"]);
    rerender(home(["1", "2", "3"], "child"));
    expect(titles("Top").sort()).toEqual(["Notice 1", "Notice 2"]);
  });

  it("opens longer text when tapped", () => {
    render(home(["1"]));
    const words = screen.getByRole("button", { name: "Notice 1" });
    expect(words).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(words);
    expect(words).toHaveAttribute("aria-expanded", "true");
  });

  it("counts a game as one notice and keeps its space free for the visit after it goes", () => {
    const view = (visible: boolean) => <MemoryRouter><MemberHomeNotices memberId="me"><GameRoom visible={visible} />
      <section aria-label="Top">{[1, 2].map((id) => <HomeNotice key={id} id={String(id)} priority={id} title={`Notice ${id}`} />)}</section>
      <section aria-label="Below"><MoreHomeNotices /></section>
    </MemberHomeNotices></MemoryRouter>;
    const { rerender } = render(view(true));
    expect(titles("Top")).toEqual(["Notice 1"]);
    expect(titles("Below")).toEqual(["Notice 2"]);
    rerender(view(false));
    expect(titles("Top")).toEqual(["Notice 1"]);
  });
});
