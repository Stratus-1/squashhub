import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PyramidLadder, type PyramidEntry } from "@/components/ladder/PyramidLadder";

const entries: PyramidEntry[] = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: `p${n}`, position: n, name: `Player ${n}`, isMe: n === 5, challengeable: n === 2 || n === 3 }));

describe("PyramidLadder", () => {
  it("marks your own row, and the row you can challenge", () => {
    render(<PyramidLadder entries={entries} />);
    expect(within(screen.getByRole("group", { name: "Row 3" })).getByText("Your row")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Row 2" })).getAllByText("You can challenge")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /You can challenge/ }).map((b) => b.textContent)).toEqual(["2You can challengePlayer 2", "3You can challengePlayer 3"]);
  });

  it("keeps the real rows and positions while a filter hides players", () => {
    const onSelect = vi.fn();
    render(<PyramidLadder title="Men's Ladder" entries={entries.map((e) => ({ ...e, hidden: e.position !== 6 }))} onSelect={onSelect} />);
    const row = within(screen.getByRole("group", { name: "Men's Ladder, row 3" }));
    row.getByRole("button", { name: /Player 6/ }).click();
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ key: "p6" }));
    expect(screen.queryByRole("group", { name: /row 1/ })).toBeNull();
    expect(screen.getByText("(1)")).toBeTruthy();
  });
});
