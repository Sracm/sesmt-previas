// ============================================================================
// BRIGADA DE INCÊNDIO · EXPRESSO PLANALTO
// Controlador Interativo Completo — Prontidão, Planta Baixa Interativa,
// Dimensionamento & Brigadistas c/ Foto, Guia de Treinamentos Mensais e
// Central de Emergência com Sirene Real de Bombeiro & Alerta Estilo Defesa Civil
// ============================================================================

let appState = loadBrigadeState();

const uiState = {
  view: 'dashboard', // 'dashboard' | 'map' | 'team' | 'training' | 'emergency'
  // Mapa Planta Baixa
  mapMode: '3d', // '2d' | '3d'
  mapZoom: 1,
  mapLayers: {
    extinguishers: true,
    exits: true,
    routes: true,
    critical: true,
    assembly: true
  },
  mapAgentFilter: 'ALL', // 'ALL' | 'PQS' | 'CO2' | 'ESP' | 'H2O'
  mapSelectedItem: { kind: 'ext', id: 'ext-08' }, // default highlights critical CO2 in Subestação
  // Equipe & Dimensionamento
  teamSearch: '',
  teamSectorFilter: 'ALL',
  teamShiftFilter: 'ALL',
  teamOnlyOnSite: false,
  // Guia Treinamentos Mensais (Painel + Matriz Heatmap + 4 Lentes Executivas)
  trainingStatusFilter: 'ALL', // 'ALL' | 'SEM_TREINAMENTO' | 'ATRASADO' | 'EM_DIA'
  trainingSubTab: 'overview', // 'overview' | 'by_dept' | 'by_role' | 'timeline'
  trainingMonthFilter: 'ALL', // 'ALL' | 'YYYY-MM'
  trainingDeptFilter: 'ALL',
  trainingRoleFilter: 'ALL',
  trainingEmpFilter: 'ALL',
  trainingSearch: '',
  // Central de Emergência
  emergencyMode: 'SIMULADO', // 'REAL' | 'SIMULADO'
  emergencyType: 'INCENDIO', // 'INCENDIO' | 'ABANDONO' | 'APH' | 'VAZAMENTO'
  emergencySectorId: 'sec-aba',
  emergencySound: 'cbm_truck', // 'cbm_truck' | 'q2b_wail' | 'civil_defense'
  mobilePushChannel: (() => {
    try {
      let saved = localStorage.getItem('brigada_push_channel_v1');
      if (!saved) {
        saved = 'brigada-planalto-' + Math.floor(1000 + Math.random() * 9000);
        localStorage.setItem('brigada_push_channel_v1', saved);
      }
      return saved;
    } catch {
      return 'brigada-planalto-1930';
    }
  })(),
  mobilePushLastStatus: null,
  // Sincronismo direto em tempo real na rede Wi-Fi (PC <-> Celulares, sem precisar de ntfy!)
  clientId: 'dev-' + Math.random().toString(36).slice(2, 10),
  lanUrl: 'http://192.168.211.80:8788/',
  connectedDevices: 1,
  phoneAudioArmed: false,
  editingPhoneBrigId: null,
  lastRemoteEmergencyId: null,
  // Emergência Ativa (Overlay Tela Cheia estilo Defesa Civil)
  activeEmergency: null, // { mode, type, sectorId, startedAt, elapsedSec, soundMuted, checklist: { [sectorId]: bool } }
  emergencyTimerRef: null,
  // Hold-to-trigger 2s state
  holdRaf: null,
  holdStart: 0
};

// ============================================================================
// UTILITÁRIOS
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(title, message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const id = 'toast-' + Date.now() + Math.random().toString(16).slice(2);
  const styles = {
    success: 'bg-navy-900 border-emerald-500/40 text-white',
    warning: 'bg-navy-900 border-amber-400/50 text-white',
    danger: 'bg-red-950 border-fire-500/60 text-white',
    info: 'bg-navy-900 border-sky-400/40 text-white'
  };
  const dots = {
    success: 'bg-emerald-400',
    warning: 'bg-amber-400',
    danger: 'bg-fire-500',
    info: 'bg-sky-400'
  };
  const el = document.createElement('div');
  el.id = id;
  el.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  el.className = `pointer-events-auto rounded-xl border px-4 py-3 shadow-2xl flex items-start gap-3 animate-view ${styles[type] || styles.info}`;
  el.innerHTML = `
    <span class="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${dots[type] || dots.info}" aria-hidden="true"></span>
    <div class="min-w-0 flex-1">
      <div class="text-xs font-display font-bold leading-snug">${escapeHtml(title)}</div>
      ${message ? `<div class="text-[11px] text-slate-300 mt-0.5 leading-relaxed">${escapeHtml(message)}</div>` : ''}
    </div>
    <button onclick="document.getElementById('${id}')?.remove()" aria-label="Fechar notificação" class="text-slate-300 hover:text-white p-1.5 -m-1 shrink-0">✕</button>
  `;
  container.appendChild(el);
  setTimeout(() => {
    const node = document.getElementById(id);
    if (node) {
      node.style.opacity = '0';
      node.style.transition = 'opacity 0.25s ease';
      setTimeout(() => node.remove(), 260);
    }
  }, 4200);
}

function testQuickSirenToast() {
  if (SirenEngine.playing()) {
    SirenEngine.stop();
    showToast('Sirene Silenciada', 'Teste acústico interrompido.', 'info');
  } else {
    const ok = SirenEngine.testShort(uiState.emergencySound || 'cbm_truck', 4200);
    if (ok) {
      showToast('Sirene Caminhão do Corpo de Bombeiros (4s)', 'Bitonal clássica + buzina pneumática — áudio 100% offline.', 'danger');
    } else {
      showToast('Áudio bloqueado pelo navegador', 'Toque novamente na tela ou verifique o volume do aparelho.', 'warning');
    }
  }
}

