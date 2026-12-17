import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { EventGuestPlayer } from "@/components/EventGuests";

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: [
      { member_id: "martin-banda", name: "Martin Banda", club_name: "Pretoria Country Club" },
      { member_id: "martin-rolfe", name: "Martin Rolfe", club_name: "Glenwood" },
    ],
    isFetching: false,
    error: null,
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } },
}));
vi.mock("@/hooks/use-currency", () => ({
  useClubCurrency: () => ({ format: (value: number) => `R${value.toFixed(2)}` }),
}));

const { EventGuestPicker } = await import("@/components/EventGuests");

const martinRolfe: EventGuestPlayer = { memberId: "martin-rolfe", name: "Martin Rolfe", clubName: "Glenwood", guestId: "saved-guest" };

function SelectionHarness() {
  const [guests, setGuests] = useState<EventGuestPlayer[]>([]);
  return <EventGuestPicker clubId="host-club" guests={guests} onChange={setGuests} />;
}

describe("EventGuestPicker", () => {
  it("keeps saved visiting players listed and selected when search is switched off", () => {
    const onChange = vi.fn();
    render(<EventGuestPicker clubId="host-club" guests={[martinRolfe]} onChange={onChange} />);

    const toggle = screen.getByRole("switch", { name: "Include players from other clubs" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Search players from other clubs" })).toBeTruthy();

    fireEvent.click(toggle);

    expect(onChange).not.toHaveBeenCalled();
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("textbox", { name: "Search players from other clubs" })).toBeNull();
    expect(screen.getByTestId("event-guest-selected-list").textContent).toContain("Martin Rolfe");
    expect(screen.getByTestId("event-guest-selected-list").textContent).toContain("Glenwood");
  });

  it("keeps search on while several players are added one after another", async () => {
    render(<SelectionHarness />);
    const toggle = screen.getByRole("switch", { name: "Include players from other clubs" });
    fireEvent.click(toggle);

    const search = screen.getByRole("textbox", { name: "Search players from other clubs" });
    fireEvent.change(search, { target: { value: "Martin Banda" } });
    fireEvent.click(await screen.findByRole("button", { name: /Martin Banda – Pretoria Country Club/ }));
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.change(search, { target: { value: "Martin Rolfe" } });
    fireEvent.click(await screen.findByRole("button", { name: /Martin Rolfe – Glenwood/ }));

    const selected = screen.getByTestId("event-guest-selected-list").textContent || "";
    expect(selected).toContain("Visiting players (2)");
    expect(selected).toContain("Martin Banda");
    expect(selected).toContain("Pretoria Country Club");
    expect(selected).toContain("Martin Rolfe");
    expect(selected).toContain("Glenwood");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("lists visitor-type members already invited through the host club member list", () => {
    const onChange = vi.fn();
    const onRemoveInvitedMember = vi.fn();
    render(
      <EventGuestPicker
        clubId="host-club"
        guests={[martinRolfe]}
        invitedMemberGuests={[{ memberId: "martin-banda", name: "Martin Banda", clubName: "Pretoria Country Club" }]}
        onChange={onChange}
        onRemoveInvitedMember={onRemoveInvitedMember}
      />,
    );

    expect(screen.getByRole("switch", { name: "Include players from other clubs" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("event-guest-selected-list").textContent).toContain("Visiting players (2)");
    expect(screen.getByTestId("event-guest-selected-list").textContent).toContain("Martin Banda");
    expect(screen.getByTestId("event-guest-selected-list").textContent).toContain("Pretoria Country Club");
    fireEvent.click(screen.getByRole("button", { name: "Remove Martin Banda" }));
    expect(onRemoveInvitedMember).toHaveBeenCalledWith("martin-banda");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("EventGuestPicker: visitors not on SquashHub and who pays", () => {
  it("adds a typed-in visitor only once a name and a cell number or email are given", () => {
    const onChange = vi.fn();
    render(<EventGuestPicker clubId="host-club" guests={[martinRolfe]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a visitor who is not on SquashHub" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Visitor's name" }), { target: { value: "Anna Botha" } });
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Please give a cell number or an email address")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Visitor's cell number" }), { target: { value: "082 555 1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Add visitor" }));
    const next = onChange.mock.calls[0][0] as EventGuestPlayer[];
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ name: "Anna Botha", clubName: "Visitor", contact: { phone: "082 555 1234", email: "" } });
  });

  it("lets the organiser choose an invited player to pay a visiting player's light fees", () => {
    const onChange = vi.fn();
    render(<EventGuestPicker clubId="host-club" guests={[martinRolfe]} payerOptions={[{ memberId: "piet", name: "Piet Botha" }]} onChange={onChange} />);
    const select = screen.getByRole("combobox", { name: "Who pays the light fees for Martin Rolfe" }) as HTMLSelectElement;
    expect(select.value).toBe("");
    fireEvent.change(select, { target: { value: "piet" } });
    expect(onChange.mock.calls[0][0][0]).toMatchObject({ memberId: "martin-rolfe", paidByMemberId: "piet", paidByName: "Piet Botha" });
  });
});
