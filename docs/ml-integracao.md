# Previsões na aplicação

Para publicar os mesmos modelos no banco usado pela Vercel/Render, veja
[deploy e diagnóstico entre ambientes](deploy.md). O deploy do código não transfere os artefatos
nem as versões ativas do banco local.

O treinamento continua manual. A atualização de previsões carrega um modelo já treinado,
calcula as mesmas 35 features com o histórico completo de TF2 (incluindo a Key) e publica
um lote no PostgreSQL. A API consulta esse lote; abrir uma página não dispara treinamento.

## Preparação

Na raiz do projeto, com o banco e a API disponíveis:

```powershell
docker compose up -d --build
uv sync --project ml --locked
```

O container da API aplica as migrações. Se executar o backend fora do Docker, rode
`uv run --directory backend alembic upgrade head` a partir da raiz,
ou entre em `backend/` e execute `uv run alembic upgrade head`.

O ML lê `SKINOMICS_DATABASE_URL` do ambiente. O padrão local é
`postgresql+psycopg://skinomics:skinomics@localhost:55432/skinomics`.
Para usar um arquivo `.env`, passe `--env-file backend/.env` ao `uv run`.
`SKINOMICS_MODEL_DIR` define a pasta de artefatos; o padrão é `ml/artifacts/`.
Esse diretório precisa existir no processo que registra/ativa modelos e no worker.

Importe o histórico se ainda não estiver no banco:

```powershell
uv run --directory backend python -m app.coleta.importar_csv ../ml/data/tf2_historico.csv
```

## Treinar, revisar e publicar

```powershell
# CPU é o padrão; acrescente --device gpu para treinar LightGBM em OpenCL.
uv run --project ml python -m ml.train --database
```

Cada treino cria `ml/artifacts/<version_id>/`, com o artefato, metadados, relatórios de
validação/teste, métricas por item e por faixa de preço-base: `[0, 0.5)`, `[0.5, 2)`,
`[2, 10)` e `[10, infinito)` USD. O registro guarda horizonte, janela, métricas,
versões das bibliotecas, período de treino, caminho relativo e SHA-256 do artefato.
A escolha continua baseada no CV temporal; o teste não seleciona o vencedor.

O treino com `--database` cadastra automaticamente a versão em `modelo_versao`, sem ativá-la.
Use `--no-register` para um experimento local. O treino por CSV só acessa o registro com
`--register`. Se o cadastro falhar após o treino, o artefato permanece salvo e a mensagem
indica o comando para tentar apenas o cadastro novamente, sem repetir o treinamento.

O cadastro não ativa a versão. Revise os relatórios e a comparação com as baselines antes
de publicar. Use o identificador impresso pelo treino:

```powershell
uv run --project ml python -m ml.registry activate <version_id> --reason "Métricas revisadas e aprovadas"
uv run --project ml python -m ml.predict
```

`--horizon 7` é o padrão da inferência. Para outro horizonte, treine e ative uma versão
própria (`ml.train --horizon 30 --database --register`) e execute `ml.predict --horizon 30`.
Nunca se reutiliza um modelo de 7 dias como se ele tivesse sido treinado para 30 dias.
A tela do item permite selecionar **7, 15 ou 30 dias**. A seleção fica na URL (`horizonte=15`),
independente do período histórico (`periodo=90d`), e atualiza cartão e gráfico juntos.
Treine cada horizonte separadamente; CPU continua sendo o padrão:

```powershell
foreach ($horizonte in 7, 15, 30) {
    uv run --project ml python -m ml.train --database --register --horizon $horizonte
}
```

Revise cada versão, ative seu UUID e execute `ml.predict --horizon <horizonte>`.
Sem versão ativa, a tela informa que aquele horizonte está indisponível; não reutiliza outra previsão.

### Um modelo por jogo (TF2 e CS2)

