import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberFreeLightsControl } from "@/components/club-admin/FreeLightsControls";
const state = vi.hoisted(() => ({ limit: null as number | null, save: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/hooks/use-free-lights", () => ({
  useFreeLightsMember: () => ({ data: { applies: true, effective: true, override: true, by_category: false, can_edit: true, yearly_limit: state.limit, used: 0, remaining: state.limit } }),
  useSaveFreeLightsMember: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSaveFreeLightsLimit: () => ({ mutateAsync: state.save, isPending: false }),
  useFreeLightsSuperAdmin: () => false,
  freeLightsReason: () => "Given by the club",
}));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (n: number) => `R${n.toFixed(2)}` }) }));
afterEach(() => { cleanup(); state.limit = null; state.save.mockClear(); });
describe("member free-light limit changes", () => {
  it("saves blank as unlimited, not zero", async () => {
    state.limit = 100;
    render(<MemberFreeLightsControl memberId="member" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit limit" }));
    fireEvent.change(screen.getByLabelText("Yearly free-light limit"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(null));
  });
  it("saves an explicit zero as zero", async () => {
    render(<MemberFreeLightsControl memberId="member" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit limit" }));
    fireEvent.change(screen.getByLabelText("Yearly free-light limit"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(0));
  });
  it("never saves a negative allowance", () => {
    render(<MemberFreeLightsControl memberId="member" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit limit" }));
    fireEvent.change(screen.getByLabelText("Yearly free-light limit"), { target: { value: "-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    expect(state.save).not.toHaveBeenCalled();
  });
});
