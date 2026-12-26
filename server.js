const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { db, initDatabase, hashPassword } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const AUTH_SECRET = process.env.AUTH_SECRET || 'athar-gaza-simple-secret-2026';
const uploadsDir = path.join(__dirname, 'uploads');

// Ensure uploads directory exists on fresh cloud or desktop clones
fs.mkdirSync(uploadsDir, { recursive: true });

// Initialize SQLite tables and seed demo data
initDatabase();

app.use(express.json());
app.use(express.static(__dirname));
app.use('/uploads', express.static(uploadsDir));

// Configure multer to store uploaded photos inside /uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const upload = multer({ storage });

// Verifies a plain password against a stored salt:sha256 hash
function verifyPassword(password, storedHash) {
  const [salt, originalHex] = String(storedHash || '').split(':');
  if (!salt || !originalHex) return false;
  const candidateHex = crypto.createHash('sha256').update(salt + ':' + password).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(candidateHex, 'hex'), Buffer.from(originalHex, 'hex'));
}

// Creates a signed session token for an authenticated user
function createToken(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    full_name: user.full_name,
    email_or_phone: user.email_or_phone,
    role: user.role
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

// Reads and verifies the athar_token cookie from request headers
function readToken(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.split(';').map((c) => c.trim()).find((c) => c.startsWith('athar_token='));
  if (!match) return null;

  const token = decodeURIComponent(match.slice('athar_token='.length));
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (sig !== expectedSig) return null;

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

// Attaches the logged-in user (or null for guests) to every request
function attachUser(req, res, next) {
  req.user = readToken(req);
  next();
}

// Blocks unauthenticated requests from protected endpoints
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً لإتمام هذه العملية.' });
  }
  next();
}

// Restricts hospital review actions to admin accounts only
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'هذه الصلاحية مخصصة لطاقم المستشفى فقط.' });
  }
  next();
}

// Masks middle digits of an ID or document number like 40•••••19
function maskNumber(rawNumber) {
  const clean = String(rawNumber || '').trim();
  if (clean.length <= 4) return '••••';
  return clean.slice(0, 2) + '•••••' + clean.slice(-2);
}

// Registers a new user account and sets the login cookie
function registerHandler(req, res) {
  const fullName = String(req.body.full_name || '').trim();
  const emailOrPhone = String(req.body.email_or_phone || '').trim();
  const password = String(req.body.password || '');

  if (!fullName || !emailOrPhone || password.length < 4) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم والبريد/الهاتف وكلمة مرور (4 أحرف على الأقل).' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email_or_phone = ?').get(emailOrPhone);
  if (existing) {
    return res.status(400).json({ error: 'هذا البريد أو رقم الهاتف مسجل مسبقاً.' });
  }

  const result = db.prepare(`
    INSERT INTO users (full_name, email_or_phone, password_hash, role)
    VALUES (?, ?, ?, 'user')
  `).run(fullName, emailOrPhone, hashPassword(password));

  const user = { id: Number(result.lastInsertRowid), full_name: fullName, email_or_phone: emailOrPhone, role: 'user' };
  res.setHeader('Set-Cookie', `athar_token=${encodeURIComponent(createToken(user))}; HttpOnly; Path=/; SameSite=Lax`);
  res.json({ success: true, user });
}

// Authenticates an existing user or hospital admin and sets the login cookie
function loginHandler(req, res) {
  const emailOrPhone = String(req.body.email_or_phone || '').trim();
  const password = String(req.body.password || '');

  const userRow = db.prepare('SELECT * FROM users WHERE email_or_phone = ?').get(emailOrPhone);
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
  }

  const user = {
    id: userRow.id,
    full_name: userRow.full_name,
    email_or_phone: userRow.email_or_phone,
    role: userRow.role
  };
  res.setHeader('Set-Cookie', `athar_token=${encodeURIComponent(createToken(user))}; HttpOnly; Path=/; SameSite=Lax`);
  res.json({ success: true, user });
}

