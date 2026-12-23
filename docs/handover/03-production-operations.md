# 03. Production Operations (Server PC)

> **Production is live and holds real stock records.** Store staff receive, issue and transfer stock during the working day, so pick a quiet time for any restart, update or database work, and always back up first. Migrations run by themselves every time the app starts.

## 1. The production setup

| Item | Value |
|---|---|
| Machine | Office **Server PC** (Windows), internal IP `192.168.1.110`. It hosts all the company's websites, each in `D:\<app folder>`. |
| App folder | `D:\SiteErp`, a git clone of the company repository `Software-Dharti/SiteErp-v2` |
| Node.js | The Server PC's own Node.js installation. Its version was not recorded at handover. Check it with `node --version`; it must be 22.5 or newer. |
| Process manager | **PM2**, process name `SiteErp` (id 2 in `pm2 list` on 23 Dec 2026). PM2 starts at boot. |
| How PM2 starts it | Script `D:\SiteErp\src\server.js`, interpreter `node`, no arguments. Not through `npm start`. |
| Port | **8020** |
| Settings | `D:\SiteErp\.env` (never overwrite it; never commit it). It holds the keys listed in document 02 §5. |
| Database | PostgreSQL 18 on the Server PC, database **`siterp`**, 34 tables. All 24 migrations are applied (the tables match the code; checked in pgAdmin on 23 Dec 2026). |
| Shared PostgreSQL | The same server holds the other apps' databases: `approval_notes` (AppNote), `insitefuel_v3`, `routeback`, `siteroad`, `siteroadv2`, `sitexpense` and `postgres` |
| Machine-wide `DATABASE_URL` | Set for another application. **Leave it alone.** Every app on the Server PC uses its own `<APP>_DATABASE_URL`. Site ERP reads `ERP_DATABASE_URL` only. |
| Uploaded files | `D:\SiteErp\uploads\`. Vendor GST/PAN certificates, cancelled cheques and every vendor registration document are stored here. **Not** in git. Back it up with the database. |
| Backups | `D:\backup` on the Server PC, made by hand (section 5) |
| Inside the office | `http://192.168.1.110:8020` (sign-in page `http://192.168.1.110:8020/login`) |
| From outside | No public address for Site ERP was recorded at handover. Nginx publishes the company's apps, and its configuration and certificate details are in `C:\webportal\nginx\config`. Look there for a `proxy_pass` to port 8020 to see whether Site ERP is one of them. |
| DNS | Controlled by the company's IT department |
| Linked app | **AppNote** (PM2 process `appnote`) reads and inserts rows in `siterp.vendors` (document 06) |
| Code on the server | Expected to be `main` at `b38bf94`. **Not confirmed at handover.** Run `git status` and `git log -1 --oneline` in `D:\SiteErp` before the first update (section 4, step 3). |

### How a request reaches Site ERP

```text
Office user ──▶ http://192.168.1.110:8020 ──▶ node D:\SiteErp\src\server.js (PM2 "SiteErp")
                                                  │
                                                  ▼
                                   PostgreSQL 18 "siterp" ◀── AppNote (vendor list)
```

If users in the office can't connect but the server itself can, port 8020 must be allowed through Windows Firewall:

```cmd
netsh advfirewall firewall add rule name="Site ERP" dir=in action=allow protocol=TCP localport=8020
```

### What the address means for vendors and phones

Two features depend on how users reach the app:

- **Vendor registration links** are built from the address the manager has open when creating the link. A link made at `http://192.168.1.110:8020` works only inside the office network. A vendor outside cannot open it (document 06 §2).
- **Phone camera scanning** needs a secure (HTTPS) page. On `http://192.168.1.110:8020` phones show "Camera access needs a secure (HTTPS) connection." Manual entry and USB scanners still work.

Both are listed in document 09 #6.

## 2. Day-to-day PM2 commands

Run these in PowerShell on the Server PC, as the Windows user that owns PM2:

```powershell
pm2 status                        # SiteErp should show "online"
pm2 logs SiteErp --lines 100      # every request, plus "[audit] failed", "[error]" and start-up lines
pm2 restart SiteErp               # users stay signed in (sessions are in the database)
pm2 stop SiteErp
pm2 start SiteErp
pm2 save                          # remember the process list for the next boot
pm2 describe SiteErp              # script path, working folder, restarts, log file paths
```

