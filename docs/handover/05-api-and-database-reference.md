# 05. API and Database Reference

## 1. How requests are protected

Site ERP is a server-rendered web app, not a JSON API. Each endpoint below either renders an HTML page, or handles a form post and **redirects** with a one-time success or error message stored in the session. All routes are registered in `src/server.js`, in the order of section 2. The first route that matches wins.

Every request passes through these layers, in this order:

| Layer | Where | What it does |
|---|---|---|
| Helmet | `src/server.js` | Security headers. The Content-Security-Policy allows scripts only from the app itself or with the page's nonce, and images from the app or `data:`. |
| Static files | `src/public/`, `/vendor/bootstrap`, `/vendor/jsbarcode`, `/vendor/zxing`, `/vendor/bwipjs` | Served without signing in |
| Session | `express-session`, table `user_sessions` | Cookie: `httpOnly`, `sameSite=lax`, secure when the request is HTTPS (and, behind a proxy, only if `NODE_ENV=production`), 8 hours |
| CSRF | `src/middleware/csrf.js` | Every POST must carry the session's token as form field `_csrf`, query `_csrf` or header `x-csrf-token`. Otherwise: 403 page "Invalid request token". This applies to the public vendor form too. |
| Forced password change | `enforcePasswordChange` | A user with `must_change_password` is sent to `/change-password` from every page except it and `/logout` |
| Signed in | `requireAuth` | Not signed in → redirect to `/login` with "Please login first." |
| Role | `requireRole(...)`, or the custom `requireInventoryManager` / `requireAdjustmentManager` | Wrong role → 403 page "Access denied". The issue routes answer a plain-text "Forbidden" instead. |
| Site | Inside each repository | A record of a site the user is not assigned to → "You do not have access to this site." or "not found" |

Responses other than pages:

| Response | Meaning |
|---|---|
| Redirect with a red message | A business rule refused the action. The message is meant for the user (document 08 lists many). |
| 404 page | No route matched |
| 500 page "Server error" | An unexpected error. The log line starts with `[error]`. Outside `NODE_ENV=production` the page shows the error text. |
| 410 / 429 page | Vendor form: link expired, or the address submitted in the last minute (document 06 §2) |
| JSON | Only `POST /vendor-registration-links`, `POST /vendor-registration-links/:id/copy` and `GET /inventory/labels/resolve` |

## 2. Endpoints (117)

The 18 route files in use define **118 routes**. One of them, the second `GET /items` in `itemRoutes.js` (near line 366), can never be reached because the first one answers. That leaves **117 working endpoints**. The table shows who may call each one: **All** = any signed-in user, **A** = admin, **M** = manager, **O** = operator, **Public** = no sign-in.

### Auth and users (`authRoutes.js`, 13)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/login` | Public (signed-out only) | – |
| POST | `/login` | Public (signed-out only) | Rate limit: 10 tries per 15 minutes per address + username, in memory |
| POST | `/logout` | All | – |
| GET | `/change-password` | All | – |
| POST | `/change-password` | All | New password twice. The current password is not asked for. |
| GET | `/users` | A | – |
| GET | `/users/new` | A | – |
| POST | `/users` | A | – |
| GET | `/users/:id/sites` | A | – |
| POST | `/users/:id/sites` | A | Assign a site |
| POST | `/users/:userId/sites/:siteId/remove` | A | Ends the assignment (`assigned_until`) |
| GET | `/users/:id/edit` | A | – |
| POST | `/users/:id/edit` | A | Name, role, active, optional new password |

### Sites (`siteRoutes.js`, 5)

| Method | Path | Who |
|---|---|---|
| GET | `/sites` | A |
| GET | `/sites/new` | A |
| POST | `/sites` | A |
| GET | `/sites/:id/edit` | A |
| POST | `/sites/:id` | A |

### Dashboard (`dashboardRoutes.js`, 1)

| Method | Path | Who |
|---|---|---|
| GET | `/` | All |

### Item masters (`itemRoutes.js`, 9 defined, 8 reachable)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/items` | All | List, search and sort |
| GET | `/items/:id/ledger` | All | Movements of every instance of the item, with filters |
| GET | `/items/new` | A, M | – |
| POST | `/items` | A, M | – |
| GET | `/items/:id/edit` | A, M | – |
| POST | `/items/:id` | A, M | – |
| GET | `/items` | All | Second definition, unreachable |
| GET | `/inventory/instances/lookup` | All | Look up one instance by code |
| POST | `/inventory/instances/:id/details` | A, M | Brand, batch, serial, dates |

