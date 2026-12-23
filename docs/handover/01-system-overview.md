# 01. System Overview

## What Site ERP is for

The company keeps stores at several sites. Site ERP records every physical thing in those stores, where it is, and what happened to it.

- **Item masters** describe *kinds* of thing, for example "PP Rope 32mm, unit MTR, consumable". Each has an item code such as `ROP-PP-ROPE-32MM`.
- **Instances** are the physical units. Every unit received gets its own instance code (`<item code>-0001`, `-0002`, …), which is also printed on its QR label. An instance has a current site, a quantity, a lifecycle status (for example ACTIVE, IN_TRANSIT, CONSUMED, MIA) and a condition (GOOD or DAMAGED).
- **Stock arrives** in one of two ways:
  - against a **purchase order** (PO), through a **goods receipt** (GRN),
  - as a **direct receipt** at a site.

  Either way, labels are printed and every label is scanned before the stock exists in the system.
- **Stock leaves or moves** in several ways:
  - through **issues** to an employee, project, department or other recipient, followed by returns or consumption,
  - through **stock transfers** between sites (STN), with dispatch, scan-in at the receiving site, and "missing in action" (MIA) for anything that never arrives,
  - through **adjustments**.
- **Kits** group several physical instances that always travel and get issued together.
- **Stock audits** are scanned counts of a site, which report matched, missing and unexpected items.
- **Vendors** are kept in a vendor master with GST/PAN, certificates and bank details. Managers can send a vendor a **registration link**. The vendor fills in a long registration form without an account, and a manager approves or rejects the application.
- **Every change of stock** is written to an append-only movement history (`inventory_movements`). The item ledger and movements pages read from it.

Each user has one role: administrator, manager, operator or viewer. Everyone except administrators sees only the sites assigned to them (document 04).

The app is version 2 of Site ERP, rebuilt from 23 Sep 2026 onwards. Version 6.4.1, the earlier app with bills, payments and approvals, is kept only as the first commit of the history (document 07). `package.json` still says version 6.4.1, and so does PM2.

## Architecture

```text
 Office browser (PC or phone)
        │  http://192.168.1.110:8020
        ▼
 ┌──────────────────────────── Server PC (Windows) ────────────────────────────┐
 │  PM2 process "SiteErp"  →  node D:\SiteErp\src\server.js                    │
 │     Express: Helmet → sessions → CSRF check → routes → EJS pages            │
 │     uploads written to D:\SiteErp\uploads                                   │
 │        │                                                                    │
 │        ▼                                                                    │
 │  PostgreSQL 18: database "siterp" (34 tables, sessions stored here too)     │
 │        ▲                                                                    │
 │        │  postgres_fdw foreign tables: read vendors, insert vendors         │
 │  AppNote (PM2 "appnote", database "approval_notes")                         │
 └─────────────────────────────────────────────────────────────────────────────┘
```

- **One process, server-rendered pages.** Every page is an HTML form that posts back to the server, which redirects with a success or error message. There is no separate frontend, no JSON API for the browser (two small JSON endpoints in vendor registration aside), and no build step.
- **Migrations run at every start.** `src/server.js` calls `runMigrations()` before listening. It applies any `.sql` file in `src/db/migrations/v2/pg/` that is not yet listed in the `schema_migrations` table (document 05 §4).
- **Sessions are stored in PostgreSQL** (table `user_sessions`), so a restart does not sign users out. A session lasts 8 hours.
- **The browser does the scanning and printing.** QR labels are drawn in the browser with bwip-js and printed from the browser's print dialog. Barcodes are read either by a USB/Bluetooth scanner that types into a text box, or by the phone camera through `@zxing/library`. The camera needs HTTPS (document 09 #6).
- **Site access is checked in the repositories.** Each `src/repositories/*Repo.js` file holds the SQL for one area and filters by the user's sites. Route files in `src/routes/` check the role, call the repository, and render a view.

## Technology stack

| Layer | Technology |
|---|---|
| Runtime | Node.js, at least 22.5 (`engines` in `package.json`). The development PC has Node 24.20.0 and npm 11.19.0. |
| Web framework | Express 4, with `express-ejs-layouts` (one layout: `src/views/layouts/main.ejs`) |
| Pages | EJS templates in `src/views/` (55 files), Bootstrap 5 served from `node_modules` at `/vendor/bootstrap` |
| Security middleware | Helmet with a Content-Security-Policy that uses a per-request nonce for scripts; own CSRF check (`src/middleware/csrf.js`); own in-memory rate limiter (`src/middleware/rateLimit.js`) |
| Sessions | `express-session` with `connect-pg-simple` (table `user_sessions`, created automatically) |
| Database | PostgreSQL through `pg` (pool of 10 connections). SQL is hand-written in the repositories. There is no ORM. |
| Passwords | scrypt from Node's `crypto` (`src/utils/password.js`) |
| Uploads | multer, to `uploads/` in the app folder (JPEG, PNG, WebP or PDF, `MAX_UPLOAD_MB` each, default 5) |
| Labels and scanning | bwip-js (QR codes), jsbarcode (served but QR is used since `1d2576c`), `@zxing/library` (phone camera) |
| Logging | morgan in `dev` format to the console, which PM2 writes to its log files. Registration tokens and CSRF tokens are masked in logged addresses. |
| Tests | `node --test`, one file `test/logic.test.js` (6 tests of helper functions) |
| Development | nodemon (`npm run dev`) |

