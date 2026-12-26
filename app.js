// Global state variables for active filters, current user, and selected case
let activeTypeFilter = 'all';
let selectedCaseId = null;
let allReportsCache = [];
let currentUser = null;
let pendingProtectedAction = null;

// Masks middle digits of a document number like 40•••••19 for privacy
function maskDocNumber(rawNumber) {
  const clean = String(rawNumber || '').trim();
  if (clean.length <= 4) return '••••';
  return clean.slice(0, 2) + '•••••' + clean.slice(-2);
}

// Opens a modal popup by its HTML element id
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

// Closes a modal popup by its HTML element id
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

// Fetches the currently logged-in user from GET /api/auth/me
async function checkAuth() {
  const res = await fetch('/api/auth/me');
  const data = await res.json();
  currentUser = data.user || null;
  updateAuthUI();
}

// Updates header buttons and badges based on whether the user is logged in
function updateAuthUI() {
  const badge = document.getElementById('userBadge');
  const loginBtn = document.getElementById('openAuthBtn');
  const heroAuthBtn = document.getElementById('heroAuthBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  if (currentUser) {
    if (badge) {
      badge.textContent = `مرحباً، ${currentUser.full_name}`;
      badge.classList.remove('hidden');
    }
    if (loginBtn) loginBtn.classList.add('hidden');
    if (heroAuthBtn) heroAuthBtn.classList.add('hidden');
    if (logoutBtn) logoutBtn.classList.remove('hidden');
  } else {
    if (badge) badge.classList.add('hidden');
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (heroAuthBtn) heroAuthBtn.classList.remove('hidden');
    if (logoutBtn) logoutBtn.classList.add('hidden');
  }
}

// Opens the login/register modal with an optional explanatory message
function openAuthModal(noticeText) {
  const noticeEl = document.getElementById('authNotice');
  if (noticeEl) {
    if (noticeText) {
      noticeEl.textContent = noticeText;
      noticeEl.classList.remove('hidden');
    } else {
      noticeEl.classList.add('hidden');
    }
  }
  openModal('authModal');
}

// Runs a protected action immediately if logged in, or prompts login first
function requireLoginThen(actionFn, noticeText) {
  if (currentUser) {
    actionFn();
  } else {
    pendingProtectedAction = actionFn;
    openAuthModal(noticeText || 'يرجى تسجيل الدخول أولاً لإتمام هذه العملية.');
  }
}

// Switches inside the Auth Modal between Login and Register forms
function switchAuthFormTab(mode) {
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginTab = document.getElementById('showLoginTabBtn');
  const registerTab = document.getElementById('showRegisterTabBtn');
  if (!loginForm || !registerForm) return;

  if (mode === 'login') {
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
    loginTab.classList.add('bg-white', 'text-[#0F4C5C]', 'shadow-sm');
    registerTab.classList.remove('bg-white', 'text-[#0F4C5C]', 'shadow-sm');
  } else {
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
    registerTab.classList.add('bg-white', 'text-[#0F4C5C]', 'shadow-sm');
    loginTab.classList.remove('bg-white', 'text-[#0F4C5C]', 'shadow-sm');
  }
}

// Submits user login credentials to POST /api/auth/login
async function handleLogin(event) {
  event.preventDefault();
  const form = event.target;
  const errEl = document.getElementById('loginError');
  errEl.classList.add('hidden');

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email_or_phone: form.email_or_phone.value,
      password: form.password.value
    })
  });
  const data = await res.json();

  if (!res.ok) {
    errEl.textContent = data.error || 'تعذر تسجيل الدخول.';
    errEl.classList.remove('hidden');
    return;
  }

  currentUser = data.user;
  updateAuthUI();
  closeModal('authModal');
  form.reset();

  if (document.getElementById('tabMyReports')) loadMyReports();
  if (pendingProtectedAction) {
    const fn = pendingProtectedAction;
    pendingProtectedAction = null;
    fn();
  }
}

