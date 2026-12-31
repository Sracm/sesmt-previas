-- ============================================================================
-- EXPRESSO PLANALTO · APP BRIGADA DE INCÊNDIO
-- MIGRATION 002: Carga Inicial (Seed Idempotente — Garagem Expresso Planalto)
-- Execute APÓS `001_brigada_i9_schema.sql` no SQL Editor do Supabase.
-- ============================================================================

-- 1. Setores da Garagem
INSERT INTO brigada.setores (codigo, nome, nome_curto, nivel_risco, populacao_fixa_turno, nbr_brigadistas_exigido, saida_proxima_desc, cor_hex)
VALUES
  ('sec-aba', 'Abastecimento & Pátio Diesel', 'Abastecimento', 'Alto', 14, 4, 'Saída S3 (Portão Leste)', '#DC2626'),
  ('sec-ofi', 'Oficina Mecânica & Valas', 'Oficina Mecânica', 'Alto', 18, 4, 'Saída S2 (Portão Central)', '#EA580C'),
  ('sec-ele', 'Oficina Elétrica & Subestação', 'Elétrica / NR-10', 'Alto', 8, 2, 'Saída S2 (Portão Central)', '#CA8A04'),
  ('sec-alm', 'Almoxarifado & Borracharia', 'Almoxarifado', 'Médio', 10, 2, 'Saída S4 (Corredor Oeste)', '#2563EB'),
  ('sec-adm', 'Administrativo, CCO & Sala TI', 'Adm & TI / CCO', 'Baixo', 10, 2, 'Saída S1 (Recepção Principal)', '#0D9488')
ON CONFLICT (codigo) DO UPDATE SET
  nome = EXCLUDED.nome,
  nivel_risco = EXCLUDED.nivel_risco,
  populacao_fixa_turno = EXCLUDED.populacao_fixa_turno,
  nbr_brigadistas_exigido = EXCLUDED.nbr_brigadistas_exigido;

-- 2. Pontos Críticos, Saídas de Emergência & Sistemas Preventivos
INSERT INTO brigada.pontos_criticos_saidas (codigo, categoria, norma_ref, nome, descricao, setor_id, coord_x, coord_y, status_operacional, proxima_inspecao_em)
VALUES
  ('S1', 'SAIDA', 'NBR 9077 / NBR 13434', 'Saída S1 · Recepção Principal', 'Porta antipânico dupla com iluminação autônoma ligada ao Ponto de Encontro.', (SELECT id FROM brigada.setores WHERE codigo='sec-adm'), 8, 76, 'OK', CURRENT_DATE + 30),
  ('S2', 'SAIDA', 'NBR 9077 / NBR 13434', 'Saída S2 · Portão Central Oficina', 'Acesso direto de evacuação para Oficina Mecânica e Elétrica/Subestação.', (SELECT id FROM brigada.setores WHERE codigo='sec-ofi'), 46, 76, 'OK', CURRENT_DATE + 30),
  ('S3', 'SAIDA', 'NBR 9077 / NBR 13434', 'Saída S3 · Portão Leste Diesel', 'Rota segura para evacuação do pátio de ônibus e ilha de abastecimento.', (SELECT id FROM brigada.setores WHERE codigo='sec-aba'), 94, 67, 'OK', CURRENT_DATE + 30),
  ('S4', 'SAIDA', 'NBR 9077 / NBR 13434', 'Saída S4 · Corredor Lateral Oeste', 'Saída dedicada ao Almoxarifado, Borracharia e área de TI.', (SELECT id FROM brigada.setores WHERE codigo='sec-alm'), 8, 55, 'OK', CURRENT_DATE + 30),
  ('H1', 'HIDRANTE', 'NBR 13714', 'Hidrante H1 · Oficina & Vala', 'Abrigo vermelho com mangueira 30m 1½", chave Storz e esguicho regulável.', (SELECT id FROM brigada.setores WHERE codigo='sec-ofi'), 57, 41, 'OK', CURRENT_DATE + 25),
  ('H2', 'HIDRANTE', 'NBR 13714', 'Hidrante H2 · Pátio Diesel (LGE)', 'Hidrante pressurizado com proporcionador de espuma LGE para líquidos inflamáveis.', (SELECT id FROM brigada.setores WHERE codigo='sec-aba'), 82, 51, 'OK', CURRENT_DATE + 25),
  ('C1', 'CORTE_ELETRICO', 'NR-10 / NBR 14276', 'Chave Geral Elétrica (Subestação)', 'Disjuntor geral de corte de emergência — acionar somente brigadista NR-10.', (SELECT id FROM brigada.setores WHERE codigo='sec-ele'), 56, 65, 'OK', CURRENT_DATE + 15),
  ('C2', 'CORTE_COMBUSTIVEL', 'NR-20 / NR-23', 'Botoeira de Corte Diesel (Ilha)', 'Bloqueio imediato das bombas de diesel e válvula solenoide do tanque.', (SELECT id FROM brigada.setores WHERE codigo='sec-aba'), 70, 21, 'OK', CURRENT_DATE + 15),
  ('IL1', 'ILUMINACAO_EMERGENCIA', 'NBR 10898', 'Blocos Autônomos Rotas S1–S4', 'Teste mensal de autonomia mínima de 1 hora em queda de energia.', (SELECT id FROM brigada.setores WHERE codigo='sec-ofi'), 46, 52, 'OK', CURRENT_DATE + 18),
  ('AL1', 'ALARME_BOTOEIRA', 'NBR 17240', 'Central de Alarme & Sirene Garagem', 'Central endereçável com bateria 24V e acionadores manuais tipo quebre-vidro.', (SELECT id FROM brigada.setores WHERE codigo='sec-adm'), 22, 62, 'OK', CURRENT_DATE + 20),
  ('APH1', 'KIT_APH_DEA', 'NBR 14276', 'Kit Brigada, Prancha & DEA', 'Desfibrilador Externo Automático (eletrodos vigentes), prancha rígida e colar cervical.', (SELECT id FROM brigada.setores WHERE codigo='sec-adm'), 16, 70, 'ATENCAO', CURRENT_DATE + 12),
  ('PE', 'PONTO_ENCONTRO', 'NBR 14276', 'Ponto de Encontro Seguro (PE)', 'Área externa sinalizada a barlavento e >40m dos tanques de diesel para chamada geral.', NULL, 48, 91, 'OK', CURRENT_DATE + 30)
