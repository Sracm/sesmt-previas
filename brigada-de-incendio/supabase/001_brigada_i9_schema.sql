-- ============================================================================
-- EXPRESSO PLANALTO · APP BRIGADA DE INCÊNDIO (ABNT NBR 14276 · NR-23 · NBR 12962)
-- MIGRATION 001: Schema Isolado `brigada` — PostgreSQL 15+ / Supabase (Plataforma i9)
-- ============================================================================
-- COMO SUBIR NO SUPABASE:
--   1. Abra o painel do seu projeto Supabase (i9) -> SQL Editor -> New Query
--   2. Cole este arquivo inteiro e clique em RUN
--   3. Em seguida execute `002_seed_expresso_planalto.sql` para carregar os dados iniciais
--   4. Em Project Settings -> Data API -> Exposed schemas, adicione `brigada`
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS brigada;

REVOKE ALL ON SCHEMA brigada FROM PUBLIC;
GRANT USAGE ON SCHEMA brigada TO authenticated, service_role;

-- Trigger utilitário seguro (search_path travado)
CREATE OR REPLACE FUNCTION brigada.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. SETORES DA GARAGEM (Dimensionamento NBR 14276 por risco e turno)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.setores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  nome_curto text NOT NULL,
  nivel_risco text NOT NULL CHECK (nivel_risco IN ('Baixo', 'Médio', 'Alto')),
  populacao_fixa_turno integer NOT NULL CHECK (populacao_fixa_turno > 0),
  nbr_brigadistas_exigido integer NOT NULL CHECK (nbr_brigadistas_exigido >= 1),
  saida_proxima_desc text NOT NULL,
  cor_hex text NOT NULL DEFAULT '#0F1F44',
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. BRIGADISTAS (Hierarquia NBR 14276, Turno, NR-10 e Metas de Horas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.brigadistas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  matricula text NOT NULL UNIQUE,
  nome text NOT NULL,
  setor_id uuid NOT NULL REFERENCES brigada.setores(id) ON DELETE RESTRICT,
  departamento_nome text NOT NULL,
  funcao_brigada text NOT NULL CHECK (funcao_brigada IN (
    'Coordenador Geral',
    'Chefe de Brigada',
    'Líder de Setor',
    'Brigadista de Combate',
    'Brigadista de Abandono',
    'Brigadista APH',
    'Candidato / Novo Brigadista'
  )),
  turno text NOT NULL CHECK (turno IN ('Manhã', 'Tarde', 'Noite')),
  na_garagem_agora boolean NOT NULL DEFAULT false,
  autorizado_nr10 boolean NOT NULL DEFAULT false,
  telefone text,
  horas_formacao_inicial numeric(5,2) NOT NULL DEFAULT 0 CHECK (horas_formacao_inicial >= 0),
  meta_anual_horas numeric(5,2) NOT NULL DEFAULT 24 CHECK (meta_anual_horas > 0),
  vencimento_reciclagem_anual date,
  foto_storage_path text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. TREINAMENTOS — SESSÕES / MÓDULOS NBR 14276
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.treinamentos_sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modulo_codigo text NOT NULL DEFAULT 'M01',
  titulo_tema text NOT NULL,
  tipo_modulo text NOT NULL DEFAULT 'RECICLAGEM_MENSAL'
    CHECK (tipo_modulo IN ('FORMACAO_INICIAL', 'RECICLAGEM_MENSAL', 'SIMULADO_PRATICO', 'APH_PRIMEIROS_SOCORROS')),
  instrutor text NOT NULL,
  data_realizacao timestamptz NOT NULL DEFAULT now(),
  carga_horaria_horas numeric(5,2) NOT NULL CHECK (carga_horaria_horas > 0 AND carga_horaria_horas <= 40),
  horas_praticas numeric(5,2) NOT NULL DEFAULT 0 CHECK (horas_praticas >= 0),
  setor_alvo_id uuid REFERENCES brigada.setores(id) ON DELETE SET NULL,
  observacoes text,
  criado_por_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4. TREINAMENTOS — PRESENÇAS INDIVIDUAIS
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.treinamentos_presencas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sessao_id uuid NOT NULL REFERENCES brigada.treinamentos_sessoes(id) ON DELETE CASCADE,
  brigadista_id uuid NOT NULL REFERENCES brigada.brigadistas(id) ON DELETE CASCADE,
  presente boolean NOT NULL DEFAULT true,
  horas_creditadas numeric(5,2) NOT NULL CHECK (horas_creditadas >= 0),
  nota_avaliacao numeric(4,2) CHECK (nota_avaliacao BETWEEN 0 AND 10),
  data_conclusao timestamptz NOT NULL DEFAULT now(),
  registrado_por_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sessao_id, brigadista_id)
);