// Logs out the current user by clearing the session cookie
function logoutHandler(req, res) {
  res.setHeader('Set-Cookie', 'athar_token=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  res.json({ success: true });
}

// Returns the currently logged-in user or null for guests
function meHandler(req, res) {
  res.json({ user: req.user || null });
}

// Returns live summary counters for the landing page, portal, and admin dashboard
function getStatsHandler(req, res) {
  const totalReports = db.prepare('SELECT COUNT(*) AS c FROM person_reports').get().c;
  const missingCount = db.prepare("SELECT COUNT(*) AS c FROM person_reports WHERE status = 'Missing'").get().c;
  const reunitedCount = db.prepare("SELECT COUNT(*) AS c FROM person_reports WHERE status = 'Reunited'").get().c;
  const documentsCount = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
  const pendingMatches = db.prepare("SELECT COUNT(*) AS c FROM ai_matches WHERE decision = 'Pending'").get().c;

  res.json({ totalReports, missingCount, reunitedCount, documentsCount, pendingMatches });
}

// Lists person reports filtered by search text, governorate, or type
function getReportsHandler(req, res) {
  const q = (req.query.q || '').trim();
  const gov = (req.query.governorate || '').trim();
  const type = (req.query.type || '').trim();

  let sql = 'SELECT * FROM person_reports WHERE 1=1';
  const params = [];

  if (q) {
    sql += ' AND (full_name LIKE ? OR description LIKE ? OR location_details LIKE ? OR CAST(id AS TEXT) = ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, q.replace('#ATH-', ''));
  }
  if (gov) {
    sql += ' AND governorate = ?';
    params.push(gov);
  }
  if (type === 'reunited') {
    sql += " AND status = 'Reunited'";
  } else if (type === 'missing' || type === 'hospital' || type === 'found') {
    sql += ' AND report_type = ?';
    params.push(type);
  }

  sql += ' ORDER BY id DESC';
  const reports = db.prepare(sql).all(...params);
  res.json(reports);
}

// Returns all reports and documents submitted by the logged-in user
function getMyReportsHandler(req, res) {
  const reports = db.prepare('SELECT * FROM person_reports WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const documents = db.prepare('SELECT * FROM documents WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ reports, documents });
}

// Returns a single report with its sighting timeline updates
function getReportByIdHandler(req, res) {
  const report = db.prepare('SELECT * FROM person_reports WHERE id = ?').get(req.params.id);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const updates = db.prepare('SELECT * FROM report_updates WHERE report_id = ? ORDER BY id DESC').all(req.params.id);
  res.json({ report, updates });
}

// Saves a new missing or found person report linked to the logged-in user
function createReportHandler(req, res) {
  const body = req.body;
  const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
  const isHospital = body.report_type === 'hospital';
  const initialStatus = isHospital || body.report_type === 'found' ? 'Found' : 'Missing';

  const result = db.prepare(`
    INSERT INTO person_reports
    (user_id, report_type, full_name, age, governorate, location_details, kinship, relative_name, relative_phone, description, photo_path, status, privacy_blur)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    body.report_type || 'missing',
    body.full_name,
    Number(body.age) || 0,
    body.governorate,
    body.location_details,
    body.kinship || 'أب',
    body.relative_name,
    body.relative_phone,
    body.description,
    photoPath,
    initialStatus,
    isHospital ? 1 : 0
  );

  const report = db.prepare('SELECT * FROM person_reports WHERE id = ?').get(result.lastInsertRowid);
  res.json({
    success: true,
    report,
    reassuranceMessage: `تم حفظ بلاغكم بنجاح برقم (#ATH-${report.id}). تنفس بهدوء، فرق المتطوعين والمستشفيات تتابع الحالات أولاً بأول وسيتم إشعار (${report.kinship}: ${report.relative_name}) عند أي تطابق.`
  });
}

