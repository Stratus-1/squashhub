import type { TemporaryOption } from "@/hooks/use-visitor-pass";

export interface PublicApplicationFee {
  id: string;
  name: string;
  description?: string | null;
  annual_fee: number;
  billing_period?: string | null;
}

export interface ApplicationFeeRow {
  key: string;
  name: string;
  description?: string | null;
  amount: number;
  period?: string | null;
  temporary: boolean;
}

/**
 * One display feed for the application fee popup. Active temporary types are
 * always included because they are offered on the form; ordinary fee rows are
 * limited to those the club published. Matching names are not listed twice.
 */
export function applicationFeeRows(
  publicFees: PublicApplicationFee[],
  temporaryOptions: TemporaryOption[],
): ApplicationFeeRow[] {
  const temporaryNames = new Set(temporaryOptions.map((option) => option.name.trim().toLowerCase()));
  const ordinary = publicFees
    .filter((fee) => !temporaryNames.has(fee.name.trim().toLowerCase()))
    .map((fee) => ({
      key: fee.id,
      name: fee.name,
      description: fee.description,
      amount: Number(fee.annual_fee || 0),
      period: fee.billing_period,
      temporary: false,
    }));
  const temporary = temporaryOptions.map((option) => ({
    key: `temporary-${option.kind}`,
    name: option.name,
    amount: Number(option.amount || 0),
    temporary: true,
  }));
  return [...ordinary, ...temporary];
}

export function formatApplicationFee(amount: number, period?: string | null): string {
  const value = Number(amount || 0);
  const money = `R${value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
  if (!period || period === "annual" || period === "yearly") return `${money} / year`;
  if (period === "monthly") return `${money} / month`;
  if (period === "quarterly") return `${money} / quarter`;
  if (period === "once_off") return `${money} once-off`;
  return money;
}
