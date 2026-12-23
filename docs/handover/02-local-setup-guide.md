# 02. Local Setup Guide (Development PC)

This takes a Windows PC from nothing to a running Site ERP. It takes about 20 minutes.

**The existing development PC stays with the company.** Everything below is already installed there, at `D:\Projects\site-erp`. That PC has its own local PostgreSQL database with 5 users, 6 sites, 132 item masters and 550 instances. This data is **not a complete or exact copy of production**. On that PC, skip to section 6. Use the full guide only for a new machine.

Never point a development PC at the production database. The app runs migrations against whatever database `.env` names as soon as it starts.

## 1. Install the tools

| Tool | Version used on the development PC | Check with |
|---|---|---|
| Node.js (includes npm) | 24.20.0, with npm 11.19.0. Anything from 22.5 works (`engines` in `package.json`). | `node --version` |
| PostgreSQL | 18 (the Server PC also runs 18) | `psql --version` |
| Git | any recent | `git --version` |
| PM2 | Only needed to imitate the server | `pm2 --version` |

When installing PostgreSQL, remember the password you give the `postgres` user.

## 2. Get the code

```powershell
cd D:\Projects
git clone https://github.com/Software-Dharti/SiteErp-v2.git site-erp
cd site-erp
```

The company repository is private, so sign in to GitHub with an account that has access to it.

## 3. Install packages

```powershell
npm install
```

This installs everything in `package.json` into `node_modules`, including Bootstrap, bwip-js and the camera scanner library, which the server serves to the browser from there. Nothing needs to be built.

## 4. Create the local database

```powershell
psql -U postgres -c "CREATE DATABASE siterp;"
```

Any name works. `siterp` matches production.

## 5. Create the `.env` file

```powershell
copy .env.example .env
notepad .env
```

`.env` lives in the top folder of the project and is git-ignored. The app reads it with `dotenv` from the folder it is **started in**. Set:

| Key | What to put |
|---|---|
| `NODE_ENV` | `development`. With `production` the app refuses to start unless the secret and admin password below are changed from their defaults (`src/config/env.js`). |
| `APP_NAME` | The name shown in the menu bar. Without it, the default is `Site ERP`. |
| `PORT` | The port to listen on. Without it, the default is 3000. |
| `SESSION_SECRET` | Any long random string. It signs session cookies and also encrypts vendor invitation links (document 09 #14). |
| `ERP_DATABASE_URL` | A `postgresql://` URL for the local database, with the local `postgres` password. **Not** `DATABASE_URL`: the app ignores that name. |
| `PGSSL` | `false` for a local PostgreSQL. `auto` (the default) also turns SSL off when the URL points at `localhost` or `127.0.0.1`. |
| `DEFAULT_ADMIN_USERNAME` | The administrator account created on the first start, for example `admin` |
| `DEFAULT_ADMIN_PASSWORD` | Its first password. It must be changed at the first sign-in. |
| `MAX_UPLOAD_MB` | Largest upload in megabytes. The default is 5. |

The comments in `.env.example` still describe Supabase, a hosted database used before version 2. Ignore them: the app uses a normal PostgreSQL.

If `ERP_DATABASE_URL` is empty, the app tries a built-in SQLite mode (`./data/local.db`). **That mode does not work** with version 2. Only migrations 016–024 exist for SQLite, and much of the SQL is PostgreSQL-only. Always set `ERP_DATABASE_URL`.

## 6. Run it

```powershell
npm run dev     # restarts automatically when a file changes (nodemon)
npm start       # plain start, as on the server
```

On the first start the console shows:

```text
[db] DATABASE_URL set — using PostgreSQL. Applying migrations…
Admin ready: <username> / <password> (you'll set a new password on first login).
Site ERP running on http://localhost:<port>  (database: pg)
```

The first line says `DATABASE_URL` but means `ERP_DATABASE_URL`. The "Admin ready" line appears only when the admin account is created, and it prints that password to the console (document 09 #13).

Open `http://localhost:<port>/login`, sign in as the admin account, and set a new password. Then:

1. Create a site under **Sites**.
2. Create users under **Users** and assign them sites.
3. Add item masters under **Items**.

To try anything that needs a role other than admin, create a user with that role and assign it a site.

`npm run migrate` applies migrations without starting the server. `npm run seed` does the same and then creates the admin account if it is missing. Both use the same `.env`.

## 7. Phone camera scanning on the development PC

The camera scanner only works on a secure page: `https://…`, or `http://localhost` on the same machine. On `http://<PC address>:<port>` from a phone, the browser blocks the camera and the page says "Camera access needs a secure (HTTPS) connection." Typing or a USB scanner still works. To try the camera, open the page on the PC itself, or put the app behind HTTPS.

## 8. Before every commit

```powershell
npm test
```

This runs `node --test test/*.test.js`: 6 tests, all passing at handover. They cover only helper functions, such as password hashing and number formatting, not the routes. So also:

1. Try the change in the browser with every role it affects (admin, manager, operator, viewer).
2. Check that a non-admin user cannot reach another site's data by changing an id in the address bar.
3. If you added a migration, start the app against a copy of the data and read the console. A failed migration stops the start.
4. Run `git status` and `git diff --staged`. Check that no `.env`, `uploads/`, `outputs/` or `data/` files are staged. `data/` is **not** in `.gitignore`.

There is no typecheck, no linter and no build step. A quick syntax check of every file is:

```powershell
git ls-files "*.js" | ForEach-Object { node --check $_ }
```

**Do not run `npm run smoke` or `npm run verify`.** They were written for version 6.4.1. They write test rows to the database in `.env`, then fail (document 09 #11).

## 9. Handy commands

| Task | Command |
|---|---|
| Which migrations has the local database applied? | `psql -U postgres -d siterp -c "SELECT * FROM schema_migrations ORDER BY filename;"` |
| Reset a forgotten password | Another administrator opens **Users → Edit** and types a new password. The user must change it at the next sign-in. If no administrator can sign in, see document 08, "Sign-in and sessions". |
| Start from an empty local database | `DROP DATABASE` and `CREATE DATABASE`, then `npm start` (all migrations run, and the admin is created) |
| Copy production data for testing | Make a `pg_dump` on the Server PC (document 03 §5), then restore it into a **differently named** local database. Copy `uploads\` too if you need the documents. The data contains vendors' bank details, so delete the copy when done. |
| See the routes of one area | Open the matching file in `src/routes/` (document 05 §2 lists them) |