Cada jogo tem os seus modelos e o seu modelo ativo por horizonte (`modelo_ativo` tem a chave
`appid, horizonte`): o do CS2 nunca substitui o do TF2, e a previsão de um item vem sempre do
modelo do jogo dele. `--appid` vale para `ml.train`, `ml.predict` e `ml.registry rollback`; sem
ele, o jogo é o TF2 (440). O jogo fica gravado no artefato (`config.appid`) e o cadastro o lê de lá.

O CS2 (730) usa a mesma receita do TF2 sem a feature da Key, que lá não existe: o termômetro do
mercado é a mediana dos itens do próprio CS2. Publica só **7 e 15 dias**: em 30 dias nenhum modelo
ganhou do ingênuo no teste. O `ml.publish` exige os horizontes de cada jogo (TF2: 7, 15 e 30;
CS2: 7 e 15) e um jogo por vez. O `ml.worker` atualiza todos os pares jogo e horizonte ativos.

```powershell
foreach ($horizonte in 7, 15) {
    uv run --project ml python -m ml.train --database --no-register --appid 730 --horizon $horizonte
}
uv run --project ml python -m ml.publish <artefato_7d> <artefato_15d> --apply --reason "..."
```

O CS2 de **7 dias** treina com árvores maiores no HGB; o de 15 dias e o TF2 seguem o padrão:

```powershell
uv run --project ml python -m ml.train --database --no-register --appid 730 --horizon 7 `
    --hgb-leaves 31 --hgb-min-leaf 100 --hgb-max-iter 2000
