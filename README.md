# نظام أثر (Athar) — منصة البحث عن المفقودين ولمّ الشمل والدعم النفسي في غزة

منصة ويب خفيفة ومتجاوبة (PWA) لمساعدة العائلات والمستشفيات في قطاع غزة على تسجيل المفقودين ومجهولي الهوية، حفظ الوثائق المفقودة مع إخفاء أرقامها تلقائياً، وتقديم إرشادات الدعم النفسي الأولي.

A lightweight, beginner-friendly Web & PWA system for missing persons, family reunification, masked lost documents, and basic psychological first-aid support in Gaza.

---

## المتطلبات / Requirements
- **Node.js v22.13+** (uses built-in `node:sqlite` — no C++ build tools or API keys required).

---

## 1. التشغيل محلياً على جهازك (Run Locally on Desktop)

افتح مجلد المشروع في الطرفية (Terminal) ونفّذ الأوامر التالية:

```bash
npm install
npm start
```

- يتم إنشاء قاعدة البيانات `athar.db` ومجلد `uploads/` وتعبئة البيانات التجريبية تلقائياً عند التشغيل الأول.
- **البوابة العامة (Public Portal):** `http://localhost:3000`
- **لوحة المستشفى والمراجعة (Admin Dashboard):** `http://localhost:3000/admin.html`

---

## 2. رفع المشروع إلى GitHub (Push to GitHub)

1. أنشئ مستودعاً جديداً (New Repository) على [GitHub](https://github.com/new) بدون إضافة ملفات تلقائية.
2. نفّذ الأوامر التالية داخل مجلد `athar-project` (مع استبدال رابط مستودعك):

```bash
git init
git add .
git commit -m "Initial commit: Athar graduation project"
git branch -M main
git remote add origin https://github.com/USERNAME/athar-project.git
git push -u origin main
```

> ملف `.gitignore` يستثني `node_modules/` و `.env` و `athar.db` تلقائياً.

---

## 3. النشر المباشر للحصول على رابط عام (Deploy Live for a Public URL)

### الخيار أ: النشر على Render.com (مجاني وسريع)
1. سجّل الدخول إلى [Render.com](https://render.com) واضغط **New +** ← **Web Service**.
2. اربط مستودع `athar-project` من GitHub.
3. تأكد من الإعدادات التالية:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. اضغط **Deploy Web Service**. سيقرأ الخادم المنفذ تلقائياً من `process.env.PORT || 3000` ويُنشئ `athar.db` مع بيانات غزة التجريبية مباشرة، ويعطيك رابطاً عاماً مثل `https://athar-project.onrender.com`.

### الخيار ب: النشر على Replit
1. افتح [Replit.com](https://replit.com) واضغط **Create Repl** ← **Import from GitHub** (أو ارفع ملفات المشروع مباشرة).
2. تأكد أن أمر التشغيل هو `npm start` (أو `node server.js`).
3. اضغط **Run** وسيعمل الموقع فوراً عبر رابط عام قابل للمشاركة.

---

## هيكل المشروع (Project Structure)
```text
athar-project/
├── .gitignore
├── README.md
├── package.json
├── database.js          # Auto-creates athar.db + 4 SQLite tables + Gaza demo seed
├── server.js            # Express API (PORT = process.env.PORT || 3000)
├── uploads/             # Auto-created folder for uploaded photos
└── public/
    ├── index.html       # Main RTL public portal (tabs, modals, Gaza SVG map, chatbot)
    ├── admin.html       # Hospital & Human Reviewer Split View dashboard
    └── app.js           # Clean Vanilla JS connecting UI to API
```