function getTrainingBadgeHTML(m) {
  if (m.trainingStatus === 'SEM_TREINAMENTO') {
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap">🚨 0h · Nunca Treinou</span>`;
  }
  if (m.trainingStatus === 'ATRASADO') {
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap">⚠ Atrasado (${m.daysSinceLastTraining}d)</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">✓ Em Dia (${m.daysSinceLastTraining}d)</span>`;
}

function getExtHealthBadgeHTML(health) {
  if (health.status === 'CRITICO') {
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap">🚨 ${escapeHtml(health.label)}</span>`;
  }
  if (health.status === 'ALERTA_30D') {
    return `<span class="blink-red-white inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap">⚠ ${escapeHtml(health.label)}</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">✓ ${escapeHtml(health.label)}</span>`;
}

// ============================================================================
// NAVEGAÇÃO (SIDEBAR DESKTOP + BOTTOM NAV MOBILE)
// ============================================================================
function navigate(view, opts = {}) {
  uiState.view = view;
  if (opts.trainingStatusFilter !== undefined) uiState.trainingStatusFilter = opts.trainingStatusFilter;
  if (opts.teamSectorFilter !== undefined) uiState.teamSectorFilter = opts.teamSectorFilter;
  if (opts.mapSelectedItem !== undefined) uiState.mapSelectedItem = opts.mapSelectedItem;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleSidebarPin() {
  const sb = document.getElementById('app-sidebar');
  const btn = document.getElementById('sidebar-pin-btn');
  if (!sb) return;
  const pinned = sb.classList.toggle('sidebar-pinned');
  document.body.classList.toggle('sidebar-is-pinned', pinned);
  if (btn) {
    btn.classList.toggle('bg-fire-600/30', pinned);
    btn.classList.toggle('text-red-200', pinned);
    btn.title = pinned ? 'Soltar menu (voltar ao modo retrátil ao passar o mouse)' : 'Fixar menu aberto';
  }
  showToast(pinned ? 'Menu Lateral Fixado' : 'Menu Lateral Retrátil Ativo', pinned ? 'O menu permanecerá aberto.' : 'Passe o mouse na barra esquerda para abrir e retire para recolher.', 'info');
}

function handleResetDemo() {
  stopActiveEmergency(false);
  appState = resetBrigadeDemo();
  uiState.teamSearch = '';
  uiState.teamSectorFilter = 'ALL';
  uiState.teamShiftFilter = 'ALL';
  uiState.teamOnlyOnSite = false;
  uiState.trainingStatusFilter = 'ALL';
  uiState.trainingSearch = '';
  uiState.mapAgentFilter = 'ALL';
  uiState.mapZoom = 1;
  uiState.view = 'dashboard';
  renderAll();
  showToast('Dados Demo Restaurados', '14 brigadistas, 12 extintores e histórico de treinamentos reiniciados para hoje (D0).', 'info');
}

function renderNavigation() {
  const a = computeBrigadeAnalytics(appState);
  const trainingAlerts = a.semTreino.length + a.atrasados.length;
  const extAlerts = a.extCriticos.length + a.extAlerta30.length;

  const navItems = [
    {
      id: 'dashboard',
      label: 'Painel de Prontidão',
      mobileLabel: 'Início',
      sub: 'Indicadores & NBR 14276',
      badge: `${a.readinessIndex}%`,
      badgeClass: a.readinessIndex >= 80 ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30' : 'bg-amber-500/20 text-amber-300 border-amber-400/30',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"/></svg>`
    },
    {
      id: 'map',
      label: 'Planta Baixa & Rotas',
      mobileLabel: 'Planta',
      sub: '12 Extintores · Saídas',
      badge: extAlerts > 0 ? `${extAlerts} ≤30d` : '12 OK',
      badgeClass: extAlerts > 0 ? 'bg-fire-600/30 text-red-200 border-fire-500/40' : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z"/></svg>`
    },
    {
      id: 'team',
      label: 'Brigadistas & NBR',
      mobileLabel: 'Brigada',
      sub: 'Fotos · Setor · Turno',
      badge: `${a.aptos.length}/${a.totalNbrRequired}`,
      badgeClass: a.aptos.length >= a.totalNbrRequired ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30' : 'bg-amber-500/20 text-amber-300 border-amber-400/30',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z"/></svg>`
    },
    {
      id: 'training',
      label: 'Treinamentos Mensais',
      mobileLabel: 'Treinos',
      sub: 'Horas · Atrasos · 0h',
      badge: trainingAlerts > 0 ? `${trainingAlerts} pend.` : 'Em dia',
      badgeClass: trainingAlerts > 0 ? 'bg-fire-600/30 text-red-200 border-fire-500/40' : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342"/></svg>`
    },
    {
      id: 'emergency',
      label: 'Alerta & Sirene',
      mobileLabel: 'ALERTA',
      sub: 'Defesa Civil · Chamada PE',
      badge: '193',
      badgeClass: 'bg-fire-600 text-white border-fire-500',
      icon: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"/></svg>`
    }
  ];

  // Desktop Sidebar
  const sb = document.getElementById('sidebar-nav');
  if (sb) {
    sb.innerHTML = navItems.map(it => {
      const active = uiState.view === it.id;
      const hasAlertDot = (it.id === 'map' && extAlerts > 0) || (it.id === 'training' && trainingAlerts > 0);
      return `
        <button onclick="navigate('${it.id}')" ${active ? 'aria-current="page"' : ''} title="${it.label} — ${it.sub}"
          class="sb-item w-full group flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition relative ${
            active
              ? 'bg-white/[0.12] text-white border border-white/15 shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-white/[0.06] border border-transparent'
          }">
          ${active ? '<span class="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-fire-500"></span>' : ''}
          <span class="relative ${active ? (it.id === 'emergency' ? 'text-fire-500' : 'text-red-400') : 'text-slate-400 group-hover:text-slate-200'} shrink-0">
            ${it.icon}
            ${hasAlertDot ? '<span class="sb-dot-rail hidden absolute -top-1 -right-1 w-2 h-2 rounded-full bg-fire-500 ring-2 ring-navy-900"></span>' : ''}
          </span>
          <div class="sb-expand min-w-0 flex-1">
            <div class="text-[12.5px] font-semibold leading-tight">${it.label}</div>
            <div class="text-[10.5px] text-slate-400 leading-tight mt-0.5">${it.sub}</div>
          </div>
          <span class="sb-expand sb-badge px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0 whitespace-nowrap ${it.badgeClass}">${it.badge}</span>
        </button>
      `;
    }).join('');
  }

  // Mobile Bottom Nav (5 thumb-friendly items with center raised ALERTA)
  const mobileOrder = [navItems[0], navItems[1], navItems[4], navItems[2], navItems[3]];
  const mb = document.getElementById('mobile-bottom-nav');
  if (mb) {
    mb.innerHTML = `
      <div class="grid grid-cols-5 items-center gap-1 max-w-md mx-auto">
        ${mobileOrder.map(it => {
          const active = uiState.view === it.id;
          if (it.id === 'emergency') {
            return `
              <button onclick="navigate('emergency')" ${active ? 'aria-current="page"' : ''} aria-label="Protocolo de Emergência" class="flex flex-col items-center justify-center py-1 min-h-[50px]">
                <span class="w-11 h-11 -mt-5 rounded-2xl bg-gradient-to-br from-fire-500 to-fire-700 text-white shadow-fireGlow border-2 border-white flex items-center justify-center text-base font-bold ${active ? 'ring-4 ring-red-200' : ''}" aria-hidden="true">🚨</span>
                <span class="text-[10px] font-display font-extrabold mt-0.5 text-fire-700 leading-none">ALERTA</span>
              </button>
            `;
          }
          return `
            <button onclick="navigate('${it.id}')" ${active ? 'aria-current="page"' : ''} class="flex flex-col items-center justify-center py-1.5 rounded-xl min-h-[50px] transition ${
              active ? 'text-navy-800 bg-blue-50/90 font-bold' : 'text-slate-600 hover:text-navy-900'
            }">
              <span class="${active ? 'text-navy-800' : 'text-slate-500'}" aria-hidden="true">${it.icon}</span>
              <span class="text-[10px] mt-0.5 leading-none">${it.mobileLabel}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  const bcMap = {
    dashboard: 'Centro de Comando · Segurança Patrimonial & Prontidão',
    map: 'Gêmeo Digital 3D & Planta Baixa · Extintores e Rotas de Fuga',
    team: 'Equipe de Brigadistas · Fotos & Dimensionamento NBR 14276',
    training: 'Treinamentos Mensais NBR 14276 · Carga Horária, Atrasos & 0h',
    emergency: 'Central de Emergência · Protocolo, Sirene & Chamada no PE'
  };
  const bc = document.getElementById('topbar-breadcrumb');
  if (bc) bc.textContent = bcMap[uiState.view] || 'Brigada de Incêndio';

  const dateEl = document.getElementById('topbar-date-label');
  if (dateEl) {
    const now = new Date();
    dateEl.textContent = `${formatDateBR(getTodayISO())} · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

function renderMain() {
  if (typeof Floorplan3D !== 'undefined' && (uiState.view !== 'map' || uiState.mapMode !== '3d')) {
    Floorplan3D.unmount();
  }
  const main = document.getElementById('app-main');
  if (!main) return;
  if (uiState.view === 'dashboard') main.innerHTML = renderDashboardView();
  else if (uiState.view === 'map') {
    main.innerHTML = renderMapView();
    if (uiState.mapMode === '3d') {
      requestAnimationFrame(() => initFloorplan3DCanvas());
    }
  }
  else if (uiState.view === 'team') main.innerHTML = renderTeamView();
  else if (uiState.view === 'training') main.innerHTML = renderTrainingView();
  else if (uiState.view === 'emergency') main.innerHTML = renderEmergencyView();
}

function renderAll() {
  renderNavigation();
  renderMain();
}

// ============================================================================
// VIEW 1: PAINEL DE PRONTIDÃO (DASHBOARD EXECUTIVO & OPERACIONAL)
// ============================================================================
function renderDashboardView() {
  const a = computeBrigadeAnalytics(appState);

  const kpis = [
    {
      label: 'Índice de Prontidão',
      value: `${a.readinessIndex}%`,
      sub: 'Cobertura NBR (40%) + Treinos (35%) + Extintores (25%)',
      pill: a.readinessIndex >= 80 ? 'Operacional' : 'Ação Prioritária',
      pillClass: a.readinessIndex >= 80 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200',
      bar: 'from-navy-800 to-blue-500',
      icon: '🛡️'
    },
    {
      label: 'Dimensionamento NBR 14276',
      value: `${a.aptos.length} / ${a.totalNbrRequired}`,
      sub: `${a.onSiteAptos.length} brigadistas aptos na garagem agora`,
      pill: a.aptos.length >= a.totalNbrRequired ? 'Meta OK' : `Déficit ${a.totalNbrRequired - a.aptos.length}`,
      pillClass: a.aptos.length >= a.totalNbrRequired ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-fire-50 text-fire-700 border-red-200',
      bar: 'from-blue-600 to-cyan-500',
      icon: '👥'
    },
    {
      label: 'Nunca Treinaram (0h)',
      value: `${a.semTreino.length}`,
      sub: 'Bloqueados na cobertura NBR até formação inicial',
      pill: a.semTreino.length > 0 ? 'Crítico · 0h' : 'Zero pendências',
      pillClass: a.semTreino.length > 0 ? 'blink-red-white' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
      bar: 'from-fire-600 to-red-500',
      icon: '🚨',
      onClick: `navigate('training', { trainingStatusFilter: 'SEM_TREINAMENTO' })`
    },
    {
      label: 'Treino Mensal Atrasado',
      value: `${a.atrasados.length}`,
      sub: `${a.emDia.length} em dia (≤30d) · ${a.atrasados.length} há mais de 30 dias`,
      pill: a.atrasados.length > 0 ? '> 30 dias' : '100% em dia',
      pillClass: a.atrasados.length > 0 ? 'blink-red-white' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
      bar: 'from-amber-500 to-orange-500',
      icon: '⏰',
      onClick: `navigate('training', { trainingStatusFilter: 'ATRASADO' })`
    },
    {
      label: 'Carga Horária Acumulada',
      value: `${a.totalHoursAll}h`,
      sub: `Média individual de ${a.avgHours}h · Meta anual 24h/brigadista`,
      pill: '2h/mês NBR',
      pillClass: 'bg-blue-50 text-navy-800 border-blue-200',
      bar: 'from-emerald-600 to-teal-500',
      icon: '⏱️',
      onClick: `navigate('training', { trainingStatusFilter: 'ALL' })`
    },
    {
      label: 'Extintores na Planta',
      value: `${a.extOk.length} / ${a.extEvaluated.length}`,
      sub: `${a.extCriticos.length} crítico(s) · ${a.extAlerta30.length} vencendo em ≤30d`,
      pill: (a.extCriticos.length + a.extAlerta30.length) > 0 ? `${a.extCriticos.length + a.extAlerta30.length} alertas` : '100% OK',
      pillClass: (a.extCriticos.length + a.extAlerta30.length) > 0 ? 'blink-red-white' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
      bar: 'from-fire-600 to-orange-500',
      icon: '🧯',
      onClick: `navigate('map')`
    }
  ];

  const urgentPeople = [...a.semTreino, ...a.atrasados];
  const urgentExts = [...a.extCriticos, ...a.extAlerta30];
  const latestDrill = appState.drills && appState.drills[0];

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <!-- Executive Command Center Hero Banner -->
      <div class="rounded-2xl sidebar-brigada text-white p-4 sm:p-6 lg:p-7 relative overflow-hidden shadow-card border border-white/10">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5 relative">
          <div class="min-w-0">
            <div class="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-2.5 py-1 rounded-lg sm:rounded-full bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-mono text-emerald-200 mb-2.5">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
              <span>CENTRO DE COMANDO</span>
              <span class="opacity-60">·</span>
              <span class="whitespace-nowrap">EXPRESSO PLANALTO</span>
              <span class="hidden sm:inline opacity-60">·</span>
              <span class="whitespace-nowrap">ABNT NBR 14276 · NR-23</span>
            </div>
            <h1 class="font-display font-extrabold text-xl sm:text-2xl lg:text-[26px] tracking-tight leading-tight text-balance">
              Segurança Patrimonial, Gêmeo Digital 3D &amp; Prontidão Operacional
            </h1>
            <p class="text-xs sm:text-sm text-slate-200 mt-1.5 max-w-2xl leading-relaxed">
              Proteção da frota, auditoria contínua de extintores e sistemas preventivos, gestão da brigada por turno e acionamento imediato de protocolo de emergência.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button onclick="navigate('emergency')" class="w-full sm:w-auto justify-center min-h-[46px] px-4 py-2.5 rounded-xl bg-fire-700 hover:bg-fire-600 text-white font-display font-extrabold text-xs uppercase tracking-wide flex items-center gap-2 shadow-fireGlow transition whitespace-nowrap">
              <span>Acionar Protocolo de Emergência</span>
            </button>
            <button onclick="navigate('map')" class="w-full sm:w-auto justify-center min-h-[44px] px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs flex items-center gap-2 transition whitespace-nowrap">
              <span>Abrir Gêmeo Digital 3D →</span>
            </button>
          </div>
        </div>

        <!-- Executive Scoreboard Strip -->
        <div class="mt-5 pt-4 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div class="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10">
            <div class="text-[10px] font-mono uppercase text-slate-300">Status Operacional</div>
            <div class="font-display font-extrabold text-sm text-white mt-0.5 flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full ${a.readinessIndex >= 80 ? 'bg-emerald-400' : 'bg-amber-400'}"></span>
              <span>${a.readinessIndex >= 80 ? 'OPERACIONAL' : 'ATENÇÃO'} · ${a.readinessIndex}%</span>
            </div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10">
            <div class="text-[10px] font-mono uppercase text-slate-300">Licença AVCB · CBM</div>
            <div class="font-display font-extrabold text-sm text-emerald-300 mt-0.5 truncate">${escapeHtml(BUILDING_LICENSE.avcbNumber)}</div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10">
            <div class="text-[10px] font-mono uppercase text-slate-300">Aptos na Garagem Agora</div>
            <div class="font-display font-extrabold text-sm text-white mt-0.5">${a.onSiteAptos.length} brigadistas em turno</div>
          </div>
          <div class="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10">
            <div class="text-[10px] font-mono uppercase text-slate-300">Última Evacuação (Meta &lt;03:00)</div>
            <div class="font-mono font-extrabold text-sm ${latestDrill && latestDrill.durationSec <= 180 ? 'text-emerald-300' : 'text-amber-300'} mt-0.5">${latestDrill ? formatDurationMMSS(latestDrill.durationSec) : '—'} · ${latestDrill ? latestDrill.participants + ' pessoas' : ''}</div>
          </div>
        </div>
      </div>

      <!-- 6 Balanced Executive Bento KPI Cards (Accessible Buttons, Zero Excessive Blinking) -->
      <section aria-label="Indicadores de Prontidão" class="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
        ${kpis.map(k => {
          const isAlert = String(k.pillClass || '').includes('blink-red-white');
          const cleanPillClass = isAlert
            ? 'bg-red-50 text-fire-700 border-red-200'
            : k.pillClass;
          const accentBorder = isAlert ? 'border-l-4 border-l-fire-600' : 'border-l-4 border-l-navy-900/15';
          return `
          <button type="button" ${k.onClick ? `onclick="${k.onClick}"` : ''} class="text-left bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 ${accentBorder} shadow-card hover:shadow-cardHover transition relative overflow-hidden ${k.onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''}">
            <div class="flex items-start justify-between gap-2">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-600">${k.label}</div>
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap shrink-0 ${cleanPillClass}">
                ${isAlert ? '<span class="w-1.5 h-1.5 rounded-full bg-fire-600 animate-pulse"></span>' : ''}
                ${k.pill}
              </span>
            </div>
            <div class="mt-2.5">
              <div class="font-display font-extrabold text-2xl sm:text-[28px] text-navy-900 tabular-nums leading-none">${k.value}</div>
              <div class="text-[11.5px] text-slate-600 mt-2 leading-snug">${k.sub}</div>
            </div>
          </button>
        `; }).join('')}
      </section>

      <!-- Row 1: Cobertura NBR por Setor (6 cols) + Atenção Imediata Treinos & Extintores (6 cols) -->
      <section class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        <!-- Dimensionamento por Setor -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div class="min-w-0">
              <h2 class="font-display font-bold text-base text-navy-900">Dimensionamento por Setor (NBR 14276)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Brigadistas aptos (&gt;0h) × mínimo exigido por risco do setor.</p>
            </div>
            <button onclick="navigate('team')" class="text-xs font-semibold text-navy-800 hover:underline whitespace-nowrap shrink-0">Ver equipe →</button>
          </div>

          <div class="space-y-4">
            ${a.sectorStats.map(s => {
              const ok = s.deficit === 0;
              return `
                <div class="p-3 rounded-xl border ${ok ? 'bg-slate-50/70 border-slate-200/70' : 'bg-fire-50/60 border-red-200'}">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${s.color}"></span>
                      <span class="font-bold text-navy-900 truncate">${escapeHtml(s.name)}</span>
                      <span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-white border border-slate-200 text-slate-600 shrink-0">Risco ${s.riskLevel}</span>
                    </div>
                    <div class="font-mono font-bold whitespace-nowrap ${ok ? 'text-emerald-700' : 'text-fire-700'}">
                      ${s.aptosCount} / ${s.nbrRequired} aptos
                    </div>
                  </div>
                  <div class="h-2.5 bg-white rounded-full overflow-hidden border border-slate-200/80">
                    <div class="h-full rounded-full transition-all duration-500 ${ok ? 'bg-emerald-500' : 'bg-fire-600'}" style="width:${Math.max(8, s.coveragePct)}%"></div>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-1 mt-1.5 text-[11px] text-slate-500">
                    <span>População fixa: ${s.populationPerShift}/turno</span>
                    ${s.zeroHoursCount > 0
                      ? `<span class="text-fire-700 font-semibold">⚠ ${s.zeroHoursCount} novo(s) com 0h bloqueado(s)</span>`
                      : (ok ? '<span class="text-emerald-700 font-semibold">✓ Cobertura NBR atendida</span>' : `<span class="text-fire-700 font-semibold">Falta ${s.deficit} brigadista(s)</span>`)
                    }
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Atenção Imediata (Treinamentos 0h/Atrasados + Extintores <=30d) -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6 flex flex-col gap-5">
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 class="font-display font-bold text-base text-navy-900">Prioridade: Treinamentos Pendentes (${urgentPeople.length})</h2>
              <button onclick="navigate('training')" class="text-xs font-semibold text-fire-700 hover:underline whitespace-nowrap shrink-0">Abrir guia completa →</button>
            </div>
            <div class="space-y-2.5 max-h-[250px] overflow-y-auto pr-0.5">
              ${urgentPeople.length === 0 ? `
                <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold text-center">✓ Todos os brigadistas estão com treinamento em dia!</div>
              ` : urgentPeople.map(m => `
                <div class="p-3 rounded-xl border border-red-200/80 bg-fire-50/40 flex flex-wrap items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2.5 min-w-0 flex-1">
                    <img src="${m.photo}" alt="${escapeHtml(m.name)}" class="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"/>
                    <div class="min-w-0">
                      <div class="font-bold text-xs text-navy-900 truncate">${escapeHtml(m.name)}</div>
                      <div class="text-[11px] text-slate-500 truncate">${escapeHtml(m.departmentName)} · ${m.totalHours}h acumuladas</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
                    ${getTrainingBadgeHTML(m)}
                    <button onclick="openLogTrainingModal('${m.id}')" class="px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-emerald-600 text-white text-[11px] font-semibold transition whitespace-nowrap">
                      + Treinar
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="pt-4 border-t border-slate-100">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 class="font-display font-bold text-sm text-navy-900">Extintores Críticos ou ≤30 Dias (${urgentExts.length})</h2>
              <button onclick="navigate('map')" class="text-xs font-semibold text-navy-800 hover:underline whitespace-nowrap shrink-0">Ver na planta →</button>
            </div>
            <div class="space-y-2">
              ${urgentExts.length === 0 ? `
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 text-center">✓ Todos os 12 extintores operacionais e em dia.</div>
              ` : urgentExts.map(ext => `
                <div class="p-2.5 rounded-xl border border-red-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="min-w-0">
                    <span class="font-mono font-bold text-fire-700">${ext.code}</span>
                    <span class="font-semibold text-navy-900 ml-1">${escapeHtml(AGENT_TYPES[ext.agent].label)}</span>
                    <div class="text-[11px] text-slate-500 truncate">${escapeHtml(ext.locationDesc)}</div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    ${getExtHealthBadgeHTML(ext.health)}
                    <button onclick="navigate('map', { mapSelectedItem: { kind: 'ext', id: '${ext.id}' } })" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-navy-900 hover:text-white font-semibold text-[11px] transition">Mapa →</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- Row 1.5: Conformidade Legal Corporativa (AVCB + Matriz por Turno + Preventivos Mensais) -->
      <section class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        <!-- Matriz Real por Turno + AVCB -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="font-display font-bold text-base text-navy-900">Cobertura por Turno &amp; Licença AVCB (NBR 14276)</h2>
              <p class="text-xs text-slate-600 mt-0.5">Visão real de brigadistas aptos por turno (Manhã, Tarde e Noite) e validade legal da planta.</p>
            </div>
            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
              AVCB Vigente · ${a.avcbDaysLeft}d
            </span>
          </div>

          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div><span class="text-slate-600">Licença:</span> <strong class="font-mono text-navy-900">${escapeHtml(BUILDING_LICENSE.avcbNumber)}</strong></div>
            <div><span class="text-slate-600">Validade:</span> <strong class="font-mono text-emerald-700">${formatDateBR(BUILDING_LICENSE.expiresAt)}</strong></div>
            <div><span class="text-slate-600">Plano PAE:</span> <strong class="text-navy-900">${escapeHtml(BUILDING_LICENSE.paeRevision)}</strong></div>
            <div><span class="text-slate-600">RT:</span> <strong class="text-navy-900">${escapeHtml(BUILDING_LICENSE.rtReg)}</strong></div>
          </div>

          <div class="overflow-x-auto rounded-xl border border-slate-200">
            <table class="w-full text-left text-xs border-collapse">
              <thead class="bg-slate-50 text-[10.5px] uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th class="py-2 px-3">Setor</th>
                  <th class="py-2 px-2.5 text-center">Manhã</th>
                  <th class="py-2 px-2.5 text-center">Tarde</th>
                  <th class="py-2 px-2.5 text-center">Noite</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${a.shiftMatrix.map(s => `
                  <tr>
                    <td class="py-2 px-3 font-semibold text-navy-900">${escapeHtml(s.shortName)}</td>
                    ${['Manhã', 'Tarde', 'Noite'].map(sh => {
                      const c = s.perShift[sh];
                      const cls = c.aptos > 0 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-fire-700 border-red-200';
                      return `<td class="py-2 px-2 text-center"><span class="inline-block px-2 py-0.5 rounded-md font-mono font-bold text-[11px] border ${cls}">${c.aptos} apto${c.aptos === 1 ? '' : 's'}</span></td>`;
                    }).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Checklist Mensal de Sistemas Preventivos (além dos extintores) -->
        <div class="xl:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display font-bold text-base text-navy-900">Sistemas Preventivos da Garagem (Inspeção Mensal)</h2>
              <p class="text-xs text-slate-600 mt-0.5">Hidrantes, mangueiras, iluminação de emergência, alarme, cortes e DEA.</p>
            </div>
            <button onclick="openSupabaseGuideModal()" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold transition whitespace-nowrap">
              SQL Supabase →
            </button>
          </div>
          <div class="space-y-2">
            ${(appState.preventiveSystems || []).map(ps => {
              const isOk = ps.status === 'OK';
              return `
                <div class="p-2.5 rounded-xl border ${isOk ? 'bg-slate-50/70 border-slate-200/80' : 'bg-amber-50 border-amber-300'} flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="px-1.5 py-0.5 rounded bg-navy-900 text-white font-mono text-[10px] font-bold">${escapeHtml(ps.code)}</span>
                      <span class="font-bold text-navy-900">${escapeHtml(ps.name)}</span>
                      <span class="text-[10px] font-mono text-slate-600">${escapeHtml(ps.norm)}</span>
                    </div>
                    <div class="text-[11px] text-slate-600 mt-0.5">${escapeHtml(ps.note)} · Próx.: <span class="font-mono font-semibold">${formatDateBR(ps.nextDue)}</span></div>
                  </div>
                  <button onclick="markPreventiveSystemChecked('${ps.id}')" class="min-h-[36px] px-2.5 py-1 rounded-lg ${isOk ? 'bg-white hover:bg-emerald-700 hover:text-white border border-slate-200 text-slate-700' : 'bg-amber-700 hover:bg-emerald-700 text-white'} font-bold text-[11px] transition shrink-0 whitespace-nowrap">
                    ${isOk ? '✓ OK · Rever' : '⚠ Vistoriar Hoje'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- Row 2: Histórico de Simulados & Tempo de Evacuação -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 class="font-display font-bold text-base text-navy-900">Histórico de Simulados & Ocorrências (Tempo de Evacuação)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Meta de abandono seguro até o Ponto de Encontro: abaixo de 03:00 min.</p>
          </div>
          <button onclick="navigate('emergency')" class="px-3 py-1.5 rounded-xl bg-navy-900 hover:bg-fire-600 text-white text-xs font-semibold transition whitespace-nowrap">
            🧪 Iniciar Novo Simulado
          </button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          ${appState.drills.slice(0, 3).map(d => {
            const sec = getSectorById(d.sectorId);
            const fast = d.durationSec <= 180;
            return `
              <div class="rounded-xl p-4 border ${d.type === 'Emergência Real' ? 'bg-fire-50/70 border-red-300' : 'bg-slate-50/70 border-slate-200'}">
                <div class="flex items-center justify-between gap-2 mb-1.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${d.type === 'Emergência Real' ? 'bg-fire-600 text-white' : 'bg-navy-900 text-white'}">${escapeHtml(d.type)}</span>
                  <span class="font-mono text-[11px] text-slate-500">${formatDateBR(d.date)}</span>
                </div>
                <div class="font-display font-bold text-sm text-navy-900">${escapeHtml(d.incident)}</div>
                <div class="text-[11px] text-slate-500">${escapeHtml(sec.shortName)} · ${d.participants} pessoas evacuadas</div>
                <div class="mt-3 pt-2.5 border-t border-slate-200/80 flex items-center justify-between">
                  <span class="text-[11px] text-slate-500">Tempo evacuação:</span>
                  <span class="font-mono font-extrabold text-sm ${fast ? 'text-emerald-700' : 'text-amber-700'}">${formatDurationMMSS(d.durationSec)}</span>
                </div>
                ${d.notes ? `<div class="text-[11px] text-slate-600 mt-1.5 leading-snug">${escapeHtml(d.notes)}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </section>
    </div>
  `;
}

// ============================================================================
// VIEW 2: PLANTA BAIXA INTERATIVA (EXTINTORES, SAÍDAS, ROTAS & UPLOAD REAL)
// ============================================================================
function setMapMode(mode) {
  uiState.mapMode = mode;
  renderMain();
}

function initFloorplan3DCanvas() {
  if (typeof Floorplan3D === 'undefined') return;
  const a = computeBrigadeAnalytics(appState);
  const visibleExts = a.extEvaluated.filter(e => uiState.mapAgentFilter === 'ALL' || e.agent === uiState.mapAgentFilter);
  Floorplan3D.mount('floorplan-3d-canvas', {
    extinguishers: visibleExts,
    exits: FLOORPLAN_EXITS,
    criticals: FLOORPLAN_CRITICAL,
    assemblyPoint: ASSEMBLY_POINT,
    selectedItem: uiState.mapSelectedItem,
    layerFlags: uiState.mapLayers,
    onSelect: (kind, id) => {
      selectMapItem(kind, id);
    }
  });
}

function toggle3DAutoRotate() {
  if (typeof Floorplan3D === 'undefined') return;
  const on = Floorplan3D.toggleAutoRotate();
  const btn = document.getElementById('btn-3d-autorotate');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.className = `min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
      on ? 'bg-emerald-500 text-navy-950' : 'text-white/90 hover:bg-white/15'
    }`;
    btn.textContent = on ? 'Pausar 360°' : 'Tour 360°';
  }
}

function toggle3DEmergencyNight() {
  if (typeof Floorplan3D === 'undefined') return;
  const dark = Floorplan3D.toggleEmergencyNight();
  const btn = document.getElementById('btn-3d-night');
  if (btn) {
    btn.setAttribute('aria-pressed', String(dark));
    btn.className = `min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
      dark ? 'bg-fire-700 text-white shadow-fireGlow' : 'text-white/90 hover:bg-white/15'
    }`;
    btn.textContent = dark ? 'Noturno ON' : 'Modo Noturno';
  }
}

function toggle3DFireSim() {
  if (typeof Floorplan3D === 'undefined') return;
  const on = Floorplan3D.toggleFireSim(uiState.emergencySectorId || 'sec-aba');
  const btn = document.getElementById('btn-3d-firesim');
  const nightBtn = document.getElementById('btn-3d-night');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.className = `min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition pointer-events-auto whitespace-nowrap ${
      on ? 'bg-amber-400 text-navy-950 border-amber-200 shadow-lg' : 'bg-navy-950/85 hover:bg-fire-700 text-white border-white/20 shadow-lg'
    }`;
    btn.textContent = on ? '🔥 Foco 3D ATIVO (Parar)' : '🔥 Simular Foco 3D';
  }
  if (nightBtn) {
    nightBtn.setAttribute('aria-pressed', String(on));
    nightBtn.className = `min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
      on ? 'bg-fire-700 text-white shadow-fireGlow' : 'text-white/90 hover:bg-white/15'
    }`;
    nightBtn.textContent = on ? 'Noturno ON' : 'Modo Noturno';
  }
  if (on) {
    showToast('Simulação 3D de Foco Ativa!', 'Rotas de fuga e iluminação de emergência S1–S4 ativadas em modo noturno.', 'danger');
  }
}

function toggle3DLabels() {
  if (typeof Floorplan3D === 'undefined') return;
  const on = Floorplan3D.toggleLabels();
  const btn = document.getElementById('btn-3d-labels');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.className = `min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
      on ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/15'
    }`;
  }
}

function focusCritical3D() {
  const a = computeBrigadeAnalytics(appState);
  const target = a.extCriticos[0] || a.extAlerta30[0] || a.extEvaluated[0];
  if (!target) return;
  selectMapItem('ext', target.id);
}

function toggleMapLayer(key) {
  uiState.mapLayers[key] = !uiState.mapLayers[key];
  if (uiState.view === 'map' && uiState.mapMode === '3d' && typeof Floorplan3D !== 'undefined') {
    Floorplan3D.setLayerFlags(uiState.mapLayers);
    const btn = document.getElementById(`btn-layer-${key}`);
    if (btn) btn.setAttribute('aria-pressed', String(uiState.mapLayers[key]));
    renderMain();
    return;
  }
  renderMain();
}

function setMapAgentFilter(agent) {
  uiState.mapAgentFilter = agent;
  renderMain();
}

function setMapZoom(delta) {
  if (delta === 0) uiState.mapZoom = 1;
  else uiState.mapZoom = Math.max(0.85, Math.min(1.85, Number((uiState.mapZoom + delta).toFixed(2))));
  renderMain();
}

function buildMapDetailHTML() {
  const a = computeBrigadeAnalytics(appState);
  const sel = uiState.mapSelectedItem || { kind: 'ext', id: 'ext-08' };
  if (sel.kind === 'ext') {
    const ext = a.extEvaluated.find(e => e.id === sel.id) || a.extEvaluated[0];
    const ag = AGENT_TYPES[ext.agent];
    const sec = getSectorById(ext.sectorId);
    return `
      <div class="space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-md font-mono font-extrabold text-xs text-white" style="background:${ag.badgeBg}">${ext.code} · ${ag.code}</span>
              ${getExtHealthBadgeHTML(ext.health)}
            </div>
            <h3 class="font-display font-extrabold text-base text-navy-900 mt-1.5 leading-snug">${escapeHtml(ag.label)} (${escapeHtml(ext.capacity)})</h3>
            <div class="text-xs text-slate-700 mt-0.5">${escapeHtml(ext.locationDesc)}</div>
            <div class="text-[11px] text-slate-600 mt-0.5">Setor: ${escapeHtml(sec.name)}</div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
          <div class="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">Classes de Incêndio Atendidas</div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${ag.classes.map(c => `<span class="w-7 h-7 rounded-lg bg-navy-900 text-white font-mono font-extrabold text-xs flex items-center justify-center">${c}</span>`).join('')}
            <span class="text-xs font-medium text-slate-700 ml-1">${escapeHtml(ag.classesDesc)}</span>
          </div>
          <div class="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1.5">
            ⚠ ${escapeHtml(ag.warning)}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div class="text-[10px] uppercase font-bold text-slate-600">Recarga Anual</div>
            <div class="font-mono font-bold mt-0.5 ${diffDaysFromToday(ext.rechargeDue) <= 30 ? 'text-fire-700' : 'text-navy-900'}">${formatDateBR(ext.rechargeDue)}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div class="text-[10px] uppercase font-bold text-slate-600">Teste Hidrostático</div>
            <div class="font-mono font-bold text-navy-900 mt-0.5">${formatDateBR(ext.hydrostaticDue)}</div>
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-fire-50/70 border border-red-200/80 space-y-2">
          <div class="text-[11px] font-display font-extrabold uppercase text-fire-700">Como Usar em 3 Passos (Emergência)</div>
          <ol class="space-y-1.5 text-xs text-slate-800">
            ${ag.howToUse.map((step, i) => `<li class="flex items-start gap-2"><span class="w-5 h-5 rounded-full bg-fire-700 text-white font-mono font-bold text-[10.5px] flex items-center justify-center shrink-0">${i + 1}</span><span>${escapeHtml(step)}</span></li>`).join('')}
          </ol>
        </div>

        <button onclick="markExtinguisherInspected('${ext.id}')" class="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-display font-bold text-xs transition">
          ✓ Registrar Inspeção Mensal / Recarga OK Hoje
        </button>
      </div>
    `;
  } else if (sel.kind === 'exit') {
    const ex = FLOORPLAN_EXITS.find(x => x.id === sel.id) || FLOORPLAN_EXITS[0];
    return `
      <div class="space-y-3">
        <span class="px-2.5 py-1 rounded-md bg-emerald-700 text-white font-mono font-bold text-xs">SAÍDA DE EMERGÊNCIA · ${ex.code}</span>
        <h3 class="font-display font-extrabold text-base text-navy-900">${escapeHtml(ex.name)}</h3>
        <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(ex.desc)}</p>
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          ✓ Porta com abertura no sentido da fuga, iluminação de emergência autônoma e rota sinalizada até o <strong>Ponto de Encontro (PE)</strong>.
        </div>
      </div>
    `;
  } else if (sel.kind === 'critical') {
    const cr = FLOORPLAN_CRITICAL.find(x => x.id === sel.id) || FLOORPLAN_CRITICAL[0];
    return `
      <div class="space-y-3">
        <span class="px-2.5 py-1 rounded-md bg-amber-700 text-white font-mono font-bold text-xs">${cr.type === 'HIDRANTE' ? 'HIDRANTE / BOTOEIRA' : 'CORTE DE EMERGÊNCIA'} · ${cr.code}</span>
        <h3 class="font-display font-extrabold text-base text-navy-900">${escapeHtml(cr.name)}</h3>
        <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(cr.desc)}</p>
      </div>
    `;
  }
  return `
    <div class="space-y-3">
      <span class="px-2.5 py-1 rounded-md bg-emerald-700 text-white font-mono font-bold text-xs">PONTO DE ENCONTRO (PE)</span>
      <h3 class="font-display font-extrabold text-base text-navy-900">${escapeHtml(ASSEMBLY_POINT.name)}</h3>
      <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(ASSEMBLY_POINT.desc)}</p>
      <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
        <strong>PE Secundário (vento desfavorável):</strong> ${escapeHtml(BUILDING_LICENSE.secondaryAssemblyPoint)}
      </div>
      <button onclick="navigate('emergency')" class="w-full min-h-[44px] px-4 py-2 rounded-xl bg-navy-900 hover:bg-fire-700 text-white font-bold text-xs transition">
        Abrir Checklist de Chamada no PE →
      </button>
    </div>
  `;
}

// Atualização sem flicker: no modo 3D atualiza só o painel lateral + foca no WebGL sem desmontar o canvas!
function selectMapItem(kind, id) {
  uiState.mapSelectedItem = { kind, id };
  if (uiState.view === 'map' && uiState.mapMode === '3d' && typeof Floorplan3D !== 'undefined') {
    const detailPanel = document.getElementById('map-detail-panel');
    if (detailPanel) {
      detailPanel.innerHTML = buildMapDetailHTML();
      Floorplan3D.setSelected(kind, id);
      return;
    }
  }
  renderMain();
}

function markPreventiveSystemChecked(psId) {
  const ps = (appState.preventiveSystems || []).find(x => x.id === psId);
  if (!ps) return;
  ps.status = 'OK';
  ps.lastCheck = getTodayISO();
  ps.nextDue = addDaysISO(30);
  saveBrigadeState(appState);
  renderAll();
  showToast(`${ps.code} Vistoriado!`, `${ps.name} marcado como operacional (próxima revisão em 30 dias).`, 'success');
}

function handleFloorplanUpload(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    appState.customFloorplanDataUrl = ev.target.result;
    saveBrigadeState(appState);
    renderMain();
    showToast('Planta Real Carregada!', 'Os pinos de extintores, saídas e rotas continuam ativos sobre sua imagem.', 'success');
  };
  reader.readAsDataURL(file);
}

function clearCustomFloorplan() {
  appState.customFloorplanDataUrl = null;
  saveBrigadeState(appState);
  renderMain();
  showToast('Planta Modelo Restaurada', 'Voltando para a planta baixa vetorial da garagem Expresso Planalto.', 'info');
}

function markExtinguisherInspected(extId) {
  const ext = appState.extinguishers.find(e => e.id === extId);
  if (!ext) return;
  ext.lastInspection = getTodayISO();
  ext.pressureOk = true;
  ext.sealOk = true;
  if (diffDaysFromToday(ext.rechargeDue) <= 30) {
    ext.rechargeDue = addDaysISO(365);
  }
  saveBrigadeState(appState);
  renderAll();
  showToast(`${ext.code} Regularizado!`, 'Vistoria registrada e recarga atualizada por +365 dias.', 'success');
}

function renderMapView() {
  const a = computeBrigadeAnalytics(appState);
  const visibleExts = a.extEvaluated.filter(e => uiState.mapAgentFilter === 'ALL' || e.agent === uiState.mapAgentFilter);
  const detailHTML = buildMapDetailHTML();
  const flags3d = typeof Floorplan3D !== 'undefined' ? Floorplan3D.getFlags() : { emergencyNightMode: false, autoRotate: false, showLabels: true, fireSimActive: false };

  return `
    <div class="animate-view space-y-5">
      <!-- Header + Upload Real Floorplan -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Gêmeo Digital 3D &amp; Planta Baixa · Garagem Expresso Planalto</h1>
          <p class="text-xs text-slate-600 mt-1">Auditoria em tempo real dos 12 extintores, rotas de fuga, frota Urbano Itaquá e pontos de corte de emergência.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <!-- 2D / 3D Switcher -->
          <div class="inline-flex rounded-xl bg-white p-1 border border-slate-200 shadow-sm">
            <button onclick="setMapMode('2d')" aria-pressed="${uiState.mapMode === '2d'}" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-display font-bold transition whitespace-nowrap ${
              uiState.mapMode === '2d' ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-600 hover:text-navy-900'
            }">Planta 2D</button>
            <button onclick="setMapMode('3d')" aria-pressed="${uiState.mapMode === '3d'}" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-display font-bold transition whitespace-nowrap ${
              uiState.mapMode === '3d' ? 'bg-gradient-to-r from-navy-900 to-blue-700 text-white shadow-sm' : 'text-slate-600 hover:text-navy-900'
            }">Gêmeo 3D</button>
          </div>
          <label class="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap focus-within:ring-2 focus-within:ring-sky-400">
            <span>Subir Planta Real</span>
            <input type="file" accept="image/*" onchange="handleFloorplanUpload(this); this.value='';" class="sr-only"/>
          </label>
          ${appState.customFloorplanDataUrl ? `
            <button onclick="clearCustomFloorplan()" class="min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition">
              Restaurar Planta
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Layer Toggles & Agent Filter Bar (Scrollable horizontal on mobile so 3D map sits above the fold!) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-card p-3 sm:p-4 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
            ${[
              { k: 'extinguishers', label: 'Extintores (12)', onClass: 'bg-fire-700 text-white border-fire-700' },
              { k: 'exits', label: 'Saídas (4)', onClass: 'bg-emerald-700 text-white border-emerald-700' },
              { k: 'routes', label: 'Rotas de Fuga', onClass: 'bg-emerald-800 text-white border-emerald-800' },
              { k: 'critical', label: 'Hidrantes/Cortes', onClass: 'bg-amber-700 text-white border-amber-700' },
              { k: 'assembly', label: 'Ponto Encontro', onClass: 'bg-navy-900 text-white border-navy-900' }
            ].map(l => `
              <button id="btn-layer-${l.k}" onclick="toggleMapLayer('${l.k}')" aria-pressed="${Boolean(uiState.mapLayers[l.k])}" class="min-h-[36px] px-3 py-1.5 rounded-full text-[11px] font-bold border transition whitespace-nowrap shrink-0 ${
                uiState.mapLayers[l.k] ? l.onClass : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }">${l.label}</button>
            `).join('')}
          </div>
          ${uiState.mapMode === '2d' ? `
            <div class="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
              <button onclick="setMapZoom(-0.2)" aria-label="Diminuir zoom da planta 2D" class="w-9 h-9 rounded-lg bg-white hover:bg-slate-50 font-mono font-bold text-sm text-navy-900 shadow-sm">−</button>
              <button onclick="setMapZoom(0)" class="px-2 h-9 rounded-lg text-[11px] font-mono font-bold text-slate-700">${Math.round(uiState.mapZoom * 100)}%</button>
              <button onclick="setMapZoom(0.2)" aria-label="Aumentar zoom da planta 2D" class="w-9 h-9 rounded-lg bg-white hover:bg-slate-50 font-mono font-bold text-sm text-navy-900 shadow-sm">+</button>
            </div>
          ` : ''}
        </div>

        <!-- Extinguisher Agent Filter -->
        <div class="flex items-center gap-1.5 pt-2 border-t border-slate-100 text-[11px] overflow-x-auto pb-0.5">
          <span class="font-bold text-slate-600 uppercase mr-1 shrink-0">Agente:</span>
          ${[
            { k: 'ALL', lbl: 'Todos (12)' },
            { k: 'PQS', lbl: 'PQS ABC (4)' },
            { k: 'CO2', lbl: 'CO₂ Elétrica/TI (3)' },
            { k: 'ESP', lbl: 'Espuma Diesel (3)' },
            { k: 'H2O', lbl: 'Água Classe A (2)' }
          ].map(f => `
            <button onclick="setMapAgentFilter('${f.k}')" aria-pressed="${uiState.mapAgentFilter === f.k}" class="min-h-[34px] px-2.5 py-1 rounded-lg font-semibold border transition whitespace-nowrap shrink-0 ${
              uiState.mapAgentFilter === f.k ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }">${f.lbl}</button>
          `).join('')}
        </div>
      </div>

      <!-- Map Canvas (8 cols) + Selected Pin Detail Card (4 cols) -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div class="xl:col-span-8 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-2.5 sm:p-4 overflow-hidden">
          ${uiState.mapMode === '3d' ? `
            <!-- 3D Next-Gen Digital Twin Viewport -->
            <div class="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
              <!-- Top Telemetry Watermark + Emergency Sim & Critical Focus -->
              <div class="absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div class="px-2.5 py-1.5 rounded-xl bg-navy-950/80 backdrop-blur-md text-slate-200 text-[10px] font-mono font-semibold border border-white/15 shadow-lg pointer-events-auto">
                  <span class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1 align-middle"></span>DIGITAL TWIN · 5 SETORES · 12 EXTINTORES · 4 SAÍDAS
                </div>
                <div class="flex items-center gap-1.5 pointer-events-auto">
                  <button id="btn-3d-firesim" onclick="toggle3DFireSim()" aria-pressed="${flags3d.fireSimActive}" class="min-h-[36px] px-3 py-1.5 rounded-xl ${flags3d.fireSimActive ? 'bg-amber-400 text-navy-950 border-amber-200' : 'bg-navy-950/85 hover:bg-fire-700 text-white border-white/20'} text-[11px] font-extrabold border shadow-lg transition whitespace-nowrap">
                    ${flags3d.fireSimActive ? '🔥 Foco 3D ATIVO (Parar)' : '🔥 Simular Foco 3D'}
                  </button>
                  <button onclick="focusCritical3D()" class="min-h-[36px] px-3 py-1.5 rounded-xl bg-fire-700 hover:bg-fire-600 text-white text-[11px] font-bold shadow-fireGlow border border-white/20 transition whitespace-nowrap">
                    🎯 Extintor Crítico
                  </button>
                </div>
              </div>

              <!-- WebGL 3D Canvas -->
              <div id="floorplan-3d-canvas" role="region" aria-label="Maquete 3D da garagem Expresso Planalto. Use o inventário abaixo para navegação por teclado." class="w-full h-[420px] sm:h-[530px] relative">
                <div class="absolute inset-0 flex items-center justify-center text-xs text-slate-600">Carregando Gêmeo Digital 3D...</div>
              </div>

              <!-- Bottom Floating Glassmorphism HUD (Sector Quick-Fly + Camera Presets) -->
              <div class="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
                <!-- Sector Quick-Fly Chips -->
                <div class="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-navy-950/75 backdrop-blur-md border border-white/15 shadow-lg pointer-events-auto max-w-full overflow-x-auto">
                  <span class="text-[9.5px] font-mono uppercase text-slate-300 px-1 shrink-0">Voar p/:</span>
                  ${[
                    { id: 'sec-aba', lbl: 'Diesel' },
                    { id: 'sec-ofi', lbl: 'Oficina' },
                    { id: 'sec-ele', lbl: 'Elétrica' },
                    { id: 'sec-alm', lbl: 'Almox.' },
                    { id: 'sec-adm', lbl: 'TI/CCO' },
                    { id: 'pe', lbl: 'Ponto Enc.' }
                  ].map(sc => `
                    <button onclick="Floorplan3D.focusSector('${sc.id}')" class="min-h-[30px] px-2 py-1 rounded-lg text-[10.5px] font-semibold text-slate-100 hover:bg-sky-500/30 hover:text-white transition whitespace-nowrap shrink-0">${sc.lbl}</button>
                  `).join('')}
                </div>

                <!-- Primary Camera Controls -->
                <div class="inline-flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-navy-950/85 backdrop-blur-md border border-white/15 shadow-2xl pointer-events-auto max-w-full overflow-x-auto">
                  <button onclick="Floorplan3D.setPreset('iso')" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white/95 hover:bg-white/15 transition whitespace-nowrap shrink-0">Isométrica</button>
                  <button onclick="Floorplan3D.setPreset('top')" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white/95 hover:bg-white/15 transition whitespace-nowrap shrink-0">Topo</button>
                  <button onclick="Floorplan3D.setPreset('garage')" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white/95 hover:bg-white/15 transition whitespace-nowrap shrink-0">Frota</button>
                  <span class="w-px h-4 bg-white/15 mx-0.5 shrink-0"></span>
                  <button id="btn-3d-night" onclick="toggle3DEmergencyNight()" aria-pressed="${flags3d.emergencyNightMode}" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${flags3d.emergencyNightMode ? 'bg-fire-700 text-white shadow-fireGlow' : 'text-white/95 hover:bg-white/15'} transition whitespace-nowrap shrink-0">
                    ${flags3d.emergencyNightMode ? 'Noturno ON' : 'Modo Noturno'}
                  </button>
                  <button id="btn-3d-autorotate" onclick="toggle3DAutoRotate()" aria-pressed="${flags3d.autoRotate}" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${flags3d.autoRotate ? 'bg-emerald-500 text-navy-950' : 'text-white/95 hover:bg-white/15'} transition whitespace-nowrap shrink-0">
                    ${flags3d.autoRotate ? 'Pausar 360°' : 'Tour 360°'}
                  </button>
                  <button id="btn-3d-labels" onclick="toggle3DLabels()" aria-pressed="${flags3d.showLabels}" class="min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${flags3d.showLabels ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/15'} transition whitespace-nowrap shrink-0">Rótulos</button>
                  <span class="w-px h-4 bg-white/15 mx-0.5 shrink-0"></span>
                  <button onclick="Floorplan3D.zoom(-12)" aria-label="Aproximar câmera 3D" class="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-mono font-bold text-white text-sm shrink-0">+</button>
                  <button onclick="Floorplan3D.zoom(12)" aria-label="Afastar câmera 3D" class="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-mono font-bold text-white text-sm shrink-0">−</button>
                </div>
              </div>
            </div>
          ` : `
          <div class="overflow-auto rounded-xl border border-slate-200 bg-slate-100 max-h-[540px]">
            <div style="width:${Math.round(uiState.mapZoom * 100)}%; min-width:100%;" class="transition-all duration-200">
              <svg viewBox="0 0 1000 620" class="w-full h-auto block select-none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="gridPattern" width="25" height="25" patternUnits="userSpaceOnUse">
                    <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#E2E8F0" stroke-width="0.7"/>
                  </pattern>
                  <marker id="arrowGreen" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#16A34A"/>
                  </marker>
                </defs>

                <!-- Background: Custom Uploaded Floorplan OR Crisp Vector Garagem Blueprint -->
                ${appState.customFloorplanDataUrl ? `
                  <rect width="1000" height="620" fill="#F8FAFC"/>
                  <image href="${appState.customFloorplanDataUrl}" x="0" y="0" width="1000" height="620" preserveAspectRatio="xMidYMid meet"/>
                ` : `
                  <rect width="1000" height="620" fill="#F8FAFC"/>
                  <rect width="1000" height="620" fill="url(#gridPattern)"/>

                  <!-- Área Externa / Via de Acesso & Praça Ponto de Encontro -->
                  <rect x="20" y="478" width="960" height="128" rx="14" fill="#ECFDF5" stroke="#86EFAC" stroke-width="1.5" stroke-dasharray="6 4"/>
                  <text x="38" y="502" fill="#15803D" font-size="11" font-weight="700" font-family="Inter">ÁREA EXTERNA SEGURA · VIA DE ACESSO PORTARIA (AFASTADA &gt;40m DOS TANQUES)</text>

                  <!-- Parede Externa do Galpão Principal -->
                  <rect x="75" y="42" width="870" height="418" rx="10" fill="#FFFFFF" stroke="#0F1F44" stroke-width="4"/>

                  <!-- SETOR 1: ALMOXARIFADO & PNEUS (Topo Esquerda) -->
                  <rect x="77" y="44" width="235" height="225" fill="#EFF6FF" stroke="#93C5FD" stroke-width="2"/>
                  <text x="92" y="68" fill="#1E3A8A" font-size="13" font-weight="800" font-family="Plus Jakarta Sans">ALMOXARIFADO &amp; PNEUS</text>
                  <text x="92" y="84" fill="#64748B" font-size="10" font-family="JetBrains Mono">Risco Médio · Classe A/B</text>
                  <!-- Prateleiras -->
                  <rect x="95" y="102" width="85" height="20" rx="3" fill="#DBEAFE" stroke="#60A5FA"/>
                  <rect x="95" y="132" width="85" height="20" rx="3" fill="#DBEAFE" stroke="#60A5FA"/>
                  <rect x="210" y="102" width="80" height="60" rx="4" fill="#E0E7FF" stroke="#818CF8"/>
                  <text x="250" y="136" text-anchor="middle" fill="#4338CA" font-size="9.5" font-weight="700">PNEUS</text>

                  <!-- SETOR 2: ADMINISTRATIVO & TI (Baixo Esquerda) -->
                  <rect x="77" y="269" width="235" height="189" fill="#F0FDFA" stroke="#5EEAD4" stroke-width="2"/>
                  <text x="92" y="293" fill="#0F766E" font-size="13" font-weight="800" font-family="Plus Jakarta Sans">ADMINISTRATIVO &amp; TI</text>
                  <text x="92" y="309" fill="#64748B" font-size="10" font-family="JetBrains Mono">Risco Baixo · Sala i9/CCO</text>
                  <rect x="92" y="324" width="82" height="58" rx="4" fill="#CCFBF1" stroke="#14B8A6"/>
                  <text x="133" y="357" text-anchor="middle" fill="#115E59" font-size="10" font-weight="700">TI / RACK</text>

                  <!-- SETOR 3: OFICINA MECÂNICA (Topo Centro) -->
                  <rect x="312" y="44" width="275" height="238" fill="#FFF7ED" stroke="#FDBA74" stroke-width="2"/>
                  <text x="328" y="68" fill="#9A3412" font-size="13" font-weight="800" font-family="Plus Jakarta Sans">OFICINA MECÂNICA</text>
                  <text x="328" y="84" fill="#64748B" font-size="10" font-family="JetBrains Mono">Risco Alto · Boxes &amp; Valas</text>
                  <!-- Boxes de ônibus -->
                  <rect x="330" y="100" width="70" height="115" rx="6" fill="#FFEDD5" stroke="#FB923C" stroke-dasharray="4 3"/>
                  <text x="365" y="162" text-anchor="middle" fill="#9A3412" font-size="10" font-weight="700">BOX 01</text>
                  <rect x="415" y="100" width="70" height="115" rx="6" fill="#FFEDD5" stroke="#FB923C" stroke-dasharray="4 3"/>
                  <text x="450" y="162" text-anchor="middle" fill="#9A3412" font-size="10" font-weight="700">VALA ÓLEO</text>
                  <rect x="500" y="100" width="70" height="115" rx="6" fill="#FFEDD5" stroke="#FB923C" stroke-dasharray="4 3"/>
                  <text x="535" y="162" text-anchor="middle" fill="#9A3412" font-size="10" font-weight="700">BOX 03</text>

                  <!-- SETOR 4: OFICINA ELÉTRICA & SUBESTAÇÃO (Baixo Centro) -->
                  <rect x="312" y="282" width="275" height="176" fill="#FEFCE8" stroke="#FDE047" stroke-width="2"/>
                  <text x="328" y="306" fill="#854D0E" font-size="13" font-weight="800" font-family="Plus Jakarta Sans">ELÉTRICA &amp; SUBESTAÇÃO</text>
                  <text x="328" y="322" fill="#64748B" font-size="10" font-family="JetBrains Mono">Risco Alto · NR-10 / Baterias</text>
                  <rect x="478" y="340" width="92" height="68" rx="4" fill="#FEF08A" stroke="#CA8A04"/>
                  <text x="524" y="378" text-anchor="middle" fill="#713F12" font-size="10" font-weight="800">SUBESTAÇÃO</text>

                  <!-- SETOR 5: ABASTECIMENTO & PÁTIO DIESEL (Direita) -->
                  <rect x="587" y="44" width="356" height="414" fill="#FEF2F2" stroke="#FCA5A5" stroke-width="2"/>
                  <text x="605" y="68" fill="#991B1B" font-size="13" font-weight="800" font-family="Plus Jakarta Sans">ABASTECIMENTO &amp; PÁTIO DIESEL</text>
                  <text x="605" y="84" fill="#7F1D1D" font-size="10" font-family="JetBrains Mono">Risco Alto · Líquidos Inflamáveis (Classe B)</text>
                  <!-- Ilha Bombas + Tanque -->
                  <rect x="655" y="112" width="140" height="48" rx="8" fill="#FEE2E2" stroke="#DC2626" stroke-width="2"/>
                  <text x="725" y="140" text-anchor="middle" fill="#991B1B" font-size="11" font-weight="800">⛽ ILHA DIESEL</text>
                  <rect x="830" y="112" width="94" height="92" rx="10" fill="#FECACA" stroke="#B91C1C" stroke-width="2"/>
                  <text x="877" y="155" text-anchor="middle" fill="#7F1D1D" font-size="10.5" font-weight="800">TANQUE</text>
                  <text x="877" y="170" text-anchor="middle" fill="#7F1D1D" font-size="10" font-weight="700">DIESEL</text>
                  <!-- Vagas ônibus -->
                  <rect x="625" y="255" width="120" height="42" rx="6" fill="#FFFFFF" stroke="#FCA5A5" stroke-dasharray="5 3"/>
                  <text x="685" y="280" text-anchor="middle" fill="#94A3B8" font-size="10" font-weight="600">PISTA ÔNIBUS 01</text>
                  <rect x="625" y="315" width="120" height="42" rx="6" fill="#FFFFFF" stroke="#FCA5A5" stroke-dasharray="5 3"/>
                  <text x="685" y="340" text-anchor="middle" fill="#94A3B8" font-size="10" font-weight="600">PISTA ÔNIBUS 02</text>
                `}

                <!-- LAYER: ROTAS DE FUGA ANIMADAS -->
                ${uiState.mapLayers.routes ? `
                  <g fill="none" stroke="#16A34A" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.92">
                    <!-- Rota Almoxarifado / Adm -> S4 e S1 -> PE -->
                    <path d="M 190 190 L 190 278 L 85 278" class="route-flow" marker-end="url(#arrowGreen)"/>
                    <path d="M 190 278 L 190 435 L 88 455 L 88 560 L 440 560" class="route-flow" marker-end="url(#arrowGreen)"/>
                    <!-- Rota Oficina / Elétrica -> S2 -> PE -->
                    <path d="M 440 195 L 440 452 L 440 540" class="route-flow" marker-end="url(#arrowGreen)"/>
                    <!-- Rota Abastecimento / Pátio -> S3 -> PE -->
                    <path d="M 760 220 L 760 415 L 932 415 L 932 560 L 520 560" class="route-flow" marker-end="url(#arrowGreen)"/>
                  </g>
                ` : ''}

                <!-- LAYER: SAÍDAS DE EMERGÊNCIA -->
                ${uiState.mapLayers.exits ? FLOORPLAN_EXITS.map(ex => {
                  const cx = (ex.x / 100) * 1000;
                  const cy = (ex.y / 100) * 620;
                  const isSel = sel.kind === 'exit' && sel.id === ex.id;
                  return `
                    <g onclick="selectMapItem('exit', '${ex.id}')" class="cursor-pointer">
                      ${isSel ? `<circle cx="${cx}" cy="${cy}" r="22" fill="#16A34A" class="pin-pulse"/>` : ''}
                      <rect x="${cx - 22}" y="${cy - 14}" width="44" height="28" rx="7" fill="#16A34A" stroke="#FFFFFF" stroke-width="2.5"/>
                      <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="800" font-family="JetBrains Mono">${ex.code} 🚪</text>
                    </g>
                  `;
                }).join('') : ''}

                <!-- LAYER: HIDRANTES & CORTES -->
                ${uiState.mapLayers.critical ? FLOORPLAN_CRITICAL.map(cr => {
                  const cx = (cr.x / 100) * 1000;
                  const cy = (cr.y / 100) * 620;
                  const isSel = sel.kind === 'critical' && sel.id === cr.id;
                  const fill = cr.type === 'HIDRANTE' ? '#0284C7' : '#D97706';
                  return `
                    <g onclick="selectMapItem('critical', '${cr.id}')" class="cursor-pointer">
                      ${isSel ? `<circle cx="${cx}" cy="${cy}" r="18" fill="${fill}" class="pin-pulse"/>` : ''}
                      <circle cx="${cx}" cy="${cy}" r="15" fill="${fill}" stroke="#FFFFFF" stroke-width="2.5"/>
                      <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800" font-family="JetBrains Mono">${cr.code}</text>
                    </g>
                  `;
                }).join('') : ''}

                <!-- LAYER: PONTO DE ENCONTRO -->
                ${uiState.mapLayers.assembly ? (() => {
                  const cx = (ASSEMBLY_POINT.x / 100) * 1000;
                  const cy = (ASSEMBLY_POINT.y / 100) * 620;
                  const isSel = sel.kind === 'pe';
                  return `
                    <g onclick="selectMapItem('pe', 'pe-01')" class="cursor-pointer">
                      ${isSel ? `<circle cx="${cx}" cy="${cy}" r="30" fill="#16A34A" class="pin-pulse"/>` : ''}
                      <rect x="${cx - 92}" y="${cy - 20}" width="184" height="40" rx="12" fill="#15803D" stroke="#FFFFFF" stroke-width="3"/>
                      <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#FFFFFF" font-size="12.5" font-weight="800" font-family="Plus Jakarta Sans">🏁 PONTO DE ENCONTRO</text>
                    </g>
                  `;
                })() : ''}

                <!-- LAYER: EXTINTORES (12 PINOS IDENTIFICADOS POR TIPO & ALERTA) -->
                ${uiState.mapLayers.extinguishers ? visibleExts.map(ext => {
                  const cx = (ext.x / 100) * 1000;
                  const cy = (ext.y / 100) * 620;
                  const ag = AGENT_TYPES[ext.agent];
                  const isSel = sel.kind === 'ext' && sel.id === ext.id;
                  const alertRing = ext.health.isRed;
                  return `
                    <g onclick="selectMapItem('ext', '${ext.id}')" class="cursor-pointer">
                      ${(isSel || alertRing) ? `<circle cx="${cx}" cy="${cy}" r="22" fill="${alertRing ? '#DC2626' : ag.badgeBg}" class="pin-pulse"/>` : ''}
                      <circle cx="${cx}" cy="${cy}" r="18" fill="${ag.badgeBg}" stroke="${alertRing ? '#FEF08A' : '#FFFFFF'}" stroke-width="${isSel ? '4' : '2.5'}"/>
                      <text x="${cx}" y="${cy - 1}" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="800" font-family="JetBrains Mono">${ag.code}</text>
                      <text x="${cx}" y="${cy + 9}" text-anchor="middle" fill="#F8FAFC" font-size="7.5" font-weight="700" font-family="JetBrains Mono">${ext.code.replace('EXT-', 'E')}</text>
                      ${alertRing ? `<circle cx="${cx + 14}" cy="${cy - 14}" r="7" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.5"/><text x="${cx + 14}" y="${cy - 11}" text-anchor="middle" fill="#FFFFFF" font-size="9" font-weight="900">!</text>` : ''}
                    </g>
                  `;
                }).join('') : ''}
              </svg>
            </div>
          </div>
          `}

          <!-- Legend Bar -->
          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 px-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-[#DC2626]"></span>PQS ABC</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-[#1E293B]"></span>CO₂ (Elétrica/TI)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-[#0284C7]"></span>Espuma (Diesel)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-[#2563EB]"></span>Água (Classe A)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-emerald-600"></span>Saídas & Rotas de Fuga</span>
            <span class="inline-flex items-center gap-1.5"><span class="px-1 rounded-full bg-fire-600 text-white font-bold text-[9px]">!</span>Vencido / ≤30d</span>
          </div>
        </div>

        <!-- Detail Side Card / Bottom Sheet (updated in-place without tearing down WebGL!) -->
        <div id="map-detail-panel" class="xl:col-span-4 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-5">
          ${detailHTML}
        </div>
      </div>

      <!-- Complete Extinguisher Inventory List (Dual Mobile Cards + Desktop Table) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div class="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-display font-bold text-base text-navy-900">Inventário Completo de Extintores (${visibleExts.length})</h2>
            <p class="text-xs text-slate-500">Toque em qualquer item para localizar imediatamente na planta baixa.</p>
          </div>
        </div>

        <!-- Mobile Cards (< lg) -->
        <div class="lg:hidden divide-y divide-slate-100">
          ${visibleExts.map(ext => {
            const ag = AGENT_TYPES[ext.agent];
            const sec = getSectorById(ext.sectorId);
            return `
              <div onclick="selectMapItem('ext', '${ext.id}'); window.scrollTo({top: 120, behavior: 'smooth'});" class="p-4 space-y-2 text-xs cursor-pointer ${ext.health.isRed ? 'bg-fire-50/60 border-l-4 border-l-fire-600' : 'hover:bg-slate-50'}">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="px-1.5 py-0.5 rounded font-mono font-bold text-[10.5px] text-white" style="background:${ag.badgeBg}">${ext.code} · ${ag.code}</span>
                      <span class="font-bold text-navy-900">${escapeHtml(ag.label)} (${ext.capacity})</span>
                    </div>
                    <div class="text-[11px] text-slate-600 mt-1">${escapeHtml(ext.locationDesc)} · ${escapeHtml(sec.shortName)}</div>
                  </div>
                  ${getExtHealthBadgeHTML(ext.health)}
                </div>
                <div class="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-1">
                  <span>Recarga: ${formatDateBR(ext.rechargeDue)}</span>
                  <span class="font-sans font-semibold text-navy-800">Localizar no mapa ↑</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Desktop Table (lg+) -->
        <div class="hidden lg:block overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead class="bg-slate-50 border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-500">
              <tr>
                <th class="py-3 px-4">Código / Agente</th>
                <th class="py-3 px-4">Tipo & Capacidade</th>
                <th class="py-3 px-4">Setor / Localização</th>
                <th class="py-3 px-4">Recarga</th>
                <th class="py-3 px-4">Status</th>
                <th class="py-3 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${visibleExts.map(ext => {
                const ag = AGENT_TYPES[ext.agent];
                const sec = getSectorById(ext.sectorId);
                return `
                  <tr class="${ext.health.isRed ? 'bg-fire-50/50 hover:bg-fire-50' : 'hover:bg-slate-50'} transition">
                    <td class="py-3 px-4 font-mono whitespace-nowrap">
                      <span class="px-2 py-0.5 rounded text-white font-bold text-[11px]" style="background:${ag.badgeBg}">${ext.code} · ${ag.code}</span>
                    </td>
                    <td class="py-3 px-4 font-semibold text-navy-900">${escapeHtml(ag.label)} <span class="text-slate-500 font-normal">(${ext.capacity})</span></td>
                    <td class="py-3 px-4">
                      <div class="font-medium text-slate-800">${escapeHtml(ext.locationDesc)}</div>
                      <div class="text-[10.5px] text-slate-400">${escapeHtml(sec.name)}</div>
                    </td>
                    <td class="py-3 px-4 font-mono whitespace-nowrap">${formatDateBR(ext.rechargeDue)}</td>
                    <td class="py-3 px-4 whitespace-nowrap">${getExtHealthBadgeHTML(ext.health)}</td>
                    <td class="py-3 px-4 text-right whitespace-nowrap">
                      <button onclick="selectMapItem('ext', '${ext.id}'); window.scrollTo({top: 120, behavior: 'smooth'});" class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-navy-900 hover:text-white font-semibold text-[11px] transition">Ver no Mapa</button>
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

// ============================================================================
// VIEW 3: EQUIPE DE BRIGADISTAS (FOTOS, DEPARTAMENTO, TURNO & NBR 14276)
// ============================================================================
function updateTeamFilter(field, val) {
  uiState[field] = val;
  renderMain();
  if (field === 'teamSearch') {
    const el = document.getElementById('team-search-input');
    if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
  }
}

function handleBrigadistaPhotoUpload(brigId, input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const b = appState.brigadistas.find(x => x.id === brigId);
    if (!b) return;
    b.photo = ev.target.result;
    saveBrigadeState(appState);
    renderMain();
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot && !modalRoot.classList.contains('hidden')) {
      openPhonesManagerModal();
    }
    showToast('Foto Atualizada!', `Foto de ${b.name} atualizada no cadastro da Brigada.`, 'success');
  };
  reader.readAsDataURL(file);
}

function renderTeamView() {
  const a = computeBrigadeAnalytics(appState);
  const q = uiState.teamSearch.trim().toLowerCase();

  const filtered = a.members.filter(m => {
    if (q && !(m.name.toLowerCase().includes(q) || m.departmentName.toLowerCase().includes(q) || m.roleInBrigade.toLowerCase().includes(q) || m.matricula.includes(q))) return false;
    if (uiState.teamSectorFilter !== 'ALL' && m.sectorId !== uiState.teamSectorFilter) return false;
    if (uiState.teamShiftFilter !== 'ALL' && m.shift !== uiState.teamShiftFilter) return false;
    if (uiState.teamOnlyOnSite && !m.onSiteNow) return false;
    return true;
  });

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Equipe de Brigadistas & Dimensionamento NBR 14276</h1>
          <p class="text-xs text-slate-500 mt-1">Identificação visual com foto, departamento, turno, carga horária individual e cobertura por setor.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button onclick="openPhonesManagerModal()" class="flex-1 sm:flex-none justify-center min-h-[44px] sm:min-h-0 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-navy-900 font-display font-bold text-xs transition whitespace-nowrap">
            📱 Celulares (${appState.brigadistas.length})
          </button>
          <button onclick="openAddBrigadistaModal()" class="flex-1 sm:flex-none justify-center min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-fire-600 text-white font-display font-bold text-xs uppercase tracking-wide transition whitespace-nowrap">
            + Adicionar Brigadista
          </button>
        </div>
      </div>

      <!-- NBR Dimensioning Summary Strip -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        ${a.sectorStats.map(s => {
          const active = uiState.teamSectorFilter === s.id;
          const ok = s.deficit === 0;
          return `
            <button onclick="updateTeamFilter('teamSectorFilter', '${active ? 'ALL' : s.id}')"
              class="text-left rounded-2xl p-3.5 border transition ${
                active ? 'bg-navy-900 text-white border-navy-900 shadow-cardHover' : (ok ? 'bg-white border-slate-200/80 hover:border-navy-800 shadow-card' : 'bg-fire-50/70 border-red-300 hover:border-fire-600 shadow-card')
              }">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[10px] font-mono uppercase ${active ? 'text-blue-200' : 'text-slate-400'}">Risco ${s.riskLevel}</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${active ? 'bg-white/15 text-white' : (ok ? 'bg-emerald-50 text-emerald-700' : 'bg-fire-600 text-white')}">${s.aptosCount}/${s.nbrRequired}</span>
              </div>
              <div class="font-display font-bold text-xs mt-1 truncate ${active ? 'text-white' : 'text-navy-900'}">${escapeHtml(s.shortName)}</div>
              <div class="text-[10.5px] mt-1 ${active ? 'text-slate-300' : (ok ? 'text-emerald-700' : 'text-fire-700 font-semibold')}">
                ${ok ? '✓ NBR OK' : `Falta ${s.deficit} apto(s)`}
              </div>
            </button>
          `;
        }).join('')}
      </div>

      <!-- Filters -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div class="sm:col-span-2 lg:col-span-5">
            <input id="team-search-input" type="text" value="${escapeHtml(uiState.teamSearch)}" oninput="updateTeamFilter('teamSearch', this.value)"
              placeholder="Buscar brigadista por nome, matrícula ou departamento..."
              class="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-navy-800/30"/>
          </div>
          <div class="lg:col-span-4">
            <select onchange="updateTeamFilter('teamSectorFilter', this.value)" class="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs">
              <option value="ALL">Todos os Departamentos / Setores</option>
              ${SECTORS.map(s => `<option value="${s.id}" ${uiState.teamSectorFilter === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="lg:col-span-3">
            <select onchange="updateTeamFilter('teamShiftFilter', this.value)" class="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs">
              <option value="ALL">Todos os Turnos</option>
              <option value="Manhã" ${uiState.teamShiftFilter === 'Manhã' ? 'selected' : ''}>Turno Manhã</option>
              <option value="Tarde" ${uiState.teamShiftFilter === 'Tarde' ? 'selected' : ''}>Turno Tarde</option>
              <option value="Noite" ${uiState.teamShiftFilter === 'Noite' ? 'selected' : ''}>Turno Noite</option>
            </select>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button onclick="updateTeamFilter('teamOnlyOnSite', ${!uiState.teamOnlyOnSite})"
            class="px-3 py-1.5 rounded-full text-xs font-bold border transition ${
              uiState.teamOnlyOnSite ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            }">
            🟢 Somente "Na Garagem Agora" (${a.members.filter(m => m.onSiteNow).length})
          </button>
          <span class="text-xs text-slate-500">Exibindo <strong>${filtered.length}</strong> de ${a.members.length} integrantes</span>
        </div>
      </div>

      <!-- Brigadistas Photo Cards Grid (1 -> 2 -> 3) -->
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        ${filtered.length === 0 ? `
          <div class="md:col-span-2 xl:col-span-3 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
            Nenhum brigadista encontrado com os filtros aplicados.
          </div>
        ` : filtered.map(m => {
          const isZero = m.trainingStatus === 'SEM_TREINAMENTO';
          return `
            <div class="bg-white rounded-2xl border ${isZero ? 'border-red-300 bg-fire-50/20' : 'border-slate-200/80'} shadow-card p-4 flex flex-col justify-between gap-3.5">
              <div class="flex items-start gap-3.5">
                <div class="relative shrink-0">
                  <img src="${m.photo}" alt="${escapeHtml(m.name)}" class="w-16 h-16 rounded-2xl object-cover border-2 ${isZero ? 'border-fire-500' : 'border-navy-900/15'} shadow-sm"/>
                  <label title="Trocar foto real do brigadista" class="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-navy-900 hover:bg-fire-600 text-white text-[11px] flex items-center justify-center cursor-pointer shadow border border-white">
                    📷
                    <input type="file" accept="image/*" onchange="handleBrigadistaPhotoUpload('${m.id}', this)" class="hidden"/>
                  </label>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <h3 class="font-display font-bold text-sm text-navy-900 leading-tight">${escapeHtml(m.name)}</h3>
                  </div>
                  <div class="text-[11px] font-semibold text-fire-700 mt-0.5">${escapeHtml(m.roleInBrigade)}</div>
                  <div class="text-[11px] text-slate-500 mt-0.5 truncate">${escapeHtml(m.departmentName)} · Mat. ${m.matricula}</div>
                  <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold">Turno ${m.shift}</span>
                    ${m.onSiteNow
                      ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">🟢 Na garagem</span>`
                      : `<span class="px-2 py-0.5 rounded-md bg-slate-50 text-slate-400 border border-slate-200 text-[10px]">Fora de turno</span>`
                    }
                  </div>
                </div>
              </div>

              <!-- Individual Training Hours Progress -->
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="font-semibold text-slate-600">Carga Horária Individual</span>
                  <span class="font-mono font-extrabold ${isZero ? 'text-fire-700' : 'text-navy-900'}">${m.totalHours}h <span class="text-[10.5px] font-normal text-slate-400">/ ${m.annualGoalHours}h</span></span>
                </div>
                <div class="h-2 bg-white rounded-full overflow-hidden border border-slate-200">
                  <div class="h-full rounded-full ${isZero ? 'bg-fire-500' : (m.trainingStatus === 'ATRASADO' ? 'bg-amber-500' : 'bg-emerald-500')}" style="width:${Math.max(isZero ? 0 : 8, m.progressPct)}%"></div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  ${getTrainingBadgeHTML(m)}
                  <span class="text-[10.5px] font-mono text-slate-400">${m.lastTrainingDate ? `Últ.: ${formatDateBR(m.lastTrainingDate)}` : 'Sem registro'}</span>
                </div>
              </div>

              <!-- Actions -->
              <div class="grid grid-cols-2 gap-2">
                <button type="button" onclick="openBrigadistaWhatsApp('${m.id}')" class="min-h-[44px] px-3 py-2 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366] border border-[#25D366]/50 text-emerald-900 hover:text-navy-950 font-display font-bold text-xs flex items-center justify-center gap-1.5 transition whitespace-nowrap">
                  <span>💬 WhatsApp</span>
                </button>
                <button type="button" onclick="openLogTrainingModal('${m.id}')" class="min-h-[44px] px-3 py-2 rounded-xl bg-navy-900 hover:bg-emerald-700 text-white font-semibold text-xs transition whitespace-nowrap">
                  + Registrar Treino
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ============================================================================
// VIEW 4: CENTRAL EXECUTIVA DE TREINAMENTOS (PAINEL + MATRIZ MENSAL + 4 LENTES)
// ============================================================================
function setTrainingFilter(status) {
  uiState.trainingStatusFilter = status;
  renderMain();
}

function setTrainingSubTab(tab) {
  uiState.trainingSubTab = tab;
  renderMain();
}

function setTrainingDimFilter(key, val) {
  uiState[key] = val;
  renderMain();
}

function clearTrainingFilters() {
  uiState.trainingStatusFilter = 'ALL';
  uiState.trainingMonthFilter = 'ALL';
  uiState.trainingDeptFilter = 'ALL';
  uiState.trainingRoleFilter = 'ALL';
  uiState.trainingEmpFilter = 'ALL';
  uiState.trainingSearch = '';
  renderMain();
}

function updateTrainingSearch(val) {
  uiState.trainingSearch = val;
  renderMain();
  const el = document.getElementById('training-search-input');
  if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
}

function getLast6MonthsBuckets() {
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const now = new Date();
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    out.push({ key: `${yyyy}-${mm}`, shortLabel: names[d.getMonth()], fullLabel: `${names[d.getMonth()]}/${String(yyyy).slice(-2)}` });
  }
  return out;
}

function openBatchTrainingModal(preSectorId = null) {
  uiState.lastFocusedBeforeModal = document.activeElement;
  const root = document.getElementById('modal-root');
  if (!root) return;
  const a = computeBrigadeAnalytics(appState);

  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-2 shrink-0">
        <div>
          <h3 id="modal-title" class="font-display font-bold text-base">Lançar Novo Treinamento (Individual ou Turma Inteira)</h3>
          <p class="text-[11px] text-slate-300 mt-0.5">Selecione 1 ou vários brigadistas (ou um setor inteiro) e registre todos de uma só vez.</p>
        </div>
        <button onclick="closeModal()" aria-label="Fechar janela" class="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0">✕</button>
      </div>
      <form onsubmit="event.preventDefault(); confirmBatchTraining();" class="p-5 space-y-4 text-xs overflow-y-auto flex-1">
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div class="sm:col-span-6">
            <label for="bt-topic" class="block font-bold text-slate-700 mb-1">Módulo Oficial ABNT NBR 14276</label>
            <select id="bt-topic" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-navy-900">
              ${NBR_TRAINING_MODULES.map(mod => `<option value="${escapeHtml(mod.title)}">${escapeHtml(mod.title)}</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-3">
            <label for="bt-date" class="block font-bold text-slate-700 mb-1">Data</label>
            <input id="bt-date" type="date" value="${getTodayISO()}" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono"/>
          </div>
          <div class="sm:col-span-3">
            <label for="bt-hours" class="block font-bold text-slate-700 mb-1">Carga (h)</label>
            <input id="bt-hours" type="number" min="1" max="24" value="2" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"/>
          </div>
        </div>

        <div>
          <label for="bt-inst" class="block font-bold text-slate-700 mb-1">Instrutor Responsável</label>
          <input id="bt-inst" type="text" value="Adriana Silva · TST / Bombeiro Civil" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300"/>
        </div>

        <!-- Quick Selection Shortcuts -->
        <div class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold text-slate-700">Participantes Presentes:</span>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="selectBatchGroup('pending')" class="px-2.5 py-1 rounded-lg bg-fire-50 hover:bg-red-100 border border-red-200 text-fire-700 font-bold text-[11px]">Marcar Pendentes (0h + Atrasados)</button>
              <button type="button" onclick="selectBatchGroup('all')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 font-bold text-[11px]">Todos (${a.members.length})</button>
              <button type="button" onclick="selectBatchGroup('none')" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-[11px]">Limpar</button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
            ${a.members.map(m => {
              const checked = preSectorId ? (m.sectorId === preSectorId) : (m.trainingStatus !== 'EM_DIA');
              return `
                <label class="flex items-center gap-2.5 p-2 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 cursor-pointer">
                  <input type="checkbox" class="bt-emp-cb w-4 h-4 rounded text-emerald-600" value="${m.id}" data-status="${m.trainingStatus}" ${checked ? 'checked' : ''}/>
                  <img src="${m.photo}" alt="" class="w-8 h-8 rounded-lg object-cover shrink-0"/>
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-navy-900 truncate">${escapeHtml(m.name)}</div>
                    <div class="text-[10px] text-slate-600 truncate">${escapeHtml(m.departmentName)} · ${m.totalHours}h</div>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        </div>

        <div class="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onclick="closeModal()" class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold">Cancelar</button>
          <button type="submit" class="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-display font-bold">
            ✓ Salvar Treinamento para Selecionados
          </button>
        </div>
      </form>
    </div>
  `;
}

function selectBatchGroup(mode) {
  document.querySelectorAll('.bt-emp-cb').forEach(cb => {
    if (mode === 'all') cb.checked = true;
    else if (mode === 'none') cb.checked = false;
    else if (mode === 'pending') cb.checked = cb.getAttribute('data-status') !== 'EM_DIA';
  });
}

function confirmBatchTraining() {
  const checkedIds = Array.from(document.querySelectorAll('.bt-emp-cb:checked')).map(cb => cb.value);
  if (checkedIds.length === 0) {
    showToast('Selecione ao menos 1 brigadista', 'Marque os participantes presentes no treinamento.', 'warning');
    return;
  }
  const date = document.getElementById('bt-date')?.value || getTodayISO();
  const hours = Math.min(24, Math.max(1, Number(document.getElementById('bt-hours')?.value || 2)));
  const topic = (document.getElementById('bt-topic')?.value || 'Treinamento Mensal NBR 14276').trim();
  const instructor = (document.getElementById('bt-inst')?.value || 'SESMT').trim();

  checkedIds.forEach(id => {
    const b = appState.brigadistas.find(x => x.id === id);
    if (!b) return;
    if (!Array.isArray(b.trainings)) b.trainings = [];
    b.trainings.unshift({ date, topic, hours, instructor });
    if ((b.roleInBrigade || '').includes('Candidat')) {
      b.roleInBrigade = 'Brigadista Combate';
    }
  });

  saveBrigadeState(appState);
  closeModal();
  renderAll();
  showToast(
    `Treinamento Registrado (${checkedIds.length} brigadista${checkedIds.length === 1 ? '' : 's'})!`,
    `+${hours}h lançadas em "${topic}" — Matriz Mensal e Histórico atualizados.`,
    'success'
  );
}

function renderTrainingView() {
  const a = computeBrigadeAnalytics(appState);
  const months = getLast6MonthsBuckets();
  const distinctRoles = [...new Set(a.members.map(m => m.roleInBrigade))].sort();
  const q = uiState.trainingSearch.trim().toLowerCase();

  // Flatten ALL training logs across all employees for Monthly Chart & Timeline
  const allLogs = [];
  a.members.forEach(m => {
    const sec = getSectorById(m.sectorId);
    (m.trainings || []).forEach(tr => {
      const monthKey = (tr.date || '').slice(0, 7);
      allLogs.push({
        empId: m.id,
        empName: m.name,
        empPhoto: m.photo,
        matricula: m.matricula,
        role: m.roleInBrigade,
        sectorId: m.sectorId,
        sectorName: sec.shortName,
        departmentName: m.departmentName,
        shift: m.shift,
        date: tr.date,
        monthKey,
        topic: tr.topic,
        hours: Number(tr.hours || 0),
        instructor: tr.instructor || 'SESMT'
      });
    });
  });
  allLogs.sort((x, y) => (y.date || '').localeCompare(x.date || ''));

  // Monthly chart aggregates (last 6 months)
  const monthStats = months.map(mo => {
    const logsInMo = allLogs.filter(l => l.monthKey === mo.key);
    const totalHours = logsInMo.reduce((acc, l) => acc + l.hours, 0);
    const uniqueEmps = new Set(logsInMo.map(l => l.empId)).size;
    return { ...mo, totalHours, uniqueEmps, sessionsCount: logsInMo.length };
  });
  const maxMonthHours = Math.max(4, ...monthStats.map(ms => ms.totalHours));

  // Filter employees by all selected dimensions
  const rank = { SEM_TREINAMENTO: 0, ATRASADO: 1, EM_DIA: 2 };
  const filteredMembers = [...a.members]
    .sort((x, y) => (rank[x.trainingStatus] - rank[y.trainingStatus]) || (x.totalHours - y.totalHours))
    .filter(m => {
      if (uiState.trainingStatusFilter !== 'ALL' && m.trainingStatus !== uiState.trainingStatusFilter) return false;
      if (uiState.trainingDeptFilter !== 'ALL' && m.sectorId !== uiState.trainingDeptFilter) return false;
      if (uiState.trainingRoleFilter !== 'ALL' && m.roleInBrigade !== uiState.trainingRoleFilter) return false;
      if (uiState.trainingEmpFilter !== 'ALL' && m.id !== uiState.trainingEmpFilter) return false;
      if (uiState.trainingMonthFilter !== 'ALL') {
        const trainedInMonth = (m.trainings || []).some(t => (t.date || '').slice(0, 7) === uiState.trainingMonthFilter);
        if (!trainedInMonth) return false;
      }
      if (q && !(m.name.toLowerCase().includes(q) || m.departmentName.toLowerCase().includes(q) || m.roleInBrigade.toLowerCase().includes(q) || m.matricula.includes(q))) return false;
      return true;
    });

  // Filter flat audit logs by all selected dimensions
  const filteredLogs = allLogs.filter(l => {
    if (uiState.trainingMonthFilter !== 'ALL' && l.monthKey !== uiState.trainingMonthFilter) return false;
    if (uiState.trainingDeptFilter !== 'ALL' && l.sectorId !== uiState.trainingDeptFilter) return false;
    if (uiState.trainingRoleFilter !== 'ALL' && l.role !== uiState.trainingRoleFilter) return false;
    if (uiState.trainingEmpFilter !== 'ALL' && l.empId !== uiState.trainingEmpFilter) return false;
    if (q && !(l.empName.toLowerCase().includes(q) || l.departmentName.toLowerCase().includes(q) || l.role.toLowerCase().includes(q) || l.topic.toLowerCase().includes(q))) return false;
    return true;
  });

  const hasAnyFilter = uiState.trainingStatusFilter !== 'ALL' || uiState.trainingMonthFilter !== 'ALL' || uiState.trainingDeptFilter !== 'ALL' || uiState.trainingRoleFilter !== 'ALL' || uiState.trainingEmpFilter !== 'ALL' || Boolean(q);

  // Build Active Sub-Tab Body
  let bodyHTML = '';

  if (uiState.trainingSubTab === 'overview') {
    // 1. MATRIZ MENSAL (HEATMAP EXECUTIVO — FUNCIONÁRIO × ÚLTIMOS 6 MESES)
    bodyHTML = `
      <!-- Mobile Cards with 6-Month Mini Strip (< lg) -->
      <div class="lg:hidden divide-y divide-slate-100">
        ${filteredMembers.length === 0 ? `<div class="p-8 text-center text-xs text-slate-500">Nenhum brigadista encontrado para os filtros selecionados.</div>` : filteredMembers.map(m => `
          <div class="p-4 space-y-3 text-xs ${m.trainingStatus === 'SEM_TREINAMENTO' ? 'bg-fire-50/40 border-l-4 border-l-fire-600' : (m.trainingStatus === 'ATRASADO' ? 'bg-amber-50/35 border-l-4 border-l-amber-500' : '')}">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <img src="${m.photo}" alt="${escapeHtml(m.name)}" class="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"/>
                <div class="min-w-0">
                  <div class="font-display font-bold text-sm text-navy-900 truncate">${escapeHtml(m.name)}</div>
                  <div class="text-[11px] text-slate-600 truncate">${escapeHtml(m.departmentName)} · ${escapeHtml(m.roleInBrigade)}</div>
                </div>
              </div>
              ${getTrainingBadgeHTML(m)}
            </div>
            <div class="grid grid-cols-6 gap-1 text-center">
              ${months.map(mo => {
                const hrs = (m.trainings || []).filter(t => (t.date || '').slice(0, 7) === mo.key).reduce((acc, t) => acc + Number(t.hours || 0), 0);
                const cls = hrs > 0 ? 'bg-emerald-100 text-emerald-900 border-emerald-300 font-extrabold' : (m.totalHours === 0 ? 'bg-red-50 text-fire-700 border-red-200' : 'bg-slate-50 text-slate-400 border-slate-200');
                return `<button onclick="openTrainingHistoryModal('${m.id}')" class="py-1.5 rounded-lg border text-[10px] font-mono ${cls}"><div>${mo.shortLabel}</div><div>${hrs > 0 ? hrs + 'h' : (m.totalHours === 0 ? '0h' : '—')}</div></button>`;
              }).join('')}
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              <button onclick="openTrainingHistoryModal('${m.id}')" class="min-h-[40px] px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-[11px]">Histórico (${(m.trainings || []).length})</button>
              <button onclick="openBrigadistaWhatsApp('${m.id}')" class="min-h-[40px] px-2 py-1.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/50 text-emerald-900 font-bold text-[11px]">💬 Cobrar</button>
              <button onclick="openLogTrainingModal('${m.id}')" class="min-h-[40px] px-2 py-1.5 rounded-xl bg-navy-900 text-white font-semibold text-[11px]">+ Treinar</button>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Desktop Executive Heatmap Matrix (lg+) -->
      <div class="hidden lg:block overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-600">
            <tr>
              <th class="py-3 px-4">Funcionário · Cargo · Departamento</th>
              ${months.map(mo => `
                <th class="py-3 px-2 text-center ${uiState.trainingMonthFilter === mo.key ? 'bg-navy-900 text-white' : ''}">
                  <button onclick="setTrainingDimFilter('trainingMonthFilter', '${uiState.trainingMonthFilter === mo.key ? 'ALL' : mo.key}')" class="font-mono font-bold hover:underline">${mo.fullLabel}</button>
                </th>
              `).join('')}
              <th class="py-3 px-3 text-center">Acumulado</th>
              <th class="py-3 px-3">Status</th>
              <th class="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${filteredMembers.length === 0 ? `<tr><td colspan="10" class="py-10 text-center text-slate-500">Nenhum brigadista encontrado para os filtros aplicados.</td></tr>` : filteredMembers.map(m => `
              <tr class="${m.trainingStatus === 'SEM_TREINAMENTO' ? 'bg-fire-50/35' : (m.trainingStatus === 'ATRASADO' ? 'bg-amber-50/25' : 'hover:bg-slate-50/80')} transition">
                <td class="py-3 px-4">
                  <div class="flex items-center gap-2.5">
                    <img src="${m.photo}" alt="${escapeHtml(m.name)}" class="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"/>
                    <div class="min-w-0">
                      <div class="font-display font-bold text-navy-900 truncate max-w-[195px]">${escapeHtml(m.name)}</div>
                      <div class="text-[11px] text-slate-600 truncate max-w-[215px]">${escapeHtml(m.roleInBrigade)} · <span class="text-slate-500">${escapeHtml(m.departmentName)}</span></div>
                    </div>
                  </div>
                </td>
                ${months.map(mo => {
                  const logs = (m.trainings || []).filter(t => (t.date || '').slice(0, 7) === mo.key);
                  const hrs = logs.reduce((acc, t) => acc + Number(t.hours || 0), 0);
                  const title = logs.length > 0 ? logs.map(l => `${formatDateBR(l.date)}: ${l.topic} (${l.hours}h)`).join(' | ') : 'Sem treinamento neste mês';
                  if (hrs > 0) {
                    return `<td class="py-2.5 px-1.5 text-center"><button onclick="openTrainingHistoryModal('${m.id}')" title="${escapeHtml(title)}" class="w-12 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-600 hover:text-white text-emerald-900 border border-emerald-300 font-mono font-extrabold text-[11px] transition">${hrs}h</button></td>`;
                  }
                  if (m.totalHours === 0) {
                    return `<td class="py-2.5 px-1.5 text-center"><span title="Nunca treinou (0h)" class="inline-block w-12 py-1.5 rounded-lg bg-red-50 text-fire-700 border border-red-200 font-mono font-bold text-[10.5px]">0h</span></td>`;
                  }
                  return `<td class="py-2.5 px-1.5 text-center"><span title="${escapeHtml(title)}" class="inline-block w-12 py-1.5 rounded-lg bg-slate-50 text-slate-400 border border-slate-100 font-mono text-[11px]">—</span></td>`;
                }).join('')}
                <td class="py-3 px-3 text-center font-mono">
                  <div class="font-extrabold ${m.totalHours === 0 ? 'text-fire-700' : 'text-navy-900'}">${m.totalHours}h</div>
                  <div class="text-[10px] text-slate-500">meta ${m.annualGoalHours}h</div>
                </td>
                <td class="py-3 px-3 whitespace-nowrap">${getTrainingBadgeHTML(m)}</td>
                <td class="py-3 px-4 text-right whitespace-nowrap">
                  <div class="inline-flex items-center gap-1.5">
                    <button onclick="openBrigadistaWhatsApp('${m.id}')" title="Enviar lembrete no WhatsApp Web" class="px-2.5 py-1.5 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366] border border-[#25D366]/50 text-emerald-900 hover:text-navy-950 font-bold text-[11px] transition">💬</button>
                    <button onclick="openLogTrainingModal('${m.id}')" class="px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-emerald-700 text-white font-semibold text-[11px] transition">+ Treinar</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } else if (uiState.trainingSubTab === 'by_dept') {
    // 2. VISÃO POR DEPARTAMENTO / SETOR
    bodyHTML = `
      <div class="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${SECTORS.filter(s => uiState.trainingDeptFilter === 'ALL' || s.id === uiState.trainingDeptFilter).map(sec => {
          const secMembers = filteredMembers.filter(m => m.sectorId === sec.id);
          const secLogs = filteredLogs.filter(l => l.sectorId === sec.id);
          const secEmDia = secMembers.filter(m => m.trainingStatus === 'EM_DIA').length;
          const secHours = secMembers.reduce((acc, m) => acc + m.totalHours, 0);
          const pct = secMembers.length > 0 ? Math.round((secEmDia / secMembers.length) * 100) : 0;
          return `
            <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full shrink-0" style="background:${sec.color}"></span>
                    <h3 class="font-display font-extrabold text-sm text-navy-900">${escapeHtml(sec.name)}</h3>
                  </div>
                  <div class="text-[11px] text-slate-600 mt-0.5">${secMembers.length} brigadista(s) · ${secLogs.length} registro(s) no filtro · <strong>${secHours}h</strong> acumuladas</div>
                </div>
                <button onclick="openBatchTrainingModal('${sec.id}')" class="px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-emerald-700 text-white font-bold text-[11px] transition whitespace-nowrap">
                  + Treinar Setor
                </button>
              </div>
              <div class="space-y-1">
                <div class="flex justify-between text-[11px] font-mono">
                  <span class="text-slate-600">Adesão mensal em dia</span>
                  <span class="font-extrabold ${pct >= 80 ? 'text-emerald-700' : 'text-amber-700'}">${secEmDia}/${secMembers.length} (${pct}%)</span>
                </div>
                <div class="h-2 bg-white rounded-full overflow-hidden border border-slate-200">
                  <div class="h-full rounded-full ${pct >= 80 ? 'bg-emerald-600' : 'bg-amber-500'}" style="width:${pct}%"></div>
                </div>
              </div>
              <div class="divide-y divide-slate-200/70 bg-white rounded-xl border border-slate-200/80">
                ${secMembers.length === 0 ? `<div class="p-3 text-center text-[11px] text-slate-500">Sem registros neste filtro.</div>` : secMembers.map(m => `
                  <div class="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <img src="${m.photo}" alt="" class="w-7 h-7 rounded-lg object-cover shrink-0"/>
                      <div class="min-w-0">
                        <div class="font-bold text-navy-900 truncate">${escapeHtml(m.name)}</div>
                        <div class="text-[10.5px] text-slate-600 truncate">${escapeHtml(m.roleInBrigade)} · ${m.totalHours}h</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      ${getTrainingBadgeHTML(m)}
                      <button onclick="openTrainingHistoryModal('${m.id}')" class="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-[10.5px] font-semibold text-slate-700">Ver</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (uiState.trainingSubTab === 'by_role') {
    // 3. VISÃO POR CARGO / FUNÇÃO NA BRIGADA
    const rolesToShow = distinctRoles.filter(r => uiState.trainingRoleFilter === 'ALL' || r === uiState.trainingRoleFilter);
    bodyHTML = `
      <div class="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${rolesToShow.map(roleName => {
          const rMembers = filteredMembers.filter(m => m.roleInBrigade === roleName);
          if (rMembers.length === 0) return '';
          const rEmDia = rMembers.filter(m => m.trainingStatus === 'EM_DIA').length;
          const rHours = rMembers.reduce((acc, m) => acc + m.totalHours, 0);
          const pct = Math.round((rEmDia / rMembers.length) * 100);
          return `
            <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h3 class="font-display font-extrabold text-sm text-navy-900">${escapeHtml(roleName)}</h3>
                  <div class="text-[11px] text-slate-600 mt-0.5">${rMembers.length} integrante(s) · <strong>${rHours}h</strong> acumuladas</div>
                </div>
                <span class="px-2.5 py-1 rounded-full font-mono font-bold text-[11px] border ${pct === 100 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}">${pct}% em dia</span>
              </div>
              <div class="divide-y divide-slate-200/70 bg-white rounded-xl border border-slate-200/80">
                ${rMembers.map(m => `
                  <div class="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <img src="${m.photo}" alt="" class="w-7 h-7 rounded-lg object-cover shrink-0"/>
                      <div class="min-w-0">
                        <div class="font-bold text-navy-900 truncate">${escapeHtml(m.name)}</div>
                        <div class="text-[10.5px] text-slate-600 truncate">${escapeHtml(m.departmentName)} · Turno ${m.shift} · ${m.totalHours}h</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      ${getTrainingBadgeHTML(m)}
                      <button onclick="openLogTrainingModal('${m.id}')" class="px-2 py-1 rounded-md bg-navy-900 text-white text-[10.5px] font-bold">+h</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }).join('') || `<div class="p-8 text-center text-xs text-slate-500 col-span-2">Nenhum cargo encontrado para os filtros aplicados.</div>`}
      </div>
    `;
  } else {
    // 4. HISTÓRICO COMPLETO (LINHA DO TEMPO AUDITÁVEL POR MÊS, FUNCIONÁRIO, CARGO E DEPARTAMENTO)
    bodyHTML = `
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-600">
            <tr>
              <th class="py-3 px-4">Data / Mês</th>
              <th class="py-3 px-3">Funcionário</th>
              <th class="py-3 px-3">Cargo / Função</th>
              <th class="py-3 px-3">Departamento</th>
              <th class="py-3 px-3">Módulo NBR 14276 &amp; Instrutor</th>
              <th class="py-3 px-4 text-right">Horas</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${filteredLogs.length === 0 ? `<tr><td colspan="6" class="py-10 text-center text-slate-500">Nenhum treinamento registrado para os filtros selecionados.</td></tr>` : filteredLogs.map(l => `
              <tr class="hover:bg-slate-50 transition">
                <td class="py-3 px-4 whitespace-nowrap font-mono">
                  <div class="font-bold text-navy-900">${formatDateBR(l.date)}</div>
                  <div class="text-[10px] text-slate-500">${l.monthKey}</div>
                </td>
                <td class="py-3 px-3">
                  <div class="flex items-center gap-2">
                    <img src="${l.empPhoto}" alt="" class="w-7 h-7 rounded-lg object-cover shrink-0"/>
                    <div class="min-w-0">
                      <div class="font-bold text-navy-900 truncate max-w-[160px]">${escapeHtml(l.empName)}</div>
                      <div class="text-[10px] font-mono text-slate-500">Mat. ${l.matricula}</div>
                    </div>
                  </div>
                </td>
                <td class="py-3 px-3 font-semibold text-slate-700">${escapeHtml(l.role)}</td>
                <td class="py-3 px-3 text-slate-600">${escapeHtml(l.departmentName)}</td>
                <td class="py-3 px-3">
                  <div class="font-semibold text-navy-900">${escapeHtml(l.topic)}</div>
                  <div class="text-[10.5px] text-slate-500">Instrutor: ${escapeHtml(l.instructor)}</div>
                </td>
                <td class="py-3 px-4 text-right font-mono font-extrabold text-emerald-700 whitespace-nowrap">+${l.hours}h</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="animate-view space-y-5">
      <!-- Executive Header + Batch & Individual CTAs -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Central de Treinamentos &amp; Histórico NBR 14276</h1>
          <p class="text-xs text-slate-600 mt-1">Acompanhe o histórico por <strong>funcionário, cargo, departamento e mês</strong> — e lance treinamentos individuais ou por turma inteira.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button onclick="openBatchTrainingModal()" class="flex-1 sm:flex-none justify-center min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-display font-bold text-xs uppercase tracking-wide shadow-sm transition whitespace-nowrap">
            + Lançar Treino / Turma
          </button>
          <button onclick="window.print()" class="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-navy-900 font-semibold text-xs transition whitespace-nowrap">
            🖨️ Imprimir Relatório
          </button>
        </div>
      </div>

      <!-- Top Bento Row: 4 Compact KPIs (6 cols) + Interactive 6-Month Evolution Bar Chart (6 cols) -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <!-- 4 Status KPIs -->
        <div class="xl:col-span-6 grid grid-cols-2 gap-3">
          <button onclick="setTrainingFilter('${uiState.trainingStatusFilter === 'SEM_TREINAMENTO' ? 'ALL' : 'SEM_TREINAMENTO'}')"
            class="text-left rounded-2xl p-3.5 border-2 transition ${uiState.trainingStatusFilter === 'SEM_TREINAMENTO' ? 'bg-fire-700 text-white border-fire-700 shadow-fireGlow' : 'bg-white border-red-200 hover:border-fire-600 shadow-card'}">
            <div class="text-[10.5px] font-bold uppercase ${uiState.trainingStatusFilter === 'SEM_TREINAMENTO' ? 'text-red-100' : 'text-fire-700'}">Nunca Treinaram (0h)</div>
            <div class="font-display font-extrabold text-2xl sm:text-3xl mt-1 tabular-nums">${a.semTreino.length}</div>
            <div class="text-[11px] mt-0.5 ${uiState.trainingStatusFilter === 'SEM_TREINAMENTO' ? 'text-red-100' : 'text-slate-600'}">Clique p/ filtrar 0h</div>
          </button>

          <button onclick="setTrainingFilter('${uiState.trainingStatusFilter === 'ATRASADO' ? 'ALL' : 'ATRASADO'}')"
            class="text-left rounded-2xl p-3.5 border-2 transition ${uiState.trainingStatusFilter === 'ATRASADO' ? 'bg-amber-600 text-white border-amber-700' : 'bg-white border-amber-200 hover:border-amber-500 shadow-card'}">
            <div class="text-[10.5px] font-bold uppercase ${uiState.trainingStatusFilter === 'ATRASADO' ? 'text-amber-100' : 'text-amber-800'}">Atrasados (&gt;30d)</div>
            <div class="font-display font-extrabold text-2xl sm:text-3xl mt-1 tabular-nums">${a.atrasados.length}</div>
            <div class="text-[11px] mt-0.5 ${uiState.trainingStatusFilter === 'ATRASADO' ? 'text-amber-100' : 'text-slate-600'}">Reciclagem pendente</div>
          </button>

          <button onclick="setTrainingFilter('${uiState.trainingStatusFilter === 'EM_DIA' ? 'ALL' : 'EM_DIA'}')"
            class="text-left rounded-2xl p-3.5 border-2 transition ${uiState.trainingStatusFilter === 'EM_DIA' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-emerald-200 hover:border-emerald-500 shadow-card'}">
            <div class="text-[10.5px] font-bold uppercase ${uiState.trainingStatusFilter === 'EM_DIA' ? 'text-emerald-100' : 'text-emerald-800'}">Em Dia (≤30d)</div>
            <div class="font-display font-extrabold text-2xl sm:text-3xl mt-1 tabular-nums">${a.emDia.length}</div>
            <div class="text-[11px] mt-0.5 ${uiState.trainingStatusFilter === 'EM_DIA' ? 'text-emerald-100' : 'text-slate-600'}">Aptos no mês</div>
          </button>

          <button onclick="setTrainingFilter('ALL')"
            class="text-left rounded-2xl p-3.5 border-2 transition ${uiState.trainingStatusFilter === 'ALL' ? 'bg-navy-900 text-white border-navy-900' : 'bg-white border-slate-200 hover:border-navy-800 shadow-card'}">
            <div class="text-[10.5px] font-bold uppercase ${uiState.trainingStatusFilter === 'ALL' ? 'text-blue-200' : 'text-slate-600'}">Horas Acumuladas</div>
            <div class="font-display font-extrabold text-2xl sm:text-3xl mt-1 tabular-nums">${a.totalHoursAll}h</div>
            <div class="text-[11px] mt-0.5 ${uiState.trainingStatusFilter === 'ALL' ? 'text-slate-300' : 'text-slate-600'}">Média ${a.avgHours}h · ${allLogs.length} registros</div>
          </button>
        </div>

        <!-- Interactive 6-Month Executive Bar Chart -->
        <div class="xl:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-5 flex flex-col justify-between">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 class="font-display font-bold text-sm text-navy-900">Evolução Mensal de Treinamentos (Últimos 6 Meses)</h2>
              <p class="text-[11px] text-slate-600">Clique em qualquer mês para filtrar toda a tabela e o histórico.</p>
            </div>
            ${uiState.trainingMonthFilter !== 'ALL' ? `
              <button onclick="setTrainingDimFilter('trainingMonthFilter', 'ALL')" class="px-2.5 py-1 rounded-lg bg-navy-900 text-white font-mono text-[10.5px] font-bold">Mês: ${uiState.trainingMonthFilter} ✕</button>
            ` : `<span class="text-[10.5px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">Horas × Pessoas</span>`}
          </div>
          <div class="grid grid-cols-6 gap-2 items-end h-32 pt-4">
            ${monthStats.map(ms => {
              const hPct = ms.totalHours > 0 ? Math.max(16, Math.round((ms.totalHours / maxMonthHours) * 100)) : 6;
              const isSel = uiState.trainingMonthFilter === ms.key;
              return `
                <button onclick="setTrainingDimFilter('trainingMonthFilter', '${isSel ? 'ALL' : ms.key}')" class="flex flex-col items-center justify-end h-full group">
                  <span class="font-mono font-extrabold text-[10.5px] mb-1 ${isSel ? 'text-fire-700' : (ms.totalHours > 0 ? 'text-navy-900' : 'text-slate-400')}">${ms.totalHours}h</span>
                  <div class="w-full max-w-[44px] rounded-t-lg transition-all ${isSel ? 'bg-gradient-to-t from-fire-700 to-fire-500 shadow-fireGlow' : (ms.totalHours > 0 ? 'bg-gradient-to-t from-navy-900 to-blue-600 group-hover:from-emerald-700 group-hover:to-emerald-500' : 'bg-slate-200')}" style="height:${hPct}%"></div>
                  <span class="mt-1.5 font-mono text-[10.5px] font-bold ${isSel ? 'text-fire-700' : 'text-slate-700'}">${ms.shortLabel}</span>
                  <span class="text-[9.5px] text-slate-500">${ms.uniqueEmps} pess.</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- Main Executive Explorer Card (4 Lenses + Multi-Dimension Filters) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <!-- 4 Lens Switcher Tabs -->
        <div class="px-3 sm:px-5 pt-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1 overflow-x-auto max-w-full">
            ${[
              { id: 'overview', lbl: '📅 Matriz Mensal (Heatmap)' },
              { id: 'by_dept', lbl: '🏢 Por Departamento' },
              { id: 'by_role', lbl: '🎖️ Por Cargo' },
              { id: 'timeline', lbl: `📋 Histórico Completo (${filteredLogs.length})` }
            ].map(tab => `
              <button onclick="setTrainingSubTab('${tab.id}')" aria-pressed="${uiState.trainingSubTab === tab.id}"
                class="min-h-[40px] px-3.5 py-2 rounded-t-xl text-xs font-display font-bold border-b-2 transition whitespace-nowrap shrink-0 ${
                  uiState.trainingSubTab === tab.id ? 'bg-white border-navy-900 text-navy-900 shadow-sm' : 'border-transparent text-slate-600 hover:text-navy-900'
                }">${tab.lbl}</button>
            `).join('')}
          </div>
          ${hasAnyFilter ? `
            <button onclick="clearTrainingFilters()" class="mb-2 px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-fire-700 font-bold text-[11px] whitespace-nowrap">
              ✕ Limpar Filtros
            </button>
          ` : ''}
        </div>

        <!-- 5-Dimension Filter Strip: Mês · Departamento · Cargo · Funcionário · Busca -->
        <div class="p-3.5 sm:p-4 border-b border-slate-100 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 text-xs">
          <select aria-label="Filtrar por mês" onchange="setTrainingDimFilter('trainingMonthFilter', this.value)" class="lg:col-span-2 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-navy-900">
            <option value="ALL">Todos os Meses</option>
            ${[...months].reverse().map(mo => `<option value="${mo.key}" ${uiState.trainingMonthFilter === mo.key ? 'selected' : ''}>Mês: ${mo.fullLabel}</option>`).join('')}
          </select>
          <select aria-label="Filtrar por departamento" onchange="setTrainingDimFilter('trainingDeptFilter', this.value)" class="lg:col-span-3 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-navy-900">
            <option value="ALL">Todos os Departamentos</option>
            ${SECTORS.map(s => `<option value="${s.id}" ${uiState.trainingDeptFilter === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
          </select>
          <select aria-label="Filtrar por cargo" onchange="setTrainingDimFilter('trainingRoleFilter', this.value)" class="lg:col-span-2 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-navy-900">
            <option value="ALL">Todos os Cargos</option>
            ${distinctRoles.map(r => `<option value="${escapeHtml(r)}" ${uiState.trainingRoleFilter === r ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
          </select>
          <select aria-label="Filtrar por funcionário" onchange="setTrainingDimFilter('trainingEmpFilter', this.value)" class="lg:col-span-2 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-navy-900">
            <option value="ALL">Todos Funcionários</option>
            ${a.members.map(m => `<option value="${m.id}" ${uiState.trainingEmpFilter === m.id ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}
          </select>
          <input id="training-search-input" aria-label="Buscar por nome, cargo ou tema" type="text" value="${escapeHtml(uiState.trainingSearch)}" oninput="updateTrainingSearch(this.value)"
            placeholder="Buscar nome, tema ou setor..."
            class="sm:col-span-2 lg:col-span-3 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"/>
        </div>

        <!-- Active View Body -->
        ${bodyHTML}
      </div>
    </div>
  `;
}

// ============================================================================
// VIEW 5: CENTRAL DE EMERGÊNCIA (SIRENE BOMBEIRO + ALERTA ESTILO DEFESA CIVIL)
// ============================================================================
function setEmergencyField(field, val) {
  uiState[field] = val;
  renderMain();
}

function requestBrowserPushPermission() {
  if (!('Notification' in window)) {
    showToast('Navegador sem Web Push', 'Este navegador não suporta Notification API.', 'warning');
    return;
  }
  Notification.requestPermission().then(perm => {
    if (perm === 'granted') {
      new Notification('🚨 Brigada Expresso Planalto — Alertas Ativos', {
        body: 'Notificações Web Push habilitadas neste dispositivo para alertas de emergência.'
      });
      showToast('Notificações Ativadas!', 'Alertas Push do navegador habilitados para este dispositivo.', 'success');
    } else {
      showToast('Permissão Negada', 'Habilite notificações nas configurações do navegador para receber avisos.', 'warning');
    }
  });
}

// Hold-to-trigger 2s anti-accidental trigger
function startHoldEmergency(ev) {
  if (ev) ev.preventDefault();
  cancelHoldEmergency();
  uiState.holdStart = performance.now();
  const ring = document.getElementById('hold-progress-ring');
  const pctEl = document.getElementById('hold-progress-label');
  const circumference = 2 * Math.PI * 56; // r = 56

  const tick = (now) => {
    const elapsed = now - uiState.holdStart;
    const progress = Math.min(1, elapsed / 2000);
    if (ring) ring.style.strokeDashoffset = String(circumference * (1 - progress));
    if (pctEl) pctEl.textContent = progress < 1 ? `SEGURANDO... ${Math.ceil((2000 - elapsed) / 1000)}s` : 'DISPARANDO!';
    if (progress >= 1) {
      uiState.holdRaf = null;
      triggerActiveEmergency();
      return;
    }
    uiState.holdRaf = requestAnimationFrame(tick);
  };
  uiState.holdRaf = requestAnimationFrame(tick);
}

function cancelHoldEmergency() {
  if (uiState.holdRaf) {
    cancelAnimationFrame(uiState.holdRaf);
    uiState.holdRaf = null;
  }
  const ring = document.getElementById('hold-progress-ring');
  const pctEl = document.getElementById('hold-progress-label');
  if (ring) ring.style.strokeDashoffset = String(2 * Math.PI * 56);
  if (pctEl) pctEl.textContent = 'SEGURE 2s PARA DISPARAR';
}

function triggerActiveEmergency() {
  const sec = getSectorById(uiState.emergencySectorId);
  const typeMap = {
    INCENDIO: '🔥 INCÊNDIO / PRINCÍPIO DE FOGO',
    ABANDONO: '🏃 ABANDONO IMEDIATO DE ÁREA',
    APH: '🚑 EMERGÊNCIA MÉDICA / PRIMEIROS SOCORROS',
    VAZAMENTO: '🛢️ VAZAMENTO DE DIESEL / PRODUTO QUÍMICO'
  };

  const checklist = {};
  SECTORS.forEach(s => { checklist[s.id] = false; });
  const emgId = 'emg-' + Date.now();
  uiState.lastRemoteEmergencyId = emgId;

  uiState.activeEmergency = {
    id: emgId,
    mode: uiState.emergencyMode,
    type: uiState.emergencyType,
    typeLabel: typeMap[uiState.emergencyType] || 'EMERGÊNCIA GERAL',
    sectorId: uiState.emergencySectorId,
    sectorName: sec.name,
    nearestExit: sec.nearestExit,
    startedAt: Date.now(),
    elapsedSec: 0,
    soundMuted: false,
    checklist
  };

  // Transmite em tempo real para TODOS os celulares conectados na rede Wi-Fi (sem app externo!)
  fetch('/api/emergency/trigger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: emgId,
      mode: uiState.emergencyMode,
      type: uiState.emergencyType,
      typeLabel: uiState.activeEmergency.typeLabel,
      sectorId: uiState.emergencySectorId,
      sectorName: sec.name,
      nearestExit: sec.nearestExit,
      sound: uiState.emergencySound || 'cbm_truck'
    })
  }).catch(() => {});

  // Dispara som real da sirene de bombeiro / Defesa Civil
  SirenEngine.start(uiState.emergencySound || 'cbm_truck');

  // Dispara notificação real em massa para TODOS os celulares inscritos no canal geral da empresa
  const totalPop = SECTORS.reduce((acc, s) => acc + s.populationPerShift, 0);
  const pushTitle = `${uiState.emergencyMode === 'REAL' ? 'ALERTA EXTREMO' : 'SIMULADO'} - BRIGADA EXPRESSO PLANALTO`;
  const pushMsg = `${uiState.activeEmergency.typeLabel} em ${sec.name}. AVISO GERAL (${appState.brigadistas.length} brigadistas / ${totalPop} colaboradores): siga imediatamente para o Ponto de Encontro pela ${sec.nearestExit}.`;
  sendMobilePushAlert(pushTitle, pushMsg, false).then(() => {
    if (uiState.activeEmergency) renderEmergencyOverlay();
  });

  // Dispara Web Notification do sistema se autorizada
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(`🚨 ${uiState.emergencyMode === 'REAL' ? 'ALERTA EXTREMO' : 'SIMULADO'} · BRIGADA EXPRESSO PLANALTO`, {
        body: pushMsg,
        requireInteraction: true
      });
    } catch {}
  }

  renderEmergencyOverlay();
  if (uiState.emergencyTimerRef) clearInterval(uiState.emergencyTimerRef);
  uiState.emergencyTimerRef = setInterval(() => {
    if (!uiState.activeEmergency) return;
    uiState.activeEmergency.elapsedSec = Math.floor((Date.now() - uiState.activeEmergency.startedAt) / 1000);
    const timerNode = document.getElementById('emg-live-timer');
    if (timerNode) timerNode.textContent = formatDurationMMSS(uiState.activeEmergency.elapsedSec);
  }, 1000);
}

function toggleActiveEmergencyMute() {
  if (!uiState.activeEmergency) return;
  if (uiState.activeEmergency.soundMuted) {
    SirenEngine.start(uiState.emergencySound || 'cbm_truck');
    uiState.activeEmergency.soundMuted = false;
  } else {
    SirenEngine.stop();
    uiState.activeEmergency.soundMuted = true;
  }
  renderEmergencyOverlay();
}

function toggleEmergencyChecklistSector(sectorId) {
  if (!uiState.activeEmergency) return;
  uiState.activeEmergency.checklist[sectorId] = !uiState.activeEmergency.checklist[sectorId];
  renderEmergencyOverlay();
}

function stopActiveEmergency(saveToHistory = true, notifyServer = true) {
  SirenEngine.stop();
  if (notifyServer) {
    fetch('/api/emergency/stop', { method: 'POST' }).catch(() => {});
  }
  if (uiState.emergencyTimerRef) {
    clearInterval(uiState.emergencyTimerRef);
    uiState.emergencyTimerRef = null;
  }
  const emg = uiState.activeEmergency;
  uiState.activeEmergency = null;

  const ov = document.getElementById('emergency-overlay');
  if (ov) {
    ov.classList.add('hidden');
    ov.classList.remove('flex');
    ov.innerHTML = '';
  }

  if (saveToHistory && emg) {
    const confirmedCount = Object.values(emg.checklist).filter(Boolean).length;
    appState.drills.unshift({
      id: 'drill-' + Date.now(),
      date: getTodayISO(),
      type: emg.mode === 'REAL' ? 'Emergência Real' : 'Simulado',
      incident: emg.typeLabel.replace(/^[^\wÀ-ú]+\s*/, ''),
      sectorId: emg.sectorId,
      durationSec: Math.max(5, emg.elapsedSec),
      participants: 52 + confirmedCount * 2,
      notes: `${confirmedCount}/${SECTORS.length} setores confirmados no Ponto de Encontro.`
    });
    saveBrigadeState(appState);
    renderAll();
    showToast('Ocorrência Encerrada & Registrada', `Tempo total: ${formatDurationMMSS(Math.max(5, emg.elapsedSec))} · Sirene desligada.`, 'success');
  }
}

function renderEmergencyOverlay() {
  const ov = document.getElementById('emergency-overlay');
  const emg = uiState.activeEmergency;
  if (!ov || !emg) return;

  ov.classList.remove('hidden');
  ov.classList.add('flex');

  const confirmedCount = Object.values(emg.checklist).filter(Boolean).length;
  const isReal = emg.mode === 'REAL';

  ov.innerHTML = `
    <!-- Civil Defense Flashing Top Banner -->
    <div class="${isReal ? 'emergency-flash-bar' : 'bg-amber-600'} px-4 py-4 text-center border-b-2 border-white/25 shrink-0">
      <div class="max-w-3xl mx-auto flex flex-wrap items-center justify-center gap-2">
        <span class="px-2.5 py-0.5 rounded bg-black/30 font-mono text-xs font-extrabold uppercase tracking-wider">
          ${isReal ? '⚠️ ALERTA EXTREMO · ESTILO DEFESA CIVIL' : '🧪 SIMULADO DE TREINAMENTO ATIVO'}
        </span>
        <span class="text-xs font-mono font-bold text-white/95">BRIGADA DE INCÊNDIO · EXPRESSO PLANALTO</span>
      </div>
      <div class="font-display font-extrabold text-xl sm:text-3xl mt-1.5 tracking-tight leading-tight">${escapeHtml(emg.typeLabel)}</div>
    </div>

    <div class="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-6 space-y-5">
      <!-- Siren Sound Wave + Live Evacuation Timer -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="rounded-2xl bg-white/[0.07] border border-white/15 p-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-mono uppercase text-red-300">Sirene de Bombeiro</div>
            <div class="font-display font-bold text-sm mt-0.5">${emg.soundMuted ? '🔇 Som Silenciado' : '🔊 Tocando em Alta Potência'}</div>
          </div>
          <div class="flex items-center gap-2">
            ${!emg.soundMuted ? `
              <div class="flex items-center gap-1 h-7">
                ${[0, 0.12, 0.24, 0.36, 0.48].map(d => `<span class="w-1.5 h-full rounded-full bg-fire-500 siren-bar" style="animation-delay:${d}s"></span>`).join('')}
              </div>
            ` : ''}
            <button onclick="toggleActiveEmergencyMute()" class="min-h-[42px] px-3.5 py-2 rounded-xl ${emg.soundMuted ? 'bg-fire-600 text-white' : 'bg-white text-navy-950'} font-bold text-xs whitespace-nowrap">
              ${emg.soundMuted ? '🔊 Religar' : '🔇 Silenciar'}
            </button>
          </div>
        </div>

        <div class="rounded-2xl bg-white/[0.07] border border-white/15 p-4 flex items-center justify-between">
          <div>
            <div class="text-[11px] font-mono uppercase text-emerald-300">Cronômetro de Evacuação</div>
            <div class="text-[11px] text-slate-300">Meta segura: &lt; 03:00 min</div>
          </div>
          <div id="emg-live-timer" class="font-mono font-extrabold text-3xl text-white tabular-nums">${formatDurationMMSS(emg.elapsedSec)}</div>
        </div>
      </div>

      <!-- Mandatory Escape Guidance -->
      <div class="rounded-2xl bg-emerald-950/80 border-2 border-emerald-500 p-4 sm:p-5 space-y-2">
        <div class="text-xs font-mono font-bold uppercase text-emerald-300">Instrução Imediata · Setor Afetado: ${escapeHtml(emg.sectorName)}</div>
        <div class="font-display font-extrabold text-base sm:text-lg text-white leading-snug">
          ➡️ Siga pela rota verde: ${escapeHtml(emg.nearestExit)}
        </div>
        <div class="text-xs text-emerald-100">
          🏁 Reúna-se no <strong>${escapeHtml(ASSEMBLY_POINT.name)}</strong>. Não utilize veículos e não retorne para buscar objetos pessoais.
        </div>
      </div>

      <!-- 1-Tap Emergency Calls -->
      <div class="grid grid-cols-3 gap-2.5">
        <a href="tel:193" class="min-h-[54px] rounded-xl bg-fire-600 hover:bg-fire-500 text-white flex flex-col items-center justify-center p-2 font-display font-extrabold shadow-fireGlow">
          <span class="text-base font-mono">📞 193</span>
          <span class="text-[10px] uppercase">Bombeiros</span>
        </a>
        <a href="tel:192" class="min-h-[54px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white flex flex-col items-center justify-center p-2 font-display font-extrabold">
          <span class="text-base font-mono">📞 192</span>
          <span class="text-[10px] uppercase">SAMU</span>
        </a>
        <a href="tel:199" class="min-h-[54px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white flex flex-col items-center justify-center p-2 font-display font-extrabold">
          <span class="text-base font-mono">📞 199</span>
          <span class="text-[10px] uppercase">Defesa Civil</span>
        </a>
      </div>

      <!-- Mass Broadcast Live Status (All Registered Employees Notified) -->
      <div class="rounded-2xl bg-white/[0.06] border border-emerald-400/35 p-4 sm:p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="font-display font-bold text-sm text-white">📡 Disparo em Massa — Todos os Funcionários Cadastrados</div>
            <div class="text-[11px] text-slate-300">
              Canal geral corporativo: <code class="font-mono text-emerald-300">${escapeHtml(uiState.mobilePushChannel)}</code> · ${appState.brigadistas.length} brigadistas + ${SECTORS.reduce((a, b) => a + b.populationPerShift, 0)} colaboradores/turno
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full font-mono text-[11px] font-bold shrink-0 ${
            uiState.mobilePushLastStatus && uiState.mobilePushLastStatus.ok
              ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
              : 'bg-amber-500/25 border border-amber-400/40 text-amber-200'
          }">
            ${uiState.mobilePushLastStatus && uiState.mobilePushLastStatus.ok
              ? `✓ Push Geral Enviado (${uiState.mobilePushLastStatus.time})`
              : '⏳ Enviando Push Geral...'}
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
          ${appState.brigadistas.map(b => `
            <div class="px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 flex items-center justify-between gap-2 text-[11px]">
              <div class="flex items-center gap-2 min-w-0">
                <img src="${b.photo}" class="w-6 h-6 rounded-md object-cover shrink-0"/>
                <div class="min-w-0">
                  <div class="font-semibold text-white truncate">${escapeHtml(b.name)}</div>
                  <div class="text-[9.5px] text-slate-400 truncate">${escapeHtml(b.departmentName)} · ${escapeHtml(b.phone)}</div>
                </div>
              </div>
              <span class="text-emerald-300 font-mono text-[10px] font-bold shrink-0">✓ Enviado</span>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Digital Roll Call at Assembly Point -->
      <div class="rounded-2xl bg-white/[0.06] border border-white/15 p-4 sm:p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="font-display font-bold text-sm text-white">🏁 Chamada Digital no Ponto de Encontro</div>
            <div class="text-[11px] text-slate-300">Confirme cada setor evacuado e sem ausentes.</div>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 font-mono text-xs font-bold text-emerald-300">
            ${confirmedCount} / ${SECTORS.length} setores seguros
          </span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${SECTORS.map(s => {
            const ok = Boolean(emg.checklist[s.id]);
            return `
              <button onclick="toggleEmergencyChecklistSector('${s.id}')" class="min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                ok ? 'bg-emerald-600/30 border-emerald-400 text-white' : 'bg-white/[0.04] border-white/15 text-slate-200 hover:bg-white/10'
              }">
                <span class="text-xs font-semibold truncate">${escapeHtml(s.shortName)} (${s.populationPerShift} pess.)</span>
                <span class="font-mono text-xs font-bold shrink-0">${ok ? '✓ SEGURO' : 'Pendente'}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- End Emergency CTA -->
      <div class="pt-2 pb-6">
        <button onclick="stopActiveEmergency(true)" class="w-full min-h-[52px] rounded-2xl bg-white hover:bg-emerald-50 text-navy-950 font-display font-extrabold text-sm uppercase tracking-wide shadow-xl transition">
          ✓ Encerrar Ocorrência, Desligar Sirene &amp; Salvar Tempo
        </button>
      </div>
    </div>
  `;
}

function updateMobilePushChannel(val) {
  const clean = String(val || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  uiState.mobilePushChannel = clean || 'brigada-planalto-1930';
  try { localStorage.setItem('brigada_push_channel_v1', uiState.mobilePushChannel); } catch {}
}

function copyMobilePushChannel() {
  const ch = uiState.mobilePushChannel;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(ch).then(() => {
      showToast('Canal Copiado!', `Cole "${ch}" no app ntfy do seu celular (botão +).`, 'success');
    }).catch(() => {
      showToast('Canal do Celular', `Digite "${ch}" no app ntfy.`, 'info');
    });
  }
}

async function sendMobilePushAlert(title, message, isTest = true) {
  const channel = (uiState.mobilePushChannel || '').trim();
  if (!channel) {
    showToast('Informe um canal', 'Digite um nome de canal para enviar ao celular.', 'warning');
    return;
  }
  try {
    const useBackendRelay = !window.location.hostname.endsWith('github.io');
    let resp;
    if (useBackendRelay) {
      resp = await fetch('/api/push-ntfy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, title, message })
      });
    } else {
      const url = `https://ntfy.sh/${encodeURIComponent(channel)}?title=${encodeURIComponent(title)}&priority=urgent&tags=rotating_light,fire_engine`;
      resp = await fetch(url, {
        method: 'POST',
        body: message
      });
    }
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    if (resp.ok) {
      uiState.mobilePushLastStatus = { ok: true, time: hhmm, channel };
      if (isTest) {
        showToast('📲 Alerta Enviado ao Celular!', `Disparado em prioridade URGENTE para o canal "${channel}" às ${hhmm}.`, 'success');
        renderMain();
      }
    } else {
      uiState.mobilePushLastStatus = { ok: false, time: `HTTP ${resp.status}`, channel };
      if (isTest) {
        showToast('Erro no envio ao celular', `Servidor retornou HTTP ${resp.status}.`, 'danger');
        renderMain();
      }
    }
  } catch (err) {
    uiState.mobilePushLastStatus = { ok: false, time: 'sem rede', channel };
    if (isTest) {
      showToast('Sem conexão para Push', 'Verifique se este computador tem acesso à internet para enviar ao celular.', 'warning');
      renderMain();
    }
  }
}

function triggerTestMobilePush() {
  const sec = getSectorById(uiState.emergencySectorId);
  const title = 'TESTE DE ALERTA - BRIGADA EXPRESSO PLANALTO';
  const msg = `🚒 Teste de notificação urgente (estilo Defesa Civil) disparado do painel! Setor selecionado: ${sec.name}. Saída: ${sec.nearestExit}.`;
  sendMobilePushAlert(title, msg, true);
}

function renderEmergencyView() {
  const circumference = 2 * Math.PI * 56;
  const isReal = uiState.emergencyMode === 'REAL';
  const pushSupported = 'Notification' in window;
  const pushGranted = pushSupported && Notification.permission === 'granted';

  return `
    <div class="animate-view space-y-5 sm:space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <h1 class="font-display font-extrabold text-xl sm:text-2xl text-navy-900 leading-tight">Central de Emergência · Sirene &amp; Alerta Estilo Defesa Civil</h1>
          <p class="text-xs text-slate-500 mt-1">Acionamento protegido contra disparo acidental (segurar 2s) com som real de sirene de bombeiro e chamada no Ponto de Encontro.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button onclick="openPhonesManagerModal()" class="flex-1 sm:flex-none justify-center min-h-[42px] sm:min-h-0 px-4 py-2 rounded-xl bg-navy-900 hover:bg-fire-600 text-white font-display font-bold text-xs transition whitespace-nowrap">
            📱 Cadastrar / Editar Celulares (${appState.brigadistas.length})
          </button>
          <button onclick="requestBrowserPushPermission()" class="flex-1 sm:flex-none justify-center min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl border ${pushGranted ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-navy-900 border-slate-200 hover:bg-slate-50'} font-semibold text-xs transition whitespace-nowrap">
            ${pushGranted ? '✓ Push Ativo' : '🔔 Ativar Push'}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        <!-- Left Config Panel -->
        <div class="xl:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6 space-y-5">
          <!-- Mode Switch: SIMULADO vs REAL -->
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">1. Tipo de Acionamento (Evita Pânico em Treinos)</label>
            <div class="grid grid-cols-2 gap-2.5">
              <button onclick="setEmergencyField('emergencyMode', 'SIMULADO')" class="min-h-[48px] p-3 rounded-xl border-2 text-left transition ${
                !isReal ? 'bg-amber-50 border-amber-500 text-amber-950' : 'bg-slate-50 border-slate-200 text-slate-600'
              }">
                <div class="font-display font-extrabold text-xs sm:text-sm">🧪 Modo Simulado</div>
                <div class="text-[11px] opacity-80">Treinamento e cronômetro</div>
              </button>
              <button onclick="setEmergencyField('emergencyMode', 'REAL')" class="min-h-[48px] p-3 rounded-xl border-2 text-left transition ${
                isReal ? 'bg-fire-50 border-fire-600 text-fire-700' : 'bg-slate-50 border-slate-200 text-slate-600'
              }">
                <div class="font-display font-extrabold text-xs sm:text-sm">🚨 Emergência Real</div>
                <div class="text-[11px] opacity-80">Alerta extremo geral</div>
              </button>
            </div>
          </div>

          <!-- Occurrence Type -->
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">2. Natureza da Ocorrência</label>
            <div class="grid grid-cols-2 gap-2">
              ${[
                { k: 'INCENDIO', lbl: '🔥 Incêndio' },
                { k: 'ABANDONO', lbl: '🏃 Abandono Geral' },
                { k: 'APH', lbl: '🚑 Primeiros Socorros' },
                { k: 'VAZAMENTO', lbl: '🛢️ Vazamento Diesel' }
              ].map(t => `
                <button onclick="setEmergencyField('emergencyType', '${t.k}')" class="min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold transition text-left ${
                  uiState.emergencyType === t.k ? 'bg-navy-900 text-white border-navy-900' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }">${t.lbl}</button>
              `).join('')}
            </div>
          </div>

          <!-- Sector + Siren Sound -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">3. Setor da Ocorrência</label>
              <select onchange="setEmergencyField('emergencySectorId', this.value)" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-navy-900">
                ${SECTORS.map(s => `<option value="${s.id}" ${uiState.emergencySectorId === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">4. Toque Sonoro de Alerta</label>
              <select onchange="setEmergencyField('emergencySound', this.value)" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-navy-900">
                <option value="cbm_truck" ${uiState.emergencySound === 'cbm_truck' ? 'selected' : ''}>🚒 Caminhão Corpo de Bombeiros (Bitonal + Buzina)</option>
                <option value="q2b_wail" ${uiState.emergencySound === 'q2b_wail' ? 'selected' : ''}>🚒 Caminhão Bombeiros Q2B (Giro + Buzina)</option>
                <option value="civil_defense" ${uiState.emergencySound === 'civil_defense' ? 'selected' : ''}>📢 Alerta Defesa Civil + Caminhão Bombeiros</option>
              </select>
            </div>
          </div>

          <!-- Quick 1-tap emergency dial (Full Garage External Contacts NBR 14276) -->
          <div class="pt-3 border-t border-slate-100 space-y-2.5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-600">Contatos de Emergência da Garagem (1 Toque)</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              ${EXTERNAL_EMERGENCY_CONTACTS.map(c => `
                <a href="tel:${c.phone}" class="min-h-[44px] px-3 py-2 rounded-xl border ${c.phone === '193' ? 'bg-fire-50 hover:bg-red-100 border-red-200 text-fire-700' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-navy-900'} flex items-center justify-between gap-2 transition">
                  <div class="min-w-0">
                    <div class="font-bold text-xs truncate">${escapeHtml(c.name)}</div>
                    <div class="text-[10px] text-slate-600 truncate">${escapeHtml(c.role)}</div>
                  </div>
                  <span class="font-mono font-extrabold text-xs shrink-0">${escapeHtml(c.displayPhone || c.phone)}</span>
                </a>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Right Trigger Pod (Hold 2s — Keyboard + Touch + Pointer Accessible!) -->
        <div class="xl:col-span-5 min-w-0 rounded-2xl sidebar-brigada text-white p-5 sm:p-7 border border-white/10 shadow-xl flex flex-col items-center justify-between text-center gap-5">
          <div class="space-y-1">
            <span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold uppercase ${isReal ? 'bg-fire-700 text-white' : 'bg-amber-400 text-navy-950'}">
              ${isReal ? 'PRONTO · EMERGÊNCIA REAL' : 'PRONTO · MODO SIMULADO'}
            </span>
            <h2 class="font-display font-extrabold text-lg text-white pt-1">Disparar Sirene &amp; Aviso Geral</h2>
            <p class="text-xs text-slate-200">Mantenha pressionado por 2 segundos (toque, mouse ou tecla Espaço/Enter).</p>
          </div>

          <!-- Circular Hold-2s Button -->
          <div class="relative w-44 h-44 flex items-center justify-center no-select">
            <svg class="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" aria-hidden="true" viewBox="0 0 132 132">
              <circle cx="66" cy="66" r="56" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="8"/>
              <circle id="hold-progress-ring" cx="66" cy="66" r="56" fill="none" stroke="${isReal ? '#EF4444' : '#F59E0B'}" stroke-width="8" stroke-linecap="round"
                stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${circumference.toFixed(1)}"/>
            </svg>
            <button type="button"
              aria-label="Segurar 2 segundos para disparar sirene e alerta de emergência"
              onpointerdown="startHoldEmergency(event)" onpointerup="cancelHoldEmergency()" onpointerleave="cancelHoldEmergency()" onpointercancel="cancelHoldEmergency()"
              onkeydown="if((event.key===' '||event.key==='Enter') && !event.repeat){ startHoldEmergency(event); }"
              onkeyup="if(event.key===' '||event.key==='Enter'){ cancelHoldEmergency(); }"
              onblur="cancelHoldEmergency()"
              class="w-32 h-32 rounded-full ${isReal ? 'bg-gradient-to-br from-fire-500 to-fire-700 shadow-fireGlow' : 'bg-gradient-to-br from-amber-500 to-orange-600'} text-white font-display font-extrabold flex flex-col items-center justify-center gap-1 active:scale-95 transition cursor-pointer border-4 border-white/25">
              <span class="text-3xl" aria-hidden="true">🚨</span>
              <span id="hold-progress-label" class="text-[10px] tracking-wide px-2 leading-tight">SEGURE 2s PARA DISPARAR</span>
            </button>
          </div>

          <div class="w-full space-y-2">
            <button onclick="testQuickSirenToast()" class="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition">
              Ouvir Teste Acústico da Sirene (4s)
            </button>
            <button onclick="triggerActiveEmergency()" class="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white text-xs font-semibold transition">
              Executar Simulação em Tela Cheia →
            </button>
          </div>
        </div>
      </div>

      <!-- Executive Collapsible Drawer: Rede, Push & Arquitetura TI (oculta bastidores na tela principal!) -->
      <details class="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <summary class="cursor-pointer px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 transition select-none">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-navy-900 font-mono text-[10.5px] font-bold">TI / SESMT</span>
            <span class="font-display font-bold text-sm text-navy-900">Configurações de Rede Wi-Fi, Push em Massa &amp; Arquitetura 3 Camadas</span>
          </div>
          <span class="text-xs font-mono font-bold text-emerald-700">🟢 ${uiState.connectedDevices} terminal(is) · Expandir ▾</span>
        </summary>
        <div class="p-4 sm:p-6 pt-2 space-y-5 border-t border-slate-100">

      <!-- DIRECT WI-FI REAL-TIME CELLPHONE TEST (NO EXTRA APP NEEDED!) -->
      <div class="bg-white rounded-2xl border-2 border-emerald-500/60 shadow-card p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10.5px] font-bold mb-1.5">
              ⚡ TESTE DIRETO NO CELULAR · SEM BAIXAR NENHUM APP (MESMO WI-FI)
            </div>
            <h2 class="font-display font-extrabold text-base text-navy-900">Receber a Tela Vermelha + Sirene do Caminhão Direto no Celular Agora</h2>
            <p class="text-xs text-slate-500 mt-0.5">Abra o endereço abaixo no navegador do seu celular (conectado no mesmo Wi-Fi deste computador). Quando você apertar 🚨 aqui, o celular abre a <strong>tela cheia estilo Defesa Civil + Sirene</strong> na mesma hora!</p>
          </div>
          <span id="live-devices-pill" class="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-xs font-bold whitespace-nowrap shrink-0">
            🟢 ${uiState.connectedDevices} dispositivo${uiState.connectedDevices === 1 ? '' : 's'} conectado${uiState.connectedDevices === 1 ? '' : 's'}
          </span>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div class="flex-1 min-w-0 space-y-1">
            <div class="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">1. Digite este link no Chrome / Safari do seu celular:</div>
            <div class="font-mono font-extrabold text-sm sm:text-base text-navy-900 break-all">${escapeHtml(uiState.lanUrl)}</div>
            <div class="text-[11px] text-slate-500">2. No celular, toque em <strong>"🔔 Armar Sirene neste Celular"</strong> · 3. Dispare o botão 🚨 no computador!</div>
          </div>
          <div class="flex flex-col sm:flex-row gap-2 shrink-0">
            <button onclick="armPhoneAudioForLiveAlert()" class="min-h-[44px] px-4 py-2 rounded-xl ${uiState.phoneAudioArmed ? 'bg-emerald-600 text-white' : 'bg-navy-900 hover:bg-emerald-600 text-white'} font-display font-bold text-xs transition whitespace-nowrap">
              ${uiState.phoneAudioArmed ? '✓ Sirene Armada neste Aparelho' : '🔔 Armar Sirene neste Aparelho'}
            </button>
          </div>
        </div>
      </div>

      <!-- REAL MOBILE PUSH NOTIFICATION TESTER (PC -> CELLPHONE EVEN WITH APP CLOSED) -->
      <div class="bg-white rounded-2xl border-2 border-fire-600/30 shadow-card p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-fire-50 text-fire-700 border border-red-200 font-mono text-[10.5px] font-bold mb-1.5">
              📡 DISPARO EM MASSA · TODOS OS FUNCIONÁRIOS CADASTRADOS (${appState.brigadistas.length} BRIGADISTAS + ${SECTORS.reduce((a, b) => a + b.populationPerShift, 0)}/TURNO)
            </div>
            <h2 class="font-display font-extrabold text-base text-navy-900">Disparo Geral no Celular de Todos os Funcionários (Mesmo c/ App Fechado)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Ao disparar o botão 🚨 acima, <strong>todos os funcionários inscritos neste canal corporativo único</strong> recebem a notificação urgente ao mesmo tempo. Em produção (i9 + Supabase), o envio vai direto para 100% dos aparelhos/WhatsApps cadastrados automaticamente.</p>
          </div>
          ${uiState.mobilePushLastStatus ? `
            <span class="px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold shrink-0 whitespace-nowrap ${uiState.mobilePushLastStatus.ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-fire-50 text-fire-700 border border-red-200'}">
              ${uiState.mobilePushLastStatus.ok ? `✓ Enviado às ${uiState.mobilePushLastStatus.time}` : '⚠ Falha no envio'}
            </span>
          ` : ''}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div class="font-display font-bold text-navy-900">Passo 1 · Instalar app grátis</div>
            <p class="text-slate-600 mt-1 leading-relaxed">No seu celular (Android ou iPhone), instale o app gratuito <strong>ntfy</strong> na Play Store ou App Store (não precisa criar conta).</p>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div class="font-display font-bold text-navy-900">Passo 2 · Inscrever no canal</div>
            <p class="text-slate-600 mt-1 leading-relaxed">Abra o <strong>ntfy</strong>, toque em <strong>+</strong> e digite exatamente o nome do canal abaixo. <em>(No Android, ative "Prioridade Máxima" nas permissões do ntfy.)</em></p>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div class="font-display font-bold text-navy-900">Passo 3 · Disparar alerta</div>
            <p class="text-slate-600 mt-1 leading-relaxed">Clique em <strong>Enviar Teste</strong> abaixo ou segure o botão <strong>🚨 SEGURE 2s</strong> acima — a notificação urgente chega na hora no celular!</p>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 pt-1">
          <div class="flex-1 min-w-0">
            <label class="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1">Canal Geral da Empresa (todos os celulares neste canal recebem juntos)</label>
            <div class="flex gap-2">
              <input type="text" value="${escapeHtml(uiState.mobilePushChannel)}" oninput="updateMobilePushChannel(this.value)"
                class="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white font-mono font-bold text-xs text-navy-900"/>
              <button onclick="copyMobilePushChannel()" class="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs whitespace-nowrap shrink-0">
                📋 Copiar
              </button>
            </div>
          </div>
          <button onclick="triggerTestMobilePush()" class="min-h-[44px] px-5 py-2.5 rounded-xl bg-fire-600 hover:bg-fire-500 text-white font-display font-extrabold text-xs uppercase tracking-wide shadow-fireGlow transition whitespace-nowrap shrink-0">
            📲 Enviar Teste p/ Meu Celular Agora
          </button>
        </div>
      </div>

      <!-- Technical Viability Card (Civil Defense 3-Layer Architecture) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-6">
        <h2 class="font-display font-bold text-base text-navy-900 mb-1">Como Todos Recebem Mesmo com o App Fechado (Arquitetura 3 Camadas)</h2>
        <p class="text-xs text-slate-500 mb-4">O canal nativo da Defesa Civil (Cell Broadcast) é exclusivo do governo/Anatel — abaixo está a arquitetura corporativa viável em 3 níveis:</p>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span class="px-2 py-0.5 rounded bg-navy-900 text-white font-mono text-[10px] font-bold">NÍVEL 1 · ATIVO AGORA</span>
            <h3 class="font-display font-bold text-sm text-navy-900 mt-2">Web App / PWA + Sirene Web Audio</h3>
            <p class="text-slate-600 mt-1 leading-relaxed">Sirene real gerada offline, alerta tela cheia estilo Defesa Civil, vibração e Web Push para testes imediatos via link.</p>
          </div>
          <div class="p-4 rounded-xl bg-fire-50/70 border border-red-200">
            <span class="px-2 py-0.5 rounded bg-fire-600 text-white font-mono text-[10px] font-bold">NÍVEL 2 · PRODUÇÃO NATIVA</span>
            <h3 class="font-display font-bold text-sm text-navy-900 mt-2">Android Alarm + iOS Critical Alerts</h3>
            <p class="text-slate-600 mt-1 leading-relaxed">Empacotando com Capacitor/Flutter: acorda a tela bloqueada com app fechado e fura o modo silencioso ("Não Perturbe").</p>
          </div>
          <div class="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span class="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px] font-bold">NÍVEL 3 · REDUNDÂNCIA 100%</span>
            <h3 class="font-display font-bold text-sm text-navy-900 mt-2">WhatsApp + Ligação + Sirene IoT</h3>
            <p class="text-slate-600 mt-1 leading-relaxed">Edge Function no Supabase dispara WhatsApp/SMS/Voz simultâneos e pode acionar uma sirene física Wi-Fi na garagem.</p>
          </div>
        </div>
      </div>
        </div>
      </details>
    </div>
  `;
}

// ============================================================================
// MODAIS INTERATIVOS (LANÇAR TREINO, HISTÓRICO, ADICIONAR BRIGADISTA, SUPABASE)
// ============================================================================
function closeModal() {
  uiState.editingPhoneBrigId = null;
  const root = document.getElementById('modal-root');
  if (root) {
    root.classList.add('hidden');
    root.classList.remove('flex');
    root.innerHTML = '';
  }
  if (uiState.lastFocusedBeforeModal && typeof uiState.lastFocusedBeforeModal.focus === 'function') {
    try { uiState.lastFocusedBeforeModal.focus(); } catch {}
    uiState.lastFocusedBeforeModal = null;
  }
}

function openSupabaseGuideModal() {
  uiState.lastFocusedBeforeModal = document.activeElement;
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-2">
        <div>
          <h3 id="modal-title" class="font-display font-bold text-base">Estrutura Banco Supabase · Schema <code class="text-emerald-300">brigada</code> (i9)</h3>
          <p class="text-[11px] text-slate-300 mt-0.5">Modelagem pronta para produção: 12 tabelas normalizadas, RLS seguro, Realtime e 4 views de BI.</p>
        </div>
        <button onclick="closeModal()" aria-label="Fechar janela" class="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0">✕</button>
      </div>
      <div class="p-5 space-y-4 text-xs overflow-y-auto">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200"><div class="font-mono font-extrabold text-lg text-emerald-800">12</div><div class="text-[10.5px] font-semibold text-emerald-900">Tabelas SQL</div></div>
          <div class="p-3 rounded-xl bg-blue-50 border border-blue-200"><div class="font-mono font-extrabold text-lg text-navy-900">4</div><div class="text-[10.5px] font-semibold text-slate-700">Views BI / KPI</div></div>
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200"><div class="font-mono font-extrabold text-lg text-amber-800">RLS</div><div class="text-[10.5px] font-semibold text-amber-900">Segurança i9</div></div>
          <div class="p-3 rounded-xl bg-fire-50 border border-red-200"><div class="font-mono font-extrabold text-lg text-fire-700">RT</div><div class="text-[10.5px] font-semibold text-fire-700">Alerta Tempo Real</div></div>
        </div>

        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div class="font-display font-bold text-navy-900">Como subir no seu Supabase i9 em 4 passos:</div>
          <ol class="list-decimal pl-4 space-y-1.5 text-slate-700 leading-relaxed">
            <li>Abra seu projeto no <strong>Supabase Dashboard → SQL Editor → New Query</strong>.</li>
            <li>Execute o arquivo <strong><code>supabase/001_brigada_i9_schema.sql</code></strong> (cria schema <code>brigada</code>, 12 tabelas, índices FK/parciais, RLS com <code>(select auth.uid())</code>, Realtime em <code>alertas_emergencia</code> e views analíticas).</li>
            <li>Execute <strong><code>supabase/002_seed_expresso_planalto.sql</code></strong> para popular setores, saídas, contatos e AVCB.</li>
            <li>Vá em <strong>Project Settings → Data API → Exposed schemas</strong> e adicione <strong><code>brigada</code></strong>.</li>
          </ol>
        </div>

        <div class="flex flex-wrap gap-2">
          <a href="supabase/001_brigada_i9_schema.sql" download="001_brigada_i9_schema.sql" class="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-display font-bold text-xs flex items-center justify-center gap-1.5 transition whitespace-nowrap">
            ⬇ Baixar 001_brigada_i9_schema.sql
          </a>
          <a href="supabase/002_seed_expresso_planalto.sql" download="002_seed_expresso_planalto.sql" class="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-display font-bold text-xs flex items-center justify-center gap-1.5 transition whitespace-nowrap">
            ⬇ Baixar 002_seed_expresso_planalto.sql
          </a>
        </div>
      </div>
    </div>
  `;
}

function openLogTrainingModal(preBrigId = null) {
  uiState.lastFocusedBeforeModal = document.activeElement;
  const root = document.getElementById('modal-root');
  if (!root) return;
  const targetId = preBrigId || appState.brigadistas[0]?.id;

  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-2">
        <div>
          <h3 id="modal-title" class="font-display font-bold text-base">Registrar Treinamento de Brigadista (NBR 14276)</h3>
          <p class="text-[11px] text-slate-300 mt-0.5">Atualiza imediatamente a carga horária individual e o status mensal.</p>
        </div>
        <button onclick="closeModal()" aria-label="Fechar janela" class="w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center">✕</button>
      </div>
      <form onsubmit="event.preventDefault(); confirmLogTraining();" class="p-5 space-y-4 text-xs overflow-y-auto">
        <div>
          <label for="tr-brig-select" class="block font-bold text-slate-700 mb-1">Brigadista</label>
          <select id="tr-brig-select" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-navy-900">
            ${appState.brigadistas.map(b => `<option value="${b.id}" ${b.id === targetId ? 'selected' : ''}>${escapeHtml(b.name)} — ${escapeHtml(b.departmentName)}</option>`).join('')}
          </select>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="tr-date-input" class="block font-bold text-slate-700 mb-1">Data do Treinamento</label>
            <input id="tr-date-input" type="date" value="${getTodayISO()}" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-mono"/>
          </div>
          <div>
            <label for="tr-hours-input" class="block font-bold text-slate-700 mb-1">Carga Horária (1–24h)</label>
            <input id="tr-hours-input" type="number" min="1" max="24" value="2" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"/>
          </div>
        </div>
        <div>
          <label for="tr-topic-input" class="block font-bold text-slate-700 mb-1">Módulo Oficial ABNT NBR 14276</label>
          <select id="tr-topic-input" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-navy-900">
            ${NBR_TRAINING_MODULES.map(mod => `<option value="${escapeHtml(mod.title)}">${escapeHtml(mod.title)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="tr-inst-input" class="block font-bold text-slate-700 mb-1">Instrutor Responsável</label>
          <input id="tr-inst-input" type="text" value="Adriana Silva · TST / Bombeiro Civil" class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300"/>
        </div>
        <div class="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
          <button type="button" onclick="closeModal()" class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold">Cancelar</button>
          <button type="submit" class="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-display font-bold">
            ✓ Salvar Treinamento
          </button>
        </div>
      </form>
    </div>
  `;
}

function confirmLogTraining() {
  const brigId = document.getElementById('tr-brig-select')?.value;
  const date = document.getElementById('tr-date-input')?.value || getTodayISO();
  const hours = Math.min(24, Math.max(1, Number(document.getElementById('tr-hours-input')?.value || 2)));
  const topic = (document.getElementById('tr-topic-input')?.value || 'Treinamento Mensal Brigada').trim();
  const instructor = (document.getElementById('tr-inst-input')?.value || 'SESMT').trim();

  const b = appState.brigadistas.find(x => x.id === brigId);
  if (!b) return;
  if (!Array.isArray(b.trainings)) b.trainings = [];
  b.trainings.unshift({ date, topic, hours, instructor });
  if (b.roleInBrigade.includes('Candidat')) {
    b.roleInBrigade = 'Brigadista Combate';
  }
  saveBrigadeState(appState);
  closeModal();
  renderAll();
  showToast('Treinamento Registrado!', `+${hours}h lançadas para ${b.name}. Cobertura NBR e Prontidão atualizadas!`, 'success');
}

function openTrainingHistoryModal(brigId) {
  const b = appState.brigadistas.find(x => x.id === brigId);
  if (!b) return;
  const m = computeBrigadistaMetrics(b);
  const root = document.getElementById('modal-root');
  if (!root) return;

  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <img src="${m.photo}" class="w-10 h-10 rounded-xl object-cover border border-white/20 shrink-0"/>
          <div class="min-w-0">
            <div class="font-display font-bold text-sm truncate">${escapeHtml(m.name)}</div>
            <div class="text-[11px] text-slate-300 truncate">${escapeHtml(m.departmentName)} · Total ${m.totalHours}h</div>
          </div>
        </div>
        <button onclick="closeModal()" class="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0">✕</button>
      </div>
      <div class="p-5 space-y-3 text-xs overflow-y-auto">
        <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <span>Formação Inicial: <strong>${m.formationHours}h</strong> · Reciclagens Mensais: <strong>${m.monthlyHours}h</strong></span>
          ${getTrainingBadgeHTML(m)}
        </div>
        ${(m.trainings || []).length === 0 ? `
          <div class="p-6 text-center rounded-xl border border-dashed border-red-300 bg-fire-50/40 text-fire-700 font-semibold">
            Nenhum treinamento registrado ainda (0h). Este colaborador está bloqueado até concluir a formação.
          </div>
        ` : `
          <div class="space-y-2">
            ${m.trainings.map(t => `
              <div class="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-bold text-navy-900">${escapeHtml(t.topic)}</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Instrutor: ${escapeHtml(t.instructor)} · ${formatDateBR(t.date)}</div>
                </div>
                <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold shrink-0">+${t.hours}h</span>
              </div>
            `).join('')}
          </div>
        `}
        <button onclick="openLogTrainingModal('${m.id}')" class="w-full min-h-[44px] rounded-xl bg-navy-900 hover:bg-emerald-600 text-white font-display font-bold">
          + Lançar Novo Treinamento para ${escapeHtml(m.name.split(' ')[0])}
        </button>
      </div>
    </div>
  `;
}

function openBrigadistaWhatsApp(brigId) {
  const b = appState.brigadistas.find(x => x.id === brigId);
  if (!b) return;
  const raw = String(b.phone || '').replace(/\D/g, '');
  const digits = (raw.length === 10 || raw.length === 11) ? ('55' + raw) : raw;
  if (digits.length < 12) {
    showToast('Sem WhatsApp cadastrado', `Cadastre o celular de ${b.name} para enviar mensagem pelo WhatsApp Web.`, 'warning');
    uiState.editingPhoneBrigId = b.id;
    openPhonesManagerModal();
    return;
  }

  const m = computeBrigadistaMetrics(b);
  const sec = getSectorById(b.sectorId);
  const firstName = (b.name || '').split(' ')[0];
  let msg = '';
  if (m.trainingStatus === 'SEM_TREINAMENTO') {
    msg = `Olá, ${firstName}! Aqui é a Coordenação da Brigada de Incêndio · Expresso Planalto.\nIdentificamos que sua formação inicial NBR 14276 ainda está pendente (0h) no setor ${sec.shortName}. Podemos agendar seu treinamento obrigatório?`;
  } else if (m.trainingStatus === 'ATRASADO') {
    msg = `Olá, ${firstName}! Aqui é a Brigada de Incêndio · Expresso Planalto.\nSua reciclagem mensal NBR 14276 está há ${m.daysSinceLastTraining} dias sem registro (${m.totalHours}h acumuladas). Podemos confirmar sua presença na próxima turma?`;
  } else {
    msg = `Olá, ${firstName}! Contato da Brigada de Incêndio · Expresso Planalto (${sec.shortName} · Turno ${b.shift}).`;
  }

  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const url = isMobile
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(msg)}`;

  window.open(url, '_blank', 'noopener,noreferrer');
  showToast(
    `Abrindo ${isMobile ? 'WhatsApp' : 'WhatsApp Web'} · ${b.name}`,
    `Mensagem pronta para ${b.phone} — basta confirmar o envio.`,
    'success'
  );
}

function openPhonesManagerModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  const withPhoneCount = appState.brigadistas.filter(b => (b.phone || '').trim().length > 0).length;
  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-3 shrink-0">
        <div class="min-w-0">
          <h3 class="font-display font-bold text-base">📱 Cadastro de Celulares dos Funcionários (${withPhoneCount} ativos)</h3>
          <p class="text-[11px] text-slate-300 mt-0.5">Adicione, edite ou exclua o número de celular de qualquer colaborador.</p>
        </div>
        <button onclick="uiState.editingPhoneBrigId=null; closeModal()" class="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0">✕</button>
      </div>

      <div class="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1">
        <!-- Quick Add Form -->
        <div class="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
          <div class="font-display font-bold text-xs text-emerald-950 uppercase tracking-wider">+ Adicionar Novo Funcionário &amp; Celular</div>
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input id="qp-name" type="text" placeholder="Nome completo (ex: Antonio)" class="sm:col-span-4 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white"/>
            <input id="qp-phone" type="tel" placeholder="Celular (ex: (61) 99999-0000)" class="sm:col-span-4 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono"/>
            <select id="qp-sector" class="sm:col-span-4 min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white">
              ${SECTORS.map(s => `<option value="${s.id}">${escapeHtml(s.shortName)}</option>`).join('')}
            </select>
          </div>
          <button onclick="quickAddPhoneEmployee()" class="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-xs transition">
            ✓ Adicionar Celular na Lista de Emergência
          </button>
        </div>

        <!-- Existing List with Explicit Edit & Delete Phone Buttons -->
        <div class="space-y-2">
          <div class="font-bold text-slate-500 uppercase text-[10.5px] tracking-wider">Funcionários Cadastrados (${appState.brigadistas.length})</div>
          <div class="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            ${appState.brigadistas.map(b => {
              const isEditing = uiState.editingPhoneBrigId === b.id;
              const hasPhone = Boolean((b.phone || '').trim());
              return `
                <div class="p-3 rounded-xl border ${isEditing ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/70'} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2.5 min-w-0 flex-1">
                    <label title="Clique para trocar a foto" class="relative shrink-0 cursor-pointer group">
                      <img src="${b.photo}" class="w-10 h-10 rounded-xl object-cover border border-slate-200 group-hover:opacity-80 transition"/>
                      <span class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-navy-900 text-white text-[9px] flex items-center justify-center border border-white">📷</span>
                      <input type="file" accept="image/*" onchange="handleBrigadistaPhotoUpload('${b.id}', this)" class="hidden"/>
                    </label>
                    <div class="min-w-0 flex-1">
                      <div class="font-bold text-navy-900 truncate">${escapeHtml(b.name)}</div>
                      <div class="text-[10.5px] text-slate-500 truncate">${escapeHtml(b.departmentName)} · ${escapeHtml(b.shift)}</div>
                      ${!isEditing ? `
                        <div class="font-mono text-xs mt-0.5 ${hasPhone ? 'font-bold text-navy-800' : 'text-slate-400 italic'}">
                          ${hasPhone ? `📱 ${escapeHtml(b.phone)}` : 'Sem número cadastrado'}
                        </div>
                      ` : ''}
                    </div>
                  </div>

                  ${isEditing ? `
                    <div class="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0 w-full sm:w-auto">
                      <input id="edit-phone-input-${b.id}" type="tel" value="${escapeHtml(b.phone || '')}" placeholder="(61) 99999-0000"
                        onkeydown="if(event.key==='Enter'){confirmQuickPhoneEdit('${b.id}')}"
                        class="flex-1 sm:w-40 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-emerald-400 bg-white font-mono text-xs text-navy-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"/>
                      <button onclick="confirmQuickPhoneEdit('${b.id}')" class="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] whitespace-nowrap">
                        ✓ Salvar
                      </button>
                      <button onclick="cancelQuickPhoneEdit()" class="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold text-[11px]">
                        Cancelar
                      </button>
                    </div>
                  ` : `
                    <div class="flex flex-wrap items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end">
                      <button onclick="openBrigadistaWhatsApp('${b.id}')" ${hasPhone ? '' : 'disabled'} class="min-h-[38px] px-3 py-1.5 rounded-lg border text-[11px] font-bold transition whitespace-nowrap ${
                        hasPhone
                          ? 'border-[#25D366]/60 bg-[#25D366]/15 hover:bg-[#25D366] text-emerald-900 hover:text-navy-950'
                          : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      }">
                        💬 WhatsApp
                      </button>
                      <button onclick="startQuickPhoneEdit('${b.id}')" class="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-navy-900 hover:bg-navy-900 hover:text-white text-slate-700 font-semibold text-[11px] transition whitespace-nowrap">
                        ✏️ Editar Número
                      </button>
                      <button onclick="deleteQuickPhone('${b.id}')" ${hasPhone ? '' : 'disabled'} class="min-h-[38px] px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition whitespace-nowrap ${
                        hasPhone
                          ? 'border-red-200 bg-fire-50 hover:bg-fire-600 text-fire-700 hover:text-white'
                          : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      }">
                        🗑️ Excluir Número
                      </button>
                    </div>
                  `}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
        <button onclick="uiState.editingPhoneBrigId=null; closeModal()" class="min-h-[40px] px-5 py-2 rounded-xl bg-navy-900 text-white font-bold text-xs">Concluir</button>
      </div>
    </div>
  `;
  if (uiState.editingPhoneBrigId) {
    const inp = document.getElementById(`edit-phone-input-${uiState.editingPhoneBrigId}`);
    if (inp) { inp.focus(); inp.select(); }
  }
}

function startQuickPhoneEdit(brigId) {
  uiState.editingPhoneBrigId = brigId;
  openPhonesManagerModal();
}

function cancelQuickPhoneEdit() {
  uiState.editingPhoneBrigId = null;
  openPhonesManagerModal();
}

function confirmQuickPhoneEdit(brigId) {
  const inp = document.getElementById(`edit-phone-input-${brigId}`);
  const b = appState.brigadistas.find(x => x.id === brigId);
  if (!b || !inp) return;
  b.phone = String(inp.value || '').trim();
  uiState.editingPhoneBrigId = null;
  saveBrigadeState(appState);
  renderAll();
  openPhonesManagerModal();
  showToast('Número Atualizado!', `Celular de ${b.name} salvo como ${b.phone || 'vazio'}.`, 'success');
}

function deleteQuickPhone(brigId) {
  const b = appState.brigadistas.find(x => x.id === brigId);
  if (!b) return;
  const oldPhone = b.phone;
  b.phone = '';
  if (uiState.editingPhoneBrigId === brigId) uiState.editingPhoneBrigId = null;
  saveBrigadeState(appState);
  renderAll();
  openPhonesManagerModal();
  showToast('Número Excluído!', `Celular ${oldPhone} removido do cadastro de ${b.name}.`, 'warning');
}

function quickAddPhoneEmployee() {
  const name = (document.getElementById('qp-name')?.value || '').trim();
  const phone = (document.getElementById('qp-phone')?.value || '').trim();
  const sectorId = document.getElementById('qp-sector')?.value || 'sec-adm';
  if (!name || !phone) {
    showToast('Preencha Nome e Celular', 'Informe o nome completo e o número de celular para adicionar.', 'warning');
    return;
  }
  const sec = getSectorById(sectorId);
  appState.brigadistas.unshift({
    id: 'br-' + Date.now(),
    matricula: String(1500 + appState.brigadistas.length),
    name,
    sectorId,
    departmentName: sec.shortName,
    roleInBrigade: 'Brigadista / Contato Emergência',
    shift: 'Manhã',
    onSiteNow: true,
    phone,
    formationHours: 0,
    annualGoalHours: 24,
    photo: makeBrigadistaPortrait({ bg1: '#1E3A8A', bg2: '#0F1F44', skin: '#D49A6A', hair: '#1E293B', shirt: '#DC2626' }),
    trainings: []
  });
  saveBrigadeState(appState);
  renderAll();
  openPhonesManagerModal();
  showToast('Celular Cadastrado!', `${name} (${phone}) adicionado à lista de emergência!`, 'success');
}

function openAddBrigadistaModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('hidden');
  root.classList.add('flex');
  root.innerHTML = `
    <div class="bg-white rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-view sm:my-auto">
      <div class="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
        <div>
          <h3 class="font-display font-bold text-base">+ Adicionar Integrante à Brigada</h3>
          <p class="text-[11px] text-slate-300 mt-0.5">Novos integrantes sem horas entram automaticamente no alerta 0h.</p>
        </div>
        <button onclick="closeModal()" class="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white">✕</button>
      </div>
      <div class="p-5 space-y-3.5 text-xs overflow-y-auto">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Nome Completo</label>
          <input id="nb-name" type="text" placeholder="Ex: Marcelo Augusto Silva" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300"/>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Matrícula</label>
            <input id="nb-mat" type="text" value="${1450 + appState.brigadistas.length}" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono"/>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Turno</label>
            <select id="nb-shift" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white">
              <option value="Manhã">Manhã</option>
              <option value="Tarde">Tarde</option>
              <option value="Noite">Noite</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Setor / Departamento</label>
            <select id="nb-sector" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white">
              ${SECTORS.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Formação Inicial (h)</label>
            <input id="nb-hours" type="number" min="0" max="40" value="0" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono"/>
          </div>
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Telefone / WhatsApp</label>
          <input id="nb-phone" type="text" value="(61) 99900-0000" class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono"/>
        </div>
        <div class="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
          <button onclick="closeModal()" class="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold">Cancelar</button>
          <button onclick="confirmAddBrigadista()" class="min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-fire-600 text-white font-display font-bold">
            Salvar Brigadista
          </button>
        </div>
      </div>
    </div>
  `;
}

function confirmAddBrigadista() {
  const name = (document.getElementById('nb-name')?.value || '').trim();
  if (!name) {
    showToast('Informe o nome', 'Digite o nome do brigadista para continuar.', 'warning');
    return;
  }
  const matricula = (document.getElementById('nb-mat')?.value || '1500').trim();
  const shift = document.getElementById('nb-shift')?.value || 'Manhã';
  const sectorId = document.getElementById('nb-sector')?.value || 'sec-aba';
  const formationHours = Math.max(0, Number(document.getElementById('nb-hours')?.value || 0));
  const phone = (document.getElementById('nb-phone')?.value || '(61) 99900-0000').trim();
  const sec = getSectorById(sectorId);

  appState.brigadistas.push({
    id: 'br-' + Date.now(),
    matricula,
    name,
    sectorId,
    departmentName: sec.shortName,
    roleInBrigade: formationHours > 0 ? 'Brigadista Combate' : 'Candidato / Novo Brigadista',
    shift,
    onSiteNow: shift === 'Manhã',
    phone,
    formationHours,
    annualGoalHours: 24,
    photo: makeBrigadistaPortrait({ bg1: '#1E3A8A', bg2: '#0F1F44', skin: '#D49A6A', hair: '#1E293B', shirt: formationHours > 0 ? '#DC2626' : '#475569' }),
    trainings: formationHours > 0 ? [{ date: getTodayISO(), topic: 'Formação Inicial NBR 14276', hours: 2, instructor: 'Adriana Silva · TST' }] : []
  });
  saveBrigadeState(appState);
  closeModal();
  renderAll();
  showToast('Brigadista Adicionado!', `${name} incluído em ${sec.shortName}.`, 'success');
}

// ============================================================================
// SINCRONISMO DIRETO EM TEMPO REAL (PC -> TODOS OS CELULARES NO WI-FI)
// ============================================================================
function armPhoneAudioForLiveAlert() {
  // Desbloqueia áudio do navegador no celular silenciosamente (sem disparo sonoro inesperado!)
  try {
    SirenEngine.unlockSilent();
  } catch {}
  uiState.phoneAudioArmed = true;
  renderMain();
  showToast('🔔 Aparelho Armado!', 'Áudio desbloqueado silenciosamente — ao disparar no computador, a tela cheia + sirene tocam automaticamente aqui!', 'success');
}

function receiveRemoteEmergency(remote) {
  if (!remote || !remote.id) return;
  if (uiState.lastRemoteEmergencyId === remote.id) return;
  uiState.lastRemoteEmergencyId = remote.id;

  const checklist = {};
  SECTORS.forEach(s => { checklist[s.id] = false; });

  uiState.activeEmergency = {
    id: remote.id,
    mode: remote.mode || 'SIMULADO',
    type: remote.type || 'INCENDIO',
    typeLabel: remote.typeLabel || '🔥 EMERGÊNCIA',
    sectorId: remote.sectorId || 'sec-aba',
    sectorName: remote.sectorName || 'Garagem',
    nearestExit: remote.nearestExit || 'Saída Principal',
    startedAt: remote.startedAt || Date.now(),
    elapsedSec: Math.max(0, Math.floor((Date.now() - (remote.startedAt || Date.now())) / 1000)),
    soundMuted: false,
    checklist
  };

  SirenEngine.start(remote.sound || 'cbm_truck');
  renderEmergencyOverlay();

  if (uiState.emergencyTimerRef) clearInterval(uiState.emergencyTimerRef);
  uiState.emergencyTimerRef = setInterval(() => {
    if (!uiState.activeEmergency) return;
    uiState.activeEmergency.elapsedSec = Math.floor((Date.now() - uiState.activeEmergency.startedAt) / 1000);
    const timerNode = document.getElementById('emg-live-timer');
    if (timerNode) timerNode.textContent = formatDurationMMSS(uiState.activeEmergency.elapsedSec);
  }, 1000);
}

function startRealtimeEmergencySync() {
  if (window.location.hostname.endsWith('github.io')) return;

  const poll = async () => {
    try {
      const resp = await fetch(`/api/emergency/state?cid=${encodeURIComponent(uiState.clientId)}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.lanUrl) uiState.lanUrl = data.lanUrl;
      if (typeof data.connectedDevices === 'number') {
        uiState.connectedDevices = data.connectedDevices;
        const pill = document.getElementById('live-devices-pill');
        if (pill) {
          pill.textContent = `🟢 ${data.connectedDevices} dispositivo${data.connectedDevices === 1 ? '' : 's'} conectado${data.connectedDevices === 1 ? '' : 's'}`;
        }
      }
      if (data.active) {
        receiveRemoteEmergency(data.active);
      } else if (uiState.activeEmergency) {
        stopActiveEmergency(false, false);
      }
    } catch {}
  };

  poll();
  setInterval(poll, 1200);
}

// ============================================================================
// INICIALIZAÇÃO
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  renderAll();
  startRealtimeEmergencySync();
});

document.addEventListener('click', (e) => {
  const root = document.getElementById('modal-root');
  if (root && e.target === root) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});
