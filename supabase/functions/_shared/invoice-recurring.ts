// Server-side authority for the "Set up recurring payment" link in an invoice email.
// The link proves only that its holder received that invoice. Everything else (member, club,
// fee, allowed periods, monthly amount) is read here from saved records, never from the browser.
import { verifyInvoiceRecurringToken } from "./invoice-pay-token.ts";
import { allowedMonths, instalment, linkOpen, recurringGateway, recurringOffer, recurringTotal } from "./recurring-offer.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type InvoiceRecurring =
  | { ok: false; status: number; error: string }
  | {
    ok: true;
    fee: { id: string; amount: number; fee_label: string; invoice_number: string | null };
    /** The year's total when paid monthly (category monthly fee x 12); equals the invoice when no monthly fee is set. */
    recurringTotal: number;
    member: { id: string; club_id: string; user_id: string; name: string; fee_category_id: string | null };
    club: { id: string; name: string; subdomain: string | null; currency_code: string | null };
    gateway: string;
    months: number[];
    returnUrl: string;
  };

const fail = (status: number, error: string): InvoiceRecurring => ({ ok: false, status, error });

export async function resolveInvoiceRecurring(
  admin: any,
  input: { invoice_id?: unknown; invoice_exp?: unknown; invoice_token?: unknown },
): Promise<InvoiceRecurring> {
  const id = String(input.invoice_id ?? "");
  const exp = Number(input.invoice_exp);
  const token = String(input.invoice_token ?? "");
  if (!UUID.test(id) || !Number.isInteger(exp) || !/^[0-9a-f]{40}$/i.test(token) || !(await verifyInvoiceRecurringToken(id, exp, token))) {
    return fail(400, "This link is not valid. Please sign in and set up the monthly payment from My Account.");
  }
  if (!linkOpen(exp, Date.now())) {
    return fail(410, "This link has expired. Please sign in and set up the monthly payment from My Account.");
  }

  const { data: fee } = await admin
    .from("club_member_fee_payments")
    .select("id, amount, paid, fee_label, fee_type, invoice_number, invoice_issued_at, club_member_id, recurring_rate_applied_at")
    .eq("id", id).maybeSingle();
  if (!fee) return fail(404, "We could not find this invoice.");
  if (fee.paid) return fail(409, "This invoice has already been paid.");
  if (!fee.invoice_issued_at) return fail(409, "This invoice is not open for payment.");
  if (fee.fee_type !== "club" && fee.fee_type !== "renewal") return fail(409, "Monthly payments are only offered for the annual membership fee.");
  const amount = Number(fee.amount);
  if (!(amount > 0)) return fail(409, "There is no amount due on this invoice.");

  const { data: member } = await admin
    .from("club_members").select("id, club_id, user_id, name, status, fee_category_id")
    .eq("id", fee.club_member_id).maybeSingle();
  if (!member) return fail(404, "We could not find this member.");
  if (member.status !== "active") return fail(409, "This membership is not active. Please contact the club.");
  if (!member.user_id) {
    return fail(409, `${member.name} has no SquashHub login yet. Please activate the login first, then set up the monthly payment from My Account.`);
  }

  const { data: club } = await admin
    .from("clubs").select("id, name, subdomain, currency_code, payment_gateway, payment_gateways")
    .eq("id", member.club_id).maybeSingle();
  if (!club) return fail(404, "We could not find this club.");
  const [{ data: settings }, { data: category }] = await Promise.all([
    admin.from("club_recurring_settings").select("recurring_enabled, allowed_months").eq("club_id", club.id).maybeSingle(),
    member.fee_category_id
      ? admin.from("member_fee_categories").select("debit_order_eligible, annual_fee, monthly_fee").eq("id", member.fee_category_id).eq("club_id", club.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!recurringOffer(club, settings, category)) return fail(409, "Monthly payments are not offered for this fee. Please pay once-off or contact the club.");

  const { data: live } = await admin
    .from("stitch_mandates").select("id").eq("club_member_id", member.id).eq("status", "active").limit(1);
  if (live?.length) return fail(409, `${member.name} already has a monthly payment set up.`);

  const origin = club.subdomain ? `https://${club.subdomain}.squashhub.co.za` : "https://squashhub.co.za";
  return {
    ok: true,
    fee: { id: fee.id, amount, fee_label: fee.fee_label, invoice_number: fee.invoice_number ?? null },
    // Same rule as the database trigger that re-prices the invoice once the payment is active.
    recurringTotal: fee.fee_type === "renewal" && !fee.recurring_rate_applied_at
      ? recurringTotal(amount, category?.annual_fee, category?.monthly_fee)
      : amount,
    member: { id: member.id, club_id: member.club_id, user_id: member.user_id, name: member.name, fee_category_id: member.fee_category_id ?? null },
    club: { id: club.id, name: club.name, subdomain: club.subdomain ?? null, currency_code: club.currency_code ?? null },
    gateway: recurringGateway(club)!,
    months: allowedMonths(settings),
    returnUrl: `${origin}/setup-recurring/done`,
  };
}

/** The chosen period must be one the club allows; returns the monthly amount or null. */
export function invoiceInstalment(r: Extract<InvoiceRecurring, { ok: true }>, months: unknown): number | null {
  const n = Number(months);
  if (!Number.isInteger(n) || !r.months.includes(n)) return null;
  return instalment(r.recurringTotal, n);
}
