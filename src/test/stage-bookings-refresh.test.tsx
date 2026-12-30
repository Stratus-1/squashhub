import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ conflicts: vi.fn(), bookings: vi.fn() }));
vi.mock("@/lib/smart-builder/stage-bookings", async (original) => ({
  ...await original<typeof import("@/lib/smart-builder/stage-bookings")>(),
  findConflicts: mocks.conflicts, loadPlanBookings: mocks.bookings,
}));
import { StageCourtBookings } from "@/components/smart-builder/StageCourtBookings";
afterEach(cleanup);
it("an old overlap response cannot replace the refreshed schedule after an edit", async () => {
  let resolveOld!: (value: any[]) => void;
  mocks.bookings.mockResolvedValue([]);
  mocks.conflicts.mockImplementation((_club, slots) => slots[0].stageId === "old" ? new Promise((resolve) => { resolveOld = resolve; }) : Promise.resolve([]));
  const stage = { id: "old", name: "Old schedule", mode: "scheduled", date: "2027-01-12", from: "18:00", to: "20:30", courtIds: ["13"] };
  const props = { clubId: "c", planId: "p", label: "Champs", courtName: () => "Court 2" };
  const view = render(<StageCourtBookings {...props} stages={[stage]} />);
  await waitFor(() => expect(resolveOld).toBeTypeOf("function"));
  view.rerender(<StageCourtBookings {...props} stages={[{ ...stage, id: "new", name: "New schedule", from: "19:00" }]} />);
  await waitFor(() => expect(mocks.conflicts).toHaveBeenCalledTimes(2));
  await act(async () => resolveOld([{ externalId: "sbs:p:new:13", reason: "obsolete overlap" }]));
  expect(screen.queryByText(/obsolete overlap/)).not.toBeInTheDocument();
  expect(screen.getByText(/New schedule/)).toBeVisible();
  expect(screen.getByText("Planned")).toBeVisible();
});