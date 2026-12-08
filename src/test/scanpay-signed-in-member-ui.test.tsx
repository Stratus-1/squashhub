import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScanPay from "@/pages/ScanPay";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), success: vi.fn(), orderForm: vi.fn(), signedIn: true }));
vi.mock("@/pages/ShopOrder", () => ({ OrderForm: (props: any) => {
  mocks.orderForm(props);
  return <button onClick={() => {
    localStorage.setItem("sh.scanpay.tab.test-menu", JSON.stringify({ tab_id: "shop-tab", token: "test-token" }));
    props.onDone("/s/test-menu?member_tab=shop-tab");
  }}>Continue to member checkout</button>;
} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: mocks.rpc,
  auth: {
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    getUser: async () => ({ data: { user: { id: "u1" } } }),
  },
  from: () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.maybeSingle = async () => ({ data: mocks.signedIn ? { id: "m1", name: "Rachel Gates" } : null, error: null });
    return chain;
  },
} }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, info: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/bar/GuestOrderDialog", () => ({ GuestOrderDialog: () => null, GuestOrderProgress: () => null }));
vi.mock("@/components/bar/BarOtpDialog", () => ({ BarOtpDialog: () => null }));
vi.mock("@/components/bar/ProductScanDialog", () => ({ ProductScanDialog: () => null }));
vi.mock("@/contexts/MemberContext", () => ({ useMemberContext: () => ({
  activeMember: { id: "m1", name: "Rachel Gates", email: null, club_member_number: "NSC1", gender: null, user_id: "u1" },
  isAdmin: false, linkedMembers: [], allMembers: [], effectiveUserId: "u1", isViewingAs: false,
}) }));
vi.mock("@/lib/bar-categories", () => ({ BAR_CATEGORY_EMOJI: {}, barProductEmoji: () => "", categoryLabel: () => "",
  useBarCategories: () => ({ data: [] }), useBarDivisions: () => ({ divisions: [{ key: "bar", label: "Bar" }] }),
}));

beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); mocks.signedIn = true;
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "resolve_qr_short_code"
    ? { found: true, kind: "venue", club: { id: "test-club", name: "Test club", currency_code: "ZAR" }, menu: [] }
    : name === "open_bar_guest_tab" ? { tab_id: "tab-1", token: "tok-1", guest_name: "Rachel Gates" }
    : name === "shop_qr_order_items" ? []
    : false, error: null }));
});
afterEach(() => { cleanup(); });

async function mount() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/s/test-menu"]}><Routes><Route path="/s/:code" element={<ScanPay />} /></Routes></MemoryRouter>
  </QueryClientProvider>);
  await screen.findByText("Tap items to add");
  if (mocks.signedIn) await waitFor(() => expect(screen.queryByPlaceholderText("Your name")).toBeNull());
  await act(async () => {});
}

describe("signed-in member bar page", () => {
  const shoe = { id: "shoe-1", name: "Teuton shoes", price: 1800, stock_qty: 10,
    order_options: { back_name: false, unit: "pair", fits: [{ key: "shoe", label: "Shoe", sizes: ["9"] }] } };
  async function openShoes(signedIn: boolean) {
    mocks.signedIn = signedIn;
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "resolve_qr_short_code"
      ? { found: true, kind: "venue", club: { id: "test-club", name: "Test club", currency_code: "ZAR" }, menu: [shoe] }
      : name === "shop_qr_order_items" ? [shoe]
      : name === "get_bar_guest_tab" ? { found: true, tab_id: "shop-tab", status: "open", guest_name: "Rachel Gates", total: 1800, lines: [] }
      : false, error: null }));
    await mount();
    fireEvent.click(await screen.findByText("Teuton shoes"));
    await screen.findByRole("button", { name: "Continue to member checkout" });
    return mocks.orderForm.mock.calls.at(-1)![0];
  }

  it("routes signed-in shoe orders to member checkout, not forced card payment", async () => {
    const props = await openShoes(true);
    expect(props.memberId).toBe("m1");
    expect(props.onPlace).toBeUndefined();
    expect(screen.queryByLabelText("Cell number")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue to member checkout" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByRole("button", { name: "Charge tab to my member account" })).toBeTruthy();
    expect(mocks.rpc.mock.calls.some(([name]) => name === "shop_place_guest_order")).toBe(false);
  });

  it("keeps guest shoe orders on the card checkout with contact details", async () => {
    const props = await openShoes(false);
    expect(props.memberId).toBeUndefined();
    expect(props.onPlace).toEqual(expect.any(Function));
    expect(screen.getByLabelText("Cell number")).toBeTruthy();
  });

  it("hides the guest login prompt and the membership-number strip", async () => {
    await mount();
    expect(screen.queryByText(/Got it — start ordering/)).toBeNull();
    expect(screen.queryByText(/one-time code sent to your phone/)).toBeNull();
  });

  it("does not open an empty tab just by loading the member menu", async () => {
    await mount();
    expect(screen.queryByPlaceholderText("Your name")).toBeNull();
    expect(mocks.rpc.mock.calls.some(([name]) => name === "open_bar_guest_tab")).toBe(false);
  });

  it("labels the open tab as My tab for the signed-in member", async () => {
    localStorage.setItem("sh.scanpay.tab.test-menu", JSON.stringify({ tab_id: "tab-1", token: "tok-1" }));
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "resolve_qr_short_code"
      ? { found: true, kind: "venue", club: { id: "test-club", name: "Test club", currency_code: "ZAR" }, menu: [] }
      : name === "get_bar_guest_tab" ? { found: true, tab_id: "tab-1", guest_name: "Rachel Gates", status: "open", total: 33, lines: [] }
      : name === "shop_qr_order_items" ? []
      : false, error: null }));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/s/test-menu"]}><Routes><Route path="/s/:code" element={<ScanPay />} /></Routes></MemoryRouter>
    </QueryClientProvider>);
    await screen.findByText("My tab · Rachel Gates");
  });
});
