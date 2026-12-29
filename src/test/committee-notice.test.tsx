import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { CommitteeFeatureNotice } from "@/components/CommitteeFeatureNotice";
import { MemberHomeNotices } from "@/components/MemberHomeNotices";

const upsert = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("@/integrations/supabase/client", () => {
  const rows = { select: () => rows, eq: () => rows, maybeSingle: async () => ({ data: null }), upsert };
  return { supabase: { from: () => rows, rpc: async () => ({ data: true, error: null }) } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/contexts/ClubContext", () => ({ useClubContext: () => ({ club: { id: "club", tenant_type: "club" } }) }));
vi.mock("@/hooks/use-association-tenant", () => ({ useAssociationTenant: () => ({ isAssociation: false }) }));
vi.mock("@/hooks/use-club-documents", () => ({ useCanManageClubDocuments: () => ({ data: false }) }));
vi.mock("@/hooks/use-club", () => ({ useMyClub: () => ({ data: null }), useIsClubAdmin: () => false }));

it("is a row on a club's Home that opens the message, and hiding it is saved for good", async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><MemberHomeNotices memberId="me">
    <CommitteeFeatureNotice /><CommitteeFeatureNotice notice />
  </MemberHomeNotices></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Read" }));
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Got it" }));
  await waitFor(() => expect(screen.queryByText("New for the committee")).toBeNull());
  expect(upsert).toHaveBeenCalledOnce();
});
