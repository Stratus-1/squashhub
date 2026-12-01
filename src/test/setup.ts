import "@testing-library/jest-dom";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Components read the club's currency through this hook, which needs the auth and
// club providers. Tests default to a rand club; a test may mock it again per file.
import { vi } from "vitest";
vi.mock("@/hooks/use-currency", () => ({
  useClubCurrency: () => ({
    code: "ZAR", symbol: "R", name: "South African Rand",
    format: (n: number | null | undefined, decimals = 2) => `R${Number(n ?? 0).toFixed(decimals)}`,
  }),
}));