// Submits new user registration to POST /api/auth/register
async function handleRegister(event) {
  event.preventDefault();
  const form = event.target;
  const errEl = document.getElementById('registerError');
  errEl.classList.add('hidden');

  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: form.full_name.value,
      email_or_phone: form.email_or_phone.value,
      password: form.password.value
    })
  });
  const data = await res.json();

  if (!res.ok) {
    errEl.textContent = data.error || 'تعذر إنشاء الحساب.';
    errEl.classList.remove('hidden');
    return;
  }

  currentUser = data.user;
  updateAuthUI();
  closeModal('authModal');
  form.reset();

  if (document.getElementById('tabMyReports')) loadMyReports();
  if (pendingProtectedAction) {
    const fn = pendingProtectedAction;
    pendingProtectedAction = null;
    fn();
  }
}

// Logs out the current user via POST /api/auth/logout
async function logoutUser() {
  await fetch('/api/auth/logout', { method: 'POST' });
  currentUser = null;
  updateAuthUI();
  if (document.getElementById('tabMyReports')) loadMyReports();
  if (document.getElementById('adminLoginGate')) initAdminPage();
}

// Returns a calm muted status badge HTML string based on report status
function getStatusBadge(report) {
  if (report.status === 'Reunited') {
    return '<span class="badge-reunited text-xs font-bold px-2.5 py-1 rounded-full">تم لمّ الشمل</span>';
  }
  if (report.report_type === 'hospital') {
    return '<span class="badge-hospital text-xs font-bold px-2.5 py-1 rounded-full">مجهول الهوية - مستشفى</span>';
  }
  if (report.report_type === 'found') {
    return '<span class="badge-found text-xs font-bold px-2.5 py-1 rounded-full">تم العثور عليه</span>';
  }
  return '<span class="badge-missing text-xs font-bold px-2.5 py-1 rounded-full">مفقود</span>';
}

// Builds HTML for a person's photo with optional privacy blur for hospital cases
function getPhotoMarkup(report, showToggleButton) {
  const isBlurred = report.privacy_blur === 1 && report.status !== 'Reunited';
  const blurClass = isBlurred ? 'blurred-photo' : '';

  if (!report.photo_path) {
    return `
      <div class="w-full h-40 bg-slate-100 border border-slate-200 rounded-xl flex flex-col items-center justify-center text-slate-500">
        <span class="text-3xl">👤</span>
        <span class="text-xs font-semibold mt-1">${report.report_type === 'hospital' ? 'حالة مستشفى (حماية الخصوصية)' : 'لا توجد صورة مرفقة'}</span>
      </div>
    `;
  }

  return `
    <div class="relative w-full h-40 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
      <img id="photo-${report.id}" src="${report.photo_path}" alt="${report.full_name}" class="case-photo w-full h-full object-cover ${blurClass}" />
      <div class="lite-placeholder hidden w-full h-full items-center justify-center bg-slate-100 text-xs text-slate-600 font-bold">
        ⚡ الوضع الخفيف: الصورة مخفية لتوفير البيانات
      </div>
      ${isBlurred && showToggleButton ? `
        <button type="button" onclick="togglePhotoBlur(${report.id})" class="absolute bottom-2 left-2 bg-slate-900/75 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg">
          👁️ إظهار / تمويه
        </button>
      ` : ''}
    </div>
  `;
}

// Toggles the privacy blur filter on a hospital case photo
function togglePhotoBlur(reportId) {
  const img = document.getElementById(`photo-${reportId}`);
  if (img) img.classList.toggle('blurred-photo');
}

// Switches between interactive tabs on portal.html without reloading
function switchTab(tabId, btnId) {
  document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-outline');
  });

  const activePanel = document.getElementById(tabId);
  const activeBtn = document.getElementById(btnId);
  if (activePanel) activePanel.classList.remove('hidden');
  if (activeBtn) {
    activeBtn.classList.remove('btn-outline');
    activeBtn.classList.add('btn-primary');
  }

  if (tabId === 'tabMyReports') loadMyReports();
}

// Toggles Data-Saver Lite Mode to hide photos on slow connections
function toggleLiteMode() {
  document.body.classList.toggle('lite-mode');
  const isLite = document.body.classList.contains('lite-mode');
  const statusEl = document.getElementById('liteModeStatus');
  if (statusEl) statusEl.textContent = isLite ? 'مفعّل' : 'إيقاف';
}

