const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const env = require('../config/env');
const db = require('../config/db');
const applications = require('../repositories/vendorApplicationRepo');
const vendors = require('../repositories/vendorRepo');
const { logAudit } = require('../repositories/auditRepo');
const { requireAuth, requireRole } = require('../middleware/auth');
const { registrationUpload: registrationMulter, REGISTRATION_MAX_FILES, uploadDir } = require('../middleware/upload');

const router = express.Router();
const managerOnly = [requireAuth, requireRole('admin', 'manager')];
const registrationUpload = registrationMulter.any();
const MAX_FILES = REGISTRATION_MAX_FILES;
const IP_HASH_KEY = env.sessionSecret;
const LINK_ENCRYPTION_KEY = crypto.createHash('sha256').update(`site-erp vendor invitation:${env.sessionSecret}`).digest();
const INVITATION_RETENTION_SWEEP = setInterval(() => {
  applications.cleanupExpiredInvitations().catch(err => console.error('[vendor registration] invitation cleanup failed:', err.message));
}, 6 * 60 * 60 * 1000);
if (INVITATION_RETENTION_SWEEP.unref) INVITATION_RETENTION_SWEEP.unref();
const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UDYAM_RE = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
const uploadFields = [];

function encryptInvitationToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', LINK_ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.');
}

function decryptInvitationToken(payload) {
  const [ivPart, tagPart, encryptedPart] = String(payload || '').split('.');
  if (!ivPart || !tagPart || !encryptedPart) throw new Error('Invitation link cannot be decrypted.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', LINK_ENCRYPTION_KEY, Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, 'base64url')), decipher.final()]).toString('utf8');
}