- Log files are in `%USERPROFILE%\.pm2\logs\`. `pm2 flush` empties them. Every page view and every file the browser loads is logged, so they grow steadily.
- **Every start runs pending migrations** before the app listens. A failed migration stops the start: the log shows `Failed to start: <message>` and PM2 restarts the process again and again. On 23 Dec 2026 PM2 showed 35 restarts in total and 11 days of uptime.
- A restart clears the failed sign-in counter, which is kept in memory.
- `.env` is read from the **working folder** PM2 starts the process in, which must be `D:\SiteErp` (shown as "exec cwd" in `pm2 describe SiteErp`).
- **Recreating the process** (only if it is missing from `pm2 status`):

  ```powershell
  cd D:\SiteErp
  pm2 start D:\SiteErp\src\server.js --name SiteErp --cwd D:\SiteErp
  pm2 save
  ```

- **Health check** from the Server PC:

  ```powershell
  curl.exe -I http://127.0.0.1:8020/login     # HTTP/1.1 200 OK
  curl.exe -I http://127.0.0.1:8020/          # 302 redirect to /login when not signed in
  ```

## 3. Before any database command: check the database and the mode

The machine-wide `DATABASE_URL` belongs to another app. In commit `4c7d77f` (28 Sep 2026) Site ERP's setting was renamed to `ERP_DATABASE_URL` for this reason. Before a restore, any `psql` work or a deployment with new migrations, run these from `D:\SiteErp`:

```powershell
node -e "require('dotenv').config(); console.log(new URL(process.env.ERP_DATABASE_URL).pathname.slice(1))"
node -e "require('dotenv').config(); console.log(process.env.NODE_ENV || '(not set)')"
```

The first must print `siterp`. If it prints anything else, or fails, stop. They print only the database name and the mode, never the password.

The second shows whether production runs with `NODE_ENV=production`. This was not recorded at handover. It matters for three things:

- the app trusts Nginx's forwarded address only in production,
- session cookies are marked secure only in production,
- error pages hide error details only in production.

PM2 can also set `NODE_ENV` itself. `pm2 env 2` lists the variables PM2 gives the process. Document 09 #8 explains what to do with the answer.

## 4. Deployment procedure

Development happens on the development PC. Changes are pushed to GitHub, then pulled onto the Server PC from the company repository.

### On the development PC first

```text
1. npm test passes (6 tests)
2. Feature tried locally with every role it affects (admin, manager, operator, viewer)
3. New migration? → numbered after 024, tried on a copy of production data,
   and checked that it does not rename or drop columns AppNote reads (document 06)
