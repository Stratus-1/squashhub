import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EndGameSheet } from "@/components/EndGameSheet";
import { isGameOn, isGameOver, lightsCost, type EndGameCost } from "@/lib/bookings/end-game";

const { rpc, invoke, success } = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/supabase-ext", () => ({ rpcExt: rpc }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/hooks/use-currency", () => ({ useClubCurrency: () => ({ format: (n: number) => `R${n.toFixed(2)}` }) }));
vi.mock("@/hooks/use-booking-arrival", () => ({ useBookingArrival: () => ({ checking: false, message: null, checkIn: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success, error: vi.fn(), getToasts: () => [] }, useSonner: () => ({}) }));

const open = (cost: Partial<EndGameCost>) => {
  rpc.mockImplementation(async (_: string, { _confirm }: { _confirm: boolean }) => ({ data: { ended: _confirm, ...cost }, error: null }));
  const close = vi.fn(), ended = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><EndGameSheet bookingId="b1" about="Today, 18:00, Court 1" players="you or Alex" close={close} ended={ended} /></QueryClientProvider>);
  return { close, ended };
};
const lights = () => ({ light_session_id: "l1", lights_since: new Date(Date.now() - 18 * 60_000).toISOString(), lights_per_hour: 40, may_switch_off: true });
const endButton = () => screen.getByRole("button", { name: "End game" });

describe("End game?", () => {
  beforeEach(() => { rpc.mockReset(); success.mockReset(); invoke.mockReset().mockResolvedValue({ data: { result: "terminated" }, error: null }); });

  it("shows the cost first, and only ends the game on the last tap", async () => {
    const { close, ended } = open(lights());
    expect(endButton()).toBeDisabled();
    expect(await screen.findByText("Lights, 18 min")).toBeVisible();
    expect(screen.getByText("R12.00")).toBeVisible();
    expect(screen.queryByText("Total")).toBeNull();
    expect(rpc.mock.calls.every(([, args]) => args._confirm === false)).toBe(true);
    fireEvent.click(endButton());
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(ended).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("end_booking_game", { _booking_id: "b1", _confirm: true });
    expect(invoke).toHaveBeenCalledWith("court-lights", { body: { action: "terminate", session_id: "l1" } });
    expect(success).toHaveBeenCalledWith("Game ended. The lights are off. R12.00 for 18 min.");
  });

  it("adds the club's penalty when nobody was seen at the club", async () => {
    open({ ...lights(), no_show: true, penalty: 50, penalty_is_mine: true });
    expect(await screen.findByText("We didn’t see you or Alex at the club.")).toBeVisible();
    expect(screen.getByText("Total").parentElement).toHaveTextContent("R62.00");
    expect(screen.getByRole("button", { name: "I’m here" })).toBeVisible();
  });

  it("leaves the partner's lights to the club's schedule, and still ends when switching off fails", async () => {
    const { close } = open({ ...lights(), lights_per_hour: 0, may_switch_off: false });
    await screen.findByText("The lights go off and your booking ends now.");
    fireEvent.click(endButton());
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(invoke).not.toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith("Game ended. The lights go off within a minute.");
  });

  // Also when the device is set to another country: this test runs in UTC.
  it("counts a game as over from the minute it was ended, in South African time", () => {
    const now = Date.parse("2026-12-28T20:53:00+02:00");
    expect(isGameOver("2026-12-28", { end_time: "20:52:00" }, now)).toBe(true);
    expect(isGameOver("2026-12-28", { end_time: "20:53:00" }, now)).toBe(true);
    expect(isGameOver("2026-12-28", { end_time: "21:30:00" }, now)).toBe(false);
    expect(isGameOver("2026-12-29", { end_time: "20:52:00" }, now)).toBe(false);
  });

  it("offers it only for an ordinary game that is on, in South African time", () => {
    const now = new Date("2026-12-28T18:20+02:00").getTime(), game = { date: "2026-12-28", start_time: "18:00:00", end_time: "18:45:00", source: "squashhub", booking_type: "match" };
    expect(isGameOn(game, now)).toBe(true);
    for (const other of [{ start_time: "18:30:00" }, { end_time: "18:20:00" }, { source: "gobook" }, { event_id: "e" }, { external_id: "champ:1" }, { booking_type: "ops" }, { is_champ: true }, { status: "cancelled" }]) {
      expect(isGameOn({ ...game, ...other }, now)).toBe(false);
    }
    expect(lightsCost({ ended: false, lights_since: new Date(now).toISOString(), lights_per_hour: 40 }, now)).toEqual({ minutes: 1, amount: 0.67 });
  });
});
