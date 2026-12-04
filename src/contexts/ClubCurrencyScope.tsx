import { createContext } from "react";

/** Presentation-only currency supplied by an explicitly resolved venue. */
export type ClubCurrencyValue = { currency_code?: string | null; currency_symbol?: string | null };
export const ClubCurrencyScope = createContext<ClubCurrencyValue | null>(null);