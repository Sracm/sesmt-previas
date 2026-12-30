# App Brigada de Incêndio · Expresso Planalto (ABNT NBR 14276 · NR-23)

Aplicativo web responsivo de **Emergência e Gestão da Brigada de Incêndio** da Expresso Planalto, com **Planta Baixa Interativa 2D e Maquete 3D Arquitetônica** (incluindo frota real **Urbano Itaquá / Marcopolo Torino**), central de acionamento sonoro estilo **Caminhão do Corpo de Bombeiros / Defesa Civil**, controle de brigadistas com foto e gestão de treinamentos mensais.

## Principais Recursos
- **Painel de Prontidão:** Indicadores de cobertura da brigada por setor conforme ABNT NBR 14276, alertas críticos de extintores/treinamentos e histórico de simulados.
- **Planta Baixa 2D & Maquete 3D Interativa:**
  - Localização dos 12 extintores (PQS ABC, CO₂, Espuma Mecânica e Água) com demarcação NR-23 no piso, hidrantes, cortes de emergência, 4 saídas (`S1`–`S4`), rotas de fuga animadas e Ponto de Encontro.
  - **Maquete 3D (Three.js):** Ônibus 3D reais da frota **Urbano Itaquá**, Ilha e Tanque Diesel, Subestação NR-10, Sala de TI/CCO, barra de câmera flutuante (*Isométrica, Topo, Garagem, Tour 360°*), **Modo Noturno de Emergência** e foco automático em extintor crítico.
  - Suporte a upload da planta baixa real da garagem.
- **Central de Emergência & Sirene:**
  - Botão de acionamento protegido (segurar 2s) com som sintetizado de **Caminhão do Corpo de Bombeiros (Bitonal + Buzina)**, modo Q2B e alerta estilo Defesa Civil.
  - Tela cheia de emergência com cronômetro, discagem rápida (`193`, `192`, `199`), chamada no Ponto de Encontro e cadastro/edição/exclusão de celulares da equipe.
  - Sincronização em tempo real entre dispositivos via `server.py` (`/api/emergency/*`).
- **Brigadistas & Treinamentos Mensais:**
  - Cadastro de brigadistas por setor e turno com upload de foto real.
  - Controle de carga horária individual, filtro de 1 toque para quem **nunca treinou (0h)** ou está com treinamento atrasado (>30 dias) e lançamento rápido de treinos.
- **Menu Lateral Retrátil:** Barra esquerda retrátil no desktop e barra inferior adaptativa no celular.

## Estrutura do Projeto
- `index.html` — Interface principal responsiva
- `app-data.js` — Dados operacionais da garagem, extintores, brigadistas e treinamentos
- `app.js` — Regras de negócio, views, modais, sincronização de emergência e planta 2D/3D
- `floorplan-3d.js` — Motor WebGL (Three.js) da Maquete 3D com iluminação arquitetônica e Modo Noturno
- `siren-engine.js` — Sintetizador Web Audio de sirene do Corpo de Bombeiros
- `server.py` — Servidor HTTP local + API de sincronização de alertas em tempo real
- `assets/` — Texturas tratadas dos ônibus **Urbano Itaquá** usadas nos modelos 3D

## Como Executar Localmente
```bash
python server.py
```
Acesse: `http://127.0.0.1:8788/`
