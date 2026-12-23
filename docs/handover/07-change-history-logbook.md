# 07. Change History / Logbook

This logbook is rebuilt from the **full git history**: 60 commits on `main` (58 changes and 2 merges), 23 Sep – 11 Dec 2026. Many commit messages are short or misspelt ("t1", "QOL updates", "imporved items instace filtering…"), so the changed files and diffs were read to describe what each one did.

Use it to understand *why* the code is the way it is. For the exact diff of any entry, run `git show <hash>`.

## Sources and branches

| Source | Notes |
|---|---|
| GitHub `Software-Dharti/SiteErp-v2` (private, the company's) | Holds every branch. The Server PC pulls from it. Work only from this repository. |
| GitHub `ShashankSP233/SiteErp-v2` (public, personal) | The original repository. It stays as it is. The development PC's `origin` still points here (document 10, A2). |
| Branch `main` | The live line. `b38bf94` at handover. |
| `vender-registation` (spelt this way) | The vendor registration work of 9–11 Dec 2026, fully merged into `main` by `b38bf94`. Kept, as are all branches. |
| `29-09` | Exists only on GitHub. It points at `ddae349`, the merge of 29 Sep 2026, which is already part of `main`. Kept. |
| `site-erp-v2` | Exists only on the development PC. It points at `aebe2b1`, the very first commit (the version 6.4.1 archive), which is part of `main`. Kept. |
| One `refs/codex/...` ref | An automatic checkpoint made by an AI coding assistant on the development PC. **Not development history.** It holds the git-ignored `outputs/` files (item import data). **Never push it** (document 09 #3). |
| Author "Your Name &lt;you@example.com&gt;" | Two commits made on a machine whose git identity was never set, most likely the Server PC: `e47b140` (menu correction, 29 Sep) and `c80c99a` (STN print addresses, 9 Dec) |
| No tags, no pull requests | Releases were never tagged. Both merges were done locally. |

Older documents in the repository:

| File | Covers |
|---|---|
| `README.md` | Version 6.4.1: SQLite test mode, Supabase, bills and payments, Render/Railway hosting. **Out of date** (document 09, documentation drift). |
| `DevlopmentDocs/Site-ERP_Blueprint.md` | The 2,270-line design plan for version 2, written before it was built. Useful for the intended business rules. Large parts were never built: finance, reports, scheduled audits, the audit trail, ReqFlow and SiteXpense links. |

---

## Phase 0: Version 6.4.1 archived (23 Sep 2026)

| Commit | What and why |
|---|---|
| `aebe2b1` | The whole earlier app, version 6.4.1, committed as the starting point. It had items, transactions, bills, payments, approvals, its own audit sessions and an `audit_logs` table (in its `001_init.sql`). Branch `site-erp-v2` still points here. |

## Phase 1: Version 2 foundation (25 Sep 2026)

| Commit | What and why |
|---|---|
| `5686b42` "15-09 prior keep" | The version 2 rebuild begins. New migration runner reading only `src/db/migrations/v2/`. Migrations 001–003: users, sites, site assignments, item masters, instances, movements, instance counters, issues. Dashboard and issues code. The runner never runs the old 6.4.1 migrations, so **`audit_logs` is never created from here on**, although `logAudit` stays in use. |
| `beffe9c` "items instance po and grn" | Migrations 004–008: vendors, purchase orders, goods receipts, GRN delivery fields, quantity per instance. GRN, PO and instance code (12,550 lines added). |

## Phase 2: Server testing baseline (28 – 30 Sep 2026)

The app was installed on the Server PC for testing in this phase.

| Commit | What and why |
|---|---|
| `7548ce3` | "Server testing baseline": migrations 009–010 (stock audits, stock transfers), adjustments, movements |
| `4c7d77f` | Setting renamed from `DATABASE_URL` to **`ERP_DATABASE_URL`**, because the Server PC's machine-wide `DATABASE_URL` belongs to another app |
| `4f9fd6a` | Label generation and printing |
| `e46f635` | Migration 011 (close inward, MIA), transfer register, item master ledger |
| `edd9618` | Item ledger corrections |
| `e47b140` | Menu correction, made on the Server PC ("Your Name") |
| `ddae349` | Merge of GitHub `main` into the local copy, to bring in `e47b140`. Branch `29-09` points here. |
| `355ff4b`, `c1182a4`, `9043a5f`, `33640ea` | Item master search, instance lookup, user editing for admins, better barcode page |

## Phase 3: Scanning-based receipts, QR labels and vendors (3 – 8 Oct 2026)

| Commit | What and why |
|---|---|
| `57e2719`, `bca689c` | Migrations 012–014. GRNs and direct receipts now go through receipt batches: labels are reserved, printed, then every label scanned before stock is created. Brand, batch, serial and dates for traceability. |
| `2b9604c`, `dafff6b` | Print and scan page improvements |
| `a8e25e3` | Item masters sorted by type. Also committed `outputs/item-master-import-20261005/APS08-Item-Master-Setup.xlsx` and `remaining-item-masters.sql`: a one-off import of item masters from the "APS 08 Inventory" list. These are partial data, not a complete copy of production. |
| `1d2576c` | Labels switched from barcodes to **QR codes** (bwip-js) |
| `403d82f` | QR label formatting. `outputs/` added to `.gitignore`, but the two files above stayed tracked. |
| `4b084d7` | Print page rewritten (869 lines) |
| `ebc36fc`, `4cf3723` | Migration 015: vendor compliance and banking (GST, PAN, Udyam, bank, certificates). Shared validation in `src/utils/vendorValidation.js`. |
| `f011b2b` | Fixed the order of query parameters in label lookups, which were wrong after a join was added. The message ("print permission revoke") does not describe it. |
| `3910a0b` | **Phone camera scanning** (`src/public/js/scanner.js`, `@zxing/library`) |

## Phase 4: Kits and batch issues (16 – 21 Oct 2026)

| Commit | What and why |
|---|---|
| `4506beb`, `ee228c4`, `8f63a71` | Migrations 016–019: kits (first by item master, then by physical instance), issue batches with staging and return scans. SQLite copies of migrations started here (016 onwards). |
| `d56007b` | Migration 020 (backfill `finalized_at`). Issue and receipt refinements, vendor form changes. |
| `8485a14`, `bb670ff` | Vendor list order, simpler instances page |
| `66db6b1`, `0c4e4ee`, `0b0aeb2` | **Version 6.4.1 removed**: its migrations, bills, reports, old inventory and audit routes and views were deleted. Three 6.4.1 repositories (`inventoryRepo`, `billRepo`, `auditSessionRepo`) and the scripts `verify.js` and `smoke-test.js` were left behind and still refer to the removed tables. |
| `0e9717e` | Label column CSS |
| `804ff9e` "t1" | Delete a single label, or discard a whole unfinished direct receipt |

## Phase 5: Camera speed, ledger filters and STN workflow (26 – 27 Oct 2026)

| Commit | What and why |
|---|---|
| `ec6ffa2`, `fae2fb1` | Faster camera scanning |
| `6f02730` | Filters on the item ledger page |
| `c511f3e`, `4660eb4`, `e0ba1fb`, `a1e4f66`, `bfe2319`, `6b6713d` | Stock transfer workflow reworked: adding items, dispatch, scan-in. The first three messages say "item master filtering" but changed the transfer code. |
| `fd5edcc`, `7589c53` | Migration 021: receiver notes per transfer item, receiving changes |

## Phase 6: Quality of life (13 Nov 2026)

| Commit | What and why |
|---|---|
| `5ac4d95` | Scanning one kit member adds the whole kit to an issue batch |
| `2cd6147` | **Admin can revert a dispatch** while the whole transfer is still in transit |
| `2c16dd2` | Kit return rules |
| `617a6a9` | Fix to the kit id in issue queries |

## Phase 7: Vendor registration (9 – 11 Dec 2026, branch `vender-registation`)

| Commit | What and why |
|---|---|
| `b56ff35` | Migrations 022–024. The **public vendor registration form**, invitation links (hashed and encrypted tokens, 5 submissions), vendor applications with approve and reject, and a rate limit per network address. |
| `c80c99a` | STN print shows both sites' addresses. Made on the Server PC ("Your Name"). |
| `125f878`, `7c55348` | Vendor Applications moved into the Vendors menu |
| `f86b3ab` | Stricter GSTIN and PAN checks and clean-up in both vendor forms |
| `3a7b7bf` | Upload handling reworked: registration allows up to 40 files |
| `66a246c` | Application page layout, and a `CAST(? AS BIGINT)` fix for PostgreSQL |
| `b38bf94` | Merge of `vender-registation` into `main`. This is the code documented in this pack. On 23 Dec 2026, PM2 showed 11 days of uptime, which fits a restart after this merge. |

## Outside this repository

| Date | Event |
|---|---|
| 19 Nov – 15 Dec 2026 | AppNote, a separate repository, was built. From its first commit (19 Nov 2026) it reads Site ERP's vendors through PostgreSQL foreign tables and inserts new vendors (document 06 §1). The link was tightened on 24 Nov 2026. No change to Site ERP's code was needed. |
| 22 Dec 2026 | All the company's apps, Site ERP among them, were copied with every branch to the company's private GitHub account `Software-Dharti`. The Server PC was switched to pull from it. |

---

## How to keep this logbook going

Add one section per release or group of changes, using this shape:

```text
## Phase 8: <short title> (<dates>)

| Commit | What and why |
|---|---|
| <hash> | <what changed, why, and any migration number> |
```

Write a commit message that says what changed. Set `git config user.name` and `user.email` on every machine you commit from, the Server PC included. Tag each production deployment (`git tag deploy-YYYY-MM-DD`, then push the tag to the company repository).
