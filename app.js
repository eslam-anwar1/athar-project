// Global state variables for active filters and selected case
let activeTypeFilter = 'all';
let selectedCaseId = null;
let allReportsCache = [];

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

// Returns a colored status badge HTML string based on report status and type
function getStatusBadge(report) {
  if (report.status === 'Reunited') {
    return '<span class="bg-[#1B4332] text-white text-xs font-bold px-2.5 py-1 rounded-full">تم لمّ الشمل</span>';
  }
  if (report.report_type === 'hospital') {
    return '<span class="bg-[#E09F3E] text-white text-xs font-bold px-2.5 py-1 rounded-full">مجهول الهوية - مستشفى</span>';
  }
  if (report.report_type === 'found') {
    return '<span class="bg-[#0F4C5C] text-white text-xs font-bold px-2.5 py-1 rounded-full">تم العثور عليه</span>';
  }
  return '<span class="bg-[#D62828] text-white text-xs font-bold px-2.5 py-1 rounded-full">مفقود</span>';
}

// Builds HTML for a person's photo with optional privacy blur for hospital cases
function getPhotoMarkup(report, showToggleButton) {
  const isBlurred = report.privacy_blur === 1 && report.status !== 'Reunited';
  const blurClass = isBlurred ? 'blurred-photo' : '';

  if (!report.photo_path) {
    return `
      <div class="w-full h-44 bg-[#0F4C5C]/10 rounded-xl flex flex-col items-center justify-center text-[#0F4C5C]">
        <span class="text-4xl">👤</span>
        <span class="text-xs font-bold mt-1">${report.report_type === 'hospital' ? 'حالة مستشفى (بدون صورة عامة)' : 'لا توجد صورة مرفقة'}</span>
      </div>
    `;
  }

  return `
    <div class="relative w-full h-44 rounded-xl overflow-hidden bg-gray-100">
      <img id="photo-${report.id}" src="${report.photo_path}" alt="${report.full_name}" class="case-photo w-full h-full object-cover ${blurClass}" />
      <div class="lite-placeholder hidden w-full h-full items-center justify-center bg-gray-100 text-xs text-gray-600 font-bold">
        ⚡ الوضع الخفيف: الصورة مخفية لتوفير البيانات
      </div>
      ${isBlurred && showToggleButton ? `
        <button type="button" onclick="togglePhotoBlur(${report.id})" class="absolute bottom-2 left-2 bg-black/70 hover:bg-black text-white text-[11px] font-bold px-2.5 py-1 rounded-lg">
          👁️ إظهار / تمويه الصورة
        </button>
      ` : ''}
    </div>
  `;
}

// Toggles the privacy blur filter on a hospital case photo
function togglePhotoBlur(reportId) {
  const img = document.getElementById(`photo-${reportId}`);
  if (img) {
    img.classList.toggle('blurred-photo');
  }
}

// Switches between the 3 interactive tabs without reloading the page
function switchTab(tabId, btnId) {
  document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.remove('bg-[#0F4C5C]', 'text-white');
    btn.classList.add('bg-white', 'text-gray-700', 'border', 'border-gray-300');
  });

  const activePanel = document.getElementById(tabId);
  const activeBtn = document.getElementById(btnId);
  if (activePanel) activePanel.classList.remove('hidden');
  if (activeBtn) {
    activeBtn.classList.remove('bg-white', 'text-gray-700', 'border', 'border-gray-300');
    activeBtn.classList.add('bg-[#0F4C5C]', 'text-white');
  }
}

// Toggles Data-Saver Lite Mode to hide heavy photos on slow connections
function toggleLiteMode() {
  document.body.classList.toggle('lite-mode');
  const isLite = document.body.classList.contains('lite-mode');
  const statusEl = document.getElementById('liteModeStatus');
  if (statusEl) {
    statusEl.textContent = isLite ? 'مفعّل' : 'إيقاف';
  }
}

// Fetches live counters from /api/stats and updates the header numbers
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

