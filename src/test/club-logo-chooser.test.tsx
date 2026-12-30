import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClubInfoTab } from "@/components/club-admin/ClubInfoTab";

const { upload, update } = vi.hoisted(() => ({ upload: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files/${path}` } }) }) } },
}));
vi.mock("@/hooks/use-club", () => ({ useUpdateClub: () => ({ isPending: false, mutateAsync: update }), useClubMembers: () => ({ data: [] }) }));
vi.mock("@/components/club-admin/ClubQrShareCard", () => ({ ClubQrShareCard: ({ logoUrl }: { logoUrl: string }) => <img alt="QR code" src={logoUrl} /> }));

const OLD = "https://files/c1/logo.png?t=1";
beforeEach(() => {
  upload.mockResolvedValue({ error: null });
  update.mockResolvedValue({});
  URL.createObjectURL = () => "blob:chosen";
  URL.revokeObjectURL = () => {};
  Image.prototype.decode = () => Promise.resolve();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function choose() {
  const { container } = render(<QueryClientProvider client={new QueryClient()}><ClubInfoTab club={{ id: "c1", name: "Test club", logo_url: OLD } as never} clubId="c1" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "new.png", { type: "image/png" })] } });
  await waitFor(() => expect(screen.getByAltText("Club logo")).toHaveAttribute("src", "blob:chosen"));
}

it("shows a chosen logo without sending it, also in the QR code, and Cancel brings the old one back", async () => {
  await choose();
  expect(screen.getByAltText("QR code")).toHaveAttribute("src", "blob:chosen");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByAltText("Club logo")).toHaveAttribute("src", OLD);
  expect(screen.getByAltText("QR code")).toHaveAttribute("src", OLD);
  expect(upload).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("warns that SquashHub's icon will be used for a logo that is too long or too small", async () => {
  await choose();
  const logo = screen.getByAltText("Club logo");
  const size = (width: number, height: number) => {
    Object.defineProperty(logo, "naturalWidth", { value: width, configurable: true });
    Object.defineProperty(logo, "naturalHeight", { value: height, configurable: true });
    fireEvent.load(logo);
  };
  size(300, 90);
  expect(screen.getByRole("status")).toHaveTextContent(/You can use this logo.*this logo is long/);
  size(100, 100);
  expect(screen.getByRole("status")).toHaveTextContent(/153 pixels or more.*512.*isn't needed/);
  size(324, 264);
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("saves the logo beside the old one, with what stands behind it", async () => {
  await choose();
  fireEvent.click(screen.getByRole("radio", { name: /Nothing/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(upload.mock.calls[0][0]).toMatch(/^c1\/logo-\d+\.png$/);
  expect(update.mock.calls[0][0]).toEqual({ id: "c1", name: "Test club", logo_url: `https://files/${upload.mock.calls[0][0]}?back=none` });
});

it("keeps the club on its old logo when the upload fails", async () => {
  upload.mockResolvedValue({ error: new Error("no room") });
  await choose();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(upload).toHaveBeenCalled());
  expect(update).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
});

it("forgets the chosen file when Cancel in another part puts the old logo back", async () => {
  await choose();
  fireEvent.click(screen.getAllByRole("button", { name: /Contact details/ })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getAllByRole("button", { name: /Identity/ })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(update).toHaveBeenCalled());
  expect(upload).not.toHaveBeenCalled();
});

it("ignores a picture that finishes loading after Cancel", async () => {
  let loaded: (value?: void) => void = () => {};
  Image.prototype.decode = () => new Promise((done) => { loaded = done; });
  const { container } = render(<QueryClientProvider client={new QueryClient()}><ClubInfoTab club={{ id: "c1", name: "Test club", logo_url: OLD } as never} clubId="c1" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "new.png", { type: "image/png" })] } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await act(async () => loaded());
  expect(screen.getByAltText("Club logo")).toHaveAttribute("src", OLD);
});

it("never saves a colour nobody chose, also when the club's own one arrives later", async () => {
  const client = new QueryClient(), club = { id: "c1", name: "Test club", logo_url: OLD };
  const page = (more: object) => <QueryClientProvider client={client}><ClubInfoTab club={{ ...club, ...more } as never} clubId="c1" /></QueryClientProvider>;
  const { rerender } = render(page({}));
  expect(screen.queryByRole("radio", { name: "Navy" })).not.toBeInTheDocument();
  rerender(page({ theme: "wine" }));
  expect(screen.getByRole("radio", { name: "Wine red" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(update.mock.calls[0][0]).not.toHaveProperty("theme");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("radio", { name: "Purple" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
  expect(update.mock.calls[1][0]).toMatchObject({ theme: "purple" });
});
