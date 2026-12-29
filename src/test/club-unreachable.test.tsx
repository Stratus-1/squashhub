import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/public-clubs", () => ({ getPublicClubBySubdomain: get }));
vi.mock("@/lib/subdomain", () => ({ getClubSubdomain: () => "riverside" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
const { ClubProvider, useClubContext } = await import("@/contexts/ClubContext");

const Shown = () => { const { club, isLoading, unreachable } = useClubContext(); return <p>{unreachable ? "unreachable" : isLoading ? "loading" : club ? "club" : "no such club"}</p>; };
const show = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => render(<QueryClientProvider client={client}><MemoryRouter><ClubProvider><Shown /></ClubProvider></MemoryRouter></QueryClientProvider>);

it("tells a club that can't be reached from one that doesn't exist", async () => {
  get.mockRejectedValue(new Error("Load failed"));
  const view = show();
  await screen.findByText("unreachable");
  view.unmount();
  get.mockResolvedValue(null);
  show();
  await screen.findByText("no such club");
});

it("keeps the club when a later check fails", async () => {
  get.mockResolvedValue({ id: "riverside", name: "Riverside" });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  show(client);
  await screen.findByText("club");
  get.mockRejectedValue(new Error("Load failed"));
  await act(() => client.refetchQueries({ queryKey: ["club-by-subdomain", "riverside"] }));
  expect(client.getQueryState(["club-by-subdomain", "riverside"])?.status).toBe("error");
  expect(screen.getByText("club")).toBeVisible();
});
