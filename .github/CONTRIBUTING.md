# Como contribuir com o Skinomics

O Skinomics é o projeto da equipe na disciplina da PUCPR. Este guia junta o jeito como a equipe
trabalha no repositório. Para rodar o projeto, veja o [README](../README.md).

## Issues

Cada estória do plano tem uma issue no GitHub, com o que fica ("Mantém") e o que sai ("Fica de
fora") do escopo. A issue é a referência do que entregar. Antes de abrir uma nova, procure se o
assunto já existe. Se existir, acrescente o que você viu nela.

Use os modelos de [bug](ISSUE_TEMPLATE/bug_report.md) e de
[melhoria](ISSUE_TEMPLATE/feature_request.md). Num bug, ajudam os passos para reproduzir, a
mensagem de erro e um print. Para uma mudança grande (contrato da API, esquema do banco, modelo de
ML), abra a issue e combine com a equipe antes de começar o código.

## Branches

`main` é a branch de produção: a Vercel publica o site a partir dela, e todo PR vai para ela. Cada
assunto ganha uma branch própria, com o tipo na frente: `feat-placar`, `fix-cor-itens-novos-cs2`,
`style-header-menor`, `docs/texto-sem-slop`. As duas formas, com `-` e com `/`, aparecem no
histórico.

## Commits

Mensagens em português, no formato dos [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/),
com o escopo entre parênteses quando ajuda. Exemplos tirados do histórico:

```
feat(placar): página com as previsões que já venceram, acertos e erros
fix(coleta): item novo do CS2 ganha a cor da raridade na coleta diária
style(front): header mais baixo, de 128 para 80 px
```

Os tipos usados são `feat`, `fix`, `style`, `docs`, `chore` e `perf`.

## Pull requests

- Um PR por assunto, de preferência pequeno.
- A descrição segue o [modelo de PR](pull_request_template.md), com o checklist marcado só no que
  foi feito de verdade.
- Atualize o [CHANGELOG](../CHANGELOG.md) no mesmo PR, na seção `[Não lançado]`.
- Se o PR mudar o banco, gere a migração com `uv run alembic revision --autogenerate -m "..."`
  em `backend/` e revise o arquivo antes de commitar.
- Se mudar um contrato da API, regenere os tipos do front com `npm run api:tipos`.

A CI precisa passar antes do merge. Ela roda:

- back-end: `ruff check`, `ruff format --check` e `pytest`;
- ML: os mesmos três, mais os testes de integração;
- front-end: `npm test` e `npm run build`.

Rode o mesmo localmente antes de abrir o PR. Mudanças em contrato da API, dados, segurança ou
modelo de ML passam pela revisão de outro integrante.

## Código

- Código, comentários, commits e documentação em português (pt-BR).
- Comentário só para explicar o porquê, não o que a linha faz.
- Séries de preço se dividem em treino e teste sempre por data, nunca de forma aleatória.
- A coleta da Steam respeita o limite de pedidos: espaça as requisições e para no primeiro HTTP 429.
- Nunca commite `.env`, cookies ou credenciais, e nunca coloque segredo em variável `VITE_*`.

## Código de conduta

Ao participar, você concorda com o [Código de Conduta](./CODE_OF_CONDUCT.md).
