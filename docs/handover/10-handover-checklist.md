# 10. Handover Checklist (Site ERP)

This records what was handed over on 23 December 2026, and what the developer who takes over Site ERP should do first. It was prepared before a replacement developer was appointed, so it is written for whoever takes over.

## A. Access

| # | Item | State at handover |
|---|---|---|
| A1 | Source code | GitHub `Software-Dharti/SiteErp-v2`, private, holding every branch. Work only from this repository. The public personal copy `ShashankSP233/SiteErp-v2` stays as it is. |
| A2 | `git remote` on the Server PC and the development PC | **Server PC:** `D:\SiteErp` already pulls from the company repository. **Development PC:** still points at the personal repository. Change it with `git remote set-url origin https://github.com/Software-Dharti/SiteErp-v2.git`. Push only branches, never the AI checkpoint ref (document 09 #3). |
| A3 | Server PC (`192.168.1.110`) | Windows login in the sealed envelope. PM2, PostgreSQL and Nginx run there. |
| A4 | PM2 | Process `SiteErp`. Run `pm2` as the same Windows user that set it up; otherwise `pm2 status` shows an empty list. |
| A5 | Production database | PostgreSQL 18, database `siterp`. The `postgres` password is in the envelope. Run the database check first (document 03 §3). |
| A6 | Site ERP administrator account | In the envelope. The `admin` account's password was set properly, and the account is assigned to a named user. |
| A7 | Nginx and certificates | `C:\webportal\nginx\config` on the Server PC. Whether Site ERP is published there was not recorded (document 03 §1). |
| A8 | DNS | Controlled by the IT department |
| A9 | Development PC | Stays with the company, with the code at `D:\Projects\site-erp` and a local database that is not a complete copy of production (document 02) |
| A10 | Linked app | AppNote, which reads and inserts Site ERP vendors (document 06 §1). Its code is at `D:\Projects\AppNote` and its database roles' passwords are in its own `.env`. |
| A11 | Business contacts | Vipul Save Sir (owner of all the company's web apps); Saurab Patki Sir, Head of the Purchase Department (Site ERP contact) |

## B. Sealed credentials envelope

Shashank is preparing one sealed envelope for all the company's web apps. For Site ERP it contains every item listed in document 00, "Credentials":

1. Server PC Windows login, and the remote-access method and login if one is used
2. PostgreSQL `postgres` password (production)
3. Production `.env` values: `SESSION_SECRET`, `ERP_DATABASE_URL`, `DEFAULT_ADMIN_PASSWORD`
4. Site ERP administrator account name and password
5. Login for the company GitHub account `Software-Dharti`
6. Development PC PostgreSQL password

No secrets are being rotated as part of this handover. Don't change `SESSION_SECRET` without reading document 09 #14.

## C. Knowledge transfer sessions

None are planned. This pack, the code and its history are the knowledge transfer. Questions can go to Shashank Singh Parihar at pariharsks@gmail.com.

## D. State at handover

| # | Item | Value |
|---|---|---|
| D1 | `main` on GitHub and the development PC | `b38bf94` (11 Dec 2026) |
| D2 | Server PC deployed commit | Not confirmed at handover. The database has all 24 migrations, which matches `b38bf94`. PM2 showed 11 days of uptime on 23 Dec 2026. Check with `git log -1 --oneline` in `D:\SiteErp`. |
| D3 | Uncommitted changes on the Server PC | Not recorded. Two commits in the history were made there (document 07). Check with `git status` before the first update. |
| D4 | Production database | `siterp`, 34 tables, migrations 001–024 applied, no `audit_logs` table |
| D5 | Production process | PM2 `SiteErp`, `node D:\SiteErp\src\server.js`, port 8020, `http://192.168.1.110:8020` |
| D6 | `NODE_ENV` and Node.js version on the Server PC | Not recorded. Check them (document 03 §1 and §3). |
| D7 | Branches | `main`, `vender-registation` (merged), `29-09` (GitHub only, merged), `site-erp-v2` (development PC only, the first commit). All are kept. |
| D8 | Tests on the development PC | `npm test`: 6 run, 6 pass. Every JavaScript file passes `node --check`, and all 55 EJS views compile. There is no typecheck or build step. |
| D9 | Backups | Manual and irregular, in `D:\backup` on the Server PC |
| D10 | Work in progress or promised to users | None. The last change, vendor registration, is merged into `main`. |
| D11 | Users | 9 accounts: 2 admins, 5 managers, 2 operators, no viewers (document 04 §1) |
| D12 | Integrations | AppNote reads and inserts vendors (document 06). Site ERP calls nothing else. |

## E. First tasks (suggested order)

1. **Point the development PC at the company repository** `Software-Dharti/SiteErp-v2` by updating `origin` (the Server PC is already switched), and push only branches from then on (document 09 #2, #3).
2. **Record the server's state**: run `git status` and `git log -1 --oneline` in `D:\SiteErp`, then check `NODE_ENV`, the Node.js version, and the database login user (document 03 §3, document 09 #8, #18).
3. **Make a full backup now**, database and `uploads\`, and copy it off the Server PC. Then schedule nightly backups and test a restore on the development PC (document 09 #4, document 03 §5).
4. **Create the `audit_logs` table** with migration `025_audit_logs.sql`, so that from then on actions are recorded (document 09 #1).
5. **Close the permission gaps**: close inward, audit counts, GRN lines, and the current password on password change (document 09 #7, #9).
6. **Tidy the user accounts** with the business contact: sites for managers without any, shared and temporary accounts (document 09 #12).
7. **Decide whether Site ERP should be published over HTTPS**, for phone scanning and outside vendors, and set `NODE_ENV=production` when it is (document 09 #6, #8).
8. **Delete `scripts/verify.js` and `scripts/smoke-test.js`** (document 09 #11).
9. Correct `README.md`, `.env.example` and the messages listed in document 09 (P3).

Before the first deployment of your own, read document 03 §4 through once, and practise a backup and restore on the development PC.

## Sign-off

This handover pack, the documentation and the setup it describes were prepared by Shashank Singh Parihar, outgoing developer, as a courtesy, and signed off by him on 23 December 2026.
