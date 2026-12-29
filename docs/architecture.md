# Arquitetura do Skinomics

## 1. Visão geral

O Skinomics é uma plataforma web de previsão de preços de itens do mercado da Steam. Hoje cobre
dois jogos: TF2 (appid 440) e CS2 (appid 730).

O sistema tem quatro partes. Os coletores baixam os preços da Steam, e o banco PostgreSQL guarda a
série diária de cada item. O pacote de Machine Learning treina os modelos e grava as previsões no
banco. A aplicação web junta a API em FastAPI e o site em React. O código fica em três pastas,
cada uma com seus testes: `backend/` (coletores e API), `ml/` e `frontend/`.

O projeto segue um modelo incremental, em quatro incrementos:

1. Fundação de Dados
2. Consulta e Navegação
3. Inteligência
4. Conclusão

## 2. Componentes principais

### 2.1 Frontend

Site em React com TypeScript, Vite e Tailwind CSS (`frontend/src`), publicado na Vercel. Fala com a
API pelo caminho `/api`, que o `vercel.json` repassa para o Render. O site tem versão em português
e em inglês.

Páginas que existem hoje:

- Início (`/`): apresentação, destaques e números dos itens, com dados da API;
- Entrar (`/entrar`): login com a conta Steam;
- Explorar itens (`/itens`): busca pelo nome e filtros por jogo, categoria, faixa de preço e ordem;
- Detalhe do item (`/itens/:id`): gráfico do histórico com vendas por dia, previsão de 7, 15 ou 30
  dias com a faixa de 80%, leitura do modelo e o bloco "Compro agora ou espero?";
- Minha lista (`/minha-lista`): itens acompanhados, com a variação desde a inclusão;
- Meus itens (`/meus-itens`): compras do usuário, resultado depois da taxa e leitura da previsão;
- Alertas (`/alertas`): alertas de preço, com aviso no sino do header;
- Oportunidades (`/oportunidades`): ranking por margem prevista, com indicador de risco;
- Placar (`/placar`): previsões que já venceram comparadas com o preço real.

Depois do build, `frontend/scripts/prerender.mjs` gera uma página HTML por item, o `sitemap.xml` e
o `robots.txt`, para buscadores lerem o conteúdo sem rodar JavaScript.

### 2.2 Backend

API em FastAPI (`backend/app`), em Docker no Render. Rotas em `app/api/`:

| Rota | O que faz |
|---|---|
| `/auth` | login pela Steam (OpenID), sessão por cookie, `/auth/eu` (o `DELETE` apaga a conta) e `/auth/sair` |
| `/itens` | lista com busca e filtros, detalhe, histórico e previsão de cada item |
| `/minha-lista` | incluir, listar e remover itens acompanhados |
| `/meus-itens` | registrar, listar com os totais, editar e apagar compras |
| `/alertas` | criar, pausar, trocar o alvo e apagar alertas, e listar os avisos disparados |
| `/oportunidades` | ranking por margem prevista, paginado, com risco e motivos |
| `/placar` | acerto das previsões que já venceram |
| `/modelos/ativos` | modelo ativo de cada horizonte, com as métricas do teste |
| `/health`, `/health/ready` | `/health` confere o processo, `/health/ready` também o banco |
| `/discord/interactions` | comandos do bot do Discord ([discord.md](discord.md)) |

As regras ficam em `app/servicos/`: o risco da oportunidade, a conta do "compro ou espero" (a
mesma de `frontend/src/lib/decisao.ts`) e a checagem dos alertas. A API não abre os artefatos de
ML: lê as previsões que o pacote `ml/` já gravou no banco.

### 2.3 Coletores de dados

Módulos em `backend/app/coleta/`:

- `historico_steam`: regrava a série diária de cada item a partir do `pricehistory` da Steam. Usa
  o cookie de uma conta em USD e confere a moeda. Com `--pendentes`, só pede os itens cuja série
  ainda não chega a ontem, e assim uma coleta interrompida continua de onde parou.
- `catalogo_steam`: acrescenta ao catálogo itens populares de TF2 acima de um preço mínimo.
- `importar_csv`: carrega o histórico piloto (`tf2_historico.csv`).
- `icones_cs2`: busca a imagem e a raridade dos itens do CS2 no catálogo público CSGO-API.
- `precos_externos`: uma foto diária dos preços do CS2 na Buff163, CSFloat e Skinport.
- `horas`: guarda os pontos por hora do último mês em arquivos fora do banco.

As listas de itens acompanhados são versionadas em `itens_tf2.txt` e `itens_cs2.txt`.

A coleta diária roda no PC do Lucas, pelo Agendador de Tarefas do Windows
(`scripts/coleta_diaria.ps1`), 3 minutos depois do logon e às 3h. Ela roda de um IP de casa porque
IPs de nuvem levam HTTP 429 da Steam. Há um pedido a cada 30 segundos, mais até 15 sorteados. No
primeiro 429 a coleta para e não tenta de novo, porque insistir estende o bloqueio do IP. Cada
execução fica em `execucao_coleta`, e os itens que falharam ficam em `falha_coleta`, com o motivo.
O `app.coleta.execucoes` mostra a taxa de coletas sem falha. Detalhes em
[coleta-diaria.md](coleta-diaria.md).

### 2.4 Banco de dados

PostgreSQL: Neon em produção e Docker na máquina local (porta 55432). O esquema é versionado com
Alembic (`backend/alembic/versions/`), e o container da API aplica as migrações ao subir.

Tabelas:

- usuários e sessões: `usuario`, `sessao_login`;
- itens e preços: `item`, `preco_diario`, `preco_externo`;
- uso do site: `item_acompanhado`, `alerta`;
- coleta: `execucao_coleta`, `falha_coleta`;
- modelos e previsões: `modelo_versao`, `modelo_ativo`, `ativacao_modelo`, `execucao_previsao`,
  `previsao`.

A importação e a coleta atualizam o dia que já existe em vez de duplicá-lo. As previsões têm a
chave `(item_id, modelo_id, data_base)`. O backup é manual.

### 2.5 Machine Learning

Pacote `ml/`. O treino calcula 35 features a partir do histórico e prevê o log-retorno da média do
preço numa janela em torno do horizonte. Compara duas baselines (ingênuo e EMA 10) com HGB,
LightGBM e as misturas deles com a EMA. A escolha do modelo usa um walk-forward de quatro janelas
de 180 dias. Os últimos 180 dias ficam para o teste e não participam da escolha. Um período de
calibração separado define o intervalo de 80%.

Módulos principais:

- `train`: treino e relatórios de validação e teste;
- `intervals`: intervalo de 80% calibrado;
- `registry`: cadastro, consulta, comparação, ativação e reversão de versões;
- `publish`: publicação dos horizontes de um jogo numa transação só;
- `predict` e `worker`: inferência e gravação das previsões no banco depois de cada coleta.

Cada jogo tem seus próprios modelos: o TF2 publica 7, 15 e 30 dias, e o CS2 publica 7 e 15. O
treino é manual. O passo a passo está em [ml-integracao.md](ml-integracao.md).

### 2.6 Testes

- Back-end: `pytest` em `backend/tests`, com um banco de teste próprio (`skinomics_test`).
- ML: `pytest` em `ml/tests` e testes de integração em `tests/integration`.
- Front-end: `npm test` (testes da decisão, do gráfico e da leitura do modelo) e o build.
- Lint: `ruff` no back-end e no ML.

Tudo isso roda no GitHub Actions (`.github/workflows/`), nos PRs e pushes que mexem na pasta de
cada parte. O ranking de oportunidades tem
ainda uma validação retrospectiva em amostra (`ml.evaluate_opportunities`, ver
[oportunidades.md](oportunidades.md)). Depois do deploy, `scripts/check_deployment.py` compara site,
API, modelos e rankings entre ambientes.

## 3. Fluxo geral dos dados

O caminho principal é este:

```
Steam (pricehistory)
  ↓  coleta diária (historico_steam --pendentes)
PostgreSQL (preco_diario)
  ↓  ml.worker --once, depois da coleta
PostgreSQL (previsao, do modelo ativo de cada jogo e horizonte)
  ↓  API FastAPI
Site React e bot do Discord
```

Depois da coleta e das previsões, a mesma tarefa confere os alertas (`app.servicos.alertas`).
Busca, filtros, histórico e Minha lista leem direto as tabelas de itens e preços, sem passar pelo
modelo.

## 4. Integração entre componentes

As fronteiras são quatro:

- coleta: escreve itens, preços e o log de execuções no banco;
- armazenamento: o PostgreSQL é o único ponto de troca entre coleta, ML e API;
- modelo preditivo: o pacote `ml/` lê os preços e grava as previsões, sem expor rota pública;
- interface: o site e o bot só falam com a API.

O contrato da API é o OpenAPI gerado pelo FastAPI. O front usa os tipos gerados dele
(`frontend/src/api/esquema.d.ts`, com `npm run api:tipos`), então uma mudança de contrato aparece
como erro de TypeScript no front.

## 5. Arquitetura incremental

Cada incremento abaixo lista o que já existe e o que ainda não foi feito. O escopo de cada estória
foi cortado nas issues do GitHub. Módulos da lista original que ficaram fora desse corte aparecem
em "Ainda não implementado".

### Incremento 1 — Fundação de Dados

Existe:

- coletores de dados (seção 2.3);
- banco de dados histórico, com migrações;
- coleta diária agendada, no PC do Lucas;
- log das coletas e das falhas;
- login com a Steam.

Ainda não implementado: o relatório de cobertura da base histórica (itens por dias de histórico,
issue #14).

### Incremento 2 — Consulta e Navegação

Existe: login com a Steam, busca e filtros, detalhe do item e itens acompanhados. O painel do
mercado existe em parte, como a página inicial com dados.

Ainda não implementado: onboarding de preferências.

### Incremento 3 — Inteligência

Existe:

- previsão de preços em 7, 15 e 30 dias, com intervalo de 80%;
- ranking de oportunidades, com indicador de risco;
- gestão dos modelos de Machine Learning (registro, comparação, promoção e reversão).

Ainda não implementado: comparação de itens e detecção de movimentos atípicos.

### Incremento 4 — Conclusão

Existe: alertas de preço, com aviso dentro do site, e a saída da conta (`/auth/sair`).

Ainda não implementado:

- inventário do usuário;
- conta e preferências (além de sair da conta, não há remoção dos dados do usuário);
- exportação de dados;
- retreino periódico dos modelos (hoje é manual).

## 6. Princípios

- Coleta, banco, ML e interface separados, cada um na sua pasta e com seus testes.
- Desenvolvimento incremental, um PR por assunto.
- Testes e lint na CI antes de cada merge.
- Código versionado no git e modelos versionados no registro (`modelo_versao`), com o SHA-256
  de cada artefato.
- Antes de ativar uma versão, a equipe revisa os relatórios e a comparação com as baselines.
- Divisão de treino e teste sempre por data.
- Decisões de operação e resultados de experimentos ficam registrados em `docs/`.
