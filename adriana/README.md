# App Adriana — Gestão de EPIs & Face ID · Expresso Planalto (SESMT)

Aplicativo web responsivo (mobile-first) para controle completo de **Equipamentos de Proteção Individual (EPIs — NR-06)** com assinatura biométrica por **Face ID**, histórico imutável de trocas de cargo e integração planejada com a plataforma **i9 CRM (Supabase)** e WhatsApp.

## Principais Recursos
- **Safety Analytics (Visão Diretoria):** KPIs executivos de conformidade, cobertura por departamento, equipamentos entregues e alertas de vencimento em 30 dias (destaque visual piscando em vermelho com fundo branco).
- **Entrega com Face ID:** Fluxo operacional do Técnico em Segurança do Trabalho (TST) com leitura facial real via câmera (e modo fallback), vinculação automática de EPIs permitidos pelo cargo e geração de Termo de Entrega pronto para envio por e-mail e WhatsApp.
- **Colaboradores & Troca de Cargo:** Ficha individual completa mantendo 100% do histórico de EPIs entregues mesmo após mudança de função/setor.
- **Matriz por Cargo & Catálogo NR-06:** Controle de CA, validade, data de entrega, código do equipamento e identificação imediata de itens a vencer em até 30 dias.
- **Guia de Integração i9 (Supabase) & Go-Live:** Roteiro passo a passo para integração direta com banco Supabase, disparos via WhatsApp e publicação online corporativa.
- **Menu Lateral Retrátil:** Barra esquerda expansível ao passar o mouse (desktop) e navegação inferior dedicada no celular.

## Estrutura do Projeto
- `index.html` — Estrutura responsiva e estilização (Tailwind CSS)
- `app-data.js` — Catálogo NR-06, cargos, colaboradores e entregas demonstrativas
- `app.js` — Lógica completa da aplicação, Face ID, alertas e integração
- `supabase/001_epi_i9_schema.sql` — Schema PostgreSQL/Supabase com RLS para integração ao i9 CRM

## Como Executar Localmente
```bash
python -m http.server 8787
```
Acesse: `http://127.0.0.1:8787/`