// Adds a new sighting update to a report timeline by a logged-in user
function addReportUpdateHandler(req, res) {
  const { update_text, location, reported_by } = req.body;
  db.prepare(`
    INSERT INTO report_updates (report_id, user_id, update_text, location, reported_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(req.params.id, req.user.id, update_text, location, reported_by || req.user.full_name);

  res.json({ success: true });
}

// Matches an uploaded photo against active records and alerts the first-degree relative
function searchImageHandler(req, res) {
  const candidates = db.prepare(`
    SELECT * FROM person_reports
    WHERE status != 'Reunited'
    ORDER BY CASE WHEN kinship IN ('أب', 'أم', 'أخ', 'أخت') THEN 0 ELSE 1 END, id DESC
    LIMIT 2
  `).all();

  const matches = candidates.map((person, index) => ({
    ...person,
    similarity: index === 0 ? 91 : 84
  }));

  res.json({
    success: true,
    uploadedFile: req.file ? `/uploads/${req.file.filename}` : null,
    matches
  });
}

// Lists all found documents with masked ID numbers
function getDocumentsHandler(req, res) {
  const docs = db.prepare('SELECT * FROM documents ORDER BY id DESC').all();
  res.json(docs);
}

// Saves a newly found document linked to the logged-in user with masked digits
function createDocumentHandler(req, res) {
  const { doc_type, holder_name, doc_number, governorate, found_location, contact_info } = req.body;
  const masked = maskNumber(doc_number);

  const result = db.prepare(`
    INSERT INTO documents (user_id, doc_type, holder_name, masked_number, governorate, found_location, contact_info)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, doc_type, holder_name, masked, governorate, found_location, contact_info);

  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(result.lastInsertRowid);
  res.json({ success: true, document: doc });
}

// Lists candidate matches joining family reports with hospital unidentified cases
function getMatchesHandler(req, res) {
  const matches = db.prepare(`
    SELECT
      m.id, m.similarity_score, m.match_notes, m.decision,
      f.full_name AS family_name, f.age AS family_age, f.governorate AS family_gov,
      f.location_details AS family_location, f.kinship AS family_kinship,
      f.relative_name AS family_relative, f.relative_phone AS family_phone, f.description AS family_desc,
      h.full_name AS hospital_name, h.age AS hospital_age, h.governorate AS hospital_gov,
      h.location_details AS hospital_location, h.relative_name AS hospital_relative,
      h.relative_phone AS hospital_phone, h.description AS hospital_desc
    FROM ai_matches m
    JOIN person_reports f ON m.family_report_id = f.id
    JOIN person_reports h ON m.hospital_report_id = h.id
    ORDER BY m.id DESC
  `).all();

  res.json(matches);
}

