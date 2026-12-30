import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ViewingAsRow } from "@/components/ViewingAsBanner";

const me = vi.hoisted(() => ({ isViewingAs: true, activeMember: { name: "Kim Example" }, resetToSelf: vi.fn() }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => me }));
beforeEach(() => { me.isViewingAs = true; });

it("says who the page is for, and brings the person back to themselves", () => {
  render(<ViewingAsRow />);
  expect(screen.getByRole("status")).toHaveTextContent("Viewing as Kim Example");
  fireEvent.click(screen.getByRole("button", { name: "Back to me" }));
  expect(me.resetToSelf).toHaveBeenCalled();
});

it("shows nothing on your own pages", () => {
  me.isViewingAs = false;
  expect(render(<ViewingAsRow />).container).toBeEmptyDOMElement();
});