-- ============================================================================
-- 5. EXTINTORES (Planta 2D/3D + Validades NBR 12962)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.extintores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  agente text NOT NULL CHECK (agente IN ('ESP', 'PQS', 'CO2', 'H2O')),
  capacidade text NOT NULL,
  setor_id uuid NOT NULL REFERENCES brigada.setores(id) ON DELETE RESTRICT,
  localizacao_desc text NOT NULL,
  coord_x numeric(6,2) NOT NULL CHECK (coord_x BETWEEN 0 AND 100),
  coord_y numeric(6,2) NOT NULL CHECK (coord_y BETWEEN 0 AND 100),
  coord_z numeric(6,2) NOT NULL DEFAULT 0,
  selo_inmetro text,
  vencimento_recarga date NOT NULL,
  vencimento_hidrostatico date NOT NULL,
  ultima_vistoria_em timestamptz,
  pressao_ok boolean NOT NULL DEFAULT true,
  lacre_ok boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 6. VISTORIAS DE EXTINTORES (Log imutável mensal NBR 12962 / Recarga Nível 2)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.vistorias_extintores (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  extintor_id uuid NOT NULL REFERENCES brigada.extintores(id) ON DELETE CASCADE,
  tipo_acao text NOT NULL DEFAULT 'INSPECAO_MENSAL' CHECK (tipo_acao IN ('INSPECAO_MENSAL', 'RECARGA_NIVEL_2', 'TESTE_HIDROSTATICO')),
  inspetor_brigadista_id uuid REFERENCES brigada.brigadistas(id) ON DELETE SET NULL,
  inspetor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  inspecionado_em timestamptz NOT NULL DEFAULT now(),
  pressao_ok boolean NOT NULL,
  lacre_ok boolean NOT NULL,
  mangote_desobstruido boolean NOT NULL DEFAULT true,
  sinalizacao_ok boolean NOT NULL DEFAULT true,
  selo_inmetro text,
  nova_validade_recarga date,
  foto_evidencia_path text,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. PONTOS CRÍTICOS, SAÍDAS & SISTEMAS PREVENTIVOS (NBR 13714 / 10898 / 17240)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.pontos_criticos_saidas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  categoria text NOT NULL CHECK (categoria IN (
    'SAIDA', 'HIDRANTE', 'MANGUEIRA', 'ILUMINACAO_EMERGENCIA',
    'ALARME_BOTOEIRA', 'CORTE_ELETRICO', 'CORTE_COMBUSTIVEL', 'KIT_APH_DEA', 'PONTO_ENCONTRO'
  )),
  norma_ref text,
  nome text NOT NULL,
  descricao text NOT NULL,
  setor_id uuid REFERENCES brigada.setores(id) ON DELETE SET NULL,
  coord_x numeric(6,2) NOT NULL DEFAULT 50 CHECK (coord_x BETWEEN 0 AND 100),
  coord_y numeric(6,2) NOT NULL DEFAULT 50 CHECK (coord_y BETWEEN 0 AND 100),
  status_operacional text NOT NULL DEFAULT 'OK' CHECK (status_operacional IN ('OK', 'ATENCAO', 'CRITICO')),
  desobstruido boolean NOT NULL DEFAULT true,
  ultima_inspecao_em timestamptz,
  proxima_inspecao_em date,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 8. ALERTAS DE EMERGÊNCIA EM TEMPO REAL (Supabase Realtime)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.alertas_emergencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modo text NOT NULL CHECK (modo IN ('REAL', 'SIMULADO')),
  tipo_ocorrencia text NOT NULL CHECK (tipo_ocorrencia IN ('INCENDIO', 'ABANDONO', 'APH', 'VAZAMENTO')),
  setor_id uuid NOT NULL REFERENCES brigada.setores(id) ON DELETE RESTRICT,
  saida_recomendada_id uuid REFERENCES brigada.pontos_criticos_saidas(id) ON DELETE SET NULL,
  som_sirene text NOT NULL DEFAULT 'cbm_truck' CHECK (som_sirene IN ('cbm_truck', 'q2b_wail', 'civil_defense')),
  status text NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'ENCERRADO', 'CANCELADO')),
  silenciado boolean NOT NULL DEFAULT false,
  checklist_setores jsonb NOT NULL DEFAULT '{}'::jsonb,
  canal_push text,
  total_disparos_push integer NOT NULL DEFAULT 0,
  acionado_por_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acionado_em timestamptz NOT NULL DEFAULT now(),
  encerrado_por_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  encerrado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 9. ATAS DE SIMULADOS & OCORRÊNCIAS REAIS
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.simulados_atas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alerta_id uuid UNIQUE REFERENCES brigada.alertas_emergencia(id) ON DELETE SET NULL,
  data_realizacao timestamptz NOT NULL DEFAULT now(),
  tipo text NOT NULL CHECK (tipo IN ('Simulado', 'Emergência Real')),
  incidente text NOT NULL,
  setor_id uuid NOT NULL REFERENCES brigada.setores(id) ON DELETE RESTRICT,
  duracao_segundos integer NOT NULL CHECK (duracao_segundos >= 0),
  tempo_chegada_brigada_seg integer CHECK (tempo_chegada_brigada_seg >= 0),
  tempo_cortes_seg integer CHECK (tempo_cortes_seg >= 0),
  meta_3min_atingida boolean GENERATED ALWAYS AS (duracao_segundos <= 180) STORED,
  ocupantes_esperados integer NOT NULL DEFAULT 0 CHECK (ocupantes_esperados >= 0),
  participantes_evacuados integer NOT NULL CHECK (participantes_evacuados >= 0),
  setores_confirmados integer NOT NULL DEFAULT 0,
  total_setores integer NOT NULL DEFAULT 5,
  nao_conformidades text,
  plano_acao text,
  observacoes text,
  responsavel_brigadista_id uuid REFERENCES brigada.brigadistas(id) ON DELETE SET NULL,
  ata_pdf_storage_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 10. CONTATOS DE EMERGÊNCIA (CBM, SAMU, Energia, Ambiental/Diesel, Hospital)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.contatos_emergencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('EXTERNO_PUBLICO', 'CONCESSIONARIA_ENERGIA', 'AMBIENTAL_DIESEL', 'HOSPITAL_REFERENCIA', 'PLANTAO_SESMT', 'GESTAO_GARAGEM')),
  telefone text NOT NULL,
  whatsapp text,
  setor_id uuid REFERENCES brigada.setores(id) ON DELETE SET NULL,
  prioridade_ordem integer NOT NULL DEFAULT 10,
  disponivel_24h boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 11. DOCUMENTOS REGULATÓRIOS (AVCB / CLCB / PAE / LAUDOS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.avcb_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_documento text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('AVCB', 'CLCB', 'PAE_PLANO_ABANDONO', 'LAUDO_EXTINTORES', 'PLANTA_APROVADA', 'ART_BRIGADA')),
  orgao_emissor text NOT NULL DEFAULT 'CBMDF',
  area_construida_m2 numeric(10,2),
  ocupacao_risco text,
  emitido_em date NOT NULL,
  validade_em date NOT NULL,
  status text NOT NULL DEFAULT 'VIGENTE' CHECK (status IN ('VIGENTE', 'EM_RENOVACAO', 'VENCIDO', 'SUBSTITUIDO')),
  responsavel_tecnico text,
  registro_rt text,
  storage_path text NOT NULL,
  arquivo_nome text NOT NULL,
  observacoes text,
  enviado_por_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (validade_em >= emitido_em)
);

