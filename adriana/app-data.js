// ============================================================================
// EXPRESSO PLANALTO · PROJETO ADRIANA (SESMT / EPIs) · PLATAFORMA i9
// Camada de Dados, Catálogo NR-06, Matriz por Cargo, Massa Realista (D0)
// e Motor de Safety Analytics (Persistência exclusiva: adriana_epi_i9_v1)
// ============================================================================

const STORAGE_KEY = 'adriana_epi_i9_v1';

// Utilitários de Data Dinâmica (âncora em D0 = hoje)
function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(offsetDays, baseISO = null) {
  const base = baseISO ? new Date(baseISO + 'T12:00:00') : new Date();
  base.setHours(12, 0, 0, 0);
  base.setDate(base.getDate() + offsetDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDays(dateAISO, dateBISO) {
  const a = new Date(dateAISO + 'T12:00:00');
  const b = new Date(dateBISO + 'T12:00:00');
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

function formatDateBR(iso) {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function generatePseudoSHA256(seedStr) {
  let h1 = 0xdeadbeef ^ seedStr.length;
  let h2 = 0x41c6ce57 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    const ch = seedStr.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const chunks = [];
  for (let k = 0; k < 8; k++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    chunks.push(((h1 >>> 0).toString(16)).padStart(8, '0'));
  }
  return chunks.join('');
}

// ============================================================================
// 1. DEPARTAMENTOS & CARGOS (ESPELHO i9)
// ============================================================================
const DEPARTMENTS = [
  { id: 'dep-ope', i9Id: 'I9-DEP-01', name: 'Operação / Tráfego', color: '#06B6D4' },
  { id: 'dep-mec', i9Id: 'I9-DEP-02', name: 'Manutenção Mecânica', color: '#10B981' },
  { id: 'dep-ele', i9Id: 'I9-DEP-03', name: 'Manutenção Elétrica', color: '#F59E0B' },
  { id: 'dep-lav', i9Id: 'I9-DEP-04', name: 'Lavagem e Conservação', color: '#3B82F6' },
  { id: 'dep-bor', i9Id: 'I9-DEP-05', name: 'Borracharia e Pneus', color: '#8B5CF6' },
  { id: 'dep-alm', i9Id: 'I9-DEP-06', name: 'Almoxarifado e Logística', color: '#EC4899' }
];

const ROLES = [
  { id: 'role-mot', i9Id: 'I9-CRG-101', name: 'Motorista Urbano', departmentId: 'dep-ope', cbo: '7824-10', riskLevel: 'Moderado' },
  { id: 'role-mec', i9Id: 'I9-CRG-102', name: 'Mecânico Diesel', departmentId: 'dep-mec', cbo: '9144-05', riskLevel: 'Alto' },
  { id: 'role-ele', i9Id: 'I9-CRG-103', name: 'Eletricista Automotivo', departmentId: 'dep-ele', cbo: '9531-15', riskLevel: 'Crítico (NR-10)' },
  { id: 'role-lav', i9Id: 'I9-CRG-104', name: 'Lavador / Higienizador de Frota', departmentId: 'dep-lav', cbo: '5143-10', riskLevel: 'Moderado / Químico' },
  { id: 'role-bor', i9Id: 'I9-CRG-105', name: 'Borracheiro', departmentId: 'dep-bor', cbo: '9921-15', riskLevel: 'Alto' },
  { id: 'role-alm', i9Id: 'I9-CRG-106', name: 'Auxiliar de Almoxarifado', departmentId: 'dep-alm', cbo: '4141-05', riskLevel: 'Baixo / Moderado' }
];

// ============================================================================
// 2. CATÁLOGO OFICIAL DE EPIs (NR-06)
// ============================================================================
const EPI_CATALOG = [
  { code: 'EPI-CAL-001', name: 'Botina PU antiderrapante', category: 'Proteção dos Pés', ca: '45611', caExpiry: '2028-09-15', defaultLifeDays: 365 },
  { code: 'EPI-CAL-002', name: 'Botina composite biqueira leve', category: 'Proteção dos Pés', ca: '47459', caExpiry: '2029-03-20', defaultLifeDays: 180 },
  { code: 'EPI-CAL-003', name: 'Botina eletricista sem metal', category: 'Proteção dos Pés (NR-10)', ca: '35768', caExpiry: '2028-11-10', defaultLifeDays: 365 },
  { code: 'EPI-CAL-004', name: 'Bota PVC cano longo impermeável', category: 'Proteção dos Pés', ca: '37455', caExpiry: '2028-07-01', defaultLifeDays: 180 },
  { code: 'EPI-OCU-001', name: 'Óculos de proteção UV fumê', category: 'Proteção Visual', ca: '15649', caExpiry: addDaysISO(29), defaultLifeDays: 180 },
  { code: 'EPI-OCU-002', name: 'Óculos incolor antiembaçante', category: 'Proteção Visual', ca: '36018', caExpiry: '2029-01-30', defaultLifeDays: 90 },
  { code: 'EPI-OCU-003', name: 'Protetor facial policarbonato 8"', category: 'Proteção Facial', ca: '15019', caExpiry: '2028-08-22', defaultLifeDays: 180 },
  { code: 'EPI-AUD-001', name: 'Protetor auricular plug silicone', category: 'Proteção Auditiva', ca: '11882', caExpiry: '2028-12-12', defaultLifeDays: 90 },
  { code: 'EPI-AUD-002', name: 'Abafador tipo concha 24dB', category: 'Proteção Auditiva', ca: '14235', caExpiry: '2029-04-05', defaultLifeDays: 365 },
  { code: 'EPI-COL-001', name: 'Colete refletivo alta visibilidade', category: 'Sinalização / Tronco', ca: '41008', caExpiry: '2028-10-01', defaultLifeDays: 365 },
  { code: 'EPI-LUV-001', name: 'Luva nitrílica forrada óleo/graxa', category: 'Proteção das Mãos', ca: '16313', caExpiry: '2028-06-14', defaultLifeDays: 30 },
  { code: 'EPI-LUV-002', name: 'Luva isolante Classe 0 (1000V)', category: 'Proteção Mãos (NR-10)', ca: '38399', caExpiry: '2028-09-30', defaultLifeDays: 365 },
  { code: 'EPI-LUV-003', name: 'Luva cobertura / vaqueta reforçada', category: 'Proteção das Mãos', ca: '26742', caExpiry: '2029-02-19', defaultLifeDays: 180 },
  { code: 'EPI-LUV-004', name: 'Luva nitrílica cano longo 45cm', category: 'Proteção Química', ca: '44466', caExpiry: addDaysISO(26), defaultLifeDays: 30 },
  { code: 'EPI-CRE-001', name: 'Creme protetor químico Grupo 3', category: 'Proteção Cutânea', ca: '11070', caExpiry: addDaysISO(18), defaultLifeDays: 30 },
  { code: 'EPI-RES-001', name: 'Respirador PFF2 com válvula', category: 'Proteção Respiratória', ca: '41515', caExpiry: addDaysISO(9), defaultLifeDays: 15 },
  { code: 'EPI-CAB-001', name: 'Capacete segurança Classe B', category: 'Proteção da Cabeça', ca: '29638', caExpiry: '2029-06-15', defaultLifeDays: 730 },
  { code: 'EPI-TRO-001', name: 'Avental impermeável PVC forrado', category: 'Proteção do Tronco', ca: '37475', caExpiry: '2028-10-19', defaultLifeDays: 90 }
];

// ============================================================================
// 3. MATRIZ DE EPIs POR CARGO (NR-06)
// ============================================================================
const ROLE_EPI_MATRIX = {
  'role-mot': [
    { code: 'EPI-CAL-001', lifeDays: 365, mandatory: true },
    { code: 'EPI-OCU-001', lifeDays: 180, mandatory: true },
    { code: 'EPI-AUD-001', lifeDays: 90,  mandatory: true },
    { code: 'EPI-COL-001', lifeDays: 365, mandatory: true }
  ],
  'role-mec': [
    { code: 'EPI-CAL-002', lifeDays: 180, mandatory: true },
    { code: 'EPI-OCU-002', lifeDays: 90,  mandatory: true },
    { code: 'EPI-AUD-001', lifeDays: 60,  mandatory: true },
    { code: 'EPI-LUV-001', lifeDays: 30,  mandatory: true },
    { code: 'EPI-CRE-001', lifeDays: 30,  mandatory: true },
    { code: 'EPI-RES-001', lifeDays: 15,  mandatory: true }
  ],
  'role-ele': [
    { code: 'EPI-CAL-003', lifeDays: 365, mandatory: true },
    { code: 'EPI-OCU-002', lifeDays: 120, mandatory: true },
    { code: 'EPI-LUV-002', lifeDays: 365, mandatory: true },
    { code: 'EPI-LUV-003', lifeDays: 180, mandatory: true },
    { code: 'EPI-CAB-001', lifeDays: 730, mandatory: true }
  ],
  'role-lav': [
    { code: 'EPI-CAL-004', lifeDays: 180, mandatory: true },
    { code: 'EPI-TRO-001', lifeDays: 90,  mandatory: true },
    { code: 'EPI-LUV-004', lifeDays: 30,  mandatory: true },
    { code: 'EPI-OCU-003', lifeDays: 180, mandatory: true }
  ],
  'role-bor': [
    { code: 'EPI-CAL-002', lifeDays: 180, mandatory: true },
    { code: 'EPI-AUD-002', lifeDays: 365, mandatory: true },
    { code: 'EPI-OCU-002', lifeDays: 90,  mandatory: true },
    { code: 'EPI-OCU-003', lifeDays: 180, mandatory: true },
    { code: 'EPI-LUV-003', lifeDays: 30,  mandatory: true }
  ],
  'role-alm': [
    { code: 'EPI-CAL-002', lifeDays: 365, mandatory: true },
    { code: 'EPI-OCU-002', lifeDays: 180, mandatory: true },
    { code: 'EPI-LUV-001', lifeDays: 45,  mandatory: true },
    { code: 'EPI-AUD-001', lifeDays: 90,  mandatory: true }
  ]
};

const MOTIVOS_ENTREGA = [
  { value: 'PRIMEIRA_ENTREGA', label: 'Primeira Entrega (Admissão)', risk: 'low' },
  { value: 'VENCIMENTO_NORMAL', label: 'Vencimento Normal (Vida Útil)', risk: 'low' },
  { value: 'DESGASTE_NATURAL', label: 'Desgaste Natural em Operação', risk: 'medium' },
  { value: 'TROCA_CARGO', label: 'Troca de Cargo / Movimentação', risk: 'low' },
  { value: 'DANO_ACIDENTAL', label: 'Dano Acidental / Mau Uso', risk: 'high' },
  { value: 'PERDA_EXTRAVIO', label: 'Perda / Extravio (Desperdício)', risk: 'critical' }
];

function getMotivoLabel(val) {
  const m = MOTIVOS_ENTREGA.find(x => x.value === val);
  return m ? m.label : val;
}

function getCatalogItem(code) {
  return EPI_CATALOG.find(e => e.code === code);
}

function getRoleById(id) {
  return ROLES.find(r => r.id === id);
}

function getDeptById(id) {
  return DEPARTMENTS.find(d => d.id === id);
}

function getRoleEPIs(roleId) {
  const list = ROLE_EPI_MATRIX[roleId] || [];
  return list.map(entry => {
    const cat = getCatalogItem(entry.code);
    return {
      ...cat,
      lifeDays: entry.lifeDays,
      mandatory: entry.mandatory
    };
  });
}

// ============================================================================
// 4. CONSTRUTOR DE MASSA REALISTA (9 COLABORADORES · DATAS DINÂMICAS D0)
// ============================================================================
function buildSeedData() {
  const today = getTodayISO();

  const employees = [
    {
      id: 'emp-1042',
      i9Id: 'I9-COL-1042',
      matricula: '1042',
      name: 'Carlos Eduardo Mendes',
      email: 'carlos.mendes@expressoplanalto.com.br',
      whatsapp: '(61) 99812-4410',
      avatarBg: 'from-emerald-500 to-teal-600',
      currentRoleId: 'role-mec',
      currentDepartmentId: 'dep-mec',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-420),
      wasteBaseOffset: 2,
      roleHistory: [
        {
          id: 'rh-1042-1',
          roleId: 'role-lav',
          roleName: 'Lavador / Higienizador de Frota',
          departmentId: 'dep-lav',
          departmentName: 'Lavagem e Conservação',
          from: addDaysISO(-420),
          to: addDaysISO(-60),
          reason: 'Admissão inicial via i9'
        },
        {
          id: 'rh-1042-2',
          roleId: 'role-mec',
          roleName: 'Mecânico Diesel',
          departmentId: 'dep-mec',
          departmentName: 'Manutenção Mecânica',
          from: addDaysISO(-60),
          to: null,
          reason: 'Promoção Interna — Aprovação Oficina Diesel'
        }
      ]
    },
    {
      id: 'emp-1105',
      i9Id: 'I9-COL-1105',
      matricula: '1105',
      name: 'Roberto Almeida Silva',
      email: 'roberto.silva@expressoplanalto.com.br',
      whatsapp: '(61) 99741-3328',
      avatarBg: 'from-cyan-500 to-blue-600',
      currentRoleId: 'role-mot',
      currentDepartmentId: 'dep-ope',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-510),
      wasteBaseOffset: 0,
      roleHistory: [
        {
          id: 'rh-1105-1',
          roleId: 'role-alm',
          roleName: 'Auxiliar de Almoxarifado',
          departmentId: 'dep-alm',
          departmentName: 'Almoxarifado e Logística',
          from: addDaysISO(-510),
          to: addDaysISO(-90),
          reason: 'Admissão inicial via i9'
        },
        {
          id: 'rh-1105-2',
          roleId: 'role-mot',
          roleName: 'Motorista Urbano',
          departmentId: 'dep-ope',
          departmentName: 'Operação / Tráfego',
          from: addDaysISO(-90),
          to: null,
          reason: 'Promoção Interna — Escola de Motoristas CNH D'
        }
      ]
    },
    {
      id: 'emp-1087',
      i9Id: 'I9-COL-1087',
      matricula: '1087',
      name: 'Marcos Vinícius Rocha',
      email: 'marcos.rocha@expressoplanalto.com.br',
      whatsapp: '(61) 99605-8821',
      avatarBg: 'from-rose-500 to-red-600',
      currentRoleId: 'role-ele',
      currentDepartmentId: 'dep-ele',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-380),
      wasteBaseOffset: 2,
      roleHistory: [
        {
          id: 'rh-1087-1',
          roleId: 'role-ele',
          roleName: 'Eletricista Automotivo',
          departmentId: 'dep-ele',
          departmentName: 'Manutenção Elétrica',
          from: addDaysISO(-380),
          to: null,
          reason: 'Admissão — Manutenção Elétrica NR-10'
        }
      ]
    },
    {
      id: 'emp-1134',
      i9Id: 'I9-COL-1134',
      matricula: '1134',
      name: 'Anderson Ferreira Lima',
      email: 'anderson.lima@expressoplanalto.com.br',
      whatsapp: '(61) 99519-7740',
      avatarBg: 'from-amber-500 to-orange-600',
      currentRoleId: 'role-mec',
      currentDepartmentId: 'dep-mec',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-295),
      wasteBaseOffset: 0,
      roleHistory: [
        {
          id: 'rh-1134-1',
          roleId: 'role-mec',
          roleName: 'Mecânico Diesel',
          departmentId: 'dep-mec',
          departmentName: 'Manutenção Mecânica',
          from: addDaysISO(-295),
          to: null,
          reason: 'Admissão — Oficina Diesel Garagem Central'
        }
      ]
    },
    {
      id: 'emp-1158',
      i9Id: 'I9-COL-1158',
      matricula: '1158',
      name: 'Juliana Costa Santos',
      email: 'juliana.santos@expressoplanalto.com.br',
      whatsapp: '(61) 99422-1905',
      avatarBg: 'from-indigo-500 to-violet-600',
      currentRoleId: 'role-mot',
      currentDepartmentId: 'dep-ope',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-310),
      wasteBaseOffset: 5,
      roleHistory: [
        {
          id: 'rh-1158-1',
          roleId: 'role-mot',
          roleName: 'Motorista Urbano',
          departmentId: 'dep-ope',
          departmentName: 'Operação / Tráfego',
          from: addDaysISO(-310),
          to: null,
          reason: 'Admissão — Operação Linha Expressa'
        }
      ]
    },
    {
      id: 'emp-1190',
      i9Id: 'I9-COL-1190',
      matricula: '1190',
      name: 'Tiago Oliveira Souza',
      email: 'tiago.souza@expressoplanalto.com.br',
      whatsapp: '(61) 99388-6512',
      avatarBg: 'from-sky-500 to-blue-600',
      currentRoleId: 'role-lav',
      currentDepartmentId: 'dep-lav',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-240),
      wasteBaseOffset: 9,
      roleHistory: [
        {
          id: 'rh-1190-1',
          roleId: 'role-lav',
          roleName: 'Lavador / Higienizador de Frota',
          departmentId: 'dep-lav',
          departmentName: 'Lavagem e Conservação',
          from: addDaysISO(-240),
          to: null,
          reason: 'Admissão — Pátio de Higienização'
        }
      ]
    },
    {
      id: 'emp-1211',
      i9Id: 'I9-COL-1211',
      matricula: '1211',
      name: 'Fernando Henrique Gomes',
      email: 'fernando.gomes@expressoplanalto.com.br',
      whatsapp: '(61) 99214-5093',
      avatarBg: 'from-slate-600 to-slate-800',
      currentRoleId: 'role-mec',
      currentDepartmentId: 'dep-mec',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-365),
      wasteBaseOffset: 5,
      roleHistory: [
        {
          id: 'rh-1211-1',
          roleId: 'role-mec',
          roleName: 'Mecânico Diesel',
          departmentId: 'dep-mec',
          departmentName: 'Manutenção Mecânica',
          from: addDaysISO(-365),
          to: null,
          reason: 'Admissão — Manutenção Preventiva Frota'
        }
      ]
    },
    {
      id: 'emp-1265',
      i9Id: 'I9-COL-1265',
      matricula: '1265',
      name: 'Lucas Martins Pereira',
      email: 'lucas.pereira@expressoplanalto.com.br',
      whatsapp: '(61) 99177-4029',
      avatarBg: 'from-purple-500 to-fuchsia-600',
      currentRoleId: 'role-bor',
      currentDepartmentId: 'dep-bor',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-260),
      wasteBaseOffset: 6,
      roleHistory: [
        {
          id: 'rh-1265-1',
          roleId: 'role-bor',
          roleName: 'Borracheiro',
          departmentId: 'dep-bor',
          departmentName: 'Borracharia e Pneus',
          from: addDaysISO(-260),
          to: null,
          reason: 'Admissão — Borracharia Pesada'
        }
      ]
    },
    {
      id: 'emp-1240',
      i9Id: 'I9-COL-1240',
      matricula: '1240',
      name: 'Patrícia Nunes Ribeiro',
      email: 'patricia.ribeiro@expressoplanalto.com.br',
      whatsapp: '(61) 99031-9844',
      avatarBg: 'from-pink-500 to-rose-600',
      currentRoleId: 'role-alm',
      currentDepartmentId: 'dep-alm',
      biometriaAtiva: true,
      consentimentoLgpdEm: addDaysISO(-330),
      wasteBaseOffset: 0,
      roleHistory: [
        {
          id: 'rh-1240-1',
          roleId: 'role-alm',
          roleName: 'Auxiliar de Almoxarifado',
          departmentId: 'dep-alm',
          departmentName: 'Almoxarifado e Logística',
          from: addDaysISO(-330),
          to: null,
          reason: 'Admissão — Almoxarifado de Peças'
        }
      ]
    }
  ];

  // Helper para montar entregas com snapshot congelado + hash SHA-256
  let seqProto = 1001;
  const deliveries = [];

  function makeDelivery({ empId, roleId, dateOffset, dds = false, score = 99.4, items }) {
    const emp = employees.find(e => e.id === empId);
    const role = getRoleById(roleId);
    const dept = getDeptById(role.departmentId);
    const dateISO = addDaysISO(dateOffset);
    const protocol = `EPI-2026-${String(seqProto++).padStart(6, '0')}`;
    const deliveryId = `del-${seqProto}`;
    const hash = generatePseudoSHA256(`${protocol}|${emp.matricula}|${dateISO}|${role.name}`);

    const builtItems = items.map((it, idx) => {
      const cat = getCatalogItem(it.code);
      const roleEntry = (ROLE_EPI_MATRIX[roleId] || []).find(x => x.code === it.code);
      const lifeDays = it.lifeDays || (roleEntry ? roleEntry.lifeDays : cat.defaultLifeDays);
      const expiryISO = it.expiryOffset !== undefined
        ? addDaysISO(it.expiryOffset)
        : addDaysISO(lifeDays, dateISO);

      return {
        id: `${deliveryId}-i${idx + 1}`,
        deliveryId,
        code: cat.code,
        name: cat.name,
        ca: cat.ca,
        qty: it.qty || 1,
        size: it.size || 'Padrão',
        motivo: it.motivo || 'VENCIMENTO_NORMAL',
        deliveredAt: dateISO,
        expiresAt: expiryISO,
        lifeDays,
        reposicaoPrecoce: Boolean(it.reposicaoPrecoce),
        ivucPercent: it.ivucPercent !== undefined ? it.ivucPercent : 100,
        status: it.status || 'ATIVO',
        observacao: it.observacao || ''
      };
    });

    deliveries.push({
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
      deliveredTime: `${String(8 + (seqProto % 9)).padStart(2, '0')}:${String((seqProto * 7) % 60).padStart(2, '0')}`,
      livenessApproved: true,
      biometriaScore: score,
      biometriaHash: hash,
      ddsRealizado: dds,
      whatsappSent: true,
      emailSent: true,
      items: builtItems
    });
  }

  // --- 1. CARLOS EDUARDO MENDES (1042) — Promovido Lavador -> Mecânico Diesel há 60d ---
  makeDelivery({
    empId: 'emp-1042',
    roleId: 'role-lav',
    dateOffset: -210,
    score: 99.2,
    items: [
      { code: 'EPI-CAL-004', motivo: 'PRIMEIRA_ENTREGA', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -30, size: '41' },
      { code: 'EPI-TRO-001', motivo: 'PRIMEIRA_ENTREGA', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -120, size: 'G' },
      { code: 'EPI-LUV-004', motivo: 'VENCIMENTO_NORMAL', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -180, size: 'G' },
      { code: 'EPI-OCU-003', motivo: 'PRIMEIRA_ENTREGA', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -30 }
    ]
  });
  makeDelivery({
    empId: 'emp-1042',
    roleId: 'role-mec',
    dateOffset: -60,
    score: 99.6,
    items: [
      { code: 'EPI-CAL-002', motivo: 'TROCA_CARGO', expiryOffset: 120, size: '41' },
      { code: 'EPI-OCU-002', motivo: 'TROCA_CARGO', expiryOffset: 3 },
      { code: 'EPI-AUD-001', motivo: 'TROCA_CARGO', expiryOffset: 32 },
      { code: 'EPI-CRE-001', motivo: 'TROCA_CARGO', expiryOffset: 18 }
    ]
  });
  makeDelivery({
    empId: 'emp-1042',
    roleId: 'role-mec',
    dateOffset: -21,
    score: 99.5,
    items: [
      { code: 'EPI-LUV-001', motivo: 'DESGASTE_NATURAL', expiryOffset: 9, reposicaoPrecoce: true, ivucPercent: 66, size: 'G' },
      { code: 'EPI-RES-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 11 }
    ]
  });

  // --- 2. ROBERTO ALMEIDA SILVA (1105) — Promovido Almoxarifado -> Motorista Urbano há 90d ---
  makeDelivery({
    empId: 'emp-1105',
    roleId: 'role-alm',
    dateOffset: -240,
    score: 99.1,
    items: [
      { code: 'EPI-CAL-002', motivo: 'PRIMEIRA_ENTREGA', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: 125, size: '42' },
      { code: 'EPI-OCU-002', motivo: 'PRIMEIRA_ENTREGA', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -60 },
      { code: 'EPI-LUV-001', motivo: 'VENCIMENTO_NORMAL', status: 'ENCERRADO_TROCA_CARGO', expiryOffset: -195, size: 'G' }
    ]
  });
  makeDelivery({
    empId: 'emp-1105',
    roleId: 'role-mot',
    dateOffset: -90,
    score: 99.4,
    items: [
      { code: 'EPI-CAL-001', motivo: 'TROCA_CARGO', expiryOffset: 271, size: '42' },
      { code: 'EPI-OCU-001', motivo: 'TROCA_CARGO', expiryOffset: 86 },
      { code: 'EPI-AUD-001', motivo: 'TROCA_CARGO', expiryOffset: -4 },
      { code: 'EPI-COL-001', motivo: 'TROCA_CARGO', expiryOffset: 271, size: 'GG' }
    ]
  });

  // --- 3. MARCOS VINÍCIUS ROCHA (1087) — Eletricista Automotivo (SCORE 86 — 3 Perdas/Extravios em 90d) ---
  makeDelivery({
    empId: 'emp-1087',
    roleId: 'role-ele',
    dateOffset: -344,
    score: 99.3,
    items: [
      { code: 'EPI-CAL-003', motivo: 'PRIMEIRA_ENTREGA', expiryOffset: 21, size: '40' },
      { code: 'EPI-CAB-001', motivo: 'PRIMEIRA_ENTREGA', expiryOffset: 386 }
    ]
  });
  makeDelivery({
    empId: 'emp-1087',
    roleId: 'role-ele',
    dateOffset: -72,
    dds: true,
    score: 98.9,
    items: [
      { code: 'EPI-LUV-002', motivo: 'PERDA_EXTRAVIO', status: 'SUBSTITUIDO', expiryOffset: 293, reposicaoPrecoce: true, ivucPercent: 18, observacao: 'Extraviada durante socorro externo' }
    ]
  });
  makeDelivery({
    empId: 'emp-1087',
    roleId: 'role-ele',
    dateOffset: -41,
    dds: true,
    score: 99.1,
    items: [
      { code: 'EPI-LUV-003', motivo: 'PERDA_EXTRAVIO', expiryOffset: 139, reposicaoPrecoce: true, ivucPercent: 24, observacao: 'Esquecida em veículo da linha 302' },
      { code: 'EPI-LUV-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 324 }
    ]
  });
  makeDelivery({
    empId: 'emp-1087',
    roleId: 'role-ele',
    dateOffset: -14,
    dds: true,
    score: 99.2,
    items: [
      { code: 'EPI-OCU-002', motivo: 'PERDA_EXTRAVIO', expiryOffset: 106, reposicaoPrecoce: true, ivucPercent: 30, observacao: '3º extravio no trimestre — DDS reforçado' }
    ]
  });

  // --- 4. ANDERSON FERREIRA LIMA (1134) — Mecânico Diesel (SCORE 82 — 4 Reposições Precoces) ---
  makeDelivery({
    empId: 'emp-1134',
    roleId: 'role-mec',
    dateOffset: -81,
    score: 99.0,
    items: [
      { code: 'EPI-OCU-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 9 },
      { code: 'EPI-AUD-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 42 }
    ]
  });
  makeDelivery({
    empId: 'emp-1134',
    roleId: 'role-mec',
    dateOffset: -64,
    dds: true,
    score: 98.8,
    items: [
      { code: 'EPI-CAL-002', motivo: 'PERDA_EXTRAVIO', expiryOffset: 116, reposicaoPrecoce: true, ivucPercent: 28, size: '43', observacao: 'Extraviada no vestiário da garagem' }
    ]
  });
  makeDelivery({
    empId: 'emp-1134',
    roleId: 'role-mec',
    dateOffset: -36,
    dds: true,
    score: 99.2,
    items: [
      { code: 'EPI-LUV-001', motivo: 'PERDA_EXTRAVIO', status: 'SUBSTITUIDO', expiryOffset: -6, reposicaoPrecoce: true, ivucPercent: 33, size: 'G' },
      { code: 'EPI-CRE-001', motivo: 'DANO_ACIDENTAL', status: 'SUBSTITUIDO', expiryOffset: -6, reposicaoPrecoce: true, ivucPercent: 40, observacao: 'Bisnaga rompida por mau armazenamento' }
    ]
  });
  makeDelivery({
    empId: 'emp-1134',
    roleId: 'role-mec',
    dateOffset: -10,
    dds: true,
    score: 99.4,
    items: [
      { code: 'EPI-LUV-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 20, size: 'G' },
      { code: 'EPI-CRE-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 20 },
      { code: 'EPI-RES-001', motivo: 'DANO_ACIDENTAL', expiryOffset: 12, reposicaoPrecoce: true, ivucPercent: 27, observacao: 'Rasgo na alça por mau uso' }
    ]
  });

  // --- 5. JULIANA COSTA SANTOS (1158) — Motorista Urbano (100% em dia, Auricular D+21, Score 5) ---
  makeDelivery({
    empId: 'emp-1158',
    roleId: 'role-mot',
    dateOffset: -120,
    score: 99.7,
    items: [
      { code: 'EPI-CAL-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 245, size: '37' },
      { code: 'EPI-OCU-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 60 },
      { code: 'EPI-COL-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 245, size: 'M' }
    ]
  });
  makeDelivery({
    empId: 'emp-1158',
    roleId: 'role-mot',
    dateOffset: -69,
    score: 99.6,
    items: [
      { code: 'EPI-AUD-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 21 }
    ]
  });

  // --- 6. TIAGO OLIVEIRA SOUZA (1190) — Lavador (Avental D+3, Bota PVC D+9, Score 22) ---
  makeDelivery({
    empId: 'emp-1190',
    roleId: 'role-lav',
    dateOffset: -171,
    score: 99.2,
    items: [
      { code: 'EPI-CAL-004', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 9, size: '41' }
    ]
  });
  makeDelivery({
    empId: 'emp-1190',
    roleId: 'role-lav',
    dateOffset: -87,
    score: 99.5,
    items: [
      { code: 'EPI-TRO-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 3, size: 'G' },
      { code: 'EPI-OCU-003', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 93 }
    ]
  });
  makeDelivery({
    empId: 'emp-1190',
    roleId: 'role-lav',
    dateOffset: -11,
    dds: true,
    score: 99.3,
    items: [
      { code: 'EPI-LUV-004', motivo: 'DANO_ACIDENTAL', expiryOffset: 19, reposicaoPrecoce: true, ivucPercent: 52, size: 'G', observacao: 'Perfuração em escova de limpeza' }
    ]
  });

  // --- 7. FERNANDO HENRIQUE GOMES (1211) — Mecânico Diesel (Botina VENCIDA D-5, Óculos D+21, Score 15) ---
  makeDelivery({
    empId: 'emp-1211',
    roleId: 'role-mec',
    dateOffset: -185,
    score: 99.1,
    items: [
      { code: 'EPI-CAL-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: -5, size: '42' }
    ]
  });
  makeDelivery({
    empId: 'emp-1211',
    roleId: 'role-mec',
    dateOffset: -69,
    score: 99.4,
    items: [
      { code: 'EPI-OCU-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 21 }
    ]
  });
  makeDelivery({
    empId: 'emp-1211',
    roleId: 'role-mec',
    dateOffset: -12,
    score: 99.5,
    items: [
      { code: 'EPI-LUV-001', motivo: 'DESGASTE_NATURAL', expiryOffset: 18, reposicaoPrecoce: true, ivucPercent: 64, size: 'G' },
      { code: 'EPI-AUD-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 48 },
      { code: 'EPI-CRE-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 18 },
      { code: 'EPI-RES-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 12 }
    ]
  });

  // --- 8. LUCAS MARTINS PEREIRA (1265) — Borracheiro (Abafador em dia, Luva D+10, Óculos D+9, Score 34) ---
  makeDelivery({
    empId: 'emp-1265',
    roleId: 'role-bor',
    dateOffset: -145,
    score: 99.3,
    items: [
      { code: 'EPI-AUD-002', motivo: 'PRIMEIRA_ENTREGA', expiryOffset: 220 },
      { code: 'EPI-CAL-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 98, size: '43' },
      { code: 'EPI-OCU-003', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 110 }
    ]
  });
  makeDelivery({
    empId: 'emp-1265',
    roleId: 'role-bor',
    dateOffset: -81,
    score: 99.1,
    items: [
      { code: 'EPI-OCU-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 9 }
    ]
  });
  makeDelivery({
    empId: 'emp-1265',
    roleId: 'role-bor',
    dateOffset: -20,
    dds: true,
    score: 99.2,
    items: [
      { code: 'EPI-LUV-003', motivo: 'PERDA_EXTRAVIO', expiryOffset: 10, reposicaoPrecoce: true, ivucPercent: 45, size: 'GG', observacao: 'Extraviada na baia de calibragem' }
    ]
  });

  // --- 9. PATRÍCIA NUNES RIBEIRO (1240) — Auxiliar de Almoxarifado (Auricular D+3, Botina em dia, Score 0) ---
  makeDelivery({
    empId: 'emp-1240',
    roleId: 'role-alm',
    dateOffset: -125,
    score: 99.8,
    items: [
      { code: 'EPI-CAL-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 240, size: '36' },
      { code: 'EPI-OCU-002', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 135 }
    ]
  });
  makeDelivery({
    empId: 'emp-1240',
    roleId: 'role-alm',
    dateOffset: -87,
    score: 99.7,
    items: [
      { code: 'EPI-AUD-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 3 }
    ]
  });
  makeDelivery({
    empId: 'emp-1240',
    roleId: 'role-alm',
    dateOffset: -14,
    score: 99.9,
    items: [
      { code: 'EPI-LUV-001', motivo: 'VENCIMENTO_NORMAL', expiryOffset: 31, size: 'P' }
    ]
  });

  return {
    version: '1.0.0',
    lastI9Sync: new Date().toISOString(),
    nextProtocolSeq: seqProto,
    employees,
    deliveries
  };
}

// ============================================================================
// 5. PERSISTÊNCIA LOCALSTORAGE (CHAVE EXCLUSIVA adriana_epi_i9_v1)
// ============================================================================
function loadAppState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = buildSeedData();
      saveAppState(seed);
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.employees) || !Array.isArray(parsed.deliveries)) {
      const seed = buildSeedData();
      saveAppState(seed);
      return seed;
    }
    return parsed;
  } catch (err) {
    const seed = buildSeedData();
    saveAppState(seed);
    return seed;
  }
}

function saveAppState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Falha ao salvar localStorage:', err);
  }
}

function resetDemoState() {
  const seed = buildSeedData();
  saveAppState(seed);
  return seed;
}

// ============================================================================
// 6. MOTOR DE SAFETY ANALYTICS (DINÂMICO E RECALCULADO A CADA ENTREGA)
// ============================================================================
function getExpiryBucket(expiresAtISO) {
  const today = getTodayISO();
  const daysLeft = diffDays(expiresAtISO, today);
  if (daysLeft <= 0) return { key: 'VENCIDO', label: 'Vencido', daysLeft, color: '#EF4444' };
  if (daysLeft <= 7) return { key: 'ATE_7_DIAS', label: 'Até 7 dias', daysLeft, color: '#F97316' };
  if (daysLeft <= 15) return { key: 'DE_8_A_15_DIAS', label: '8 a 15 dias', daysLeft, color: '#F59E0B' };
  if (daysLeft <= 30) return { key: 'DE_16_A_30_DIAS', label: '16 a 30 dias', daysLeft, color: '#06B6D4' };
  return { key: 'EM_DIA', label: 'Em Dia (>30d)', daysLeft, color: '#10B981' };
}

function computeEmployeeMetrics(state, empId) {
  const emp = state.employees.find(e => e.id === empId);
  const empDeliveries = state.deliveries
    .filter(d => d.employeeId === empId)
    .sort((a, b) => (b.deliveredAt > a.deliveredAt ? 1 : -1));

  const allItems = [];
  empDeliveries.forEach(d => {
    d.items.forEach(item => {
      const isCurrentRole = d.roleIdSnapshot === emp.currentRoleId && item.status !== 'ENCERRADO_TROCA_CARGO';
      allItems.push({
        ...item,
        delivery: d,
        roleIdSnapshot: d.roleIdSnapshot,
        roleNameSnapshot: d.roleNameSnapshot,
        departmentNameSnapshot: d.departmentNameSnapshot,
        protocol: d.protocol,
        isCurrentRole
      });
    });
  });

  const activeItems = allItems.filter(i => i.status === 'ATIVO');
  const currentRoleItems = allItems.filter(i => i.isCurrentRole);
  const previousRoleItems = allItems.filter(i => !i.isCurrentRole);

  let prematureCount = 0;
  let extravioCount = 0;
  let scorePoints = emp.wasteBaseOffset || 0;

  allItems.forEach(i => {
    if (i.reposicaoPrecoce || i.motivo === 'PERDA_EXTRAVIO') {
      prematureCount += 1;
    }
    if (i.motivo === 'PERDA_EXTRAVIO') {
      extravioCount += 1;
      scorePoints += 28;
    } else if (i.motivo === 'DANO_ACIDENTAL' && i.reposicaoPrecoce) {
      scorePoints += 13;
    } else if (i.reposicaoPrecoce) {
      scorePoints += 10;
    }
  });

  const wasteScore = Math.min(100, Math.round(scorePoints));

  let expiredCount = 0;
  let expiring7Count = 0;
  let expiring15Count = 0;
  let expiring30Count = 0;

  activeItems.forEach(i => {
    const b = getExpiryBucket(i.expiresAt);
    if (b.key === 'VENCIDO') expiredCount++;
    else if (b.key === 'ATE_7_DIAS') expiring7Count++;
    else if (b.key === 'DE_8_A_15_DIAS') expiring15Count++;
    else if (b.key === 'DE_16_A_30_DIAS') expiring30Count++;
  });

  return {
    employee: emp,
    deliveries: empDeliveries,
    allItems,
    activeItems,
    currentRoleItems,
    previousRoleItems,
    totalItemsCount: allItems.reduce((acc, x) => acc + x.qty, 0),
    activeItemsCount: activeItems.reduce((acc, x) => acc + x.qty, 0),
    prematureCount,
    extravioCount,
    wasteScore,
    expiredCount,
    expiring7Count,
    expiring15Count,
    expiring30Count,
    hasRoleChange: emp.roleHistory.length > 1
  };
}

function computeSafetyAnalytics(state) {
  const flatItems = [];
  state.deliveries.forEach(d => {
    d.items.forEach(it => {
      const emp = state.employees.find(e => e.id === d.employeeId);
      const bucket = it.status === 'ATIVO' ? getExpiryBucket(it.expiresAt) : null;
      flatItems.push({
        ...it,
        delivery: d,
        employee: emp,
        bucket
      });
    });
  });

  const totalDistributed = flatItems.reduce((acc, i) => acc + i.qty, 0);
  const activeItems = flatItems.filter(i => i.status === 'ATIVO');
  const activeCount = activeItems.reduce((acc, i) => acc + i.qty, 0);

  // Buckets de vencimento (somente EPIs ATIVOS)
  const buckets = {
    VENCIDO: [],
    ATE_7_DIAS: [],
    DE_8_A_15_DIAS: [],
    DE_16_A_30_DIAS: [],
    EM_DIA: []
  };

  activeItems.forEach(it => {
    if (it.bucket && buckets[it.bucket.key]) {
      buckets[it.bucket.key].push(it);
    }
  });

  const expiredCount = buckets.VENCIDO.length;
  const due7Count = buckets.ATE_7_DIAS.length;
  const due15Count = buckets.DE_8_A_15_DIAS.length;
  const due30Count = buckets.DE_16_A_30_DIAS.length;
  const okCount = buckets.EM_DIA.length;

  // Índice de conformidade NR-06 (% de itens ativos que NÃO estão vencidos)
  const complianceRate = activeItems.length > 0
    ? Number((((activeItems.length - expiredCount) / activeItems.length) * 100).toFixed(1))
    : 100;

  // Reposições precoces
  const prematureItems = flatItems.filter(i => i.reposicaoPrecoce || i.motivo === 'PERDA_EXTRAVIO');
  const prematureRate = flatItems.length > 0
    ? Number(((prematureItems.length / flatItems.length) * 100).toFixed(1))
    : 0;

  // Extravios e entregas auditadas
  const extravioCount = flatItems
    .filter(i => i.motivo === 'PERDA_EXTRAVIO')
    .reduce((acc, i) => acc + i.qty, 0);
  const totalDeliveriesCount = state.deliveries.length;

  // Distribuição por Departamento e Cargo (em unidades)
  const deptStats = DEPARTMENTS.map(dep => {
    const itemsDep = flatItems.filter(i => i.delivery.departmentIdSnapshot === dep.id);
    const qty = itemsDep.reduce((a, b) => a + b.qty, 0);
    const activeDep = itemsDep.filter(i => i.status === 'ATIVO').reduce((a, b) => a + b.qty, 0);
    const rolesInDep = ROLES.filter(r => r.departmentId === dep.id).map(r => {
      const rItems = itemsDep.filter(i => i.delivery.roleIdSnapshot === r.id);
      return {
        roleId: r.id,
        roleName: r.name,
        qty: rItems.reduce((a, b) => a + b.qty, 0)
      };
    });
    return {
      ...dep,
      qty,
      activeQty: activeDep,
      roles: rolesInDep
    };
  }).sort((a, b) => b.qty - a.qty);

  // Ranking de Desperdício por colaborador
  const employeeMetricsList = state.employees.map(emp => computeEmployeeMetrics(state, emp.id));
  const wasteRanking = [...employeeMetricsList].sort((a, b) => b.wasteScore - a.wasteScore);
  const criticalWasteCount = employeeMetricsList.filter(m => m.wasteScore >= 60).length;

  // Série mensal de volume de entregas (unidades) vs meta de redução (-22%) — últimos 6 meses
  const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const now = new Date();
  const baseHistorical = [68, 65, 69, 59, 53, 44];
  const targetFactors = [0.95, 0.92, 0.88, 0.84, 0.80, 0.78]; // até -22%
  const liveAddedUnits = state.deliveries
    .filter(d => String(d.id).startsWith('del-live-'))
    .reduce((acc, d) => acc + d.items.reduce((s, x) => s + x.qty, 0), 0);

  const monthlySeries = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const idx = 5 - i;
    const baseline = 67 + (idx % 2 === 0 ? 3 : -2);
    const actual = idx === 5 ? Math.round(baseHistorical[idx] + liveAddedUnits) : baseHistorical[idx];
    const target = Math.round(baseline * targetFactors[idx]);
    monthlySeries.push({
      label: monthNames[d.getMonth()],
      baseline,
      actual,
      target
    });
  }

  return {
    totalDistributed,
    activeCount,
    complianceRate,
    expiredCount,
    due7Count,
    due15Count,
    due30Count,
    okCount,
    totalAlertsDue30: expiredCount + due7Count + due15Count + due30Count,
    prematureRate,
    prematureCount: prematureItems.length,
    extravioCount,
    criticalWasteCount,
    totalDeliveriesCount,
    buckets,
    deptStats,
    employeeMetricsList,
    wasteRanking,
    monthlySeries
  };
}
