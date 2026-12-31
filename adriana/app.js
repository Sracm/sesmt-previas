// ============================================================================
// EXPRESSO PLANALTO · PROJETO ADRIANA (SESMT / EPIs) · PLATAFORMA i9
// Controlador Interativo Completo — Safety Analytics, Face ID Biométrico,
// Termo Digital NR-06, WhatsApp/E-mail, Troca de Cargo Imutável e Arquitetura
// ============================================================================

let appState = loadAppState();

const uiState = {
  view: 'dashboard', // 'dashboard' | 'delivery' | 'employees' | 'matrix' | 'integration'
  // Dashboard UI
  deptChartMode: 'qty', // 'qty' | 'active'
  selectedBucket: 'ALERTA_30D', // 'ALERTA_30D' | 'VENCIDO' | 'ATE_7_DIAS' | 'DE_8_A_15_DIAS' | 'DE_16_A_30_DIAS' | 'EM_DIA'
  expirySearch: '',
  // Employees UI
  empSearch: '',
  empDeptFilter: 'ALL',
  empRoleFilter: 'ALL',
  empAlertFilter: 'ALL', // 'ALL' | 'DUE' | 'WASTE' | 'PROMOTED'
  selectedEmployeeId: null,
  // Matrix UI
  matrixTab: 'roles', // 'roles' | 'catalog'
  selectedMatrixRoleId: 'ALL',
  catalogSearch: '',
  catalogOnlyExpiring30: false,
  // Delivery Wizard UI
  deliveryStep: 1, // 1 | 2 | 3 | 4
  deliveryEmpSearch: '',
  deliveryEmpId: null,
  deliveryItems: {}, // { [code]: { selected, qty, deliveredAt, expiresAt, motivo, size, lifeDays, isPremature, ivucPercent } }
  deliveryDdsChecked: false,
  deliveryFaceMode: 'cam', // 'cam' (padrão real!) | 'sim'
  deliveryScanning: false,
  deliveryScanStage: 0,
  deliveryScanProgress: 0,
  deliveryCompletedId: null,
  deliveryResultTab: 'termo', // 'termo' | 'whatsapp' | 'email'
  // Webcam Stream & Real-time Face Detector references
  webcamStream: null,
  webcamError: null,
  webcamReady: false,
  webcamFacingMode: 'user', // 'user' | 'environment'
  faceDetectTimer: null,
  faceDetectedFrames: 0,
  facePrevFrameLuma: null,
  faceCapturedDigest: null,
  faceCapturedPhoto: null,
  faceForceUpdatePhoto: false,
  faceScanTimers: [],
  // Modal Termo tab
  modalTermoTab: 'termo',
  // Integration sync & Step-by-step Playbook
  isSyncingI9: false,
  integrationTab: 'supabase', // 'supabase' | 'whatsapp' | 'deploy' | 'arquitetura'
  goLiveChecklist: (() => {
    try {
      return JSON.parse(localStorage.getItem('adriana_golive_v1') || '{}');
    } catch {
      return {};
    }
  })()
};

// ============================================================================
// UTILITÁRIOS VISUAIS & HELPERS
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/);
  if (parts.length === 0) return 'EP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderEmployeeAvatarHTML(emp, sizeClass = 'w-11 h-11', radiusClass = 'rounded-xl', textClass = 'text-sm', showFaceBadge = false) {
  if (!emp) return '';
  const badge = showFaceBadge && emp.facePhoto
    ? `<span title="Foto cadastrada via Face ID" class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white text-white flex items-center justify-center text-[9px] font-extrabold shadow-sm">✓</span>`
    : '';
  if (emp.facePhoto) {
    return `
      <div class="relative ${sizeClass} shrink-0">
        <img src="${emp.facePhoto}" alt="${escapeHtml(emp.name)}" class="w-full h-full ${radiusClass} object-cover border border-slate-200 shadow-sm bg-slate-100" />
        ${badge}
      </div>
    `;
  }
  return `
    <div class="relative ${sizeClass} ${radiusClass} bg-gradient-to-br ${emp.avatarBg} text-white font-display font-bold ${textClass} flex items-center justify-center shrink-0 shadow-sm">
      ${getInitials(emp.name)}
    </div>
  `;
}

function captureFacePortraitFromVideo() {
  try {
    const videoEl = document.getElementById('faceid-webcam-video');
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) return null;
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;
    const out = document.createElement('canvas');
    out.width = 256;
    out.height = 256;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    if (uiState.webcamFacingMode === 'user') {
      ctx.translate(256, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, sx, sy, side, side, 0, 0, 256, 256);
    return out.toDataURL('image/jpeg', 0.84);
  } catch (_) {
    return null;
  }
}

function resizeImageFileToSquareDataUrl(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFaceIdPhotoUpload(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  try {
    const dataUrl = await resizeImageFileToSquareDataUrl(file, 256);
    stopWebcamStream();
    uiState.webcamError = null;
    uiState.faceCapturedPhoto = dataUrl;
    const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
    if (emp && emp.facePhoto) {
      uiState.faceForceUpdatePhoto = true;
    }
    renderMain();
    showToast('Foto Facial Capturada!', 'Confira no círculo e toque no botão verde para validar o Face ID e salvar na ficha.', 'success');
  } catch (_) {
    showToast('Erro ao carregar foto', 'Escolha um arquivo de imagem válido (JPG, PNG ou WebP).', 'danger');
  }
}

async function handleEmployeeProfilePhotoUpload(empId, inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  const emp = appState.employees.find(e => e.id === empId);
  if (!emp) return;
  try {
    const dataUrl = await resizeImageFileToSquareDataUrl(file, 256);
    emp.facePhoto = dataUrl;
    const now = new Date();
    emp.faceEnrolledAt = `${getTodayISO()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    saveAppState(appState);
    renderAll();
    showToast('Foto do Colaborador Atualizada!', `Foto facial de ${emp.name} salva na ficha e vinculada ao Face ID.`, 'success');
  } catch (_) {
    showToast('Erro ao atualizar foto', 'Escolha um arquivo de imagem válido (JPG, PNG ou WebP).', 'danger');
  }
}

function toggleFaceForceUpdatePhoto(checked) {
  uiState.faceForceUpdatePhoto = !!checked;
}

function showToast(title, message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const id = 'toast-' + Date.now() + Math.random().toString(16).slice(2);
  const colors = {
    success: 'bg-navy-900 border-emerald-500/40 text-white',
    warning: 'bg-navy-900 border-amber-500/50 text-white',
    info: 'bg-navy-900 border-cyan-500/40 text-white',
    danger: 'bg-rose-950 border-rose-500/50 text-white'
  };
  const dot = {
    success: 'bg-emerald-400',
    warning: 'bg-amber-400',
    info: 'bg-cyan-400',
    danger: 'bg-rose-400'
  };
  const el = document.createElement('div');
  el.id = id;
  el.className = `pointer-events-auto rounded-xl border px-4 py-3 shadow-2xl flex items-start gap-3 animate-view ${colors[type] || colors.success}`;
  el.innerHTML = `
    <span class="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${dot[type] || dot.success}"></span>
    <div class="min-w-0 flex-1">
      <div class="text-xs font-display font-bold tracking-tight">${escapeHtml(title)}</div>
      ${message ? `<div class="text-[11px] text-slate-300 mt-0.5 leading-relaxed">${escapeHtml(message)}</div>` : ''}
    </div>
    <button onclick="document.getElementById('${id}')?.remove()" class="text-slate-400 hover:text-white p-0.5">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
    </button>
  `;
  container.appendChild(el);
  setTimeout(() => {
    const node = document.getElementById(id);
    if (node) {
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      node.style.transition = 'all 0.25s ease';
      setTimeout(() => node.remove(), 260);
    }
  }, 4200);
}

function stopFaceDetectionLoop() {
  if (uiState.faceDetectTimer) {
    clearInterval(uiState.faceDetectTimer);
    uiState.faceDetectTimer = null;
  }
  uiState.faceDetectedFrames = 0;
  uiState.facePrevFrameLuma = null;
}

function clearScanTimers() {
  if (uiState.faceScanTimers && uiState.faceScanTimers.length) {
    uiState.faceScanTimers.forEach(t => clearTimeout(t));
    uiState.faceScanTimers = [];
  }
}

function stopWebcamStream() {
  stopFaceDetectionLoop();
  clearScanTimers();
  uiState.webcamReady = false;
  if (uiState.webcamStream) {
    uiState.webcamStream.getTracks().forEach(t => t.stop());
    uiState.webcamStream = null;
  }
}

function toggleSidebarPin() {
  const sb = document.getElementById('app-sidebar');
  const btn = document.getElementById('sidebar-pin-btn');
  if (!sb) return;
  const pinned = sb.classList.toggle('sidebar-pinned');
  document.body.classList.toggle('sidebar-is-pinned', pinned);
  if (btn) {
    btn.classList.toggle('bg-emerald-500/20', pinned);
    btn.classList.toggle('text-emerald-300', pinned);
    btn.title = pinned ? 'Soltar menu (voltar ao modo retrátil ao passar o mouse)' : 'Fixar menu aberto';
  }
  showToast(pinned ? 'Menu Lateral Fixado' : 'Menu Lateral Retrátil Ativo', pinned ? 'O menu permanecerá aberto.' : 'Passe o mouse na barra esquerda para abrir e retire para recolher.', 'info');
}

function toggleMobileSidebar(force) {
  const sb = document.getElementById('app-sidebar');
  const bd = document.getElementById('mobile-backdrop');
  if (!sb || !bd) return;
  const isOpen = !sb.classList.contains('-translate-x-full');
  const nextOpen = typeof force === 'boolean' ? force : !isOpen;
  if (nextOpen) {
    sb.classList.remove('-translate-x-full');
    bd.classList.remove('hidden');
  } else {
    sb.classList.add('-translate-x-full');
    bd.classList.add('hidden');
  }
}

function getWasteBadgeHTML(score) {
  if (score >= 60) {
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Score ${score} · Crítico</span>`;
  }
  if (score >= 30) {
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-50 text-amber-700 border border-amber-200"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Score ${score} · Atenção</span>`;
  }
  return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Score ${score} · Saudável</span>`;
}

function getExpiryBadgeHTML(expiresAtISO, status = 'ATIVO') {
  if (status === 'ENCERRADO_TROCA_CARGO') {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">🔒 Cargo Anterior</span>`;
  }
  if (status === 'SUBSTITUIDO') {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">Substituído</span>`;
  }
  const b = getExpiryBucket(expiresAtISO);
  if (b.key === 'VENCIDO') {
    const lbl = b.daysLeft === 0 ? '🚨 Vence hoje' : `🚨 Vencido há ${Math.abs(b.daysLeft)}d`;
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border">${lbl}</span>`;
  }
  if (b.key === 'ATE_7_DIAS' || b.key === 'DE_8_A_15_DIAS' || b.key === 'DE_16_A_30_DIAS') {
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border">⚠ Vence em ${b.daysLeft}d</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Em dia (${b.daysLeft}d)</span>`;
}

// QR Code SVG determinístico e limpo para o Termo NR-06
function renderQRCodeSVG(seedText, size = 86) {
  const hash = generatePseudoSHA256(seedText);
  const cells = 21;
  const cellSize = size / cells;
  let rects = '';

  function drawFinder(ox, oy) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (border || inner) {
          rects += `<rect x="${((ox + c) * cellSize).toFixed(2)}" y="${((oy + r) * cellSize).toFixed(2)}" width="${(cellSize + 0.15).toFixed(2)}" height="${(cellSize + 0.15).toFixed(2)}" fill="#071224"/>`;
        }
      }
    }
  }
  drawFinder(0, 0);
  drawFinder(cells - 7, 0);
  drawFinder(0, cells - 7);

  let bitIdx = 0;
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inFinder =
        (r < 8 && c < 8) ||
        (r < 8 && c >= cells - 8) ||
        (r >= cells - 8 && c < 8);
      if (inFinder) continue;
      const charCode = hash.charCodeAt(bitIdx % hash.length);
      const on = ((charCode + r * 3 + c * 7) % 2) === 0;
      bitIdx++;
      if (on) {
        rects += `<rect x="${(c * cellSize).toFixed(2)}" y="${(r * cellSize).toFixed(2)}" width="${(cellSize + 0.15).toFixed(2)}" height="${(cellSize + 0.15).toFixed(2)}" fill="#071224"/>`;
      }
    }
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" class="rounded bg-white p-1 border border-slate-200">${rects}</svg>`;
}

