ALTER TABLE vendor_registration_links
    ADD COLUMN IF NOT EXISTS token_ciphertext TEXT;