### Kits (`itemKitRoutes.js`, 4)

| Method | Path | Who |
|---|---|---|
| GET | `/kits` | All |
| POST | `/kits` | A, M |
| GET | `/kits/:id` | All |
| POST | `/kits/:id/dismantle` | A, M |

### Instances and direct receipts (`itemInstanceRoutes.js`, 9)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/instances` | All |
| GET | `/inventory/receive` | A, M, O |
| POST | `/inventory/receive` | A, M, O |
| GET | `/inventory/receive/:batchId/labels` | A, M, O |
| POST | `/inventory/receive/:batchId/print-labels` | A, M, O |
| POST | `/inventory/receive/:batchId/scan` | A, M, O |
| POST | `/inventory/receive/:batchId/labels/:labelId/delete` | A, M, O |
| POST | `/inventory/receive/:batchId/discard` | A, M, O |
| POST | `/inventory/receive/:batchId/complete` | A, M, O |

### Issues, issue batches and returns (`inventoryIssueRoutes.js`, 12)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/returns` | A, M, O |
| GET | `/inventory/returns/:batchId` | A, M, O |
| POST | `/inventory/returns/:batchId/scan` | A, M, O |
| GET | `/inventory/issue-batches/new` | A, M, O |
| POST | `/inventory/issue-batches` | A, M, O |
| GET | `/inventory/issue-batches/:batchId` | A, M, O |
| POST | `/inventory/issue-batches/:batchId/scan` | A, M, O |
| POST | `/inventory/issue-batches/:batchId/remove` | A, M, O |
| POST | `/inventory/issue-batches/:batchId/finalize` | A, M, O |
| GET | `/inventory/issues` | A, M, O |
| POST | `/inventory/issues` | A, M, O |
| POST | `/inventory/issues/:id/consume` | A, M, O |

### Movements (`inventoryMovementRoutes.js`, 1)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/movements` | All |

### Adjustments (`inventoryAdjustmentRoutes.js`, 2)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/adjustment` | A, M |
| POST | `/inventory/adjustment` | A, M |

### Stock audits (`inventoryAuditRoutes.js`, 5)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/inventory/audits` | All | – |
| POST | `/inventory/audits` | A, M | Start an audit |
| GET | `/inventory/audits/:id` | All | – |
| POST | `/inventory/audits/:id/count` | All | Record a scanned count, viewers included |
| POST | `/inventory/audits/:id/complete` | A, M | – |

### Stock transfers (`stockTransferRoutes.js`, 12)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/transfers` | All |
| GET | `/inventory/transfers/new` | A, M, O |
| POST | `/inventory/transfers` | A, M, O |
| GET | `/inventory/transfers/:id` | All |
| GET | `/inventory/transfers/:id/barcodes` | All |
| POST | `/inventory/transfers/:id/items` | A, M, O |
| POST | `/inventory/transfers/:id/items/:itemId/remove` | A, M, O |
| POST | `/inventory/transfers/:id/dispatch` | A, M, O |
| POST | `/inventory/transfers/:id/revert-dispatch` | A |
| POST | `/inventory/transfers/:id/receive` | A, M, O |
| POST | `/inventory/transfers/:id/receive-scan` | A, M, O |
| POST | `/inventory/transfers/:id/items/:itemId/receiver-note` | A, M, O |

### Stock receive (`stockReceiveRoutes.js`, 2)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/inventory/stock-receive` | All | Incoming transfers for the user's sites |
| POST | `/inventory/stock-receive/:transferId/close` | All | Close inward: unreceived items become MIA. No role check. |

### Transfer register (`stockTransferListRoutes.js`, 1)

| Method | Path | Who |
|---|---|---|
| GET | `/inventory/transfer-register` | All |

### Vendors (`vendorRoutes.js`, 8)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/vendors` | All | – |
| GET | `/vendors/new` | A, M | – |
| POST | `/vendors` | A, M | With GST, PAN and cheque uploads |
| GET | `/vendors/:id/documents/:kind` | A, M | `kind` is `gst`, `pan` or `cheque`. The file opens in the browser. |
| GET | `/vendors/:id` (digits only) | A, M | – |
| GET | `/vendors/:id/edit` | A, M | – |
| POST | `/vendors/:id` | A, M | – |
| POST | `/vendors/:id/status` | A, M | Activate or deactivate |