const sections = [
  { title: 'A. Company details', fields: [
    ['legalName','Legal name of firm','text',true], ['tradeName','Trade / brand name','text'],
    ['constitution','Constitution','select',false,'Proprietorship|Partnership|LLP|Private limited|Public limited|Other'],
    ['companyDocuments','Certificate of incorporation, partnership deed or LLP agreement','file',false,null,'constitution'],
    ['constitutionOther','If other, specify','text'], ['yearEstablished','Year established','text'],
    ['registeredAddress','Registered office address','textarea'], ['worksAddress','Works / branch / depot address','textarea'],
    ['city','City','text'], ['state','State','text'], ['pin','PIN code','text'],
    ['officePhone','Office phone','tel'], ['companyEmail','Company email','email',true],
    ['website','Website','url'], ['owners','Proprietor / partners / directors','textarea'], ['parentCompany','Parent or group company','text'],
    ['turnover','Annual turnover for last 3 financial years (Rs lakh)','textarea'],
    ['financialStatements','Audited financial statements for last 3 years','file',false,null,'turnover'],
    ['employeeCount','Number of employees','text'] ] },
  { title: 'B. Statutory and tax registrations', fields: [
    ['gstin','GSTIN (enter each State registration on a new line)','textarea',true],
    ['gstCertificate','GST registration certificate(s)','file',false,null,'gstin'],
    ['pan','PAN (auto-filled from GSTIN; editable)','text',true],
    ['panCertificate','PAN card','file',false,null,'pan'],
    ['gstStatus','GST status','select',false,'Regular|Composition','gstin'],
    ['tan','TAN','text'], ['tanCertificate','TAN allotment certificate','file',false,null,'tan'],
    ['companyIdNumber','Company registration number','text'],
    ['companyIdType','Registration type','select',false,'CIN|LLPIN','companyIdNumber'],
    ['cinCertificate','Company registration certificate','file',false,null,'companyIdNumber'],
    ['udyamNumber','Udyam (MSME) registration number','text'],
    ['udyamCategory','Udyam category','select',false,'Micro|Small|Medium','udyamNumber'],
    ['udyamCertificate','Udyam / MSME certificate','file',false,null,'udyamNumber'],
    ['tradeLicence','Trade licence number','text'],
    ['tradeLicenceType','Trade licence type','select',false,'Shops & Establishment|Other trade licence','tradeLicence'],
    ['tradeLicenceDocument','Trade licence certificate','file',false,null,'tradeLicence'],
    ['epf','EPF establishment code','text'], ['epfCertificate','EPF registration certificate','file',false,null,'epf'],
    ['esic','ESIC code','text'], ['esicCertificate','ESIC registration certificate','file',false,null,'esic'],
    ['labourLicence','CLRA labour licence number','text'], ['labourLicenceDocument','CLRA labour licence','file',false,null,'labourLicence'],
    ['iec','Import Export Code','text'], ['iecCertificate','Import Export Code certificate','file',false,null,'iec'],
    ['itrLastTwoYears','ITR filed for last 2 years?','select',false,'Yes|No|Not applicable'],
    ['itrDocuments','ITR acknowledgements for last 2 years','file',false,null,'itrLastTwoYears'] ] },
  { title: 'C. Contact persons', fields: [
    ['signatoryName','Authorised signatory name','text',true],
    ['signatoryDesignation','Authorised signatory designation','text',false,null,'signatoryName'],
    ['signatoryMobile','Authorised signatory mobile','tel',false,null,'signatoryName'],
    ['signatoryEmail','Authorised signatory email','email',false,null,'signatoryName'],
    ['salesContactName','Sales / commercial contact name','text'],
    ['salesContactDesignation','Sales / commercial contact designation','text',false,null,'salesContactName'],
    ['salesContactMobile','Sales / commercial contact mobile','tel',false,null,'salesContactName'],
    ['salesContactEmail','Sales / commercial contact email','email',false,null,'salesContactName'],
    ['technicalContactName','Technical / service contact name','text'],
    ['technicalContactDesignation','Technical / service contact designation','text',false,null,'technicalContactName'],
    ['technicalContactMobile','Technical / service contact mobile','tel',false,null,'technicalContactName'],
    ['technicalContactEmail','Technical / service contact email','email',false,null,'technicalContactName'],
    ['accountsContactName','Accounts / payment contact name','text'],
    ['accountsContactDesignation','Accounts / payment contact designation','text',false,null,'accountsContactName'],
    ['accountsContactMobile','Accounts / payment contact mobile','tel',false,null,'accountsContactName'],
    ['accountsContactEmail','Accounts / payment contact email','email',false,null,'accountsContactName'],
    ['escalationContactName','Senior management escalation contact name','text'],
    ['escalationContactDesignation','Senior management contact designation','text',false,null,'escalationContactName'],
    ['escalationContactMobile','Senior management contact mobile','tel',false,null,'escalationContactName'],
    ['escalationContactEmail','Senior management contact email','email',false,null,'escalationContactName'] ] },
  { title: 'D. Bank details for payment', fields: [
    ['bankName','Bank name','text',true], ['accountNumber','Account number','text',true],
    ['accountType','Account type','select',false,'Current|Savings|CC|OD','accountNumber'],
    ['accountHolder','Account holder name (must match legal name)','text',false,null,'accountNumber'], ['bankBranch','Branch and address','text'],
    ['ifsc','IFSC code','text',true], ['cancelledCheque','Cancelled cheque or bank letter','file',false,null,'accountNumber'],
    ['micr','MICR','text'], ['swift','SWIFT code (foreign vendors)','text'] ] },
  { title: 'E. Categories of supply or service', fields: [
    ['supplyCategories','Select all that apply','checkboxes',false,
      'Dredge pumps and spares|Cutter heads and parts|Pipelines, hoses and couplings|Marine engines and spares|Hydraulic systems and rigging|Steel and fabrication material|Fuel and lubricants|Electrical and instrumentation|Survey equipment|Safety equipment and PPE|Consumables and tools|IT and communications|Vessel or equipment hire|Dredging subcontract|Ship repair and dry docking|Hydrographic survey|Civil and marine construction|Transport and logistics|Manpower supply|Calibration and inspection|Consultancy and design|Other'] ,
    ['otherCategory','Other category details','text'] ] },
  { title: 'F. Capability and experience', fields: [
    ['productsServices','Main products / services offered','textarea'], ['brands','Brands represented; OEM or authorised dealer?','textarea'],
    ['dealerAuthorisation','OEM / authorised dealer?','select',false,'Yes|No'],
    ['dealerCertificate','OEM or dealership authorisation certificate','file',false,null,'dealerAuthorisation'],
    ['facilities','Manufacturing / workshop facilities and location','textarea'], ['equipment','Owned equipment or vessels (type, capacity, year, flag / registry)','textarea'],
    ['serviceNetwork','Service network and locations covered','textarea'],
    ['equipmentDocuments','Vessel / equipment registration, class and insurance documents','file',false,null,'equipment'],
    ['deliveryTime','Normal delivery or mobilisation time','text'],
    ['sectorExperience','Marine / dredging / port sector experience (years)','text'],
    ['keyOrders','Key orders executed in the last 3 years (client, scope, value, year, contact)','textarea'],
    ['keyOrderDocuments','Purchase orders or completion certificates for listed orders','file',false,null,'keyOrders'],
    ['companyProfile','Company profile or product catalogue','file',false,null,'productsServices'] ] },
  { title: 'G. Quality, HSE and certifications', fields: [
    ['certifications','Certificates, certificate numbers and validity (ISO, class and statutory)','textarea'],
    ['certificationDocuments','Copies of certificates listed above','file',false,null,'certifications'],
    ['hsePolicy','Written HSE policy?','select',false,'Yes|No'], ['hsePolicyDocument','Written HSE policy document','file',false,null,'hsePolicy'],
    ['insurance','Workmen compensation and third-party insurance details','textarea'],
    ['insuranceDocuments','Insurance certificates','file',false,null,'insurance'],
    ['lostTimeIncidents','Lost-time incidents in last 3 years','text'], ['debarment','Blacklisted or debarred? Give details if yes','textarea'],
    ['litigation','Pending client litigation or arbitration? Give details if yes','textarea'] ] },
  { title: 'H. Commercial terms', fields: [
    ['paymentTerms','Payment terms offered','text'], ['creditLimit','Credit limit offered (Rs lakh)','text'],
    ['priceBasis','Price basis','select',false,'Ex-works|FOR site|CIF|Other'], ['warranty','Warranty / guarantee period','text'],
    ['performanceGuarantee','Performance bank guarantee acceptable?','select',false,'Yes|No'],
    ['poTerms','Accept DDIL standard PO / work order terms? List deviations','textarea'], ['currency','Currency of quotation','text'] ] },
  { title: 'Supporting documents', fields: [] }
];