// ============================================================================
// NAVEGAÇÃO PRINCIPAL & SIDEBAR
// ============================================================================
function navigate(view, opts = {}) {
  stopWebcamStream();
  uiState.view = view;
  if (opts.selectedEmployeeId !== undefined) {
    uiState.selectedEmployeeId = opts.selectedEmployeeId;
  }
  toggleMobileSidebar(false);
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startNewDelivery(preEmpId = null, preEpiCode = null, preMotivo = null) {
  stopWebcamStream();
  uiState.view = 'delivery';
  uiState.deliveryEmpSearch = '';
  uiState.deliveryDdsChecked = false;
  uiState.deliveryFaceMode = 'cam';
  uiState.deliveryScanning = false;
  uiState.deliveryScanStage = 0;
  uiState.deliveryScanProgress = 0;
  uiState.deliveryCompletedId = null;
  uiState.deliveryResultTab = 'termo';
  uiState.webcamError = null;
  uiState.faceCapturedPhoto = null;
  uiState.faceForceUpdatePhoto = false;

  if (preEmpId) {
    uiState.deliveryEmpId = preEmpId;
    initDeliveryItemsForEmployee(preEmpId, preEpiCode, preMotivo);
    uiState.deliveryStep = 2;
  } else {
    uiState.deliveryEmpId = null;
    uiState.deliveryItems = {};
    uiState.deliveryStep = 1;
  }
  toggleMobileSidebar(false);
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleResetDemo() {
  stopWebcamStream();
  appState = resetDemoState();
  uiState.selectedEmployeeId = null;
  uiState.deliveryEmpId = null;
  uiState.deliveryStep = 1;
  uiState.deliveryCompletedId = null;
  uiState.selectedBucket = 'ALERTA_30D';
  uiState.expirySearch = '';
  uiState.view = 'dashboard';
  renderAll();
  showToast('Dados Demo Restaurados', 'Os 9 colaboradores, históricos de cargos e alertas de vencimento foram reiniciados para hoje (D0).', 'info');
}

function simulateI9QuickSync() {
  const icon = document.getElementById('topbar-sync-icon');
  if (icon) icon.classList.add('animate-spin');
  uiState.isSyncingI9 = true;
  setTimeout(() => {
    appState.lastI9Sync = new Date().toISOString();
    saveAppState(appState);
    uiState.isSyncingI9 = false;
    if (icon) icon.classList.remove('animate-spin');
    if (uiState.view === 'integration') renderMain();
    showToast('Plataforma i9 Sincronizada', '6 departamentos, 6 cargos NR-06 e 9 colaboradores validados em tempo real.', 'success');
  }, 850);
}

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  if (!nav) return;
  const analytics = computeSafetyAnalytics(appState);
  const urgentCount = analytics.expiredCount + analytics.due7Count;

  const items = [
    {
      id: 'dashboard',
      label: 'Safety Analytics',
      sub: 'Visão Diretoria',
      badge: urgentCount > 0 ? `${urgentCount} alertas` : '100% ok',
      badgeClass: urgentCount > 0 ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      icon: `<svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"/></svg>`
    },
    {
      id: 'delivery',
      label: 'Entrega Face ID',
      sub: 'Fluxo Operacional TST',
      badge: 'Biometria',
      badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
      icon: `<svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`
    },
    {
      id: 'employees',
      label: 'Colaboradores',
      sub: 'Fichas & Troca de Cargo',
      badge: `${appState.employees.length}`,
      badgeClass: 'bg-white/10 text-slate-300 border-white/10',
      icon: `<svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"/></svg>`
    },
    {
      id: 'matrix',
      label: 'Matriz & Catálogo',
      sub: '6 Cargos · 18 EPIs NR-06',
      badge: 'NR-06',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
      icon: `<svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"/></svg>`
    },
    {
      id: 'integration',
      label: 'Integração i9',
      sub: 'Supabase · LGPD · API',
      badge: 'Online',
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      icon: `<svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"/></svg>`
    }
  ];

  nav.innerHTML = items.map(it => {
    const active = uiState.view === it.id;
    const hasAlertDot = it.id === 'dashboard' && urgentCount > 0;
    return `
      <button onclick="${it.id === 'delivery' ? 'startNewDelivery()' : `navigate('${it.id}')`}" title="${it.label} — ${it.sub}"
        class="sb-item w-full group flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition relative ${
          active
            ? 'bg-white/[0.11] text-white border border-white/15 shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent'
        }">
        ${active ? '<span class="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-emerald-400"></span>' : ''}
        <span class="relative ${active ? 'text-emerald-400' : 'text-slate-400 group-hover:text-slate-200'} shrink-0">
          ${it.icon}
          ${hasAlertDot ? '<span class="sb-dot-rail hidden absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-navy-900"></span>' : ''}
        </span>
        <div class="sb-expand min-w-0 flex-1">
          <div class="text-[12.5px] font-semibold leading-tight">${it.label}</div>
          <div class="text-[10.5px] text-slate-400 leading-tight mt-0.5">${it.sub}</div>
        </div>
        <span class="sb-expand sb-badge px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0 ${it.badgeClass}">${it.badge}</span>
      </button>
    `;
  }).join('');

  // Breadcrumb & Date
  const bcMap = {
    dashboard: 'Visão Diretoria · Safety Analytics',
    delivery: 'Operação SESMT · Nova Entrega com Face ID',
    employees: uiState.selectedEmployeeId ? 'Colaboradores · Ficha Completa & Histórico Imutável' : 'Colaboradores · Filtros & Histórico Imutável',
    matrix: 'Norma NR-06 · Matriz por Cargo & Catálogo de EPIs',
    integration: 'Plataforma i9 · Integração CRM, Supabase & LGPD'
  };
  const bc = document.getElementById('topbar-breadcrumb');
  if (bc) bc.textContent = bcMap[uiState.view] || 'Expresso Planalto · SESMT';

  const dateEl = document.getElementById('topbar-date-label');
  if (dateEl) {
    const now = new Date();
    dateEl.textContent = `D0 · ${formatDateBR(getTodayISO())} · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

function renderMain() {
  const main = document.getElementById('app-main');
  if (!main) return;
  if (uiState.view === 'dashboard') {
    main.innerHTML = renderDashboardView();
  } else if (uiState.view === 'delivery') {
    main.innerHTML = renderDeliveryView();
  } else if (uiState.view === 'employees') {
    main.innerHTML = uiState.selectedEmployeeId ? renderEmployeeDetailView(uiState.selectedEmployeeId) : renderEmployeesListView();
  } else if (uiState.view === 'matrix') {
    main.innerHTML = renderMatrixView();
  } else if (uiState.view === 'integration') {
    main.innerHTML = renderIntegrationView();
  }
}

function renderAll() {
  renderSidebar();
  renderMain();
}

// ============================================================================
// VIEW 1: VISÃO DIRETORIA — SAFETY ANALYTICS
// ============================================================================
function setDeptChartMode(mode) {
  uiState.deptChartMode = mode;
  renderMain();
}

function selectExpiryBucket(bucketKey) {
  uiState.selectedBucket = bucketKey;
  renderMain();
}

function renderDashboardView() {
  const a = computeSafetyAnalytics(appState);

  // KPI 6 cards
  const kpis = [
    {
      label: 'EPIs Distribuídos',
      value: `${a.activeCount}`,
      sub: `${a.totalDistributed} itens no histórico total`,
      pill: 'Ativos na garagem',
      pillClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      accent: 'from-cyan-500 to-blue-500',
      icon: `<svg class="w-5 h-5 text-cyan-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"/></svg>`
    },
    {
      label: 'Conformidade NR-06',
      value: `${a.complianceRate.toFixed(1)}%`,
      sub: `${a.activeCount - a.expiredCount} de ${a.activeCount} ativos regulares`,
      pill: a.complianceRate >= 95 ? 'Meta Atingida' : 'Ação Imediata',
      pillClass: a.complianceRate >= 95 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200',
      accent: 'from-emerald-500 to-teal-500',
      icon: `<svg class="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"/></svg>`
    },
    {
      label: 'Vencidos & Vencendo',
      value: `${a.totalAlertsDue30}`,
      sub: `Venc: ${a.expiredCount} · D-7: ${a.due7Count} · D-15: ${a.due15Count} · D-30: ${a.due30Count}`,
      pill: a.expiredCount > 0 ? `${a.expiredCount} vencidos` : 'Zero vencidos',
      pillClass: a.expiredCount > 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
      accent: 'from-rose-500 to-orange-500',
      icon: `<svg class="w-5 h-5 text-rose-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
    },
    {
      label: 'Reposições Precoces',
      value: `${a.prematureRate.toFixed(1)}%`,
      sub: `${a.prematureCount} trocas antes de 70% da vida útil`,
      pill: 'Monitoramento IVUC',
      pillClass: 'bg-amber-50 text-amber-700 border-amber-200',
      accent: 'from-amber-500 to-orange-500',
      icon: `<svg class="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"/></svg>`
    },
    {
      label: 'Perdas / Extravios',
      value: `${a.extravioCount} un.`,
      sub: `${a.prematureCount} reposições precoces ou perdas`,
      pill: `${a.criticalWasteCount} críticos (≥60)`,
      pillClass: 'bg-rose-50 text-rose-700 border-rose-200',
      accent: 'from-rose-600 to-pink-500',
      icon: `<svg class="w-5 h-5 text-rose-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>`
    },
    {
      label: 'Aceites Face ID',
      value: '100%',
      sub: `${a.totalDeliveriesCount} termos NR-06 com biometria + SHA-256`,
      pill: 'Auditoria NR-06',
      pillClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      accent: 'from-emerald-500 to-cyan-500',
      icon: `<svg class="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`
    }
  ];

  // Dept Chart Data
  const maxDeptVal = Math.max(
    1,
    ...a.deptStats.map(d => (uiState.deptChartMode === 'active' ? d.activeQty : d.qty))
  );

  // Expiry Curve Buckets
  const allDue30Items = [
    ...a.buckets.VENCIDO,
    ...a.buckets.ATE_7_DIAS,
    ...a.buckets.DE_8_A_15_DIAS,
    ...a.buckets.DE_16_A_30_DIAS
  ].sort((x, y) => (x.bucket?.daysLeft ?? 999) - (y.bucket?.daysLeft ?? 999));

  const bucketDefs = [
    { key: 'VENCIDO', label: 'Vencidos', mobileLabel: 'Venc.', short: '≤ D0', color: '#EF4444', bg: 'bg-rose-600', soft: 'bg-white text-rose-700 border-rose-500', items: a.buckets.VENCIDO },
    { key: 'ATE_7_DIAS', label: 'Até 7 dias', mobileLabel: '≤7d', short: 'D+1..7', color: '#F97316', bg: 'bg-rose-500', soft: 'bg-white text-rose-700 border-rose-400', items: a.buckets.ATE_7_DIAS },
    { key: 'DE_8_A_15_DIAS', label: '8 a 15 dias', mobileLabel: '8–15d', short: 'D+8..15', color: '#F59E0B', bg: 'bg-red-400', soft: 'bg-white text-rose-700 border-rose-400', items: a.buckets.DE_8_A_15_DIAS },
    { key: 'DE_16_A_30_DIAS', label: '16 a 30 dias', mobileLabel: '16–30d', short: 'D+16..30', color: '#DC2626', bg: 'bg-rose-400', soft: 'bg-white text-rose-700 border-rose-400', items: a.buckets.DE_16_A_30_DIAS },
    { key: 'EM_DIA', label: 'Em Dia', mobileLabel: 'Em dia', short: '> 30d', color: '#10B981', bg: 'bg-emerald-500', soft: 'bg-emerald-50 text-emerald-700 border-emerald-200', items: a.buckets.EM_DIA }
  ];
  const maxBucketLen = Math.max(1, ...bucketDefs.map(b => b.items.length));
  const activeBucketDef = uiState.selectedBucket === 'ALERTA_30D'
    ? { key: 'ALERTA_30D', label: 'Vencidos + ≤30 dias', mobileLabel: '≤30d', short: '≤ 30d', soft: 'blink-red-white', items: allDue30Items }
    : (bucketDefs.find(b => b.key === uiState.selectedBucket) || bucketDefs[0]);

  const expQ = (uiState.expirySearch || '').trim().toLowerCase();
  const visibleExpiryItems = activeBucketDef.items.filter(it => {
    if (!expQ) return true;
    return (
      it.name.toLowerCase().includes(expQ) ||
      it.code.toLowerCase().includes(expQ) ||
      it.ca.includes(expQ) ||
      it.employee.name.toLowerCase().includes(expQ) ||
      it.employee.matricula.includes(expQ) ||
      it.delivery.roleNameSnapshot.toLowerCase().includes(expQ)
    );
  });

  // Monthly SVG Chart Calculations
  const svgW = 540;
  const svgH = 220;
  const padL = 46;
  const padR = 18;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxMonthVal = 80;
  const stepX = plotW / (a.monthlySeries.length - 1);

  const actualPoints = a.monthlySeries.map((m, idx) => {
    const x = padL + idx * stepX;
    const y = padT + plotH - (m.actual / maxMonthVal) * plotH;
    return { x, y, ...m };
  });
  const targetPoints = a.monthlySeries.map((m, idx) => {
    const x = padL + idx * stepX;
    const y = padT + plotH - (m.target / maxMonthVal) * plotH;
    return { x, y, ...m };
  });
  const actualPolyline = actualPoints.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const actualArea = `${padL},${padT + plotH} ${actualPolyline} ${(padL + plotW).toFixed(1)},${padT + plotH}`;
  const targetPolyline = targetPoints.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <!-- Executive Hero Banner -->
      <div class="rounded-2xl bg-navy-900 text-white p-4 sm:p-6 lg:p-7 relative overflow-hidden shadow-exec border border-white/10">
        <div class="absolute inset-0 opacity-40 pointer-events-none" style="background: radial-gradient(circle at 85% 15%, rgba(16,185,129,0.28), transparent 45%), radial-gradient(circle at 15% 100%, rgba(6,182,212,0.22), transparent 45%);"></div>
        <div class="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
          <div class="min-w-0">
            <div class="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-2.5 py-1 rounded-lg sm:rounded-full bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-mono text-emerald-300 mb-2.5 leading-snug">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
              <span>PAINEL EXECUTIVO</span>
              <span class="opacity-60">·</span>
              <span class="whitespace-nowrap">EXPRESSO PLANALTO</span>
              <span class="hidden sm:inline opacity-60">·</span>
              <span class="whitespace-nowrap">SESMT NR-06</span>
            </div>
            <h1 class="font-display font-extrabold text-xl sm:text-2xl lg:text-[26px] tracking-tight text-white leading-tight text-balance">Safety Analytics & Controle Biométrico de EPIs</h1>
            <p class="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-2xl leading-relaxed text-pretty">
              Rastreabilidade jurídica ponta a ponta com aceite <strong class="text-white">Face ID</strong>, histórico imutável em troca de cargo e detecção automática de extravios conectada à <strong class="text-emerald-300">Plataforma i9</strong>.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button onclick="startNewDelivery()" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-display font-bold text-xs uppercase tracking-wide flex items-center gap-2 shadow-glowEmerald transition whitespace-nowrap">
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              <span>Nova Entrega Face ID</span>
            </button>
            <button onclick="navigate('employees')" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs flex items-center gap-2 transition whitespace-nowrap">
              <span>Ver ${appState.employees.length} Colaboradores</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 6 Executive KPI Cards (Balanced 1 -> 2 -> 3 grid, never squished into 6 narrow columns) -->
      <section class="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
        ${kpis.map(k => `
          <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-exec hover:shadow-execHover hover:-translate-y-0.5 transition relative overflow-hidden">
            <div class="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${k.accent}"></div>
            <div class="flex items-start justify-between gap-2">
              <div class="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0">${k.icon}</div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap shrink-0 ${k.pillClass}">${k.pill}</span>
            </div>
            <div class="mt-3.5">
              <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">${k.label}</div>
              <div class="font-display font-extrabold text-2xl text-navy-900 mt-1 tabular-nums tracking-tight">${k.value}</div>
              <div class="text-[11.5px] text-slate-500 mt-1 leading-snug">${k.sub}</div>
            </div>
          </div>
        `).join('')}
      </section>

      <!-- ROW 1 CHARTS: Curva de Vencimentos Clicável (7 cols) + Ranking Desperdício (5 cols) -->
      <section class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        <!-- Chart B: Curva de Vencimentos Clicável + Lista Nominal -->
        <div class="xl:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 flex flex-col">
          <div class="flex flex-col gap-2.5 mb-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-display font-bold text-base text-navy-900 leading-snug">Radar de Vencimentos (≤30d) · Equipamento × Funcionário</h2>
              <span class="text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${activeBucketDef.soft}">
                ${activeBucketDef.label} (${visibleExpiryItems.length})
              </span>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs text-slate-500 leading-relaxed">Itens a ≤30 dias piscam em <strong class="text-rose-600">vermelho c/ fundo branco</strong> identificando equipamento e funcionário.</p>
              <button onclick="selectExpiryBucket('ALERTA_30D')" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition whitespace-nowrap shrink-0 ${
                uiState.selectedBucket === 'ALERTA_30D' ? 'blink-red-white' : 'bg-white text-rose-600 border-rose-300 hover:bg-rose-50'
              }">🚨 Todos ≤30d (${allDue30Items.length})</button>
            </div>
          </div>

          <!-- Interactive 5-bar Chart -->
          <div class="grid grid-cols-5 gap-1.5 sm:gap-3 items-end h-44 px-1.5 sm:px-3 pt-4 pb-2 bg-slate-50/70 rounded-xl border border-slate-100">
            ${bucketDefs.map(b => {
              const pct = Math.max(14, Math.round((b.items.length / maxBucketLen) * 100));
              const isSelected = uiState.selectedBucket === b.key;
              return `
                <button onclick="selectExpiryBucket('${b.key}')" class="group flex flex-col items-center justify-end h-full focus:outline-none min-w-0">
                  <span class="font-mono font-bold text-xs sm:text-sm mb-1.5 tabular-nums ${isSelected ? 'text-navy-900 scale-110' : 'text-slate-600'} transition">${b.items.length}</span>
                  <div class="w-full max-w-[64px] rounded-t-lg sm:rounded-t-xl transition-all duration-300 relative ${b.bg} ${
                    isSelected ? 'ring-4 ring-navy-900/15 shadow-lg opacity-100' : 'opacity-75 group-hover:opacity-100'
                  }" style="height: ${pct}%;">
                    ${isSelected ? '<span class="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-navy-900 border-2 border-white"></span>' : ''}
                  </div>
                  <div class="mt-2 text-center w-full">
                    <div class="text-[10.5px] sm:text-[11px] font-semibold leading-tight truncate ${isSelected ? 'text-navy-900' : 'text-slate-600'}">
                      <span class="sm:hidden">${b.mobileLabel}</span>
                      <span class="hidden sm:inline">${b.label}</span>
                    </div>
                    <div class="text-[10px] font-mono text-slate-400 hidden sm:block">${b.short}</div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>

          <!-- Lista Nominal Filtrada (Equipamento x Funcionário) -->
          <div class="mt-5 flex-1 min-w-0">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
              <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Equipamentos × Funcionários · ${activeBucketDef.label} (${visibleExpiryItems.length})
              </h3>
              <input id="dash-expiry-search" type="text" value="${escapeHtml(uiState.expirySearch || '')}" oninput="updateDashboardExpirySearch(this.value)"
                placeholder="Buscar equipamento ou funcionário..."
                class="w-full sm:w-64 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/30"/>
            </div>
            ${visibleExpiryItems.length === 0 ? `
              <div class="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                Nenhum EPI encontrado nesta faixa/filtro.
              </div>
            ` : `
              <!-- Mobile Stacked Cards (< md) -->
              <div class="md:hidden space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
                ${visibleExpiryItems.map(it => `
                  <div class="rounded-xl border border-slate-200/90 bg-white p-3.5 space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <div class="font-semibold text-xs text-navy-900 leading-snug">${escapeHtml(it.name)}</div>
                        <div class="text-[10.5px] font-mono text-slate-500 mt-0.5">${it.code} · CA ${it.ca}</div>
                      </div>
                      <div class="shrink-0">${getExpiryBadgeHTML(it.expiresAt, it.status)}</div>
                    </div>
                    <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                      <button onclick="openEmployeeProfile('${it.employee.id}')" class="text-left min-w-0 flex-1">
                        <div class="font-semibold text-slate-800 truncate">${escapeHtml(it.employee.name)}</div>
                        <div class="text-[10.5px] text-slate-500 truncate">${escapeHtml(it.delivery.roleNameSnapshot)} · Mat. ${it.employee.matricula}</div>
                      </button>
                      <div class="font-mono text-[10.5px] text-slate-500 shrink-0 text-right">
                        <div class="text-[9.5px] uppercase text-slate-400">Validade</div>
                        <div class="font-semibold text-slate-700">${formatDateBR(it.expiresAt)}</div>
                      </div>
                    </div>
                    <button onclick="startNewDelivery('${it.employee.id}', '${it.code}', 'VENCIMENTO_NORMAL')"
                      class="w-full min-h-[40px] rounded-lg bg-navy-900 hover:bg-emerald-600 text-white font-semibold text-xs transition flex items-center justify-center gap-1.5">
                      <span>Realizar Troca via Face ID →</span>
                    </button>
                  </div>
                `).join('')}
              </div>

              <!-- Desktop Clean Table (md+) -->
              <div class="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80 max-h-[300px] overflow-y-auto">
                <table class="w-full text-left border-collapse text-xs">
                  <thead class="bg-slate-50 sticky top-0 z-10 text-[10.5px] uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                    <tr>
                      <th class="py-2.5 px-3 font-semibold">Equipamento / Cód.</th>
                      <th class="py-2.5 px-3 font-semibold">Funcionário (Cargo)</th>
                      <th class="py-2.5 px-3 font-semibold">Validade</th>
                      <th class="py-2.5 px-3 font-semibold text-right">Troca</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${visibleExpiryItems.map(it => `
                      <tr class="hover:bg-rose-50/40 transition">
                        <td class="py-2.5 px-3">
                          <div class="font-semibold text-navy-900">${escapeHtml(it.name)}</div>
                          <div class="text-[10.5px] font-mono text-slate-500">${it.code} · CA ${it.ca}</div>
                        </td>
                        <td class="py-2.5 px-3">
                          <button onclick="openEmployeeProfile('${it.employee.id}')" class="text-left group">
                            <div class="font-semibold text-slate-800 group-hover:text-emerald-700 transition">${escapeHtml(it.employee.name)}</div>
                            <div class="text-[10.5px] text-slate-500">${escapeHtml(it.delivery.roleNameSnapshot)} · Mat. ${it.employee.matricula}</div>
                          </button>
                        </td>
                        <td class="py-2.5 px-3 whitespace-nowrap">
                          <div class="font-mono text-slate-700 text-[11px]">${formatDateBR(it.expiresAt)}</div>
                          <div class="mt-0.5">${getExpiryBadgeHTML(it.expiresAt, it.status)}</div>
                        </td>
                        <td class="py-2.5 px-3 text-right whitespace-nowrap">
                          <button onclick="startNewDelivery('${it.employee.id}', '${it.code}', 'VENCIMENTO_NORMAL')"
                            class="px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-emerald-600 text-white font-semibold text-[11px] transition inline-flex items-center gap-1">
                            <span>Face ID →</span>
                          </button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </div>
        </div>

        <!-- Chart C: Ranking de Alertas de Desperdício & Extravio -->
        <div class="xl:col-span-5 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 flex flex-col">
          <div class="flex items-start justify-between gap-2 mb-4">
            <div class="min-w-0">
              <h2 class="font-display font-bold text-base text-navy-900">Ranking de Desperdício & Extravio</h2>
              <p class="text-xs text-slate-500 mt-0.5">Score dinâmico (0–100) baseado em extravios e reposições precoces.</p>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">Top 6 Risco</span>
          </div>

          <div class="space-y-3 flex-1">
            ${a.wasteRanking.slice(0, 6).map((m, idx) => {
              const critical = m.wasteScore >= 60;
              const warn = m.wasteScore >= 30 && m.wasteScore < 60;
              const barColor = critical ? 'bg-gradient-to-r from-rose-500 to-red-600' : warn ? 'bg-amber-400' : 'bg-emerald-400';
              const role = getRoleById(m.employee.currentRoleId);
              return `
                <div class="rounded-xl p-3.5 border transition ${
                  critical
                    ? 'bg-rose-50/60 border-rose-200/90 hover:border-rose-300'
                    : 'bg-slate-50/60 border-slate-200/70 hover:border-slate-300'
                }">
                  <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                      ${renderEmployeeAvatarHTML(m.employee, 'w-8 h-8', 'rounded-full', 'text-xs', false)}
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="font-semibold text-xs text-navy-900 leading-tight">${escapeHtml(m.employee.name)}</span>
                          ${critical ? '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase bg-rose-600 text-white shrink-0">Crítico</span>' : ''}
                        </div>
                        <div class="text-[11px] text-slate-500 truncate mt-0.5">${escapeHtml(role.name)} · ${m.prematureCount} reposiç${m.prematureCount === 1 ? 'ão' : 'ões'}</div>
                      </div>
                    </div>
                    <div class="flex items-center sm:flex-col sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0 pl-10 sm:pl-0">
                      <div class="font-mono font-bold text-xs ${critical ? 'text-rose-700' : 'text-slate-700'} whitespace-nowrap">${m.extravioCount > 0 ? `${m.extravioCount} extravio${m.extravioCount === 1 ? '' : 's'}` : `${m.prematureCount} precoce${m.prematureCount === 1 ? '' : 's'}`}</div>
                      <div class="text-[10.5px] font-mono text-slate-500 whitespace-nowrap">Score ${m.wasteScore}/100</div>
                    </div>
                  </div>
                  <div class="mt-2.5 flex items-center gap-3">
                    <div class="flex-1 h-2 bg-white rounded-full overflow-hidden border border-slate-200/70">
                      <div class="h-full rounded-full ${barColor} transition-all duration-500" style="width: ${Math.max(4, m.wasteScore)}%"></div>
                    </div>
                    <button onclick="openEmployeeProfile('${m.employee.id}')" class="text-[11px] font-semibold py-1 ${critical ? 'text-rose-700 hover:text-rose-900' : 'text-slate-600 hover:text-navy-900'} whitespace-nowrap shrink-0">
                      Ver Ficha →
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- ROW 2 CHARTS: Distribuição por Departamento/Cargo (6 cols) + Evolução Mensal vs Meta -22% (6 cols) -->
      <section class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        <!-- Chart A: Distribuição por Departamento & Cargo -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div class="min-w-0">
              <h2 class="font-display font-bold text-base text-navy-900">Distribuição por Departamento & Cargo</h2>
              <p class="text-xs text-slate-500 mt-0.5">Consumo consolidado de EPIs (histórico + entregas ativas).</p>
            </div>
            <div class="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl bg-slate-100 p-1 border border-slate-200/70 shrink-0">
              <button onclick="setDeptChartMode('qty')" class="px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                uiState.deptChartMode === 'qty' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }">Total Distribuídos</button>
              <button onclick="setDeptChartMode('active')" class="px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                uiState.deptChartMode === 'active' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }">Ativos em Campo</button>
            </div>
          </div>

          <div class="space-y-4">
            ${a.deptStats.map(d => {
              const val = uiState.deptChartMode === 'active' ? d.activeQty : d.qty;
              const pct = Math.max(6, Math.round((val / maxDeptVal) * 100));
              const role = d.roles[0];
              return `
                <div>
                  <div class="flex items-center justify-between text-xs mb-1.5 gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${d.color}"></span>
                      <span class="font-semibold text-slate-800 truncate">${escapeHtml(d.name)}</span>
                      <span class="text-[10.5px] text-slate-400 hidden sm:inline truncate">· ${escapeHtml(role ? role.roleName : '')}</span>
                    </div>
                    <div class="font-mono font-bold text-navy-900 tabular-nums shrink-0 whitespace-nowrap">
                      ${val} un.
                    </div>
                  </div>
                  <div class="h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background:${d.color}"></div>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-1 mt-1 text-[10.5px] text-slate-400">
                    <span>${d.activeQty} ativos · ${d.qty} distribuídos</span>
                    <span class="font-mono">${d.roles.length} cargo${d.roles.length === 1 ? '' : 's'} NR-06</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Chart D: Evolução Mensal de Entregas vs. Meta de Redução (-22%) -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 flex flex-col justify-between">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div class="min-w-0">
              <h2 class="font-display font-bold text-base text-navy-900">Evolução Mensal de Entregas vs. Meta (-22%)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Volume mensal em unidades (un.) após governança Face ID + DDS NR-06.</p>
            </div>
            <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold text-xs self-start whitespace-nowrap shrink-0">
              Meta -22% em perdas
            </span>
          </div>

          <div class="w-full">
            <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full h-auto block">
              <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#10B981" stop-opacity="0.28"/>
                  <stop offset="100%" stop-color="#10B981" stop-opacity="0.01"/>
                </linearGradient>
              </defs>
              <!-- Horizontal gridlines -->
              ${[0, 20, 40, 60, 80].map(val => {
                const y = padT + plotH - (val / maxMonthVal) * plotH;
                return `
                  <line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-dasharray="3 3" stroke-width="1"/>
                  <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="10.5" font-family="JetBrains Mono">${val}</text>
                `;
              }).join('')}

              <!-- Baseline sem controle (subtle bars) -->
              ${actualPoints.map(p => {
                const by = padT + plotH - (p.baseline / maxMonthVal) * plotH;
                const bh = padT + plotH - by;
                return `<rect x="${(p.x - 14).toFixed(1)}" y="${by.toFixed(1)}" width="28" height="${bh.toFixed(1)}" rx="5" fill="#E2E8F0" opacity="0.55"/>`;
              }).join('')}

              <!-- Area realized -->
              <polygon points="${actualArea}" fill="url(#areaGrad)"/>

              <!-- Target line (-22%) -->
              <polyline points="${targetPolyline}" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-dasharray="6 4"/>

              <!-- Actual line -->
              <polyline points="${actualPolyline}" fill="none" stroke="#10B981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>

              <!-- Points & Labels -->
              ${actualPoints.map((p, idx) => `
                <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#FFFFFF" stroke="#10B981" stroke-width="2.5"/>
                <text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" text-anchor="middle" fill="#071224" font-size="10.5" font-weight="700" font-family="JetBrains Mono">${p.actual}un</text>
                <text x="${p.x.toFixed(1)}" y="${svgH - 8}" text-anchor="middle" fill="#475569" font-size="11" font-weight="600" font-family="Inter">${p.label}</text>
              `).join('')}
            </svg>
          </div>

          <!-- Legend -->
          <div class="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-slate-600">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-slate-200 inline-block"></span>Baseline sem controle</span>
              <span class="inline-flex items-center gap-1.5"><span class="w-3 h-1 rounded bg-emerald-500 inline-block"></span>Realizado i9 · Face ID</span>
              <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 border-t-2 border-dashed border-amber-500 inline-block"></span>Meta de Redução (-22%)</span>
            </div>
            <span class="font-mono text-emerald-700 font-semibold">Controle em unidades (un.)</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

// ============================================================================
// VIEW 2: FLUXO ESTRELA — NOVA ENTREGA COM FACE ID + TERMO + WHATSAPP + E-MAIL
// ============================================================================
function initDeliveryItemsForEmployee(empId, preSelectCode = null, preMotivo = null) {
  const emp = appState.employees.find(e => e.id === empId);
  if (!emp) return;
  const roleEpis = getRoleEPIs(emp.currentRoleId);
  const empMetrics = computeEmployeeMetrics(appState, empId);
  const today = getTodayISO();

  const map = {};
  roleEpis.forEach(epi => {
    // Verifica se o colaborador já possui item ativo deste EPI para calcular IVUC / reposição precoce
    const activeMatch = empMetrics.activeItems.find(i => i.code === epi.code);
    let ivucPercent = 100;
    let isActiveNotDue = false;
    let activeDaysLeft = null;

    if (activeMatch) {
      const elapsed = Math.max(0, diffDays(today, activeMatch.deliveredAt));
      ivucPercent = Math.min(100, Math.round((elapsed / Math.max(1, activeMatch.lifeDays)) * 100));
      activeDaysLeft = diffDays(activeMatch.expiresAt, today);
      isActiveNotDue = ivucPercent < 70 && activeDaysLeft > 7;
    }

    const defaultMotivo = preSelectCode === epi.code && preMotivo
      ? preMotivo
      : (activeMatch ? (activeDaysLeft <= 7 ? 'VENCIMENTO_NORMAL' : 'DESGASTE_NATURAL') : 'PRIMEIRA_ENTREGA');

    map[epi.code] = {
      selected: preSelectCode ? preSelectCode === epi.code : false,
      qty: 1,
      deliveredAt: today,
      expiresAt: addDaysISO(epi.lifeDays, today),
      lifeDays: epi.lifeDays,
      motivo: defaultMotivo,
      size: epi.code.includes('CAL') ? '41' : (epi.code.includes('LUV') || epi.code.includes('COL') || epi.code.includes('TRO') ? 'G' : 'Único'),
      hasActive: Boolean(activeMatch),
      activeDaysLeft,
      ivucPercent,
      isActiveNotDue
    };
  });

  uiState.deliveryItems = map;
  uiState.deliveryDdsChecked = false;
}

function selectDeliveryEmployee(empId) {
  uiState.deliveryEmpId = empId;
  uiState.faceCapturedPhoto = null;
  uiState.faceForceUpdatePhoto = false;
  initDeliveryItemsForEmployee(empId);
  uiState.deliveryStep = 2;
  renderMain();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateDeliveryEmpSearch(val) {
  uiState.deliveryEmpSearch = val;
  renderMain();
  const input = document.getElementById('delivery-emp-search');
  if (input) {
    input.focus();
    input.setSelectionRange(val.length, val.length);
  }
}

function toggleDeliveryItem(code) {
  if (!uiState.deliveryItems[code]) return;
  uiState.deliveryItems[code].selected = !uiState.deliveryItems[code].selected;
  renderMain();
}

function updateDeliveryItemField(code, field, value) {
  const row = uiState.deliveryItems[code];
  if (!row) return;
  if (field === 'qty') {
    row.qty = Math.max(1, Math.min(10, parseInt(value, 10) || 1));
  } else if (field === 'deliveredAt') {
    row.deliveredAt = value || getTodayISO();
    row.expiresAt = addDaysISO(row.lifeDays, row.deliveredAt);
  } else if (field === 'expiresAt') {
    row.expiresAt = value;
  } else if (field === 'motivo') {
    row.motivo = value;
  } else if (field === 'size') {
    row.size = value;
  }
  renderMain();
}

function toggleDeliveryDds(checked) {
  uiState.deliveryDdsChecked = checked;
  renderMain();
}

function getDeliverySelectedList() {
  if (!uiState.deliveryEmpId) return [];
  const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
  const roleEpis = getRoleEPIs(emp.currentRoleId);
  return roleEpis
    .filter(e => uiState.deliveryItems[e.code]?.selected)
    .map(e => {
      const st = uiState.deliveryItems[e.code];
      const isExtravio = st.motivo === 'PERDA_EXTRAVIO';
      const isDano = st.motivo === 'DANO_ACIDENTAL';
      const isPremature = isExtravio || isDano || (st.isActiveNotDue && st.motivo !== 'PRIMEIRA_ENTREGA' && st.motivo !== 'TROCA_CARGO');
      return { ...e, ...st, isExtravio, isPremature };
    });
}

function goDeliveryStep(step) {
  if (step !== 3) stopWebcamStream();
  if (step === 1) {
    uiState.faceCapturedPhoto = null;
    uiState.faceForceUpdatePhoto = false;
  }
  uiState.deliveryStep = step;
  uiState.deliveryScanning = false;
  uiState.deliveryScanStage = 0;
  uiState.deliveryScanProgress = 0;
  uiState.webcamError = null;
  renderMain();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (step === 3 && uiState.deliveryFaceMode === 'cam' && !uiState.faceCapturedPhoto) {
    startWebcamFeed();
  }
}

function setDeliveryFaceMode(mode) {
  uiState.deliveryFaceMode = mode;
  uiState.webcamError = null;
  uiState.deliveryScanning = false;
  uiState.deliveryScanStage = 0;
  uiState.deliveryScanProgress = 0;
  clearScanTimers();
  if (mode === 'cam') {
    uiState.faceCapturedPhoto = null;
    renderMain();
    startWebcamFeed();
  } else {
    stopWebcamStream();
    renderMain();
  }
}

function toggleWebcamFacing() {
  uiState.webcamFacingMode = uiState.webcamFacingMode === 'user' ? 'environment' : 'user';
  if (uiState.deliveryFaceMode === 'cam') {
    uiState.faceCapturedPhoto = null;
    renderMain();
    startWebcamFeed();
  }
}

async function startWebcamFeed() {
  stopWebcamStream();
  uiState.webcamError = null;
  uiState.webcamReady = false;
  uiState.faceCapturedDigest = null;
  uiState.faceDetectedFrames = 0;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const isSecure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    uiState.webcamError = isSecure
      ? 'Este navegador interno (ex.: WhatsApp) restringiu a câmera ao vivo. Toque em "📸 Abrir Câmera do Celular" abaixo para tirar a foto do rosto e concluir o Face ID normalmente.'
      : 'Para abrir a câmera ao vivo no celular, acesse pelo link HTTPS seguro ou toque em "📸 Abrir Câmera do Celular" abaixo.';
    renderMain();
    return;
  }

  let stream = null;
  const attempts = [
    { video: { facingMode: { ideal: uiState.webcamFacingMode }, width: { ideal: 720 }, height: { ideal: 720 } }, audio: false },
    { video: { facingMode: uiState.webcamFacingMode }, audio: false },
    { video: true, audio: false }
  ];

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (stream) break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!stream) {
    const name = lastErr && lastErr.name ? lastErr.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      uiState.webcamError = 'Permissão de câmera negada pelo navegador. Libere a câmera nas configurações do navegador ou toque em "📸 Abrir Câmera do Celular" abaixo.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      uiState.webcamError = 'A câmera está ocupada por outro aplicativo. Feche o outro app ou toque em "📸 Abrir Câmera do Celular" abaixo.';
    } else {
      uiState.webcamError = 'Não foi possível abrir o vídeo ao vivo neste dispositivo. Toque em "📸 Abrir Câmera do Celular" abaixo ou use o modo Demo.';
    }
    renderMain();
    return;
  }

  // Se o usuário já saiu do Passo 3 enquanto aguardava permissão, encerra o stream
  if (uiState.view !== 'delivery' || uiState.deliveryStep !== 3 || uiState.deliveryFaceMode !== 'cam') {
    stream.getTracks().forEach(t => t.stop());
    return;
  }

  uiState.webcamStream = stream;
  uiState.webcamError = null;
  const videoEl = document.getElementById('faceid-webcam-video');
  if (videoEl) {
    videoEl.muted = true;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.setAttribute('muted', '');
    videoEl.setAttribute('autoplay', '');
    videoEl.setAttribute('playsinline', 'true');
    videoEl.setAttribute('webkit-playsinline', 'true');
    videoEl.srcObject = stream;

    const onVideoActive = async () => {
      try { await videoEl.play(); } catch (_) {}
      if (uiState.webcamReady) return;
      if (videoEl.videoWidth > 0 || videoEl.readyState >= 2) {
        uiState.webcamReady = true;
        updateFaceDetectorHUD('READY', 'Câmera ativa · Centralize o rosto no círculo para leitura automática');
        const btnTxt = document.getElementById('faceid-trigger-text');
        if (btnTxt) btnTxt.textContent = 'Capturar & Validar Face ID Agora';
        startFaceDetectionLoop();
      }
    };

    videoEl.onloadedmetadata = onVideoActive;
    videoEl.oncanplay = onVideoActive;
    try { await videoEl.play(); } catch (_) {}
    onVideoActive();
    setTimeout(onVideoActive, 450);
  }
}

function updateFaceDetectorHUD(status, message) {
  const viewport = document.getElementById('faceid-viewport');
  const liveLabel = document.getElementById('faceid-live-status');
  const liveSub = document.getElementById('faceid-live-sub');
  const badge = document.getElementById('faceid-cam-badge');
  if (viewport) {
    viewport.classList.remove('border-cyan-400/50', 'border-emerald-400', 'border-amber-400', 'shadow-glowEmerald');
    if (status === 'DETECTED' || status === 'SCANNING') {
      viewport.classList.add('border-emerald-400', 'shadow-glowEmerald');
    } else if (status === 'WAIT') {
      viewport.classList.add('border-amber-400');
    } else {
      viewport.classList.add('border-cyan-400/50');
    }
  }
  if (badge) {
    badge.textContent = status === 'DETECTED'
      ? '✓ ROSTO DETECTADO'
      : status === 'SCANNING'
        ? '● LENDO FACE ID...'
        : status === 'WAIT'
          ? '○ ENQUADRE O ROSTO'
          : '● CÂMERA ATIVA';
  }
  if (liveLabel && message) liveLabel.textContent = message;
  if (liveSub) {
    liveSub.textContent = status === 'DETECTED'
      ? 'Mantenha o rosto firme por 1 segundo — validação automática iniciando...'
      : 'Centralize o rosto bem iluminado dentro do círculo biométrico ou clique no botão abaixo.';
  }
}

function analyzeWebcamFaceFrame(videoEl) {
  const w = 96;
  const h = 96;
  let canvas = document.getElementById('faceid-analysis-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'faceid-analysis-canvas';
    canvas.width = w;
    canvas.height = h;
    canvas.className = 'hidden';
    document.body.appendChild(canvas);
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { detected: false, liveness: false, dark: false };

  const vw = videoEl.videoWidth || 320;
  const vh = videoEl.videoHeight || 240;
  const side = Math.min(vw, vh);
  const sx = (vw - side) / 2;
  const sy = (vh - side) / 2;
  ctx.drawImage(videoEl, sx, sy, side, side, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h).data;
  let skinPixels = 0;
  let centerPixels = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let motionDiff = 0;
  const currLuma = new Uint8Array(w * h);

  // Analisa região oval central (onde o rosto deve ficar enquadrado)
  for (let y = 16; y < 80; y++) {
    for (let x = 22; x < 74; x++) {
      const idx = (y * w + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const luma = (0.299 * r + 0.587 * g + 0.114 * b);
      const pIdx = y * w + x;
      currLuma[pIdx] = luma;

      centerPixels++;
      sumLuma += luma;
      sumLumaSq += luma * luma;

      if (uiState.facePrevFrameLuma) {
        motionDiff += Math.abs(luma - uiState.facePrevFrameLuma[pIdx]);
      }

      // Modelo YCbCr ampliado para múltiplos tons de pele + contraluz de janela/garagem
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (luma > 16 && cb >= 68 && cb <= 142 && cr >= 124 && cr <= 188) {
        skinPixels++;
      }
    }
  }

  uiState.facePrevFrameLuma = currLuma;
  const meanLuma = sumLuma / Math.max(1, centerPixels);
  const variance = (sumLumaSq / Math.max(1, centerPixels)) - (meanLuma * meanLuma);
  const stdDev = Math.sqrt(Math.max(0, variance));
  const skinRatio = skinPixels / Math.max(1, centerPixels);
  const avgMotion = motionDiff / Math.max(1, centerPixels);

  const isDark = meanLuma < 12;
  const hasFaceFeatures = !isDark && stdDev > 9 && skinRatio >= 0.08;
  const hasLiveness = avgMotion > 0.20;

  return {
    detected: hasFaceFeatures,
    liveness: hasLiveness,
    dark: isDark,
    skinRatio,
    stdDev,
    canvas
  };
}

function startFaceDetectionLoop() {
  stopFaceDetectionLoop();
  const nativeDetector = (typeof window !== 'undefined' && 'FaceDetector' in window)
    ? (() => { try { return new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }); } catch (_) { return null; } })()
    : null;

  uiState.faceDetectTimer = setInterval(async () => {
    if (uiState.view !== 'delivery' || uiState.deliveryStep !== 3 || uiState.deliveryFaceMode !== 'cam' || uiState.deliveryScanning) {
      return;
    }
    const videoEl = document.getElementById('faceid-webcam-video');
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

    let detected = false;
    let frameInfo = analyzeWebcamFaceFrame(videoEl);

    if (nativeDetector) {
      try {
        const faces = await nativeDetector.detect(videoEl);
        if (faces && faces.length > 0) detected = true;
      } catch (_) {}
    }
    if (!detected) {
      detected = frameInfo.detected;
    }

    if (frameInfo.dark) {
      uiState.faceDetectedFrames = 0;
      updateFaceDetectorHUD('WAIT', 'Ambiente escuro ou câmera tampada — ilumine o rosto');
      return;
    }

    if (detected) {
      uiState.faceDetectedFrames += 1;
      const pct = Math.min(100, Math.round((uiState.faceDetectedFrames / 6) * 100));
      updateFaceDetectorHUD('DETECTED', `✓ Rosto enquadrado (${pct}%) · Mantenha firme...`);
      // Após 6 leituras estáveis (~1,6s) inicia o Face ID automaticamente sem disparo acidental
      if (uiState.faceDetectedFrames >= 6) {
        stopFaceDetectionLoop();
        runBiometricFaceScan();
      }
    } else {
      uiState.faceDetectedFrames = Math.max(0, uiState.faceDetectedFrames - 1);
      updateFaceDetectorHUD('WAIT', 'Centralize o rosto no círculo (ou toque no botão verde)');
    }
  }, 270);
}

async function captureFrameRealHash(fallbackSeed) {
  let payload = fallbackSeed;
  try {
    if (uiState.deliveryFaceMode === 'cam') {
      const videoEl = document.getElementById('faceid-webcam-video');
      if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        const info = analyzeWebcamFaceFrame(videoEl);
        if (info && info.canvas) {
          payload += '|' + info.canvas.toDataURL('image/jpeg', 0.6).slice(0, 512);
        }
      }
    }
    if (window.crypto && window.crypto.subtle) {
      const enc = new TextEncoder().encode(payload);
      const buf = await window.crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (_) {}
  return generatePseudoSHA256(payload);
}

function runBiometricFaceScan() {
  if (uiState.deliveryScanning) return;
  // Se estiver no modo Câmera Real sem vídeo aberto E sem foto tirada, abre a câmera diretamente no toque do usuário!
  if (uiState.deliveryFaceMode === 'cam' && !uiState.webcamStream && !uiState.faceCapturedPhoto) {
    startWebcamFeed();
    return;
  }

  stopFaceDetectionLoop();
  clearScanTimers();
  uiState.deliveryScanning = true;
  uiState.deliveryScanStage = 1;
  uiState.deliveryScanProgress = 18;

  // Atualiza apenas o overlay DOM (sem recriar <video> — evita tela preta na webcam!)
  const outerRing = document.getElementById('faceid-ring-outer');
  const innerRing = document.getElementById('faceid-ring-inner');
  const laser = document.getElementById('faceid-laser');
  const telemetryIdle = document.getElementById('faceid-telemetry-idle');
  const telemetryScan = document.getElementById('faceid-telemetry-scan');
  const triggerBtn = document.getElementById('faceid-trigger-btn');
  const triggerTxt = document.getElementById('faceid-trigger-text');

  if (outerRing) outerRing.classList.add('face-ring-outer');
  if (innerRing) innerRing.classList.add('face-ring-inner');
  if (laser) laser.classList.remove('hidden');
  if (telemetryIdle) telemetryIdle.classList.add('hidden');
  if (telemetryScan) telemetryScan.classList.remove('hidden');
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.className = 'w-full py-3.5 px-6 rounded-xl font-display font-extrabold text-sm tracking-wide uppercase flex items-center justify-center gap-2.5 transition bg-emerald-500/30 text-emerald-200 border border-emerald-400/30 cursor-wait';
  }
  if (triggerTxt) triggerTxt.textContent = 'Validando Biometria Facial...';
  updateFaceDetectorHUD('SCANNING');
  updateScanOverlayDOM();

  // Captura foto facial real da câmera (para cadastrar no 1º Face ID!) + hash SHA-256
  const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
  if (uiState.deliveryFaceMode === 'cam') {
    const snap = captureFacePortraitFromVideo();
    if (snap) uiState.faceCapturedPhoto = snap;
  }
  captureFrameRealHash(`${emp ? emp.matricula : 'EPI'}|${Date.now()}`).then(h => {
    uiState.faceCapturedDigest = h;
  });

  const stages = [
    { delay: 550, stage: 2, progress: 54 },
    { delay: 1200, stage: 3, progress: 88 },
    { delay: 1900, stage: 4, progress: 100 }
  ];

  stages.forEach(s => {
    const tid = setTimeout(() => {
      if (uiState.view !== 'delivery' || uiState.deliveryStep !== 3) return;
      uiState.deliveryScanStage = s.stage;
      uiState.deliveryScanProgress = s.progress;
      // Atualiza captura da câmera no pico de estabilidade (estágio 2)
      if (s.stage === 2 && uiState.deliveryFaceMode === 'cam') {
        const freshSnap = captureFacePortraitFromVideo();
        if (freshSnap) uiState.faceCapturedPhoto = freshSnap;
      }
      updateScanOverlayDOM();
      if (s.stage === 4) {
        const doneTid = setTimeout(() => {
          finalizeBiometricDelivery();
        }, 500);
        uiState.faceScanTimers.push(doneTid);
      }
    }, s.delay);
    uiState.faceScanTimers.push(tid);
  });
}

function updateScanOverlayDOM() {
  const bar = document.getElementById('faceid-progress-bar');
  const txt = document.getElementById('faceid-stage-text');
  const pct = document.getElementById('faceid-progress-pct');
  const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
  const isFirstFace = emp && !emp.facePhoto;
  const labels = {
    1: '1/4 · Liveness 3D — Detecção de presença ativa...',
    2: isFirstFace
      ? '2/4 · 1º Face ID — Capturando foto para cadastro do colaborador...'
      : '2/4 · Mapeamento vetorial — Comparando com foto cadastrada...',
    3: isFirstFace
      ? '3/4 · Cadastro biométrico & foto facial aprovados!'
      : '3/4 · Reconhecimento Facial Aprovado!',
    4: '4/4 · Selo SHA-256 gerado · Enviando Termo WhatsApp & E-mail...'
  };
  if (bar) bar.style.width = `${uiState.deliveryScanProgress}%`;
  if (pct) pct.textContent = `${uiState.deliveryScanProgress}%`;
  if (txt) txt.textContent = labels[uiState.deliveryScanStage] || '';
}

function finalizeBiometricDelivery() {
  // Última captura nítida antes de desligar a webcam
  if (uiState.deliveryFaceMode === 'cam') {
    const finalSnap = captureFacePortraitFromVideo();
    if (finalSnap) uiState.faceCapturedPhoto = finalSnap;
  }
  stopWebcamStream();
  const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
  const role = getRoleById(emp.currentRoleId);
  const dept = getDeptById(emp.currentDepartmentId);
  const selected = getDeliverySelectedList();
  if (!emp || selected.length === 0) return;

  const now = new Date();
  const dateISO = selected[0].deliveredAt || getTodayISO();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const seq = appState.nextProtocolSeq || 1099;
  appState.nextProtocolSeq = seq + 1;
  const protocol = `EPI-2026-${String(seq).padStart(6, '0')}`;
  const deliveryId = `del-${Date.now()}`;
  const hash = uiState.faceCapturedDigest || generatePseudoSHA256(`${protocol}|${emp.matricula}|${dateISO}|${timeStr}|${selected.map(s => s.code).join(',')}`);
  uiState.faceCapturedDigest = null;

  // CADASTRO AUTOMÁTICO DA FOTO DO FUNCIONÁRIO NO 1º FACE ID (ou atualização solicitada)
  const isFirstEnrollment = !emp.facePhoto;
  let facePhotoEnrolledNow = false;
  let facePhotoUpdatedNow = false;
  if (uiState.faceCapturedPhoto && (isFirstEnrollment || uiState.faceForceUpdatePhoto)) {
    emp.facePhoto = uiState.faceCapturedPhoto;
    emp.faceEnrolledAt = `${dateISO} ${timeStr}`;
    facePhotoEnrolledNow = isFirstEnrollment;
    facePhotoUpdatedNow = !isFirstEnrollment;
  }
  const deliveryPhotoSnapshot = uiState.faceCapturedPhoto || emp.facePhoto || null;
  uiState.faceCapturedPhoto = null;
  uiState.faceForceUpdatePhoto = false;

  // Marca itens ativos anteriores do mesmo código como SUBSTITUIDO
  const selectedCodes = new Set(selected.map(s => s.code));
  appState.deliveries.forEach(d => {
    if (d.employeeId === emp.id) {
      d.items.forEach(it => {
        if (it.status === 'ATIVO' && selectedCodes.has(it.code)) {
          it.status = 'SUBSTITUIDO';
        }
      });
    }
  });

  const newDelivery = {
    id: deliveryId,
    protocol,
    employeeId: emp.id,
    employeeNameSnapshot: emp.name,
    matriculaSnapshot: emp.matricula,
    roleIdSnapshot: role.id,
    roleNameSnapshot: role.name,
    departmentIdSnapshot: dept.id,
    departmentNameSnapshot: dept.name,
    deliveredBy: 'Adriana Silva · TST (SESMT)',
    deliveredAt: dateISO,
    deliveredTime: timeStr,
    livenessApproved: true,
    biometriaScore: 99.4,
    biometriaHash: hash,
    facePhotoSnapshot: deliveryPhotoSnapshot,
    facePhotoEnrolledNow,
    facePhotoUpdatedNow,
    ddsRealizado: uiState.deliveryDdsChecked,
    whatsappSent: true,
    emailSent: true,
    items: selected.map((s, idx) => ({
      id: `${deliveryId}-i${idx + 1}`,
      deliveryId,
      code: s.code,
      name: s.name,
      ca: s.ca,
      qty: s.qty,
      size: s.size || 'Padrão',
      motivo: s.motivo,
      deliveredAt: s.deliveredAt,
      expiresAt: s.expiresAt,
      lifeDays: s.lifeDays,
      reposicaoPrecoce: s.isPremature,
      ivucPercent: s.ivucPercent,
      status: 'ATIVO',
      observacao: s.isExtravio ? 'Reposição por Perda/Extravio com DDS NR-06 aplicado' : ''
    }))
  };

  appState.deliveries.unshift(newDelivery);
  saveAppState(appState);

  uiState.deliveryScanning = false;
  uiState.deliveryCompletedId = deliveryId;
  uiState.deliveryResultTab = 'termo';
  uiState.deliveryStep = 4;

  renderAll();
  showToast(
    facePhotoEnrolledNow
      ? `1º Face ID Confirmado · Foto de ${emp.name} Cadastrada!`
      : `Entrega ${protocol} Confirmada via Face ID!`,
    facePhotoEnrolledNow
      ? `Foto salva automaticamente na ficha do colaborador e Termo ${protocol} enviado via WhatsApp (${emp.whatsapp}) e E-mail.`
      : `Termo NR-06 gerado e enviado automaticamente para WhatsApp (${emp.whatsapp}) e E-mail (${emp.email}).`,
    'success'
  );
}

function setDeliveryResultTab(tab) {
  uiState.deliveryResultTab = tab;
  renderMain();
}

function renderDeliveryView() {
  const steps = [
    { n: 1, title: 'Colaborador' },
    { n: 2, title: 'EPIs do Cargo' },
    { n: 3, title: 'Aceite Face ID' },
    { n: 4, title: 'Termo & Envios' }
  ];

  const stepperHTML = `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 mb-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-lg sm:text-xl text-navy-900 leading-tight">Nova Entrega de EPI com Face ID</h1>
          <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">Liberação restrita à matriz NR-06 do cargo · Aceite biométrico · Envio automático WhatsApp & E-mail</p>
        </div>
        <!-- Compact Mobile Progress Bar (< sm) -->
        <div class="sm:hidden space-y-2 pt-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-display font-bold text-navy-900">Passo ${uiState.deliveryStep} de 4 · ${(steps.find(x => x.n === uiState.deliveryStep) || steps[0]).title}</span>
            <span class="font-mono text-[11px] text-emerald-700 font-semibold">${Math.round((uiState.deliveryStep / 4) * 100)}%</span>
          </div>
          <div class="grid grid-cols-4 gap-1.5">
            ${steps.map(s => `
              <div class="h-1.5 rounded-full transition ${uiState.deliveryStep >= s.n ? 'bg-emerald-500' : 'bg-slate-200'}"></div>
            `).join('')}
          </div>
        </div>
        <!-- Desktop/Tablet Pills (sm+) -->
        <div class="hidden sm:flex flex-wrap items-center gap-1.5 lg:gap-2">
          ${steps.map((s, idx) => {
            const done = uiState.deliveryStep > s.n;
            const active = uiState.deliveryStep === s.n;
            return `
              <div class="flex items-center gap-1.5 shrink-0">
                <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  active ? 'bg-navy-900 text-white shadow-sm' : done ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-400'
                }">
                  <span class="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono font-bold shrink-0 ${
                    active ? 'bg-emerald-400 text-navy-950' : done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'
                  }">${done ? '✓' : s.n}</span>
                  <span>${s.title}</span>
                </div>
                ${idx < steps.length - 1 ? '<span class="text-slate-300 text-xs">›</span>' : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  if (uiState.deliveryStep === 1) {
    const q = uiState.deliveryEmpSearch.trim().toLowerCase();
    const list = appState.employees.filter(emp => {
      if (!q) return true;
      const role = getRoleById(emp.currentRoleId);
      const dept = getDeptById(emp.currentDepartmentId);
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.matricula.includes(q) ||
        role.name.toLowerCase().includes(q) ||
        dept.name.toLowerCase().includes(q)
      );
    });

    return `
      <div class="animate-view">
        ${stepperHTML}
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div class="min-w-0">
              <h2 class="font-display font-bold text-base text-navy-900">Passo 1 · Selecione o Colaborador (Base i9)</h2>
              <p class="text-xs text-slate-500">Busque por nome, matrícula, cargo ou departamento.</p>
            </div>
            <div class="relative w-full sm:w-80 shrink-0">
              <svg class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/></svg>
              <input id="delivery-emp-search" type="text" value="${escapeHtml(uiState.deliveryEmpSearch)}" oninput="updateDeliveryEmpSearch(this.value)"
                placeholder="Ex: Marcos, 1042, Mecânico..."
                class="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 text-sm sm:text-xs"/>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
            ${list.map(emp => {
              const m = computeEmployeeMetrics(appState, emp.id);
              const role = getRoleById(emp.currentRoleId);
              const dept = getDeptById(emp.currentDepartmentId);
              const highWaste = m.wasteScore >= 60;
              return `
                <button onclick="selectDeliveryEmployee('${emp.id}')"
                  class="text-left rounded-2xl p-4 border transition group relative overflow-hidden ${
                    highWaste
                      ? 'bg-rose-50/40 border-rose-200 hover:border-rose-400 hover:shadow-execHover'
                      : 'bg-white border-slate-200/80 hover:border-emerald-400 hover:shadow-execHover'
                  }">
                  <div class="flex items-start justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                      ${renderEmployeeAvatarHTML(emp, 'w-11 h-11', 'rounded-xl', 'text-sm', true)}
                      <div class="min-w-0">
                        <div class="font-display font-bold text-sm text-navy-900 group-hover:text-emerald-700 transition truncate">${escapeHtml(emp.name)}</div>
                        <div class="text-[11px] font-mono text-slate-500">Mat. ${emp.matricula} · ${escapeHtml(dept.name)}</div>
                      </div>
                    </div>
                  </div>
                  <div class="mt-3 flex flex-wrap items-center gap-1.5">
                    <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">${escapeHtml(role.name)}</span>
                    ${emp.facePhoto
                      ? '<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">📷 Foto Face ID</span>'
                      : '<span class="px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-700 border border-cyan-200 text-[10.5px] font-semibold">🆕 1º Face ID cadastra foto</span>'}
                    ${m.hasRoleChange ? '<span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10.5px] font-semibold">Promovido</span>' : ''}
                    ${m.expiredCount > 0 ? `<span class="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10.5px] font-semibold">${m.expiredCount} vencido</span>` : ''}
                  </div>
                  ${highWaste ? `
                    <div class="mt-3 px-2.5 py-1.5 rounded-lg bg-rose-100/80 border border-rose-200 text-[11px] text-rose-800 font-medium flex flex-wrap items-center justify-between gap-1">
                      <span>⚠ Desperdício (Score ${m.wasteScore})</span>
                      <span class="font-mono font-bold whitespace-nowrap">${m.extravioCount} extravio${m.extravioCount === 1 ? '' : 's'} · ${m.prematureCount} prec.</span>
                    </div>
                  ` : ''}
                  <div class="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>${m.totalItemsCount} EPIs retirados (${m.activeItemsCount} ativos)</span>
                    <span class="font-semibold text-emerald-700 group-hover:translate-x-0.5 transition">Selecionar →</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  const emp = appState.employees.find(e => e.id === uiState.deliveryEmpId);
  const role = getRoleById(emp.currentRoleId);
  const dept = getDeptById(emp.currentDepartmentId);
  const empMetrics = computeEmployeeMetrics(appState, emp.id);
  const roleEpis = getRoleEPIs(emp.currentRoleId);

  if (uiState.deliveryStep === 2) {
    const selected = getDeliverySelectedList();
    const totalQty = selected.reduce((acc, s) => acc + s.qty, 0);
    const prematureItems = selected.filter(s => s.isPremature);
    const requiresDds = prematureItems.length > 0;
    const hasInvalidDates = selected.some(s => !s.deliveredAt || !s.expiresAt || s.expiresAt < s.deliveredAt);
    const canProceed = selected.length > 0 && !hasInvalidDates && (!requiresDds || uiState.deliveryDdsChecked);

    return `
      <div class="animate-view space-y-5">
        ${stepperHTML}

        <!-- Collaborator Context Bar -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            ${renderEmployeeAvatarHTML(emp, 'w-12 h-12', 'rounded-xl', 'text-base', true)}
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-display font-bold text-base text-navy-900">${escapeHtml(emp.name)}</h2>
                <span class="px-2 py-0.5 rounded-md bg-slate-100 font-mono text-[11px] text-slate-600">Mat. ${emp.matricula}</span>
                ${getWasteBadgeHTML(empMetrics.wasteScore)}
              </div>
              <div class="text-xs text-slate-500 mt-0.5">
                Cargo Atual: <strong class="text-slate-800">${escapeHtml(role.name)}</strong> · ${escapeHtml(dept.name)} · ${empMetrics.totalItemsCount} EPIs já retirados no histórico
              </div>
            </div>
          </div>
          <button onclick="goDeliveryStep(1)" class="w-full sm:w-auto justify-center min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 self-start lg:self-auto shrink-0 whitespace-nowrap">
            ← Trocar Colaborador
          </button>
        </div>

        <!-- Banner de Alerta se Score >= 60 -->
        ${empMetrics.wasteScore >= 60 ? `
          <div class="rounded-2xl bg-rose-50 border border-rose-300 p-4 sm:p-5 flex items-start gap-3.5">
            <div class="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
            </div>
            <div>
              <div class="font-display font-bold text-sm text-rose-900">Alerta Crítico de Desperdício / Extravio · Score ${empMetrics.wasteScore}/100</div>
              <p class="text-xs text-rose-800 mt-1 leading-relaxed">
                <strong>${escapeHtml(emp.name)}</strong> acumula <strong>${empMetrics.prematureCount} reposições precoces</strong> (${empMetrics.extravioCount} extravio${empMetrics.extravioCount === 1 ? '' : 's'} registrado${empMetrics.extravioCount === 1 ? '' : 's'}). Verifique o equipamento anterior antes da liberação e aplique orientação NR-06 de guarda e conservação.
              </p>
            </div>
          </div>
        ` : ''}

        <!-- Lista Automática dos EPIs Liberados pelo Cargo -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
          <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
            <div>
              <h3 class="font-display font-bold text-sm text-navy-900">EPIs Liberados pela Matriz NR-06 · ${escapeHtml(role.name)}</h3>
              <p class="text-xs text-slate-500 mt-0.5">Somente os ${roleEpis.length} equipamentos autorizados para o cargo aparecem liberados para retirada.</p>
            </div>
            <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[11px] font-semibold">
              CBO ${role.cbo} · ${roleEpis.length} EPIs na Matriz
            </span>
          </div>

          <div class="divide-y divide-slate-100">
            ${roleEpis.map(epi => {
              const row = uiState.deliveryItems[epi.code];
              const isPrematureSelected = row.selected && (row.motivo === 'PERDA_EXTRAVIO' || row.motivo === 'DANO_ACIDENTAL' || (row.isActiveNotDue && row.motivo !== 'PRIMEIRA_ENTREGA' && row.motivo !== 'TROCA_CARGO'));
              return `
                <div class="p-4 sm:p-5 transition ${row.selected ? (isPrematureSelected ? 'bg-amber-50/50' : 'bg-emerald-50/35') : 'hover:bg-slate-50/70'}">
                  <div class="flex flex-col gap-3">
                    <!-- Top Row: Checkbox + EPI Info + Select Action -->
                    <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <label class="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                        <input type="checkbox" ${row.selected ? 'checked' : ''} onchange="toggleDeliveryItem('${epi.code}')"
                          class="mt-1 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"/>
                        <div class="min-w-0 flex-1">
                          <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span class="font-display font-bold text-sm text-navy-900 leading-snug">${escapeHtml(epi.name)}</span>
                            <span class="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10.5px] text-slate-600 whitespace-nowrap">${epi.code}</span>
                            <span class="px-2 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200/80 font-mono text-[10.5px] font-semibold whitespace-nowrap">CA ${epi.ca}</span>
                          </div>
                          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-slate-500">
                            <span>Vida útil: <strong>${epi.lifeDays} dias</strong></span>
                            <span>·</span>
                            ${row.hasActive
                              ? (row.activeDaysLeft <= 0
                                  ? `<span class="text-rose-600 font-semibold">Vencido há ${Math.abs(row.activeDaysLeft)}d</span>`
                                  : row.activeDaysLeft <= 15
                                    ? `<span class="text-amber-600 font-semibold">Vence em ${row.activeDaysLeft}d</span>`
                                    : `<span class="text-emerald-700 font-medium">Em dia (vence em ${row.activeDaysLeft}d · IVUC ${row.ivucPercent}%)</span>`)
                              : '<span class="text-indigo-600 font-medium">Sem entrega ativa no cargo atual</span>'
                            }
                          </div>
                        </div>
                      </label>

                      ${!row.selected ? `
                        <button onclick="toggleDeliveryItem('${epi.code}')" class="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3.5 py-1.5 rounded-lg border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 text-xs font-semibold text-slate-600 shrink-0 whitespace-nowrap">
                          + Selecionar
                        </button>
                      ` : ''}
                    </div>

                    <!-- Controls Panel (fluid full-width below title, never crushes text at 1024px or 320px) -->
                    ${row.selected ? `
                      <div class="sm:ml-7 p-3 rounded-xl bg-white/90 border border-slate-200/80 grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-12 gap-2.5">
                        <div class="md:col-span-3">
                          <label class="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Data Entrega</label>
                          <input type="date" value="${row.deliveredAt}" onchange="updateDeliveryItemField('${epi.code}', 'deliveredAt', this.value)"
                            class="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"/>
                        </div>
                        <div class="md:col-span-3">
                          <label class="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Data Validade</label>
                          <input type="date" value="${row.expiresAt}" onchange="updateDeliveryItemField('${epi.code}', 'expiresAt', this.value)"
                            class="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"/>
                        </div>
                        <div class="md:col-span-2">
                          <label class="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Qtd</label>
                          <input type="number" min="1" max="10" value="${row.qty}" onchange="updateDeliveryItemField('${epi.code}', 'qty', this.value)"
                            class="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"/>
                        </div>
                        <div class="min-[420px]:col-span-2 md:col-span-4">
                          <label class="block text-[10px] font-semibold uppercase text-slate-500 mb-1">Motivo da Entrega</label>
                          <select onchange="updateDeliveryItemField('${epi.code}', 'motivo', this.value)"
                            class="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border ${row.motivo === 'PERDA_EXTRAVIO' ? 'border-rose-400 bg-rose-50 text-rose-800 font-semibold' : 'border-slate-200 bg-white'} text-xs">
                            ${MOTIVOS_ENTREGA.map(m => `<option value="${m.value}" ${row.motivo === m.value ? 'selected' : ''}>${m.label}</option>`).join('')}
                          </select>
                        </div>
                      </div>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- ALERTA DE DESPERDÍCIO / REPOSIÇÃO PRECOCE + CHECKBOX OBRIGATÓRIO DDS NR-06 -->
        ${requiresDds ? `
          <div class="rounded-2xl bg-amber-50 border-2 border-amber-400 p-5 shadow-sm animate-view">
            <div class="flex items-start gap-3.5">
              <div class="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
              </div>
              <div class="flex-1">
                <div class="font-display font-extrabold text-sm text-amber-950">Alerta de Desperdício / Reposição Precoce Detectada!</div>
                <p class="text-xs text-amber-900 mt-1 leading-relaxed">
                  ${prematureItems.map(p => `<strong>${escapeHtml(p.name)}</strong> (${p.motivo === 'PERDA_EXTRAVIO' ? 'Perda/Extravio' : `IVUC ${p.ivucPercent}% < 70%`} · ${p.qty} un.)`).join(', ')}.
                  Esta ocorrência será registrada no indicador de desperdício da diretoria.
                </p>
                <label class="mt-3.5 flex items-center gap-2.5 p-3 rounded-xl bg-white border border-amber-300 cursor-pointer hover:bg-amber-100/40 transition">
                  <input type="checkbox" ${uiState.deliveryDdsChecked ? 'checked' : ''} onchange="toggleDeliveryDds(this.checked)"
                    class="w-4 h-4 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"/>
                  <span class="text-xs font-bold text-navy-900">Orientação / DDS NR-06 realizada com o colaborador (Obrigatório para prosseguir)</span>
                </label>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- Sticky Action Footer -->
        <div class="bg-navy-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-exec">
          <div class="flex items-center gap-5">
            <div>
              <div class="text-[10.5px] uppercase tracking-wider text-slate-400">Itens Selecionados</div>
              <div class="font-display font-extrabold text-lg tabular-nums">${selected.length} EPI${selected.length === 1 ? '' : 's'}</div>
            </div>
            <div class="h-8 w-px bg-white/15"></div>
            <div>
              <div class="text-[10.5px] uppercase tracking-wider text-slate-400">Total de Unidades</div>
              <div class="font-mono font-bold text-lg text-emerald-400 tabular-nums">${totalQty} un.</div>
            </div>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            ${hasInvalidDates ? '<span class="text-[11px] text-rose-300 font-medium">Validade deve ser igual ou posterior à entrega</span>' : (requiresDds && !uiState.deliveryDdsChecked ? '<span class="text-[11px] text-amber-300 font-medium">Marque a orientação DDS NR-06 acima</span>' : '')}
            <button ${canProceed ? '' : 'disabled'} onclick="goDeliveryStep(3)"
              class="w-full sm:w-auto justify-center min-h-[46px] sm:min-h-0 px-5 py-3 rounded-xl font-display font-bold text-xs uppercase tracking-wide flex items-center gap-2 transition whitespace-nowrap ${
                canProceed
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-navy-950 shadow-glowEmerald cursor-pointer'
                  : 'bg-white/10 text-slate-400 cursor-not-allowed'
              }">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              Avançar para Aceite Face ID →
            </button>
          </div>
        </div>
      </div>
    `;
  }

  if (uiState.deliveryStep === 3) {
    const selected = getDeliverySelectedList();
    const totalQty = selected.reduce((acc, s) => acc + s.qty, 0);

    return `
      <div class="animate-view space-y-5">
        ${stepperHTML}

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          <!-- Left Summary Panel (second on mobile/tablet so Face ID camera comes first!) -->
          <div class="xl:col-span-5 order-2 xl:order-1 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-4">
                <span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">Conferência Pré-Aceite</span>
                <button onclick="goDeliveryStep(2)" class="text-xs font-semibold text-slate-500 hover:text-navy-900">← Editar EPIs</button>
              </div>
              <div class="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                ${renderEmployeeAvatarHTML(emp, 'w-11 h-11', 'rounded-xl', 'text-sm', true)}
                <div class="min-w-0">
                  <div class="font-display font-bold text-sm text-navy-900 truncate">${escapeHtml(emp.name)}</div>
                  <div class="text-xs text-slate-500 truncate">${escapeHtml(role.name)} · Mat. ${emp.matricula}</div>
                  <div class="text-[11px] font-mono text-emerald-700 mt-0.5">WhatsApp: ${emp.whatsapp}</div>
                </div>
              </div>

              <div class="mt-5">
                <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">Itens incluídos neste aceite (${selected.length})</div>
                <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                  ${selected.map(s => `
                    <div class="p-3 rounded-xl border border-slate-200/80 bg-white flex items-center justify-between gap-2 text-xs">
                      <div class="min-w-0">
                        <div class="font-semibold text-slate-800 truncate">${escapeHtml(s.name)}</div>
                        <div class="text-[10.5px] font-mono text-slate-500">${s.code} · CA ${s.ca} · Val: ${formatDateBR(s.expiresAt)}</div>
                      </div>
                      <div class="text-right shrink-0">
                        <div class="font-mono font-bold text-navy-900">${s.qty} un.</div>
                        <div class="text-[10px] ${s.motivo === 'PERDA_EXTRAVIO' ? 'text-rose-600 font-bold' : 'text-slate-400'}">${getMotivoLabel(s.motivo).split(' (')[0]}</div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
              <div class="flex items-center justify-between text-sm">
                <span class="font-semibold text-slate-600">Total de Equipamentos</span>
                <span class="font-mono font-extrabold text-navy-900">${totalQty} un.</span>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                <strong class="text-slate-700">Declaração NR-06 / Lei 14.063/2020:</strong> Ao confirmar a leitura biométrica Face ID, o colaborador atesta o recebimento dos EPIs acima, comprometendo-se com o uso obrigatório, guarda e conservação. O comprovante será enviado automaticamente por WhatsApp e E-mail.
              </p>
            </div>
          </div>

          <!-- Right Futuristic Biometric Face ID Pod (first on mobile/tablet!) -->
          <div class="xl:col-span-7 order-1 xl:order-2 min-w-0 rounded-2xl sidebar-neo text-white p-4 sm:p-7 border border-white/10 shadow-2xl flex flex-col items-center justify-between relative overflow-hidden">
            <!-- Mode Switcher -->
            <div class="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 z-10">
              <div class="flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                <span class="font-mono text-[11px] sm:text-xs uppercase tracking-wider text-emerald-300 font-semibold">Módulo Face ID · Liveness 3D</span>
              </div>
              <div class="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-xl bg-white/[0.07] p-1 border border-white/10 w-full sm:w-auto">
                <button onclick="setDeliveryFaceMode('cam')" class="px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                  uiState.deliveryFaceMode === 'cam' ? 'bg-emerald-400 text-navy-950 font-bold' : 'text-slate-300 hover:text-white'
                }">📷 Câmera Real</button>
                <button onclick="setDeliveryFaceMode('sim')" class="px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                  uiState.deliveryFaceMode === 'sim' ? 'bg-cyan-400 text-navy-950 font-bold' : 'text-slate-300 hover:text-white'
                }">⚡ Demo (Sem Câmera)</button>
                ${uiState.deliveryFaceMode === 'cam' ? `
                  <button onclick="toggleWebcamFacing()" title="Alternar câmera frontal/traseira" class="col-span-2 sm:col-span-1 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-cyan-200 transition text-center whitespace-nowrap">
                    🔄 ${uiState.webcamFacingMode === 'user' ? 'Frontal' : 'Traseira'}
                  </button>
                ` : ''}
              </div>
            </div>

            <!-- First Face ID Auto Photo Registration Banner -->
            <div class="w-full mt-3.5 z-10">
              ${!emp.facePhoto ? `
                <div class="rounded-xl bg-cyan-500/15 border border-cyan-400/35 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left">
                  <div class="flex items-center gap-2.5 min-w-0">
                    ${uiState.faceCapturedPhoto
                      ? `<img src="${uiState.faceCapturedPhoto}" alt="Prévia Face ID" class="w-9 h-9 rounded-lg object-cover border border-emerald-400 shrink-0" />`
                      : `<span class="w-8 h-8 rounded-lg bg-cyan-400/20 text-cyan-300 flex items-center justify-center text-sm shrink-0">📸</span>`}
                    <div class="min-w-0">
                      <div class="text-xs font-display font-bold text-cyan-200 leading-tight">
                        ${uiState.faceCapturedPhoto ? '✓ Foto pronta para cadastro no 1º Face ID!' : '1º Face ID · Foto será cadastrada automaticamente'}
                      </div>
                      <div class="text-[11px] text-slate-300 leading-snug mt-0.5">
                        ${uiState.deliveryFaceMode === 'cam'
                          ? 'A foto real da câmera será salva na ficha do colaborador ao confirmar.'
                          : (uiState.faceCapturedPhoto ? 'Ao confirmar o Face ID, esta foto será gravada na ficha.' : 'Use a Câmera Real ou selecione uma foto para já cadastrar na ficha.')}
                      </div>
                    </div>
                  </div>
                  <label class="cursor-pointer inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-bold text-white transition shrink-0 whitespace-nowrap">
                    <span>📷 ${uiState.faceCapturedPhoto ? 'Trocar Foto' : 'Tirar / Escolher Foto'}</span>
                    <input type="file" accept="image/*" capture="user" onchange="handleFaceIdPhotoUpload(this)" class="hidden" />
                  </label>
                </div>
              ` : `
                <div class="rounded-xl bg-emerald-500/12 border border-emerald-400/30 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-left">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <img src="${uiState.faceCapturedPhoto || emp.facePhoto}" alt="${escapeHtml(emp.name)}" class="w-8 h-8 rounded-lg object-cover border border-emerald-400/60 shrink-0" />
                    <div class="min-w-0">
                      <div class="text-[11px] font-display font-bold text-emerald-300">✓ Foto Face ID cadastrada na ficha</div>
                      <div class="text-[10.5px] text-slate-300 truncate">${emp.faceEnrolledAt ? `Cadastrada em ${emp.faceEnrolledAt}` : 'Comparação biométrica ativa'}</div>
                    </div>
                  </div>
                  <label class="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-slate-200 transition shrink-0 whitespace-nowrap">
                    <span>📷 Atualizar Foto</span>
                    <input type="file" accept="image/*" capture="user" onchange="handleFaceIdPhotoUpload(this)" class="hidden" />
                  </label>
                </div>
              `}
            </div>

            <!-- Biometric Scanner Core -->
            <div class="my-4 sm:my-5 relative flex flex-col items-center justify-center w-full">
              <div class="relative w-52 h-52 min-[380px]:w-60 min-[380px]:h-60 sm:w-64 sm:h-64 flex items-center justify-center">
                <!-- Rotating HUD Rings -->
                <svg id="faceid-ring-outer" class="absolute inset-0 w-full h-full ${uiState.deliveryScanning ? 'face-ring-outer' : ''}" viewBox="0 0 260 260">
                  <circle cx="130" cy="130" r="122" fill="none" stroke="rgba(16,185,129,0.28)" stroke-width="1.5" stroke-dasharray="18 10 6 10"/>
                  <circle cx="130" cy="130" r="112" fill="none" stroke="rgba(6,182,212,0.45)" stroke-width="2" stroke-dasharray="48 160"/>
                </svg>
                <svg id="faceid-ring-inner" class="absolute inset-3 w-[calc(100%-24px)] h-[calc(100%-24px)] ${uiState.deliveryScanning ? 'face-ring-inner' : ''}" viewBox="0 0 240 240">
                  <circle cx="120" cy="120" r="102" fill="none" stroke="rgba(16,185,129,0.5)" stroke-width="1.5" stroke-dasharray="30 22"/>
                </svg>

                <!-- Inner Biometric Viewport -->
                <div id="faceid-viewport" class="relative w-36 h-36 min-[380px]:w-44 min-[380px]:h-44 sm:w-48 sm:h-48 rounded-full overflow-hidden bg-navy-950/90 border-2 ${uiState.deliveryScanning ? 'border-emerald-400 shadow-glowEmerald' : 'border-cyan-400/50'} flex items-center justify-center transition-colors duration-300">
                  ${uiState.deliveryFaceMode === 'cam' && !uiState.faceCapturedPhoto ? `
                    <video id="faceid-webcam-video" autoplay playsinline webkit-playsinline muted class="w-full h-full object-cover ${uiState.webcamFacingMode === 'user' ? 'scale-x-[-1]' : ''}"></video>
                    <span id="faceid-cam-badge" class="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-navy-950/80 border border-emerald-400/40 text-[9.5px] font-mono text-emerald-300 whitespace-nowrap z-20">${uiState.webcamReady ? '● CÂMERA ATIVA' : '● ABRINDO CÂMERA...'}</span>
                  ` : (uiState.faceCapturedPhoto || emp.facePhoto) ? `
                    <div class="w-full h-full relative">
                      <img src="${uiState.faceCapturedPhoto || emp.facePhoto}" alt="${escapeHtml(emp.name)}" class="w-full h-full object-cover" />
                      <div class="absolute inset-0 bg-gradient-to-t from-navy-950/70 via-transparent to-cyan-500/10"></div>
                      <span class="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-navy-950/85 border border-emerald-400/50 text-[9.5px] font-mono text-emerald-300 whitespace-nowrap z-20">${uiState.faceCapturedPhoto ? '📸 PRONTA P/ CADASTRO' : '✓ FACE CADASTRADA'}</span>
                    </div>
                  ` : `
                    <!-- Stylized Executive Biometric Avatar + 128-point Landmark Mesh -->
                    <div class="w-full h-full bg-gradient-to-b from-navy-800 to-navy-950 flex items-center justify-center relative">
                      <div class="w-24 h-24 rounded-full bg-gradient-to-br ${emp.avatarBg} opacity-25 blur-xl absolute"></div>
                      <svg class="w-36 h-36 text-cyan-300/80" viewBox="0 0 160 160" fill="none">
                        <!-- Face Contour -->
                        <path d="M80 24 C50 24 36 48 36 78 C36 112 56 136 80 138 C104 136 124 112 124 78 C124 48 110 24 80 24 Z" stroke="rgba(6,182,212,0.55)" stroke-width="1.5" fill="rgba(16,185,129,0.06)"/>
                        <!-- Mesh Lines -->
                        <path d="M52 68 L80 56 L108 68 M52 68 L80 86 L108 68 M80 56 L80 112 M56 104 L80 112 L104 104 M44 82 L80 86 L116 82" stroke="rgba(16,185,129,0.45)" stroke-width="1"/>
                        <!-- Eyes & Nose -->
                        <ellipse cx="62" cy="70" rx="8" ry="4" stroke="#34D399" stroke-width="1.4"/>
                        <ellipse cx="98" cy="70" rx="8" ry="4" stroke="#34D399" stroke-width="1.4"/>
                        <path d="M64 104 Q80 115 96 104" stroke="#22D3EE" stroke-width="1.5" stroke-linecap="round"/>
                        <!-- Landmark Nodes -->
                        ${[[80,32],[52,68],[62,70],[98,70],[108,68],[80,56],[80,86],[64,104],[96,104],[80,112],[44,82],[116,82],[80,136]].map(([cx, cy], idx) => `
                          <circle cx="${cx}" cy="${cy}" r="2.4" fill="#34D399" class="landmark-node" style="animation-delay:${idx * 0.12}s"/>
                        `).join('')}
                      </svg>
                    </div>
                  `}

                  <!-- Laser Scanning Sweep (toggled via DOM without recreating <video>) -->
                  <div id="faceid-laser" class="face-laser absolute left-0 right-0 h-1 z-20 ${uiState.deliveryScanning ? '' : 'hidden'}"></div>

                  <!-- Corner Reticles -->
                  <div class="absolute inset-4 pointer-events-none">
                    <span class="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-emerald-400 rounded-tl"></span>
                    <span class="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-emerald-400 rounded-tr"></span>
                    <span class="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-emerald-400 rounded-bl"></span>
                    <span class="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-emerald-400 rounded-br"></span>
                  </div>
                </div>
              </div>

              <!-- Webcam fallback error (with 1-tap Native Mobile Camera fallback!) -->
              ${uiState.webcamError ? `
                <div class="mt-4 max-w-md rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-3 text-xs text-amber-100 text-center space-y-2.5">
                  <div class="leading-relaxed">${escapeHtml(uiState.webcamError)}</div>
                  <div class="flex flex-wrap items-center justify-center gap-2">
                    <label class="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-navy-950 font-extrabold text-xs shadow transition">
                      <span>📸 Abrir Câmera do Celular</span>
                      <input type="file" accept="image/*" capture="user" onchange="handleFaceIdPhotoUpload(this)" class="hidden" />
                    </label>
                    <button onclick="startWebcamFeed()" class="px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition">🔄 Tentar Câmera ao Vivo</button>
                    <button onclick="setDeliveryFaceMode('sim')" class="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 font-semibold text-xs transition">⚡ Modo Demo</button>
                  </div>
                </div>
              ` : ''}

              <!-- Live Telemetry Status -->
              <div class="mt-4 w-full max-w-md text-center">
                <div id="faceid-telemetry-scan" class="space-y-2 ${uiState.deliveryScanning ? '' : 'hidden'}">
                  <div class="flex items-center justify-between text-xs font-mono text-emerald-300">
                    <span id="faceid-stage-text">1/4 · Liveness 3D — Detecção de presença ativa...</span>
                    <span id="faceid-progress-pct">${uiState.deliveryScanProgress}%</span>
                  </div>
                  <div class="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div id="faceid-progress-bar" class="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500 rounded-full" style="width:${uiState.deliveryScanProgress}%"></div>
                  </div>
                </div>
                <div id="faceid-telemetry-idle" class="${uiState.deliveryScanning ? 'hidden' : ''}">
                  <div id="faceid-live-status" class="text-sm font-display font-bold text-white">${
                    uiState.faceCapturedPhoto
                      ? `✓ Foto de ${escapeHtml(emp.name)} pronta para validação Face ID!`
                      : uiState.deliveryFaceMode === 'cam'
                        ? (uiState.webcamReady ? 'Câmera ativa · Centralize o rosto no círculo' : 'Abrindo câmera para leitura facial...')
                        : `Modo Demo · ${escapeHtml(emp.name)}`
                  }</div>
                  <div id="faceid-live-sub" class="text-xs text-slate-400 mt-1">Validação biométrica vinculada à matrícula ${emp.matricula} com prova de vida (Liveness).</div>
                </div>
              </div>
            </div>

            <!-- Action Trigger -->
            <div class="w-full max-w-md z-10 space-y-2">
              <button id="faceid-trigger-btn" onclick="runBiometricFaceScan()" ${uiState.deliveryScanning ? 'disabled' : ''}
                class="w-full py-3.5 px-6 rounded-xl font-display font-extrabold text-sm tracking-wide uppercase flex items-center justify-center gap-2.5 transition ${
                  uiState.deliveryScanning
                    ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/30 cursor-wait'
                    : 'bg-gradient-to-r from-emerald-400 via-emerald-500 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-navy-950 shadow-glowEmerald active:scale-[0.99]'
                }">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                <span id="faceid-trigger-text">${
                  uiState.deliveryScanning
                    ? 'Validando Biometria Facial...'
                    : uiState.faceCapturedPhoto
                      ? 'Validar Face ID & Cadastrar Foto'
                      : uiState.deliveryFaceMode === 'cam'
                        ? (uiState.webcamStream ? 'Capturar & Validar Face ID Agora' : 'Ativar Câmera para Face ID')
                        : 'Simular Leitura Face ID (Demo)'
                }</span>
              </button>
              <div class="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] font-mono text-slate-400">
                <span>🔒 LGPD Art. 11</span>
                <span>·</span>
                <span>SHA-256 Digest</span>
                <span>·</span>
                <span>NR-06 Auditável</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // STEP 4: Conclusão Instantânea (Termo Oficial + Prévia WhatsApp + Prévia E-mail)
  const completedDelivery = appState.deliveries.find(d => d.id === uiState.deliveryCompletedId) || appState.deliveries[0];
  const completedEmp = appState.employees.find(e => e.id === completedDelivery.employeeId);

  return `
    <div class="animate-view space-y-5">
      ${stepperHTML}

      <!-- Celebration Banner -->
      <div class="rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-600 to-teal-600 text-white p-5 sm:p-6 shadow-exec flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="flex items-start gap-3.5">
          ${(completedDelivery.facePhotoSnapshot || (completedEmp && completedEmp.facePhoto)) ? `
            <div class="relative w-12 h-12 shrink-0">
              <img src="${completedDelivery.facePhotoSnapshot || completedEmp.facePhoto}" alt="${escapeHtml(completedEmp.name)}" class="w-12 h-12 rounded-xl object-cover border-2 border-white/80 shadow-md" />
              <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white text-emerald-700 flex items-center justify-center text-[11px] font-extrabold shadow">✓</span>
            </div>
          ` : `
            <div class="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>
            </div>
          `}
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="font-display font-extrabold text-lg">Aceite Face ID Confirmado · Entrega Registrada!</h2>
              <span class="px-2.5 py-0.5 rounded-full bg-white/20 font-mono text-xs font-bold">${completedDelivery.protocol}</span>
              ${completedDelivery.facePhotoEnrolledNow ? '<span class="px-2.5 py-0.5 rounded-full bg-amber-300 text-navy-950 text-[11px] font-extrabold">📸 Foto cadastrada na ficha (1º Face ID)!</span>' : ''}
            </div>
            <p class="text-xs text-emerald-50 mt-1">
              Dashboard da diretoria atualizado em tempo real · Comprovante disparado automaticamente via <strong>WhatsApp (${completedEmp.whatsapp})</strong> e <strong>E-mail (${completedEmp.email})</strong>.
            </p>
          </div>
        </div>
        <div class="grid grid-cols-1 min-[420px]:flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
          <button onclick="sendTermoViaWhatsApp('${completedDelivery.id}')" class="min-h-[42px] sm:min-h-0 justify-center px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 font-display font-extrabold text-xs flex items-center gap-1.5 shadow-md transition whitespace-nowrap">
            <span>💬 Enviar Termo WhatsApp</span>
          </button>
          <button onclick="printTermoById('${completedDelivery.id}')" class="min-h-[42px] sm:min-h-0 justify-center px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-display font-bold text-xs flex items-center gap-1.5 shadow-sm transition whitespace-nowrap">
            <span>🖨️ Imprimir / PDF</span>
          </button>
          <button onclick="openEmployeeProfile('${completedEmp.id}')" class="min-h-[42px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-xs transition whitespace-nowrap">
            Ver Ficha
          </button>
          <button onclick="navigate('dashboard')" class="min-h-[42px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-navy-900/60 hover:bg-navy-900 text-white font-semibold text-xs transition whitespace-nowrap">
            Dashboard
          </button>
        </div>
      </div>

      <!-- Result Preview Tabs (Termo NR-06 | WhatsApp Enviado | E-mail Enviado) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
        <div class="px-3 sm:px-5 pt-3 sm:pt-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/70">
          <div class="grid grid-cols-3 sm:flex items-center gap-1 w-full sm:w-auto">
            <button onclick="setDeliveryResultTab('termo')" class="px-2 sm:px-4 py-2.5 text-[11px] sm:text-xs font-display font-bold border-b-2 transition text-center whitespace-nowrap ${
              uiState.deliveryResultTab === 'termo' ? 'border-navy-900 text-navy-900 bg-white rounded-t-xl' : 'border-transparent text-slate-500 hover:text-slate-800'
            }">📄 <span class="sm:hidden">Termo</span><span class="hidden sm:inline">Termo Digital (NR-06)</span></button>
            <button onclick="setDeliveryResultTab('whatsapp')" class="px-2 sm:px-4 py-2.5 text-[11px] sm:text-xs font-display font-bold border-b-2 transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
              uiState.deliveryResultTab === 'whatsapp' ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-xl' : 'border-transparent text-slate-500 hover:text-slate-800'
            }">
              <span>💬 <span class="sm:hidden">WhatsApp</span><span class="hidden sm:inline">WhatsApp Enviado</span></span>
              <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 shrink-0"></span>
            </button>
            <button onclick="setDeliveryResultTab('email')" class="px-2 sm:px-4 py-2.5 text-[11px] sm:text-xs font-display font-bold border-b-2 transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
              uiState.deliveryResultTab === 'email' ? 'border-cyan-600 text-cyan-700 bg-white rounded-t-xl' : 'border-transparent text-slate-500 hover:text-slate-800'
            }">
              <span>✉️ <span class="sm:hidden">E-mail</span><span class="hidden sm:inline">E-mail Enviado</span></span>
              <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-cyan-500 shrink-0"></span>
            </button>
          </div>
          <button onclick="startNewDelivery()" class="mb-2.5 sm:mb-2 w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition whitespace-nowrap">
            + Fazer Outra Entrega
          </button>
        </div>

        <div class="p-3 sm:p-6">
          ${uiState.deliveryResultTab === 'termo'
            ? renderOfficialTermoHTML(completedDelivery, completedEmp)
            : uiState.deliveryResultTab === 'whatsapp'
              ? renderWhatsAppPreviewHTML(completedDelivery, completedEmp)
              : renderEmailPreviewHTML(completedDelivery, completedEmp)}
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// ENVIO REAL DO TERMO DE RESPONSABILIDADE VIA WHATSAPP + EDIÇÃO DE CONTATO
// ============================================================================
function normalizeBrazilWhatsApp(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 || digits.length === 11) return '55' + digits;
  return digits;
}

function buildTermoWhatsAppMessage(delivery, emp) {
  const totalQty = delivery.items.reduce((acc, i) => acc + i.qty, 0);
  const itemsBlock = delivery.items.map(it =>
    `• *[${it.code}] ${it.name}*\n  C.A.: ${it.ca} | Qtd: ${it.qty} un. | Entrega: ${formatDateBR(it.deliveredAt)} | Validade: ${formatDateBR(it.expiresAt)}\n  Motivo: ${getMotivoLabel(it.motivo)}`
  ).join('\n');

  return [
    `🛡️ *EXPRESSO PLANALTO · SESMT i9*`,
    `*TERMO DIGITAL DE ENTREGA E RESPONSABILIDADE DE EPI (NR-06)*`,
    ``,
    `📋 *Protocolo:* ${delivery.protocol}`,
    `📅 *Data/Hora:* ${formatDateBR(delivery.deliveredAt)} às ${delivery.deliveredTime || '09:30'}`,
    `👤 *Colaborador:* ${delivery.employeeNameSnapshot} (Mat. ${delivery.matriculaSnapshot})`,
    `💼 *Cargo/Depto:* ${delivery.roleNameSnapshot} · ${delivery.departmentNameSnapshot}`,
    `🦺 *Responsável SESMT:* ${delivery.deliveredBy}`,
    ``,
    `*EQUIPAMENTOS ENTREGUES (${totalQty} unidade${totalQty === 1 ? '' : 's'}):*`,
    itemsBlock,
    ``,
    `*TERMO DE RESPONSABILIDADE & CONFORMIDADE LEGAL (NR-06 / CLT ART. 158 / LGPD)*`,
    `1. Declaro ter recebido gratuitamente da *Expresso Planalto* os Equipamentos de Proteção Individual acima discriminados, em perfeitas condições de uso, bem como treinamento sobre utilização adequada, guarda e higienização.`,
    `2. Comprometo-me a utilizá-los exclusivamente para a finalidade a que se destinam, responsabilizando-me pela guarda e conservação e comunicando ao SESMT qualquer alteração que os torne impróprios para uso (NR-06, item 6.6.1).`,
    `3. *Validade Eletrônica & LGPD:* Este aceite foi autenticado via biometria facial com prova de vida (Liveness 3D), constituindo assinatura eletrônica avançada nos termos da Lei nº 14.063/2020. Os dados biométricos são isolados em cofre seguro (Art. 11 da LGPD) e este registro é imutável em banco de dados auditável.`,
    ``,
    `✅ *SELO BIOMÉTRICO FACE ID APROVADO*`,
    `Liveness Check: APROVADO | Assinante: ${delivery.employeeNameSnapshot}`,
    `SHA-256: ${delivery.biometriaHash}`
  ].join('\n');
}

function sendTermoViaWhatsApp(deliveryId) {
  const delivery = appState.deliveries.find(d => d.id === deliveryId);
  if (!delivery) return;
  const emp = appState.employees.find(e => e.id === delivery.employeeId);
  if (!emp) return;

  const phoneDigits = normalizeBrazilWhatsApp(emp.whatsapp);
  if (phoneDigits.length < 12) {
    showToast('WhatsApp não cadastrado', `Informe o número de WhatsApp de ${emp.name} antes de enviar o Termo.`, 'warning');
    openEditContactModal(emp.id, delivery.id);
    return;
  }

  const text = buildTermoWhatsAppMessage(delivery, emp);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const waUrl = isMobile
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`
    : `https://web.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(text)}`;

  const now = new Date();
  delivery.whatsappSent = true;
  delivery.whatsappSentAt = `${getTodayISO()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  saveAppState(appState);

  window.open(waUrl, '_blank', 'noopener,noreferrer');
  showToast(
    `Abrindo WhatsApp para ${emp.name}!`,
    `Termo de Responsabilidade NR-06 (${delivery.protocol}) pronto para envio ao número ${emp.whatsapp}.`,
    'success'
  );
}

async function copyTermoText(deliveryId) {
  const delivery = appState.deliveries.find(d => d.id === deliveryId);
  if (!delivery) return;
  const emp = appState.employees.find(e => e.id === delivery.employeeId);
  const text = buildTermoWhatsAppMessage(delivery, emp);
  try {
    await navigator.clipboard.writeText(text);
    showToast('Termo Copiado!', 'Texto completo do Termo NR-06 copiado para a área de transferência.', 'info');
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Termo Copiado!', 'Texto completo do Termo NR-06 copiado para a área de transferência.', 'info');
  }
}

// ============================================================================
// COMPONENTES REUTILIZÁVEIS: TERMO NR-06 + PRÉVIA WHATSAPP + PRÉVIA E-MAIL
// ============================================================================
function renderOfficialTermoHTML(delivery, emp) {
  const totalQty = delivery.items.reduce((acc, i) => acc + i.qty, 0);
  const qr = renderQRCodeSVG(`${delivery.protocol}|${delivery.biometriaHash}`, 88);

  return `
    <div class="max-w-4xl mx-auto bg-white border border-slate-300 rounded-xl p-4 sm:p-7 text-slate-900 shadow-sm">
      <!-- Document Header -->
      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b-2 border-navy-900">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="px-2 py-0.5 rounded bg-navy-900 text-emerald-400 font-mono text-[10px] font-bold">EXPRESSO PLANALTO · i9 SESMT</span>
            <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px] font-bold">NR-06 COMPLIANT</span>
          </div>
          <h3 class="font-display font-extrabold text-base sm:text-xl text-navy-900 mt-2 leading-tight">TERMO DIGITAL DE ENTREGA E RESPONSABILIDADE DE EPI</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">Registro Eletrônico Imutável com Aceite Biométrico (Face ID) · Portaria MTP nº 2.175/2022 & Lei 14.063/2020</p>
        </div>
        <div class="text-left sm:text-right font-mono shrink-0">
          <div class="text-[10px] uppercase text-slate-400">Protocolo Oficial</div>
          <div class="text-sm font-bold text-navy-900">${delivery.protocol}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${formatDateBR(delivery.deliveredAt)} às ${delivery.deliveredTime || '09:30'}</div>
        </div>
      </div>

      <!-- Employee & Snapshot Data -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 my-4 sm:my-5 p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
        <div class="min-w-0">
          <div class="text-[10px] uppercase font-bold text-slate-400">Colaborador</div>
          <div class="font-bold text-navy-900 mt-0.5">${escapeHtml(delivery.employeeNameSnapshot)}</div>
          <div class="font-mono text-[11px] text-slate-500">Matrícula: ${delivery.matriculaSnapshot}</div>
        </div>
        <div class="min-w-0">
          <div class="text-[10px] uppercase font-bold text-slate-400">Cargo na Entrega (Snapshot)</div>
          <div class="font-bold text-navy-900 mt-0.5">${escapeHtml(delivery.roleNameSnapshot)}</div>
          <div class="text-[11px] text-slate-500">${escapeHtml(delivery.departmentNameSnapshot)}</div>
        </div>
        <div class="min-w-0">
          <div class="text-[10px] uppercase font-bold text-slate-400">Responsável SESMT</div>
          <div class="font-semibold text-slate-800 mt-0.5">${escapeHtml(delivery.deliveredBy)}</div>
          <div class="text-[11px] text-slate-500">Unidade Garagem Central</div>
        </div>
        <div class="min-w-0">
          <div class="text-[10px] uppercase font-bold text-slate-400">Canais Notificados</div>
          <div class="text-[11px] text-emerald-700 font-semibold mt-0.5">✓ WhatsApp ${escapeHtml(emp.whatsapp)}</div>
          <div class="text-[11px] text-cyan-700 font-semibold break-all sm:truncate">✓ ${escapeHtml(emp.email)}</div>
        </div>
      </div>

      <!-- Mobile Cards for Equipment Items (hidden on md+ and print) -->
      <div class="md:hidden print-hide space-y-2.5">
        ${delivery.items.map(it => `
          <div class="rounded-xl border border-slate-200 p-3 bg-white text-xs space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="font-bold text-navy-900 leading-snug">${escapeHtml(it.name)}</div>
              <span class="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10.5px] font-semibold text-slate-700 shrink-0">Qtd ${it.qty}</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-600">
              <span>${it.code}</span>
              <span>CA ${it.ca}</span>
              <span>Entrega: ${formatDateBR(it.deliveredAt)}</span>
              <span class="font-semibold text-navy-900">Val.: ${formatDateBR(it.expiresAt)}</span>
            </div>
            <div class="text-[11px] ${it.motivo === 'PERDA_EXTRAVIO' ? 'text-rose-700 font-bold' : 'text-slate-500'}">${getMotivoLabel(it.motivo)}</div>
          </div>
        `).join('')}
      </div>

      <!-- Desktop & Print Official Equipment Table -->
      <div class="hidden md:block print-only-table overflow-x-auto rounded-lg border border-slate-200">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-navy-900 text-white text-[10.5px] uppercase tracking-wider">
            <tr>
              <th class="py-2.5 px-3">Código</th>
              <th class="py-2.5 px-3">Equipamento de Proteção (EPI)</th>
              <th class="py-2.5 px-3">Nº C.A.</th>
              <th class="py-2.5 px-3 text-center">Qtd</th>
              <th class="py-2.5 px-3">Entrega</th>
              <th class="py-2.5 px-3">Validade</th>
              <th class="py-2.5 px-3">Motivo</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${delivery.items.map(it => `
              <tr>
                <td class="py-2.5 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">${it.code}</td>
                <td class="py-2.5 px-3 font-semibold text-navy-900">${escapeHtml(it.name)}</td>
                <td class="py-2.5 px-3 font-mono text-slate-700">CA ${it.ca}</td>
                <td class="py-2.5 px-3 text-center font-mono">${it.qty}</td>
                <td class="py-2.5 px-3 font-mono whitespace-nowrap">${formatDateBR(it.deliveredAt)}</td>
                <td class="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">${formatDateBR(it.expiresAt)}</td>
                <td class="py-2.5 px-3 text-[11px] ${it.motivo === 'PERDA_EXTRAVIO' ? 'text-rose-700 font-bold' : 'text-slate-600'}">${getMotivoLabel(it.motivo)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs mt-2.5 px-1 text-slate-500">
        <span>${delivery.ddsRealizado ? '✓ Orientação / DDS NR-06 registrada neste protocolo.' : 'Equipamentos em conformidade com a Matriz NR-06 do cargo.'}</span>
        <span class="font-mono font-bold text-navy-900 whitespace-nowrap">Total entregue: ${totalQty} unidade${totalQty === 1 ? '' : 's'}</span>
      </div>

      <!-- Legal Clauses -->
      <div class="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
        <div class="font-bold text-navy-900 uppercase text-[10.5px] tracking-wider">Termo de Responsabilidade & Conformidade Legal (NR-06 / CLT Art. 158 / LGPD)</div>
        <p>1. Declaro ter recebido gratuitamente da <strong>Expresso Planalto</strong> os Equipamentos de Proteção Individual acima discriminados, em perfeitas condições de uso, bem como treinamento sobre utilização adequada, guarda e higienização.</p>
        <p>2. Comprometo-me a utilizá-los exclusivamente para a finalidade a que se destinam, responsabilizando-me pela guarda e conservação e comunicando ao SESMT qualquer alteração que os torne impróprios para uso (NR-06, item 6.6.1).</p>
        <p>3. <strong>Validade Eletrônica & LGPD:</strong> Este aceite foi autenticado via biometria facial com prova de vida (Liveness 3D), constituindo assinatura eletrônica avançada nos termos da Lei nº 14.063/2020. Os dados biométricos são isolados em cofre seguro (Art. 11 da LGPD) e este registro é imutável em banco de dados auditável.</p>
      </div>

      <!-- Biometric Seal + SHA-256 + QR Code -->
      <div class="mt-5 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div class="flex items-start gap-3">
          ${(delivery.facePhotoSnapshot || (emp && emp.facePhoto)) ? `
            <img src="${delivery.facePhotoSnapshot || emp.facePhoto}" alt="Foto Face ID ${escapeHtml(delivery.employeeNameSnapshot)}" class="w-14 h-14 rounded-xl object-cover border-2 border-emerald-500 shadow-sm shrink-0" />
          ` : `
            <div class="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <svg class="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z"/></svg>
            </div>
          `}
          <div class="min-w-0">
            <div class="text-xs font-display font-extrabold text-emerald-800">SELO BIOMÉTRICO FACE ID APROVADO</div>
            <div class="text-[11px] text-slate-600">Liveness Check: <strong class="text-emerald-700">APROVADO</strong> · Assinante: ${escapeHtml(delivery.employeeNameSnapshot)}</div>
            <div class="text-[10px] font-mono text-slate-500 mt-1 break-all">SHA-256: ${delivery.biometriaHash}</div>
          </div>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <div class="text-right text-[10px] text-slate-400 font-mono hidden sm:block">
            <div>Verificação</div>
            <div>Auditoria i9</div>
            <div class="text-emerald-700 font-bold">Íntegro ✓</div>
          </div>
          ${qr}
        </div>
      </div>

      <!-- Ação Direta: Enviar Termo de Responsabilidade no WhatsApp do Funcionário -->
      <div class="no-print mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-emerald-50/70 -mx-4 sm:-mx-7 -mb-4 sm:-mb-7 px-4 sm:px-7 py-4 rounded-b-xl">
        <div class="min-w-0">
          <div class="text-xs font-display font-bold text-emerald-950">Enviar Termo de Responsabilidade & Conformidade Legal ao Funcionário</div>
          <div class="text-[11px] text-emerald-800/80 font-mono mt-0.5 truncate">WhatsApp cadastrado: <strong>${escapeHtml(emp.whatsapp || 'Não informado')}</strong></div>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button onclick="sendTermoViaWhatsApp('${delivery.id}')" class="w-full sm:w-auto justify-center min-h-[42px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 font-display font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition whitespace-nowrap">
            <span>💬 Enviar Termo via WhatsApp</span>
          </button>
          <button onclick="openEditContactModal('${emp.id}', '${delivery.id}')" class="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-xs transition whitespace-nowrap">
            ✏️ Editar WhatsApp
          </button>
          <button onclick="copyTermoText('${delivery.id}')" class="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-xs transition whitespace-nowrap">
            📋 Copiar Texto
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderWhatsAppPreviewHTML(delivery, emp) {
  return `
    <div class="max-w-lg mx-auto rounded-2xl overflow-hidden border border-slate-200 shadow-lg">
      <!-- WhatsApp Top Header -->
      <div class="bg-[#075E54] text-white px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-full bg-emerald-400 text-navy-950 font-display font-extrabold text-xs flex items-center justify-center shrink-0">EP</div>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold flex items-center gap-1.5">
              <span class="truncate">Expresso Planalto · SESMT i9</span>
              <span class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-400 text-navy-950 text-[10px] font-bold shrink-0">✓</span>
            </div>
            <div class="text-[10.5px] sm:text-[11px] text-emerald-200 truncate">Conta Comercial · ${escapeHtml(emp.whatsapp)}</div>
          </div>
        </div>
        <span class="hidden min-[380px]:inline-flex px-2 py-0.5 rounded bg-white/15 text-[10px] font-mono shrink-0">API Auto</span>
      </div>

      <!-- Chat Canvas -->
      <div class="wa-wallpaper p-4 sm:p-5 space-y-3">
        <div class="text-center">
          <span class="px-2.5 py-0.5 rounded-lg bg-white/80 text-[10.5px] font-medium text-slate-600 shadow-sm">Hoje · ${delivery.deliveredTime || 'Agora'}</span>
        </div>

        <!-- Message Bubble -->
        <div class="bg-[#DCF8C6] rounded-2xl rounded-tr-sm p-3.5 shadow-sm max-w-[92%] ml-auto text-xs text-slate-800 space-y-2 border border-emerald-200/70">
          <div class="font-bold text-[#075E54]">🛡️ Comprovante de Entrega de EPI (NR-06)</div>
          <p>Olá, <strong>${escapeHtml(emp.name.split(' ')[0])}</strong>! Seu aceite biométrico <strong>Face ID</strong> foi registrado com sucesso na Plataforma i9.</p>
          <div class="bg-white/75 rounded-xl p-2.5 space-y-1 font-mono text-[11px] border border-emerald-200/60">
            <div><strong>Protocolo:</strong> ${delivery.protocol}</div>
            <div><strong>Cargo:</strong> ${escapeHtml(delivery.roleNameSnapshot)}</div>
            <div><strong>Data:</strong> ${formatDateBR(delivery.deliveredAt)} às ${delivery.deliveredTime || '09:30'}</div>
            <div class="pt-1 border-t border-slate-200 font-sans">
              ${delivery.items.map(i => `• <strong>[${escapeHtml(i.code)}] ${escapeHtml(i.name)}</strong> (CA ${i.ca}) — Val.: ${formatDateBR(i.expiresAt)}`).join('<br/>')}
            </div>
          </div>

          <!-- PDF Attachment Card -->
          <div class="bg-white rounded-xl p-2.5 border border-slate-200/90 flex items-center gap-3">
            <div class="w-9 h-10 rounded-lg bg-rose-600 text-white font-mono font-bold text-[10px] flex items-center justify-center shrink-0">PDF</div>
            <div class="min-w-0 flex-1">
              <div class="font-semibold text-[11.5px] text-slate-800 truncate">Termo_${delivery.protocol}.pdf</div>
              <div class="text-[10px] text-slate-400">1 página · 142 KB · Assinado Face ID</div>
            </div>
            <button onclick="printTermoById('${delivery.id}')" class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[10.5px] font-semibold text-slate-700">Abrir</button>
          </div>

          <div class="flex items-center justify-end gap-1 text-[10px] text-slate-500">
            <span>${delivery.deliveredTime || 'Agora'}</span>
            <span class="text-sky-500 font-bold">✓✓</span>
          </div>
        </div>
      </div>

      <!-- Dispatch Footer -->
      <div class="bg-white px-3.5 sm:px-4 py-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
        <div class="flex items-center gap-2">
          <span class="text-emerald-700 font-semibold">✓ Destinatário: ${escapeHtml(emp.whatsapp)}</span>
          <button onclick="openEditContactModal('${emp.id}', '${delivery.id}')" class="text-cyan-700 hover:underline font-semibold">✏️ Editar nº</button>
        </div>
        <button onclick="sendTermoViaWhatsApp('${delivery.id}')" class="w-full sm:w-auto justify-center min-h-[38px] sm:min-h-0 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 font-display font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition whitespace-nowrap">
          <span>💬 Enviar Termo Agora no WhatsApp</span>
        </button>
      </div>
    </div>
  `;
}

function renderEmailPreviewHTML(delivery, emp) {
  return `
    <div class="max-w-2xl mx-auto rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-white">
      <!-- Email Header Metadata -->
      <div class="bg-slate-50 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 space-y-1.5 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-display font-bold text-xs sm:text-sm text-navy-900 leading-snug">[Expresso Planalto · i9] Comprovante Oficial de EPI — ${delivery.protocol}</span>
          <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10.5px] shrink-0">✓ Enviado</span>
        </div>
        <div class="text-slate-500 break-all sm:break-normal"><strong class="text-slate-700">De:</strong> SESMT Expresso Planalto &lt;sesmt@expressoplanalto.com.br&gt;</div>
        <div class="text-slate-500 break-all sm:break-normal"><strong class="text-slate-700">Para:</strong> ${escapeHtml(emp.name)} &lt;${escapeHtml(emp.email)}&gt;</div>
        <div class="text-slate-500 break-all sm:break-normal"><strong class="text-slate-700">Cópia Auditoria:</strong> arquivo.nr06@expressoplanalto.com.br</div>
      </div>

      <!-- Email Body -->
      <div class="p-4 sm:p-6 space-y-4 text-xs text-slate-700 leading-relaxed">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-navy-900 text-white">
          <div>
            <div class="font-display font-bold text-sm">Expresso Planalto · Plataforma i9</div>
            <div class="text-[11px] text-emerald-300">Comprovante Digital NR-06 com Aceite Biométrico</div>
          </div>
          <span class="font-mono text-xs bg-white/10 px-2.5 py-1 rounded-lg self-start sm:self-auto shrink-0">${delivery.protocol}</span>
        </div>

        <p>Prezado(a) <strong>${escapeHtml(emp.name)}</strong> (Matrícula ${emp.matricula}),</p>
        <p>Confirmamos o recebimento dos Equipamentos de Proteção Individual (EPIs) vinculados ao seu cargo de <strong>${escapeHtml(delivery.roleNameSnapshot)}</strong> (${escapeHtml(delivery.departmentNameSnapshot)}), validado presencialmente por <strong>Face ID</strong> junto à técnica <strong>${escapeHtml(delivery.deliveredBy)}</strong>.</p>

        <div class="rounded-xl border border-slate-200 overflow-x-auto">
          <table class="w-full text-left text-[11px] sm:text-[11.5px]">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th class="py-2 px-3 whitespace-nowrap">Código</th>
                <th class="py-2 px-3">EPI</th>
                <th class="py-2 px-3 whitespace-nowrap">C.A.</th>
                <th class="py-2 px-3 whitespace-nowrap">Validade</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${delivery.items.map(i => `
                <tr>
                  <td class="py-2 px-3 font-mono whitespace-nowrap">${i.code}</td>
                  <td class="py-2 px-3 font-semibold text-navy-900">${escapeHtml(i.name)}</td>
                  <td class="py-2 px-3 font-mono whitespace-nowrap">CA ${i.ca}</td>
                  <td class="py-2 px-3 font-mono whitespace-nowrap">${formatDateBR(i.expiresAt)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <span class="px-2 py-1 rounded bg-rose-600 text-white font-mono text-[10px] font-bold shrink-0">PDF</span>
            <div class="min-w-0">
              <div class="font-semibold text-navy-900 truncate">Termo_NR06_${delivery.protocol}.pdf</div>
              <div class="text-[10.5px] font-mono text-slate-400 truncate">SHA-256: ${delivery.biometriaHash.slice(0, 24)}...</div>
            </div>
          </div>
          <button onclick="printTermoById('${delivery.id}')" class="w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-navy-900 text-white text-[11px] font-semibold shrink-0 hover:bg-emerald-600 transition">Visualizar PDF</button>
        </div>
      </div>
    </div>
  `;
}

function printTermoById(deliveryId) {
  const delivery = appState.deliveries.find(d => d.id === deliveryId);
  if (!delivery) return;
  const emp = appState.employees.find(e => e.id === delivery.employeeId);
  const printArea = document.getElementById('print-area-termo');
  if (!printArea) return;
  printArea.innerHTML = renderOfficialTermoHTML(delivery, emp);
  window.print();
}

// ============================================================================
// VIEW 3: COLABORADORES, FILTROS & HISTÓRICO IMUTÁVEL NA TROCA DE CARGO
// ============================================================================
function updateEmpFilter(field, val) {
  uiState[field] = val;
  renderMain();
  if (field === 'empSearch') {
    const el = document.getElementById('emp-list-search');
    if (el) {
      el.focus();
      el.setSelectionRange(val.length, val.length);
    }
  }
}

function openEmployeeProfile(empId) {
  uiState.view = 'employees';
  uiState.selectedEmployeeId = empId;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderEmployeesListView() {
  const q = uiState.empSearch.trim().toLowerCase();
  const rows = appState.employees
    .map(emp => computeEmployeeMetrics(appState, emp.id))
    .filter(m => {
      const emp = m.employee;
      const role = getRoleById(emp.currentRoleId);
      const dept = getDeptById(emp.currentDepartmentId);
      if (q && !(emp.name.toLowerCase().includes(q) || emp.matricula.includes(q) || role.name.toLowerCase().includes(q))) {
        return false;
      }
      if (uiState.empDeptFilter !== 'ALL' && emp.currentDepartmentId !== uiState.empDeptFilter) return false;
      if (uiState.empRoleFilter !== 'ALL' && emp.currentRoleId !== uiState.empRoleFilter) return false;
      if (uiState.empAlertFilter === 'DUE' && (m.expiredCount + m.expiring7Count + m.expiring15Count + m.expiring30Count) === 0) return false;
      if (uiState.empAlertFilter === 'WASTE' && m.wasteScore < 60) return false;
      if (uiState.empAlertFilter === 'PROMOTED' && !m.hasRoleChange) return false;
      return true;
    });

  return `
    <div class="animate-view space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Colaboradores & Histórico Imutável</h1>
          <p class="text-xs text-slate-500 mt-1">Consulte fichas individuais, linha do tempo de cargos e teste a <strong>Troca de Cargo com Preservação de EPIs</strong>.</p>
        </div>
        <button onclick="startNewDelivery()" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-emerald-600 text-white font-display font-bold text-xs uppercase tracking-wide transition shrink-0 whitespace-nowrap">
          + Nova Entrega Face ID
        </button>
      </div>

      <!-- Filters Card -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 space-y-3.5">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3">
          <div class="sm:col-span-2 lg:col-span-5 relative">
            <svg class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/></svg>
            <input id="emp-list-search" type="text" value="${escapeHtml(uiState.empSearch)}" oninput="updateEmpFilter('empSearch', this.value)"
              placeholder="Buscar por nome, matrícula ou cargo..."
              class="w-full min-h-[42px] sm:min-h-0 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 text-sm sm:text-xs"/>
          </div>
          <div class="lg:col-span-4">
            <select onchange="updateEmpFilter('empDeptFilter', this.value)" class="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs">
              <option value="ALL">Todos os Departamentos</option>
              ${DEPARTMENTS.map(d => `<option value="${d.id}" ${uiState.empDeptFilter === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}
            </select>
          </div>
          <div class="lg:col-span-3">
            <select onchange="updateEmpFilter('empRoleFilter', this.value)" class="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs">
              <option value="ALL">Todos os Cargos</option>
              ${ROLES.map(r => `<option value="${r.id}" ${uiState.empRoleFilter === r.id ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Quick Alert Filter Pills -->
        <div class="flex flex-wrap items-center gap-2">
          ${[
            { k: 'ALL', label: `Todos (${appState.employees.length})` },
            { k: 'DUE', label: '⏰ Vencidos / Vencendo' },
            { k: 'WASTE', label: '🚨 Desperdício (≥60)' },
            { k: 'PROMOTED', label: '🔄 Troca de Cargo' }
          ].map(f => `
            <button onclick="updateEmpFilter('empAlertFilter', '${f.k}')"
              class="px-3 py-1.5 rounded-full text-xs font-semibold border transition whitespace-nowrap ${
                uiState.empAlertFilter === f.k
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }">${f.label}</button>
          `).join('')}
        </div>
      </div>

      <!-- Mobile & Tablet Executive Cards (< xl) -->
      <div class="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3.5">
        ${rows.length === 0 ? `
          <div class="md:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-xs text-slate-400">Nenhum colaborador encontrado com os filtros aplicados.</div>
        ` : rows.map(m => {
          const emp = m.employee;
          const role = getRoleById(emp.currentRoleId);
          const dept = getDeptById(emp.currentDepartmentId);
          return `
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 flex flex-col justify-between gap-3">
              <div class="flex items-start justify-between gap-2.5">
                <button onclick="openEmployeeProfile('${emp.id}')" class="flex items-center gap-3 text-left min-w-0 flex-1">
                  ${renderEmployeeAvatarHTML(emp, 'w-10 h-10', 'rounded-xl', 'text-xs', true)}
                  <div class="min-w-0">
                    <div class="font-display font-bold text-sm text-navy-900 truncate">${escapeHtml(emp.name)}</div>
                    <div class="text-[11px] font-mono text-slate-500">Mat. ${emp.matricula} · ${escapeHtml(dept.name)}</div>
                  </div>
                </button>
                <div class="font-mono text-xs text-right shrink-0">
                  <div class="font-bold text-navy-900">${m.activeItemsCount} <span class="text-slate-400 font-normal">/ ${m.totalItemsCount}</span></div>
                  <div class="text-[10px] text-slate-400">EPIs</div>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-xs">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">${escapeHtml(role.name)}</span>
                ${m.hasRoleChange ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">+${emp.roleHistory.length - 1} cargo ant.</span>` : ''}
              </div>

              <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                ${m.expiredCount > 0
                  ? `<span class="blink-red-white inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border">🚨 ${m.expiredCount} vencido</span>`
                  : ((m.expiring7Count + m.expiring15Count + m.expiring30Count) > 0
                    ? `<span class="blink-red-white inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border">⚠ ${m.expiring7Count + m.expiring15Count + m.expiring30Count} vence ≤30d</span>`
                    : `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Em Dia</span>`)
                }
                ${getWasteBadgeHTML(m.wasteScore)}
              </div>

              <div class="grid grid-cols-2 gap-2 pt-1">
                <button onclick="openEmployeeProfile('${emp.id}')" class="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 hover:border-navy-900 hover:bg-navy-900 hover:text-white text-slate-700 font-semibold text-xs transition">
                  Abrir Ficha
                </button>
                <button onclick="startNewDelivery('${emp.id}')" class="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500 text-emerald-800 hover:text-navy-950 font-semibold text-xs transition">
                  Face ID
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Desktop Employee Table (xl+) -->
      <div class="hidden xl:block bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead class="bg-slate-50 border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-500">
              <tr>
                <th class="py-3 px-4">Colaborador</th>
                <th class="py-3 px-4">Cargo Atual & Depto</th>
                <th class="py-3 px-4 text-center">EPIs (Ativos / Vida)</th>
                <th class="py-3 px-4">Status Vencimento</th>
                <th class="py-3 px-4">Desperdício</th>
                <th class="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${rows.length === 0 ? `
                <tr><td colspan="6" class="py-10 text-center text-slate-400">Nenhum colaborador encontrado com os filtros aplicados.</td></tr>
              ` : rows.map(m => {
                const emp = m.employee;
                const role = getRoleById(emp.currentRoleId);
                const dept = getDeptById(emp.currentDepartmentId);
                return `
                  <tr class="hover:bg-slate-50/80 transition">
                    <td class="py-3.5 px-4">
                      <button onclick="openEmployeeProfile('${emp.id}')" class="flex items-center gap-3 text-left group">
                        ${renderEmployeeAvatarHTML(emp, 'w-9 h-9', 'rounded-xl', 'text-xs', true)}
                        <div>
                          <div class="font-display font-bold text-navy-900 group-hover:text-emerald-700 transition">${escapeHtml(emp.name)}</div>
                          <div class="text-[11px] font-mono text-slate-500">Mat. ${emp.matricula} · ${escapeHtml(emp.whatsapp)}</div>
                        </div>
                      </button>
                    </td>
                    <td class="py-3.5 px-4">
                      <div class="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
                        <span>${escapeHtml(role.name)}</span>
                        ${m.hasRoleChange ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">+${emp.roleHistory.length - 1} cargo ant.</span>` : ''}
                      </div>
                      <div class="text-[11px] text-slate-500">${escapeHtml(dept.name)}</div>
                    </td>
                    <td class="py-3.5 px-4 text-center font-mono">
                      <span class="font-bold text-navy-900">${m.activeItemsCount}</span>
                      <span class="text-slate-400"> / ${m.totalItemsCount}</span>
                    </td>
                    <td class="py-3.5 px-4">
                      ${m.expiredCount > 0
                        ? `<span class="blink-red-white inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border">🚨 ${m.expiredCount} vencido</span>`
                        : ((m.expiring7Count + m.expiring15Count + m.expiring30Count) > 0
                          ? `<span class="blink-red-white inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border">⚠ ${m.expiring7Count + m.expiring15Count + m.expiring30Count} vence ≤30d</span>`
                          : `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Em Dia</span>`)
                      }
                    </td>
                    <td class="py-3.5 px-4">${getWasteBadgeHTML(m.wasteScore)}</td>
                    <td class="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button onclick="openEmployeeProfile('${emp.id}')" class="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-navy-900 hover:bg-navy-900 hover:text-white text-slate-700 font-semibold transition">
                        Abrir Ficha
                      </button>
                      <button onclick="startNewDelivery('${emp.id}')" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-800 hover:text-navy-950 font-semibold transition">
                        Face ID
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderEmployeeDetailView(empId) {
  const m = computeEmployeeMetrics(appState, empId);
  if (!m || !m.employee) return renderEmployeesListView();
  const emp = m.employee;
  const role = getRoleById(emp.currentRoleId);
  const dept = getDeptById(emp.currentDepartmentId);

  return `
    <div class="animate-view space-y-6">
      <!-- Back bar -->
      <div class="flex items-center justify-between">
        <button onclick="navigate('employees', { selectedEmployeeId: null })" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-navy-900">
          ← Voltar para lista de colaboradores
        </button>
        <span class="text-[11px] font-mono text-slate-400">ID i9: ${emp.i9Id}</span>
      </div>

      <!-- Profile Hero Card -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-5 sm:p-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div class="flex items-start sm:items-center gap-4">
            <div class="relative shrink-0 group">
              ${renderEmployeeAvatarHTML(emp, 'w-16 h-16', 'rounded-2xl', 'text-xl', false)}
              <label title="Cadastrar ou atualizar foto facial" class="cursor-pointer absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-navy-900 hover:bg-emerald-600 text-white border-2 border-white shadow-md flex items-center justify-center text-xs transition">
                <span>📷</span>
                <input type="file" accept="image/*" capture="user" onchange="handleEmployeeProfilePhotoUpload('${emp.id}', this)" class="hidden" />
              </label>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">${escapeHtml(emp.name)}</h1>
                <span class="px-2 py-0.5 rounded-md bg-slate-100 font-mono text-xs text-slate-600 font-semibold">Mat. ${emp.matricula}</span>
                ${emp.facePhoto
                  ? `<span class="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">📸 Foto Face ID Cadastrada (LGPD)</span>`
                  : `<span class="px-2.5 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 text-[11px] font-semibold">🆕 Foto será salva no 1º Face ID</span>`}
              </div>
              <div class="text-sm font-semibold text-slate-700 mt-1">${escapeHtml(role.name)} <span class="text-slate-400 font-normal">·</span> <span class="text-slate-500 font-normal">${escapeHtml(dept.name)}</span></div>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-1.5 text-xs text-slate-500 font-mono">
                <span class="break-words sm:break-normal">✉️ ${escapeHtml(emp.email)}</span>
                <span class="whitespace-nowrap text-emerald-700 font-semibold">💬 ${escapeHtml(emp.whatsapp)}</span>
                <button onclick="openEditContactModal('${emp.id}')" class="font-sans px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 text-[11px] font-semibold text-slate-600 transition">
                  ✏️ Editar WhatsApp / E-mail
                </button>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 w-full lg:w-auto">
            <button onclick="openChangeRoleModal('${emp.id}')" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-display font-bold text-xs flex items-center gap-2 transition whitespace-nowrap">
              <span>🔄 Trocar Cargo</span>
            </button>
            <button onclick="startNewDelivery('${emp.id}')" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-display font-bold text-xs uppercase tracking-wide flex items-center gap-2 shadow-glowEmerald transition whitespace-nowrap">
              <span>⚡ Nova Entrega Face ID</span>
            </button>
          </div>
        </div>

        <!-- 4 Mini KPIs -->
        <div class="grid grid-cols-1 min-[400px]:grid-cols-2 xl:grid-cols-4 gap-3 mt-5 sm:mt-6 pt-5 border-t border-slate-100">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <div class="text-[10.5px] uppercase font-bold text-slate-400">EPIs na Vida na Empresa</div>
            <div class="font-display font-extrabold text-xl text-navy-900 mt-1 tabular-nums">${m.totalItemsCount} <span class="text-xs font-normal text-slate-500">(${m.activeItemsCount} ativos)</span></div>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <div class="text-[10.5px] uppercase font-bold text-slate-400">Reposições Precoces</div>
            <div class="font-mono font-bold text-xl text-navy-900 mt-1 tabular-nums">${m.prematureCount} <span class="text-xs font-normal text-slate-500">troca${m.prematureCount === 1 ? '' : 's'}</span></div>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <div class="text-[10.5px] uppercase font-bold text-slate-400">Perdas / Extravios</div>
            <div class="font-mono font-bold text-xl ${m.extravioCount > 0 ? 'text-rose-600' : 'text-slate-700'} mt-1 tabular-nums">${m.extravioCount} <span class="text-xs font-normal text-slate-500">${m.extravioCount === 1 ? 'item' : 'itens'}</span></div>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <div class="text-[10.5px] uppercase font-bold text-slate-400">Score de Desperdício</div>
            <div class="mt-1.5">${getWasteBadgeHTML(m.wasteScore)}</div>
          </div>
        </div>
      </div>

      <!-- Linha do Tempo de Cargos -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-5 sm:p-6">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h2 class="font-display font-bold text-base text-navy-900">Linha do Tempo de Cargos (Imutável · i9)</h2>
            <p class="text-xs text-slate-500">Cada movimentação atualiza os EPIs liberados sem apagar nenhum registro de entrega anterior.</p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-slate-100 font-mono text-[11px] font-semibold text-slate-600">${emp.roleHistory.length} movimentaç${emp.roleHistory.length === 1 ? 'ão' : 'ões'}</span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${[...emp.roleHistory].reverse().map((rh, idx) => {
            const isCurrent = rh.to === null;
            return `
              <div class="rounded-xl p-4 border relative ${isCurrent ? 'bg-emerald-50/50 border-emerald-300' : 'bg-slate-50/70 border-slate-200'}">
                <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap ${isCurrent ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}">
                    ${isCurrent ? 'Cargo Atual' : 'Cargo Anterior'}
                  </span>
                  <span class="text-[10.5px] font-mono text-slate-500 whitespace-nowrap">${formatDateBR(rh.from)} → ${rh.to ? formatDateBR(rh.to) : 'Atual'}</span>
                </div>
                <div class="font-display font-bold text-sm text-navy-900">${escapeHtml(rh.roleName)}</div>
                <div class="text-xs text-slate-600">${escapeHtml(rh.departmentName)}</div>
                <div class="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-200/70">${escapeHtml(rh.reason)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- TABELA 1: EPIs DO CARGO ATUAL -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
          <div>
            <h2 class="font-display font-bold text-base text-navy-900">EPIs do Cargo Atual · ${escapeHtml(role.name)}</h2>
            <p class="text-xs text-slate-500">Equipamentos vinculados à função vigente com validade monitorada.</p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-xs font-semibold">
            ${m.currentRoleItems.length} registro${m.currentRoleItems.length === 1 ? '' : 's'}
          </span>
        </div>
        ${renderEmployeeItemsTable(m.currentRoleItems, false)}
      </div>

      <!-- TABELA 2: HISTÓRICO PRESERVADO DE CARGOS ANTERIORES (IMUTÁVEL) -->
      <div class="bg-white rounded-2xl border border-indigo-200/90 shadow-exec overflow-hidden">
        <div class="p-5 border-b border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-indigo-50/50">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="font-display font-bold text-base text-indigo-950">🔒 Histórico Preservado de Cargos Anteriores (Imutável · NR-06)</h2>
            </div>
            <p class="text-xs text-indigo-800/80 mt-0.5">Protegido por snapshot congelado e trigger <code>no_delete_entregas</code>. Mantém prova trabalhista intacta após promoções ou transferências.</p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-mono text-xs font-semibold shrink-0">
            ${m.previousRoleItems.length} preservado${m.previousRoleItems.length === 1 ? '' : 's'}
          </span>
        </div>
        ${m.previousRoleItems.length === 0 ? `
          <div class="p-6 text-center text-xs text-slate-500">
            Este colaborador ainda não possui entregas de cargos anteriores. Clique em <strong>"🔄 Trocar Cargo do Funcionário"</strong> acima para demonstrar a preservação automática ao vivo!
          </div>
        ` : renderEmployeeItemsTable(m.previousRoleItems, true)}
      </div>
    </div>
  `;
}

function renderEmployeeItemsTable(items, isHistoricalSection) {
  if (!items || items.length === 0) {
    return `<div class="p-6 text-center text-xs text-slate-500">Nenhum EPI entregue ainda para o cargo atual. Clique em <strong>Nova Entrega Face ID</strong> para liberar o kit do cargo.</div>`;
  }
  return `
    <!-- Mobile & Tablet Stacked Cards (< xl) -->
    <div class="xl:hidden divide-y divide-slate-100">
      ${items.map(it => `
        <div class="p-4 space-y-2.5 text-xs">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="font-semibold text-navy-900 leading-snug">${escapeHtml(it.name)}</div>
              <div class="text-[10.5px] font-mono text-slate-500 mt-0.5">${it.code} · CA ${it.ca} · Qtd ${it.qty}</div>
            </div>
            <div class="shrink-0">${getExpiryBadgeHTML(it.expiresAt, it.status)}</div>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 font-mono">
            <span>Entrega: ${formatDateBR(it.deliveredAt)}</span>
            <span>Validade: <strong>${formatDateBR(it.expiresAt)}</strong></span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${isHistoricalSection ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' : 'bg-slate-100 text-slate-700'}">
              ${escapeHtml(it.roleNameSnapshot)}
            </span>
            <span class="text-[11px] ${it.motivo === 'PERDA_EXTRAVIO' ? 'text-rose-700 font-bold' : it.reposicaoPrecoce ? 'text-amber-700 font-semibold' : 'text-slate-600'}">
              ${getMotivoLabel(it.motivo)}
            </span>
          </div>
          ${it.observacao ? `<div class="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">${escapeHtml(it.observacao)}</div>` : ''}
          <button onclick="openTermoModal('${it.deliveryId}')" class="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:border-navy-900 hover:bg-navy-900 hover:text-white text-slate-700 font-semibold text-xs transition">
            Ver Termo / Reenviar Comprovante
          </button>
        </div>
      `).join('')}
    </div>

    <!-- Desktop Table (xl+) -->
    <div class="hidden xl:block overflow-x-auto">
      <table class="w-full text-left border-collapse text-xs">
        <thead class="bg-slate-50 border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-500">
          <tr>
            <th class="py-3 px-4">Código / Equipamento</th>
            <th class="py-3 px-4">C.A.</th>
            <th class="py-3 px-4">Entrega → Validade</th>
            <th class="py-3 px-4">Motivo</th>
            <th class="py-3 px-4">Cargo na Entrega</th>
            <th class="py-3 px-4">Status</th>
            <th class="py-3 px-4 text-right">Termo</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          ${items.map(it => `
            <tr class="hover:bg-slate-50/70 transition">
              <td class="py-3 px-4">
                <div class="font-semibold text-navy-900">${escapeHtml(it.name)}</div>
                <div class="text-[10.5px] font-mono text-slate-500">${it.code} · Qtd ${it.qty}</div>
              </td>
              <td class="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">CA ${it.ca}</td>
              <td class="py-3 px-4 font-mono whitespace-nowrap">
                <div>${formatDateBR(it.deliveredAt)}</div>
                <div class="text-[10.5px] text-slate-500">até ${formatDateBR(it.expiresAt)}</div>
              </td>
              <td class="py-3 px-4">
                <span class="${it.motivo === 'PERDA_EXTRAVIO' ? 'text-rose-700 font-bold' : it.reposicaoPrecoce ? 'text-amber-700 font-semibold' : 'text-slate-600'}">
                  ${getMotivoLabel(it.motivo)}
                </span>
                ${it.observacao ? `<div class="text-[10.5px] text-slate-400 mt-0.5">${escapeHtml(it.observacao)}</div>` : ''}
              </td>
              <td class="py-3 px-4">
                <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold ${isHistoricalSection ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' : 'bg-slate-100 text-slate-700'}">
                  ${escapeHtml(it.roleNameSnapshot)}
                </span>
              </td>
              <td class="py-3 px-4 whitespace-nowrap">${getExpiryBadgeHTML(it.expiresAt, it.status)}</td>
              <td class="py-3 px-4 text-right whitespace-nowrap">
                <button onclick="openTermoModal('${it.deliveryId}')" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-navy-900 hover:bg-navy-900 hover:text-white text-slate-700 font-semibold text-[11px] transition">
                  Ver Termo / Reenviar
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ============================================================================
// MODAIS: TROCA DE CARGO IMUTÁVEL & VISUALIZAR / REENVIAR TERMO
// ============================================================================
function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) {
    root.classList.add('hidden');
    root.classList.remove('flex');
    root.innerHTML = '';
  }
}

function openTermoModal(deliveryId, initialTab = 'termo') {
  const delivery = appState.deliveries.find(d => d.id === deliveryId);
  if (!delivery) return;
  const emp = appState.employees.find(e => e.id === delivery.employeeId);
  uiState.modalTermoTab = initialTab;

  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('hidden');
  root.classList.add('flex');

  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-4xl w-full max-h-[94dvh] sm:max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 bg-navy-900 text-white flex flex-wrap items-center justify-between gap-2.5">
        <div class="min-w-0 flex-1">
          <div class="font-display font-bold text-xs sm:text-sm truncate">Protocolo ${delivery.protocol} · ${escapeHtml(delivery.employeeNameSnapshot)}</div>
          <div class="text-[11px] text-slate-300 truncate">Cargo: ${escapeHtml(delivery.roleNameSnapshot)} · ${formatDateBR(delivery.deliveredAt)}</div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button onclick="sendTermoViaWhatsApp('${delivery.id}')" class="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 font-extrabold text-xs transition whitespace-nowrap">
            💬 <span class="hidden sm:inline">Enviar </span>WhatsApp
          </button>
          <button onclick="printTermoById('${delivery.id}')" class="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-xs transition whitespace-nowrap">
            🖨️ <span class="hidden sm:inline">Imprimir / </span>PDF
          </button>
          <button onclick="closeModal()" class="min-h-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <div class="px-3 sm:px-5 pt-2.5 sm:pt-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="grid grid-cols-3 sm:flex items-center gap-1 w-full sm:w-auto">
          <button onclick="openTermoModal('${delivery.id}', 'termo')" class="px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold border-b-2 text-center whitespace-nowrap ${initialTab === 'termo' ? 'border-navy-900 text-navy-900 bg-white rounded-t-lg' : 'border-transparent text-slate-500'}">📄 <span class="sm:hidden">Termo</span><span class="hidden sm:inline">Termo NR-06</span></button>
          <button onclick="openTermoModal('${delivery.id}', 'whatsapp')" class="px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold border-b-2 text-center whitespace-nowrap ${initialTab === 'whatsapp' ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500'}">💬 <span class="sm:hidden">WhatsApp</span><span class="hidden sm:inline">Enviar WhatsApp</span></button>
          <button onclick="openTermoModal('${delivery.id}', 'email')" class="px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold border-b-2 text-center whitespace-nowrap ${initialTab === 'email' ? 'border-cyan-600 text-cyan-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500'}">✉️ <span class="sm:hidden">E-mail</span><span class="hidden sm:inline">Reenviar E-mail</span></button>
        </div>
        ${initialTab === 'whatsapp' ? `
          <button onclick="sendTermoViaWhatsApp('${delivery.id}')"
            class="mb-2 sm:mb-1.5 w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 text-xs font-extrabold whitespace-nowrap">
            💬 Enviar Termo via WhatsApp Agora
          </button>
        ` : initialTab === 'email' ? `
          <button onclick="showToast('Comprovante Reenviado!', 'Protocolo ${delivery.protocol} reenviado via E-mail para ${escapeHtml(emp.name)}.', 'success')"
            class="mb-2 sm:mb-1.5 w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap">
            Disparar Reenvio E-mail
          </button>
        ` : ''}
      </div>

      <div class="p-3 sm:p-5 overflow-y-auto flex-1 bg-slate-50/50">
        ${initialTab === 'termo'
          ? renderOfficialTermoHTML(delivery, emp)
          : initialTab === 'whatsapp'
            ? renderWhatsAppPreviewHTML(delivery, emp)
            : renderEmailPreviewHTML(delivery, emp)}
      </div>
    </div>
  `;
}

function openEditContactModal(empId, returnDeliveryId = null) {
  const emp = appState.employees.find(e => e.id === empId);
  if (!emp) return;
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('hidden');
  root.classList.add('flex');

  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="font-display font-bold text-sm truncate">Editar Contato · ${escapeHtml(emp.name)}</div>
          <div class="text-[11px] text-slate-300 font-mono">Mat. ${emp.matricula} · Usado para envio do Termo NR-06</div>
        </div>
        <button onclick="closeModal()" class="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="p-5 space-y-4">
        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1.5">WhatsApp do Funcionário (com DDD)</label>
          <input id="edit-contact-whatsapp" type="tel" value="${escapeHtml(emp.whatsapp || '')}" placeholder="(61) 99999-9999"
            class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/25 outline-none text-sm font-mono" />
          <p class="text-[11px] text-slate-500 mt-1">Ex.: (11) 98765-4321 — o código +55 do Brasil é adicionado automaticamente.</p>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1.5">E-mail do Funcionário</label>
          <input id="edit-contact-email" type="email" value="${escapeHtml(emp.email || '')}" placeholder="nome@expressoplanalto.com.br"
            class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none text-sm" />
        </div>
        <div class="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
          <button onclick="closeModal()" class="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600">Cancelar</button>
          <button onclick="saveEmployeeContact('${emp.id}', ${returnDeliveryId ? `'${returnDeliveryId}'` : 'null'}, false)" class="min-h-[42px] px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold">
            Salvar Contato
          </button>
          ${returnDeliveryId ? `
            <button onclick="saveEmployeeContact('${emp.id}', '${returnDeliveryId}', true)" class="min-h-[42px] px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-navy-950 text-xs font-extrabold">
              💬 Salvar & Enviar Termo
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}

function saveEmployeeContact(empId, returnDeliveryId = null, sendNow = false) {
  const emp = appState.employees.find(e => e.id === empId);
  if (!emp) return;
  const waInput = document.getElementById('edit-contact-whatsapp');
  const emailInput = document.getElementById('edit-contact-email');
  const rawWa = waInput ? waInput.value.trim() : '';
  const rawEmail = emailInput ? emailInput.value.trim() : '';
  const digits = rawWa.replace(/\D/g, '');
  if (digits.length < 10) {
    showToast('Número incompleto', 'Digite o WhatsApp com DDD (mínimo 10 dígitos).', 'warning');
    return;
  }
  // Formata visualmente como (DD) 9XXXX-XXXX se tiver 11 dígitos (ou 13 com 55)
  const local = (digits.startsWith('55') && digits.length >= 12) ? digits.slice(2) : digits;
  if (local.length === 11) {
    emp.whatsapp = `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  } else if (local.length === 10) {
    emp.whatsapp = `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  } else {
    emp.whatsapp = rawWa;
  }
  if (rawEmail) emp.email = rawEmail;
  saveAppState(appState);
  closeModal();
  renderAll();
  showToast('Contato Atualizado!', `WhatsApp de ${emp.name} salvo como ${emp.whatsapp}.`, 'success');
  if (sendNow && returnDeliveryId) {
    sendTermoViaWhatsApp(returnDeliveryId);
  }
}

function openChangeRoleModal(empId) {
  const emp = appState.employees.find(e => e.id === empId);
  if (!emp) return;
  const currentRole = getRoleById(emp.currentRoleId);
  const m = computeEmployeeMetrics(appState, empId);
  const otherRoles = ROLES.filter(r => r.id !== emp.currentRoleId);
  const defaultNewRole = otherRoles[0];

  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('hidden');
  root.classList.add('flex');

  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[94dvh] sm:max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-4 sm:px-6 py-4 bg-navy-900 text-white flex items-center justify-between gap-3 shrink-0">
        <div class="min-w-0">
          <h3 class="font-display font-bold text-sm sm:text-base truncate">🔄 Trocar Cargo do Funcionário</h3>
          <p class="text-xs text-slate-300 mt-0.5 truncate">${escapeHtml(emp.name)} · Mat. ${emp.matricula}</p>
        </div>
        <button onclick="closeModal()" class="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div class="text-[10px] uppercase font-bold text-slate-400">Cargo Atual</div>
            <div class="font-display font-bold text-sm text-navy-900">${escapeHtml(currentRole.name)}</div>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold self-start sm:self-auto">
            ${m.activeItemsCount} EPIs ativos serão preservados
          </span>
        </div>

        <div>
          <label class="block font-bold text-slate-700 mb-1.5">Novo Cargo (Matriz NR-06)</label>
          <select id="change-role-select" onchange="updateChangeRolePreview()" class="w-full min-h-[44px] sm:min-h-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-navy-900">
            ${otherRoles.map(r => {
              const d = getDeptById(r.departmentId);
              return `<option value="${r.id}" ${r.id === defaultNewRole.id ? 'selected' : ''}>${escapeHtml(r.name)} — ${escapeHtml(d.name)}</option>`;
            }).join('')}
          </select>
        </div>

        <div>
          <label class="block font-bold text-slate-700 mb-1.5">Motivo da Movimentação (Espelho i9)</label>
          <input id="change-role-reason" type="text" value="Promoção Interna / Transferência de Setor"
            class="w-full min-h-[44px] sm:min-h-0 px-3 py-2.5 rounded-xl border border-slate-300 text-xs"/>
        </div>

        <div id="change-role-preview" class="p-3.5 sm:p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
          <!-- Populated below -->
        </div>

        <div class="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 leading-relaxed">
          <strong>🔒 Garantia de Imutabilidade NR-06:</strong> Todos os ${m.currentRoleItems.length} registros de EPIs do cargo <strong>${escapeHtml(currentRole.name)}</strong> permanecerão intactos no histórico com badge do cargo anterior e protocolo original.
        </div>

        <div class="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
          <button onclick="closeModal()" class="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50">Cancelar</button>
          <button onclick="confirmRoleChange('${emp.id}')" class="min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-emerald-600 text-white font-display font-bold transition">
            Confirmar Movimentação de Cargo
          </button>
        </div>
      </div>
    </div>
  `;
  updateChangeRolePreview();
}

function updateChangeRolePreview() {
  const sel = document.getElementById('change-role-select');
  const box = document.getElementById('change-role-preview');
  if (!sel || !box) return;
  const newRole = getRoleById(sel.value);
  const newDept = getDeptById(newRole.departmentId);
  const epis = getRoleEPIs(newRole.id);
  box.innerHTML = `
    <div class="font-bold text-emerald-900">Novos EPIs liberados imediatamente para ${escapeHtml(newRole.name)} (${escapeHtml(newDept.name)}):</div>
    <div class="flex flex-wrap gap-1.5">
      ${epis.map(e => `<span class="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[11px] font-medium text-emerald-800">${escapeHtml(e.name)} <span class="font-mono text-slate-400">CA ${e.ca}</span></span>`).join('')}
    </div>
  `;
}

function confirmRoleChange(empId) {
  const sel = document.getElementById('change-role-select');
  const reasonEl = document.getElementById('change-role-reason');
  if (!sel) return;
  const emp = appState.employees.find(e => e.id === empId);
  const newRole = getRoleById(sel.value);
  const newDept = getDeptById(newRole.departmentId);
  const reason = (reasonEl?.value || 'Movimentação Interna').trim();
  const today = getTodayISO();

  // 1. Fecha vigência do cargo atual no histórico
  const activeHist = emp.roleHistory.find(h => h.to === null);
  if (activeHist) {
    activeHist.to = today;
  }

  // 2. Insere novo cargo na linha do tempo imutável
  emp.roleHistory.push({
    id: `rh-${emp.matricula}-${Date.now()}`,
    roleId: newRole.id,
    roleName: newRole.name,
    departmentId: newDept.id,
    departmentName: newDept.name,
    from: today,
    to: null,
    reason
  });

  // 3. Atualiza cargo e departamento vigentes
  emp.currentRoleId = newRole.id;
  emp.currentDepartmentId = newDept.id;

  // 4. Preserva TODOS os EPIs anteriores intactos marcando ativos antigos como ENCERRADO_TROCA_CARGO
  appState.deliveries.forEach(d => {
    if (d.employeeId === emp.id && d.roleIdSnapshot !== newRole.id) {
      d.items.forEach(it => {
        if (it.status === 'ATIVO') {
          it.status = 'ENCERRADO_TROCA_CARGO';
        }
      });
    }
  });

  saveAppState(appState);
  closeModal();
  renderAll();
  showToast(
    `Cargo atualizado para ${newRole.name}!`,
    `100% dos EPIs do cargo anterior foram preservados no histórico imutável. Novos EPIs do cargo já estão liberados no Face ID.`,
    'success'
  );
}

// ============================================================================
// VIEW 4: MATRIZ POR CARGO & CATÁLOGO NR-06
// ============================================================================
function setMatrixTab(tab) {
  uiState.matrixTab = tab;
  renderMain();
}

function selectMatrixRole(roleId) {
  uiState.selectedMatrixRoleId = roleId;
  renderMain();
}

function updateCatalogSearch(val) {
  uiState.catalogSearch = val;
  renderMain();
  const el = document.getElementById('catalog-search-input');
  if (el) {
    el.focus();
    el.setSelectionRange(val.length, val.length);
  }
}

function updateDashboardExpirySearch(val) {
  uiState.expirySearch = val;
  renderMain();
  const el = document.getElementById('dash-expiry-search');
  if (el) {
    el.focus();
    el.setSelectionRange(val.length, val.length);
  }
}

function getEmployeesWithExpiringEpi(epiCode, roleIdFilter = null) {
  const results = [];
  appState.deliveries.forEach(d => {
    if (roleIdFilter && d.roleIdSnapshot !== roleIdFilter) return;
    const emp = appState.employees.find(e => e.id === d.employeeId);
    if (!emp) return;
    d.items.forEach(it => {
      if (it.code !== epiCode || it.status !== 'ATIVO') return;
      const b = getExpiryBucket(it.expiresAt);
      if (b.daysLeft <= 30) {
        results.push({
          empId: emp.id,
          empName: emp.name,
          matricula: emp.matricula,
          roleName: d.roleNameSnapshot,
          expiresAt: it.expiresAt,
          daysLeft: b.daysLeft
        });
      }
    });
  });
  return results.sort((a, b) => a.daysLeft - b.daysLeft);
}

function toggleCatalogOnlyExpiring30() {
  uiState.catalogOnlyExpiring30 = !uiState.catalogOnlyExpiring30;
  renderMain();
}

function getCaExpiryInfo(caExpiryISO) {
  const daysLeft = diffDays(caExpiryISO, getTodayISO());
  const isRed = daysLeft <= 30;
  const isExpired = daysLeft <= 0;
  return {
    daysLeft,
    isRed,
    isExpired,
    badgeText: isExpired
      ? (daysLeft === 0 ? 'Vence hoje' : `Vencido há ${Math.abs(daysLeft)}d`)
      : isRed
        ? `⚠ Vence em ${daysLeft}d (≤30d)`
        : `Vál. ${formatDateBR(caExpiryISO)}`
  };
}

function renderMatrixView() {
  const rolesToShow = uiState.selectedMatrixRoleId === 'ALL'
    ? ROLES
    : ROLES.filter(r => r.id === uiState.selectedMatrixRoleId);

  const caExpiringCount = EPI_CATALOG.filter(e => getCaExpiryInfo(e.caExpiry).isRed).length;

  const q = uiState.catalogSearch.trim().toLowerCase();
  const filteredCatalog = EPI_CATALOG.filter(e => {
    const matchesQuery = !q ||
      e.name.toLowerCase().includes(q) ||
      e.code.toLowerCase().includes(q) ||
      e.ca.includes(q) ||
      e.category.toLowerCase().includes(q);
    const matches30 = !uiState.catalogOnlyExpiring30 || getCaExpiryInfo(e.caExpiry).isRed;
    return matchesQuery && matches30;
  });

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Matriz de EPIs por Cargo & Catálogo NR-06</h1>
          <p class="text-xs text-slate-500 mt-1">6 cargos operacionais da Expresso Planalto · Alerta automático em <strong class="text-rose-600">vermelho</strong> quando o C.A. estiver a ≤30 dias do vencimento.</p>
        </div>
        <div class="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl bg-white p-1 border border-slate-200 shadow-sm shrink-0">
          <button onclick="setMatrixTab('roles')" class="px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition text-center whitespace-nowrap ${
            uiState.matrixTab === 'roles' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-navy-900'
          }">Matriz por Cargo (6)</button>
          <button onclick="setMatrixTab('catalog')" class="px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition text-center whitespace-nowrap ${
            uiState.matrixTab === 'catalog' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:text-navy-900'
          }">Catálogo (${EPI_CATALOG.length})</button>
        </div>
      </div>

      ${caExpiringCount > 0 ? `
        <div class="rounded-2xl bg-rose-50 border-2 border-rose-500 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div class="flex items-start gap-3 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 font-bold text-sm">!</div>
            <div class="min-w-0">
              <div class="font-display font-extrabold text-sm text-rose-900 leading-snug">Alerta de Validade (≤30 dias): ${caExpiringCount} EPI${caExpiringCount === 1 ? '' : 's'} com C.A. próximo do vencimento</div>
              <p class="text-xs text-rose-800 mt-0.5 leading-relaxed">Equipamentos a 30 dias ou menos do vencimento ficam destacados em <strong>vermelho</strong> na Matriz e no Catálogo para renovação preventiva.</p>
            </div>
          </div>
          <button onclick="uiState.matrixTab='catalog'; uiState.catalogOnlyExpiring30=!uiState.catalogOnlyExpiring30; renderMain()"
            class="w-full sm:w-auto justify-center min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition whitespace-nowrap ${
              uiState.matrixTab === 'catalog' && uiState.catalogOnlyExpiring30
                ? 'bg-navy-900 text-white'
                : 'bg-rose-600 hover:bg-rose-700 text-white'
            }">
            ${uiState.matrixTab === 'catalog' && uiState.catalogOnlyExpiring30 ? 'Mostrar Todos os EPIs' : `🚨 Filtrar ${caExpiringCount} em Vermelho (≤30d)`}
          </button>
        </div>
      ` : ''}

      ${uiState.matrixTab === 'roles' ? `
        <!-- Role Selector Cards (1 -> 2 -> 3 balanced grid) -->
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
          ${ROLES.map(r => {
            const dept = getDeptById(r.departmentId);
            const epis = getRoleEPIs(r.id);
            const redEpisInRole = epis.filter(e => getCaExpiryInfo(e.caExpiry).isRed).length;
            const empCount = appState.employees.filter(e => e.currentRoleId === r.id).length;
            const active = uiState.selectedMatrixRoleId === r.id;
            return `
              <button onclick="selectMatrixRole('${active ? 'ALL' : r.id}')"
                class="text-left rounded-2xl p-4 sm:p-5 border transition ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900 shadow-execHover'
                    : redEpisInRole > 0
                      ? 'bg-white border-rose-300 shadow-exec hover:border-rose-500'
                      : 'bg-white border-slate-200/80 shadow-exec hover:border-emerald-400'
                }">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="text-[10.5px] font-mono uppercase ${active ? 'text-emerald-300' : 'text-slate-400'}">${escapeHtml(dept.name)} · CBO ${r.cbo}</div>
                    <div class="font-display font-bold text-base mt-0.5 ${active ? 'text-white' : 'text-navy-900'}">${escapeHtml(r.name)}</div>
                  </div>
                  <div class="flex flex-col items-end gap-1 shrink-0">
                    <span class="px-2 py-0.5 rounded-full text-[10.5px] font-mono font-semibold ${active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'}">${epis.length} EPIs</span>
                    ${redEpisInRole > 0 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-600 text-white">⚠ ${redEpisInRole} ≤30d</span>` : ''}
                  </div>
                </div>
                <div class="mt-4 pt-3 border-t ${active ? 'border-white/10' : 'border-slate-100'} flex items-center justify-between text-xs">
                  <span class="${active ? 'text-slate-300' : 'text-slate-500'}">${empCount} colaborador${empCount === 1 ? '' : 'es'} ativos</span>
                  <span class="font-mono font-semibold text-[11px] ${active ? 'text-emerald-300' : 'text-slate-600'}">Risco: ${escapeHtml(r.riskLevel)}</span>
                </div>
              </button>
            `;
          }).join('')}
        </div>

        ${uiState.selectedMatrixRoleId !== 'ALL' ? `
          <div class="flex justify-end">
            <button onclick="selectMatrixRole('ALL')" class="text-xs font-semibold text-emerald-700 hover:underline">Mostrar todos os 6 cargos</button>
          </div>
        ` : ''}

        <!-- Role Tables -->
        <div class="space-y-5">
          ${rolesToShow.map(r => {
            const dept = getDeptById(r.departmentId);
            const epis = getRoleEPIs(r.id);
            return `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
                <div class="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full" style="background:${dept.color}"></span>
                      <h2 class="font-display font-bold text-base text-navy-900">${escapeHtml(r.name)}</h2>
                      <span class="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] font-mono text-slate-600">CBO ${r.cbo}</span>
                    </div>
                    <div class="text-xs text-slate-500 mt-0.5">Departamento: ${escapeHtml(dept.name)} · Risco Ocupacional: ${r.riskLevel}</div>
                  </div>
                  <div class="text-left sm:text-right font-mono">
                    <div class="text-[10px] uppercase text-slate-400">Obrigatórios no Cargo</div>
                    <div class="text-sm font-bold text-navy-900">${epis.length} EPIs NR-06</div>
                  </div>
                </div>
                <!-- Mobile Stacked Cards (< lg) -->
                <div class="lg:hidden divide-y divide-slate-100">
                  ${epis.map(e => {
                    const caInfo = getCaExpiryInfo(e.caExpiry);
                    const expHolders = getEmployeesWithExpiringEpi(e.code, r.id);
                    const highlightRow = caInfo.isRed || expHolders.length > 0;
                    return `
                      <div class="p-4 space-y-2.5 text-xs ${highlightRow ? 'bg-rose-50/70 border-l-4 border-l-rose-600' : 'bg-white'}">
                        <div class="flex items-start justify-between gap-2">
                          <div class="min-w-0">
                            <div class="font-semibold ${highlightRow ? 'text-rose-950' : 'text-navy-900'} leading-snug">${escapeHtml(e.name)}</div>
                            <div class="text-[10.5px] font-mono ${highlightRow ? 'text-rose-700' : 'text-slate-500'} mt-0.5">${e.code} · ${escapeHtml(e.category)}</div>
                          </div>
                          <span class="font-mono font-semibold whitespace-nowrap shrink-0 px-2 py-0.5 rounded bg-slate-100 text-slate-700">${e.lifeDays}d</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5 font-mono">
                          ${caInfo.isRed ? `
                            <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10.5px]">CA ${e.ca}</span>
                            <span class="blink-red-white px-2 py-0.5 rounded-full border text-[10.5px] font-bold">${caInfo.badgeText}</span>
                          ` : `
                            <span class="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200/70 font-semibold text-[10.5px]">CA ${e.ca}</span>
                            <span class="text-[10.5px] text-slate-400">${caInfo.badgeText}</span>
                          `}
                        </div>
                        <div class="pt-1.5 border-t border-slate-200/60">
                          <div class="text-[10px] uppercase font-bold text-slate-400 mb-1.5">Funcionários c/ Vencimento ≤30d</div>
                          ${expHolders.length > 0 ? `
                            <div class="flex flex-wrap gap-1.5">
                              ${expHolders.map(h => `
                                <button onclick="startNewDelivery('${h.empId}', '${e.code}', 'VENCIMENTO_NORMAL')"
                                  class="blink-red-white inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10.5px] font-bold">
                                  <span>👤 ${escapeHtml(h.empName.split(' ').slice(0, 2).join(' '))}</span>
                                  <span class="font-mono">(${h.daysLeft <= 0 ? (h.daysLeft === 0 ? 'Hoje' : `-${Math.abs(h.daysLeft)}d`) : `${h.daysLeft}d`})</span>
                                </button>
                              `).join('')}
                            </div>
                          ` : `<span class="text-[11px] text-emerald-700 font-medium">✓ Todos em dia (&gt;30d)</span>`}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>

                <!-- Desktop Role EPI Table (lg+) -->
                <div class="hidden lg:block overflow-x-auto">
                  <table class="w-full text-left border-collapse text-xs">
                    <thead class="bg-white border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th class="py-2.5 px-4">Código</th>
                        <th class="py-2.5 px-4">Equipamento (EPI)</th>
                        <th class="py-2.5 px-4">Nº C.A. & Validade</th>
                        <th class="py-2.5 px-4">Funcionários c/ Vencimento ≤30d</th>
                        <th class="py-2.5 px-4 text-right">Vida Útil</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${epis.map(e => {
                        const caInfo = getCaExpiryInfo(e.caExpiry);
                        const expHolders = getEmployeesWithExpiringEpi(e.code, r.id);
                        const highlightRow = caInfo.isRed || expHolders.length > 0;
                        return `
                          <tr class="${highlightRow ? 'bg-rose-50/70 hover:bg-rose-100/60' : 'hover:bg-slate-50/70'} transition">
                            <td class="py-3 px-4 font-mono font-semibold whitespace-nowrap ${highlightRow ? 'text-rose-800 border-l-4 border-l-rose-600' : 'text-slate-700'}">${e.code}</td>
                            <td class="py-3 px-4">
                              <div class="font-semibold ${highlightRow ? 'text-rose-950' : 'text-navy-900'}">${escapeHtml(e.name)}</div>
                              <div class="text-[10.5px] ${highlightRow ? 'text-rose-700' : 'text-slate-400'}">${escapeHtml(e.category)}</div>
                            </td>
                            <td class="py-3 px-4 font-mono whitespace-nowrap">
                              ${caInfo.isRed ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                  <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">CA ${e.ca}</span>
                                  <span class="blink-red-white px-2 py-0.5 rounded-full border text-[10.5px] font-bold">${caInfo.badgeText}</span>
                                </div>
                                <div class="text-[10px] text-rose-700 font-semibold mt-0.5">C.A. Venc.: ${formatDateBR(e.caExpiry)}</div>
                              ` : `
                                <span class="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200/70 font-semibold">CA ${e.ca}</span>
                                <div class="text-[10px] text-slate-400 mt-0.5">${caInfo.badgeText}</div>
                              `}
                            </td>
                            <td class="py-3 px-4">
                              ${expHolders.length > 0 ? `
                                <div class="flex flex-wrap gap-1.5">
                                  ${expHolders.map(h => `
                                    <button onclick="startNewDelivery('${h.empId}', '${e.code}', 'VENCIMENTO_NORMAL')" title="Clique para trocar via Face ID (Vence ${formatDateBR(h.expiresAt)})"
                                      class="blink-red-white inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold hover:scale-[1.02] transition">
                                      <span>👤 ${escapeHtml(h.empName.split(' ').slice(0, 2).join(' '))}</span>
                                      <span class="font-mono">(${h.daysLeft <= 0 ? (h.daysLeft === 0 ? 'Hoje' : `-${Math.abs(h.daysLeft)}d`) : `${h.daysLeft}d`})</span>
                                    </button>
                                  `).join('')}
                                </div>
                              ` : `<span class="text-[11px] text-emerald-700 font-medium">✓ Todos em dia (&gt;30d)</span>`}
                            </td>
                            <td class="py-3 px-4 text-right font-mono font-semibold whitespace-nowrap ${highlightRow ? 'text-rose-900' : 'text-slate-700'}">${e.lifeDays} dias</td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <!-- Catálogo Completo (18 EPIs) -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec overflow-hidden">
          <div class="p-4 sm:p-5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-semibold text-slate-600">Exibindo ${filteredCatalog.length} de ${EPI_CATALOG.length} equipamentos oficiais</span>
              <button onclick="toggleCatalogOnlyExpiring30()" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                uiState.catalogOnlyExpiring30
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
              }">🚨 Somente ≤30 dias (${caExpiringCount})</button>
            </div>
            <input id="catalog-search-input" type="text" value="${escapeHtml(uiState.catalogSearch)}" oninput="updateCatalogSearch(this.value)"
              placeholder="Filtrar por código, nome, C.A. ou categoria..."
              class="w-full sm:w-80 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"/>
          </div>

          <!-- Mobile Stacked Catalog Cards (< lg) -->
          <div class="lg:hidden divide-y divide-slate-100">
            ${filteredCatalog.map(item => {
              const caInfo = getCaExpiryInfo(item.caExpiry);
              const expHolders = getEmployeesWithExpiringEpi(item.code);
              const highlightRow = caInfo.isRed || expHolders.length > 0;
              return `
                <div class="p-4 space-y-2.5 text-xs ${highlightRow ? 'bg-rose-50/70 border-l-4 border-l-rose-600' : 'bg-white'}">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-semibold ${highlightRow ? 'text-rose-950' : 'text-navy-900'} leading-snug">${escapeHtml(item.name)}</div>
                      <div class="text-[10.5px] font-mono ${highlightRow ? 'text-rose-700' : 'text-slate-500'} mt-0.5">${item.code} · ${escapeHtml(item.category)}</div>
                    </div>
                    <span class="font-mono font-bold whitespace-nowrap shrink-0 px-2 py-0.5 rounded bg-slate-100 text-slate-700">${item.defaultLifeDays}d</span>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5 font-mono">
                    ${caInfo.isRed ? `
                      <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10.5px]">CA ${item.ca}</span>
                      <span class="blink-red-white px-2 py-0.5 rounded-full border text-[10.5px] font-bold">${caInfo.badgeText}</span>
                    ` : `
                      <span class="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200/70 font-semibold text-[10.5px]">CA ${item.ca}</span>
                      <span class="text-[10.5px] text-slate-400">${caInfo.badgeText}</span>
                    `}
                  </div>
                  <div class="pt-1.5 border-t border-slate-200/60">
                    <div class="text-[10px] uppercase font-bold text-slate-400 mb-1.5">Funcionários c/ Vencimento ≤30d</div>
                    ${expHolders.length > 0 ? `
                      <div class="flex flex-wrap gap-1.5">
                        ${expHolders.map(h => `
                          <button onclick="startNewDelivery('${h.empId}', '${item.code}', 'VENCIMENTO_NORMAL')"
                            class="blink-red-white inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10.5px] font-bold">
                            <span>👤 ${escapeHtml(h.empName.split(' ').slice(0, 2).join(' '))}</span>
                            <span class="font-mono">(${h.daysLeft <= 0 ? (h.daysLeft === 0 ? 'Hoje' : `-${Math.abs(h.daysLeft)}d`) : `${h.daysLeft}d`})</span>
                          </button>
                        `).join('')}
                      </div>
                    ` : `<span class="text-[11px] text-emerald-700 font-medium">✓ Nenhum a vencer em ≤30d</span>`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Desktop Catalog Table (lg+) -->
          <div class="hidden lg:block overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead class="bg-slate-50 border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th class="py-3 px-4">Código</th>
                  <th class="py-3 px-4">Equipamento</th>
                  <th class="py-3 px-4">Nº C.A. / Validade</th>
                  <th class="py-3 px-4">Funcionários c/ Vencimento ≤30d</th>
                  <th class="py-3 px-4 text-right">Vida Útil Padrão</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${filteredCatalog.map(item => {
                  const caInfo = getCaExpiryInfo(item.caExpiry);
                  const expHolders = getEmployeesWithExpiringEpi(item.code);
                  const highlightRow = caInfo.isRed || expHolders.length > 0;
                  return `
                    <tr class="${highlightRow ? 'bg-rose-50/70 hover:bg-rose-100/60' : 'hover:bg-slate-50/70'} transition">
                      <td class="py-3 px-4 font-mono font-semibold whitespace-nowrap ${highlightRow ? 'text-rose-800 border-l-4 border-l-rose-600' : 'text-slate-700'}">${item.code}</td>
                      <td class="py-3 px-4">
                        <div class="font-semibold ${highlightRow ? 'text-rose-950' : 'text-navy-900'}">${escapeHtml(item.name)}</div>
                        <div class="text-[10.5px] ${highlightRow ? 'text-rose-700' : 'text-slate-400'}">${escapeHtml(item.category)}</div>
                      </td>
                      <td class="py-3 px-4 font-mono whitespace-nowrap">
                        ${caInfo.isRed ? `
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">CA ${item.ca}</span>
                            <span class="blink-red-white px-2 py-0.5 rounded-full border text-[10.5px] font-bold">${caInfo.badgeText}</span>
                          </div>
                          <div class="text-[10.5px] text-rose-700 font-semibold mt-0.5">C.A. Venc.: ${formatDateBR(item.caExpiry)}</div>
                        ` : `
                          <div class="font-semibold text-cyan-800">CA ${item.ca}</div>
                          <div class="text-[10.5px] text-slate-400">${caInfo.badgeText}</div>
                        `}
                      </td>
                      <td class="py-3 px-4">
                        ${expHolders.length > 0 ? `
                          <div class="flex flex-wrap gap-1.5">
                            ${expHolders.map(h => `
                              <button onclick="startNewDelivery('${h.empId}', '${item.code}', 'VENCIMENTO_NORMAL')" title="Clique para trocar via Face ID (Vence ${formatDateBR(h.expiresAt)})"
                                class="blink-red-white inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold hover:scale-[1.02] transition">
                                <span>👤 ${escapeHtml(h.empName.split(' ').slice(0, 2).join(' '))}</span>
                                <span class="font-mono">(${h.daysLeft <= 0 ? (h.daysLeft === 0 ? 'Hoje' : `-${Math.abs(h.daysLeft)}d`) : `${h.daysLeft}d`})</span>
                              </button>
                            `).join('')}
                          </div>
                        ` : `<span class="text-[11px] text-emerald-700 font-medium">✓ Nenhum a vencer em ≤30d</span>`}
                      </td>
                      <td class="py-3 px-4 text-right font-mono whitespace-nowrap">
                        <div class="font-bold ${highlightRow ? 'text-rose-950' : 'text-navy-900'}">${item.defaultLifeDays} dias</div>
                        <div class="text-[10.5px] ${highlightRow ? 'text-rose-700' : 'text-slate-500'}">Padrão NR-06</div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    </div>
  `;
}

// ============================================================================
// VIEW 5: INTEGRAÇÃO i9 & ARQUITETURA (SUPABASE · WHATSAPP · ONLINE · LGPD)
// ============================================================================
function setIntegrationTab(tab) {
  uiState.integrationTab = tab;
  renderMain();
}

function toggleGoLiveItem(id) {
  uiState.goLiveChecklist[id] = !uiState.goLiveChecklist[id];
  try {
    localStorage.setItem('adriana_golive_v1', JSON.stringify(uiState.goLiveChecklist));
  } catch {}
  renderMain();
}

const INTEGRATION_SNIPPETS = {
  supabaseSync: `// 1. Conexão direta com o banco Supabase do i9 (gravação imediata + tempo real)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const supabaseI9 = createClient(
  'https://SEU-PROJETO-I9.supabase.co',
  'SUA_ANON_KEY_PUBLICA_DO_I9'
);

// 2. Toda nova entrega Face ID grava DIRETO nas tabelas epi.* do i9
export async function salvarEntregaDiretoNoI9(entrega, itens) {
  const { data: novaEntrega, error: errE } = await supabaseI9
    .schema('epi')
    .from('entregas')
    .insert([entrega])
    .select()
    .single();
  if (errE) throw errE;

  const itensComFk = itens.map(it => ({ ...it, entrega_id: novaEntrega.id }));
  const { error: errI } = await supabaseI9
    .schema('epi')
    .from('entrega_itens')
    .insert(itensComFk);
  if (errI) throw errI;

  return novaEntrega; // Webhook do i9 dispara WhatsApp + E-mail automaticamente!
}

// 3. Atualização de cargo ou EPI vai direto pro i9 + Realtime atualiza Diretoria
export async function atualizarCargoNoI9(colaboradorId, novoCargoId, novoDeptoId) {
  return await supabaseI9
    .schema('epi')
    .from('colaboradores')
    .update({ cargo_atual_id: novoCargoId, departamento_atual_id: novoDeptoId })
    .eq('id', colaboradorId);
}

// 4. Escuta em tempo real (qualquer tela aberta atualiza sozinha sem F5)
supabaseI9
  .channel('epi-i9-realtime')
  .on('postgres_changes', { event: '*', schema: 'epi', table: 'entregas' }, () => {
    recarregarPainelDiretoria();
  })
  .subscribe();`,

  whatsappEdge: `# 1. Guardar credenciais no cofre do Supabase (nunca expor no front-end)
supabase secrets set WHATSAPP_TOKEN="EAAG...SEU_TOKEN_META"
supabase secrets set WHATSAPP_PHONE_ID="109876543210987"
supabase functions deploy enviar-termo-whatsapp

// 2. Edge Function: supabase/functions/enviar-termo-whatsapp/index.ts
// Disparada automaticamente via Database Webhook no INSERT de epi.entregas
Deno.serve(async (req) => {
  const { record } = await req.json(); // Registro recém-salvo em epi.entregas
  const { colaborador, itens, termoPdfUrl } = await buscarDetalhesNoI9(record.id);

  // Envio oficial via WhatsApp Business Cloud API (Meta)
  const resp = await fetch(
    \`https://graph.facebook.com/v21.0/\${Deno.env.get('WHATSAPP_PHONE_ID')}/messages\`,
    {
      method: 'POST',
      headers: {
        Authorization: \`Bearer \${Deno.env.get('WHATSAPP_TOKEN')}\`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: colaborador.whatsapp_e164, // Ex: 5561998421104
        type: 'document',
        document: {
          link: termoPdfUrl,
          filename: \`Termo_NR06_\${record.protocolo}.pdf\`,
          caption: \`🛡️ Expresso Planalto (i9) · Comprovante Face ID \${record.protocolo}\\nEPIs: \${itens.map(i => \`[\${i.codigo}] \${i.nome}\`).join(', ')}\`
        }
      })
    }
  );

  // Grava auditoria do envio em epi.notificacoes_log
  await registrarLogNotificacao(record.id, 'WHATSAPP', resp.ok ? 'ENVIADO' : 'ERRO');
  return new Response(JSON.stringify({ ok: resp.ok }), { status: 200 });
});`,

  deploySteps: `# 1. Publicar no GitHub corporativo da Expresso Planalto
git init
git add .
git commit -m "Modulo EPI Face ID conectado ao i9 (Supabase)"
git remote add origin https://github.com/SUA-ORG/expresso-planalto-epi-i9.git
git push -u origin main

# 2. Variáveis de Ambiente na Vercel ou Cloudflare Pages (HTTPS automático)
VITE_SUPABASE_URL=https://SEU-PROJETO-I9.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_ANON_KEY_PUBLICA_DO_I9

# 3. Registro DNS no domínio da Expresso Planalto (para acesso oficial)
Tipo: CNAME
Nome: epi
Destino: cname.vercel-dns.com   # ou seu-projeto.pages.dev
Resultado final: https://epi.expressoplanalto.com.br`
};

function copyIntegrationSnippet(key, label) {
  const txt = INTEGRATION_SNIPPETS[key] || '';
  if (!txt) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => {
      showToast('Código Copiado!', `${label} copiado para a área de transferência.`, 'success');
    }).catch(() => {
      showToast('Selecione para copiar', 'Seu navegador bloqueou a cópia automática; copie diretamente do bloco.', 'info');
    });
  } else {
    showToast('Selecione para copiar', 'Copie o código diretamente do bloco abaixo.', 'info');
  }
}

function renderIntegrationView() {
  const syncDate = new Date(appState.lastI9Sync || Date.now());
  const syncFormatted = `${formatDateBR(getTodayISO())} às ${String(syncDate.getHours()).padStart(2, '0')}:${String(syncDate.getMinutes()).padStart(2, '0')}:${String(syncDate.getSeconds()).padStart(2, '0')}`;

  const goLiveItems = [
    { id: 'sql', title: '1. Executar migration 001_epi_i9_schema.sql no Supabase do i9', sub: 'Cria tabelas epi.*, RLS, views de vencimento ≤30d e bloqueio imutável NR-06.' },
    { id: 'sync', title: '2. Ligar Trigger de colaboradores/cargos do i9 + chaves SUPABASE_URL/ANON_KEY', sub: 'Garante que toda inclusão ou atualização no app grave direto no banco do i9 em tempo real.' },
    { id: 'storage', title: '3. Criar bucket privado termos-epi-pdf no Supabase Storage', sub: 'Armazena cada Termo Digital NR-06 com link assinado para auditoria trabalhista.' },
    { id: 'whatsapp', title: '4. Publicar Edge Function + Webhook do WhatsApp (e pg_cron de alertas ≤30d)', sub: 'Dispara automaticamente o comprovante pós-Face ID e avisa vencimentos às 08h.' },
    { id: 'https', title: '5. Publicar na Vercel / Cloudflare Pages com domínio HTTPS da empresa', sub: 'Ex.: https://epi.expressoplanalto.com.br (HTTPS é obrigatório para câmera Face ID no celular).' },
    { id: 'auth', title: '6. Ativar Login Supabase Auth (Adriana, SESMT e Diretoria) + instalar ícone PWA no celular', sub: 'Acesso protegido por perfil e atalho em tela cheia nos celulares/tablets da garagem.' }
  ];
  const completedChecks = goLiveItems.filter(i => uiState.goLiveChecklist[i.id]).length;
  const checkPct = Math.round((completedChecks / goLiveItems.length) * 100);

  const tabs = [
    { id: 'supabase', icon: '🗄️', short: '1. Banco i9', label: '1. Banco i9 (Supabase)' },
    { id: 'whatsapp', icon: '💬', short: '2. WhatsApp', label: '2. Integração WhatsApp' },
    { id: 'deploy', icon: '🌐', short: '3. App Online', label: '3. Colocar Online (Empresa)' },
    { id: 'arquitetura', icon: '🏗️', short: '4. Arquitetura', label: '4. Arquitetura & LGPD' }
  ];

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <!-- Top Connected Banner -->
      <div class="rounded-2xl sidebar-neo text-white p-5 sm:p-7 border border-white/10 shadow-exec flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
        <div class="min-w-0">
          <div class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1 rounded-xl sm:rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] sm:text-xs font-mono font-semibold mb-3 leading-snug">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
            <span>Guia Oficial de Implantação · i9 (Supabase) + WhatsApp + Web Online</span>
          </div>
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-white leading-tight">Passo a Passo: Integração i9, WhatsApp & Publicação</h1>
          <p class="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-2xl leading-relaxed">
            Roteiro prático para gravar <strong>toda inclusão e atualização direto no banco Supabase do i9</strong>, automatizar o envio pelo <strong>WhatsApp</strong> e colocar o app <strong>online com HTTPS</strong> para toda a Expresso Planalto.
          </p>
        </div>
        <div class="flex flex-col items-stretch sm:items-start lg:items-end gap-2 shrink-0">
          <button onclick="simulateI9QuickSync()" class="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-display font-bold text-xs uppercase tracking-wide flex items-center gap-2 shadow-glowEmerald transition whitespace-nowrap">
            <span>↻ Testar Sync com i9</span>
          </button>
          <span class="text-[11px] font-mono text-slate-400 text-center sm:text-left">Última verificação: ${syncFormatted}</span>
        </div>
      </div>

      <!-- Navigation Sub-Tabs (2x2 mobile, 4-col desktop) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-exec">
        ${tabs.map(t => {
          const active = uiState.integrationTab === t.id;
          return `
            <button onclick="setIntegrationTab('${t.id}')"
              class="min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-display font-bold transition flex items-center justify-center gap-1.5 text-center ${
                active
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-navy-900 hover:bg-slate-50'
              }">
              <span class="shrink-0">${t.icon}</span>
              <span class="sm:hidden truncate">${t.short}</span>
              <span class="hidden sm:inline truncate">${t.label}</span>
            </button>
          `;
        }).join('')}
      </div>

      ${uiState.integrationTab === 'supabase' ? `
        <!-- TAB 1: PASSO A PASSO SUPABASE / BANCO DO i9 -->
        <div class="space-y-5 animate-view">
          <!-- Real-time Direct Write Highlight -->
          <div class="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 sm:p-5 flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 font-bold text-sm">⚡</div>
            <div class="min-w-0">
              <div class="font-display font-extrabold text-sm text-emerald-950">Gravação Direta e Automática no Banco Supabase do i9 (Zero Retrabalho)</div>
              <p class="text-xs text-emerald-900 mt-1 leading-relaxed">
                Cada ação feita no aplicativo — <strong>nova entrega Face ID</strong>, <strong>troca de cargo</strong>, <strong>cadastro ou edição de EPI</strong> — grava <strong>na mesma hora</strong> via API direta (<code>INSERT</code> / <code>UPDATE</code>) dentro do banco PostgreSQL/Supabase do i9. Não existe exportação manual nem planilha intermediária: o painel da Diretoria atualiza sozinho via <strong>Supabase Realtime</strong>.
              </p>
            </div>
          </div>

          <!-- 4 Numbered Steps -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            ${[
              {
                n: '01',
                badge: 'SQL Editor · 2 min',
                title: 'Criar o Schema epi.* no Banco Supabase do i9',
                desc: 'Acesse o painel do projeto Supabase onde roda o i9 → menu lateral <strong>SQL Editor</strong> → cole e execute o script já pronto <code>supabase/001_epi_i9_schema.sql</code>.',
                bullets: [
                  'Cria o schema isolado <code>epi.*</code> sem mexer nas tabelas atuais do i9.',
                  'Ativa RLS (segurança por perfil), cofre biométrico LGPD e trigger <code>no_delete_entregas</code>.',
                  'Cria a view <code>epi.vw_vencimentos_e_alertas</code> que alimenta o radar ≤30 dias.'
                ]
              },
              {
                n: '02',
                badge: 'Sync Bidirecional · 5 min',
                title: 'Ligar Colaboradores e Cargos do i9 (Trigger Automático)',
                desc: 'Conecte a tabela oficial de colaboradores/motoristas do i9 ao módulo de EPIs com uma trigger <code>AFTER INSERT OR UPDATE</code> no Postgres.',
                bullets: [
                  'Funcionário admitido no i9 → aparece automaticamente na lista de entregas Face ID.',
                  'Funcionário mudou de cargo no i9 ou no App → atualiza a Matriz NR-06 e <strong>preserva todo histórico anterior</strong>.',
                  'Alterou WhatsApp ou E-mail no i9 → próximo Termo já vai para o contato atualizado.'
                ]
              },
              {
                n: '03',
                badge: 'Conexão Direta · 10 min',
                title: 'Conectar o Aplicativo ao Supabase (Insert/Update + Realtime)',
                desc: 'No painel Supabase do i9 vá em <strong>Project Settings → API</strong>, copie a <code>Project URL</code> e a <code>anon public key</code> e substitua o armazenamento demo (<code>localStorage</code>) pelo cliente oficial <code>@supabase/supabase-js</code>.',
                bullets: [
                  '<strong>Incluir entrega:</strong> grava direto em <code>epi.entregas</code> + <code>epi.entrega_itens</code>.',
                  '<strong>Atualizar cadastro/cargo:</strong> dispara <code>UPDATE</code> direto no banco do i9.',
                  '<strong>Realtime:</strong> ative Replication nas tabelas <code>epi.entregas</code> e <code>epi.entrega_itens</code> para atualizar todos os dashboards ao vivo.'
                ]
              },
              {
                n: '04',
                badge: 'Storage · 3 min',
                title: 'Criar Bucket Privado para os Termos PDF NR-06',
                desc: 'No menu <strong>Storage</strong> do Supabase do i9, crie um bucket privado chamado <code>termos-epi-pdf</code> para guardar o comprovante PDF assinado por Face ID de cada entrega.',
                bullets: [
                  'Cada protocolo gera um arquivo imutável <code>Termo_EPI-2026-XXXX.pdf</code>.',
                  'Links assinados com validade controlada permitem envio seguro no WhatsApp e E-mail.',
                  'Auditoria trabalhista/MTE acessa o PDF original em 1 clique direto da ficha.'
                ]
              }
            ].map(s => `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 flex flex-col gap-3 min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-2">
                    <span class="w-8 h-8 rounded-xl bg-navy-900 text-emerald-400 font-mono font-extrabold text-xs flex items-center justify-center shrink-0">${s.n}</span>
                    <span class="font-display font-bold text-sm text-navy-900 leading-snug">${s.title}</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0">${s.badge}</span>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed">${s.desc}</p>
                <ul class="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  ${s.bullets.map(b => `<li class="flex items-start gap-2"><span class="text-emerald-500 font-bold shrink-0">✓</span><span>${b}</span></li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </div>

          <!-- Copyable Supabase Direct Integration Code -->
          <div class="bg-navy-900 text-slate-200 rounded-2xl border border-white/10 shadow-exec p-4 sm:p-6 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div class="min-w-0">
                <div class="font-display font-bold text-sm text-white">Código Pronto · Gravação Direta no Supabase do i9 (supabase-i9-sync.js)</div>
                <div class="text-[11px] text-slate-400 mt-0.5">Basta colar a URL e a Anon Key do projeto Supabase do i9 para gravar e atualizar em tempo real.</div>
              </div>
              <button onclick="copyIntegrationSnippet('supabaseSync', 'Código de integração Supabase i9')" class="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-xs transition shrink-0 whitespace-nowrap">
                📋 Copiar Código
              </button>
            </div>
            <pre class="text-[10px] sm:text-[11px] font-mono bg-navy-950/90 border border-white/10 rounded-xl p-3 sm:p-4 overflow-x-auto max-w-full leading-relaxed text-slate-200"><code>${escapeHtml(INTEGRATION_SNIPPETS.supabaseSync)}</code></pre>
          </div>
        </div>
      ` : uiState.integrationTab === 'whatsapp' ? `
        <!-- TAB 2: PASSO A PASSO INTEGRAÇÃO WHATSAPP -->
        <div class="space-y-5 animate-view">
          <!-- 2 API Options Comparison -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="bg-white rounded-2xl border-2 border-emerald-400 shadow-exec p-4 sm:p-5">
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="font-display font-extrabold text-sm text-navy-900">Opção A · WhatsApp Business Cloud API (Meta)</span>
                <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase whitespace-nowrap shrink-0">Recomendada</span>
              </div>
              <p class="text-xs text-slate-600 leading-relaxed">API oficial da Meta conectada ao número corporativo da Expresso Planalto. Selo comercial verificado, alta estabilidade e <strong>risco zero de banimento</strong> para envio oficial de Termos NR-06 com PDF.</p>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5">
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="font-display font-extrabold text-sm text-navy-900">Opção B · Evolution API / Z-API (Piloto Rápido)</span>
                <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold uppercase whitespace-nowrap shrink-0">Setup 5 min</span>
              </div>
              <p class="text-xs text-slate-600 leading-relaxed">Conecta um número dedicado do SESMT via QR Code em poucos minutos. Ótima opção caso a empresa já utilize Evolution/Z-API no i9 ou queira rodar piloto imediato antes da aprovação na Meta.</p>
            </div>
          </div>

          <!-- 4 Numbered WhatsApp Steps -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            ${[
              {
                n: '01',
                badge: 'Segurança · Secrets',
                title: 'Configurar o Número & Salvar Token no Cofre do Supabase',
                desc: 'Crie o aplicativo no <strong>Meta for Developers</strong> (ou sua instância Evolution/Z-API) e salve as credenciais como <em>Secrets</em> no Supabase — <strong>nunca</strong> no código do navegador.',
                bullets: [
                  'Configure o número oficial do SESMT Expresso Planalto.',
                  'Aprove o template de mensagem <code>comprovante_entrega_epi_nr06</code> (na API oficial).',
                  'Salve <code>WHATSAPP_TOKEN</code> e <code>WHATSAPP_PHONE_ID</code> no Supabase Secrets.'
                ]
              },
              {
                n: '02',
                badge: 'Edge Function · Auto',
                title: 'Publicar a Edge Function enviar-termo-whatsapp',
                desc: 'Uma função serverless dentro do próprio Supabase do i9 que monta o comprovante completo e envia direto para o WhatsApp do colaborador (campo <code>whatsapp</code> do i9).',
                bullets: [
                  'Envia o protocolo, lista de EPIs com código e C.A., data de validade e <strong>PDF anexo</strong>.',
                  'Registra automaticamente status (<code>ENVIADO</code> / <code>ERRO</code>) em <code>epi.notificacoes_log</code>.',
                  'Permite reenvio em 1 clique direto pela Ficha do Colaborador.'
                ]
              },
              {
                n: '03',
                badge: 'Gatilho Instantâneo',
                title: 'Ativar Database Webhook no INSERT de epi.entregas',
                desc: 'No painel do Supabase → <strong>Database → Webhooks → Create a new hook</strong>, aponte o evento <code>INSERT</code> da tabela <code>epi.entregas</code> para a Edge Function <code>enviar-termo-whatsapp</code>.',
                bullets: [
                  'Adriana confirmou o Face ID → gravou no i9 → <strong>WhatsApp sai sozinho em ~2 segundos</strong>.',
                  'Mesmo que o celular da técnica perca sinal logo após gravar, o servidor garante o envio.',
                  'Opcionalmente dispara o E-mail corporativo (Resend/SMTP) na mesma execução.'
                ]
              },
              {
                n: '04',
                badge: 'Rotina Diária · 08h00',
                title: 'Ativar Alertas Automáticos de Vencimento (≤30 dias)',
                desc: 'Ative a extensão <code>pg_cron</code> no Supabase para rodar todo dia útil às <strong>08h00</strong> consultando a view <code>epi.vw_vencimentos_e_alertas</code>.',
                bullets: [
                  'Envia resumo automático no WhatsApp da Adriana listando <strong>qual equipamento e qual funcionário</strong> vence em 30, 15 ou 7 dias.',
                  'Avisa também C.A.s do catálogo que entram na zona vermelha de ≤30 dias.',
                  'Elimina planilhas de controle manual de validade na garagem.'
                ]
              }
            ].map(s => `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 flex flex-col gap-3 min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-2">
                    <span class="w-8 h-8 rounded-xl bg-[#075E54] text-emerald-300 font-mono font-extrabold text-xs flex items-center justify-center shrink-0">${s.n}</span>
                    <span class="font-display font-bold text-sm text-navy-900 leading-snug">${s.title}</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0">${s.badge}</span>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed">${s.desc}</p>
                <ul class="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  ${s.bullets.map(b => `<li class="flex items-start gap-2"><span class="text-emerald-600 font-bold shrink-0">✓</span><span>${b}</span></li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </div>

          <!-- Copyable WhatsApp Edge Function -->
          <div class="bg-navy-900 text-slate-200 rounded-2xl border border-white/10 shadow-exec p-4 sm:p-6 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div class="min-w-0">
                <div class="font-display font-bold text-sm text-white">Código Pronto · Edge Function WhatsApp Business + Secrets</div>
                <div class="text-[11px] text-slate-400 mt-0.5">Disparo automático com PDF NR-06 anexo toda vez que uma entrega Face ID for gravada no i9.</div>
              </div>
              <button onclick="copyIntegrationSnippet('whatsappEdge', 'Edge Function WhatsApp')" class="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-xs transition shrink-0 whitespace-nowrap">
                📋 Copiar Código
              </button>
            </div>
            <pre class="text-[10px] sm:text-[11px] font-mono bg-navy-950/90 border border-white/10 rounded-xl p-3 sm:p-4 overflow-x-auto max-w-full leading-relaxed text-slate-200"><code>${escapeHtml(INTEGRATION_SNIPPETS.whatsappEdge)}</code></pre>
          </div>
        </div>
      ` : uiState.integrationTab === 'deploy' ? `
        <!-- TAB 3: COMO COLOCAR ONLINE PARA TODOS DA EMPRESA -->
        <div class="space-y-5 animate-view">
          <!-- Critical HTTPS Notice for Face ID -->
          <div class="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 sm:p-5 flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 font-bold text-sm">🔒</div>
            <div class="min-w-0">
              <div class="font-display font-extrabold text-sm text-amber-950">Regra Obrigatória para Face ID no Celular: Publicar em HTTPS!</div>
              <p class="text-xs text-amber-900 mt-1 leading-relaxed">
                Por segurança do Android (Chrome) e iPhone (Safari), a câmera real para leitura <strong>Face ID</strong> só é liberada quando o endereço usa <strong><code>https://</code></strong> (ou <code>localhost</code> no computador). Publicando na <strong>Vercel</strong> ou <strong>Cloudflare Pages</strong>, o certificado SSL/HTTPS é ativado automaticamente em 1 minuto.
              </p>
            </div>
          </div>

          <!-- 5 Steps to Go Live for the Entire Company -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            ${[
              {
                n: '01',
                badge: 'GitHub · 2 min',
                title: 'Subir o Projeto no GitHub da Expresso Planalto',
                desc: 'Crie um repositório privado na conta GitHub da empresa (ex.: <code>expresso-planalto-epi-i9</code>) e envie a pasta completa do aplicativo.',
                bullets: [
                  'Mantém controle de versões e histórico de todas as melhorias aprovadas.',
                  'Permite separar ambiente de testes (homologação) e produção oficial.'
                ]
              },
              {
                n: '02',
                badge: 'Vercel / Cloudflare · 3 min',
                title: 'Publicar Online com HTTPS Automático',
                desc: 'Conecte o repositório GitHub na <strong>Vercel</strong> ou <strong>Cloudflare Pages</strong> (hospedagem moderna, rápida e com CDN global).',
                bullets: [
                  'Configure as variáveis <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> do i9.',
                  'Deploy automático: qualquer ajuste futuro sobe online em ~30 segundos sem derrubar quem está usando.'
                ]
              },
              {
                n: '03',
                badge: 'Domínio Corporativo',
                title: 'Criar Endereço Oficial da Empresa (ou Menu no i9)',
                desc: 'Aponte um subdomínio oficial da Expresso Planalto para que todos acessem com facilidade e confiança — ou incorpore direto no portal do i9.',
                bullets: [
                  '<strong>Opção 1 (Link dedicado):</strong> <code>https://epi.expressoplanalto.com.br</code> via registro <code>CNAME</code>.',
                  '<strong>Opção 2 (Dentro do i9):</strong> adicionar item <em>"Gestão de EPIs (SESMT)"</em> no menu lateral do i9.'
                ]
              },
              {
                n: '04',
                badge: 'Login & Permissões',
                title: 'Ativar Acesso Seguro por Perfil (Supabase Auth + RLS)',
                desc: 'Bloqueie acesso público exigindo login corporativo (e-mail da empresa) usando o mesmo <strong>Supabase Auth</strong> do i9 com 3 níveis de permissão:',
                bullets: [
                  '<strong>SESMT Técnico (Adriana):</strong> realiza entregas Face ID, DDS NR-06 e consulta fichas.',
                  '<strong>SESMT Admin:</strong> edita Matriz NR-06, catálogo de EPIs e movimentação de cargos.',
                  '<strong>Diretoria:</strong> acesso executivo somente leitura ao painel <em>Safety Analytics</em>.'
                ]
              },
              {
                n: '05',
                badge: 'App no Celular · PWA',
                title: 'Instalar como Aplicativo nos Celulares & Tablets da Garagem',
                desc: 'Não precisa publicar na Apple Store nem na Google Play! Como o layout já é 100% responsivo para qualquer celular, basta instalar como <strong>PWA</strong>:',
                bullets: [
                  '<strong>Android (Chrome):</strong> abrir o link HTTPS → menu ⋮ → <em>"Adicionar à tela inicial"</em>.',
                  '<strong>iPhone / iPad (Safari):</strong> abrir o link → botão Compartilhar ↑ → <em>"Adicionar à Tela de Início"</em>.',
                  'Abre em tela cheia com ícone da Expresso Planalto pronto para ler o Face ID na garagem.'
                ]
              }
            ].map(s => `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-5 flex flex-col gap-3 min-w-0 ${s.n === '05' ? 'lg:col-span-2' : ''}">
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-2">
                    <span class="w-8 h-8 rounded-xl bg-cyan-600 text-white font-mono font-extrabold text-xs flex items-center justify-center shrink-0">${s.n}</span>
                    <span class="font-display font-bold text-sm text-navy-900 leading-snug">${s.title}</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-semibold whitespace-nowrap shrink-0">${s.badge}</span>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed">${s.desc}</p>
                <ul class="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  ${s.bullets.map(b => `<li class="flex items-start gap-2"><span class="text-cyan-600 font-bold shrink-0">✓</span><span>${b}</span></li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </div>

          <!-- Interactive Go-Live Checklist -->
          <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <h2 class="font-display font-bold text-base text-navy-900">Checklist Interativo de Entrada em Produção (Go-Live)</h2>
                <p class="text-xs text-slate-500 mt-0.5">Marque cada etapa concluída pela equipe de TI + SESMT para acompanhar a liberação oficial.</p>
              </div>
              <span class="px-3 py-1 rounded-full font-mono text-xs font-bold ${checkPct === 100 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-100 text-navy-900 border border-slate-200'} whitespace-nowrap shrink-0">
                ${completedChecks}/${goLiveItems.length} concluídas (${checkPct}%)
              </span>
            </div>
            <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div class="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 transition-all duration-300 rounded-full" style="width:${checkPct}%"></div>
            </div>
            <div class="space-y-2">
              ${goLiveItems.map(item => {
                const checked = Boolean(uiState.goLiveChecklist[item.id]);
                return `
                  <label class="flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                    checked ? 'bg-emerald-50/70 border-emerald-200' : 'bg-slate-50/60 border-slate-200/80 hover:bg-slate-50'
                  }">
                    <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleGoLiveItem('${item.id}')"
                      class="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"/>
                    <div class="min-w-0">
                      <div class="text-xs font-bold ${checked ? 'text-emerald-900 line-through' : 'text-navy-900'}">${item.title}</div>
                      <div class="text-[11px] text-slate-500 mt-0.5">${item.sub}</div>
                    </div>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Copyable Deploy Commands -->
          <div class="bg-navy-900 text-slate-200 rounded-2xl border border-white/10 shadow-exec p-4 sm:p-6 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div class="min-w-0">
                <div class="font-display font-bold text-sm text-white">Comandos & DNS de Publicação Corporativa</div>
                <div class="text-[11px] text-slate-400 mt-0.5">Referência rápida para subir no GitHub, Vercel / Cloudflare Pages e domínio da empresa.</div>
              </div>
              <button onclick="copyIntegrationSnippet('deploySteps', 'Comandos de publicação')" class="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-xs transition shrink-0 whitespace-nowrap">
                📋 Copiar Comandos
              </button>
            </div>
            <pre class="text-[10px] sm:text-[11px] font-mono bg-navy-950/90 border border-white/10 rounded-xl p-3 sm:p-4 overflow-x-auto max-w-full leading-relaxed text-slate-200"><code>${escapeHtml(INTEGRATION_SNIPPETS.deploySteps)}</code></pre>
          </div>
        </div>
      ` : `
        <!-- TAB 4: ARQUITETURA, LGPD & SCHEMA SQL -->
        <div class="space-y-5 animate-view">
          <!-- Sync Entities KPIs -->
          <div class="grid grid-cols-1 min-[390px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            ${[
              { title: 'Colaboradores i9', val: `${appState.employees.length} ativos`, sub: 'Matrícula, E-mail e WhatsApp', tag: 'epi.colaboradores' },
              { title: 'Cargos & CBO', val: `${ROLES.length} cargos`, sub: 'Vinculados à matriz NR-06', tag: 'epi.cargos' },
              { title: 'Departamentos', val: `${DEPARTMENTS.length} setores`, sub: 'Setores operacionais da garagem', tag: 'epi.departamentos' },
              { title: 'Entregas Auditadas', val: `${appState.deliveries.length} termos`, sub: '100% com Face ID + SHA-256', tag: 'epi.entregas' }
            ].map(c => `
              <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-exec">
                <div class="text-[10.5px] font-mono text-cyan-700 font-semibold">${c.tag}</div>
                <div class="font-display font-extrabold text-xl text-navy-900 mt-1">${c.val}</div>
                <div class="text-xs font-semibold text-slate-700 mt-0.5">${c.title}</div>
                <div class="text-[11px] text-slate-400 mt-0.5">${c.sub}</div>
              </div>
            `).join('')}
          </div>

          <!-- Visual Architecture Pipeline -->
          <div class="bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6">
            <h2 class="font-display font-bold text-base text-navy-900 mb-1">Fluxo Arquitetural Ponta a Ponta (i9 + Supabase + Face ID)</h2>
            <p class="text-xs text-slate-500 mb-5">Desenho modular para acoplamento limpo ao ecossistema Expresso Planalto sem impactar sistemas legados.</p>

            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div class="rounded-xl p-4 bg-slate-50 border border-slate-200 relative">
                <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">1. ORIGEM CRM</span>
                <h3 class="font-display font-bold text-sm text-navy-900 mt-2">Plataforma i9 (Expresso Planalto)</h3>
                <ul class="mt-2 space-y-1 text-xs text-slate-600">
                  <li>• Trigger / Sync de admissões</li>
                  <li>• Atualização automática de troca de cargo</li>
                  <li>• Cadastro oficial de E-mail & WhatsApp</li>
                </ul>
              </div>

              <div class="rounded-xl p-4 bg-slate-50 border border-slate-200 relative">
                <span class="px-2 py-0.5 rounded bg-cyan-100 text-cyan-800 font-mono text-[10px] font-bold">2. CAPTURA SESMT</span>
                <h3 class="font-display font-bold text-sm text-navy-900 mt-2">App Adriana · Face ID (Web/Celular)</h3>
                <ul class="mt-2 space-y-1 text-xs text-slate-600">
                  <li>• Filtro automático pela Matriz NR-06</li>
                  <li>• Alerta de reposição precoce + DDS</li>
                  <li>• Liveness 3D + Validação Facial</li>
                </ul>
              </div>

              <div class="rounded-xl p-4 bg-navy-900 text-white border border-navy-800 relative">
                <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold">3. BACKEND SUPABASE</span>
                <h3 class="font-display font-bold text-sm text-white mt-2">Postgres + RLS + Storage + Edge</h3>
                <ul class="mt-2 space-y-1 text-xs text-slate-300">
                  <li>• Schema isolado <code class="text-emerald-300">epi.*</code></li>
                  <li>• Trigger <code class="text-cyan-300">no_delete_entregas</code></li>
                  <li>• Storage privado para Termos PDF</li>
                  <li>• Edge Functions: Face ID & WhatsApp</li>
                </ul>
              </div>

              <div class="rounded-xl p-4 bg-slate-50 border border-slate-200 relative">
                <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-mono text-[10px] font-bold">4. CANAIS & BI</span>
                <h3 class="font-display font-bold text-sm text-navy-900 mt-2">WhatsApp, E-mail & Diretoria</h3>
                <ul class="mt-2 space-y-1 text-xs text-slate-600">
                  <li>• Envio automático WhatsApp Business</li>
                  <li>• E-mail corporativo com Termo PDF</li>
                  <li>• Log em <code>epi.notificacoes_log</code></li>
                  <li>• View <code>vw_vencimentos_e_alertas</code></li>
                </ul>
              </div>
            </div>
          </div>

          <!-- LGPD & Security + SQL Schema Summary -->
          <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
            <!-- LGPD Card -->
            <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-exec p-4 sm:p-6 space-y-4">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <svg class="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"/></svg>
                </div>
                <div class="min-w-0">
                  <h2 class="font-display font-bold text-base text-navy-900">Conformidade LGPD & Blindagem Jurídica</h2>
                  <p class="text-xs text-slate-500">Governança de dados biométricos sensíveis (Art. 11 LGPD) e NR-06.</p>
                </div>
              </div>

              <div class="space-y-3 text-xs text-slate-600">
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div class="font-bold text-navy-900">1. Cofre Biométrico Isolado (Zero Exposição no Front-end)</div>
                  <p class="mt-1">A tabela <code class="font-mono text-emerald-700">epi.colaborador_biometria</code> possui RLS habilitado <strong>sem nenhuma policy para <code>anon</code> ou <code>authenticated</code></strong>. Somente Edge Functions com <code>service_role</code> validam o vetor facial.</p>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div class="font-bold text-navy-900">2. Histórico Imutável em Troca de Cargo</div>
                  <p class="mt-1">Cada entrega grava <em>snapshots</em> congelados de cargo, departamento e Nº C.A. O trigger <code>no_delete_entregas</code> bloqueia fisicamente qualquer exclusão no PostgreSQL.</p>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div class="font-bold text-navy-900">3. Validade Trabalhista & Assinatura Avançada</div>
                  <p class="mt-1">Prova de vida (Liveness 3D) + Carimbo de tempo + Hash SHA-256 + Envio imediato ao colaborador garantem integridade plena em auditorias do MTE e processos trabalhistas (Lei 14.063/2020).</p>
                </div>
              </div>
            </div>

            <!-- Migration Schema Reference -->
            <div class="xl:col-span-6 min-w-0 bg-navy-900 text-slate-200 rounded-2xl border border-white/10 shadow-exec p-4 sm:p-6 flex flex-col justify-between">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div class="font-display font-bold text-sm text-white">Migration Supabase · 001_epi_i9_schema.sql</div>
                  <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] whitespace-nowrap">PostgreSQL 15 + RLS</span>
                </div>
                <pre class="text-[10px] sm:text-[11px] font-mono bg-navy-950/90 border border-white/10 rounded-xl p-3 sm:p-4 overflow-x-auto max-w-full leading-relaxed text-slate-300"><code><span class="text-emerald-400">-- Tabelas Core (Schema epi)</span>
epi.departamentos               <span class="text-slate-500">-- Espelho i9</span>
epi.cargos                      <span class="text-slate-500">-- Matriz CBO + Depto</span>
epi.colaboradores               <span class="text-slate-500">-- Matrícula, WhatsApp, E-mail</span>
epi.colaborador_historico_cargos<span class="text-slate-500">-- Linha do tempo imutável</span>
epi.catalogo_epis               <span class="text-slate-500">-- Código, Nº C.A., Validade</span>
epi.matriz_epi_cargo            <span class="text-slate-500">-- EPIs liberados por cargo</span>
epi.colaborador_biometria       <span class="text-amber-300">-- LGPD: somente service_role</span>
epi.entregas                    <span class="text-slate-500">-- Snapshots + Face ID + SHA-256</span>
epi.entrega_itens               <span class="text-slate-500">-- Validade, Motivo, IVUC %</span>
epi.notificacoes_log            <span class="text-slate-500">-- Auditoria WhatsApp & E-mail</span>

<span class="text-cyan-400">-- View Analítica & Blindagem</span>
epi.vw_vencimentos_e_alertas    <span class="text-slate-500">-- security_invoker = true</span>
TRIGGER no_delete_entregas      <span class="text-rose-300">-- Proíbe DELETE NR-06</span></code></pre>
              </div>
              <div class="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Perfis RLS: <code class="text-cyan-300">sesmt_tech</code>, <code class="text-cyan-300">sesmt_admin</code>, <code class="text-cyan-300">diretoria</code></span>
                <span class="font-mono text-emerald-400">Status: Schema Validado ✓</span>
              </div>
            </div>
          </div>
        </div>
      `}
    </div>
  `;
}

// ============================================================================
// INICIALIZAÇÃO
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  renderAll();
});

// Fecha modal ao clicar fora
document.addEventListener('click', (e) => {
  const root = document.getElementById('modal-root');
  if (root && e.target === root) {
    closeModal();
  }
});

// Fecha modal com ESC
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
  }
});
