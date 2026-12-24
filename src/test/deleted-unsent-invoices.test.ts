import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// Uses only a disposable PostgreSQL instance, never the Cloud connection.
describe.skipIf(!process.env.LEDGER_TEST_PGHOST)('deleted unsent invoice ledger display', () => {
  it('hides unsent invoices and their old batch lines, retaining audits, paid/sent transactions and club boundaries', () => {
    const result = execFileSync('psql', [
      '-h', process.env.LEDGER_TEST_PGHOST!, '-p', '55439', '-U', 'nobody',
      '-d', 'ledger_invoice_regression', '-v', 'ON_ERROR_STOP=1', '-f', 'scripts/tests/deleted-unsent-invoices.sql',
    ], { encoding: 'utf8', env: { PATH: process.env.PATH }, stdio: 'pipe' });
    expect(result).toContain('DO');
  });
});
