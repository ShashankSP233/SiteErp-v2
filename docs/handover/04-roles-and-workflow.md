# 04. Roles, Permissions and Workflow

Every rule below is enforced on the server: in the route files (`src/routes/`) for roles, and in the repositories (`src/repositories/`) for sites and business rules. Hiding a button is never the protection.

## 1. The four roles

| Role | Who it is for | Sites |
|---|---|---|
| **admin** | Head office administrators. Manage sites and users, and can do everything else. | Sees **all** sites. Cannot be assigned to a site ("Administrators have access to all sites and do not require a site assignment."). |
| **manager** | Purchase and stores managers. Item masters, kits, POs, vendors, vendor applications, adjustments, stock audits, plus everything an operator does. | One or more assigned sites |
| **operator** | Store keepers at a site. Receipts, GRNs, labels, issues, returns, transfers. | Exactly **one** active site ("An operator can only be assigned to one active site."). It becomes their primary site automatically. |
| **viewer** | Read-only users | One or more assigned sites |

The role is stored in `users.role`, and the database allows only these four values. `requireRole(...)` (`src/middleware/auth.js`) does **not** let an admin through automatically. Every route lists `admin` explicitly where admins are allowed.

**Site access** comes from `site_assignments`: rows with `assigned_until` empty, on a site whose status is ACTIVE. Only an admin skips this check. A manager or operator **with no site assigned sees no stock, receipts, issues or transfers at all**. At handover, four accounts had no site:

- `admin_tmp`, a manager,
- `chinmay`, a manager,
- `nikki`, a manager,
- `operator`, an operator.

Purchase orders, vendors and item masters are not limited by site, so these users still see those.

**The session holds a copy of the user** taken at sign-in. A changed role, a deactivation or a new site list takes effect at the user's next sign-in. Sessions last 8 hours.

### Users at handover (23 Dec 2026)

| Username | Role | Sites assigned |
|---|---|---|
| `admin` | admin (System Administrator, assigned to a named user) | All sites |
| `admin_ho` | admin | All sites |
| `admin_tmp` | manager | 0 |
| `chinmay` | manager | 0 |
| `invtincharge_ara` | operator | 1 |
| `mansi` | manager | 3 |
| `nikki` | manager | 0 |
| `operator` | operator | 0 |
| `rahul` | manager | 2 |

All nine accounts are active, and there are no viewer accounts. The number of sites in production was not recorded at handover. The **Sites** page lists them.

## 2. Permission matrix

"Everyone" means any signed-in user, including viewers, limited to their sites where the data belongs to a site.

