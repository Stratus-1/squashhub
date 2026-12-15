import { describe, expect, it } from "vitest";
import { applicationFeeRows, formatApplicationFee } from "@/lib/membership-application-info";

describe("membership application fees and structures", () => {
  it("shows published ordinary fees and every active temporary option once", () => {
    const rows = applicationFeeRows(
      [
        { id: "premium", name: "Premium", annual_fee: 2580, billing_period: "annual" },
        { id: "temp", name: "Temporary 1 day", annual_fee: 80, billing_period: "annual" },
      ],
      [
        { kind: "day", name: "Temporary 1 day", amount: 80 },
        { kind: "month", name: "Temporary month", amount: 350.5 },
      ],
    );
    expect(rows.map((row) => row.name)).toEqual(["Premium", "Temporary 1 day", "Temporary month"]);
    expect(rows[1].temporary).toBe(true);
    expect(rows[1].period).toBeUndefined();
  });

  it("keeps exact cents and distinguishes annual from temporary prices", () => {
    expect(formatApplicationFee(2580, "annual")).toBe("R2,580 / year");
    expect(formatApplicationFee(334.7, "temporary")).toBe("R334.70");
    expect(formatApplicationFee(0, "temporary")).toBe("R0");
  });
});