// Fetches missing and hospital reports from /api/reports using current filters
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
    grid.innerHTML = '<div class="col-span-full text-center py-10 bg-white rounded-2xl border border-gray-200 text-gray-500 font-bold">لا توجد حالات مطابقة لبحثك حالياً.</div>';
    return;
  }

  grid.innerHTML = reports.map((r) => `
    <article class="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between gap-3">
      <div>
        ${getPhotoMarkup(r, true)}
        <div class="flex items-center justify-between gap-2 mt-3">
          ${getStatusBadge(r)}
          <span class="font-mono-code text-xs text-gray-500">#ATH-${r.id}</span>
        </div>
        <h3 class="text-base font-extrabold text-[#0F4C5C] mt-2">${r.full_name}</h3>
        <div class="text-xs text-gray-600 mt-1 space-y-1">
          <div>📍 المحافظة: <span class="font-bold">${r.governorate}</span> — ${r.location_details}</div>
          <div>🎂 العمر: <span class="font-bold">${r.age} سنة</span> | صلة القرابة: <span class="font-bold">${r.kinship}</span></div>
          <p class="text-gray-500 line-clamp-2 pt-1">${r.description}</p>
        </div>
      </div>
      <button type="button" onclick="openCaseModal(${r.id})" class="w-full bg-[#F8F9FA] hover:bg-[#0F4C5C] hover:text-white text-[#0F4C5C] border border-[#0F4C5C]/25 font-bold py-2 rounded-xl text-xs transition">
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

  titleEl.textContent = `الحالات المسجلة في: ${titleLabel} (${reports.length})`;
  if (reports.length === 0) {
    listEl.innerHTML = '<div class="text-sm text-gray-500 py-4 text-center">لا توجد بلاغات مسجلة في هذه المحافظة حالياً.</div>';
    return;
  }

  listEl.innerHTML = reports.map((r) => `
    <div class="p-3 rounded-xl border border-gray-200 bg-[#F8F9FA] flex items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          ${getStatusBadge(r)}
          <span class="font-bold text-sm text-[#0F4C5C]">${r.full_name}</span>
        </div>
        <div class="text-xs text-gray-600 mt-1">${r.location_details} (${r.age} سنة)</div>
      </div>
      <button type="button" onclick="openCaseModal(${r.id})" class="bg-[#0F4C5C] text-white text-xs font-bold px-3 py-1.5 rounded-lg">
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
    grid.innerHTML = '<div class="col-span-full text-center py-8 text-gray-500">لا توجد وثائق مسجلة حتى الآن.</div>';
    return;
  }

  grid.innerHTML = docs.map((d) => `
    <div class="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-2">
      <div class="flex items-center justify-between">
        <span class="bg-amber-100 text-amber-900 text-xs font-bold px-2.5 py-1 rounded-full">${d.doc_type}</span>
        <span class="font-mono-code text-sm font-bold text-[#0F4C5C] bg-[#F8F9FA] px-2.5 py-1 rounded-lg border">${d.masked_number}</span>
      </div>
      <h3 class="font-extrabold text-[#0F4C5C] text-base pt-1">${d.holder_name}</h3>
      <div class="text-xs text-gray-600 space-y-1">
        <div>📍 المحافظة: <span class="font-bold">${d.governorate}</span></div>
        <div>📌 مكان العثور: ${d.found_location}</div>
        <div>📞 الاستلام: <span class="font-bold text-[#1B4332]">${d.contact_info}</span></div>
      </div>
    </div>
  `).join('');
}

