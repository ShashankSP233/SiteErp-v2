ALTER TABLE vendors ADD COLUMN registration_data TEXT;

CREATE TABLE IF NOT EXISTS vendor_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_name TEXT NOT NULL,
    contact_email TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    registration_data TEXT NOT NULL,
    vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT,
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    review_notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_vendor_applications_status_date
    ON vendor_applications(status, submitted_at DESC);

CREATE TABLE IF NOT EXISTS vendor_application_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id INTEGER NOT NULL REFERENCES vendor_applications(id) ON DELETE CASCADE,
    vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
    document_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    storage_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_vendor_application_documents_application
    ON vendor_application_documents(application_id);

CREATE TABLE IF NOT EXISTS vendor_registration_rate_limits (
    ip_hash TEXT PRIMARY KEY,
    last_submitted_epoch INTEGER NOT NULL
);