```

#### Experimentos do CS2 já feitos (novembro de 2026)

Registro para não repetir testes. Todos usaram o mesmo recorte do banco (208 itens, até
28/11/2026), escolha pela validação de 4 períodos e conferência no teste dos últimos 180 dias.
"Ganho" é quanto o modelo erra menos que repetir o preço de hoje (o ingênuo).

| Teste | Resultado | Decisão |
|---|---|---|
| ~190 itens de treino a mais (20 → 208) | 7 dias: ganho de 1,7% para 7,2% nos itens do site; 15 dias: de −0,4% para 2,8%; erra menos em 18 de 20 itens | adotado em 27/11 |
| Árvores maiores no HGB (7 → 31 folhas) | 7 dias: ganho de 8,7% para 10,6% (208 itens); 15 dias: nenhuma configuração saiu do ruído (4,0% a 4,2%) | adotado só no 7 dias |
| Peso da EMA (0% a 50%) | piora no 7 dias; 10% empata com 0% no 15 dias | fica 0% (modelo puro) |
| ARIMA/SARIMA (10 itens mais líquidos, 7 dias) | ganho de 1,4% e direção 52%, contra 12,3% e 65% do HGB | descartado |
| Peso maior para dados recentes (meia-vida de 1 ou 2 anos, ou só desde 2020/2023) | piora em tudo, nos dois horizontes; quanto mais recente, pior (7 dias: 10,6% → 8,2% no teste só desde 2023) | descartado; o histórico antigo continua valendo |
| Idade do item | piora nos dois horizontes | descartado |
| Tipo de item (categoria, StatTrak, desgaste, mediana da categoria) | empate dentro do ruído | descartado |
| Calendário (mês, dia do ano, dia da semana) | piora muito na validação (6,2% → 2,8%) e melhora no teste (10,6% → 12,3%): padrão de um período só, não confiável | descartado; sugere que **eventos** (Major, operação, caixa saindo do drop) mexem no preço |
| Calendário de eventos (`ml/eventos_cs2.csv`: Majors, operações, caixas novas, promoções da Steam e mudanças de mercado; dias até o próximo só para Major e promoção, que são anunciados antes) | 7 dias: validação de 6,2% para −2,0%, teste de 9,3% para 9,1%, itens do site de 8,2% para 6,8%; 15 dias: validação de 4,2% para −4,7%, teste de 3,8% para 4,8% | descartado em 29/11; de novo só o teste melhora, o modelo decora os eventos de cada período |
| Itens irmãos (mesma skin em outro desgaste ou StatTrak: retorno médio dos irmãos em 1 e 7 dias e diferença do item para eles) | empate: 7 dias 6,2% → 6,2% na validação e 9,3% → 9,2% no teste; 15 dias idêntico. Só 10% das linhas têm irmão na base | descartado em 29/11; pode valer reavaliar se a base ganhar muitos desgastes da mesma skin |
| CS2 + TF2 no mesmo treino (com e sem uma marca de qual jogo é a linha; avaliação só no CS2, corte em 26/11) | 7 dias: validação de 6,0% para 6,0% (sem marca) e 5,8% (com marca), teste de 10,2% para 9,5%, itens do site de 8,3% para 7,9%; 15 dias: validação de 4,4% para 4,4% e 4,0%, teste de 3,2% para 1,6% | descartado em 04/12; o TF2 se mexe de outro jeito e só atrapalha |
| 323 itens de treino a mais (208 → 531: Minimal Wear, StatTrak, mais skins Covert e Classified, cápsulas de adesivo; corte em 26/11, avaliação nos mesmos 208 itens) | 7 dias (HGB): validação de 6,0% para 6,6%, melhor nos 4 períodos (6,0/9,5/8,3/0,3 → 7,6/9,8/8,6/0,5), teste de 10,1% para 10,4%, itens do site empatados (8,4% → 8,3%), 17,1% de ganho nos itens novos; 15 dias (LightGBM): validação de 4,6% para 4,1%, teste de 3,3% para 2,6%, itens do site de 3,1% para 1,6% | 05/12: adotar no 7 dias; o 15 dias continua com os 208 |
| Itens irmãos de novo, com 531 itens (79% das linhas com irmão, contra 10% em 29/11; corte em 26/11) | 7 dias (HGB, avaliação nos 531): validação de 9,7% para 9,7%, teste de 14,8% para 14,7%, itens do site de 8,3% para 7,2%; 15 dias (LightGBM, avaliação nos 208): validação de 4,1% para 4,1%, teste de 2,6% para 2,5%, ainda abaixo dos 208 sem irmãos (4,6% e 3,3%) | descartado de novo em 05/12; o contexto de mercado já leva o que os irmãos trariam |
| Média do HGB com o LightGBM (50/50 e 70/30 com o modelo de produção pesando mais; corte em 26/11) | 7 dias (531 itens): só HGB 9,7% na validação e 14,8% no teste, 70/30 9,5% e 14,5%, 50/50 9,3% e 14,1%, só LightGBM 8,1% e 12,5%; 15 dias (208 itens): só LightGBM 4,6% e 3,3%, 70/30 4,6% e 3,3%, 50/50 4,5% e 3,3% | descartado em 05/12; os dois erram nos mesmos lugares e o modelo de produção sozinho é o melhor |

A distância para o TF2 (ganho de 17% a 21%) é principalmente do mercado: no CS2 o preço quase
não se mexe em 7 dias (o ingênuo erra 5,5%, contra 12% no TF2), então sobra menos para ganhar.
O calendário de eventos foi testado em 29/11 e também perdeu na validação (linha acima); o CSV
fica no repositório para quem quiser tentar outra forma de usar os eventos.

**Por que o último período de validação do CS2 é tão baixo (diagnóstico de 05/12/2026).** O
período de 07/08/2025 a 02/02/2026 dá só 4,0% no 7 dias (531 itens), contra 10% a 13% nos outros.
Por mês: agosto 5,6%, setembro 5,3%, outubro 2,7%, novembro −3,6%, dezembro 9,6%, janeiro 9,4%.
Em outubro, com a atualização das trocas, o erro do ingênuo dobrou (0,150 contra 0,06 normal) e as
skins subiram 6,5% em média em 7 dias, com o modelo prevendo perto de zero; em novembro ele
previu queda e o preço continuou subindo. Sem 15/10 a 30/11 o período vai a 6,6%. A partir de
dezembro o modelo volta ao nível de sempre sem nenhuma mudança. Não há o que corrigir no modelo:
um choque desses não se prevê pelo histórico de preço, e o período fica na validação como prova de
que o modelo aguenta um choque. Outro achado: caixas e adesivos ganham só 1% a 5% em todos os
períodos; o ganho vem das skins (12% a 15% nos períodos normais).

#### Próximo passo combinado: calendário de eventos do CS2

**Feito em 29/11/2026: o calendário perdeu na validação e foi descartado** (ver a tabela acima).
Plano que foi seguido:

1. **Lista de datas sem pesquisar na internet.** Montar `ml/eventos_cs2.csv` (colunas `inicio`,
   `fim`, `tipo`, `nome`, `confianca`) com o que o assistente já sabe de cor, de 2016 em diante:
   Majors (tipo `major`), operações (`operacao`), lançamentos de caixas e sua saída do drop ativo
   (`caixa_nova`, `caixa_saiu_drop`), promoções de verão e inverno da Steam (`promocao_steam`) e
   grandes mudanças de mercado, como o lançamento do CS2 em 27/09/2023 (`mudanca_mercado`). Marcar
   `confianca=duvida` onde não tiver certeza; o Lucas confere essas por fora. Nada de busca web.
2. **Features que só usam o que já se sabe no dia-base** (as datas de Major e de promoção são
   anunciadas antes): dias até o próximo evento de cada tipo, dias desde o último, e se há evento
   em andamento. Só para o CS2 (`appid == 730`), em `build_features`.
3. **Experimento antes de produção**, igual aos da tabela acima: mesmo recorte do banco, escolha
   pela validação de 4 períodos (HGB 31 folhas no 7 dias e LightGBM 7 folhas no 15 dias),
   conferência no teste e nos itens do site. Só adota se melhorar **na validação e no teste**; o
   calendário por mês melhorou só no teste e foi descartado por isso.
4. **Se ganhar:** levar as features para `ml/train.py` (o `ml/predict.py` usa a mesma função),
   escrever teste, treinar os dois horizontes, publicar com `ml.publish` e abrir PR. Se não ganhar,
   registrar na tabela acima e parar.

Também é possível cadastrar um artefato local existente:

```powershell
uv run --project ml python -m ml.registry register ml/artifacts/<version_id>/price_model.joblib
```

Artefatos anteriores com `model`, `model_name`, `features`, `config` e `refit_end` continuam
aceitos; sem `version_id`, recebem um identificador no cadastro. Para obter as novas métricas
por faixa de preço e intervalos de 80%, execute um novo treino. Os artefatos antigos mantêm
limites nulos; a tela informa que o intervalo está indisponível. Use apenas arquivos joblib produzidos e
conhecidos pela equipe: carregá-los executa código Python.

O SHA-256 é conferido antes da ativação e da inferência. Cadastrar o mesmo arquivo novamente
retorna a mesma versão. Outra versão nunca sobrescreve o arquivo já registrado.

## Consultar e comparar versões — US018 (#19)

As versões e suas métricas ficam na tabela `modelo_versao`, no campo `metadados`.
Os comandos abaixo consultam somente o banco; não precisam abrir os artefatos nem iniciar
uma tela de gestão. Execute na raiz do repositório:

```powershell
# Versões mais recentes de um mesmo horizonte (padrão: até 20).
uv run --project ml python -m ml.registry list --horizon 7 --limit 20

