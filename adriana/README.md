# App Adriana — Gestão de EPIs & Face ID · Expresso Planalto (SESMT)

Aplicativo web responsivo (mobile-first) para controle completo de **Equipamentos de Proteção Individual (EPIs — NR-06)** com assinatura biométrica por **Face ID**, cadastro automático da foto do colaborador no primeiro Face ID, envio direto do **Termo de Responsabilidade NR-06 via WhatsApp Web / WhatsApp**, histórico imutável de trocas de cargo e integração planejada com a plataforma **i9 CRM (Supabase)**.

## Principais Recursos
- **Safety Analytics (Visão Diretoria):** KPIs executivos de conformidade, cobertura por departamento, equipamentos entregues e alertas de vencimento em 30 dias (destaque piscando em vermelho com fundo branco).
- **Entrega com Face ID & Cadastro Automático de Foto:**
  - Câmera real aberta automaticamente no celular (Android/iPhone) e desktop, com troca Frontal/Traseira e plano B para câmera nativa.
  - **1º Face ID cadastra a foto do colaborador automaticamente** na ficha e a exibe em todo o aplicativo e no Selo Biométrico do Termo NR-06.
  - Liberação restrita aos EPIs autorizados pela Matriz NR-06 do cargo.
- **Termo Digital NR-06 & Envio Direto no WhatsApp:**
  - Botão **💬 Enviar Termo via WhatsApp** (abre direto no **WhatsApp Web** no PC e no app WhatsApp no celular) com o texto completo das 3 cláusulas legais (NR-06 / CLT Art. 158 / LGPD), protocolo, C.A., validade e selo SHA-256.
  - Edição rápida de WhatsApp e E-mail do colaborador direto na ficha ou no rodapé do Termo.
- **Colaboradores & Troca de Cargo Imutável:** Histórico completo preservado mesmo após promoção ou transferência de setor.
- **Matriz por Cargo & Catálogo NR-06:** Controle de C.A., validade, data de entrega e alertas de ≤30 dias.
- **Guia de Integração i9 (Supabase) & Go-Live:** Roteiro passo a passo para banco Supabase, WhatsApp e publicação corporativa.
- **Menu Lateral Retrátil:** Expansível ao passar o mouse no desktop e barra adaptativa no celular.

## Estrutura do Projeto
- `index.html` — Interface responsiva e estilização
- `app-data.js` — Catálogo NR-06, cargos, colaboradores e entregas iniciais
- `app.js` — Controlador completo (Face ID, foto automática, Termo NR-06, envio WhatsApp Web, alertas e integração)
- `supabase/001_epi_i9_schema.sql` — Schema PostgreSQL/Supabase com RLS para integração ao i9 CRM

## Link Online
- https://sracm.github.io/sesmt-previas/adriana/
