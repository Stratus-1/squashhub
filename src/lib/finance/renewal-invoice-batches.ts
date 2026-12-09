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