for (const section of sections) {
  for (const field of section.fields) {
    if (field[2] === 'file') {
      field[5] = field[5] || null;
      field.uploadIndex = uploadFields.length;
      uploadFields.push({ key: field[0], label: field[1], index: field.uploadIndex, required: field[3] === true, requiredWhen: field[5] });
    }
  }
}
sections.splice(sections.length - 1, 1);

function formData(body) {
  body = body || {};
  const out = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (key === '_csrf' || key === 'declaration') continue;
    out[key] = typeof value === 'string' ? value.trim().slice(0, 5000) : value;
  }
  out.declarationAccepted = body.declaration === 'yes';
  return out;
}

// A rejected submission should not count towards the one-per-minute limit.
function releaseRateClaim(req) {
  const claim = req.vendorRateClaim;
  if (!claim) return;
  req.vendorRateClaim = null;
  applications.releaseSubmission(claim.ipHash, claim.now).catch(err => console.error('[vendor registration] rate-limit release failed:', err.message));
}

function renderRegistrationForm(res, invitation, token, values = {}, formErrors = [], status = 200) {
  return res.status(status).render('vendor-registration/form', {
    title: 'Vendor Registration', sections, invitation, token, formValues: values, formErrors,
    maxFiles: MAX_FILES, maxUploadMb: env.maxUploadMb
  });
}

