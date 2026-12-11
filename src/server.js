const express = require('express');
const path = require('path');
const crypto = require('crypto');
const session = require('express-session');
const helmet = require('helmet');
const morgan = require('morgan');
const expressLayouts = require('express-ejs-layouts');
const env = require('./config/env');
const db = require('./config/db');
const { runMigrations, ensureAdmin } = require('./db/setup');
const { attachUser, enforcePasswordChange } = require('./middleware/auth');
const { csrf } = require('./middleware/csrf');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
if (env.isProduction) app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/main');

// Static template global (available in every render, including the layout).
app.locals.appName = env.appName;

// express-ejs-layouts passes render *options* (not res.locals) to the layout,
// so merge res.locals into the options for every render. This makes currentUser,
// error, success, csrfToken, appName, etc. available inside the layout/partials.
app.use((req, res, next) => {
  const inner = res.render.bind(res);
  res.render = (view, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    return inner(view, Object.assign({}, res.locals, options || {}), callback);
  };
  next();
});

app.use((req, res, next) => { res.locals.cspNonce = crypto.randomBytes(16).toString('base64'); next(); });
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"],
      upgradeInsecureRequests: null
    }
  }
}));
morgan.token('url', (req) => String(req.originalUrl || req.url)
  .replace(/(\/vendor-registration\/)[a-f0-9]{64}(?=\/|\?|$)/g, '$1[redacted]')
  .replace(/([?&]_csrf=)[^&]+/g, '$1[redacted]'));
app.use(morgan('dev'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
try {
  const bootstrapDist = path.join(path.dirname(require.resolve('bootstrap/package.json')), 'dist');
  app.use('/vendor/bootstrap', express.static(bootstrapDist));
} catch (_) { console.warn('[warn] bootstrap not found — run "npm install".'); }

try {
  const jsBarcodeDist = path.join(
    path.dirname(require.resolve('jsbarcode/package.json')),
    'dist'
  );

  app.use(
    '/vendor/jsbarcode',
    express.static(jsBarcodeDist)
  );
} catch (_) {
  console.warn(
    '[warn] jsbarcode not found — run "npm install".'
  );
}

try {
  app.use('/vendor/zxing', express.static(path.join(__dirname, '..', 'node_modules', '@zxing', 'library', 'umd')));
} catch (_) { console.warn('[warn] @zxing/library not found — run "npm install".'); }

try {
  // bwip-js does not export its package.json, so resolve its Node entry point
  // and serve the browser bundle from the same dist directory.
  const bwipJsDist = path.dirname(require.resolve('bwip-js'));

  app.use('/vendor/bwipjs', express.static(bwipJsDist));
} catch (_) {
  console.warn('[warn] bwip-js not found — run "npm install".');
}

// Sessions: Postgres-backed in pg mode (multi-instance safe); in-memory for the
// local PGlite test mode (fine for a single local process).
const sessionOptions = {
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 8 * 60 * 60 * 1000 }
};
if (db.backend === 'pg') {
  const pool = db.pool; // getter initializes the pool on access
  if (pool) {
    const pgSession = require('connect-pg-simple')(session);
    sessionOptions.store = new pgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true });
  } else {
    console.warn('[warn] Postgres pool unavailable — falling back to in-memory sessions for this run.');
  }
}
app.use(session(sessionOptions));
app.use(attachUser);
app.use(csrf);
app.use(enforcePasswordChange);
app.use((req, res, next) => { res.locals.appName = env.appName; next(); });


// ============================================================
// SITE-ERP V2
// ============================================================

app.use(require('./routes/authRoutes'));
app.use(require('./routes/siteRoutes'));
app.use(require('./routes/dashboardRoutes'));
app.use(require('./routes/itemRoutes'));
app.use(require('./routes/itemKitRoutes'));
app.use(require('./routes/itemInstanceRoutes'));
app.use(require('./routes/inventoryIssueRoutes'));
app.use(require('./routes/inventoryMovementRoutes'));
app.use(require('./routes/inventoryAdjustmentRoutes'));
app.use(require('./routes/inventoryAuditRoutes'));
app.use(require('./routes/stockTransferRoutes'));
app.use(require('./routes/stockReceiveRoutes'));
app.use(require('./routes/stockTransferListRoutes'));
app.use(require('./routes/vendorRoutes'));
app.use(require('./routes/vendorRegistrationRoutes'));
app.use(require('./routes/poRoutes'));
app.use(require('./routes/grnRoutes'));
app.use(require('./routes/labelRoutes'));


// V1 modules temporarily disabled while V2 is rebuilt.
//
// app.use(require('./routes/inventoryRoutes'));
// app.use(require('./routes/billRoutes'));
// app.use(require('./routes/poRoutes'));
// app.use(require('./routes/vendorRoutes'));
// app.use(require('./routes/labelRoutes'));
// app.use('/inventory-audit', require('./routes/auditRoutes'));

app.use(notFound);
app.use(errorHandler);

async function start() {
  if (db.backend === 'sqlite') {
    console.log('[local] No DATABASE_URL set — using the built-in SQLite engine for local testing.');
    console.log('[local] Data is stored in ./data/local.db (delete it to reset).');
  } else {
    console.log('[db] DATABASE_URL set — using PostgreSQL. Applying migrations…');
  }
  await runMigrations();
  const created = await ensureAdmin();
  if (created) console.log(`Admin ready: ${env.defaultAdminUsername} / ${env.defaultAdminPassword} (you'll set a new password on first login).`);
  app.listen(env.port, () => console.log(`${env.appName} running on http://localhost:${env.port}  (database: ${db.backend})`));
}
start().catch((err) => {
  console.error('Failed to start:', err.message);
  if (/SSL/i.test(err.message)) {
    console.error('Hint: your PostgreSQL server does not support SSL (common for a LOCAL Postgres).');
    console.error('      Set  PGSSL="false"  in your .env and restart.');
    console.error('      (For Supabase, use the Connect-dialog string and PGSSL="true" or "auto".)');
  }
  process.exit(1);
});
