# Site ERP Handover Pack: Start Here

| Item | Detail |
|---|---|
| **Project** | Site ERP (version 2), the company's multi-site inventory and procurement system: barcoded items, purchase orders, goods receipts, issues, site-to-site transfers, stock counts and vendors |
| **Prepared by** | Shashank Singh Parihar (outgoing developer) |
| **Prepared on** | 23 December 2026 |
| **Code state documented** | `main` at commit `b38bf94` (11 Dec 2026, merge of the vendor registration module) |
| **Production state** | The Server PC runs the app from `D:\SiteErp` under PM2 (process `SiteErp`), on database `siterp`. Its 34 tables match the 24 migrations in the code (checked in pgAdmin on 23 Dec 2026). Whether the server's code is exactly `b38bf94` was not confirmed at handover (document 10, D2). |

---

## What this pack is

This folder is everything the developer responsible for Site ERP needs. It covers:

- how to run it,
- how production is set up,
- how the business rules work,
- what has changed and why,
- what breaks and how to fix it,
- what is still risky.

It reflects the code as it was on the date above. Every rule described here was checked against the source code and the git history, not taken from memory. Facts about the Server PC that are not in the code were supplied by Shashank Singh Parihar on 23 December 2026, partly as screenshots of PM2, pgAdmin and the app's Users page.

**No passwords, keys or secrets are written in this pack.** They are in a separate sealed envelope (see "Credentials" below).

## Reading order

| # | Document | Read it when |
|---|---|---|
| 00 | Start Here (this page) | First |
| 01 | [System Overview](01-system-overview.md) | Day 1: what Site ERP is and how it is built |
| 02 | [Local Setup Guide](02-local-setup-guide.md) | Day 1: get it running on the development PC |
| 03 | [Production Operations](03-production-operations.md) | Before you touch the Server PC |
| 04 | [Roles and Workflow](04-roles-and-workflow.md) | Before changing any business rule |
| 05 | [API and Database Reference](05-api-and-database-reference.md) | While coding |
| 06 | [Integrations](06-integrations.md) | Before changing the `vendors` table, or anything the outside world can reach |
| 07 | [Change History / Logbook](07-change-history-logbook.md) | To understand why the code looks the way it does |
| 08 | [Troubleshooting Runbook](08-troubleshooting-runbook.md) | When something breaks |
| 09 | [Known Issues and Risks](09-known-issues-and-risks.md) | Week 1: what to fix first |
| 10 | [Handover Checklist](10-handover-checklist.md) | To see what was handed over and what to do first |

Printed copies are in `print/`: one PDF per document, plus `Site-ERP-Handover-Pack-COMPLETE.pdf`, which holds all eleven in order. To regenerate them after editing, see `_tools/README.md`.

The existing documents in the repository (`README.md` and `DevlopmentDocs/Site-ERP_Blueprint.md`) are left as they were. They describe the older version 6.4.1 and a design plan, not the app as it runs today. Document 09 lists the statements in them that are out of date.

## Site ERP at a glance

- **What it does:** Every physical item the company stocks is recorded as its own **instance** with a printed QR label, for example `ROP-PP-ROPE-32MM-0004`. Stock arrives against a purchase order through a goods receipt (GRN), or as a direct receipt. Labels are printed and scanned before the stock counts. From then on it is issued to people or projects, returned, consumed, moved between sites with a stock transfer note (STN), counted in stock audits and adjusted. Vendors are kept in a vendor master. Outside vendors can register themselves through an invitation link.
- **Who uses it:** 9 user accounts at handover: 2 administrators, 5 managers and 2 operators. The main business contact besides the owner is the Head of the Purchase Department.
- **Where it runs:** On the office **Server PC** (`192.168.1.110`) at `D:\SiteErp`, kept running by **PM2** as process `SiteErp`. Inside the office it is reached at `http://192.168.1.110:8020`. The only address recorded for it is this internal one (document 03 §1).
- **Built with:** JavaScript on Node.js. An Express server renders HTML pages with EJS templates and Bootstrap. It uses PostgreSQL and needs no build step.
- **Talks to:** **AppNote**, the company's approval note app. AppNote reads Site ERP's vendor list straight from the `siterp` database, and adds new vendors to it (document 06). Site ERP itself calls no other app. It shares the Server PC and its PostgreSQL with the company's other web apps.
- **Source code:** GitHub `Software-Dharti/SiteErp-v2`, the company's **private** repository, which holds every branch. The Server PC already pulls from it. A public copy remains on Shashank's personal account `ShashankSP233/SiteErp-v2`.
- **Development PC path:** `D:\Projects\site-erp`. The development PC stays with the company. It still points at the personal repository (document 10, A2).

