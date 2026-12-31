// ============================================================================
// BRIGADA DE INCÊNDIO · EXPRESSO PLANALTO (ABNT NBR 14276 / NR-23 / NBR 12962)
// Dados realistas ancorados em D0 (hoje), retratos SVG garantidos offline,
// inventário de 12 extintores na planta baixa e motor analítico de prontidão
// ============================================================================

const BRIGADA_STORAGE_KEY = 'brigada_incendio_expresso_v1';

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysISO(daysOffset, baseDateISO = null) {
  const d = baseDateISO ? new Date(baseDateISO + 'T12:00:00') : new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function diffDaysFromToday(targetISO) {
  if (!targetISO) return 999;
  const today = new Date(getTodayISO() + 'T00:00:00');
  const target = new Date(targetISO.slice(0, 10) + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDateBR(iso) {
  if (!iso) return '—';
  const p = iso.slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
}

// Retrato fotográfico-ilustrado em Data URI (100% offline, nunca quebra imagem,
// com uniforme de brigadista vermelho/navy e traços distintos por pessoa)
function makeBrigadistaPortrait(opts) {
  const { bg1, bg2, skin, hair, shirt, beard, glasses, female, helmet } = opts;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="24" fill="url(#g)"/>
      <!-- Ombros / Uniforme Brigadista -->
      <path d="M16 120 C20 92 38 82 60 82 C82 82 100 92 104 120 Z" fill="${shirt}"/>
      <!-- Faixa refletiva no uniforme -->
      <path d="M27 104 L93 104 L96 111 L24 111 Z" fill="#FDE047" opacity="0.9"/>
      <!-- Brasão Brigada no peito -->
      <circle cx="77" cy="96" r="5" fill="#FFFFFF" opacity="0.92"/>
      <path d="M77 93 L79 98 L75 98 Z" fill="#DC2626"/>
      <!-- Pescoço -->
      <rect x="51" y="70" width="18" height="16" rx="7" fill="${skin}"/>
      <!-- Cabelo traseiro feminino -->
      ${female ? `<ellipse cx="60" cy="54" rx="28" ry="30" fill="${hair}"/>` : ''}
      <!-- Rosto -->
      <ellipse cx="60" cy="52" rx="21" ry="24" fill="${skin}"/>
      <!-- Orelhas -->
      <circle cx="39" cy="54" r="4" fill="${skin}"/>
      <circle cx="81" cy="54" r="4" fill="${skin}"/>
      <!-- Cabelo / Capacete -->
      ${helmet
        ? `<path d="M35 45 C36 22 84 22 85 45 Z" fill="#DC2626"/>
           <rect x="33" y="42" width="54" height="5" rx="2.5" fill="#991B1B"/>
           <rect x="53" y="29" width="14" height="10" rx="2" fill="#FDE047"/>`
        : `<path d="M38 47 C38 26 82 26 82 47 C77 37 44 37 38 47 Z" fill="${hair}"/>`
      }
      <!-- Olhos -->
      <circle cx="52" cy="52" r="2.3" fill="#0F172A"/>
      <circle cx="68" cy="52" r="2.3" fill="#0F172A"/>
      <!-- Óculos opcional -->
      ${glasses ? `<rect x="44" y="47" width="14" height="10" rx="3" fill="none" stroke="#1E293B" stroke-width="1.8"/>
                   <rect x="62" y="47" width="14" height="10" rx="3" fill="none" stroke="#1E293B" stroke-width="1.8"/>
                   <line x1="58" y1="52" x2="62" y2="52" stroke="#1E293B" stroke-width="1.8"/>` : ''}
      <!-- Barba opcional -->
      ${beard ? `<path d="M44 58 C44 73 76 73 76 58 C73 66 47 66 44 58 Z" fill="${hair}" opacity="0.88"/>` : ''}
      <!-- Sorriso -->
      <path d="M53 63 Q60 68 67 63" fill="none" stroke="${beard ? '#FFFFFF' : '#7C2D12'}" stroke-width="2" stroke-linecap="round"/>
    </svg>
  `.trim().replace(/\s+/g, ' ');
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// ============================================================================
// 1. SETORES & DIMENSIONAMENTO NBR 14276 (GARAGEM EXPRESSO PLANALTO)
// ============================================================================
const SECTORS = [
  {
    id: 'sec-aba',
    name: 'Abastecimento & Pátio Diesel',
    shortName: 'Abastecimento',
    riskLevel: 'Alto',
    populationPerShift: 15,
    nbrRequired: 4,
    nearestExit: 'S3 — Saída Fundos Pátio (Portão Leste)',
    color: '#DC2626'
  },
  {
    id: 'sec-ofi',
    name: 'Oficina Mecânica',
    shortName: 'Oficina Mecânica',
    riskLevel: 'Alto',
    populationPerShift: 14,
    nbrRequired: 3,
    nearestExit: 'S2 — Saída Lateral Oficina (Acesso Pátio)',
    color: '#EA580C'
  },
  {
    id: 'sec-ele',
    name: 'Oficina Elétrica & Subestação',
    shortName: 'Elétrica / Subestação',
    riskLevel: 'Alto',
    populationPerShift: 6,
    nbrRequired: 2,
    nearestExit: 'S2 — Saída Lateral Oficina (Acesso Pátio)',
    color: '#D97706'
  },
  {
    id: 'sec-alm',
    name: 'Almoxarifado & Pneus',
    shortName: 'Almoxarifado',
    riskLevel: 'Médio',
    populationPerShift: 5,
    nbrRequired: 2,
    nearestExit: 'S1 — Saída Principal / Portaria',
    color: '#2563EB'
  },
  {
    id: 'sec-adm',
    name: 'Administrativo & TI',
    shortName: 'Administrativo / TI',
    riskLevel: 'Baixo',
    populationPerShift: 20,
    nbrRequired: 2,
    nearestExit: 'S4 — Saída Lateral Administrativo',
    color: '#0D9488'
  }
];

function getSectorById(id) {
  return SECTORS.find(s => s.id === id) || SECTORS[0];
}

// ============================================================================
// 2. INVENTÁRIO DE 12 EXTINTORES + PONTOS DA PLANTA BAIXA FICTÍCIA
// Coordenadas relativas em porcentagem (x: 0..100, y: 0..100) do SVG 1000x620
// ============================================================================
const AGENT_TYPES = {
  ESP: {
    code: 'ESP',
    label: 'Espuma Mecânica (AFFF)',
    badgeBg: '#0284C7',
    classes: ['A', 'B'],
    classesDesc: 'A (Sólidos) e B (Diesel / Óleos / Inflamáveis)',
    warning: 'NÃO usar em equipamentos elétricos energizados (Classe C).',
    howToUse: [
      'Retire o pino de segurança rompendo o lacre plástico.',
      'Mantenha distância de ~2 metros e direcione o esguicho contra a borda/anteparo (ou suavemente sobre o líquido).',
      'Aperte o gatilho cobrindo o combustível com manta de espuma para abafar o fogo.'
    ]
  },
  PQS: {
    code: 'PQS',
    label: 'Pó Químico Seco (ABC)',
    badgeBg: '#DC2626',
    classes: ['A', 'B', 'C'],
    classesDesc: 'A (Sólidos), B (Líquidos) e C (Elétricos)',
    warning: 'Multiuso universal; após usar, ventilar o ambiente devido ao pó fino.',
    howToUse: [
      'Puxe o pino de segurança e teste rapidamente o jato antes de aproximar.',
      'Aponte o bico da mangueira para a BASE das chamas (não para o topo).',
      'Aperte o gatilho fazendo movimentos laterais em leque até extinguir o foco.'
    ]
  },
  CO2: {
    code: 'CO₂',
    label: 'Gás Carbônico (CO₂)',
    badgeBg: '#1E293B',
    classes: ['B', 'C'],
    classesDesc: 'B (Líquidos) e C (Quadros Elétricos / TI — sem resíduo)',
    warning: 'Segure SOMENTE pelo punho isolante do difusor (risco de queimadura por frio).',
    howToUse: [
      'Retire o pino de segurança e segure o difusor exclusivamente pelo punho de borracha.',
      'Aproxime-se a ~1,5m do painel elétrico ou servidor e aponte para a base do fogo.',
      'Acione o gatilho em jatos firmes em varredura até cessar a chama.'
    ]
  },
  H2O: {
    code: 'H₂O',
    label: 'Água Pressurizada',
    badgeBg: '#2563EB',
    classes: ['A'],
    classesDesc: 'A (Papel, Madeira, Papelão, Tecidos)',
    warning: 'PROIBIDO usar em eletricidade (Classe C) ou óleo/diesel (Classe B)!',
    howToUse: [
      'Rompa o lacre e puxe o pino de trava da válvula.',
      'Direcione o esguicho para a base do material sólido em combustão.',
      'Aperte o gatilho molhando toda a superfície para resfriar e evitar reignição.'
    ]
  }
};

function buildInitialExtinguishers() {
  return [
    {
      id: 'ext-01', code: 'EXT-01', agent: 'ESP', capacity: '50L (Carreta)', sectorId: 'sec-aba',
      locationDesc: 'Ilha de Abastecimento Diesel — Bomba 01', x: 63, y: 23,
      rechargeDue: addDaysISO(145), hydrostaticDue: addDaysISO(820), lastInspection: addDaysISO(-6), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-02', code: 'EXT-02', agent: 'ESP', capacity: '10L', sectorId: 'sec-aba',
      locationDesc: 'Tanque Aéreo / Contenção de Diesel', x: 89, y: 31,
      rechargeDue: addDaysISO(14), hydrostaticDue: addDaysISO(610), lastInspection: addDaysISO(-10), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-03', code: 'EXT-03', agent: 'PQS', capacity: '12kg ABC', sectorId: 'sec-aba',
      locationDesc: 'Pátio de Manobra de Ônibus — Coluna Central', x: 80, y: 63,
      rechargeDue: addDaysISO(190), hydrostaticDue: addDaysISO(940), lastInspection: addDaysISO(-5), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-04', code: 'EXT-04', agent: 'PQS', capacity: '6kg ABC', sectorId: 'sec-ofi',
      locationDesc: 'Oficina Mecânica — Box 01 / Bancada Motores', x: 37, y: 21,
      rechargeDue: addDaysISO(120), hydrostaticDue: addDaysISO(540), lastInspection: addDaysISO(-8), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-05', code: 'EXT-05', agent: 'PQS', capacity: '6kg ABC', sectorId: 'sec-ofi',
      locationDesc: 'Oficina Mecânica — Box 03 / Solda & Funilaria', x: 52, y: 21,
      rechargeDue: addDaysISO(88), hydrostaticDue: addDaysISO(410), lastInspection: addDaysISO(-4), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-06', code: 'EXT-06', agent: 'ESP', capacity: '10L', sectorId: 'sec-ofi',
      locationDesc: 'Vala de Troca de Óleo & Lubrificação', x: 45, y: 37,
      rechargeDue: addDaysISO(22), hydrostaticDue: addDaysISO(320), lastInspection: addDaysISO(-12), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-07', code: 'EXT-07', agent: 'CO2', capacity: '6kg', sectorId: 'sec-ele',
      locationDesc: 'Oficina Elétrica — Bancada Baterias 24V', x: 37, y: 55,
      rechargeDue: addDaysISO(210), hydrostaticDue: addDaysISO(730), lastInspection: addDaysISO(-3), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-08', code: 'EXT-08', agent: 'CO2', capacity: '6kg', sectorId: 'sec-ele',
      locationDesc: 'Subestação / Quadro Geral de Energia', x: 46, y: 68,
      rechargeDue: addDaysISO(-5), hydrostaticDue: addDaysISO(180), lastInspection: addDaysISO(-15), pressureOk: false, sealOk: true
    },
    {
      id: 'ext-09', code: 'EXT-09', agent: 'H2O', capacity: '10L', sectorId: 'sec-alm',
      locationDesc: 'Almoxarifado — Corredor Caixas & Peças', x: 14, y: 25,
      rechargeDue: addDaysISO(160), hydrostaticDue: addDaysISO(690), lastInspection: addDaysISO(-7), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-10', code: 'EXT-10', agent: 'PQS', capacity: '6kg ABC', sectorId: 'sec-alm',
      locationDesc: 'Depósito de Pneus & Borracharia', x: 25, y: 36,
      rechargeDue: addDaysISO(27), hydrostaticDue: addDaysISO(450), lastInspection: addDaysISO(-9), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-11', code: 'EXT-11', agent: 'CO2', capacity: '6kg', sectorId: 'sec-adm',
      locationDesc: 'Sala TI / Rack Servidores i9 & CCO', x: 13, y: 56,
      rechargeDue: addDaysISO(240), hydrostaticDue: addDaysISO(990), lastInspection: addDaysISO(-2), pressureOk: true, sealOk: true
    },
    {
      id: 'ext-12', code: 'EXT-12', agent: 'H2O', capacity: '10L', sectorId: 'sec-adm',
      locationDesc: 'Recepção / Corredor Administrativo', x: 25, y: 63,
      rechargeDue: addDaysISO(175), hydrostaticDue: addDaysISO(810), lastInspection: addDaysISO(-2), pressureOk: true, sealOk: true
    }
  ];
}

const FLOORPLAN_EXITS = [
  { id: 'exit-1', code: 'S1', name: 'Saída Principal / Portaria', desc: 'Acesso direto à via externa e Ponto de Encontro.', x: 8, y: 74 },
  { id: 'exit-2', code: 'S2', name: 'Saída Lateral Oficina', desc: 'Corredor desobstruído ligando Oficina/Elétrica ao Pátio Externo.', x: 44, y: 74 },
  { id: 'exit-3', code: 'S3', name: 'Saída Fundos Pátio (Leste)', desc: 'Portão de fuga de emergência afastado dos tanques de diesel.', x: 94, y: 67 },
  { id: 'exit-4', code: 'S4', name: 'Saída Lateral Administrativo', desc: 'Porta corta-fogo com barra antipânico para área segura.', x: 8, y: 52 }
];

const FLOORPLAN_CRITICAL = [
  { id: 'crit-h1', type: 'HIDRANTE', code: 'H1', name: 'Hidrante + Botoeira Alarme (Oficina)', desc: 'Mangueira 30m + esguicho regulável + botoeira quebra-vidro.', x: 56, y: 39 },
  { id: 'crit-h2', type: 'HIDRANTE', code: 'H2', name: 'Hidrante + Botoeira Alarme (Abastecimento)', desc: 'Sistema de espuma/água para pátio de ônibus.', x: 82, y: 48 },
  { id: 'crit-c1', type: 'CORTE', code: '⚡', name: 'Chave Geral Elétrica (Corte Emergência)', desc: 'Desligamento total de energia da oficina e prédio.', x: 55, y: 62 },
  { id: 'crit-c2', type: 'CORTE', code: '⛽', name: 'Botão Corte de Combustível', desc: 'Interrompe imediatamente todas as bombas de diesel.', x: 70, y: 15 }
];

const ASSEMBLY_POINT = {
  id: 'pe-01',
  code: 'PE',
  name: 'Ponto de Encontro Seguro (Área Externa)',
  desc: 'Praça externa em frente à Portaria Principal, a barlavento e a >40m dos tanques de diesel. Local oficial da chamada de presença.',
  x: 48,
  y: 91
};

// ============================================================================
// 3. EQUIPE DE BRIGADISTAS (14 COLABORADORES COM FOTO, SETOR, TURNO E HORAS)
// ============================================================================
function buildInitialBrigadistas() {
  return [
    {
      id: 'br-01', matricula: '1008', name: 'Adriana Silva', sectorId: 'sec-adm', departmentName: 'SESMT / Administrativo',
      roleInBrigade: 'Coordenadora Geral', shift: 'Manhã', onSiteNow: true, phone: '(61) 99811-2040',
      formationHours: 24, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#1E3A8A', bg2: '#0F1F44', skin: '#E5B293', hair: '#271A12', shirt: '#DC2626', female: true, helmet: true }),
      trainings: [
        { date: addDaysISO(-9),  topic: 'Simulado Geral de Abandono + Comando de Incidente', hours: 2, instructor: 'Sgt. BM R. Nogueira' },
        { date: addDaysISO(-39), topic: 'Combate a Princípio de Incêndio (PQS & CO₂)', hours: 2, instructor: 'Sgt. BM R. Nogueira' },
        { date: addDaysISO(-70), topic: 'Primeiros Socorros & Reanimação (DEA/RCP)', hours: 2, instructor: 'Enf. Trabalho M. Costa' },
        { date: addDaysISO(-102), topic: 'Reciclagem Anual NBR 14276 (Módulo Prático)', hours: 8, instructor: 'Centro Trein. Bombeiros' }
      ]
    },
    {
      id: 'br-02', matricula: '1042', name: 'Carlos Eduardo Mendes', sectorId: 'sec-aba', departmentName: 'Abastecimento & Pátio',
      roleInBrigade: 'Chefe de Brigada', shift: 'Manhã', onSiteNow: true, phone: '(61) 99842-1104',
      formationHours: 24, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#B91C1C', bg2: '#7F1D1D', skin: '#C68B59', hair: '#18181B', shirt: '#DC2626', beard: true, helmet: true }),
      trainings: [
        { date: addDaysISO(-9),  topic: 'Simulado Geral de Abandono + Contenção Diesel', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-41), topic: 'Uso de Carreta Espuma Mecânica AFFF 50L', hours: 2, instructor: 'Sgt. BM R. Nogueira' },
        { date: addDaysISO(-72), topic: 'Operação de Hidrantes e Corte de Combustível', hours: 2, instructor: 'Sgt. BM R. Nogueira' },
        { date: addDaysISO(-110), topic: 'Formação Avançada Líquidos Inflamáveis', hours: 8, instructor: 'Centro Trein. Bombeiros' }
      ]
    },
    {
      id: 'br-03', matricula: '1078', name: 'Fernanda Oliveira Souza', sectorId: 'sec-adm', departmentName: 'Administrativo & TI',
      roleInBrigade: 'Líder de Setor (Abandono)', shift: 'Manhã', onSiteNow: true, phone: '(61) 99741-5520',
      formationHours: 8, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#0F766E', bg2: '#134E4A', skin: '#F1C7A8', hair: '#451A03', shirt: '#DC2626', female: true, glasses: true }),
      trainings: [
        { date: addDaysISO(-11), topic: 'Rota de Fuga, Guia de Abandono & Chamada PE', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-42), topic: 'Extintor CO₂ em Sala de Servidores e TI', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-76), topic: 'Primeiros Socorros Básicos (APH)', hours: 2, instructor: 'Enf. Trabalho M. Costa' }
      ]
    },
    {
      id: 'br-04', matricula: '1105', name: 'Marcos Vinícius Rocha', sectorId: 'sec-ele', departmentName: 'Oficina Elétrica',
      roleInBrigade: 'Líder de Setor (NR-10)', shift: 'Manhã', onSiteNow: true, phone: '(61) 99612-8831',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#B45309', bg2: '#78350F', skin: '#8D5524', hair: '#0F172A', shirt: '#DC2626', beard: true }),
      trainings: [
        { date: addDaysISO(-14), topic: 'Corte de Energia & Combate em Painel Energizado (CO₂)', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-45), topic: 'Incêndio em Bancos de Baterias 24V de Ônibus', hours: 2, instructor: 'Sgt. BM R. Nogueira' },
        { date: addDaysISO(-78), topic: 'Simulado Setorial Oficina Elétrica', hours: 2, instructor: 'Adriana Silva · TST' }
      ]
    },
    {
      id: 'br-05', matricula: '1134', name: 'Anderson Ferreira Lima', sectorId: 'sec-ofi', departmentName: 'Oficina Mecânica',
      roleInBrigade: 'Líder de Setor (Combate)', shift: 'Manhã', onSiteNow: true, phone: '(61) 99520-3349',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#C2410C', bg2: '#7C2D12', skin: '#D49A6A', hair: '#1E293B', shirt: '#DC2626' }),
      trainings: [
        { date: addDaysISO(-18), topic: 'Prática PQS ABC e Espuma em Vala de Óleo', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-49), topic: 'Isolamento de Área & Resgate em Vala', hours: 2, instructor: 'Sgt. BM R. Nogueira' }
      ]
    },
    {
      id: 'br-06', matricula: '1189', name: 'Patrícia Gomes Pereira', sectorId: 'sec-alm', departmentName: 'Almoxarifado & Pneus',
      roleInBrigade: 'Líder de Setor', shift: 'Manhã', onSiteNow: true, phone: '(61) 99402-7718',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#1D4ED8', bg2: '#1E3A8A', skin: '#E5B293', hair: '#1C1917', shirt: '#DC2626', female: true }),
      trainings: [
        { date: addDaysISO(-6),  topic: 'Combate em Materiais Sólidos (Classe A) & Pneus', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-36), topic: 'Inspeção Mensal de Extintores (NBR 12962)', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-66), topic: 'Simulado de Abandono Almoxarifado', hours: 2, instructor: 'Adriana Silva · TST' }
      ]
    },
    {
      id: 'br-07', matricula: '1210', name: 'Rafael Santos Barbosa', sectorId: 'sec-ofi', departmentName: 'Oficina Mecânica',
      roleInBrigade: 'Brigadista APH', shift: 'Tarde', onSiteNow: false, phone: '(61) 99318-6642',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#334155', bg2: '#0F172A', skin: '#C68B59', hair: '#0F172A', shirt: '#DC2626', glasses: true }),
      trainings: [
        { date: addDaysISO(-21), topic: 'Atendimento Pré-Hospitalar: Queimaduras & Fraturas', hours: 2, instructor: 'Enf. Trabalho M. Costa' },
        { date: addDaysISO(-52), topic: 'Transporte de Vítimas em Maca Rígida', hours: 2, instructor: 'Enf. Trabalho M. Costa' }
      ]
    },
    // --- 4 BRIGADISTAS COM TREINAMENTO MENSAL ATRASADO (> 30 DIAS) ---
    {
      id: 'br-08', matricula: '1245', name: 'João Paulo Nogueira', sectorId: 'sec-aba', departmentName: 'Abastecimento & Pátio',
      roleInBrigade: 'Brigadista Combate', shift: 'Tarde', onSiteNow: false, phone: '(61) 99210-4481',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#991B1B', bg2: '#450A0A', skin: '#D49A6A', hair: '#27272A', shirt: '#DC2626', beard: true }),
      trainings: [
        { date: addDaysISO(-47), topic: 'Combate a Vazamento de Diesel na Pista', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-82), topic: 'Manuseio de Extintor PQS 12kg', hours: 2, instructor: 'Sgt. BM R. Nogueira' }
      ]
    },
    {
      id: 'br-09', matricula: '1298', name: 'Thiago Alves Rodrigues', sectorId: 'sec-ofi', departmentName: 'Oficina Mecânica',
      roleInBrigade: 'Brigadista Combate', shift: 'Noite', onSiteNow: false, phone: '(61) 99188-9023',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#9A3412', bg2: '#431407', skin: '#8D5524', hair: '#09090B', shirt: '#DC2626' }),
      trainings: [
        { date: addDaysISO(-64), topic: 'Simulado Noturno de Evacuação de Garagem', hours: 2, instructor: 'Adriana Silva · TST' }
      ]
    },
    {
      id: 'br-10', matricula: '1312', name: 'Juliana Martins Dias', sectorId: 'sec-alm', departmentName: 'Almoxarifado & Pneus',
      roleInBrigade: 'Brigadista Abandono', shift: 'Tarde', onSiteNow: false, phone: '(61) 99145-2201',
      formationHours: 8, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#1E40AF', bg2: '#172554', skin: '#F1C7A8', hair: '#713F12', shirt: '#DC2626', female: true }),
      trainings: [
        { date: addDaysISO(-38), topic: 'Sinalização e Desobstrução de Saídas de Emergência', hours: 2, instructor: 'Adriana Silva · TST' },
        { date: addDaysISO(-75), topic: 'Noções de Prevenção e Inspeção de Extintores', hours: 2, instructor: 'Adriana Silva · TST' }
      ]
    },
    {
      id: 'br-11', matricula: '1340', name: 'Roberto Silva Costa', sectorId: 'sec-aba', departmentName: 'Abastecimento & Pátio',
      roleInBrigade: 'Brigadista Combate', shift: 'Noite', onSiteNow: false, phone: '(61) 99099-1180',
      formationHours: 16, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#7F1D1D', bg2: '#1E293B', skin: '#C68B59', hair: '#18181B', shirt: '#DC2626', glasses: true }),
      trainings: [
        { date: addDaysISO(-73), topic: 'Acionamento de Botoeira e Corte Emergencial', hours: 2, instructor: 'Adriana Silva · TST' }
      ]
    },
    // --- 3 BRIGADISTAS QUE AINDA NÃO FIZERAM NENHUM TREINAMENTO (0h — CRÍTICO!) ---
    {
      id: 'br-12', matricula: '1405', name: 'Diego Henrique Castro', sectorId: 'sec-aba', departmentName: 'Abastecimento & Pátio',
      roleInBrigade: 'Candidato / Novo Brigadista', shift: 'Manhã', onSiteNow: true, phone: '(61) 98944-5012',
      formationHours: 0, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#475569', bg2: '#1E293B', skin: '#E5B293', hair: '#1E293B', shirt: '#475569' }),
      trainings: []
    },
    {
      id: 'br-13', matricula: '1419', name: 'Lucas Gabriel Teixeira', sectorId: 'sec-ele', departmentName: 'Oficina Elétrica',
      roleInBrigade: 'Candidato / Novo Brigadista', shift: 'Tarde', onSiteNow: false, phone: '(61) 98821-3309',
      formationHours: 0, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#475569', bg2: '#0F172A', skin: '#8D5524', hair: '#09090B', shirt: '#475569', beard: true }),
      trainings: []
    },
    {
      id: 'br-14', matricula: '1432', name: 'Camila Ribeiro Nunes', sectorId: 'sec-adm', departmentName: 'Administrativo & TI',
      roleInBrigade: 'Candidata / Nova Brigadista', shift: 'Manhã', onSiteNow: true, phone: '(61) 98710-9944',
      formationHours: 0, annualGoalHours: 24,
      photo: makeBrigadistaPortrait({ bg1: '#475569', bg2: '#1E293B', skin: '#F1C7A8', hair: '#271A12', shirt: '#475569', female: true }),
      trainings: []
    }
  ];
}

function buildInitialDrills() {
  return [
    {
      id: 'drill-01', date: addDaysISO(-9), type: 'Simulado', incident: 'Incêndio Simulado', sectorId: 'sec-aba',
      durationSec: 174, participants: 58, notes: 'Evacuação completa em 2m54s — meta < 3m00s atingida!'
    },
    {
      id: 'drill-02', date: addDaysISO(-44), type: 'Simulado', incident: 'Abandono de Área', sectorId: 'sec-ofi',
      durationSec: 198, participants: 54, notes: 'Gargalo leve na Saída S2 corrigido com nova faixa refletiva.'
    },
    {
      id: 'drill-03', date: addDaysISO(-79), type: 'Simulado', incident: 'Curto-Circuito Elétrica', sectorId: 'sec-ele',
      durationSec: 222, participants: 51, notes: 'Primeiro simulado do trimestre — corte de energia ok em 35s.'
    }
  ];
}

// ============================================================================
// CONFORMIDADE CORPORATIVA — AVCB/CLCB, PREVENTIVOS, MÓDULOS NBR & CONTATOS
// ============================================================================
const BUILDING_LICENSE = {
  avcbNumber: 'AVCB-2026/04892-CBM',
  issuer: 'CBM · Corpo de Bombeiros',
  issuedAt: addDaysISO(-240),
  expiresAt: addDaysISO(125),
  areaM2: '6.450 m²',
  riskClass: 'Garagem Frota Pesada · Risco Alto (Diesel + Oficina)',
  paeRevision: 'PAE Rev. 04 · 3 Turnos',
  rtName: 'Eng. Ricardo Nogueira / TST Adriana Silva',
  rtReg: 'CREA 18492/D · MTE 0041928',
  secondaryAssemblyPoint: 'Estacionamento Externo Portão Oeste (alternativo conforme direção do vento)'
};

const NBR_TRAINING_MODULES = [
  { code: 'M01', title: 'M01 · Combate a Incêndio & Classes A-B-C (Teoria + Prática)' },
  { code: 'M02', title: 'M02 · Espuma AFFF & Emergência em Abastecimento Diesel' },
  { code: 'M03', title: 'M03 · Risco Elétrico, Subestação & Baterias 24V (NR-10)' },
  { code: 'M04', title: 'M04 · Operação de Hidrantes, Mangueiras & Esguicho Regulável' },
  { code: 'M05', title: 'M05 · Abandono de Área, Varredura & Apoio a PCD' },
  { code: 'M06', title: 'M06 · Alarme, Comunicação de Emergência & Cortes (Diesel/Energia)' },
  { code: 'M07', title: 'M07 · Primeiros Socorros (APH), RCP & Uso do DEA' },
  { code: 'M08', title: 'M08 · Inspeção Mensal de Extintores e Sistemas Preventivos' }
];

const EXTERNAL_EMERGENCY_CONTACTS = [
  { id: 'ec-cbm', name: 'Corpo de Bombeiros', role: 'Incêndio & Resgate', phone: '193', color: 'fire', note: 'Informar garagem de ônibus + tanque de diesel' },
  { id: 'ec-samu', name: 'SAMU', role: 'Emergência Médica', phone: '192', color: 'rose', note: 'Queimaduras, inalação de fumaça ou trauma' },
  { id: 'ec-dc', name: 'Defesa Civil', role: 'Risco Estrutural', phone: '199', color: 'amber', note: 'Ocorrências climáticas severas' },
  { id: 'ec-ene', name: 'Concessionária Energia', role: 'Subestação / Alta Tensão', phone: '08000610196', displayPhone: '0800-061-0196', color: 'amber', note: 'Emergência na rede / transformador NR-10' },
  { id: 'ec-amb', name: 'Emergência Ambiental', role: 'Contenção Diesel', phone: '08007200193', displayPhone: '0800-720-0193', color: 'sky', note: 'Derramamento fora da bacia de contenção' },
  { id: 'ec-hosp', name: 'Hospital Referência', role: 'Pronto-Socorro Trauma', phone: '6133486000', displayPhone: '(61) 3348-6000', color: 'emerald', note: 'Rota rápida via Portão Principal' },
  { id: 'ec-cco', name: 'CCO / Portaria 24h', role: 'Abertura de Portões CBM', phone: '6133402000', displayPhone: '(61) 3340-2000', color: 'navy', note: 'Liberar entrada imediata para viaturas' }
];

function buildInitialPreventiveSystems() {
  return [
    { id: 'prev-h1', code: 'H1/H2', name: 'Hidrantes, Bomba Jockey & Reserva LGE', norm: 'NBR 13714', sectorId: 'sec-aba', status: 'OK', lastCheck: addDaysISO(-12), nextDue: addDaysISO(18), note: 'Pressão normal, chaves Storz e esguichos conferidos.' },
    { id: 'prev-mng', code: 'MNG', name: 'Mangueiras 1½" (Aduchamento & Teste Hidro)', norm: 'NBR 12779', sectorId: 'sec-ofi', status: 'OK', lastCheck: addDaysISO(-15), nextDue: addDaysISO(15), note: '4 lances de 15m secos e aduchados corretamente.' },
    { id: 'prev-ilu', code: 'ILU', name: 'Iluminação de Emergência (Autonomia ≥1h)', norm: 'NBR 10898', sectorId: 'sec-ofi', status: 'OK', lastCheck: addDaysISO(-10), nextDue: addDaysISO(20), note: 'Teste mensal de autonomia concluído nas rotas S1–S4.' },
    { id: 'prev-ala', code: 'ALA', name: 'Central de Alarme, Botoeiras & Sirene Física', norm: 'NBR 17240', sectorId: 'sec-adm', status: 'OK', lastCheck: addDaysISO(-8), nextDue: addDaysISO(22), note: 'Bateria 24V da central sem falhas.' },
    { id: 'prev-crt', code: 'CRT', name: 'Corte de Diesel (Ilha) & Chave Geral Elétrica', norm: 'NR-10 / NR-20', sectorId: 'sec-ele', status: 'OK', lastCheck: addDaysISO(-14), nextDue: addDaysISO(16), note: 'Botoeiras sinalizadas e desobstruídas.' },
    { id: 'prev-aph', code: 'APH', name: 'Kit Brigada, Prancha Rígida & DEA', norm: 'NBR 14276', sectorId: 'sec-adm', status: 'ATENCAO', lastCheck: addDaysISO(-26), nextDue: addDaysISO(4), note: 'Conferir validade das pás do DEA nos próximos 4 dias.' }
  ];
}

function buildInitialBrigadeState() {
  return {
    version: 2,
    customFloorplanDataUrl: null,
    extinguishers: buildInitialExtinguishers(),
    brigadistas: buildInitialBrigadistas(),
    drills: buildInitialDrills(),
    preventiveSystems: buildInitialPreventiveSystems()
  };
}

function loadBrigadeState() {
  try {
    const raw = localStorage.getItem(BRIGADA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.brigadistas) && Array.isArray(parsed.extinguishers)) {
        if (!Array.isArray(parsed.preventiveSystems)) {
          parsed.preventiveSystems = buildInitialPreventiveSystems();
        }
        return parsed;
      }
    }
  } catch {}
  const init = buildInitialBrigadeState();
  saveBrigadeState(init);
  return init;
}

function saveBrigadeState(state) {
  try {
    localStorage.setItem(BRIGADA_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function resetBrigadeDemo() {
  const init = buildInitialBrigadeState();
  saveBrigadeState(init);
  return init;
}

// ============================================================================
// 4. MOTOR ANALÍTICO (PRONTIDÃO, TREINAMENTO MENSAL, HORAS E EXTINTORES)
// ============================================================================
function getExtinguisherHealth(ext) {
  const daysRecharge = diffDaysFromToday(ext.rechargeDue);
  const daysHydro = diffDaysFromToday(ext.hydrostaticDue);
  const minDays = Math.min(daysRecharge, daysHydro);

  if (!ext.pressureOk || !ext.sealOk || minDays <= 0) {
    return {
      status: 'CRITICO',
      isRed: true,
      daysLeft: minDays,
      label: !ext.pressureOk ? 'Pressão Baixa' : (minDays === 0 ? 'Vence hoje' : `Vencido há ${Math.abs(minDays)}d`)
    };
  }
  if (minDays <= 30) {
    return {
      status: 'ALERTA_30D',
      isRed: true,
      daysLeft: minDays,
      label: `Vence em ${minDays}d`
    };
  }
  return {
    status: 'OPERACIONAL',
    isRed: false,
    daysLeft: minDays,
    label: `OK (${minDays}d)`
  };
}

function computeBrigadistaMetrics(b) {
  const monthlyHours = (b.trainings || []).reduce((acc, t) => acc + Number(t.hours || 0), 0);
  const totalHours = Number(b.formationHours || 0) + monthlyHours;

  if (totalHours === 0 || (b.trainings || []).length === 0 && Number(b.formationHours || 0) === 0) {
    return {
      ...b,
      monthlyHours: 0,
      totalHours: 0,
      lastTrainingDate: null,
      lastTrainingTopic: 'Nenhum treinamento registrado',
      daysSinceLastTraining: null,
      trainingStatus: 'SEM_TREINAMENTO', // Nunca treinou (0h)
      isAptoNBR: false,
      progressPct: 0
    };
  }

  const sorted = [...(b.trainings || [])].sort((a, c) => (c.date || '').localeCompare(a.date || ''));
  const latest = sorted[0] || null;
  const daysSince = latest ? Math.max(0, -diffDaysFromToday(latest.date)) : 999;
  const isOverdue = !latest || daysSince > 30;

  return {
    ...b,
    monthlyHours,
    totalHours,
    lastTrainingDate: latest ? latest.date : null,
    lastTrainingTopic: latest ? latest.topic : 'Somente formação inicial',
    daysSinceLastTraining: latest ? daysSince : null,
    trainingStatus: isOverdue ? 'ATRASADO' : 'EM_DIA',
    isAptoNBR: true, // Possui formação (>0h)
    progressPct: Math.min(100, Math.round((totalHours / Math.max(1, b.annualGoalHours || 24)) * 100))
  };
}

function computeBrigadeAnalytics(state) {
  const members = state.brigadistas.map(computeBrigadistaMetrics);
  const semTreino = members.filter(m => m.trainingStatus === 'SEM_TREINAMENTO');
  const atrasados = members.filter(m => m.trainingStatus === 'ATRASADO');
  const emDia = members.filter(m => m.trainingStatus === 'EM_DIA');
  const aptos = members.filter(m => m.isAptoNBR);
  const onSiteAptos = aptos.filter(m => m.onSiteNow);

  const totalHoursAll = members.reduce((acc, m) => acc + m.totalHours, 0);
  const avgHours = members.length > 0 ? Number((totalHoursAll / members.length).toFixed(1)) : 0;

  // Dimensionamento por setor (Real Apto vs Exigido NBR 14276)
  const sectorStats = SECTORS.map(sec => {
    const secMembers = members.filter(m => m.sectorId === sec.id);
    const secAptos = secMembers.filter(m => m.isAptoNBR);
    const secEmDia = secMembers.filter(m => m.trainingStatus === 'EM_DIA');
    const secZero = secMembers.filter(m => m.trainingStatus === 'SEM_TREINAMENTO');
    const deficit = Math.max(0, sec.nbrRequired - secAptos.length);
    const coveragePct = Math.min(100, Math.round((secAptos.length / Math.max(1, sec.nbrRequired)) * 100));
    return {
      ...sec,
      totalRegistered: secMembers.length,
      aptosCount: secAptos.length,
      emDiaCount: secEmDia.length,
      zeroHoursCount: secZero.length,
      deficit,
      coveragePct
    };
  });

  const totalNbrRequired = SECTORS.reduce((acc, s) => acc + s.nbrRequired, 0);
  const nbrCoverageRate = Math.min(100, Number(((aptos.length / Math.max(1, totalNbrRequired)) * 100).toFixed(1)));
  const trainingComplianceRate = members.length > 0 ? Number(((emDia.length / members.length) * 100).toFixed(1)) : 100;

  // Saúde dos Extintores
  const extEvaluated = state.extinguishers.map(e => ({ ...e, health: getExtinguisherHealth(e) }));
  const extCriticos = extEvaluated.filter(e => e.health.status === 'CRITICO');
  const extAlerta30 = extEvaluated.filter(e => e.health.status === 'ALERTA_30D');
  const extOk = extEvaluated.filter(e => e.health.status === 'OPERACIONAL');
  const extHealthRate = extEvaluated.length > 0
    ? Number((((extEvaluated.length - extCriticos.length) / extEvaluated.length) * 100).toFixed(1))
    : 100;

  // Matriz Real Setor × Turno (Manhã / Tarde / Noite — ABNT NBR 14276)
  const shifts = ['Manhã', 'Tarde', 'Noite'];
  const shiftMatrix = SECTORS.map(sec => {
    const perShift = {};
    shifts.forEach(sh => {
      const list = members.filter(m => m.sectorId === sec.id && m.shift === sh);
      const aptosSh = list.filter(m => m.isAptoNBR);
      const zeroSh = list.filter(m => m.trainingStatus === 'SEM_TREINAMENTO');
      perShift[sh] = { total: list.length, aptos: aptosSh.length, zero: zeroSh.length };
    });
    return { ...sec, perShift };
  });

  // AVCB Status
  const avcbDaysLeft = diffDaysFromToday(BUILDING_LICENSE.expiresAt);
  const avcbStatus = avcbDaysLeft <= 0 ? 'VENCIDO' : avcbDaysLeft <= 60 ? 'RENOVAR' : 'VIGENTE';

  // Índice de Prontidão Geral (40% Cobertura NBR + 35% Treinamento Em Dia + 25% Extintores)
  const readinessIndex = Number((nbrCoverageRate * 0.40 + trainingComplianceRate * 0.35 + extHealthRate * 0.25).toFixed(1));
  const criticalAlertsTotal = semTreino.length + atrasados.length + extCriticos.length + extAlerta30.length;

  return {
    members,
    semTreino,
    atrasados,
    emDia,
    aptos,
    onSiteAptos,
    totalHoursAll,
    avgHours,
    sectorStats,
    shiftMatrix,
    avcbDaysLeft,
    avcbStatus,
    totalNbrRequired,
    nbrCoverageRate,
    trainingComplianceRate,
    extEvaluated,
    extCriticos,
    extAlerta30,
    extOk,
    extHealthRate,
    readinessIndex,
    criticalAlertsTotal
  };
}

function formatDurationMMSS(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
