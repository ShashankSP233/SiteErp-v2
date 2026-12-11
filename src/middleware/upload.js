const path = require('path');
const fs = require('fs');
const multer = require('multer');
const env = require('../config/env');

const uploadDir = path.join(env.rootDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED = { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'application/pdf': ['.pdf'] };
const storage = multer.diskStorage({
  destination: (_q, _f, cb) => cb(null, uploadDir),
  filename: (_q, f, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(f.originalname || '').toLowerCase()}`)
});
function fileFilter(_q, f, cb) {
  const exts = ALLOWED[f.mimetype], ext = path.extname(f.originalname || '').toLowerCase();
  if (!exts || !exts.includes(ext)) return cb(new Error('Only image/PDF uploads are allowed.'));
  cb(null, true);
}
const upload = multer({
  storage, fileFilter,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 20, fields: 120, fieldSize: 100 * 1024 }
});
// The vendor registration form has 21 document slots (several take multiple files) and ~110 text fields.
const REGISTRATION_MAX_FILES = 40;
const registrationUpload = multer({
  storage, fileFilter,
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: REGISTRATION_MAX_FILES, fields: 200, fieldSize: 100 * 1024 }
});
module.exports = { upload, registrationUpload, REGISTRATION_MAX_FILES, uploadDir };
