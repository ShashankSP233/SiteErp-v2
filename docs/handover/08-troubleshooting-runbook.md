# 08. Troubleshooting Runbook

**First steps for any production problem:**

1. Run `pm2 status`. Is `SiteErp` online, and is its restart count climbing?
2. Run `pm2 logs SiteErp --lines 200`. Look for `Failed to start:`, `[error]` and `[pg]` lines.
3. Ask the user for the exact red message on the page, and which page and site they were on.

A red message at the top of a page is the app refusing something on purpose: a business rule. Read the message before treating it as a bug. Document 04 explains the rules behind most of them.

The line `[audit] failed: relation "audit_logs" does not exist` appears after almost every action. **It is expected** until document 09 #1 is fixed, and it is not the cause of any user's problem.

## Users can't reach the site

| Symptom | Likely cause | Fix |
|---|---|---|
| Nothing loads | Server PC off, PM2 process down, or PostgreSQL stopped | `pm2 status`, then `pm2 start SiteErp` (or recreate it, document 03 §2), then `pm2 save`. Read the log for start-up errors. |
| `ERR_CONNECTION_REFUSED` on port 8020 | Node not running, or listening on another port | `pm2 logs SiteErp --lines 50` should show `running on http://localhost:8020`. Check with `netstat -ano \| findstr :8020`. |
| Restart count keeps climbing; log repeats `Failed to start: …` | The app can't start: database unreachable, a failing migration, or a refused `.env` | See "Start-up and database" below |
| `EADDRINUSE` on 8020 after a restart | An old `node.exe` still holds the port | `netstat -ano \| findstr :8020` gives the PID. Check in Task Manager that it is Site ERP's Node, end it, then `pm2 restart SiteErp`. |
| Works on the Server PC, but not from office PCs | Windows Firewall | Add the port 8020 rule (document 03 §1). Check the IP is still `192.168.1.110`. |
| A page looks wrong after an update | The browser kept the old CSS or JavaScript | Ctrl+F5 |
| Disk full | `uploads\`, backups or PM2 logs have grown | Move old backups off the machine. `pm2 flush` empties the PM2 logs. |

## Start-up and database

| Message in the PM2 log | Cause | Fix |
|---|---|---|
| "Failed to start: SESSION_SECRET must be set to a strong unique value in production." | `NODE_ENV=production` and `SESSION_SECRET` is missing or the default | Put the value from the envelope back in `D:\SiteErp\.env`. **Don't invent a new one** (document 09 #14). |
| "Failed to start: DEFAULT_ADMIN_PASSWORD must be changed from the default in production." | `NODE_ENV=production` with the default admin password | Set a non-default `DEFAULT_ADMIN_PASSWORD` in `.env`. It is only used if the admin account is missing. |
| "Failed to start: DATABASE_URL must be set in production (Supabase/Postgres connection string)." | `ERP_DATABASE_URL` is missing. The message names the old setting and Supabase; both are out of date. | Put `ERP_DATABASE_URL` back in `.env`. Check PM2's working folder is `D:\SiteErp` (`pm2 describe SiteErp`). |
| "[local] No DATABASE_URL set — using the built-in SQLite engine…" | `.env` was not found, or has no `ERP_DATABASE_URL`, and `NODE_ENV` is not production. The SQLite mode does not work. | Stop. Fix `.env` or PM2's working folder, then restart. Delete any `D:\SiteErp\data\local.db` it created. |
| "Failed to start: … SSL …" and a hint to set `PGSSL="false"` | The app tried SSL against the local PostgreSQL | Set `PGSSL=false` in `.env` |
| "Failed to start: connect ECONNREFUSED 127.0.0.1:5432" (or similar) | PostgreSQL service stopped | Start it in `services.msc` (named like `postgresql-x64-18`), then `pm2 restart SiteErp` |
| "Failed to start: password authentication failed…" | The password in `ERP_DATABASE_URL` no longer matches | Compare with the envelope. If the `postgres` password was changed, update `.env`. |
| Failed to start: relation "…" already exists, or another SQL error | A migration file failed | Stop. Read which file in `src/db/migrations/v2/pg/` it is, and compare with `schema_migrations`. Don't edit tables by hand on production. Fix the migration on the development PC against a copy of the data, or restore from the backup (document 03 §5). |
| "[pg] idle client error: …" | A database connection dropped, for example during a PostgreSQL restart | Usually harmless. Restart the app if pages keep failing. |
| The app shows another app's data, or migrations fail with unknown tables | It points at the wrong database | Stop. Run the database check (document 03 §3). |

## Sign-in and sessions

| Symptom | Cause | Fix |
|---|---|---|
| "Invalid username or password." | Wrong password, or the account is inactive. Usernames are not case-sensitive. | An administrator opens **Users → Edit**: tick Active, or type a new password. The user must change it at the next sign-in. |
| "Too many login attempts. Please wait a few minutes and try again." | More than 10 attempts in 15 minutes for that username from that address | Wait 15 minutes, or `pm2 restart SiteErp` (the count is in memory) |
| Many users locked out at once through a public address | Behind Nginx without `NODE_ENV=production`, everyone appears to come from `127.0.0.1` | Restart to clear it, then see document 09 #8 |
| "Please login first." after a short time | The session ended (8 hours), or the session table was emptied | Sign in again |
| A page of only "Invalid request token" | The form's CSRF token is older than the session, for example a tab left open across a sign-out or a restore | Reload the page and submit again |
| Sent to Change Password on every page | The account must change its password | Change it (at least 8 characters) |
| A user still has old rights after an admin changed them | The session keeps the user as at sign-in | The user signs out and in again |
| No administrator can sign in | Passwords forgotten | Find the developer with database access. On the Server PC, from `D:\SiteErp`, set a temporary password with the app's own hashing: `node -e "require('dotenv').config(); const db=require('./src/config/db'); const {hashPassword}=require('./src/utils/password'); db.query('UPDATE users SET password_hash=?, must_change_password=true, is_active=true WHERE username=?',[hashPassword(process.argv[1]), process.argv[2]]).then(()=>db.close())" "<temporary password>" admin`. Sign in and change it at once. Don't leave the command in the shell history on a shared PC. |

## Access and "I can't see it"

| Symptom | Cause | Fix |
|---|---|---|
| A manager or operator sees no stock, receipts or transfers | No active site assignment (four accounts had none at handover, document 04 §1), or the site is INACTIVE | Admin: **Users → Sites** to assign one; **Sites** to check the status. The user then signs in again. |
| "You do not have access to this site." | The record belongs to a site the user isn't assigned to | Assign the site, or let a user of that site do it |
| "Access denied" page, or plain "Forbidden" | The role isn't allowed (document 04 §2) | Change the role, or ask someone with the right role |
| "An operator can only be assigned to one active site." | Operators have exactly one site | Remove the old assignment first, or make the user a manager |
| "Administrators have access to all sites and do not require a site assignment." | Tried to assign a site to an admin | Nothing to do: admins see all sites |

## Receipts, GRNs and labels

| Message | Meaning | What to do |
|---|---|---|
| "Only SENT or PARTIALLY_RECEIVED Purchase Orders can receive goods." | The PO is DRAFT, COMPLETED or CANCELLED | A manager sets the PO to SENT |
| "Receipt quantity for … cannot exceed the remaining Purchase Order quantity. Remaining: …" | More than was ordered | Receive the remainder only, or amend the PO (only possible in DRAFT; otherwise a new PO) |
| "Unit mismatch for …" | The GRN line's unit differs from the PO line | Use the PO line's unit |
| "Start printing the barcode labels before scanning them." | Labels prepared, but Print not pressed | Press Print labels first |
| "Scan all required barcodes before completing this GRN (x/y scanned)." | Some labels not scanned | Scan the rest. A lost label can be reprinted from the labels page. |
| "Prepare and scan this GRN's barcodes before completing it." | Receive pressed on a DRAFT | Prepare labels, print, scan, then receive |
| "Receipt #N for this site is still waiting for barcode scans. Resume it before starting another receipt; its barcode numbers are already reserved." | One unfinished direct receipt per site | Open receipt #N and finish it, or discard it (admin, manager or operator) |
| The camera button says "Camera access needs a secure (HTTPS) connection." | The page is plain `http://` on a phone | Type the code, use a USB scanner, or publish the app over HTTPS (document 09 #6) |
| A scanned label isn't found | The label belongs to another site, or the receipt was discarded | Check the code on **Inventory → Labels** (resolve) |

