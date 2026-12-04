# Accounting Service PostgreSQL Migrations

Ordered SQL migration pairs for `zaad-accounting-service`:

- `0001_accounting_ledger.up.sql`: Creates `accounts`, `entity_accounts`, `journal_entries`, and `journal_lines` with 3-decimal (`NUMERIC(15, 3)`) fils precision, balanced-line constraints, and seeds the standard chart of accounts (`1101`–`5102`).
- `0001_accounting_ledger.down.sql`: Drops the ledger tables. Back up accounting data before rolling back.
