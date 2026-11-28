# EPC BillFlow — Engineering & Domain Rules

## Architecture & Stack
- Monorepo structure: `apps/api` (NestJS modular monolith), `apps/web` (React 19 + TypeScript + Vite PWA + Tailwind + shadcn/ui), `packages/shared` (Zod schemas & DTOs).
- Database: PostgreSQL 17 with Drizzle ORM (or Prisma). Always use `NUMERIC(18,4)` for quantities/rates and `NUMERIC(18,2)` for currency. Never use `FLOAT` or `DOUBLE`.
- Financial Calculations: Perform all arithmetic server-side using `decimal.js`. Never trust frontend totals.
- Deployment Target: `linux/arm64` (Oracle Cloud `VM.Standard.A1.Flex`, 2 OCPU, 12 GB RAM). Use native `/usr/bin/chromium-browser` for Playwright PDF generation and self-hosted MinIO for S3 storage.

## Indian Government EPC Billing Rules
- Never hard-code GST, IT-TDS (Sec 194C), GST-TDS (Sec 51), Labour Cess, or Retention rates; load them dynamically from `deduction_rules` ordered by `execution_order`.
- Support `Add (+1)` and `Deduct (-1)` signs on Measurement Book rows and `part_rate_pct` certification on `bill_items`.
- Enforce creator != approver separation of duties and append-only immutability on submitted/approved revisions.