## Issues, returns and kits

| Message | Meaning | What to do |
|---|---|---|
| "This item is not consumable. The full quantity of … must be issued." | Non-consumables are issued whole | Issue the full quantity |
| "Instance … belongs to kit …. Issue it as part of an issue batch." | Kit members can't be issued alone | Use **Issues → new issue batch** |
| "Include all N instances in kit … before issuing this batch." | Part of a kit is missing from the batch | Scan the other members, or dismantle the kit first (manager) |
| A return scan is refused | The item wasn't issued in this batch, or was already returned or consumed | Open the issue batch and check each line's status |

## Transfers

| Message | Meaning | What to do |
|---|---|---|
| "This instance has … allocated to an active issue and cannot be transferred." | The item is out on an issue | Return it first |
| "This instance is already included in transfer STN-…" | It is on another transfer | Remove it from that transfer, or finish that one |
| "Only an admin can revert a stock transfer dispatch." | Revert is admin-only | Ask an admin |
| "Only a transfer that is still fully in transit can have its dispatch reverted." | Something was already received | Can't revert. Receive the rest, or close inward. |
| "This transfer cannot be closed from status …" | Close inward is only for IN_TRANSIT or PARTIALLY_RECEIVED | Nothing to close |
| Items show as MIA | Someone closed inward before scanning them | No screen reverses MIA. If the items turn up, record them with an adjustment and a clear reason, and tell the business contact. |