function submissionErrors(data, files) {
  const errors = [];
  const gstins = String(data.gstin || '').split(/[\n,;]/).map(x => x.toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  if (!gstins.length || gstins.some(x => !GST_RE.test(x))) errors.push('Enter a valid GSTIN for each State registration.');
  data.gstin = gstins.join('\n');
  const suggestedPan = gstins[0] && GST_RE.test(gstins[0]) ? gstins[0].slice(2, 12) : '';
  data.pan = String(data.pan || suggestedPan).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!PAN_RE.test(data.pan)) errors.push('Enter a valid 10-character PAN.');
  data.bankName = String(data.bankName || '').trim();
  if (!data.bankName) errors.push('Bank name is required.');
  const account = String(data.accountNumber || '').replace(/[\s-]/g, '');
  if (!/^[0-9]{9,18}$/.test(account)) errors.push('Enter an account number containing 9 to 18 digits.');
  data.ifsc = String(data.ifsc || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!IFSC_RE.test(data.ifsc)) errors.push('Enter a valid 11-character IFSC code.');
  data.udyamNumber = String(data.udyamNumber || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (data.udyamNumber && !UDYAM_RE.test(data.udyamNumber)) errors.push('Enter a valid Udyam number (format UDYAM-XX-00-0000000).');
  data.udyamCategory = String(data.udyamCategory || '').trim();
  if (data.udyamNumber && !['Micro', 'Small', 'Medium'].includes(data.udyamCategory)) errors.push('Choose the Udyam category: Micro, Small or Medium.');
  if (!data.udyamNumber) data.udyamCategory = '';
  if (!['Regular', 'Composition'].includes(String(data.gstStatus || ''))) errors.push('Select the GST status.');
  if (data.companyIdNumber && !['CIN', 'LLPIN'].includes(String(data.companyIdType || ''))) errors.push('Select whether the company registration number is a CIN or LLPIN.');
  if (!data.companyIdNumber) data.companyIdType = '';
  if (data.tradeLicence && !['Shops & Establishment', 'Other trade licence'].includes(String(data.tradeLicenceType || ''))) errors.push('Select the trade licence type.');
  if (!data.tradeLicence) data.tradeLicenceType = '';
  if (!['Current', 'Savings', 'CC', 'OD'].includes(String(data.accountType || ''))) errors.push('Select the bank account type.');
  if (!String(data.accountHolder || '').trim()) errors.push('Account holder name is required.');

  const received = new Set(files.map(f => f.fieldname));
  const knownFields = new Set(uploadFields.map(f => `doc_${f.index}`));
  if (files.some(f => !knownFields.has(f.fieldname))) errors.push('A document was attached to an unknown field.');
  for (const fileField of uploadFields) {
    const sourceValue = fileField.requiredWhen ? String(data[fileField.requiredWhen] || '').trim() : '';
    const conditional = fileField.requiredWhen === 'constitution'
      ? Boolean(sourceValue && sourceValue !== 'Proprietorship')
      : ['dealerAuthorisation', 'hsePolicy', 'itrLastTwoYears'].includes(fileField.requiredWhen)
        ? sourceValue === 'Yes'
        : Boolean(sourceValue && sourceValue !== 'No' && sourceValue !== 'Not applicable');
    if ((fileField.required || conditional) && !received.has(`doc_${fileField.index}`)) {
      errors.push(`${fileField.label} is required for the information entered.`);
    }
  }
  return errors;
}

router.get('/vendor-registration', (req, res) => res.status(404).render('vendor-registration/result', {
  title: 'Vendor invitation required', heading: 'Vendor invitation required',
  message: 'Please open the registration link provided to your firm by DDIL Procurement.'
}));
router.get('/vendor-registration/:token([a-f0-9]{64})', async (req, res, next) => {
  try {
    await applications.cleanupExpiredInvitations();
    const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const invitation = await applications.findInvitation(tokenHash);
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
    if (!invitation) return res.status(410).render('vendor-registration/result', {
      title: 'Invitation expired', heading: 'This registration link has expired',
      message: 'Please contact DDIL Procurement to request a new link.'
    });
    renderRegistrationForm(res, invitation, req.params.token);
  } catch (err) { next(err); }
});
router.post('/vendor-registration/:token([a-f0-9]{64})', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
    const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
    await applications.cleanupExpiredInvitations();
    req.vendorInvitation = await applications.findInvitation(tokenHash);
    if (!req.vendorInvitation) return res.status(410).render('vendor-registration/result', {
      title: 'Invitation expired', heading: 'This registration link has expired',
      message: 'Please contact DDIL Procurement to request a new link.'
    });
    req.vendorInvitation.tokenHash = tokenHash;
    const ipHash = crypto.createHmac('sha256', IP_HASH_KEY).update(String(req.ip || '')).digest('hex');
    const now = Math.floor(Date.now() / 1000);
    if (!(await applications.claimSubmission(ipHash, now))) {
      return res.status(429).render('vendor-registration/result', { title: 'Please wait', heading: 'Please wait before submitting again', message: 'Only one vendor application can be submitted from this network address each minute.' });
    }
    req.vendorRateClaim = { ipHash, now };
    next();
  } catch (err) { next(err); }
}, (req, res, next) => {
  registrationUpload(req, res, (err) => {
    if (err) {
      releaseRateClaim(req);
      (req.files || []).forEach(f => fs.promises.unlink(f.path).catch(() => {}));
      const message = err.code === 'LIMIT_FILE_SIZE' ? `Each file must be no larger than ${env.maxUploadMb} MB.` : err.code === 'LIMIT_FILE_COUNT' ? `You can attach up to ${MAX_FILES} files.` : err.message;
      return renderRegistrationForm(res, req.vendorInvitation, req.params.token, formData(req.body), [message], 400);
    }
    next();
  });
}, async (req, res, next) => {
  const files = req.files || [];
  const cleanup = () => { releaseRateClaim(req); files.forEach(f => fs.promises.unlink(f.path).catch(() => {})); };
  try {
    if (files.length > MAX_FILES) {
      cleanup(); return renderRegistrationForm(res, req.vendorInvitation, req.params.token, formData(req.body), [`You can attach up to ${MAX_FILES} files.`], 400);
    }
    const data = formData(req.body);
    const errors = [];
    if (!data.legalName) errors.push('Firm legal name is required.');
    if (!data.companyEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.companyEmail)) errors.push('Enter a valid company email.');
    if (!data.signatoryName) errors.push('Authorised signatory name is required.');
    if (!data.declarationAccepted) errors.push('Accept the declaration before submitting.');
  for (const [label, prefix] of [
    ['Authorised signatory', 'signatory'], ['Sales / commercial contact', 'salesContact'],
    ['Technical / service contact', 'technicalContact'], ['Accounts / payment contact', 'accountsContact'],
    ['Senior management contact', 'escalationContact']
  ]) {
    if (String(data[`${prefix}Name`] || '').trim()) {
      if (!String(data[`${prefix}Designation`] || '').trim()) errors.push(`${label} designation is required when a name is entered.`);
      if (!String(data[`${prefix}Mobile`] || '').trim()) errors.push(`${label} mobile is required when a name is entered.`);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data[`${prefix}Email`] || '').trim())) errors.push(`${label} email must be valid when a name is entered.`);
    }
  }
    errors.push(...submissionErrors(data, files));
    if (errors.length) {
      cleanup(); return renderRegistrationForm(res, req.vendorInvitation, req.params.token, data, errors, 400);
    }
    const documents = files.map(f => ({
      documentType: uploadFields.find(doc => `doc_${doc.index}` === f.fieldname)?.label || 'Supporting document',
      originalName: path.basename(f.originalname || 'document').slice(0, 255),
      storageName: path.basename(f.filename), mimeType: f.mimetype, size: f.size
    }));
    await applications.createApplication({
      companyName: data.legalName, contactEmail: data.companyEmail, data, documents,
      invitationLinkId: req.vendorInvitation.id, tokenHash: req.vendorInvitation.tokenHash,
      nowEpoch: Math.floor(Date.now() / 1000)
    });
    return res.render('vendor-registration/result', { title: 'Application received', heading: 'Application received', message: 'Thank you. DDIL Procurement will review your vendor registration.' });
  } catch (err) {
    cleanup();
    if (err.code === 'INVITATION_EXPIRED') return res.status(410).render('vendor-registration/result', {
      title: 'Invitation expired', heading: 'This registration link has expired',
      message: 'Please contact DDIL Procurement to request a new link.'
    });
    next(err);
  }
});

