# Coleta diária automática

A coleta baixa da Steam os preços dos itens acompanhados, primeiro os de TF2
(`backend/app/coleta/itens_tf2.txt`) e depois os de CS2 (`backend/app/coleta/itens_cs2.txt`), e, logo
depois, publica as previsões novas e confere os alertas de preço dos usuários (quem tiver um alerta
disparado vê o sino do site ficar verde). Ela roda sozinha no PC do Lucas, pelo Agendador de Tarefas do
Windows, e não precisa de ninguém no dia a dia: só quando o cookie da Steam vence.

## Quando ela roda

A tarefa se chama **Skinomics - coleta diaria** e dispara em dois momentos: 3 minutos depois de
entrar no Windows e às 3h da manhã. O horário da madrugada só vale se o PC estiver ligado ou em
suspensão (ele acorda sozinho para rodar); desligado de vez, não. Se perder um horário, ela roda
assim que puder.

Rodar várias vezes no mesmo dia não faz mal. A coleta só pede à Steam os itens cuja série ainda não
chega a ontem (`historico_steam --pendentes`), então, se o dia já foi coletado, ela termina em
segundos sem pedir nada. Pelo mesmo motivo, uma coleta que parou no meio continua de onde parou na
próxima vez.

O ritmo é de um pedido a cada 30 segundos mais até 15 sorteados, então os 43 itens de TF2 levam uns 25
minutos e os 21 de CS2 mais uns 13. O CS2 só roda se o TF2 terminou bem: se a Steam pediu uma pausa
ou o cookie venceu, ele fica para a próxima vez também. Tudo roda em segundo plano, sem abrir janela. Ela roda do IP de casa de propósito: IPs de nuvem
(GitHub Actions, Render) levam bloqueio (HTTP 429) da Steam quase na hora.

## O banco só abre no começo e no fim

O Neon gratuito cobra pelo tempo que o banco passa acordado, e a coleta leva horas. Por isso ela abre
o banco no começo, para ver o que falta, e fecha. Cada item baixado espera num arquivo em
`%LOCALAPPDATA%\Skinomics\espera\<appid>`, e no fim tudo vai para o banco de uma vez, em poucos
minutos. Só são gravados os dias que mudaram.

Se o PC desligar no meio ou o banco não responder, os arquivos ficam na pasta e a próxima coleta os
envia antes de pedir qualquer coisa à Steam. Não apague essa pasta. Os preços do dia aparecem no site
só quando a coleta termina, não item por item.

## Como saber se está funcionando

Cada dia tem um log em `%LOCALAPPDATA%\Skinomics\logs\coleta-AAAA-MM-DD.log` (cole esse caminho no
Explorador de Arquivos). Uma coleta boa termina com "coleta terminou com código 0" e, se entrou
preço novo, "previsões terminaram com código 0". Dá para ver também o histórico das coletas no banco:

```
cd backend
uv run python -m app.coleta.execucoes
```

Quando algo precisa de atenção, aparece uma notificação do Windows com o título "Skinomics". Sem
notificação, está tudo certo.

| Notificação | O que aconteceu | O que fazer |
|---|---|---|
| a Steam pediu uma pausa | Bloqueio temporário por excesso de pedidos (429) | Nada. O resto é coletado na próxima vez. |
| atualize o cookie da Steam | O `steamLoginSecure` venceu, ou a conta não está em dólar | Trocar o cookie (abaixo) |
| a coleta falhou | Erro inesperado | Ler o log do dia |
| o banco não respondeu | O Neon recusou a conexão (cota do mês esgotada, por exemplo) | Conferir a cota no painel do Neon. O que baixou está no PC e vai na próxima vez. |
| as previsões falharam | Os preços entraram, a previsão não | Ler o log do dia; rodar `ml.worker --once` à mão |
| os alertas falharam | Os preços entraram, os alertas não foram conferidos | Ler o log do dia; rodar `uv run python -m app.servicos.alertas` em `backend` |

## Como trocar o cookie da Steam

O cookie `steamLoginSecure` é o login da Steam no navegador, e vence de tempos em tempos (ou quando
você sai da conta). Para pegar um novo:

1. Entre em https://steamcommunity.com/market no navegador, logado na conta usada pela coleta. A
   carteira dessa conta precisa estar em **dólar (USD)**, a moeda da base.
2. Abra as ferramentas do desenvolvedor (F12), vá em **Aplicativo** (Chrome/Edge) ou
   **Armazenamento** (Firefox), depois **Cookies** e `https://steamcommunity.com`.
3. Copie o **valor** do cookie `steamLoginSecure` (um texto longo que começa com números e `%7C%7C`).
4. Em `backend/.env`, troque a linha `SKINOMICS_STEAM_LOGIN_SECURE=...` pelo valor novo e salve.
5. Rode a coleta de novo (abaixo) para conferir.

O cookie dá acesso à conta: nunca o coloque no git nem em variável `VITE_*`. O ideal é usar uma conta
secundária.

## Rodar, pausar e remover

Rodar agora, sem esperar o horário (no PowerShell):

```
Start-ScheduledTask -TaskName "Skinomics - coleta diaria"
```

Pausar sem apagar (e voltar depois):

```
Disable-ScheduledTask -TaskName "Skinomics - coleta diaria"
Enable-ScheduledTask -TaskName "Skinomics - coleta diaria"
```

Remover de vez, ou registrar de novo (com o caminho completo, de qualquer pasta):

