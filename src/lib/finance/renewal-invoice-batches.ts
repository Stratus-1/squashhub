export interface RenewalInvoiceBatchRow {
  id: string;
  invoice_batch_id: string | null;
  paid: boolean;
  invoice_email_sent_at: string | null;
}

/** Existing invoices and every earlier generation remain in the archive. */
export function splitRenewalInvoiceBatches<T extends RenewalInvoiceBatchRow>(
  rows: T[],
  latestBatchId: string | null,
): { newInvoices: T[]; archivedInvoices: T[] } {
  return {
    newInvoices: latestBatchId
      ? rows.filter((row) => row.invoice_batch_id === latestBatchId)
      : [],
    archivedInvoices: latestBatchId
      ? rows.filter((row) => row.invoice_batch_id !== latestBatchId)
      : rows,
  };
}

/** Sending or paying an invoice permanently protects it from batch deletion. */
export function deletableRenewalInvoiceIds<T extends RenewalInvoiceBatchRow>(rows: T[]): string[] {
  return rows
    .filter((row) => !row.paid && !row.invoice_email_sent_at)
    .map((row) => row.id);
}

/** Invoices are emailed a few at a time so one slow mail server reply cannot cut a long run short. */
export const INVOICE_SEND_GROUP_SIZE = 5;
export function chunkInvoiceIds(ids: string[], size = INVOICE_SEND_GROUP_SIZE): string[][] {
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  return groups;
}
