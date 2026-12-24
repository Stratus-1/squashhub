import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PendingApplicationsPanel } from "@/components/club-admin/PendingApplicationsPanel";
vi.mock("@/components/ui/select", () => ({
 Select: ({ value, onValueChange, children }: any) => <select value={value} onChange={(e) => onValueChange(e.target.value)}><option value="">Select category</option>{children}</select>,
 SelectTrigger: () => null, SelectValue: () => null,
 SelectContent: ({ children }: any) => <>{children}</>,
 SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));
const mock = vi.hoisted(() => ({ rows: [] as any[], error: null as any, rpc: vi.fn(), update: vi.fn(), fee: vi.fn() }));
vi.mock("@/hooks/use-club", () => ({ useFeeCategories: () => ({ data: [{ id: "scholar", name: "Scholar", active: true, annual_fee: 1045 }] }) }));
vi.mock("@/lib/joining-fee", () => ({ ensureJoiningClubFee: mock.fee }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mock.rpc, from: (table: string) => {
 const q: any = { select: () => q, eq: () => q, order: () => q, in: () => q, neq: () => q,
 then: (resolve: any, reject: any) => Promise.resolve({ data: table === "club_members" ? mock.rows : [], error: table === "club_members" ? mock.error : null }).then(resolve, reject) };
 return q;
} } }));
const applicant = { id: "cayden", name: "Cayden Kock", role: "member", fee_category_id: null, phone: "", gender: "Men", billing_exempt: false };
function show(canApprove: boolean) { return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><PendingApplicationsPanel clubId="uitsig" canApprove={canApprove} /></QueryClientProvider>); }
beforeEach(() => { mock.rows = [applicant]; mock.error = null; mock.rpc.mockReset(); mock.fee.mockReset(); });
afterEach(cleanup);
describe("pending memberships remain visible without approval authority", () => {
 it("shows an unfinished application to viewers without approval buttons or writes", async () => {
  show(false); await screen.findByText("Cayden Kock"); expect(screen.getByText(/View only/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:/^Approve$/})).toBeNull(); expect(screen.queryByRole("button",{name:/^Decline$/})).toBeNull(); expect(mock.rpc).not.toHaveBeenCalled();
 });
 it("lets approvers review an unfinished junior application without assuming a category or charging",async () => {
  show(true); await screen.findByText("Cayden Kock"); fireEvent.click(screen.getByRole("button",{name:/^Approve$/}));
  await screen.findByRole("dialog"); expect(screen.getByText("Choose a membership category")).toBeTruthy();
  expect(screen.getByRole("combobox").textContent).toContain("Select category"); expect(mock.rpc).not.toHaveBeenCalled(); expect(mock.fee).not.toHaveBeenCalled();
 });
 it("makes a failed read visible instead of pretending there are no applications",async () => {
  mock.error={message:"permission denied"}; show(true); await screen.findByRole("alert");
  expect(screen.getByRole("button",{name:"Retry applications"})).toBeTruthy(); expect(screen.queryByText(/No pending membership/)).toBeNull();
 });
 it("states when there genuinely are no pending applications",async () => {
  mock.rows=[];show(true);await screen.findByText("No pending membership applications.");
 });
 it("saves the selected category through the approver writer before fees and approval",async () => {
  mock.rpc.mockImplementation(async (name: string) => ({data: name === "set_membership_application_category" ? "scholar" : null, error:null}));
  mock.fee.mockResolvedValue({raised:false,amount:0});
  show(true);await screen.findByText("Cayden Kock");fireEvent.click(screen.getByRole("button",{name:"Approve"}));
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"scholar"}});
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve"}));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith("review_membership_application",{_member_id:"cayden",_approve:true}));
  expect(mock.rpc.mock.calls[0]).toEqual(["set_membership_application_category",{_member_id:"cayden",_category_id:"scholar"}]);
  expect(mock.fee).toHaveBeenCalledWith("cayden",expect.objectContaining({id:"scholar"}));
 });
 it.each([{data:null,error:{message:"Not authorised"}},{data:null,error:null}])("never charges or approves when the category was not saved (%j)",async (result) => {
  mock.rpc.mockResolvedValue(result);show(true);await screen.findByText("Cayden Kock");fireEvent.click(screen.getByRole("button",{name:"Approve"}));
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"scholar"}});
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve"}));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledTimes(1));
  expect(mock.rpc).toHaveBeenCalledWith("set_membership_application_category",{_member_id:"cayden",_category_id:"scholar"});
  expect(mock.fee).not.toHaveBeenCalled();expect(screen.getByRole("dialog")).toBeTruthy();
 });
});
