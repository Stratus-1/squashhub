import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { WindowMessages } from "@/components/WindowMessages";

afterEach(() => { toast.getToasts().forEach((message) => toast.dismiss(message.id)); vi.useRealTimers(); });

it("shows the newest message inside the window, also one from just before it opened, and leaves those with a button to the page", () => {
  vi.useFakeTimers();
  toast.success("Court booked!");
  render(<WindowMessages />);
  expect(screen.getByRole("status")).toHaveTextContent("Court booked!");
  act(() => { toast.error("Could not save"); toast("Order ready", { action: { label: "View order", onClick: () => {} } }); vi.runAllTimers(); });
  expect(screen.getByText("Could not save")).toHaveClass("is-error");
  expect(screen.queryByText("Court booked!")).toBeNull();
  expect(screen.queryByText("Order ready")).toBeNull();
  act(() => { toast.getToasts().forEach((message) => toast.dismiss(message.id)); vi.runAllTimers(); });
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
