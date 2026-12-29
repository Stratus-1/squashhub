import { onlineManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NoConnectionRow } from "@/components/NoConnectionRow";

const page = (queryFn: () => Promise<string>) => {
  const Page = () => { useQuery({ queryKey: ["list"], queryFn }); return <NoConnectionRow />; };
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
};

it("says that the connection is gone, and goes away once the data is there", async () => {
  const get = vi.fn().mockRejectedValueOnce({ message: "TypeError: Load failed" }).mockResolvedValue("all of it");
  page(get);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(get).toHaveBeenCalledTimes(2);
});

it("keeps quiet when the club answered no", async () => {
  const get = vi.fn().mockRejectedValue({ message: "permission denied" });
  page(get);
  await waitFor(() => expect(get).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says so too when the phone knows it is offline and holds the request back", async () => {
  const get = vi.fn().mockResolvedValue("all of it");
  onlineManager.setOnline(false);
  try {
    page(get);
    expect(await screen.findByRole("alert")).toHaveTextContent("No connection");
    expect(get).not.toHaveBeenCalled();
  } finally { act(() => onlineManager.setOnline(true)); }
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});