// Fetches live counters from /api/stats and updates summary cards
async function loadStats() {
  const res = await fetch('/api/stats');
  const stats = await res.json();

  if (document.getElementById('statTotal')) {
    document.getElementById('statTotal').textContent = stats.totalReports;
    document.getElementById('statMissing').textContent = stats.missingCount;
    document.getElementById('statReunited').textContent = stats.reunitedCount;
    document.getElementById('statDocs').textContent = stats.documentsCount;
  }
}

// Fetches person reports from /api/reports using current search filters
async function loadReports() {
  const q = document.getElementById('searchInput')?.value.trim() || '';
  const gov = document.getElementById('govFilter')?.value || '';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (gov) params.set('governorate', gov);
  if (activeTypeFilter !== 'all') params.set('type', activeTypeFilter);

  const res = await fetch('/api/reports?' + params.toString());
  const reports = await res.json();
  allReportsCache = reports;

  renderReports(reports);
  updateMapCounts(reports);
}

// Renders report cards into the main grid on Tab 1
function renderReports(reports) {
  const grid = document.getElementById('reportsGrid');
  if (!grid) return;

  if (reports.length === 0) {
    grid.innerHTML = '<div class="col-span-full calm-card text-center py-10 text-slate-500 font-bold">لا توجد حالات مطابقة لبحثك حالياً.</div>';
    return;
  }

  grid.innerHTML = reports.map((r) => `
    <article class="calm-card p-4 flex flex-col justify-between gap-3">
      <div>
        ${getPhotoMarkup(r, true)}
        <div class="flex items-center justify-between gap-2 mt-3">
          ${getStatusBadge(r)}
          <span class="font-mono-code text-xs text-slate-400">#ATH-${r.id}</span>
        </div>
        <h3 class="text-base font-extrabold text-slate-800 mt-2">${r.full_name}</h3>
        <div class="text-xs text-slate-600 mt-1 space-y-1">
          <div>📍 ${r.governorate} — ${r.location_details}</div>
          <div>العمر: <strong>${r.age} سنة</strong> | القرابة: <strong>${r.kinship}</strong></div>
          <p class="text-slate-500 pt-1">${r.description}</p>
        </div>
      </div>
      <button type="button" onclick="openCaseModal(${r.id})" class="w-full btn-outline font-bold py-2 rounded-xl text-xs">
        عرض ملف الحالة والخط الزمني
      </button>
    </article>
  `).join('');
}

// Updates case count badges on the interactive SVG Gaza map
function updateMapCounts(reports) {
  const govs = ['شمال غزة', 'غزة', 'الوسطى', 'خانيونس', 'رفح'];
  govs.forEach((gov) => {
    const count = reports.filter((r) => r.governorate === gov).length;
    const badge = document.getElementById(`mapCount-${gov}`);
    if (badge) badge.textContent = count;
  });
  renderMapCases(reports, 'كل المحافظات');
}

// Displays cases for a selected Gaza governorate inside Tab 2
function renderMapCases(reports, titleLabel) {
  const listEl = document.getElementById('mapCasesList');
  const titleEl = document.getElementById('mapSelectedTitle');
  if (!listEl || !titleEl) return;

  titleEl.textContent = `الحالات في: ${titleLabel} (${reports.length})`;
  if (reports.length === 0) {
    listEl.innerHTML = '<div class="text-sm text-slate-500 py-4 text-center">لا توجد بلاغات في هذه المحافظة حالياً.</div>';
    return;
  }

  listEl.innerHTML = reports.map((r) => `
    <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          ${getStatusBadge(r)}
          <span class="font-bold text-sm text-slate-800">${r.full_name}</span>
        </div>
        <div class="text-xs text-slate-500 mt-1">${r.location_details} (${r.age} سنة)</div>
      </div>
      <button type="button" onclick="openCaseModal(${r.id})" class="btn-primary text-xs font-bold px-3 py-1.5 rounded-lg">
        التفاصيل
      </button>
    </div>
  `).join('');
}

