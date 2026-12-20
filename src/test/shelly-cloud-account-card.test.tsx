import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const save = vi.fn().mockResolvedValue({});
const OLD = "A".repeat(96);
vi.mock("@/hooks/use-club-secrets", () => ({
  useClubSecrets: () => ({ data: { shelly_auth_key: OLD, shelly_server_url: "https://shelly-326-eu.shelly.cloud" }, isLoading: false }),
  useUpdateClubSecrets: () => ({ mutateAsync: save, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { ShellyCloudAccountCard } from "@/components/club-admin/ShellyCloudAccountCard";
import { toast } from "sonner";

const show = () => render(<QueryClientProvider client={new QueryClient()}><ShellyCloudAccountCard clubId="club-1" /></QueryClientProvider>);

describe("club Shelly Cloud account card", () => {
  beforeEach(() => { save.mockClear(); (toast.error as any).mockClear(); });
  it("shows the saved key and server and saves a new key for the whole club", async () => {
    show();
    const key = screen.getByLabelText("Shelly Cloud key") as HTMLInputElement;
    expect(key.value).toBe(OLD);
    expect((screen.getByLabelText("Shelly server address") as HTMLInputElement).value).toBe("https://shelly-326-eu.shelly.cloud");
    expect(screen.getByRole("button", { name: "Save for all devices" })).toBeDisabled();
    const NEW = "B".repeat(96);
    fireEvent.change(key, { target: { value: ` ${NEW} ` } });
    fireEvent.click(screen.getByRole("button", { name: "Save for all devices" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ club_id: "club-1", shelly_auth_key: NEW, shelly_server_url: "https://shelly-326-eu.shelly.cloud" }));
  });
  it("explains where to generate the key and server URL in the Shelly app", () => {
    show();
    const help = screen.getByTestId("shelly-app-help");
    expect(help).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Where to find this in the Shelly app"));
    expect(help).toHaveAttribute("open");
    expect(screen.getByText("Home settings")).toBeInTheDocument();
    expect(screen.getAllByText("Cloud Key", { selector: "strong" })).toHaveLength(2);
    expect(screen.getByText("server URL", { selector: "strong" })).toBeInTheDocument();
  });
  it("refuses a short key without saving", () => {
    show();
    fireEvent.change(screen.getByLabelText("Shelly Cloud key"), { target: { value: "new-app-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save for all devices" }));
    expect(save).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });
});