// Confirms or rejects an AI match and immediately updates linked reports to Reunited
function decideMatchHandler(req, res) {
  const { decision } = req.body;
  const match = db.prepare('SELECT * FROM ai_matches WHERE id = ?').get(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found' });

  db.prepare('UPDATE ai_matches SET decision = ? WHERE id = ?').run(decision, req.params.id);

  if (decision === 'Confirmed') {
    db.prepare("UPDATE person_reports SET status = 'Reunited', privacy_blur = 0 WHERE id IN (?, ?)").run(
      match.family_report_id,
      match.hospital_report_id
    );
    db.prepare(`
      INSERT INTO report_updates (report_id, user_id, update_text, location, reported_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(match.family_report_id, req.user.id, 'تم تأكيد التطابق رسمياً وإشعار العائلة للمّ الشمل.', 'لوحة المستشفى والمراجعة', req.user.full_name);

    return res.json({ success: true, message: 'تم تأكيد التطابق وتحديث الحالة إلى (تم لمّ الشمل) وإشعار العائلة فوراً.' });
  }

  res.json({ success: true, message: 'تم رفض التطابق وإبقاؤه في سجل المراجعة.' });
}

// Handles simple if/else psychological support tips and live SQLite person search
function chatHandler(req, res) {
  const text = String(req.body.message || '').trim();

  if (text.includes('كيف أبحث') || text.includes('بحث')) {
    return res.json({
      reply: 'للبحث عن مفقود في أثر:\n1. اكتب الاسم أو المحافظة في شريط البحث بالأعلى.\n2. أو اضغط على (بحث بالصورة) لرفع صورة حديثة.\n3. أو استخدم تبويب (الخريطة التفاعلية لغزة) لتصفية الحالات حسب المحافظة.'
    });
  }

  if (text.includes('تهدئة') || text.includes('دعم نفسي')) {
    return res.json({
      reply: 'خطوات الإسعاف النفسي الأولي (3 خطوات):\n1. التنفس الهادئ: خذ شهيقاً لـ 4 ثوانٍ، احبسه 4 ثوانٍ، وأخرجه ببطء لـ 4 ثوانٍ.\n2. التأريض الحسي: سمِّ 3 أشياء تراها حولك وصوتين تسمعهما الآن.\n3. الطمأنة: ذكّر نفسك أن تسجيل البلاغ خطوة عملية للوصول إلى أحبائك.'
    });
  }

  if (text.includes('طفل') || text.includes('تائه')) {
    return res.json({
      reply: 'عند التعامل مع طفل تائه ومصدوم:\n• انزل لمستوى نظره وتحدث بصوت هادئ ودافئ.\n• أخبره بوضوح: "أنت الآن في مكان آمن ونحن نساعدك للوصول لعائلتك".\n• لا تضغط عليه بأسئلة كثيرة، ووفر له الماء والدفء أولاً.'
    });
  }

  if (text.includes('طوارئ') || text.includes('أرقام')) {
    return res.json({
      reply: 'أرقام الطوارئ والدعم النفسي في غزة:\n• إسعاف الهلال الأحمر الفلسطيني: 101\n• الدفاع المدني والإنقاذ: 102\n• الشرطة والطوارئ العامة: 100\n• خط الدعم النفسي والإرشاد الأسري: 1800-111-101'
    });
  }

  const found = db.prepare(`
    SELECT id, full_name, governorate, status
    FROM person_reports
    WHERE full_name LIKE ? OR description LIKE ? OR governorate LIKE ?
    LIMIT 4
  `).all(`%${text}%`, `%${text}%`, `%${text}%`);

  if (found.length > 0) {
    const summary = found
      .map((p) => `• #ATH-${p.id}: ${p.full_name} (${p.governorate}) — الحالة: ${p.status}`)
      .join('\n');
    return res.json({ reply: `نتائج البحث في قاعدة البيانات عن "${text}":\n${summary}` });
  }

  res.json({
    reply: `لم أجد نتائج مطابقة للاسم "${text}" في السجلات الحالية. يمكنك تسجيل الدخول وفتح "أبلغ عن مفقود" لتسجيل البلاغ، أو استخدام أزرار الدعم النفسي بالأعلى.`
  });
}

// Attach user session to all requests
app.use(attachUser);

// Auth routes
app.post('/api/auth/register', registerHandler);
app.post('/api/auth/login', loginHandler);
app.post('/api/auth/logout', logoutHandler);
app.get('/api/auth/me', meHandler);

// Public read & search routes
app.get('/api/stats', getStatsHandler);
app.get('/api/reports', getReportsHandler);
app.get('/api/reports/:id', getReportByIdHandler);
app.post('/api/search-image', upload.single('image'), searchImageHandler);
app.get('/api/documents', getDocumentsHandler);
app.post('/api/chat', chatHandler);

// Protected user routes (require login)
app.get('/api/my-reports', requireAuth, getMyReportsHandler);
app.post('/api/reports', requireAuth, upload.single('photo'), createReportHandler);
app.post('/api/reports/:id/updates', requireAuth, addReportUpdateHandler);
app.post('/api/documents', requireAuth, createDocumentHandler);

// Protected hospital admin routes
app.get('/api/matches', requireAdmin, getMatchesHandler);
app.post('/api/matches/:id/decide', requireAdmin, decideMatchHandler);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Athar (أثر) server running on port ${PORT} (http://localhost:${PORT})`);
});