// Fetches lost documents from /api/documents and renders masked cards in Tab 3
async function loadDocuments() {
  const grid = document.getElementById('docsGrid');
  if (!grid) return;

  const res = await fetch('/api/documents');
  const docs = await res.json();

  if (docs.length === 0) {
    grid.innerHTML = '<div class="col-span-full calm-card text-center py-8 text-slate-500">لا توجد وثائق مسجلة حتى الآن.</div>';
    return;
  }

  grid.innerHTML = docs.map((d) => `
    <div class="calm-card p-4 space-y-2">
      <div class="flex items-center justify-between">
        <span class="bg-slate-100 text-[#0F4C5C] border border-slate-200 text-xs font-bold px-2.5 py-1 rounded-full">${d.doc_type}</span>
        <span class="font-mono-code text-sm font-bold text-[#0F4C5C] bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">${d.masked_number}</span>
      </div>
      <h3 class="font-extrabold text-slate-800 text-base pt-1">${d.holder_name}</h3>
      <div class="text-xs text-slate-600 space-y-1">
        <div>📍 المحافظة: <strong>${d.governorate}</strong></div>
        <div>📌 مكان العثور: ${d.found_location}</div>
        <div>📞 الاستلام: <strong class="text-[#0F4C5C]">${d.contact_info}</strong></div>
      </div>
    </div>
  `).join('');
}

// Loads reports and documents created by the currently logged-in user
async function loadMyReports() {
  const guestBox = document.getElementById('myReportsGuestNotice');
  const contentBox = document.getElementById('myReportsContent');
  if (!guestBox || !contentBox) return;

  if (!currentUser) {
    guestBox.classList.remove('hidden');
    contentBox.classList.add('hidden');
    return;
  }

  guestBox.classList.add('hidden');
  contentBox.classList.remove('hidden');

  const res = await fetch('/api/my-reports');
  if (!res.ok) return;
  const data = await res.json();

  const repGrid = document.getElementById('myReportsGrid');
  const docGrid = document.getElementById('myDocsGrid');

  repGrid.innerHTML = data.reports.length === 0
    ? '<div class="col-span-full calm-card p-6 text-center text-xs text-slate-500">لم تقم بإضافة أي بلاغ شخص بعد.</div>'
    : data.reports.map((r) => `
      <div class="calm-card p-4 space-y-2">
        <div class="flex items-center justify-between">
          ${getStatusBadge(r)}
          <span class="font-mono-code text-xs text-slate-400">#ATH-${r.id}</span>
        </div>
        <h3 class="font-extrabold text-sm text-slate-800">${r.full_name}</h3>
        <div class="text-xs text-slate-600">${r.governorate} — ${r.location_details}</div>
        <button type="button" onclick="openCaseModal(${r.id})" class="w-full btn-outline font-bold py-1.5 rounded-xl text-xs">فتح الملف</button>
      </div>
    `).join('');

  docGrid.innerHTML = data.documents.length === 0
    ? '<div class="col-span-full calm-card p-6 text-center text-xs text-slate-500">لم تقم بتسجيل أي وثيقة بعد.</div>'
    : data.documents.map((d) => `
      <div class="calm-card p-4 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-[#0F4C5C]">${d.doc_type}</span>
          <span class="font-mono-code text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">${d.masked_number}</span>
        </div>
        <div class="font-extrabold text-sm text-slate-800">${d.holder_name}</div>
        <div class="text-xs text-slate-500">${d.governorate} — ${d.found_location}</div>
      </div>
    `).join('');
}

// Uploads a photo to /api/search-image and alerts the registered relative
async function handlePhotoSearch(file) {
  if (!file) return;
  const formData = new FormData();
  formData.append('image', file);

  const res = await fetch('/api/search-image', { method: 'POST', body: formData });
  const data = await res.json();

  const alertBox = document.getElementById('photoMatchAlert');
  const detailsBox = document.getElementById('photoMatchDetails');
  if (!alertBox || !detailsBox) return;

  if (data.matches && data.matches.length > 0) {
    detailsBox.innerHTML = data.matches.map((m) => `
      <div class="bg-white p-3 rounded-xl border border-emerald-200">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-extrabold text-[#0F4C5C]">${m.full_name} (${m.governorate})</span>
          <span class="badge-reunited text-xs font-bold px-2.5 py-0.5 rounded-full">تطابق: ${m.similarity}%</span>
        </div>
        <p class="text-xs text-slate-700 font-semibold mt-1.5">
          🔔 القريب المسجل (${m.kinship}): ${m.relative_name} — <span class="font-mono-code">${m.relative_phone}</span>
        </p>
        <button type="button" onclick="openCaseModal(${m.id})" class="mt-1.5 text-xs font-bold text-[#0F4C5C] underline">فتح ملف الحالة</button>
      </div>
    `).join('');
  } else {
    detailsBox.innerHTML = '<p>لم يتم العثور على تطابق مرئي في السجلات الحالية.</p>';
  }

  alertBox.classList.remove('hidden');
}

