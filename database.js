const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

// Open or automatically create athar.db on startup using built-in SQLite
const db = new DatabaseSync(path.join(__dirname, 'athar.db'));

// Creates a salted SHA-256 password hash using Node's built-in crypto
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(salt + ':' + password).digest('hex');
  return `${salt}:${hash}`;
}

// Safely adds a missing column to an existing table without breaking old databases
function ensureColumn(tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = cols.some((c) => c.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

// Creates all 5 core SQLite tables and seeds initial Gaza demo data
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email_or_phone TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS person_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      report_type TEXT NOT NULL,
      full_name TEXT NOT NULL,
      age INTEGER NOT NULL,
      governorate TEXT NOT NULL,
      location_details TEXT NOT NULL,
      kinship TEXT NOT NULL,
      relative_name TEXT NOT NULL,
      relative_phone TEXT NOT NULL,
      description TEXT NOT NULL,
      photo_path TEXT,
      status TEXT NOT NULL DEFAULT 'Missing',
      privacy_blur INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS report_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL,
      user_id INTEGER,
      update_text TEXT NOT NULL,
      location TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      doc_type TEXT NOT NULL,
      holder_name TEXT NOT NULL,
      masked_number TEXT NOT NULL,
      governorate TEXT NOT NULL,
      found_location TEXT NOT NULL,
      contact_info TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ai_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family_report_id INTEGER NOT NULL,
      hospital_report_id INTEGER NOT NULL,
      similarity_score INTEGER NOT NULL,
      match_notes TEXT NOT NULL,
      decision TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  ensureColumn('person_reports', 'user_id', 'INTEGER');
  ensureColumn('report_updates', 'user_id', 'INTEGER');
  ensureColumn('documents', 'user_id', 'INTEGER');

  seedDemoData();
}

// Seeds demo users and Gaza data only when tables are empty
function seedDemoData() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  let demoUserId = 1;

  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email_or_phone, password_hash, role)
      VALUES (?, ?, ?, ?)
    `);
    const u1 = insertUser.run('خالد محمد المصري', 'user@athar.ps', hashPassword('user123'), 'user');
    insertUser.run('د. سامي النجار - طاقم المستشفى', 'admin@athar.ps', hashPassword('admin123'), 'admin');
    demoUserId = Number(u1.lastInsertRowid);
  } else {
    const existingUser = db.prepare("SELECT id FROM users WHERE role = 'user' LIMIT 1").get();
    if (existingUser) demoUserId = existingUser.id;
  }

  const row = db.prepare('SELECT COUNT(*) AS count FROM person_reports').get();
  if (row.count > 0) return;

  const insertReport = db.prepare(`
    INSERT INTO person_reports
    (user_id, report_type, full_name, age, governorate, location_details, kinship, relative_name, relative_phone, description, photo_path, status, privacy_blur)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Family Missing Reports & Hospital Unidentified Cases across all 5 Gaza governorates
  const r1 = insertReport.run(
    demoUserId, 'missing', 'أحمد خالد المصري', 8, 'غزة', 'حي الرمال - محيط مستشفى الشفاء',
    'أب', 'خالد محمد المصري', '0599112233',
    'طفل يرتدي قميصاً أزرق، لديه شامة صغيرة على الخد الأيمن.', null, 'Missing', 0
  );
  const r2 = insertReport.run(
    null, 'hospital', 'مجهول الهوية - طفل (مجمع الشفاء)', 8, 'غزة', 'قسم الأطفال - مجمع الشفاء الطبي',
    'طاقم مستشفى', 'د. سامي النجار - الشفاء', '0599445566',
    'طفل وصل بحالة صدمة ويرتدي قميصاً أزرق، شامة على الخد الأيمن.', null, 'Found', 1
  );
  const r3 = insertReport.run(
    null, 'missing', 'فاطمة يوسف أبو عاصي', 64, 'خانيونس', 'بني سهيلا - قرب دوار بني سهيلا',
    'أخ', 'محمود يوسف أبو عاصي', '0598223344',
    'سيدة مسنة ترتدي عباءة سوداء وشالاً أبيض، تحتاج دواء ضغط.', null, 'Missing', 0
  );
  const r4 = insertReport.run(
    null, 'hospital', 'مجهولة الهوية - مسنة (مجمع ناصر)', 63, 'خانيونس', 'مجمع ناصر الطبي - قسم الباطنة',
    'طاقم مستشفى', 'أ. منى حمدان - ناصر', '0597556677',
    'سيدة مسنة وصلت من شرق خانيونس ترتدي عباءة سوداء.', null, 'Found', 1
  );
  insertReport.run(
    null, 'missing', 'عمر زياد العطار', 14, 'شمال غزة', 'مخيم جباليا - الفاخورة',
    'أم', 'هناء سالم العطار', '0599334455',
    'فتى يحمل حقيبة ظهر رمادية ويرتدي جاكيت شتوي داكن.', null, 'Missing', 0
  );
  insertReport.run(
    null, 'found', 'ليان رامي قشطة', 6, 'رفح', 'حي تل السلطان - مركز الإيواء الغربي',
    'أب', 'رامي سعيد قشطة', '0599778899',
    'تم لمّ شملها مع والدها بعد مطابقة البلاغ في مركز الإيواء.', null, 'Reunited', 0
  );
  insertReport.run(
    null, 'missing', 'ياسر حسن أبو سليم', 29, 'الوسطى', 'دير البلح - شارع صلاح الدين',
    'أخت', 'سماح حسن أبو سليم', '0598667788',
    'شاب ذو بنية متوسطة، فقد الاتصال به أثناء النزوح جنوباً.', null, 'Missing', 0
  );

  // Seed sighting timeline updates
  const insertUpdate = db.prepare(`
    INSERT INTO report_updates (report_id, user_id, update_text, location, reported_by)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertUpdate.run(r1.lastInsertRowid, demoUserId, 'شوهد طفل بنفس المواصفات مع مسعفين متجهين نحو مجمع الشفاء.', 'شارع الوحدة - غزة', 'متطوع إسعاف');
  insertUpdate.run(r3.lastInsertRowid, null, 'تم رصد سيدة مسنة قرب نقطة توزيع المياه في بني سهيلا.', 'بني سهيلا - خانيونس', 'أحمد أبو طير');

  // Seed masked lost documents
  const insertDoc = db.prepare(`
    INSERT INTO documents (user_id, doc_type, holder_name, masked_number, governorate, found_location, contact_info)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertDoc.run(demoUserId, 'هوية فلسطينية', 'خالد محمد المصري', '40•••••19', 'غزة', 'ساحة مستشفى الشفاء', '0599001122 - أمانات الشفاء');
  insertDoc.run(null, 'جواز سفر', 'مريم عبد الله زعرب', '91•••••42', 'رفح', 'مدرسة ذكور رفح الإعدادية', '0599332211 - لجنة الإيواء');
  insertDoc.run(null, 'شهادة ميلاد', 'كريم طارق بركة', '80•••••75', 'الوسطى', 'مستشفى شهداء الأقصى - دير البلح', '0598443322 - مكتب الاستقبال');

  // Seed AI matches for Hospital & Human Reviewer Split View
  const insertMatch = db.prepare(`
    INSERT INTO ai_matches (family_report_id, hospital_report_id, similarity_score, match_notes, decision)
    VALUES (?, ?, ?, ?, 'Pending')
  `);
  insertMatch.run(
    r1.lastInsertRowid,
    r2.lastInsertRowid,
    93,
    'تطابق عالٍ في العمر (8 سنوات)، المنطقة (غزة - الشفاء)، ووصف الملابس (قميص أزرق + شامة بالخد الأيمن).'
  );
  insertMatch.run(
    r3.lastInsertRowid,
    r4.lastInsertRowid,
    88,
    'تطابق قوي في الفئة العمرية (63-64 سنة)، المحافظة (خانيونس)، والملابس (عباءة سوداء).'
  );
}

module.exports = { db, initDatabase, hashPassword };
