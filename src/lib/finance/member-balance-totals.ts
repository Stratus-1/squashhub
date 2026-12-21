/**
 * Totals shown above the Members list. Read only from the member accounts
 * (debtors + member credits in the ledger, which include issued invoices):
 * a fee that has not been invoiced is never assumed to be owed or paid.
 */
export interface MemberLedgerBalance {
  /** Charged to the member account (invoices issued and other debits). */
  billed: number;
  /** Paid in or credited to the member account. */
  paid: number;
}

export interface MemberBalanceTotals {
  /** Sum of balances in the members' favour (positive amount). */
  credit: number;
  creditCount: number;
  /** Sum of balances members owe the club (positive amount). */
  owed: number;
  owedCount: number;
  /** owed - credit: positive = members owe the club, negative = club holds members' money. */
  net: number;
}

const cents = (n: number) => Math.round(n * 100);

export function memberBalanceTotals(
  memberIds: string[],
  ledger: Map<string, MemberLedgerBalance>,
): MemberBalanceTotals {
  let credit = 0;
  let owed = 0;
  let creditCount = 0;
  let owedCount = 0;
  for (const id of memberIds) {
    const row = ledger.get(id);
    if (!row) continue;
    const balance = cents(row.billed) - cents(row.paid);
    if (balance > 0) { owed += balance; owedCount++; }
    else if (balance < 0) { credit += -balance; creditCount++; }
  }
  return { credit: credit / 100, creditCount, owed: owed / 100, owedCount, net: (owed - credit) / 100 };
}