// Submits a new person report to POST /api/reports (requires login)
async function submitReportForm(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);

  const res = await fetch('/api/reports', { method: 'POST', body: formData });
  if (res.status === 401) {
    closeModal('reportModal');
    openAuthModal('يرجى تسجيل الدخول أولاً لإرسال بلاغ جديد.');
    return;
  }

  const result = await res.json();
  if (result.success) {
    form.classList.add('hidden');
    document.getElementById('reportReassuranceText').textContent = result.reassuranceMessage;
    document.getElementById('reportSuccessBox').classList.remove('hidden');
    await loadStats();
    await loadReports();
    await loadMyReports();
  }
}

// Submits a new found document to POST /api/documents (requires login)
async function submitDocForm(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
    doc_type: form.doc_type.value,
    holder_name: form.holder_name.value,
    doc_number: form.doc_number.value,
    governorate: form.governorate.value,
    found_location: form.found_location.value,
    contact_info: form.contact_info.value
  };

  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.status === 401) {
    closeModal('docModal');
    openAuthModal('يرجى تسجيل الدخول أولاً لتسجيل وثيقة معثور عليها.');
    return;
  }

  if (res.ok) {
    form.reset();
    document.getElementById('maskedPreview').textContent = '--';
    closeModal('docModal');
    await loadStats();
    await loadDocuments();
    await loadMyReports();
  }
}

// Fetches one case and its sighting timeline to display in Modal 3
async function openCaseModal(id) {
  selectedCaseId = id;
  const res = await fetch(`/api/reports/${id}`);
  const data = await res.json();
  const r = data.report;
  const updates = data.updates || [];

  document.getElementById('caseModalTitle').textContent = `ملف الحالة: ${r.full_name} (#ATH-${r.id})`;
  document.getElementById('caseModalBody').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>${getPhotoMarkup(r, true)}</div>
      <div class="space-y-1.5 text-sm">
        <div>${getStatusBadge(r)}</div>
        <div><strong>المحافظة:</strong> ${r.governorate}</div>
        <div><strong>الموقع:</strong> ${r.location_details}</div>
        <div><strong>العمر:</strong> ${r.age} سنة</div>
        <div><strong>القريب (${r.kinship}):</strong> ${r.relative_name}</div>
        <div><strong>هاتف التواصل:</strong> <span class="font-mono-code font-bold">${r.relative_phone}</span></div>
        <p class="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200">${r.description}</p>
      </div>
    </div>

    <div class="mt-4">
      <h4 class="text-sm font-extrabold text-[#0F4C5C] mb-2">الخط الزمني والمشاهدات (${updates.length})</h4>
      <div class="space-y-2 max-h-40 overflow-y-auto">
        ${updates.length === 0 ? '<div class="text-xs text-slate-500">لا توجد تحديثات مشاهدة مسجلة حتى الآن.</div>' : updates.map((u) => `
          <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs">
            <div class="font-bold text-[#0F4C5C]">📍 ${u.location} — ${u.reported_by}</div>
            <div class="text-slate-700 mt-1">${u.update_text}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  openModal('caseModal');
}

// Adds a new sighting update for the opened case (requires login)
async function submitCaseUpdate(event) {
  event.preventDefault();
  if (!selectedCaseId) return;

  if (!currentUser) {
    closeModal('caseModal');
    openAuthModal('يرجى تسجيل الدخول أولاً لإضافة تحديث مشاهدة.');
    return;
  }

  const payload = {
    update_text: document.getElementById('updateTextInput').value,
    location: document.getElementById('updateLocationInput').value,
    reported_by: document.getElementById('updateReporterInput').value
  };

  const res = await fetch(`/api/reports/${selectedCaseId}/updates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    event.target.reset();
    await openCaseModal(selectedCaseId);
  }
}

// Sends a message or name search to POST /api/chat and appends replies
async function sendChatMessage(messageText) {
  const cleanText = String(messageText || '').trim();
  if (!cleanText) return;

  const messagesBox = document.getElementById('chatMessages');
  messagesBox.innerHTML += `
    <div class="bg-[#0F4C5C] text-white rounded-xl p-2.5 mr-8 text-right">${cleanText}</div>
  `;
  messagesBox.scrollTop = messagesBox.scrollHeight;

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: cleanText })
  });
  const data = await res.json();

  messagesBox.innerHTML += `
    <div class="bg-slate-50 border border-slate-200 text-slate-800 rounded-xl p-2.5 ml-6 whitespace-pre-line leading-relaxed">${data.reply}</div>
  `;
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

