# Separate new and archived renewal invoices

- Add a saved invoice batch for each generation run. Existing invoices remain intact and appear under **Archive**; invoices created or updated by the latest run appear under **New invoices**.
- Replace the broad **Delete all** action with **Delete new invoices**. It removes only unsent, unpaid invoices from the newest batch; paid and sent invoices always remain.
- Keep search, status filters, previews, individual sending and bulk sending available, with actions clearly scoped to the displayed new or archived invoices.
- Use one authorised server action for batch deletion so the invoices and their linked draft ledger entries are removed together, while other batches stay untouched.
- Add focused tests for new/archive grouping and deletion eligibility, then check the signed-in invoice screen without generating, sending or deleting real invoices.
