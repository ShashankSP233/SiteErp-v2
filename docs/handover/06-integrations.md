# 06. Integrations

Site ERP calls no other system: it has no outgoing API calls, no e-mail, no SMS and no scheduled exports. Three things connect it to the outside:

1. **AppNote** reads and writes Site ERP's `vendors` table directly in PostgreSQL (§1).
2. **The vendor registration form** is a public page for people without an account (§2).
3. **The Server PC** is shared with the company's other apps: PostgreSQL, PM2 and Nginx (§3).

The design plan in `DevlopmentDocs/Site-ERP_Blueprint.md` mentions future links to ReqFlow and SiteXpense through APIs. None of these were built.

## 1. AppNote (approval notes) reads and adds vendors

**AppNote** is the company's approval note app: PM2 process `appnote`, database `approval_notes` on the same PostgreSQL, code at `D:\Projects\AppNote` on the development PC. It uses Site ERP's vendor master as its vendor directory. Shashank confirmed on 23 Dec 2026 that the two are connected in production. Everything below comes from AppNote's code (`src/db-setup-fdw.js`, `src/routes/notes.js`, `src/routes/quotations.js`, `src/routes/masters.js`, `src/routes/integrations.js`) and its `README.md`.

**Site ERP's own code contains nothing about AppNote.** The whole link lives in AppNote and in the database.

### How it is connected

```text
AppNote (approval_notes DB)                              Site ERP (siterp DB)
  schema fdw_siteerp.vendors        ──postgres_fdw──▶  public.vendors   (role approval_note_siteerp_ro:
                                                                         SELECT on the whole table, read-only)
  schema fdw_siteerp_write.vendors  ──postgres_fdw──▶  public.vendors   (role approval_note_siteerp_vendor_rw:
                                                                         SELECT on 7 columns, INSERT on 5 columns)
```

AppNote's one-time setup command (`npm run db:setup-fdw` in AppNote) did the following:

- created two PostgreSQL roles in the shared cluster, `approval_note_siteerp_ro` and `approval_note_siteerp_vendor_rw`,
- granted them rights on `siterp`'s `vendors` table: `CONNECT`, `USAGE` on schema `public`, and `USAGE` on the vendors id sequence for the insert role,
- made foreign tables in AppNote's database that point at `siterp.public.vendors`.

The roles' passwords are in AppNote's `.env`, not in Site ERP's. AppNote's README tells you to keep the administrator database addresses used for the setup out of `.env`.

### What AppNote does with it

| AppNote action | What happens in `siterp` |
|---|---|
| Vendor picker, vendor masters page, accounts views | Reads `vendors` live. The bank details are read live only for the accounts views. |
| Matching a quotation to a vendor | Looks up `vendors` by id, GSTIN (`gst_no` or `tax_identifier`) or name. Active vendors only. |
| A user **selects** a quotation's vendor that has a GSTIN or PAN and is not yet in Site ERP | **Inserts a row into `vendors`** with only `vendor_code`, `name`, `gst_no`, `pan_no` and `is_active = true`. AppNote calculates the next `VEN-` code itself, from the existing codes. |
| GSTIN or PAN already in Site ERP | Links the quotation to that vendor. An inactive match is not reactivated. |
| Site ERP unreachable | AppNote carries on: the selection is kept locally, and it reports that Site ERP could not be updated |

AppNote also copies vendor identity fields into its own table `source_vendors` when its `db-sync-siteerp.js` script is run. That script is not scheduled by any code in either repository.

### What this means for Site ERP

- **Columns AppNote needs.** AppNote's setup checks that `vendors` has all of these: `id`, `vendor_code`, `name`, `address`, `gst_no`, `tax_identifier`, `contact_person`, `phone`, `email`, `pan_no`, `udyam_id`, `bank_name`, `bank_account_no`, `ifsc_code`, `is_active`. Renaming or dropping any of them breaks AppNote's vendor pages. A new column is harmless. The foreign tables were imported once, so AppNote won't see a new column unless its foreign table is re-imported.
- **Vendors made by AppNote are incomplete.** They have no bank details, no certificates and no cheque photo. When someone opens such a vendor in Site ERP and saves it, Site ERP's rules require all of them (document 04 §4), so the form can't be saved until they are filled in. Expect such vendors to appear without anyone in Site ERP creating them.
- **Vendor codes can collide.** Site ERP takes a database lock (advisory lock 70010) while it picks the next `VEN-` code. AppNote does not take that lock. If both create a vendor at the same moment, one of them fails on the unique `vendor_code`. Site ERP then shows an error, and AppNote skips the insert. This is rare, and retrying works.
- **Renaming or restoring the database.** The foreign server points at the database name `siterp`. After a restore swap, see document 03 §5.
- **Site ERP's validation and rules don't run** for rows AppNote inserts. Only the database constraints do: the code must be unique and not blank, and the name must not be blank.

