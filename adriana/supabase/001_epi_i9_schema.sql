-- ============================================================================
-- EXPRESSO PLANALTO · PROJETO ADRIANA (SESMT / EPIs) · PLATAFORMA i9
-- Migration 001: Controle de EPIs por Funcionário, Cargo e Departamento,
-- Aceite Biométrico (Face ID + Hash SHA-256), Histórico Imutável em Troca
-- de Cargo, Envio E-mail/WhatsApp e Views de Safety Analytics (Desperdício).
-- ============================================================================

create schema if not exists epi;

-- 1. ESPELHO ORGANIZACIONAL SINCRONIZADO COM A PLATAFORMA i9
create table if not exists epi.departamentos (
  id bigint generated always as identity primary key,
  i9_id text unique,
  nome text not null unique,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists epi.cargos (
  id bigint generated always as identity primary key,
  i9_id text unique,
  departamento_id bigint not null references epi.departamentos (id),
  nome text not null unique,
  cbo text,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists epi.colaboradores (
  id bigint generated always as identity primary key,
  i9_employee_id text unique,
  matricula text not null unique,
  nome_completo text not null,
  email text,
  whatsapp text,
  cargo_atual_id bigint not null references epi.cargos (id),
  departamento_atual_id bigint not null references epi.departamentos (id),
  status text not null default 'ATIVO' check (status in ('ATIVO', 'AFASTADO', 'DESLIGADO')),
  biometria_ativa boolean not null default false,
  consentimento_lgpd_em timestamptz,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_epi_colab_cargo_depto
  on epi.colaboradores (departamento_atual_id, cargo_atual_id)
  where status = 'ATIVO';

-- 2. HISTÓRICO IMUTÁVEL DE CARGOS DO COLABORADOR (LINHA DO TEMPO)
create table if not exists epi.colaborador_historico_cargos (
  id bigint generated always as identity primary key,
  colaborador_id bigint not null references epi.colaboradores (id) on delete restrict,
  cargo_id bigint not null references epi.cargos (id),
  cargo_nome_snapshot text not null,
  departamento_id bigint not null references epi.departamentos (id),
  departamento_nome_snapshot text not null,
  vigente_desde timestamptz not null default now(),
  vigente_ate timestamptz,
  motivo_movimentacao text,
  created_at timestamptz not null default now()
);

create index if not exists idx_epi_hist_cargos_colab
  on epi.colaborador_historico_cargos (colaborador_id, vigente_desde desc);

-- 3. CATÁLOGO OFICIAL DE EPIs (NR-06) E MATRIZ POR CARGO
create table if not exists epi.catalogo_epis (
  id bigint generated always as identity primary key,
  codigo_equipamento text not null unique,
  nome text not null,
  categoria text not null,
  numero_ca text not null check (char_length(numero_ca) between 4 and 10),
  validade_ca date not null,
  vida_util_padrao_dias integer not null check (vida_util_padrao_dias > 0),
  custo_unitario numeric(10,2) not null check (custo_unitario >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists epi.matriz_epi_cargo (
  id bigint generated always as identity primary key,
  cargo_id bigint not null references epi.cargos (id) on delete cascade,
  epi_id bigint not null references epi.catalogo_epis (id) on delete restrict,
  obrigatorio boolean not null default true,
  vida_util_cargo_dias integer check (vida_util_cargo_dias is null or vida_util_cargo_dias > 0),
  ativo boolean not null default true,
  constraint uq_epi_matriz_cargo unique (cargo_id, epi_id)
);

-- 4. BIOMETRIA FACIAL (ISOLADA POR LGPD — ACESSO SOMENTE VIA service_role)
create table if not exists epi.colaborador_biometria (
  colaborador_id bigint primary key references epi.colaboradores (id) on delete cascade,
  provedor text not null default 'FACE_ID_LIVENESS',
  external_face_ref text not null,
  consentimento_storage_path text,
  status text not null default 'ATIVO' check (status in ('ATIVO', 'REVOGADO')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. ENTREGAS DE EPI (CABEÇALHO E ITENS IMUTÁVEIS COM SNAPSHOT DE CARGO/DEPTO)
create table if not exists epi.entregas (
  id bigint generated always as identity primary key,
  protocolo text not null unique,
  colaborador_id bigint not null references epi.colaboradores (id) on delete restrict,
  historico_cargo_id bigint references epi.colaborador_historico_cargos (id),

  -- Snapshots congelados no instante da entrega (garantem histórico íntegro após troca de cargo)
  colaborador_nome_snapshot text not null,
  matricula_snapshot text not null,
  cargo_id_snapshot bigint not null references epi.cargos (id),
  cargo_nome_snapshot text not null,
  departamento_id_snapshot bigint not null references epi.departamentos (id),
  departamento_nome_snapshot text not null,

  -- Aceite biométrico Face ID + integridade jurídica (NR-06 / Lei 14.063/2020)
  entregue_por_user_id uuid references auth.users (id),
  entregue_por_nome text not null,
  data_entrega timestamptz not null default now(),
  liveness_aprovado boolean not null default true,
  biometria_score numeric(5,2) not null check (biometria_score between 0 and 100),
  biometria_hash_sha256 text not null,
  termo_storage_path text,
  termo_hash_sha256 text,
  dds_orientacao_realizada boolean not null default false,

  created_at timestamptz not null default now()
);

create index if not exists idx_epi_entregas_colab_data
  on epi.entregas (colaborador_id, data_entrega desc);

create table if not exists epi.entrega_itens (
  id bigint generated always as identity primary key,
  entrega_id bigint not null references epi.entregas (id) on delete restrict,
  epi_id bigint not null references epi.catalogo_epis (id) on delete restrict,

  -- Snapshots obrigatórios do equipamento na entrega
  codigo_equipamento_snapshot text not null,
  epi_nome_snapshot text not null,
  numero_ca_snapshot text not null,
  custo_unitario_snapshot numeric(10,2) not null,

  quantidade integer not null default 1 check (quantidade > 0),
  tamanho text,
  motivo_entrega text not null check (
    motivo_entrega in (
      'PRIMEIRA_ENTREGA',
      'VENCIMENTO_NORMAL',
      'DESGASTE_NATURAL',
      'PERDA_EXTRAVIO',
      'DANO_ACIDENTAL',
      'TROCA_CARGO'
    )
  ),
  data_entrega date not null,
  data_validade date not null,
  vida_util_dias integer not null check (vida_util_dias > 0),
  reposicao_precoce boolean not null default false,
  ivuc_percentual numeric(5,2),

  status_item text not null default 'ATIVO'
    check (status_item in ('ATIVO', 'SUBSTITUIDO', 'DEVOLVIDO', 'ENCERRADO_TROCA_CARGO', 'EXTRAVIADO')),
  devolvido_em timestamptz,
  observacao text,

  constraint chk_epi_validade_valida check (data_validade >= data_entrega)
);

create index if not exists idx_epi_itens_validade_ativos
  on epi.entrega_itens (data_validade)
  where status_item = 'ATIVO';

create index if not exists idx_epi_itens_entrega
  on epi.entrega_itens (entrega_id);

-- 6. LOG DE DISPARO AUTOMÁTICO DO TERMO (E-MAIL E WHATSAPP)
create table if not exists epi.notificacoes_log (
  id bigint generated always as identity primary key,
  entrega_id bigint not null references epi.entregas (id) on delete restrict,
  canal text not null check (canal in ('EMAIL', 'WHATSAPP')),
  destinatario text not null,
  status text not null check (status in ('PENDENTE', 'ENVIADO', 'ERRO')),
  provider_message_id text,
  erro_detalhe text,
  enviado_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_epi_notif_entrega
  on epi.notificacoes_log (entrega_id, canal);

-- 7. BLINDAGEM DE IMUTABILIDADE DO HISTÓRICO (PROÍBE EXCLUSÃO E ALTERAÇÃO DE SNAPSHOTS)
create or replace function epi.trg_bloquear_exclusao_entregas()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Registros de entrega de EPI (NR-06) são imutáveis e não podem ser excluídos.';
end;
$$;

drop trigger if exists no_delete_entregas on epi.entregas;
create trigger no_delete_entregas
  before delete on epi.entregas
  for each row execute function epi.trg_bloquear_exclusao_entregas();

drop trigger if exists no_delete_entrega_itens on epi.entrega_itens;
create trigger no_delete_entrega_itens
  before delete on epi.entrega_itens
  for each row execute function epi.trg_bloquear_exclusao_entregas();

create or replace function epi.trg_proteger_snapshots_entrega()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.protocolo <> old.protocolo
     or new.colaborador_id <> old.colaborador_id
     or new.cargo_id_snapshot <> old.cargo_id_snapshot
     or new.cargo_nome_snapshot <> old.cargo_nome_snapshot
     or new.departamento_id_snapshot <> old.departamento_id_snapshot
     or new.departamento_nome_snapshot <> old.departamento_nome_snapshot
     or new.biometria_hash_sha256 <> old.biometria_hash_sha256 then
    raise exception 'Snapshots de cargo, departamento e biometria da entrega NR-06 são imutáveis.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_snapshots_entregas on epi.entregas;
create trigger protect_snapshots_entregas
  before update on epi.entregas
  for each row execute function epi.trg_proteger_snapshots_entrega();

-- 8. VIEW DE SAFETY ANALYTICS: VENCIMENTOS E DESPERDÍCIO (security_invoker = true)
create or replace view epi.vw_vencimentos_e_alertas
with (security_invoker = true)
as
select
  i.id as item_id,
  e.protocolo,
  e.colaborador_id,
  e.colaborador_nome_snapshot,
  e.matricula_snapshot,
  e.cargo_nome_snapshot,
  e.departamento_nome_snapshot,
  i.codigo_equipamento_snapshot,
  i.epi_nome_snapshot,
  i.numero_ca_snapshot,
  i.data_entrega,
  i.data_validade,
  (i.data_validade - current_date) as dias_para_vencer,
  case
    when i.data_validade <= current_date then 'VENCIDO'
    when i.data_validade <= current_date + 7 then 'ATE_7_DIAS'
    when i.data_validade <= current_date + 15 then 'DE_8_A_15_DIAS'
    when i.data_validade <= current_date + 30 then 'DE_16_A_30_DIAS'
    else 'EM_DIA'
  end as faixa_vencimento,
  i.motivo_entrega,
  i.reposicao_precoce,
  i.custo_unitario_snapshot,
  i.status_item
from epi.entrega_itens i
join epi.entregas e on e.id = i.entrega_id
where i.status_item = 'ATIVO';

-- 9. ROW LEVEL SECURITY (RLS) POR PERFIL (app_metadata.role)
alter table epi.departamentos enable row level security;
alter table epi.cargos enable row level security;
alter table epi.colaboradores enable row level security;
alter table epi.colaborador_historico_cargos enable row level security;
alter table epi.catalogo_epis enable row level security;
alter table epi.matriz_epi_cargo enable row level security;
alter table epi.colaborador_biometria enable row level security;
alter table epi.entregas enable row level security;
alter table epi.entrega_itens enable row level security;
alter table epi.notificacoes_log enable row level security;

-- Políticas de leitura/operação SESMT (Adriana) e Diretoria/Admin
drop policy if exists "sesmt_select_departamentos" on epi.departamentos;
create policy "sesmt_select_departamentos" on epi.departamentos for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_cargos" on epi.cargos;
create policy "sesmt_select_cargos" on epi.cargos for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_colaboradores" on epi.colaboradores;
create policy "sesmt_select_colaboradores" on epi.colaboradores for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_hist_cargos" on epi.colaborador_historico_cargos;
create policy "sesmt_select_hist_cargos" on epi.colaborador_historico_cargos for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_catalogo" on epi.catalogo_epis;
create policy "sesmt_select_catalogo" on epi.catalogo_epis for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_matriz" on epi.matriz_epi_cargo;
create policy "sesmt_select_matriz" on epi.matriz_epi_cargo for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_select_notificacoes" on epi.notificacoes_log;
create policy "sesmt_select_notificacoes" on epi.notificacoes_log for select to authenticated
  using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin'));

drop policy if exists "sesmt_all_entregas" on epi.entregas;
create policy "sesmt_all_entregas"
  on epi.entregas
  for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin')
  );

drop policy if exists "sesmt_insert_entregas" on epi.entregas;
create policy "sesmt_insert_entregas"
  on epi.entregas
  for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'admin')
  );

drop policy if exists "sesmt_select_itens" on epi.entrega_itens;
create policy "sesmt_select_itens"
  on epi.entrega_itens
  for select
  to authenticated
  using (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'diretoria', 'admin')
  );

drop policy if exists "sesmt_insert_itens" on epi.entrega_itens;
create policy "sesmt_insert_itens"
  on epi.entrega_itens
  for insert
  to authenticated
  with check (
    (select (auth.jwt() -> 'app_metadata' ->> 'role')) in ('sesmt_tech', 'sesmt_admin', 'admin')
  );

-- Nota LGPD: epi.colaborador_biometria intencionalmente SEM policy para anon/authenticated
-- (acesso restrito exclusivamente a Edge Functions com service_role).