// Checks admin session on admin.html and toggles Login Gate vs Split View
async function initAdminPage() {
  await checkAuth();
  const gate = document.getElementById('adminLoginGate');
  const content = document.getElementById('adminDashboardContent');
  const logoutBtn = document.getElementById('adminLogoutBtn');

  if (currentUser && currentUser.role === 'admin') {
    gate.classList.add('hidden');
    content.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    await loadAdminMatches();
  } else {
    gate.classList.remove('hidden');
    content.classList.add('hidden');
    logoutBtn.classList.add('hidden');
  }
}

// Authenticates hospital staff on admin.html and opens the Split View
async function handleAdminLogin(event) {
  event.preventDefault();
  const form = event.target;
  const errEl = document.getElementById('adminLoginError');
  errEl.classList.add('hidden');

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email_or_phone: form.email_or_phone.value,
      password: form.password.value
    })
  });
  const data = await res.json();

  if (!res.ok || data.user.role !== 'admin') {
    errEl.textContent = !res.ok ? (data.error || 'بيانات غير صحيحة') : 'هذا الحساب ليس لديه صلاحية طاقم المستشفى.';
    errEl.classList.remove('hidden');
    return;
  }

  currentUser = data.user;
  form.reset();
  await initAdminPage();
}

// Loads candidate matches for the Hospital Split View on admin.html
async function loadAdminMatches() {
  const container = document.getElementById('adminMatchesContainer');
  if (!container) return;

  const [statsRes, matchesRes] = await Promise.all([fetch('/api/stats'), fetch('/api/matches')]);
  const stats = await statsRes.json();
  if (!matchesRes.ok) return;
  const matches = await matchesRes.json();

  document.getElementById('adminPendingCount').textContent = stats.pendingMatches;
  document.getElementById('adminReunitedCount').textContent = stats.reunitedCount;
  document.getElementById('adminTotalReports').textContent = stats.totalReports;

  if (matches.length === 0) {
    container.innerHTML = '<div class="calm-card p-8 text-center text-slate-500">لا توجد تطابقات مسجلة حالياً.</div>';
    return;
  }

  container.innerHTML = matches.map((m) => `
    <div class="calm-card p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 mb-4">
        <div class="flex items-center gap-2">
          <span class="bg-slate-100 text-[#0F4C5C] border border-slate-200 text-xs font-bold px-3 py-1 rounded-full font-mono-code">Match #${m.id}</span>
          <span class="badge-found text-xs font-bold px-3 py-1 rounded-full">نسبة التطابق: ${m.similarity_score}%</span>
        </div>
        <div>
          ${m.decision === 'Confirmed'
            ? '<span class="badge-reunited text-xs font-bold px-3 py-1 rounded-full">✅ تم تأكيد التطابق ولمّ الشمل</span>'
            : m.decision === 'Rejected'
              ? '<span class="bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold px-3 py-1 rounded-full">❌ مرفوض</span>'
              : '<span class="badge-hospital text-xs font-bold px-3 py-1 rounded-full">⏳ بانتظار المراجعة</span>'
          }
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
          <div class="text-xs font-extrabold text-slate-500">1. بلاغ العائلة (مفقود)</div>
          <div class="font-extrabold text-[#0F4C5C]">${m.family_name} (${m.family_age} سنة)</div>
          <div class="text-xs text-slate-700">📍 ${m.family_gov} — ${m.family_location}</div>
          <div class="text-xs text-slate-700">👨‍👩‍👧 القريب (${m.family_kinship}): <strong>${m.family_relative}</strong> — <span class="font-mono-code">${m.family_phone}</span></div>
          <div class="text-xs text-slate-600 pt-1">${m.family_desc}</div>
        </div>

        <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
          <div class="text-xs font-extrabold text-slate-500">2. حالة المستشفى (مجهول الهوية)</div>
          <div class="font-extrabold text-[#0F4C5C]">${m.hospital_name} (${m.hospital_age} سنة)</div>
          <div class="text-xs text-slate-700">🏥 ${m.hospital_gov} — ${m.hospital_location}</div>
          <div class="text-xs text-slate-700">🩺 الجهة: <strong>${m.hospital_relative}</strong> — <span class="font-mono-code">${m.hospital_phone}</span></div>
          <div class="text-xs text-slate-600 pt-1">${m.hospital_desc}</div>
        </div>
      </div>

      <div class="mt-3 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
        <strong>ملاحظة المطابقة:</strong> ${m.match_notes}
      </div>

      ${m.decision === 'Pending' ? `
        <div class="flex flex-wrap gap-3 mt-4">
          <button type="button" onclick="decideMatch(${m.id}, 'Confirmed')" class="flex-1 btn-primary font-bold py-2.5 px-4 rounded-xl text-sm">
            ✅ تأكيد التطابق وإشعار العائلة
          </button>
          <button type="button" onclick="decideMatch(${m.id}, 'Rejected')" class="btn-outline font-bold py-2.5 px-6 rounded-xl text-sm">
            ✕ رفض
          </button>
        </div>
      ` : ''}
    </div>
  `).join('');
}