### When it breaks

| Symptom (in AppNote) | Check |
|---|---|
| No vendor suggestions, or AppNote errors on vendor pages | Is PostgreSQL running and `siterp` present? Was a column of `vendors` renamed? Was `siterp` restored or renamed? Rerun AppNote's FDW setup if needed (AppNote `README.md`). |
| "The vendor was selected in AppNote, but SiteERP could not be updated." | The insert role lost its rights, a `vendor_code` collided, or the database was unreachable. The selection itself is safe. Try again. |

## 2. The public vendor registration form

This is the only part of Site ERP meant for people outside the company. A manager creates an invitation on **Vendors → Vendor Applications** and sends the link to the vendor. The vendor fills in the form, with no account.

| Rule | Value | Where |
|---|---|---|
| Link | `/vendor-registration/<64 hex characters>`. The token is random (32 bytes). | `vendorRegistrationRoutes.js` |
| What is stored | The SHA-256 of the token, and the token encrypted with AES-256-GCM so that a manager can **copy the link again**. The key is derived from `SESSION_SECRET`. | `vendor_registration_links` |
| Submissions per link | 5, then the link expires (410 "This registration link has expired") | `max_submissions` |
| Time limit | **None.** A link with fewer than 5 submissions stays valid indefinitely. | – |
| Clean-up | Expired links are deleted 7 days after expiry. Rate-limit rows are deleted after 24 hours. A sweep runs every 6 hours, and whenever the applications list is opened. | `cleanupExpiredInvitations()` |
| Rate limit | One submission per minute per network address. The address is stored only as an HMAC keyed with `SESSION_SECRET`. Over the limit, the vendor sees 429 "Only one vendor application can be submitted from this network address each minute." | `vendor_registration_rate_limits` |
| Files | Up to 40 files, each at most `MAX_UPLOAD_MB` (default 5), of type JPEG, PNG, WebP or PDF, checked by type and extension. Stored in `uploads\`. | `src/middleware/upload.js` |
| Checks | GSTIN, PAN, IFSC and Udyam formats; required documents | `vendorRegistrationRoutes.js`, `vendorValidation.js` |
| Logging | The token is replaced by `[redacted]` in the request log | `src/server.js` |
| Company name on the form | "DDIL Procurement" | `src/views/vendor-registration/` |

**The link's address comes from the manager's browser.** The page builds it as "the address I am open at" plus the path (`src/views/vendor-applications/list.ejs`). A link created while using `http://192.168.1.110:8020` points at the office network and won't open for a vendor outside. To invite outside vendors, Site ERP must be published (§3), and managers must create links while using the public address.

The submitted data includes bank account numbers, PAN, GST and contact details. It is stored as plain JSON in `vendor_applications.registration_data` and, after approval, in `vendors.registration_data`. The files are stored in `uploads\`. Treat backups accordingly (document 03 §5).

## 3. The shared Server PC

| Shared part | What Site ERP uses | Watch out for |
|---|---|---|
| PostgreSQL 18 | Database `siterp` | The machine-wide `DATABASE_URL` belongs to another app. Use `ERP_DATABASE_URL` (document 03 §3). Several apps' databases share one server, so a heavy job in one slows the others. |
| PM2 | Process `SiteErp`, beside `InsiteFuel`, `RouteBack`, `siteroad`, `sitexpense`, `appnote`, `docai`, `reqflow-api` and `reqflow-web` | Run PM2 as the Windows user that owns it. `pm2 restart all` restarts every app. |
| Nginx | Not recorded whether it publishes Site ERP | Its configuration and certificate details are in `C:\webportal\nginx\config`. A public address needs a DNS record from the IT department, an Nginx `server` block that proxies to `127.0.0.1:8020`, and `NODE_ENV=production` in Site ERP's `.env`, so that the app trusts Nginx's forwarded address and marks cookies secure (document 09 #8). |
| `D:\backup` | Manual backups | Shared with the other apps' backups |