## Repository map

```text
site-erp/
├── src/
│   ├── server.js                 Express app: middleware, route registration, start-up (migrations, first admin)
│   ├── config/
│   │   ├── env.js                Reads .env; refuses to start in production without safe values
│   │   └── db.js                 pg pool; query/one/many/tx helpers; "?" placeholders become $1, $2…
│   ├── db/
│   │   ├── setup.js              Migration runner and first-admin creation
│   │   └── migrations/v2/
│   │       ├── pg/               001–024: the real schema (PostgreSQL)
│   │       └── sqlite/           016–024 only: incomplete copies; the SQLite mode does not work
│   ├── middleware/               auth (requireAuth, requireRole), csrf, rateLimit, upload, errorHandler
│   ├── routes/                   18 route files that are in use (document 05 §2)
│   ├── repositories/             SQL per area. auditRepo writes audit_logs (missing table).
│   │                             inventoryRepo, billRepo, auditSessionRepo are version 6.4.1 leftovers, unused.
│   ├── utils/                    password.js, vendorValidation.js (in use); csv.js, finance.js (tests only)
│   ├── public/                   css/app.css; js/app.js, barcode.js, scanner.js (camera scanner)
│   └── views/                    EJS pages: auth, items, inventory, goods-receipts, purchase-orders,
│                                 vendors, vendor-applications, vendor-registration, sites, barcodes, errors
├── scripts/                      migrate.js, seed-admin.js (work); smoke-test.js, verify.js (6.4.1, broken, write data)
├── test/logic.test.js            6 unit tests
├── outputs/                      One-off item-master import files (git-ignored since 403d82f, but two files are tracked)
├── DevlopmentDocs/               Site-ERP_Blueprint.md: the design plan written before version 2 (not all built)
├── uploads/                      Uploaded files (git-ignored)
├── logs/                         Empty (git-ignored); PM2 keeps the real logs
├── .env.example                  Setting names (comments still mention Supabase)
└── package.json                  Scripts and dependencies
```

## Pages and who sees them

The menu is in `src/views/partials/nav.ejs`. Hiding a menu entry is not the protection: every route checks the role itself (document 04).

| Menu | Entry | Address | Shown to |
|---|---|---|---|
| Dashboard | – | `/` | Everyone signed in |
| Items | Item Masters | `/items` | Everyone |
| Items | Kits | `/kits` | Everyone |
| Inventory | Instances | `/inventory/instances` | Everyone |
| Inventory | Movements | `/inventory/movements` | Everyone |
| Inventory | Audits | `/inventory/audits` | Everyone |
| Inventory | Labels | `/inventory/labels` | Everyone |
| Inventory | Receive | `/inventory/receive` | Admin, manager, operator |
| Inventory | Issues | `/inventory/issues` | Admin, manager, operator |
| Inventory | Returns | `/inventory/returns` | Admin, manager, operator |
| Inventory | Adjustment | `/inventory/adjustment` | Admin, manager |
| Transfer | Stock Transfers | `/inventory/transfers` | Everyone |
| Transfer | Stock Receive | `/inventory/stock-receive` | Everyone |
| Transfer | Transfer Register | `/inventory/transfer-register` | Everyone |
| Purchase Orders | – | `/purchase-orders` | Everyone |
| Goods Receipts | – | `/goods-receipts` | Everyone |
| Vendors | Vendor List | `/vendors` | Everyone |
| Vendors | Vendor Applications | `/vendor-applications` | Admin, manager |
| Sites | – | `/sites` | Admin |
| Users | – | `/users` | Admin |
| Audit Trail | – | `/inventory/audits` | Admin, manager. Despite the name, it opens the stock audits page. There is no audit-log page. |
| (user menu) | Password, Logout | `/change-password`, `POST /logout` | Everyone |

The public vendor registration form at `/vendor-registration/<token>` has no menu entry. Only someone holding an invitation link can open it.

Bills, Approvals, Payables and Reports from version 6.4.1 are still in `nav.ejs`, inside an HTML comment. They have no routes.