# Métricas de teste de todos os candidatos/baselines e faixas do modelo selecionado.
uv run --project ml python -m ml.registry show <version_id>

# Comparação de duas ou mais versões, com verificação do conjunto de avaliação.
uv run --project ml python -m ml.registry compare <version_id_1> <version_id_2>

# Saída estruturada para análise por outro script.
uv run --project ml python -m ml.registry show <version_id> --json
```

`--json` também funciona em `list` e `compare`. Cada execução de treino normal registra
uma versão do modelo selecionado, seu identificador, configuração e resultados dos seis
candidatos: ingênuo, EMA 10, HGB, HGB + EMA, LightGBM e LightGBM + EMA. Os dois primeiros
são as baselines. Os erros e acertos são calculados nas mesmas observações do teste temporal,
reservado antes da seleção, tanto no agregado quanto em cada faixa de preço-base.

| Métrica | Interpretação |
|---|---|
| `MAE` | Erro absoluto médio do preço-alvo, em USD; menor é melhor. |
| `MAPE_%` | Erro percentual absoluto médio; menor é melhor. |
| `acerto_preco_%` | Percentual de previsões com erro relativo de preço **até 15%**, inclusive; maior é melhor. |
| `acerto_direcao_%` | Percentual de acertos de alta/queda entre os alvos com variação real. Sem direção prevista, fica indisponível. |
| `n` | Quantidade de observações avaliadas no total ou na faixa. |

A tolerância de 15% é o critério explícito deste relatório: `abs(previsto - real) / real <= 0.15`.
Ela é armazenada nos metadados, não representa probabilidade de acerto de uma previsão futura
e não equivale a `100 - MAPE`. O preço real avaliado é a média da janela do alvo; as faixas
usam o **preço-base** em USD. Faixas sem observações não têm métricas; `N/D`/`null` significa
ausência de informação, nunca erro zero. Cada treino também mantém os relatórios completos
em CSV, incluindo os resultados por faixa de todos os candidatos.

O comparador confere horizonte, janela/definição do alvo, datas, tolerância e critério das
faixas. Uma impressão SHA-256 dos itens, datas, preços-base e preços-alvo identifica o
conjunto de teste; datas iguais com amostras diferentes não bastam para uma comparação direta.
Quando houver divergência ou metadados antigos sem essa identificação, o comando mostra
uma ressalva e `comparable=false` no JSON, sem declarar uma versão superior.

Versões antigas continuam consultáveis: o acerto de preço não registrado aparece como `N/D`.
É necessário um novo treino para obter essa métrica e a identificação do conjunto de teste.
O experimento ARIMA/SARIMA permanece separado das versões de produção. Nenhuma consulta ou
comparação altera o modelo ativo.

## Atualização após a coleta

Execução contínua, consultando o banco a cada 60 segundos:

```powershell
uv run --project ml python -m ml.worker
# Alternativa: um ciclo, para chamar ao final da coleta ou por agendador externo.
uv run --project ml python -m ml.worker --once
```

Ou no Docker, com os artefatos em `ml/artifacts/`:

```powershell
docker compose --profile ml up -d --build
```

O worker verifica todos os horizontes ativos. Uma coleta/importação de preços concluída
com sucesso ou resultado parcial, uma nova versão ativa ou a mudança do dia UTC tornam
o lote pendente. Ele não agenda a coleta Steam: consome o registro `execucao_coleta`
gravado pelos coletores/importador existentes. Se preços forem alterados fora desse fluxo,
rode `ml.predict` manualmente para forçar uma atualização.

Os preços do dia atual e registros coletados antes de o dia fechar são excluídos. Dados de
itens inativos ainda contribuem para o contexto histórico do mercado; só itens ativos
recebem novas previsões. Um item cujo histórico termina antes da última data de alvo vista
no treinamento não recebe uma nova previsão retroativa.

O lote inteiro é confirmado numa transação. Repetir a execução atualiza a chave
`(item_id, modelo_id, data_base)`. Um lock por horizonte impede dois workers simultâneos.
Falhas ficam em `execucao_previsao`; o lote anterior permanece disponível e o próximo ciclo
tenta novamente. Uma execução interrompida é marcada como falha ao retomar o horizonte.

## Promoção e reversão

Uma versão fica ativa por horizonte. Toda troca registra a versão anterior, motivo e data.
A API publica somente resultados da versão ativa, mesmo que existam resultados antigos
de outras versões. Entre a ativação e a primeira inferência, retorna `aguardando_previsao`.

```powershell
uv run --project ml python -m ml.registry rollback --horizon 7 --reason "Reversão após avaliação"
uv run --project ml python -m ml.predict
```

A reversão recupera a versão da última troca e preserva todo o histórico. Os comandos
administrativos são locais; não há endpoint público para carregar ou ativar modelos.

## Contrato da API e interface

`GET /itens/{item_id}/previsao?horizonte=7` aceita exatamente **7, 15 e 30 dias**.

- Item inexistente: HTTP 404; horizonte diferente dos três suportados: HTTP 422.
- Sem modelo ativo ou lote para o item: HTTP 200, `disponivel=false`, motivo explícito.
- Com previsão: preço-base e estimado em USD, variação como fração (`0.1 = 10%`), datas,
  janela do alvo, versão/nome do modelo, data de geração e flags de histórico curto/atraso.
- `intervalo_inferior`, `intervalo_superior` em USD, `nivel_confianca=0.8` e
  `incerteza_elevada`. Sem calibração, os três primeiros campos são nulos.
- `cobertura_teste`: fração de alvos contidos na faixa no teste temporal; disponível
  na API e nos relatórios, pode diferir de 80%. Nulo para versões
  sem essa avaliação. É uma medida conjunta do modelo por horizonte, não uma
  probabilidade de acerto para a previsão individual do item.
- `desatualizada=true` quando a data-base é anterior a ontem em UTC ou ao último preço
  diário completo disponível do item. A data exibida sempre é a data real da previsão.

O alvo padrão é a **média dos preços entre t+5 e t+9**, não o preço exato de t+7.
Para 15 e 30 dias, a janela padrão é t+13..t+17 e t+28..t+32, respectivamente.
O cartão mostra janela, variação, taxa de confiança nominal e aviso de incerteza. No gráfico, a linha histórica
continua sólida, a ligação futura é tracejada e a faixa sombreada ocupa os limites de preço
na janela do alvo. Ela representa a incerteza da **média**, não uma trajetória diária.
O cartão exibe apenas a taxa “Confiança nominal”, retornada pela API, logo abaixo do preço
estimado, sem bloco duplicado sob o gráfico, cobertura de teste ou explicações adicionais.
A seção informa carregamento ou indisponibilidade quando necessário, sem inventar uma taxa
para versões sem calibração. O intervalo permanece representado pela faixa no gráfico.
O cartão identifica a data-base e a data-alvo (`data_base + horizonte`)
separadamente da janela da média futura. Os dias são contados da data-base, não de hoje.
Não há opção de ocultar a faixa. Cores, fontes, painéis e controles seguem o site existente.

## Intervalo nominal de 80% (US008)

O treino separa, em ordem temporal, treino/CV, calibração (90 dias por padrão,
`--calibration-days`) e teste (180 dias). Há embargo de `horizon + target_half_window`
entre as etapas. A seleção do modelo usa somente o CV do treino. A calibração usa os
resíduos absolutos de log-retorno, **sem cortar os alvos**, do mesmo modelo salvo.
Com n resíduos, usa a estatística de ordem `ceil((n+1) * 0.8)` como raio q.
Os limites são `preco_previsto * exp(-q)` e `preco_previsto * exp(q)`.
Exige ao menos 30 resíduos finitos; erros impedem publicação, sem fabricar uma faixa.

Essa é a correção de amostra finita de
[split conformal](https://www.stat.cmu.edu/~ryantibs/papers/conformal-jasa.pdf).
A garantia teórica depende de permutabilidade; preços têm dependência temporal e mudanças
de regime. Por isso **80% é o nível nominal**, não uma promessa de cobertura de cada item.
O raio é calibrado por horizonte com o conjunto de itens, não individualmente por item.
A cobertura efetiva e a largura média no teste ficam em `interval_test_metrics.csv` e
`metadata.json → metrics.interval_test`. Revise-as junto com as métricas de preço antes
de ativar a versão; a cobertura pode ficar abaixo de 80% em períodos distintos.

O artefato preserva o modelo que produziu os resíduos e as métricas; não é reajustado
sobre calibração/teste. `refit_end` agora identifica o fim efetivo de ajuste, e
`inference_after` impede previsões retroativas anteriores aos alvos da calibração.
Cada horizonte recebe sua própria versão, raio, datas e avaliação.

“Incerteza elevada” aparece quando `(superior - inferior) / previsto > 0.5` ou
`historico_curto=true`. O corte de 50% é uma regra explícita de apresentação, não uma
probabilidade adicional. O alerta de dados desatualizados permanece independente.
Dados, modelos e previsões locais continuam fora do Git.

A migração `a874b9c120de` adiciona campos opcionais e valida a integridade da faixa.
Aplique-a **antes** de iniciar a API/worker novos. Ela preserva as estimativas anteriores;
um novo treino é necessário para oferecer intervalos.

## CSV e verificação

O CSV continua disponível para treino e inferência independente do banco:

```powershell
uv run --project ml python -m ml.train --data ml/data/tf2_historico.csv
uv run --project ml python -m ml.predict --data ml/data/tf2_historico.csv --artifact ml/artifacts/<version_id>/price_model.joblib --output ml/artifacts/previsao.csv
```

Testes de integração criam exclusivamente o banco `<SKINOMICS_DATABASE_URL.database>_test`
e recriam suas tabelas pelas migrações. O banco deve permitir criar esse banco de testes.

```powershell
uv sync --project ml --locked --group integration
uv run --project ml --group integration pytest -c ml/pyproject.toml tests/integration
uv run --project ml pytest ml/tests
```

Eles cobrem importação, igualdade das features para preços com a mesma precisão, treino,
cadastro, inferência sem retreino, API, promoção/reversão, repetição, concorrência e falhas
com preservação das previsões anteriores. Também verificam o cadastro automático do treino,
a consulta/comparação de versões e a proteção contra sobrescrita de métricas.
O CI executa o fluxo com PostgreSQL 17.

No frontend, `npm test` verifica a construção dos pontos, os três horizontes e a rejeição
de intervalos inválidos; `npm run build` verifica TypeScript e o build de produção.
Na conferência visual, verifique desktop/celular, tooltip, troca rápida de horizonte,
persistência dos parâmetros, carregamento sem mostrar o horizonte anterior, indisponibilidade,
versões legadas e avisos de histórico curto/desatualizado.

### Avaliação local de 01/11/2026

Histórico piloto: 37 itens, até 14/10/2026. CPU, configuração padrão e 4 threads,
calibração de 90 dias, teste de 180 dias. Os dados estão antigos e a interface mantém
o aviso de previsão desatualizada.

| Horizonte | Modelo selecionado no CV | MAPE no teste | Ganho de MAE sobre ingênuo | Cobertura observada | Largura relativa média |
|---|---|---|---|---|---|
| 7 dias | HGB + EMA | 8,35% | 20,32% | 73,49% | 14,07% |
| 15 dias | HGB + EMA | 10,88% | 17,23% | 74,94% | 17,97% |
| 30 dias | LightGBM + EMA | 12,32% | 18,78% | 95,53% | 84,92% |

As faixas de 7/15 dias ficaram abaixo da cobertura nominal no teste; a de 30 dias ficou
mais ampla e recebe “Incerteza elevada”. Esses resultados não foram usados para ajustar
o raio no teste. Mudanças de calibração exigem nova validação temporal independente.
