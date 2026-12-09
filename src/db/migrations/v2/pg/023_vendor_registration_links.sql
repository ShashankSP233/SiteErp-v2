CREATE TABLE IF NOT EXISTS vendor_registration_links (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    vendor_name TEXT NOT NULL,
    vendor_email TEXT,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_epoch BIGINT NOT NULL,
    submission_count INTEGER NOT NULL DEFAULT 0 CHECK (submission_count BETWEEN 0 AND 5),
    max_submissions INTEGER NOT NULL DEFAULT 5 CHECK (max_submissions = 5),
    expired_epoch BIGINT
);
CREATE INDEX IF NOT EXISTS idx_vendor_registration_links_expired
    ON vendor_registration_links(expired_epoch);

ALTER TABLE vendor_applications ADD COLUMN IF NOT EXISTS invitation_link_id BIGINT
    REFERENCES vendor_registration_links(id) ON DELETE SET NULL;