router.post('/vendor-registration-links', ...managerOnly, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const vendorName = String(req.body.vendorName || '').trim().slice(0, 200);
    const vendorEmail = String(req.body.vendorEmail || '').trim().slice(0, 254);
    if (!vendorName) return res.status(400).json({ error: 'Enter the vendor or firm name.' });
    if (vendorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vendorEmail)) return res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });
    const token = crypto.randomBytes(32).toString('hex');
    const invitationId = await applications.createInvitation({
      tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
      tokenCiphertext: encryptInvitationToken(token),
      vendorName, vendorEmail: vendorEmail || null, userId: req.session.user.id,
      createdEpoch: Math.floor(Date.now() / 1000)
    });
    await logAudit({ userId: req.session.user.id, action: 'CREATE_VENDOR_REGISTRATION_LINK', entity: 'vendor_registration_links', entityId: invitationId, details: { vendorName, vendorEmail: vendorEmail || null }, ip: req.ip, userAgent: req.get('user-agent') });
    res.json({ path: `/vendor-registration/${token}`, vendorName, vendorEmail });
  } catch (err) { res.status(500).json({ error: 'Could not create the invitation link. Please try again.' }); }
});

router.post('/vendor-registration-links/:id(\\d+)/copy', ...managerOnly, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    let invitation = await applications.getActiveInvitationForCopy(req.params.id);
    if (!invitation) return res.status(404).json({ error: 'This invitation is no longer active.' });
    let token;
    let replaced = false;
    if (invitation.token_ciphertext) {
      token = decryptInvitationToken(invitation.token_ciphertext);
    } else {
      token = crypto.randomBytes(32).toString('hex');
      const changed = await applications.restoreInvitationToken(
        invitation.id, invitation.token_hash,
        crypto.createHash('sha256').update(token).digest('hex'), encryptInvitationToken(token));
      if (!changed) {
        invitation = await applications.getActiveInvitationForCopy(invitation.id);
        if (!invitation?.token_ciphertext) return res.status(409).json({ error: 'This invitation changed. Refresh the page and try again.' });
        token = decryptInvitationToken(invitation.token_ciphertext);
      } else {
        replaced = true;
        await logAudit({ userId: req.session.user.id, action: 'RESTORE_VENDOR_REGISTRATION_LINK', entity: 'vendor_registration_links', entityId: invitation.id, details: { vendorName: invitation.vendor_name }, ip: req.ip, userAgent: req.get('user-agent') });
      }
    }
    res.json({ path: `/vendor-registration/${token}`, vendorName: invitation.vendor_name, replaced });
  } catch (err) { res.status(500).json({ error: 'Could not retrieve this invitation link. Please generate a replacement invitation.' }); }
});