4. git diff reviewed; no .env, uploads\, outputs\ or data\ files staged
5. Pushed to the company repository (only branches; never --mirror)
```

### On the Server PC

1. **Pick a quiet time.** The app is unavailable for a few seconds.

2. **Back up** (section 5): the database and `uploads\`.

3. **Record the current state:**

   ```powershell
   cd D:\SiteErp
   git status            # must show no modified tracked files
   git log -1 --oneline  # note it: this is the rollback point
   ```

   If `git status` shows changed files, someone edited the server copy. Two commits in the history were made on a machine without a git identity, probably the Server PC (document 07). Commit or save those changes before pulling; don't discard them unread.

4. **Get the code:**

   ```powershell
   git pull origin main
   ```

5. **Dependencies,** if `package.json` or `package-lock.json` changed:

   ```powershell
   npm install --omit=dev
   ```

6. **Database check** (section 3), if the update adds files to `src/db/migrations/v2/pg/`.

7. **Restart and save:**

   ```powershell
   pm2 restart SiteErp
   pm2 save
   ```

   Migrations run now.

8. **Verify:**
   - `pm2 status` shows `online` and the restart count does not climb,
   - `pm2 logs SiteErp --lines 50` shows `Site ERP running on http://localhost:8020` and no `Failed to start`,
   - you can sign in and the changed feature works,
   - if a migration ran: `SELECT filename, applied_at FROM schema_migrations ORDER BY filename DESC LIMIT 3;` shows it,
   - AppNote still lists vendors (open a quotation's vendor picker in AppNote).

9. Tell users to refresh their browser. The CSS and JavaScript files have no version number in their address, so a browser may keep an old copy until Ctrl+F5.

**Rollback:**

- **Code only** (no migration ran): `git checkout <rollback commit>`, then `pm2 restart SiteErp`.
- **A migration ran:** there are no "down" migrations. Restore the database from the backup taken in step 2 (section 5), then check out the rollback commit and restart.

## 5. Backups (MANUAL: no schedule exists)

Backups are made by hand and kept in `D:\backup` on the Server PC. Shashank's practice was to back up the code more often than the database. Nothing in the repository makes backups, and no schedule exists. Whether earlier copies in `D:\backup` include `uploads\` was not recorded, so check before relying on them.

A complete Site ERP backup has two parts:

```powershell
$stamp = Get-Date -Format "yyyyMMdd_HHmm"
New-Item -ItemType Directory -Force "D:\backup\SiteErp_$stamp"
pg_dump -U postgres -Fc -f "D:\backup\SiteErp_$stamp\siterp.dump" siterp
robocopy D:\SiteErp\uploads "D:\backup\SiteErp_$stamp\uploads" /E
```

`pg_dump` asks for the `postgres` password (in the envelope). If `pg_dump` is not found, use the full path under `C:\Program Files\PostgreSQL\18\bin\`. Copy `D:\SiteErp\.env` into the same folder only if the folder will be kept as private as the envelope.

The database contains every user's password hash, and vendors' PAN, GST and bank account details. `uploads\` contains certificates and cancelled cheques. Keep backups as private as the envelope.

All backups are on the Server PC's own D: drive. **A backup on the same disk does not survive a disk failure.** Until a schedule and an off-machine copy exist (document 09 #4), copy the newest backup to another machine or drive every week.

### Restore

Stop the app first, so that nothing writes mid-restore. Then run the check in section 3. Restore into a fresh database first, which is safest:

```powershell
pm2 stop SiteErp
psql -U postgres -c "CREATE DATABASE siterp_restore;"
pg_restore -U postgres -d siterp_restore D:\backup\SiteErp_<stamp>\siterp.dump
# Check the restored data, then swap the databases (no connections may be open,
# so stop AppNote too: pm2 stop appnote):
#   ALTER DATABASE siterp RENAME TO siterp_old;
#   ALTER DATABASE siterp_restore RENAME TO siterp;
robocopy D:\backup\SiteErp_<stamp>\uploads D:\SiteErp\uploads /E
pm2 start SiteErp
pm2 start appnote
```

If the backup is older than the code, the missing migrations run by themselves at the start.

After a swap, check AppNote's vendor list. AppNote's database roles have settings and grants on the `siterp` database. A dump restored into a new database brings back the grants, but not the per-database role settings. If AppNote can no longer read or add vendors, rerun AppNote's one-time foreign-table setup (AppNote `README.md`, "Preparing Reqflow and SiteERP data sources").

**Test a restore** into a spare database on the development PC, so you know the backups actually work. No restore test is on record.

## 6. Routine maintenance

| When | Task |
|---|---|
| Before every update | Backup (section 5) |
| Weekly (until automated) | Copy the newest backup off the Server PC |
| Monthly | Check free space on D:. `uploads\` and the PM2 logs grow. Check `pm2 status` for the restart count. Read `pm2 logs SiteErp` for `[error]` lines. |
| On staff changes | An administrator adds users under **Users** and assigns sites under **Users → Sites**. There is no delete: to remove someone, edit them and untick Active. A changed role or deactivation takes effect at their next sign-in, up to 8 hours later (document 09 #10). |
| When a site opens or closes | An administrator adds or edits it under **Sites**. An INACTIVE site disappears from users' site lists. |
| When vendors register | Managers review **Vendors → Vendor Applications**. Invitation links expire after 5 submissions, and expired links are deleted 7 days later by a sweep every 6 hours. This needs no maintenance. |
| Sessions | `connect-pg-simple` deletes expired rows from `user_sessions` by itself |

There is no monitoring or uptime check. Users reporting a problem is currently the only alarm.
