const path = require('path');
const { DatabaseSync } = require('node:sqlite');

// Open or automatically create athar.db on startup using built-in SQLite
const db = new DatabaseSync(path.join(__dirname, 'athar.db'));

// Creates the 4 core SQLite tables and seeds initial Gaza demo data
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS person_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      update_text TEXT NOT NULL,
      location TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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

  seedDemoData();
}

// Seeds realistic Gaza demo data only when the database is empty
function seedDemoData() {
  const row = db.prepare('SELECT COUNT(*) AS count FROM person_reports').get();
  if (row.count > 0) return;

  const insertReport = db.prepare(`
    INSERT INTO person_reports
    (report_type, full_name, age, governorate, location_details, kinship, relative_name, relative_phone, description, photo_path, status, privacy_blur)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Family Missing Reports & Hospital Unidentified Cases across all 5 Gaza governorates
  const r1 = insertReport.run(
    'missing', 'أحمد خالد المصري', 8, 'غزة', 'حي الرمال - محيط مستشفى الشفاء',
    'أب', 'خالد محمد المصري', '0599112233',
    'طفل يرتدي قميصاً أزرق، لديه شامة صغيرة على الخد الأيمن.', null, 'Missing', 0
  );
  const r2 = insertReport.run(
    'hospital', 'مجهول الهوية - طفل (مجمع الشفاء)', 8, 'غزة', 'قسم الأطفال - مجمع الشفاء الطبي',
    'طاقم مستشفى', 'د. سامي النجار - الشفاء', '0599445566',
    'طفل وصل بحالة صدمة ويرتدي قميصاً أزرق، شامة على الخد الأيمن.', null, 'Found', 1
  );
  const r3 = insertReport.run(
    'missing', 'فاطمة يوسف أبو عاصي', 64, 'خانيونس', 'بني سهيلا - قرب دوار بني سهيلا',
    'أخ', 'محمود يوسف أبو عاصي', '0598223344',
    'سيدة مسنة ترتدي عباءة سوداء وشالاً أبيض، تحتاج دواء ضغط.', null, 'Missing', 0
  );
  const r4 = insertReport.run(
    'hospital', 'مجهولة الهوية - مسنة (مجمع ناصر)', 63, 'خانيونس', 'مجمع ناصر الطبي - قسم الباطنة',
    'طاقم مستشفى', 'أ. منى حمدان - ناصر', '0597556677',
    'سيدة مسنة وصلت من شرق خانيونس ترتدي عباءة سوداء.', null, 'Found', 1
  );
  const r5 = insertReport.run(
    'missing', 'عمر زياد العطار', 14, 'شمال غزة', 'مخيم جباليا - الفاخورة',
    'أم', 'هناء سالم العطار', '0599334455',
    'فتى يحمل حقيبة ظهر رمادية ويرتدي جاكيت شتوي داكن.', null, 'Missing', 0
  );
  insertReport.run(
    'found', 'ليان رامي قشطة', 6, 'رفح', 'حي تل السلطان - مركز الإيواء الغربي',
    'أب', 'رامي سعيد قشطة', '0599778899',
    'تم لمّ شملها مع والدها بعد مطابقة البلاغ في مركز الإيواء.', null, 'Reunited', 0
  );
  insertReport.run(
    'missing', 'ياسر حسن أبو سليم', 29, 'الوسطى', 'دير البلح - شارع صلاح الدين',
    'أخت', 'سماح حسن أبو سليم', '0598667788',
    'شاب ذو بنية متوسطة، فقد الاتصال به أثناء النزوح جنوباً.', null, 'Missing', 0
  );

  // Seed sighting timeline updates
  const insertUpdate = db.prepare(`
    INSERT INTO report_updates (report_id, update_text, location, reported_by)
    VALUES (?, ?, ?, ?)
  `);
  insertUpdate.run(r1.lastInsertRowid, 'شوهد طفل بنفس المواصفات مع مسعفين متجهين نحو مجمع الشفاء.', 'شارع الوحدة - غزة', 'متطوع إسعاف');
  insertUpdate.run(r3.lastInsertRowid, 'تم رصد سيدة مسنة قرب نقطة توزيع المياه في بني سهيلا.', 'بني سهيلا - خانيونس', 'أحمد أبو طير');

  // Seed masked lost documents
  const insertDoc = db.prepare(`
    INSERT INTO documents (doc_type, holder_name, masked_number, governorate, found_location, contact_info)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertDoc.run('هوية فلسطينية', 'خالد محمد المصري', '40•••••19', 'غزة', 'ساحة مستشفى الشفاء', '0599001122 - أمانات الشفاء');
  insertDoc.run('جواز سفر', 'مريم عبد الله زعرب', '91•••••42', 'رفح', 'مدرسة ذكور رفح الإعدادية', '0599332211 - لجنة الإيواء');
  insertDoc.run('شهادة ميلاد', 'كريم طارق بركة', '80•••••75', 'الوسطى', 'مستشفى شهداء الأقصى - دير البلح', '0598443322 - مكتب الاستقبال');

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

module.exports = { db, initDatabase };
