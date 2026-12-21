import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonthlySetupActions, MonthlySetupReminder } from "@/components/MonthlySetupReminder";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), maybeSingle: vi.fn(), open: vi.fn(), user: { id: "payer" }, member: { id: "member", user_id: "payer" }, error: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({ activeMember: mocks.member }) }));
vi.mock("@/lib/stitch-checkout", () => ({ openStitchMandateWindow: mocks.open }));
vi.mock("sonner", () => ({ toast: { error: mocks.error, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc, functions: { invoke: mocks.invoke }, from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }) }) } }));
const reminder = { id: "notice", mandate_id: "mandate", member_name: "Test Member" };
function wrapper() { const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); return { client, Wrapper: ({ children }: any) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }; }
beforeEach(() => { vi.clearAllMocks(); mocks.member.user_id = "payer"; mocks.rpc.mockResolvedValue({ data: [reminder], error: null }); mocks.maybeSingle.mockResolvedValue({ data: { id: "mandate", status: "pending", gateway: "stitch", auth_url: "https://express.stitch.money/test", user_id: "payer" }, error: null }); mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null }); });
afterEach(cleanup);
describe("monthly setup reminders", () => {
 it("Complete Later closes the one-time prompt without deleting or reading the bell reminder", async () => {
  const { Wrapper, client } = wrapper(); const view = render(<MonthlySetupReminder />, { wrapper: Wrapper });
  await screen.findByRole("button", { name: "Complete Later" }); fireEvent.click(screen.getByRole("button", { name: "Complete Later" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mocks.invoke).not.toHaveBeenCalled(); expect(client.getQueryData(["monthly-setup-login-reminder", "payer", "member"])).toEqual([]);
  view.unmount(); render(<MonthlySetupReminder />, { wrapper: Wrapper }); expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(mocks.rpc).toHaveBeenCalledTimes(1);
 });
 it("Complete Now resumes the saved link and never creates another setup", async () => {
  const done = vi.fn(); render(<MonthlySetupActions reminder={reminder} onDone={done} />, { wrapper: wrapper().Wrapper });
  fireEvent.click(screen.getByRole("button", { name: "Complete Now" })); await waitFor(() => expect(mocks.open).toHaveBeenCalledWith("https://express.stitch.money/test")); expect(mocks.invoke).not.toHaveBeenCalled(); expect(done).toHaveBeenCalled();
 });
 it("Cancel requires confirmation and calls the existing provider cancellation", async () => {
  render(<MonthlySetupActions reminder={reminder} />, { wrapper: wrapper().Wrapper }); fireEvent.click(screen.getByRole("button", { name: "Cancel" })); expect(mocks.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" })); await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("stitch-cancel-mandate", { body: { mandate_id: "mandate" } }));
 });
 it("uses PayFast cancellation for a PayFast setup", async () => {
  mocks.maybeSingle.mockResolvedValue({ data: { id: "mandate", status: "pending", gateway: "payfast" }, error: null });
  render(<MonthlySetupActions reminder={reminder} />, { wrapper: wrapper().Wrapper }); fireEvent.click(screen.getByRole("button", { name: "Cancel" })); fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("payfast-cancel-mandate", { body: { mandate_id: "mandate" } }));
 });
 it("does not dismiss a reminder when provider cancellation fails", async () => {
  mocks.invoke.mockResolvedValue({ data: { error: "Provider refused cancellation" }, error: null }); const done = vi.fn();
  render(<MonthlySetupActions reminder={reminder} onDone={done} />, { wrapper: wrapper().Wrapper }); fireEvent.click(screen.getByRole("button", { name: "Cancel" })); fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Provider refused cancellation")); expect(done).not.toHaveBeenCalled();
 });
 it("does not prompt or write while inspecting somebody else's membership", () => {
  mocks.member.user_id = "other"; render(<MonthlySetupReminder />, { wrapper: wrapper().Wrapper }); expect(mocks.rpc).not.toHaveBeenCalled(); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
 });
 it("does not resume or cancel a setup already completed", async () => {
  mocks.maybeSingle.mockResolvedValue({ data: { status: "active" }, error: null }); render(<MonthlySetupActions reminder={reminder} />, { wrapper: wrapper().Wrapper });
  fireEvent.click(screen.getByRole("button", { name: "Complete Now" })); await waitFor(() => expect(mocks.maybeSingle).toHaveBeenCalled()); expect(mocks.open).not.toHaveBeenCalled(); expect(mocks.invoke).not.toHaveBeenCalled();
 });
});
