import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAskFirst } from "@/components/AskFirst";
import { MemberFrame } from "@/lib/member-frame";

function Page() {
  const [ask, window] = useAskFirst(), [said, setSaid] = useState("");
  return <><button onClick={async () => setSaid(String(await ask({ title: "Remove this?", text: "It is gone.", yes: "Remove it" })))}>Remove</button><p>{said}</p>{window}</>;
}
const show = (member: boolean) => { render(<MemberFrame.Provider value={member}><Page /></MemberFrame.Provider>); fireEvent.click(screen.getByText("Remove")); };
afterEach(() => vi.restoreAllMocks());

it("waits for the member's answer, and takes going back or Escape as no", async () => {
  const browser = vi.spyOn(window, "confirm");
  show(true);
  fireEvent.click(await screen.findByText("Remove it")); await screen.findByText("true");
  fireEvent.click(screen.getByText("Remove")); fireEvent.click(await screen.findByText("Go back")); await screen.findByText("false");
  fireEvent.click(screen.getByText("Remove")); fireEvent.click(await screen.findByText("Remove it")); await screen.findByText("true");
  screen.getByText("Remove").focus();
  fireEvent.click(screen.getByText("Remove")); fireEvent.keyDown(await screen.findByRole("alertdialog"), { key: "Escape" }); await screen.findByText("false");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await waitFor(() => expect(screen.getByText("Remove")).toHaveFocus());
  expect(browser).not.toHaveBeenCalled();
});

it("asks in the browser's own way outside the member pages", async () => {
  const browser = vi.spyOn(window, "confirm").mockReturnValue(true);
  show(false);
  await screen.findByText("true");
  expect(browser).toHaveBeenCalledWith("Remove this? It is gone.");
});
