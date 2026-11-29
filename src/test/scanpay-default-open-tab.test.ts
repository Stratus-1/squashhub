import { describe, expect, it } from "vitest";
import { normalizeDefaultOpenTab, resolveMenuDivision } from "@/lib/bar/default-open-tab";

describe("QR menu default open tab", () => {
  it("opens Bar by default", () => {
    expect(normalizeDefaultOpenTab(undefined)).toBe("bar");
    expect(resolveMenuDivision(["bar", "shop"], null, undefined)).toBe("bar");
  });

  it("opens Shop first when the club chooses Shop", () => {
    expect(resolveMenuDivision(["bar", "shop"], null, "shop")).toBe("shop");
  });

  it("opens Bar first when the club explicitly chooses Bar", () => {
    expect(resolveMenuDivision(["shop", "bar"], null, "bar")).toBe("bar");
  });

  it("keeps the customer's explicit tab choice", () => {
    expect(resolveMenuDivision(["bar", "shop"], "bar", "shop")).toBe("bar");
    expect(resolveMenuDivision(["bar", "shop"], "shop", "bar")).toBe("shop");
  });

  it("falls back to an available division without inventing a Shop tab", () => {
    expect(resolveMenuDivision(["bar", "restaurant"], null, "shop")).toBe("bar");
  });
});