// Uploads a photo to /api/search-image and alerts the first-degree relative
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
          <span class="bg-[#1B4332] text-white text-xs font-bold px-2.5 py-1 rounded-full">نسبة التطابق: ${m.similarity}%</span>
        </div>
        <p class="text-xs text-red-700 font-bold mt-2">
          🔔 تنبيه تلقائي لقريب الدرجة الأولى (${m.kinship}): ${m.relative_name} — هاتف: <span class="font-mono-code">${m.relative_phone}</span>
        </p>
        <button type="button" onclick="openCaseModal(${m.id})" class="mt-2 text-xs font-bold text-[#0F4C5C] underline">فتح ملف الحالة</button>
      </div>
    `).join('');
  } else {
    detailsBox.innerHTML = '<p>لم يتم العثور على تطابق مباشر للصورة في السجلات الحالية.</p>';
  }

  alertBox.classList.remove('hidden');
}

// Submits a new missing or found person report to POST /api/reports
async function submitReportForm(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);

  const res = await fetch('/api/reports', { method: 'POST', body: formData });
  const result = await res.json();

  if (result.success) {
    form.classList.add('hidden');
    document.getElementById('reportReassuranceText').textContent = result.reassuranceMessage;
    document.getElementById('reportSuccessBox').classList.remove('hidden');
    await loadStats();
    await loadReports();
  }
}

// Submits a new found document to POST /api/documents with masked number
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

  if (res.ok) {
    form.reset();
    document.getElementById('maskedPreview').textContent = '--';
    closeModal('docModal');
    await loadStats();
    await loadDocuments();
  }
}

// Fetches one case and its sighting timeline to display inside Modal 3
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
      <div class="space-y-2 text-sm">
        <div>${getStatusBadge(r)}</div>
        <div><strong>المحافظة:</strong> ${r.governorate}</div>
        <div><strong>الموقع:</strong> ${r.location_details}</div>
        <div><strong>العمر:</strong> ${r.age} سنة</div>
        <div><strong>القريب المسجل (${r.kinship}):</strong> ${r.relative_name}</div>
        <div><strong>هاتف التواصل:</strong> <span class="font-mono-code font-bold">${r.relative_phone}</span></div>
        <p class="text-xs text-gray-600 bg-[#F8F9FA] p-2.5 rounded-xl border">${r.description}</p>
      </div>
    </div>

    <div class="mt-4">
      <h4 class="text-sm font-extrabold text-[#0F4C5C] mb-2">الخط الزمني والمشاهدات (${updates.length})</h4>
      <div class="space-y-2 max-h-44 overflow-y-auto">
        ${updates.length === 0 ? '<div class="text-xs text-gray-500">لا توجد تحديثات مشاهدة مسجلة حتى الآن.</div>' : updates.map((u) => `
          <div class="bg-[#F8F9FA] border border-gray-200 rounded-xl p-2.5 text-xs">
            <div class="font-bold text-[#0F4C5C]">📍 ${u.location} — بواسطة: ${u.reported_by}</div>
            <div class="text-gray-700 mt-1">${u.update_text}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  openModal('caseModal');
}