// Sends reviewer decision (Confirmed or Rejected) to POST /api/matches/:id/decide
async function decideMatch(matchId, decision) {
  const res = await fetch(`/api/matches/${matchId}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision })
  });
  const data = await res.json();

  if (data.success) {
    const banner = document.getElementById('adminActionBanner');
    const textEl = document.getElementById('adminActionText');
    if (banner && textEl) {
      textEl.textContent = data.message;
      banner.classList.remove('hidden');
    }
    await loadAdminMatches();
  }
}

// Wires up shared auth controls and page-specific listeners on startup
async function initApp() {
  // Shared Auth Modal & Header Buttons (Landing + Portal)
  if (document.getElementById('authModal')) {
    await checkAuth();
    document.getElementById('openAuthBtn')?.addEventListener('click', () => openAuthModal(''));
    document.getElementById('heroAuthBtn')?.addEventListener('click', () => openAuthModal(''));
    document.getElementById('logoutBtn')?.addEventListener('click', logoutUser);
    document.getElementById('showLoginTabBtn')?.addEventListener('click', () => switchAuthFormTab('login'));
    document.getElementById('showRegisterTabBtn')?.addEventListener('click', () => switchAuthFormTab('register'));
    document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
    document.getElementById('registerForm')?.addEventListener('submit', handleRegister);
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
  }

  // Load stats on both Landing Page and Portal
  if (document.getElementById('statTotal')) {
    loadStats();
  }

  // Portal Page Initialization (portal.html)
  if (document.getElementById('reportsGrid')) {
    loadReports();
    loadDocuments();

    document.getElementById('liteModeBtn').addEventListener('click', toggleLiteMode);
    document.getElementById('searchBtn').addEventListener('click', loadReports);
    document.getElementById('govFilter').addEventListener('change', loadReports);
    document.getElementById('searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadReports();
    });

    document.getElementById('photoSearchBtn').addEventListener('click', () => {
      document.getElementById('photoSearchInput').click();
    });
    document.getElementById('photoSearchInput').addEventListener('change', (e) => {
      handlePhotoSearch(e.target.files[0]);
    });
    document.getElementById('closePhotoAlertBtn').addEventListener('click', () => {
      document.getElementById('photoMatchAlert').classList.add('hidden');
    });

    // Interactive Tabs
    document.getElementById('tabBtnCases').addEventListener('click', () => switchTab('tabCases', 'tabBtnCases'));
    document.getElementById('tabBtnMap').addEventListener('click', () => switchTab('tabMap', 'tabBtnMap'));
    document.getElementById('tabBtnDocs').addEventListener('click', () => switchTab('tabDocs', 'tabBtnDocs'));
    document.getElementById('tabBtnMyReports').addEventListener('click', () => switchTab('tabMyReports', 'tabBtnMyReports'));
    document.getElementById('myReportsLoginBtn').addEventListener('click', () => openAuthModal('سجّل الدخول لعرض بلاغاتك ووثائقك.'));

    // Type filter pills
    document.querySelectorAll('.type-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.type-pill').forEach((p) => {
          p.classList.remove('bg-[#0F4C5C]', 'text-white');
          p.classList.add('bg-white', 'border', 'border-slate-300', 'text-slate-700');
        });
        pill.classList.remove('bg-white', 'border', 'border-slate-300', 'text-slate-700');
        pill.classList.add('bg-[#0F4C5C]', 'text-white');
        activeTypeFilter = pill.dataset.typeFilter;
        loadReports();
      });
    });

    // Gaza SVG Map pins
    document.querySelectorAll('.gaza-pin').forEach((pin) => {
      pin.addEventListener('click', () => {
        const gov = pin.dataset.gov;
        const filtered = allReportsCache.filter((r) => r.governorate === gov);
        renderMapCases(filtered, gov);
      });
    });
    document.getElementById('mapShowAllBtn').addEventListener('click', () => {
      renderMapCases(allReportsCache, 'كل المحافظات');
    });

    // Protected Create Modals (require login before opening)
    document.getElementById('openReportModalBtn').addEventListener('click', () => {
      requireLoginThen(() => openModal('reportModal'), 'يرجى تسجيل الدخول أولاً لتقديم بلاغ مفقود أو موجود.');
    });
    document.getElementById('openDocModalBtn').addEventListener('click', () => {
      requireLoginThen(() => openModal('docModal'), 'يرجى تسجيل الدخول أولاً لتسجيل وثيقة معثور عليها.');
    });
    document.getElementById('openDocModalBtnHeader').addEventListener('click', () => {
      requireLoginThen(() => openModal('docModal'), 'يرجى تسجيل الدخول أولاً لتسجيل وثيقة معثور عليها.');
    });

    // Forms
    document.getElementById('reportForm').addEventListener('submit', submitReportForm);
    document.getElementById('resetReportFormBtn').addEventListener('click', () => {
      document.getElementById('reportForm').reset();
      document.getElementById('reportForm').classList.remove('hidden');
      document.getElementById('reportSuccessBox').classList.add('hidden');
    });

    document.getElementById('docNumberInput').addEventListener('input', (e) => {
      document.getElementById('maskedPreview').textContent = e.target.value ? maskDocNumber(e.target.value) : '--';
    });
    document.getElementById('docForm').addEventListener('submit', submitDocForm);
    document.getElementById('caseUpdateForm').addEventListener('submit', submitCaseUpdate);

    // Floating Chatbot
    document.getElementById('chatToggleBtn').addEventListener('click', () => {
      document.getElementById('chatPopup').classList.toggle('hidden');
    });
    document.getElementById('closeChatBtn').addEventListener('click', () => {
      document.getElementById('chatPopup').classList.add('hidden');
    });
    document.querySelectorAll('.chat-quick-btn').forEach((btn) => {
      btn.addEventListener('click', () => sendChatMessage(btn.textContent.trim()));
    });
    document.getElementById('chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chatInput');
      sendChatMessage(input.value);
      input.value = '';
    });
  }

  // Admin Dashboard Initialization (admin.html)
  if (document.getElementById('adminLoginGate')) {
    initAdminPage();
    document.getElementById('adminLoginForm').addEventListener('submit', handleAdminLogin);
    document.getElementById('adminLogoutBtn').addEventListener('click', logoutUser);
    document.getElementById('refreshMatchesBtn').addEventListener('click', loadAdminMatches);
    document.getElementById('closeAdminBannerBtn').addEventListener('click', () => {
      document.getElementById('adminActionBanner').classList.add('hidden');
    });
  }
}

document.addEventListener('DOMContentLoaded', initApp);