```
powershell -ExecutionPolicy Bypass -File "C:\Users\Microsoft\Desktop\skinomics\skinomics\scripts\agendar_coleta.ps1" -Remover
powershell -ExecutionPolicy Bypass -File "C:\Users\Microsoft\Desktop\skinomics\skinomics\scripts\agendar_coleta.ps1"
```

Também dá para fazer tudo isso pelo aplicativo **Agendador de Tarefas** do Windows, procurando a
tarefa pelo nome. Para mudar o ritmo, edite os valores de `-Intervalo` e `-Variacao` no topo de
`scripts/coleta_diaria.ps1`.

## Cuidados

A tarefa usa o código da pasta do projeto. Ela precisa de uma versão com `historico_steam
--pendentes` (da branch `feat/coleta-diaria` em diante); numa versão antiga, a coleta falha e avisa.

Se a pasta do projeto mudar de lugar, registre a tarefa de novo, porque ela guarda o caminho do script.

Um Raspberry Pi em casa poderia rodar a mesma coleta sem depender do PC ligado: o caminho seria um
`cron` diário com os mesmos dois comandos do script (`historico_steam --pendentes` e
`ml.worker --once`).

## Itens de treino do CS2

A lista `backend/app/coleta/itens_cs2_treino.txt` serve para itens que só treinam o modelo: eles
entram no banco inativos, sem imagem e sem previsão, e ficam **fora da coleta diária**. Em
05/12/2026 os 490 itens válidos que estavam nela passaram para `itens_cs2.txt` e apareceram no site; a lista
de treino ficou vazia, pronta para a próxima leva. Para coletar uma leva nova, fora do horário da
coleta diária (mesmo IP), dentro de `backend/`:

```powershell
uv run python -m app.coleta.historico_steam --appid 730 --treino --moeda USD --pendentes `
    --arquivo app/coleta/itens_cs2_treino.txt --intervalo 35 --variacao 15
```

São uns 45 segundos por item (500 itens, umas 6 horas). Cada item fica guardado no PC assim que baixa,
então dá para dividir em várias noites: com `--pendentes`, a próxima execução continua de onde parou.

## Pôr itens novos no site

1. Acrescente os nomes em `itens_cs2.txt` (ou mova da lista de treino, se já foram coletados).
2. A próxima coleta diária ativa e coleta os itens novos. Cada item custa um pedido à Steam por dia,
   então a coleta diária cresce uns 40 segundos por item.
3. Para as imagens, rode `uv run python -m app.coleta.icones_cs2` dentro de `backend/`: ela tira a
   imagem do catálogo público CSGO-API (ByMykel, no GitHub), sem pedir nada à Steam. Quem não estiver
   lá (algumas cápsulas de adesivo) ganha a imagem da Steam na próxima coleta diária.
4. O sitemap e as páginas de cada item se atualizam no próximo deploy da Vercel.

## Pontos por hora

O histórico que a Steam devolve tem um ponto por hora no último mês (antes disso, um por dia). O
banco guarda só a série por dia; os pontos por hora vão para um arquivo por item em
`%LOCALAPPDATA%\Skinomics\horas\<appid>\<item_id>.csv.gz` (colunas `momento`, `preco`, `volume`).
Não custa nenhum pedido a mais: é a mesma resposta da coleta.

Cada coleta junta os pontos novos aos que já estavam no arquivo. Para a série por hora não ficar
com buraco, o item precisa ser coletado pelo menos uma vez por mês: os do site são todo dia, e os
de treino, no máximo a cada 30 dias. Eles ficam fora do banco porque uns 720 pontos por item por
mês não cabem no Neon gratuito; o treino roda no PC e lê os arquivos de lá.

`--sem-horas` desliga e `--pasta-horas` troca a pasta.

## Preços da Buff163, CSFloat e Skinport

Depois da Steam, a coleta diária baixa os preços do CS2 em três mercados de fora
(`app.coleta.precos_externos`). A fonte são os arquivos públicos do CSGO Trader
(`prices.csgotrader.app`): três pedidos trazem o mercado inteiro, com o menor anúncio de venda e a
maior ordem de compra em USD. Não usa a Steam nem o cookie, então roda mesmo depois de um 429.

A fonte não tem histórico, só o preço do momento. Por isso a série começa no primeiro dia de coleta
(04/12/2026) e só vira feature do modelo depois de uns 2 a 3 meses. Se o PC ficar desligado num dia,
esse dia fica sem foto, e não dá para buscar depois.

No banco (tabela `preco_externo`) entram só os itens do CS2 que estão no catálogo, os do site e os de
treino. O arquivo inteiro de cada mercado fica compactado em `%LOCALAPPDATA%\Skinomics\externo\<dia>`
(uns 1,7 MB por dia), guardado para o catálogo maior.

Rodar à mão, dentro de `backend/`:

```powershell
uv run python -m app.coleta.precos_externos              # baixa, guarda e grava no banco
uv run python -m app.coleta.precos_externos --sem-banco  # só baixa e guarda os arquivos
uv run python -m app.coleta.precos_externos --reimportar # grava no banco os dias já guardados
```

O `--reimportar` serve para os dias guardados com `--sem-banco`, por exemplo antes de a migração
`3f7a9c2e1b55` chegar ao banco. A fonte é de um projeto da comunidade, sem garantia: se ela sair do
ar, o passo só registra a falha no log e o resto da coleta segue.