### Vendor registration (`vendorRegistrationRoutes.js`, 9)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/vendor-registration` | Public | Always the "link not valid" page (404) |
| GET | `/vendor-registration/:token` (64 hex characters) | Public | The registration form, or 410 if the link has expired |
| POST | `/vendor-registration/:token` | Public | Up to 40 files. One submission per address per minute. |
| POST | `/vendor-registration-links` | A, M | JSON: creates a link and returns its path |
| POST | `/vendor-registration-links/:id/copy` | A, M | JSON: returns the same link again (decrypted) |
| GET | `/vendor-applications` | A, M | – |
| GET | `/vendor-applications/:id` | A, M | – |
| GET | `/vendor-applications/:id/documents/:documentId` | A, M | Downloads the file |
| POST | `/vendor-applications/:id/decision` | A, M | Approve (creates the vendor) or reject |

### Purchase orders (`poRoutes.js`, 7)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/purchase-orders` | All | All sites |
| GET | `/purchase-orders/new` | A, M | – |
| POST | `/purchase-orders` | A, M | – |
| GET | `/purchase-orders/:id` | All | Not limited by site |
| GET | `/purchase-orders/:id/edit` | A, M | DRAFT only |
| POST | `/purchase-orders/:id` | A, M | DRAFT only. Deletes and re-adds the lines (not in one transaction). |
| POST | `/purchase-orders/:id/status` | A, M | Any status allowed |