-- ============================================================================
-- 12. SÉRIE HISTÓRICA DIÁRIA DE KPIs (Para BI / Power BI / Tendência Mensal)
-- ============================================================================
CREATE TABLE IF NOT EXISTS brigada.kpi_snapshots_diarios (
  data_referencia date PRIMARY KEY,
  indice_prontidao_geral numeric(5,1) NOT NULL,
  taxa_cobertura_nbr numeric(5,1) NOT NULL,
  taxa_treinamento_em_dia numeric(5,1) NOT NULL,
  taxa_saude_extintores numeric(5,1) NOT NULL,
  total_brigadistas integer NOT NULL,
  total_aptos integer NOT NULL,
  total_zero_horas integer NOT NULL,
  total_atrasados integer NOT NULL,
  ext_criticos integer NOT NULL,
  ext_alerta_30d integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- TRIGGERS updated_at
-- ============================================================================
DROP TRIGGER IF EXISTS trg_setores_updated ON brigada.setores;
CREATE TRIGGER trg_setores_updated BEFORE UPDATE ON brigada.setores FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_brigadistas_updated ON brigada.brigadistas;
CREATE TRIGGER trg_brigadistas_updated BEFORE UPDATE ON brigada.brigadistas FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_sessoes_updated ON brigada.treinamentos_sessoes;
CREATE TRIGGER trg_sessoes_updated BEFORE UPDATE ON brigada.treinamentos_sessoes FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_extintores_updated ON brigada.extintores;
CREATE TRIGGER trg_extintores_updated BEFORE UPDATE ON brigada.extintores FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_pontos_updated ON brigada.pontos_criticos_saidas;
CREATE TRIGGER trg_pontos_updated BEFORE UPDATE ON brigada.pontos_criticos_saidas FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_alertas_updated ON brigada.alertas_emergencia;
CREATE TRIGGER trg_alertas_updated BEFORE UPDATE ON brigada.alertas_emergencia FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_simulados_updated ON brigada.simulados_atas;
CREATE TRIGGER trg_simulados_updated BEFORE UPDATE ON brigada.simulados_atas FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_contatos_updated ON brigada.contatos_emergencia;
CREATE TRIGGER trg_contatos_updated BEFORE UPDATE ON brigada.contatos_emergencia FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

DROP TRIGGER IF EXISTS trg_avcb_updated ON brigada.avcb_documentos;
CREATE TRIGGER trg_avcb_updated BEFORE UPDATE ON brigada.avcb_documentos FOR EACH ROW EXECUTE FUNCTION brigada.set_updated_at();

-- ============================================================================
-- ÍNDICES (Todas as FKs + Compostos + Parciais com predicados IMMUTABLE)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_brigadistas_setor ON brigada.brigadistas(setor_id);
CREATE INDEX IF NOT EXISTS idx_brigadistas_setor_turno ON brigada.brigadistas(setor_id, turno) WHERE ativo = true;
CREATE INDEX IF NOT EXISTS idx_brigadistas_zero_formacao ON brigada.brigadistas(setor_id, turno) WHERE ativo = true AND horas_formacao_inicial = 0;
CREATE INDEX IF NOT EXISTS idx_brigadistas_na_garagem ON brigada.brigadistas(setor_id, turno) WHERE ativo = true AND na_garagem_agora = true;

CREATE INDEX IF NOT EXISTS idx_sessoes_setor_alvo ON brigada.treinamentos_sessoes(setor_alvo_id);
CREATE INDEX IF NOT EXISTS idx_presencas_brigadista_data ON brigada.treinamentos_presencas(brigadista_id, data_conclusao DESC) WHERE presente = true;
CREATE INDEX IF NOT EXISTS idx_presencas_sessao ON brigada.treinamentos_presencas(sessao_id);

CREATE INDEX IF NOT EXISTS idx_extintores_setor ON brigada.extintores(setor_id);
CREATE INDEX IF NOT EXISTS idx_extintores_falha_fisica ON brigada.extintores(setor_id, codigo) WHERE ativo = true AND (pressao_ok = false OR lacre_ok = false);
CREATE INDEX IF NOT EXISTS idx_extintores_vencimentos_ativos ON brigada.extintores(LEAST(vencimento_recarga, vencimento_hidrostatico)) WHERE ativo = true;

CREATE INDEX IF NOT EXISTS idx_vistorias_extintor_data ON brigada.vistorias_extintores(extintor_id, inspecionado_em DESC);
CREATE INDEX IF NOT EXISTS idx_vistorias_inspetor ON brigada.vistorias_extintores(inspetor_brigadista_id);

CREATE INDEX IF NOT EXISTS idx_pontos_setor ON brigada.pontos_criticos_saidas(setor_id);
CREATE INDEX IF NOT EXISTS idx_alertas_setor ON brigada.alertas_emergencia(setor_id);
CREATE INDEX IF NOT EXISTS idx_alertas_saida ON brigada.alertas_emergencia(saida_recomendada_id);
CREATE INDEX IF NOT EXISTS idx_alertas_emergencia_ativos ON brigada.alertas_emergencia(acionado_em DESC) WHERE status = 'ATIVO';

CREATE INDEX IF NOT EXISTS idx_simulados_setor_data ON brigada.simulados_atas(setor_id, data_realizacao DESC);
CREATE INDEX IF NOT EXISTS idx_simulados_resp ON brigada.simulados_atas(responsavel_brigadista_id);
CREATE INDEX IF NOT EXISTS idx_contatos_setor_ordem ON brigada.contatos_emergencia(setor_id, prioridade_ordem) WHERE ativo = true;
CREATE INDEX IF NOT EXISTS idx_avcb_validade_vigente ON brigada.avcb_documentos(validade_em ASC) WHERE status IN ('VIGENTE', 'EM_RENOVACAO');

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — Otimizado com (select auth.uid()) / (select auth.jwt())
-- ============================================================================
ALTER TABLE brigada.setores ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.brigadistas ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.treinamentos_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.treinamentos_presencas ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.extintores ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.vistorias_extintores ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.pontos_criticos_saidas ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.alertas_emergencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.simulados_atas ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.contatos_emergencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.avcb_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE brigada.kpi_snapshots_diarios ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA brigada TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA brigada TO authenticated;

-- Leitura autenticada (i9)
CREATE POLICY "read_setores_auth" ON brigada.setores FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_extintores_auth" ON brigada.extintores FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_vistorias_auth" ON brigada.vistorias_extintores FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_pontos_auth" ON brigada.pontos_criticos_saidas FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_alertas_auth" ON brigada.alertas_emergencia FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_simulados_auth" ON brigada.simulados_atas FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_contatos_auth" ON brigada.contatos_emergencia FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_avcb_auth" ON brigada.avcb_documentos FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_sessoes_auth" ON brigada.treinamentos_sessoes FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);
CREATE POLICY "read_kpi_snapshots_auth" ON brigada.kpi_snapshots_diarios FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);