## Purchase orders, adjustments and audits

| Message | Meaning | What to do |
|---|---|---|
| "Only draft Purchase Orders can be edited." | The PO is past DRAFT | A manager can set it back to DRAFT with the status buttons. Be careful if it already has GRNs (document 09 #15). |
| "A Purchase Order must contain at least one item." | No lines | Add a line |
| "A reason is required for every inventory adjustment." | Empty reason | Type one |
| "Adjustment OUT cannot exceed available quantity (…)" | More than the instance holds | Adjust at most the current quantity |
| An audit shows MISSING items after completion | They were not scanned before Complete | Completing changes no stock. Investigate, then adjust if needed. |

## Vendors and vendor registration

| Message | Meaning | What to do |
|---|---|---|
| "This GST/PAN number already belongs to vendor …" | Duplicate vendor | Use the existing vendor, or correct the number |
| "Photo of the cancelled cheque is required." (and the other required-field messages) | The vendor master needs bank details and documents | Upload them. Vendors created by AppNote never have them (document 06 §1). |
| "Tax ID already belongs to … Resolve the duplicate before approval." | The application's GST or PAN matches an existing vendor | Reject the application, or fix the existing vendor first |
| "Could not retrieve this invitation link. Please generate a replacement invitation." | The stored link can't be decrypted, usually because `SESSION_SECRET` changed | Create a new invitation and send that |
| Vendor says the link doesn't open | The link points at `192.168.1.110` (internal only), or it has been used 5 times (410 "This registration link has expired") | Create a new link while using a public address, if one exists (document 06 §2) |
| Vendor sees "Only one vendor application can be submitted from this network address each minute." | Two submissions within a minute | Wait one minute |
| "Each file must be no larger than N MB." / "You can attach up to 40 files." / "Only image/PDF uploads are allowed." | Upload limits | Smaller files (or raise `MAX_UPLOAD_MB` in `.env` and restart), fewer files, or JPEG/PNG/WebP/PDF only |

## Unexpected errors

| Symptom | Cause | Fix |
|---|---|---|
| "Server error" page | An unexpected exception. The PM2 log has `[error] <message>`. | Read the message. Reproduce on the development PC with the same data if possible. |
| The kits page shows a raw database error | `/kits` sends the error text itself to the user | Read it, as above (document 09 #19) |
| AppNote shows no vendors | See document 06 §1, "When it breaks" | – |
