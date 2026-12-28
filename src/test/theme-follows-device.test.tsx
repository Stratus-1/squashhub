import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useDarkTheme } from "@/components/ThemeToggle";

let systemDark = false;
const changeListeners = new Set<() => void>();

vi.stubGlobal("matchMedia", (query: string) => ({
  matches: systemDark,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: (_type: string, fn: () => void) => { changeListeners.add(fn); },
  removeEventListener: (_type: string, fn: () => void) => { changeListeners.delete(fn); },
  dispatchEvent: () => false,
}));

function Probe() {
  const [dark, toggle] = useDarkTheme();
  return (
    <button type="button" onClick={toggle} aria-label="probe">
      {dark ? "dark" : "light"}
    </button>
  );
}

function press() {
  fireEvent.click(screen.getByRole("button", { name: "probe" }));
}

function deviceChanged() {
  act(() => {
    for (const listener of [...changeListeners]) listener();
  });
}

describe("the theme switch follows the device until the person chooses", () => {
  beforeEach(() => {
    localStorage.clear();
    changeListeners.clear();
    systemDark = false;
  });

  it("saves nothing just by opening the app", () => {
    render(<Probe />);
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("light");
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("starts on the device's own setting when the person has not chosen", () => {
    systemDark = true;
    render(<Probe />);
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("dark");
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("follows the device when it changes and nothing was chosen", () => {
    render(<Probe />);
    systemDark = true;
    deviceChanged();
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("dark");
    expect(localStorage.getItem("theme")).toBeNull();
  });

  it("saves the person's choice when they switch", () => {
    render(<Probe />);
    press();
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("dark");
  });

  it("keeps the person's choice over the device", () => {
    systemDark = true;
    render(<Probe />);
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("dark");

    press();
    expect(localStorage.getItem("theme")).toBe("light");
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("light");

    // The device still says dark; the person's own choice must win.
    deviceChanged();
    expect(screen.getByRole("button", { name: "probe" })).toHaveTextContent("light");
  });
});
