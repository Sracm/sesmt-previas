# App Brigada de Incêndio · Expresso Planalto (ABNT NBR 14276 · NR-23)

Aplicativo web corporativo de **Segurança Patrimonial & Prontidão Operacional** da Expresso Planalto, com **Gêmeo Digital 3D** da garagem (frota real **Urbano Itaquá / Marcopolo Torino**), **Simulação de Foco de Incêndio 3D**, **Central Executiva de Treinamentos com Heatmap Mensal**, **Central de Emergência com Sirene de Bombeiros**, conformidade **AVCB/NBR 14276** e modelagem completa pronta para **Supabase (i9)**.

## Principais Recursos
- **Centro de Comando & Prontidão Operacional:**
  - Placar executivo com Status Global, licença **AVCB vigente**, efetivo apto na garagem agora e último tempo de evacuação vs meta `< 03:00`.
  - **Matriz Real Setor × Turno (`Manhã / Tarde / Noite`)** conforme ABNT NBR 14276.
  - **Checklist Mensal de Sistemas Preventivos:** Hidrantes `H1/H2` (NBR 13714), Mangueiras (NBR 12779), Iluminação de Emergência (NBR 10898), Alarme/Botoeiras (NBR 17240), Corte Diesel/Energia e Kit APH/DEA.
- **Gêmeo Digital 3D & Planta Baixa 2D (`floorplan-3d.js`):**
  - 12 extintores 3D com demarcação NR-23 no piso, 4 saídas iluminadas (`S1–S4`), hidrantes, cortes de emergência, rotas de fuga animadas, estrutura metálica cutaway e **4 ônibus reais Urbano Itaquá**.
  - **🔥 Simular Foco 3D:** fogo volumétrico + fumaça animada + onda radar + Modo Noturno automático + focos de luz verde nas saídas de emergência.
  - **Câmera rápida por setor (`Voar p/:`)**, Tour 360°, pinch-to-zoom no celular e upload de planta baixa real.
- **Central Executiva de Treinamentos & Histórico NBR 14276:**
  - Gráfico interativo dos últimos 6 meses (horas × pessoas).
  - 4 visões em 1 clique com filtros combinados (**Mês · Departamento · Cargo · Funcionário**): **Matriz Mensal (Heatmap)**, **Por Departamento**, **Por Cargo** e **Histórico Completo Auditável** pronto para impressão.
  - **Lançamento em Turma ou Individual** com os 8 módulos oficiais NBR 14276.
- **Equipe de Brigadistas & WhatsApp Web:**
  - Cards com foto editável, cadastro/edição/exclusão de celulares e botão **💬 WhatsApp** (abre direto no **WhatsApp Web** no PC e no app WhatsApp no celular com mensagem contextual pronta).
- **Central de Emergência & Sirene:**
  - Botão protegido (segurar 2s — toque, mouse ou teclado) com som offline de **Caminhão do Corpo de Bombeiros**, tela cheia estilo Defesa Civil, 7 contatos externos da garagem e chamada digital no Ponto de Encontro.
- **Banco Supabase Pronto (`supabase/`):**
  - `001_brigada_i9_schema.sql` (12 tabelas normalizadas no schema `brigada`, índices FK/parciais, RLS otimizado, Realtime em `alertas_emergencia` e 4 views de BI).
  - `002_seed_expresso_planalto.sql` (carga inicial de setores, pontos críticos, contatos e AVCB).
  - Modal **Supabase i9** integrado no app para download dos scripts SQL em 1 clique.

## Link Online
- https://sracm.github.io/sesmt-previas/brigada-de-incendio/