ON CONFLICT (codigo) DO NOTHING;

-- 3. Contatos de Emergência (CBM, SAMU, Concessionária, Ambiental, Hospital, Plantão)
INSERT INTO brigada.contatos_emergencia (nome, tipo, telefone, prioridade_ordem, disponivel_24h, observacoes)
VALUES
  ('Corpo de Bombeiros Militar', 'EXTERNO_PUBLICO', '193', 1, true, 'Informar: Garagem Expresso Planalto — presença de tanques de diesel e subestação.'),
  ('SAMU · Emergência Médica', 'EXTERNO_PUBLICO', '192', 2, true, 'Acionar em queimaduras, inalação de fumaça ou trauma.'),
  ('Defesa Civil', 'EXTERNO_PUBLICO', '199', 3, true, 'Ocorrências climáticas severas ou risco estrutural.'),
  ('Concessionária de Energia (Alta Tensão)', 'CONCESSIONARIA_ENERGIA', '0800-061-0196', 4, true, 'Emergência na Subestação / Transformador — risco elétrico NR-10.'),
  ('Emergência Ambiental / Vazamento Diesel', 'AMBIENTAL_DIESEL', '0800-720-0193', 5, true, 'Contenção química em caso de derramamento de óleo diesel fora da bacia.'),
  ('Hospital Regional / Referência Trauma', 'HOSPITAL_REFERENCIA', '(61) 3348-6000', 6, true, 'Pronto-Socorro Trauma e Queimados — rota rápida via portão principal.'),
  ('CCO / Portaria 24h Expresso Planalto', 'GESTAO_GARAGEM', '(61) 3340-2000', 7, true, 'Abertura imediata de portões para viaturas do Corpo de Bombeiros.')
ON CONFLICT DO NOTHING;

-- 4. AVCB & Documentos Regulatórios
INSERT INTO brigada.avcb_documentos (numero_documento, tipo, orgao_emissor, area_construida_m2, ocupacao_risco, emitido_em, validade_em, status, responsavel_tecnico, registro_rt, storage_path, arquivo_nome)
VALUES
  ('AVCB-2026/04892-CBM', 'AVCB', 'CBM / Corpo de Bombeiros', 6450.00, 'Garagem de Frota Pesada · Carga de Incêndio Alta (Diesel + Oficina)', CURRENT_DATE - 240, CURRENT_DATE + 125, 'VIGENTE', 'Eng. Seg. Trab. Ricardo Nogueira / TST Adriana Silva', 'CREA-DF 18492/D', 'brigada-documentos/avcb-2026-04892.pdf', 'AVCB_Expresso_Planalto_2026.pdf'),
  ('PAE-EP-2026-REV04', 'PAE_PLANO_ABANDONO', 'SESMT Expresso Planalto', 6450.00, 'Plano de Abandono e Emergência — 3 Turnos', CURRENT_DATE - 90, CURRENT_DATE + 275, 'VIGENTE', 'Adriana Silva · TST SESMT', 'MTE 0041928/DF', 'brigada-documentos/pae-2026-rev04.pdf', 'PAE_Garagem_Expresso_Planalto_Rev04.pdf')
ON CONFLICT DO NOTHING;