## The five things that will hurt you if you don't know them

1. **There is no audit trail.** The code tries to record every login and change in a table called `audit_logs`, but no migration creates that table. Every attempt fails, and the PM2 log shows `[audit] failed: relation "audit_logs" does not exist`. The app works, but nothing records who did what (document 09 #1).
2. **AppNote reads and writes Site ERP's `vendors` table directly.** Renaming or dropping a column of `vendors`, or renaming the `siterp` database, breaks AppNote without any error in Site ERP. AppNote also creates vendors here that have no bank details or certificates (document 06).
3. **Check the database before any database command.** The Server PC has a machine-wide `DATABASE_URL` that belongs to another app. Site ERP reads only `ERP_DATABASE_URL` from `D:\SiteErp\.env`. Migrations run **automatically every time the app starts**, so a wrong `.env` changes the wrong database at the next restart (document 03 §3).
4. **Back up before every update, and take the `uploads` folder with the database.** Backups are made by hand, the database less often than the code, and they sit on the Server PC's own D: drive. Vendor certificates, cheque photos and registration documents exist only in `D:\SiteErp\uploads` (documents 03 §5 and 09).
5. **Two npm scripts write to whatever database `.env` names.** `npm run verify` and `npm run smoke` belong to the old version 6.4.1. They insert test data and then fail. Never run them on the Server PC (document 09 #11).

## Credentials (sealed envelope)

Shashank is preparing **one sealed envelope for all the company's web apps**. The Site ERP items in it are:

| Item | What it opens |
|---|---|
| Server PC Windows login, and the remote-access method and login if one is used | The Server PC (`192.168.1.110`), PM2, Nginx config at `C:\webportal\nginx\config` |
| PostgreSQL `postgres` user password (production) | The PostgreSQL 18 server shared by all apps on the Server PC, including `siterp` |
| Production `.env` values: `SESSION_SECRET`, `ERP_DATABASE_URL`, `DEFAULT_ADMIN_PASSWORD` | What `D:\SiteErp\.env` holds |
| Site ERP administrator account name and password | Every admin page in the app |
| Login for the company GitHub account `Software-Dharti` | The source code |
| Development PC PostgreSQL password | The local database used by `D:\Projects\site-erp` |

The AppNote passwords that let AppNote reach `siterp` are stored in AppNote's own `.env`, not in Site ERP's. They belong with the AppNote items in the same envelope.

DNS for the company's domains is controlled by the company's **IT department**, not by the developer.

No secrets are being rotated as part of this handover. **Never change `SESSION_SECRET`** without reading document 09 #14 first: it also encrypts the vendor invitation links.

## Contacts

| Role | Name | Contact |
|---|---|---|
| Owner of Site ERP and of all the company's web apps | Vipul Save Sir | In the office |
| Business contact for Site ERP | Saurab Patki Sir, Head of the Purchase Department | In the office |
| DNS and network | IT department | In the office |
| Outgoing developer | Shashank Singh Parihar | pariharsks@gmail.com |

All the company's websites are hosted on the Server PC. The developer is responsible for every task relating to them.