### Goods receipts (`grnRoutes.js`, 14)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/goods-receipts` | All | – |
| GET | `/goods-receipts/new` | A, M, O | – |
| POST | `/goods-receipts` | A, M, O | – |
| POST | `/goods-receipts/:id/prepare-labels` | A, M, O | – |
| GET | `/goods-receipts/:id/labels` | All | – |
| POST | `/goods-receipts/:id/print-labels` | A, M, O | – |
| POST | `/goods-receipts/:id/scan` | A, M, O | – |
| POST | `/goods-receipts/:id/receive` | A, M, O | Creates the instances |
| GET | `/goods-receipts/:id` | All | – |
| GET | `/goods-receipts/:id/edit` | A, M, O | – |
| POST | `/goods-receipts/:id` | A, M, O | – |
| POST | `/goods-receipts/:id/lines` | A, M, O | No site check (document 09 #7) |
| POST | `/goods-receipts/:id/lines/:lineId/delete` | A, M, O | No site check (document 09 #7) |
| POST | `/goods-receipts/:id/cancel` | A, M, O | – |

### Labels (`labelRoutes.js`, 4)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/inventory/labels` | All | – |
| POST | `/inventory/labels/print` | A, M, O | Print a chosen set of labels |
| GET | `/inventory/labels/print/:instanceId` | A, M, O | Reprint one label |
| GET | `/inventory/labels/resolve` | All | JSON: what a scanned code is |

## 3. Database tables (34)

The 24 migrations create **32 tables**. Two more are made by the code: `schema_migrations` (the migration runner) and `user_sessions` (`connect-pg-simple`). Production has exactly these 34.

| Table | What it holds | Key columns |
|---|---|---|
| `users` | Accounts | `username` (unique, lower case), `password_hash` (scrypt), `role`, `is_active`, `must_change_password` |
| `sites` | Stores and project sites | `code`, `name`, `site_type`, `address`, `status` |
| `site_assignments` | Which user may see which site | `user_id`, `site_id`, `is_primary`, `assigned_from`, `assigned_until` (empty = current) |
| `item_masters` | Kinds of item | `item_code`, `name`, `category`, `unit`, `is_consumable`, `allows_partial_consumption`, `requires_instance_tracking`, `instance_quantity`, `instance_quantity_unit`, `reorder_level`, `status` |
| `item_instance_counters` | Next instance number per item master | `item_master_id`, `next_number` |
| `item_instances` | Physical units | `instance_code`, `barcode`, `item_master_id`, `site_id` (empty while in transit), `original_quantity`, `current_quantity`, `lifecycle_status`, `condition`, `brand`, `batch_number`, `serial_number`, `manufacture_date`, `expiry_date`, `received_grn_id` |
| `inventory_movements` | Append-only history of every stock change | `instance_id`, `movement_type`, `quantity`, `from_site_id`, `to_site_id`, `reference_type`, `reference_id`, `reason`, `performed_by`, `created_at` |
| `inventory_issues` | One issued instance | `issue_number`, `instance_id`, `site_id`, `issued_quantity`, `remaining_quantity`, `recipient_type`, `recipient_reference`, `status`, `batch_id` |
| `inventory_issue_counters` | Next issue number | `next_number` |
| `inventory_issue_batches` | A scanned group of issues | `recipient_type`, `recipient_reference`, `site_id`, `status`, `finalized_at` |
| `inventory_issue_batch_staged_instances` | Instances scanned into a batch, not yet issued | `batch_id`, `instance_id` |
| `inventory_issue_batch_kits` | Kits in a batch | `batch_id`, `kit_id` |
| `inventory_issue_batch_return_scans` | Return scans per issue | `batch_id`, `issue_id` |
| `item_kits` | Kits | `kit_code`, `name`, `status` |
| `item_kit_lines` | Instances in a kit | `kit_id`, `item_instance_id` |
| `item_kit_lines_master_legacy` | First kit design (kinds of item, not instances). Unused since migration 017. | `kit_id`, `item_master_id`, `quantity` |
| `vendors` | Vendor master. **AppNote reads and inserts rows here (document 06).** | `vendor_code` (unique), `name`, `gst_no`, `pan_no`, `tax_identifier` (older single field), `udyam_id`, `bank_account_no`, `bank_name`, `ifsc_code`, `gst_certificate_file`, `pan_certificate_file`, `cancelled_cheque_file`, `registration_data` (JSON from an approved application), `is_active` |
| `purchase_orders` | POs | `po_number`, `vendor_id`, `site_id`, `po_date`, `expected_delivery_date`, `status` |
| `purchase_order_lines` | PO lines | `purchase_order_id`, `item_master_id`, `ordered_quantity`, `unit` |
| `goods_receipts` | GRNs | `grn_number`, `purchase_order_id`, `site_id`, `status`, `delivery_reference`, `delivery_date`, `received_at` |
| `goods_receipt_lines` | GRN lines | `purchase_order_line_id`, `received_quantity`, `unit`, `item_condition`, `brand`, `batch_number`, `serial_number`, `manufacture_date`, `expiry_date` |
| `inventory_receipt_batches` | A label-print-scan cycle, for a GRN or a direct receipt | `source_type` (GRN or DIRECT), `goods_receipt_id`, `site_id`, `status`, `labels_printed_at` |
| `inventory_receipt_labels` | One label per unit to receive | `receipt_batch_id`, `instance_code`, `barcode`, `scanned_at`, `scanned_by` |
| `inventory_audits` | Stock counts | `name`, `site_id`, `audit_type`, `status`, `started_by`, `completed_by` |
| `inventory_audit_items` | Counted lines | `audit_id`, `instance_id`, `scanned_code`, `expected_quantity`, `counted_quantity`, `result` |
| `stock_transfers` | STNs | `transfer_number`, `from_site_id`, `to_site_id`, `status`, `dispatched_at`, `completed_at` |
| `stock_transfer_items` | Instances on an STN | `transfer_id`, `instance_id`, `quantity`, `status`, `received_at`, `mia_by`, `mia_at`, `mia_reason`, `receiver_notes` |
| `stock_transfer_counters` | Next STN number | `next_number` |
| `vendor_registration_links` | Invitation links | `token_hash` (SHA-256), `token_ciphertext` (AES-256-GCM, key from `SESSION_SECRET`), `vendor_name`, `vendor_email`, `submission_count`, `max_submissions` (5), `expired_epoch` |
| `vendor_applications` | Submitted registration forms | `company_name`, `contact_email`, `status` (pending, approved, rejected), `registration_data` (the whole form, as JSON), `vendor_id`, `invitation_link_id` |
| `vendor_application_documents` | Files uploaded with an application | `application_id`, `vendor_id`, `document_type`, `original_name`, `storage_name` (file name in `uploads\`) |
| `vendor_registration_rate_limits` | Last submission time per hashed address | `ip_hash`, `last_submitted_epoch` |
| `schema_migrations` | Applied migration files | `filename`, `applied_at` |
| `user_sessions` | Sessions | `sid`, `sess`, `expire` |

There is **no `audit_logs` table**, although `src/repositories/auditRepo.js` writes to it (document 09 #1).

Uploaded files are stored in `uploads\` under random names, for example `1765432100000-123456789.pdf`. The database holds the names: the vendor's `*_file` columns, and `vendor_application_documents.storage_name`. A database backup without `uploads\` therefore loses the documents.

## 4. Schema changes

The migration runner is `src/db/setup.js`. It is very simple:

- it reads every `.sql` file in `src/db/migrations/v2/pg/`, sorted by name,
- it skips files already listed in `schema_migrations`,
- it runs each new file in a transaction, then records its name.

It runs at **every app start** and with `npm run migrate`.

| File | What it does |
|---|---|
| `001_foundation.sql` | users, sites, site_assignments, item_masters, item_instances, inventory_movements |
| `002_item_instance_counters.sql` | Instance numbering per item master |
| `003_inventory_issues.sql` | Issues and the issue counter |
| `004_vendors.sql` | Vendors |
| `005_purchase_orders.sql` | POs and PO lines (its header comment wrongly says "Migration 004") |
| `006_goods_receipts.sql` | GRNs and GRN lines |
| `007_goods_receipt_fields.sql` | Delivery reference and date on GRNs |
| `008_item_instance_quantity_model.sql` | Quantity per instance; original and current quantity |
| `009_inventory_audits.sql` | Stock audits |
| `010_stock_transfers.sql` | Stock transfers and their counter |
| `011_stock_transfer_mia.sql` | MIA status, CLOSED transfers |
| `012_receipt_barcode_workflow.sql` | Receipt batches and labels |
| `013_receipt_label_print_tracking.sql` | Labels must be printed before scanning |
| `014_receipt_brand_traceability.sql` | Brand, batch, serial and dates for traceability on GRN lines, labels and instances |
| `015_vendor_compliance_banking.sql` | GST, PAN, Udyam, bank details, certificate files. Copies the old `tax_identifier` into `gst_no` or `pan_no`. |
| `016_kits.sql` | Kits (first design, by item master) |
| `017_kit_physical_instances.sql` | Kits by physical instance; renames the old lines table to `item_kit_lines_master_legacy` |
| `018_issue_batches.sql` | Issue batches, kits in a batch, return scans |
| `019_issue_batch_staging.sql` | Staged instances; `finalized_at` on batches |
| `020_backfill_finalized_issue_batches.sql` | Fills `finalized_at` for older batches |
| `021_stock_transfer_receiver_notes.sql` | Receiver notes per transfer item |
| `022_vendor_registration.sql` | Vendor applications, documents, rate limits; `vendors.registration_data` |
| `023_vendor_registration_links.sql` | Invitation links |
| `024_vendor_link_recopy.sql` | Encrypted token, so a link can be copied again |

Rules for a new migration:

1. Name it `025_<what>.sql`, so that it sorts after the last one. **Never edit a migration that has already run in production.** The runner would not run it again, so production and new installs would differ.
2. Don't put `BEGIN` and `COMMIT` in the file. The runner already wraps it in a transaction. Migrations 004 and 005 contain them. Their own `COMMIT` ended the runner's transaction early: they worked, but without the runner's protection.
3. There are no "down" migrations. Back up first (document 03 §5).
4. **Don't rename or drop columns of `vendors`** without changing AppNote at the same time (document 06 §1).
5. A failing migration stops the app from starting. PM2 then restarts it in a loop until the file is fixed.

The `src/db/migrations/v2/sqlite/` folder holds copies of 016–024 only. It is not used in production. Adding a SQLite copy of a new migration is not needed.

### Writing SQL in this code

- `db.query`, `db.one`, `db.many` and `db.tx` (`src/config/db.js`) replace **every `?`** in the SQL with `$1`, `$2`, …, including a `?` inside a string or a PostgreSQL JSON operator. Write parameters as `?` (or `$1`), and never put a literal `?` in SQL text.
- Use `db.tx(async (tx) => …)` whenever more than one row changes. Use `FOR UPDATE` when reading a row you are about to change, as the existing stock code does.
