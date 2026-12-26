# نظام أثر (Athar) — منصة البحث عن المفقودين ولمّ الشمل والدعم النفسي في غزة

منصة ويب خفيفة وهادئة (PWA) مبنية بـ Node.js و Express و SQLite، لمساعدة العائلات والمستشفيات في قطاع غزة على البحث عن المفقودين، مطابقة الحالات مجهولة الهوية، حفظ الوثائق المفقودة مع إخفاء أرقامها تلقائياً، وتقديم إرشادات الدعم النفسي الأولي.

A calm, minimalist, beginner-friendly Web & PWA system for missing persons, family reunification, masked lost documents, and psychological first-aid support in Gaza.

---

## الروابط المباشرة / Live Links
- **Live Render App:** https://athar-project-c98m.onrender.com
- **Admin Dashboard:** https://athar-project-c98m.onrender.com/admin.html
- **GitHub Repository:** https://github.com/eslam-anwar1/athar-project

---

## الصلاحيات ونظام الحسابات (Authentication & Roles)

يستخدم النظام جدول `users` في SQLite مع تشفير كلمات المرور وجلسات الكوكيز عبر مكتبة `crypto` المدمجة في Node.js (بدون مكتبات ثقيلة):

- **الزوار (Guests):** يمكنهم استعراض الصفحة الرئيسية (`/`), البحث وتصفح الحالات في البوابة (`/portal.html`), استخدام خريطة غزة، وقراءة نصائح الدعم النفسي.
- **المستخدمون المسجلون (`role: 'user'`):** يُطلب تسجيل الدخول لـ:
  - تقديم بلاغ مفقود أو موجود (`POST /api/reports`)
  - إضافة تحديث مشاهدة على حالة (`POST /api/reports/:id/updates`)
  - تسجيل وثيقة معثور عليها (`POST /api/documents`)
  - عرض تبويب **«بلاغاتي»** المرتبط بحسابهم (`GET /api/my-reports`)
- **طاقم المستشفى (`role: 'admin'`):** تسجيل دخول خاص في `/admin.html` لاعتماد أو رفض التطابقات (`POST /api/matches/:id/decide`).

### حسابات تجريبية جاهزة للمناقشة (Demo Accounts)
- **مستخدم عادي:** `user@athar.ps` / `user123`
- **طاقم المستشفى (Admin):** `admin@athar.ps` / `admin123`

---

## التشغيل محلياً / Run Locally

يتطلب **Node.js v22.13+** (يستخدم `node:sqlite` المدمج).

```bash
npm install
npm start
```

- يتم إنشاء قاعدة البيانات `athar.db` ومجلد `uploads/` وتعبئة البيانات التجريبية تلقائياً عند التشغيل الأول.
- **الصفحة الرئيسية:** `http://localhost:3000`
- **بوابة البحث والبلاغات:** `http://localhost:3000/portal.html`
- **لوحة المستشفى:** `http://localhost:3000/admin.html`

---

## هيكل الملفات (Modular Root Structure)

```text
athar-project/
├── index.html          # Dedicated minimalist RTL landing page (/)
├── portal.html         # Public portal (search, Gaza map, docs, My Reports, support chat)
├── admin.html          # Hospital & reviewer Split View with admin login gate
├── app.js              # Modular Vanilla JS connecting UI, auth, and API
├── style.css           # Calm minimalist color palette & clean layout styles
├── database.js         # SQLite tables (users, person_reports, report_updates, documents, ai_matches) + seed
├── server.js           # Express server (express.static(__dirname), PORT = process.env.PORT || 3000)
├── package.json        # Dependencies: express, multer
├── .gitignore          # Ignores node_modules/, .env, athar.db, uploads/*
└── README.md
```