router.get('/vendor-applications', ...managerOnly, async (req, res, next) => {
  try {
    const view = req.query.view === 'links' ? 'links' : 'applications';
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
    res.render('vendor-applications/list', {
      title: 'Vendor Applications', view, status,
      applications: await applications.listApplications(status),
      invitations: await applications.listInvitations()
    });
  } catch (err) { next(err); }
});
router.get('/vendor-applications/:id(\\d+)', ...managerOnly, async (req, res, next) => {
  try {
    const application = await applications.getApplication(req.params.id);
    if (!application) return res.status(404).render('errors/404', { title: 'Application not found' });
    res.render('vendor-applications/detail', { title: application.company_name, application });
  } catch (err) { next(err); }
});
router.get('/vendor-applications/:id(\\d+)/documents/:documentId(\\d+)', ...managerOnly, async (req, res, next) => {
  try {
    const f = await applications.getDocument(req.params.id, req.params.documentId);
    const full = f && path.join(uploadDir, path.basename(f.storage_name));
    if (!full || !fs.existsSync(full)) return res.status(404).render('errors/404', { title: 'Document not found' });
    res.download(full, f.original_name);
  } catch (err) { next(err); }
});
router.post('/vendor-applications/:id(\\d+)/decision', ...managerOnly, async (req, res, next) => {
  try {
    const application = await applications.getApplication(req.params.id);
    if (!application) return res.status(404).render('errors/404', { title: 'Application not found' });
    if (application.status !== 'pending') { req.session.error = 'This application has already been reviewed.'; return res.redirect(`/vendor-applications/${application.id}`); }
    const userId = req.session.user.id;
    const notes = String(req.body.notes || '').trim().slice(0, 2000) || null;
    if (req.body.decision === 'approve') {
      const d = application.data;
      const panRaw = String(d.pan || '').toUpperCase().trim();
      const pan = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panRaw) ? panRaw : null;
      const gstRaw = String(d.gstin || '').split(/[\n,;]/)[0].toUpperCase().replace(/\s/g, '');
      const gst = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstRaw) ? gstRaw : null;
      const duplicates = await vendors.findDuplicateTaxNumber({ gstNo: gst || null, panNo: pan || null });
      if (duplicates) { req.session.error = `Tax ID already belongs to ${duplicates.vendor_code} (${duplicates.name}). Resolve the duplicate before approval.`; return res.redirect(`/vendor-applications/${application.id}`); }
      const created = await vendors.createVendor({
        name: application.company_name, contactPerson: d.signatoryName || null,
        email: d.companyEmail || null, phone: d.officePhone || null,
        address: [d.registeredAddress, d.city, d.state, d.pin].filter(Boolean).join(', ') || null,
        notes: `Registered from application ${application.id}`, gstNo: gst || null,
        gstCertificateFile: application.documents.find(f => f.document_type.startsWith('GST'))?.storage_name || null,
        panNo: pan || null, panCertificateFile: application.documents.find(f => f.document_type.startsWith('PAN'))?.storage_name || null,
        udyamId: d.udyamNumber || null,
        bankAccountNo: String(d.accountNumber || '').replace(/[\s-]/g, ''), bankName: d.bankName || '', ifscCode: String(d.ifsc || '').toUpperCase(),
        cancelledChequeFile: application.documents.find(f => f.document_type.startsWith('Cancelled cheque'))?.storage_name || null
      });
      await db.query('UPDATE vendors SET registration_data=? WHERE id=?', [JSON.stringify({ applicationId: application.id, ...d }), created.id]);
      await applications.setDecision(application.id, { status: 'approved', userId, vendorId: created.id, notes });
      await logAudit({ userId, action: 'APPROVE_VENDOR_APPLICATION', entity: 'vendor_applications', entityId: application.id, details: { vendorId: created.id, vendorCode: created.vendor_code }, ip: req.ip, userAgent: req.get('user-agent') });
      req.session.success = `Application approved and vendor ${created.vendor_code} created.`;
    } else if (req.body.decision === 'reject') {
      await applications.setDecision(application.id, { status: 'rejected', userId, notes });
      await logAudit({ userId, action: 'REJECT_VENDOR_APPLICATION', entity: 'vendor_applications', entityId: application.id, details: { notes }, ip: req.ip, userAgent: req.get('user-agent') });
      req.session.success = 'Application rejected.';
    } else { req.session.error = 'Choose approve or reject.'; return res.redirect(`/vendor-applications/${application.id}`); }
    res.redirect(`/vendor-applications/${application.id}`);
  } catch (err) { next(err); }
});

module.exports = router;
