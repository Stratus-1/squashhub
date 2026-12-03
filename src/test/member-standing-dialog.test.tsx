import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberStandingDialog } from "@/components/club-admin/MemberStandingDialog";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  onClose: vi.fn(),
  onDone: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { name: "Uitsig Squash Club", wording: undefined } }),
}));
vi.mock("@/hooks/use-club-permissions", () => ({ useHasPermission: () => true }));
vi.mock("@/hooks/use-constitution-summary", () => ({
  useClubConstitution: () => ({ data: null, isLoading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke } },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("open-ended member suspension", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.invoke.mockResolvedValue({ data: { ok: true, email: "skipped" }, error: null });
  });

  it("allows a blank end date and saves it as null", async () => {
    render(
      <MemberStandingDialog
        memberId="member-1"
        memberName="Test Member"
        hasEmail={false}
        clubId="club-1"
        target="suspended"
        onClose={mocks.onClose}
        onDone={mocks.onDone}
      />,
    );

    expect(screen.getByLabelText("Suspended until (optional)")).toHaveValue("");
    expect(screen.getByText(/Leave empty — the suspension stays active until the issue is resolved/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Reason (included in the letter)"), {
      target: { value: "Until the disciplinary matter is resolved" },
    });
    const save = screen.getByRole("button", { name: "Suspend member" });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.invoke).toHaveBeenCalledWith("set-member-standing", {
      body: expect.objectContaining({
        member_id: "member-1",
        status: "suspended",
        until: null,
        send_email: false,
      }),
    });
    expect(mocks.onDone).toHaveBeenCalledTimes(1);
  });
});
