const db = require('../config/db');

async function createApplication({ companyName, contactEmail, data, documents, invitationLinkId, tokenHash, nowEpoch }) {
  return db.tx(async (tx) => {
    const r = await tx.query(
      `INSERT INTO vendor_applications(company_name, contact_email, registration_data, invitation_link_id)
       VALUES (?,?,?,?) RETURNING id`, [companyName, contactEmail || null, JSON.stringify(data), invitationLinkId]);
    const id = r.rows[0].id;
    const accepted = await tx.query(
      `UPDATE vendor_registration_links
          SET submission_count=submission_count+1,
              expired_epoch=CASE WHEN submission_count+1 >= max_submissions THEN CAST(? AS BIGINT) ELSE NULL END
        WHERE id=? AND token_hash=? AND expired_epoch IS NULL AND submission_count < max_submissions
        RETURNING id`, [nowEpoch, invitationLinkId, tokenHash]);
    if (!accepted.rows.length) {
      const e = new Error('This vendor registration link has already expired or reached its submission limit.');
      e.code = 'INVITATION_EXPIRED';
      throw e;
    }
    for (const f of documents) {
      await tx.query(
        `INSERT INTO vendor_application_documents
         (application_id, document_type, original_name, storage_name, mime_type, file_size)
         VALUES (?,?,?,?,?,?)`, [id, f.documentType, f.originalName, f.storageName, f.mimeType, f.size]);
    }
    return id;
  });
}

async function createInvitation({ tokenHash, tokenCiphertext, vendorName, vendorEmail, userId, createdEpoch }) {
  const r = await db.query(
    `INSERT INTO vendor_registration_links(token_hash, token_ciphertext, vendor_name, vendor_email, created_by, created_epoch)
     VALUES (?,?,?,?,?,?) RETURNING id`, [tokenHash, tokenCiphertext, vendorName, vendorEmail || null, userId, createdEpoch]);
  return r.rows[0].id;
}
async function getActiveInvitationForCopy(id) {
  return db.one(
    `SELECT id, token_hash, token_ciphertext, vendor_name, vendor_email
       FROM vendor_registration_links
      WHERE id=? AND expired_epoch IS NULL AND submission_count < max_submissions`, [id]);
}
async function restoreInvitationToken(id, expectedHash, tokenHash, tokenCiphertext) {
  const r = await db.query(
    `UPDATE vendor_registration_links SET token_hash=?, token_ciphertext=?
      WHERE id=? AND token_hash=? AND token_ciphertext IS NULL
        AND expired_epoch IS NULL AND submission_count < max_submissions
      RETURNING id`, [tokenHash, tokenCiphertext, id, expectedHash]);
  return r.rows.length > 0;
}
async function findInvitation(tokenHash) {
  return db.one(
    `SELECT id, token_hash, vendor_name, vendor_email, submission_count, max_submissions
       FROM vendor_registration_links
      WHERE token_hash=? AND expired_epoch IS NULL AND submission_count < max_submissions`, [tokenHash]);
}
async function cleanupExpiredInvitations(nowEpoch = Math.floor(Date.now() / 1000)) {
  await db.query('DELETE FROM vendor_registration_links WHERE expired_epoch IS NOT NULL AND expired_epoch <= ?', [nowEpoch - 7 * 24 * 60 * 60]);
  await db.query('DELETE FROM vendor_registration_rate_limits WHERE last_submitted_epoch <= ?', [nowEpoch - 24 * 60 * 60]);
}
async function listInvitations() {
  await cleanupExpiredInvitations();
  return db.many(
    `SELECT l.id, l.vendor_name, l.vendor_email, l.created_epoch, l.submission_count,
            l.max_submissions, l.expired_epoch, l.token_ciphertext IS NOT NULL AS can_copy,
            u.username AS created_by_name
       FROM vendor_registration_links l LEFT JOIN users u ON u.id=l.created_by
      ORDER BY l.created_epoch DESC`);
}

async function listApplications(status = 'pending') {
  return db.many(
    `SELECT id, company_name, contact_email, status, submitted_at, reviewed_at, vendor_id
       FROM vendor_applications WHERE status=? ORDER BY submitted_at DESC`, [status]);
}
async function getApplication(id) {
  const application = await db.one('SELECT * FROM vendor_applications WHERE id=?', [id]);
  if (!application) return null;
  application.data = JSON.parse(application.registration_data);
  application.documents = await db.many(
    'SELECT * FROM vendor_application_documents WHERE application_id=? ORDER BY id', [id]);
  return application;
}
async function getDocument(applicationId, documentId) {
  return db.one('SELECT * FROM vendor_application_documents WHERE application_id=? AND id=?', [applicationId, documentId]);
}
async function setDecision(id, { status, userId, vendorId = null, notes = null }) {
  await db.tx(async (tx) => {
    await tx.query(
      `UPDATE vendor_applications SET status=?, vendor_id=COALESCE(?,vendor_id),
       reviewed_at=CURRENT_TIMESTAMP, reviewed_by=?, review_notes=? WHERE id=? AND status='pending'`,
      [status, vendorId, userId, notes, id]);
    if (status === 'approved' && vendorId) {
      await tx.query('UPDATE vendor_application_documents SET vendor_id=? WHERE application_id=?', [vendorId, id]);
    }
  });
}

async function claimSubmission(ipHash, nowEpoch) {
  const r = await db.query(
    `INSERT INTO vendor_registration_rate_limits(ip_hash,last_submitted_epoch) VALUES (?,?)
     ON CONFLICT(ip_hash) DO UPDATE SET last_submitted_epoch=excluded.last_submitted_epoch
     WHERE vendor_registration_rate_limits.last_submitted_epoch <= ? RETURNING ip_hash`,
    [ipHash, nowEpoch, nowEpoch - 60]);
  return r.rows.length > 0;
}

/** Give back a claim taken by claimSubmission when the submission was rejected, so the vendor can fix errors and resubmit at once. */
async function releaseSubmission(ipHash, claimedEpoch) {
  await db.query('DELETE FROM vendor_registration_rate_limits WHERE ip_hash=? AND last_submitted_epoch=?', [ipHash, claimedEpoch]);
}

module.exports = { createApplication, createInvitation, getActiveInvitationForCopy, restoreInvitationToken, findInvitation, cleanupExpiredInvitations, listInvitations, listApplications, getApplication, getDocument, setDecision, claimSubmission, releaseSubmission };
