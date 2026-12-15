# Bar payroll rules

- Payroll runs are explicitly requested, with one pending run per club and repeatable confirmed runs per month; `_bar_payroll_since` supplies the previous cutoff and confirmation remains idempotent. Why: fixed payday keys must not block on-demand runs or double-pay accrued hours/tips.
- Fixed monthly salary defaults to zero when already paid for the selected earned month; explicit review overrides remain allowed. Why: a repeated run must not silently suggest the same fixed salary twice.