| Area | View | Create and change | Notes |
|---|---|---|---|
| Sign in, change own password | Everyone | Everyone | Changing your password does not ask for the current one (document 09 #9) |
| Users and site assignments | Admin | Admin | – |
| Sites | Admin | Admin | – |
| Dashboard | Everyone | – | Counts for the user's sites |
| Item masters, item ledger | Everyone | Admin, manager | – |
| Instance details (brand, batch, serial, dates) | Everyone | Admin, manager | `POST /inventory/instances/:id/details` |
| Kits | Everyone | Admin, manager (create, dismantle) | – |
| Direct receipt (`/inventory/receive`) | Admin, manager, operator | Admin, manager, operator | – |
| Labels: list, resolve a scanned code | Everyone | – | – |
| Labels: print | Admin, manager, operator | – | – |
| Issues, issue batches, returns, consumption | Admin, manager, operator | Admin, manager, operator | Other roles get a plain "Forbidden" page |
| Movements | Everyone | – | – |
| Adjustments | Admin, manager | Admin, manager | – |
| Stock audits | Everyone | Start and complete: admin, manager. **Record counts: everyone** | Viewers can record counts (document 09 #7) |
| Stock transfers | Everyone | Admin, manager, operator. **Revert dispatch: admin only.** | – |
| Stock receive (incoming transfers) | Everyone | **Close inward: everyone** with access to the site | Closing marks unreceived items MIA. No role check (document 09 #7). |
| Transfer register | Everyone | – | – |
| Purchase orders | Everyone (all sites) | Admin, manager | Not limited by site |
| Goods receipts | Everyone (their sites) | Admin, manager, operator | Line add and delete skip the site check (document 09 #7) |
| Vendors: list | Everyone | – | – |
| Vendors: detail, documents, create, edit, activate | Admin, manager | Admin, manager | – |
| Vendor registration links and applications | Admin, manager | Admin, manager | – |
| Vendor registration form | Anyone holding a valid link, no account | – | Public (document 06 §2) |

## 3. Numbers and codes

| What | Format | How it is made |
|---|---|---|
| Item code | Typed by the manager, for example `ROP-PP-ROPE-32MM` | Unique |
| Instance code and barcode | `<item code>-0001`, `-0002`, … The barcode is the same text. | Counter per item master (`item_instance_counters`), reserved when labels are prepared |
| GRN | `GRN-<year>-000001` | Highest existing number + 1 (document 09 #16) |
| Stock transfer | `STN-000001` | Counter table `stock_transfer_counters` |
| Issue | `ISS-000001` | Counter table `inventory_issue_counters` |
| Vendor code | `VEN-0001` | Taken from the latest vendor code, under a database lock (advisory lock 70010). AppNote makes codes the same way, without the lock (document 06). |
| PO number | Typed by the user | Unique |
| Kit code | Typed by the manager | Unique |

## 4. Status lifecycles

### Purchase orders (`purchase_orders.status`)

```text
DRAFT ──▶ SENT ──▶ PARTIALLY_RECEIVED ──▶ COMPLETED
  └──────────┴──────────────┴────────────▶ CANCELLED
```

- Only a DRAFT can be edited ("Only draft Purchase Orders can be edited."). A PO needs at least one line.
- Confirming a GRN sets PARTIALLY_RECEIVED or COMPLETED automatically, from the quantities received.
- The status buttons (`POST /purchase-orders/:id/status`) let a manager set **any** status at any time, including back to DRAFT from COMPLETED (document 09 #15).

### Goods receipts (`goods_receipts.status`) and receipt batches

```text
DRAFT ──prepare labels──▶ AWAITING_BARCODE_SCAN ──print──▶ scan every label ──receive──▶ RECEIVED
  └──────────────────────────────┴──────────────────────────────────────────────────────▶ CANCELLED
```

1. A GRN can only be made for a SENT or PARTIALLY_RECEIVED PO ("Only SENT or PARTIALLY_RECEIVED Purchase Orders can receive goods."), and only into the PO's site.
2. Each line's quantity must be in whole units of the item's unit, must not exceed the remaining PO quantity, and the unit must match the PO line ("Unit mismatch for …").
3. **Prepare labels** reserves the instance codes and creates a receipt batch (status AWAITING_SCAN) with one label per unit.
4. Labels must be **printed** before scanning ("Start printing the barcode labels before scanning them.").
5. Every label must be **scanned** ("Scan all required barcodes before completing this GRN (x/y scanned).").
6. **Receive** creates the instances at the site and writes a RECEIVE movement for each. Lines received as DAMAGED become QUARANTINED instances.

### Direct receipts (`/inventory/receive`)

The same label-print-scan cycle, without a PO (batch source DIRECT). The limits are:

- at most 100 rows per receipt,
- one unfinished receipt per site at a time ("Receipt #N for this site is still waiting for barcode scans. Resume it before starting another receipt; its barcode numbers are already reserved.").

A label can be deleted, or the whole unfinished receipt discarded (added in `804ff9e`).

### Instances (`item_instances.lifecycle_status`)

| Status | Meaning |
|---|---|
| ACTIVE | In stock at its site |
| IN_TRANSIT | Dispatched on a stock transfer, not yet received |
| QUARANTINED | Received damaged |
| CONSUMED | Fully used up |
| MIA | Missing in action: never arrived at the receiving site of a transfer |
| LOST, DISPOSED | Allowed by the database. No screen sets them today. |

`condition` is GOOD or DAMAGED.

### Movements (`inventory_movements.movement_type`)

The types are RECEIVE, ISSUE, CONSUME, RETURN, TRANSFER_OUT, TRANSFER_IN, ADJUSTMENT_IN, ADJUSTMENT_OUT and DISCARD. Rows are only ever added. Never edit or delete them, because the item ledger and movement pages are built from them.

### Issues and issue batches

```text
Issue (one instance):    OPEN ──▶ PARTIALLY_CONSUMED ──▶ CLOSED
                           └──────────────▶ RETURNED
Issue batch (scan list): OPEN ──▶ PARTIALLY_RETURNED ──▶ RETURNED
```

- An issue goes to a recipient type of PROJECT, EMPLOYEE, DEPARTMENT or OTHER, with a reference and a reason.
- Non-consumable items are issued whole ("This item is not consumable. The full quantity of … must be issued."). Consumables that don't allow partial consumption are consumed as soon as they are issued.
- An **issue batch** collects scanned instances, then is finalized in one step. An instance that belongs to a kit can only be issued in a batch, and the **whole kit** must be in it ("Include all N instances in kit … before issuing this batch."). Since `5ac4d95`, scanning one kit member adds the whole kit.
- Returns are scanned against the batch and go back to the site the item was issued from.

### Kits (`item_kits.status`: ACTIVE or INACTIVE)

A kit lists physical instances (`item_kit_lines`). Dismantling needs every member back at a site, with no open issue. The older table `item_kit_lines_master_legacy` is left over from the first kit design (migration 017) and is unused.

### Stock transfers (`stock_transfers.status`)

```text
DRAFT ──dispatch──▶ IN_TRANSIT ──scan in──▶ PARTIALLY_RECEIVED ──▶ RECEIVED
                        │                          │
                        └──────close inward────────┴──▶ CLOSED (items not scanned → MIA)
                        └──revert dispatch (admin, while nothing is received)──▶ DRAFT
```

- An instance can't be transferred while it is part of an active issue, or while it is on another transfer ("This instance is already included in transfer STN-…").
- The receiving site scans each item in. **Close inward** (Stock Receive page) marks every item not yet received as MIA, with a reason. Nothing in the app turns MIA back into stock or into LOST.
- After receipt, the receiver can add a note per item (migration 021).
- The transfer note can be printed with both sites' addresses (`c80c99a`).

### Stock audits (`inventory_audits.status`)

```text
IN_PROGRESS ──complete──▶ COMPLETED   (items never counted → MISSING)
```

- Counts are scanned, and each count gets a result: MATCHED, MISSING, UNEXPECTED, UNKNOWN or DUPLICATE.
- The audit types MANUAL, MONTHLY_FULL, DAILY_CHANGED and FIFTEEN_DAY_FULL are only labels. Nothing schedules audits.
- Completing an audit changes no stock: differences have to be fixed by an adjustment.
- The result RECHECK_REQUIRED is allowed by the database but never set.

### Adjustments

Admin or manager only, and always with a reason ("A reason is required for every inventory adjustment."). An OUT adjustment cannot exceed the instance's current quantity, and an IN adjustment cannot exceed its original quantity.

### Vendor applications (`vendor_applications.status`)

```text
Manager creates link ──▶ vendor submits form (up to 5 times per link) ──▶ pending ──▶ approved (creates vendor)
                                                                                └──▶ rejected
```

- Approval creates the vendor, with the next `VEN-` code, and keeps the whole form in `vendors.registration_data`. It is refused if the GST or PAN already belongs to a vendor ("Tax ID already belongs to … Resolve the duplicate before approval.").
- Uploaded documents are attached to the new vendor.
- Link rules are in document 06 §2.

### Vendor master rules (`src/utils/vendorValidation.js`)

A vendor needs:

- a name,
- a GST number with its certificate, or a PAN with its certificate (or both),
- a bank account number of 9 to 18 digits, the bank name and the IFSC code,
- a photo of the cancelled cheque.

A Udyam number is optional, but must have the right format if given. Vendors are never deleted: they are set inactive.

## 5. Other rules worth knowing

- Usernames are stored in lower case. Passwords need at least 8 characters, and nothing else is checked.
- When an admin sets a new password for a user, that user must change it at the next sign-in.
- The first admin account is created at start-up from `DEFAULT_ADMIN_USERNAME` if no user with that name exists. It must change its password at the first sign-in.
- Every form carries a CSRF token. A form left open across a sign-out, or one older than the session, gets the "Invalid request token" page. Reloading the page fixes it.
- Item masters can be marked consumable, partially consumable, and tracked per instance. They also have a quantity per instance, for example 1 instance = 50 MTR of rope (migration 008).
- `logAudit` is called for logins and most changes, but writes nothing (document 09 #1).
