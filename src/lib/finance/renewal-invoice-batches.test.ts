import { describe, expect, it } from "vitest";
import { deletableRenewalInvoiceIds, splitRenewalInvoiceBatches } from "./renewal-invoice-batches";

const invoice = (
  id: string,
  invoice_batch_id: string | null,
  paid = false,
  invoice_email_sent_at: string | null = null,
) => ({ id, invoice_batch_id, paid, invoice_email_sent_at });

describe("renewal invoice batches", () => {
  it("puts every existing unbatched invoice in Archive", () => {
    const rows = [invoice("old-member-fee", null), invoice("old-league-fee", null)];

    expect(splitRenewalInvoiceBatches(rows, null)).toEqual({
      newInvoices: [],
      archivedInvoices: rows,
    });
  });

  it("shows only the newest generation under New invoices", () => {
    const rows = [
      invoice("new-2027-member", "batch-new"),
      invoice("previous-2027-league", "batch-old"),
      invoice("existing-invoice", null),
    ];

    const result = splitRenewalInvoiceBatches(rows, "batch-new");
    expect(result.newInvoices.map((row) => row.id)).toEqual(["new-2027-member"]);
    expect(result.archivedInvoices.map((row) => row.id)).toEqual([
      "previous-2027-league",
      "existing-invoice",
    ]);
  });

  it("deletes only unsent and unpaid invoices from the supplied new batch", () => {
    const rows = [
      invoice("delete-pending", "batch-new"),
      invoice("keep-paid", "batch-new", true),
      invoice("keep-sent", "batch-new", false, "2026-12-09T09:00:00Z"),
    ];

    expect(deletableRenewalInvoiceIds(rows)).toEqual(["delete-pending"]);
  });

  it("does not include archived invoices in the new-batch deletion list", () => {
    const rows = [
      invoice("new-pending", "batch-new"),
      invoice("archived-pending", "batch-old"),
      invoice("old-unbatched", null),
    ];
    const { newInvoices } = splitRenewalInvoiceBatches(rows, "batch-new");

    expect(deletableRenewalInvoiceIds(newInvoices)).toEqual(["new-pending"]);
  });
});

import { chunkInvoiceIds as chunkIds } from "./renewal-invoice-batches";
describe("chunkInvoiceIds", () => {
  it("sends every invoice exactly once, five at a time", () => {
    const ids = Array.from({ length: 182 }, (_, i) => `id-${i}`);
    const groups = chunkIds(ids);
    expect(groups.every((g) => g.length <= 5)).toBe(true);
    expect(groups.flat()).toEqual(ids);
    expect(groups).toHaveLength(37);
  });
});