CREATE POLICY "read_brigadistas_scope" ON brigada.brigadistas FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR ((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista', 'gestor_frota')
  );

CREATE POLICY "read_presencas_scope" ON brigada.treinamentos_presencas FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM brigada.brigadistas b
      WHERE b.id = brigadista_id AND b.user_id = (select auth.uid())
    )
    OR ((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista')
  );

-- Escrita controlada por papel (app_metadata.brigada_role)
CREATE POLICY "manage_setores_sesmt" ON brigada.setores FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_brigadistas_sesmt" ON brigada.brigadistas FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "update_self_brigadista" ON brigada.brigadistas FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "manage_sessoes_sesmt" ON brigada.treinamentos_sessoes FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_presencas_sesmt" ON brigada.treinamentos_presencas FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_extintores_sesmt" ON brigada.extintores FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "insert_vistorias_brigada" ON brigada.vistorias_extintores FOR INSERT TO authenticated
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista'));

CREATE POLICY "manage_pontos_sesmt" ON brigada.pontos_criticos_saidas FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_simulados_sesmt" ON brigada.simulados_atas FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_contatos_sesmt" ON brigada.contatos_emergencia FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada'));

CREATE POLICY "manage_avcb_sesmt" ON brigada.avcb_documentos FOR ALL TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') = 'admin_sesmt')
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') = 'admin_sesmt');

CREATE POLICY "insert_alertas_brigada" ON brigada.alertas_emergencia FOR INSERT TO authenticated
  WITH CHECK (
    ((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista')
    AND acionado_por_user_id = (select auth.uid())
  );

CREATE POLICY "update_alertas_brigada" ON brigada.alertas_emergencia FOR UPDATE TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista'))
  WITH CHECK (((select auth.jwt()) -> 'app_metadata' ->> 'brigada_role') IN ('admin_sesmt', 'chefe_brigada', 'brigadista'));

-- ============================================================================
-- SUPABASE REALTIME — Disparo instantâneo de emergência em todos os celulares
-- ============================================================================
ALTER TABLE brigada.alertas_emergencia REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'brigada'
         AND tablename = 'alertas_emergencia'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE brigada.alertas_emergencia;
  END IF;
END $$;

-- ============================================================================
-- VIEWS ANALÍTICAS PARA BI & DASHBOARDS (security_invoker = true)
-- ============================================================================
CREATE OR REPLACE VIEW brigada.vw_brigadistas_status_treinamento
WITH (security_invoker = true) AS
WITH presencas_agg AS (
  SELECT
    tp.brigadista_id,
    COALESCE(SUM(tp.horas_creditadas) FILTER (WHERE tp.presente), 0)::numeric(6,2) AS horas_mensais,
    MAX(tp.data_conclusao) FILTER (WHERE tp.presente) AS ultimo_treino_em,
    COUNT(*) FILTER (WHERE tp.presente) AS qtd_treinos_registrados
  FROM brigada.treinamentos_presencas tp
  GROUP BY tp.brigadista_id
),
ultimo_tema AS (
  SELECT DISTINCT ON (tp.brigadista_id)
    tp.brigadista_id,
    ts.titulo_tema AS ultimo_tema,
    ts.instrutor AS ultimo_instrutor
  FROM brigada.treinamentos_presencas tp
  JOIN brigada.treinamentos_sessoes ts ON ts.id = tp.sessao_id
  WHERE tp.presente = true
  ORDER BY tp.brigadista_id, tp.data_conclusao DESC
)
SELECT
  b.id,
  b.matricula,
  b.nome,
  b.setor_id,
  s.codigo AS setor_codigo,
  s.nome AS setor_nome,
  b.departamento_nome,
  b.funcao_brigada,
  b.turno,
  b.na_garagem_agora,
  b.autorizado_nr10,
  b.horas_formacao_inicial,
  COALESCE(pa.horas_mensais, 0) AS horas_mensais,
  (b.horas_formacao_inicial + COALESCE(pa.horas_mensais, 0))::numeric(6,2) AS horas_totais,
  b.meta_anual_horas,
  LEAST(100, ROUND(((b.horas_formacao_inicial + COALESCE(pa.horas_mensais, 0)) / NULLIF(b.meta_anual_horas, 0)) * 100, 1)) AS progresso_meta_pct,
  pa.ultimo_treino_em,
  ut.ultimo_tema,
  CASE
    WHEN pa.ultimo_treino_em IS NULL THEN NULL
    ELSE GREATEST(0, (CURRENT_DATE - (pa.ultimo_treino_em AT TIME ZONE 'America/Sao_Paulo')::date))
  END AS dias_desde_ultimo_treino,
  CASE
    WHEN (b.horas_formacao_inicial + COALESCE(pa.horas_mensais, 0)) = 0 THEN 'SEM_TREINAMENTO'
    WHEN pa.ultimo_treino_em IS NULL
      OR (CURRENT_DATE - (pa.ultimo_treino_em AT TIME ZONE 'America/Sao_Paulo')::date) > 30 THEN 'ATRASADO'
    ELSE 'EM_DIA'
  END AS status_treinamento,
  ((b.horas_formacao_inicial + COALESCE(pa.horas_mensais, 0)) > 0) AS is_apto_nbr
FROM brigada.brigadistas b
JOIN brigada.setores s ON s.id = b.setor_id
LEFT JOIN presencas_agg pa ON pa.brigadista_id = b.id
LEFT JOIN ultimo_tema ut ON ut.brigadista_id = b.id
WHERE b.ativo = true;

CREATE OR REPLACE VIEW brigada.vw_extintores_saude
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.codigo,
  e.agente,
  e.capacidade,
  e.setor_id,
  s.nome AS setor_nome,
  s.nivel_risco,
  e.localizacao_desc,
  e.vencimento_recarga,
  e.vencimento_hidrostatico,
  e.ultima_vistoria_em,
  e.pressao_ok,
  e.lacre_ok,
  (e.vencimento_recarga - CURRENT_DATE) AS dias_para_recarga,
  (e.vencimento_hidrostatico - CURRENT_DATE) AS dias_para_hidrostatico,
  LEAST(e.vencimento_recarga - CURRENT_DATE, e.vencimento_hidrostatico - CURRENT_DATE) AS dias_restantes_min,
  CASE
    WHEN NOT e.pressao_ok OR NOT e.lacre_ok
      OR LEAST(e.vencimento_recarga - CURRENT_DATE, e.vencimento_hidrostatico - CURRENT_DATE) <= 0 THEN 'CRITICO'
    WHEN LEAST(e.vencimento_recarga - CURRENT_DATE, e.vencimento_hidrostatico - CURRENT_DATE) <= 30 THEN 'ALERTA_30D'
    ELSE 'OPERACIONAL'
  END AS status_saude
FROM brigada.extintores e
JOIN brigada.setores s ON s.id = e.setor_id
WHERE e.ativo = true;

CREATE OR REPLACE VIEW brigada.vw_prontidao_setor_turno
WITH (security_invoker = true) AS
WITH turnos AS (
  SELECT unnest(ARRAY['Manhã', 'Tarde', 'Noite']) AS turno
)
SELECT
  s.id AS setor_id,
  s.codigo AS setor_codigo,
  s.nome AS setor_nome,
  s.nivel_risco,
  t.turno,
  s.populacao_fixa_turno,
  s.nbr_brigadistas_exigido,
  COUNT(b.id) AS total_cadastrados_turno,
  COUNT(b.id) FILTER (WHERE b.is_apto_nbr) AS aptos_turno,
  COUNT(b.id) FILTER (WHERE b.is_apto_nbr AND b.na_garagem_agora) AS aptos_na_garagem_agora,
  COUNT(b.id) FILTER (WHERE b.status_treinamento = 'EM_DIA') AS em_dia_turno,
  COUNT(b.id) FILTER (WHERE b.status_treinamento = 'ATRASADO') AS atrasados_turno,
  COUNT(b.id) FILTER (WHERE b.status_treinamento = 'SEM_TREINAMENTO') AS zero_horas_turno,
  GREATEST(0, s.nbr_brigadistas_exigido - COUNT(b.id) FILTER (WHERE b.is_apto_nbr)) AS deficit_nbr_turno,
  LEAST(100, ROUND((COUNT(b.id) FILTER (WHERE b.is_apto_nbr)::numeric / NULLIF(s.nbr_brigadistas_exigido, 0)) * 100, 1)) AS cobertura_nbr_pct
FROM brigada.setores s
CROSS JOIN turnos t
LEFT JOIN brigada.vw_brigadistas_status_treinamento b
  ON b.setor_id = s.id AND b.turno = t.turno
WHERE s.ativo = true
GROUP BY s.id, s.codigo, s.nome, s.nivel_risco, t.turno, s.populacao_fixa_turno, s.nbr_brigadistas_exigido;

CREATE OR REPLACE VIEW brigada.vw_kpi_prontidao_executivo
WITH (security_invoker = true) AS
WITH sec_tot AS (
  SELECT SUM(nbr_brigadistas_exigido) AS total_nbr_exigido FROM brigada.setores WHERE ativo = true
),
brig_tot AS (
  SELECT
    COUNT(*) AS total_brigadistas,
    COUNT(*) FILTER (WHERE is_apto_nbr) AS total_aptos,
    COUNT(*) FILTER (WHERE is_apto_nbr AND na_garagem_agora) AS aptos_na_garagem,
    COUNT(*) FILTER (WHERE status_treinamento = 'EM_DIA') AS total_em_dia,
    COUNT(*) FILTER (WHERE status_treinamento = 'ATRASADO') AS total_atrasados,
    COUNT(*) FILTER (WHERE status_treinamento = 'SEM_TREINAMENTO') AS total_zero_horas,
    COALESCE(SUM(horas_totais), 0) AS soma_horas_totais,
    COALESCE(ROUND(AVG(horas_totais), 1), 0) AS media_horas_individuais
  FROM brigada.vw_brigadistas_status_treinamento
),
ext_tot AS (
  SELECT
    COUNT(*) AS total_extintores,
    COUNT(*) FILTER (WHERE status_saude = 'OPERACIONAL') AS ext_ok,
    COUNT(*) FILTER (WHERE status_saude = 'ALERTA_30D') AS ext_alerta_30d,
    COUNT(*) FILTER (WHERE status_saude = 'CRITICO') AS ext_criticos
  FROM brigada.vw_extintores_saude
),
metricas AS (
  SELECT
    st.total_nbr_exigido,
    bt.*,
    et.*,
    LEAST(100, ROUND((bt.total_aptos::numeric / NULLIF(st.total_nbr_exigido, 0)) * 100, 1)) AS taxa_cobertura_nbr,
    COALESCE(ROUND((bt.total_em_dia::numeric / NULLIF(bt.total_brigadistas, 0)) * 100, 1), 100) AS taxa_treinamento_em_dia,
    COALESCE(ROUND(((et.total_extintores - et.ext_criticos)::numeric / NULLIF(et.total_extintores, 0)) * 100, 1), 100) AS taxa_saude_extintores
  FROM sec_tot st, brig_tot bt, ext_tot et
)
SELECT
  *,
  ROUND((taxa_cobertura_nbr * 0.40) + (taxa_treinamento_em_dia * 0.35) + (taxa_saude_extintores * 0.25), 1) AS indice_prontidao_geral,
  (total_zero_horas + total_atrasados + ext_criticos + ext_alerta_30d) AS total_alertas_criticos
FROM metricas;

GRANT SELECT ON brigada.vw_brigadistas_status_treinamento,
                brigada.vw_extintores_saude,
                brigada.vw_prontidao_setor_turno,
                brigada.vw_kpi_prontidao_executivo
TO authenticated;