// Adds a new sighting update for the currently opened case in Modal 3
async function submitCaseUpdate(event) {
  event.preventDefault();
  if (!selectedCaseId) return;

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

// Sends a message or person name search to POST /api/chat and renders replies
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
    <div class="bg-[#F8F9FA] border border-gray-200 text-gray-800 rounded-xl p-2.5 ml-6 whitespace-pre-line leading-relaxed">${data.reply}</div>
  `;
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

// Loads candidate AI matches for the Hospital & Reviewer Split View on admin.html
async function loadAdminMatches() {
  const container = document.getElementById('adminMatchesContainer');
  if (!container) return;

  const [statsRes, matchesRes] = await Promise.all([fetch('/api/stats'), fetch('/api/matches')]);
  const stats = await statsRes.json();
  const matches = await matchesRes.json();

  document.getElementById('adminPendingCount').textContent = stats.pendingMatches;
  document.getElementById('adminReunitedCount').textContent = stats.reunitedCount;
  document.getElementById('adminTotalReports').textContent = stats.totalReports;

  if (matches.length === 0) {
    container.innerHTML = '<div class="bg-white rounded-2xl p-8 text-center text-gray-500 border">لا توجد تطابقات مسجلة حالياً.</div>';
    return;
  }

  container.innerHTML = matches.map((m) => `
    <div class="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3 mb-4">
        <div class="flex items-center gap-2">
          <span class="bg-[#0F4C5C] text-white text-xs font-bold px-3 py-1 rounded-full font-mono-code">Match #${m.id}</span>
          <span class="bg-amber-100 text-amber-900 text-xs font-extrabold px-3 py-1 rounded-full">نسبة التطابق الذكي: ${m.similarity_score}%</span>
        </div>
        <div>
          ${m.decision === 'Confirmed'
            ? '<span class="bg-[#1B4332] text-white text-xs font-bold px-3 py-1 rounded-full">✅ تم تأكيد التطابق ولمّ الشمل</span>'
            : m.decision === 'Rejected'
              ? '<span class="bg-gray-200 text-gray-700 text-xs font-bold px-3 py-1 rounded-full">❌ تم الرفض</span>'
              : '<span class="bg-amber-500 text-white text-xs font-bold px-3 py-1 rounded-full">⏳ بانتظار قرار المراجع</span>'
          }
        </div>
      </div>

      <!-- Side-by-Side Split View -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="bg-red-50/60 border border-red-200 rounded-xl p-4 space-y-1.5 text-sm">
          <div class="text-xs font-extrabold text-[#D62828]">1. بلاغ العائلة (مفقود)</div>
          <div class="font-extrabold text-base text-[#0F4C5C]">${m.family_name} (${m.family_age} سنة)</div>
          <div class="text-xs text-gray-700">📍 ${m.family_gov} — ${m.family_location}</div>
          <div class="text-xs text-gray-700">👨‍👩‍👧 القريب (${m.family_kinship}): <strong>${m.family_relative}</strong> — <span class="font-mono-code">${m.family_phone}</span></div>
          <div class="text-xs text-gray-600 pt-1">${m.family_desc}</div>
        </div>

        <div class="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-1.5 text-sm">
          <div class="text-xs font-extrabold text-[#E09F3E]">2. حالة المستشفى (مجهول الهوية)</div>
          <div class="font-extrabold text-base text-[#0F4C5C]">${m.hospital_name} (${m.hospital_age} سنة)</div>
          <div class="text-xs text-gray-700">🏥 ${m.hospital_gov} — ${m.hospital_location}</div>
          <div class="text-xs text-gray-700">🩺 الجهة: <strong>${m.hospital_relative}</strong> — <span class="font-mono-code">${m.hospital_phone}</span></div>
          <div class="text-xs text-gray-600 pt-1">${m.hospital_desc}</div>
        </div>
      </div>

      <div class="mt-3 text-xs text-gray-600 bg-[#F8F9FA] p-2.5 rounded-xl border">
        <strong>ملاحظة المطابقة:</strong> ${m.match_notes}
      </div>

      ${m.decision === 'Pending' ? `
        <div class="flex flex-wrap gap-3 mt-4">
          <button type="button" onclick="decideMatch(${m.id}, 'Confirmed')" class="flex-1 bg-[#1B4332] hover:bg-emerald-900 text-white font-bold py-2.5 px-4 rounded-xl text-sm transition">
            ✅ تأكيد التطابق وإشعار العائلة
          </button>
          <button type="button" onclick="decideMatch(${m.id}, 'Rejected')" class="bg-[#D62828] hover:bg-red-700 text-white font-bold py-2.5 px-6 rounded-xl text-sm transition">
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

// Initializes event listeners for either the Public Portal or Admin Dashboard
function initApp() {
  // Public Portal Initialization
  if (document.getElementById('reportsGrid')) {
    loadStats();
    loadReports();
    loadDocuments();

    document.getElementById('liteModeBtn').addEventListener('click', toggleLiteMode);
    document.getElementById('searchBtn').addEventListener('click', loadReports);
    document.getElementById('govFilter').addEventListener('change', loadReports);
    document.getElementById('searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadReports();
    });

    // Photo search button triggers hidden file input
    document.getElementById('photoSearchBtn').addEventListener('click', () => {
      document.getElementById('photoSearchInput').click();
    });
    document.getElementById('photoSearchInput').addEventListener('change', (e) => {
      handlePhotoSearch(e.target.files[0]);
    });
    document.getElementById('closePhotoAlertBtn').addEventListener('click', () => {
      document.getElementById('photoMatchAlert').classList.add('hidden');
    });

    // Tab navigation
    document.getElementById('tabBtnCases').addEventListener('click', () => switchTab('tabCases', 'tabBtnCases'));
    document.getElementById('tabBtnMap').addEventListener('click', () => switchTab('tabMap', 'tabBtnMap'));
    document.getElementById('tabBtnDocs').addEventListener('click', () => switchTab('tabDocs', 'tabBtnDocs'));

    // Type filter pills
    document.querySelectorAll('.type-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.type-pill').forEach((p) => {
          p.classList.remove('bg-[#0F4C5C]', 'text-white');
          p.classList.add('bg-white', 'border', 'border-gray-300', 'text-gray-700');
        });
        pill.classList.remove('bg-white', 'border', 'border-gray-300', 'text-gray-700');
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

    // Modals open/close
    document.getElementById('openReportModalBtn').addEventListener('click', () => openModal('reportModal'));
    document.getElementById('openDocModalBtn').addEventListener('click', () => openModal('docModal'));
    document.getElementById('openDocModalBtnHeader').addEventListener('click', () => openModal('docModal'));
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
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

    // Floating Chatbot & Psychological Support Widget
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

  // Admin Dashboard Initialization
  if (document.getElementById('adminMatchesContainer')) {
    loadAdminMatches();
    document.getElementById('refreshMatchesBtn').addEventListener('click', loadAdminMatches);
    document.getElementById('closeAdminBannerBtn').addEventListener('click', () => {
      document.getElementById('adminActionBanner').classList.add('hidden');
    });
  }
}

document.addEventListener('DOMContentLoaded', initApp);
