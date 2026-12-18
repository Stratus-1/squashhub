export type GoBookLightsRow = {
  memberId: string; name: string | null; memberNumber: string | null; status: string | null;
  clientId: number; clientName: string | null; state: "available" | "unavailable" | "failed";
  balance: number | null; asAt: string | null;
};

/** Credit is money the member still has in GoBook; a negative amount is owed to GoBook. */
export function goBookLightsTotals(rows: GoBookLightsRow[]) {
  const known = rows.filter(r => r.state === "available" && typeof r.balance === "number");
  const cents = (pick: (b: number) => boolean) =>
    known.reduce((sum, r) => sum + (pick(r.balance!) ? Math.round(r.balance! * 100) : 0), 0) / 100;
  return { credit: cents(b => b > 0), owed: cents(b => b < 0), unknown: rows.length - known.length };
}

function cell(value: unknown) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function goBookLightsCsv(rows: GoBookLightsRow[], unlinked: { name: string | null; memberNumber: string | null }[]) {
  const lines: unknown[][] = [["Member number", "Member", "Status", "GoBook name", "GoBook client", "Lights balance", "Note"]];
  for (const r of rows) {
    lines.push([r.memberNumber ?? "", r.name ?? "", r.status ?? "", r.clientName ?? "", r.clientId,
      r.state === "available" ? r.balance : "",
      r.state === "available" ? "" : r.state === "failed" ? "GoBook did not answer" : "No Lights account found"]);
  }
  for (const u of unlinked) lines.push([u.memberNumber ?? "", u.name ?? "", "active", "", "", "", "Not linked to GoBook"]);
  return "\uFEFF" + lines.map(row => row.map(cell).join(",")).join("\r\n");
}
