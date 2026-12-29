# Changelog

## [Não lançado]

### Corrigido

- Criar alerta: "1.500" em português virava US$ 1,50; agora é mil e quinhentos.
- No celular, com a conta aberta, as páginas rolavam 8 px para o lado: o FAQ sai do header abaixo de 640 px (continua na landing). O "Como usar" pula os botões que não estão na tela.
- Dois pedidos ao mesmo tempo não passam mais do limite de alertas por conta.
- Item sem venda de verdade há mais de 30 dias não aparece mais com preço "de hoje". A API ganhou `data_ultima_venda` em `/itens` e na previsão; o card mostra "Sem venda desde ...", a página do item avisa que o preço é a última venda repetida, a previsão fica indisponível (`motivo: sem_venda_recente`) em vez de repetir o preço, o item sai do ranking de Oportunidades e o texto de SEO não diz mais "custa". Caso real: AWP | Medusa (MW) mostrava US$ 1.998,65 com a última venda em 24/08/2024. Índice parcial novo em `preco_diario` para achar a última venda rápido.
- Placar mede o que a previsão promete: o preço real agora é a média da janela em volta da data-alvo (a mesma "Preço médio estimado" da página do item), não o preço de um dia só, e a previsão só entra quando a janela inteira tem preço. Previsões feitas sobre um preço-base que a coleta corrigiu depois (o bug que gravou reais no lugar de dólares em out/2026) ficam de fora e são contadas. Ao lado do acerto de direção do site (sobe, cai ou fica, com 1%), o placar mostra a régua do teste do treino (só sobe ou cai), para os dois poderem ser comparados; na Transparência da landing, os números do teste ganharam ao lado os das previsões de 7 dias que já venceram. Com os dados de 28/12/2026: direção 65% na régua do teste (o teste dizia 65% no CS2 e 74% no TF2) e faixa de 80% acertando 64%, abaixo do prometido.

### Alterado

- Previsão feita dois dias ou mais antes do último preço do item não vira mais sinal de alta ou baixa: as telas avisam de quando ela é.
- Visual novo em todas as páginas, em grade de blocos (bento): cada assunto num bloco arredondado um pouco mais claro que o fundo, números em blocos próprios, menu lateral e botões em pílula, botões com canto de 16px. A imagem de cada item fica sobre o fundo da cor da raridade (brilho e retícula de pontinhos) em cards, listas, pódio, placar, alertas e Minha lista; o item que vira em 3D continua no hero e na página do item. Minha lista e Alertas ganharam números de resumo no topo. Os mascotes não cobrem mais "Vendas em 7 dias" na página do item. No celular, os mascotes de plantão ficam recolhidos num botão redondo no canto (tocar abre e mostra as falas) e os da landing só falam quando alguém toca neles.
- Alertas: os chaveiros mini dos cards caíam por cima do nome do item (`direita="0"` virava um `calc` inválido).
- FAQ da landing: as respostas sobre jogos cobertos (agora TF2 e CS2) e coleta (já é diária) estavam velhas.
- Bot do Discord: as sugestões do /preco mostram as skins primeiro. Caixas, cápsulas e chaves do CS2 vão para o fim da lista, mas continuam aparecendo para quem digita o nome delas.
- Header mais baixo: 80 px em vez de 128 px, com logo e ícones centralizados na altura.
- Saíram as linhas que só separavam blocos (números do item, Compro ou espero, confiança da previsão, filtros, paginação, Transparência, cards de alerta e de oportunidade); ficaram as de tabela, campo de texto e aba ativa. Na página do item, Acompanhar e Criar alerta viraram botões com borda e Ver no Mercado da Steam virou o botão verde.
- Compro ou espero mais enxuto: a resposta, uma frase com o motivo e dois números (quantos dos últimos 90 dias foram mais caros e a chance de subir em 7 dias). Saíram as barras, a chance de lucro revendendo, a distância da mediana e a nota da taxa.
- Leitura do modelo sem o velocímetro: a resposta em palavra grande com o touro ou o urso e uma régua de cinco faixas do urso ao touro, com a faixa da leitura acesa.
- Página do item sem caixas: gráfico, leitura do modelo e previsão ficam soltos na página, separados pelo espaço.
- Gráfico de histórico mais completo: maior, menor e último preço escritos na linha; vendas por dia em barras verdes no rodapé do mesmo gráfico (escala própria escondida, número na dica); altura fixa (abrir Sobre esta previsão não estica mais o gráfico). O resumo embaixo troca mínimo e máximo por vendas no período e dias sem venda.
- Botões com canto de 6px. No hover a cor não muda mais: só uma faixa de luz atravessa o botão da esquerda para a direita.
- Site inteiro com menos texto e menos caixa: saíram os parágrafos que explicavam como usar cada página e os sobretítulos verdes repetidos; pílulas (horizonte, risco, leitura do modelo, filtros ativos, ações dos alertas) viraram texto colorido ou abas com traço; os cartões de "Como ler" e "Como funciona" viraram texto corrido; os cards de item perderam a borda e as faixas; os ícones do topo perderam o aro.
- Botões novos: o principal é um bloco verde de canto reto, sem brilho nem faixa de luz; os secundários têm borda e texto cinza que clareiam no hover. A barra de rolagem (como a da lista de filtros) ficou fina e escura no site todo. Os números do item e das Oportunidades viraram uma linha sem adesivo (os adesivos ficam só na landing). A frase das Oportunidades encurtou e foi para baixo do título.
- A imagem do item (na página dele e no destaque da landing) vira em 3D: segue o mouse, gira quando arrastada, ganha espessura e um reflexo que acompanha o cursor, e volta ao lugar com mola. Saiu o brilho roxo atrás. A variação de 7 dias na linha de números ganhou cor, e o Compro ou espero saiu da caixa.
- Filtros do Explorar itens mais limpos: um botão Filtros abre jogo, categoria, preço e ordem num painel; fechado, fica só a busca. Os filtros ativos aparecem como etiquetas com ×.
- A coleta do CS2 tira a imagem de item novo do CSGO-API antes de pedir à Steam: só a que faltar custa um pedido.
- Previsão e oportunidade só contam como desatualizadas com data-base de mais de 7 dias (antes, qualquer coisa antes de ontem), já que a coleta não roda todo dia.

### Adicionado

- Meus itens (`/meus-itens`, rotas `/meus-itens`, tabela `posicao`): o que a pessoa tem, quanto pagou (em real ou dólar, com a cotação do dia da compra guardada), quanto receberia depois da taxa e o preço que empata. Cada compra mostra a direção da previsão de 7 dias (queda, alta ou sem direção clara, esta quando a faixa não fica toda de um lado do preço) e se a venda e a faixa cobrem o que foi pago. A taxa conta o mínimo de 1 centavo de cada uma das duas. Item sem venda recente fica fora da soma, com aviso. Também dá para registrar pela página do item, em "Tenho este item".
- Apagar a conta (`DELETE /auth/eu`), no menu da conta, com confirmação: some o usuário, as sessões, a Minha lista, os alertas e os Meus itens (#25).
- Aviso no Discord quando a coleta diária falha, quando o cookie da Steam vence ou quando passam 2 dias sem coleta inteira, no máximo um por dia (`SKINOMICS_DISCORD_WEBHOOK_URL` no `backend/.env`, ver `docs/coleta-diaria.md`).
- Título, descrição e imagem de compartilhamento próprios em cada página, em português no HTML servido; `/placar` entrou no sitemap.
- Página Placar (/placar) e rota `GET /placar`: as previsões que já venceram, comparadas com o preço real do dia-alvo. Abre com a resposta no desenho do Compro ou espero ("Acerta mais que o chute", taxa de acerto da direção e quantas ficaram na faixa de 80%). Embaixo, o acerto por rodada num gráfico igual ao de histórico do item (abas direção e faixa, tracejado do chute ou dos 80% prometidos, previsões da rodada em barras no rodapé), uma previsão de perto (o preço que aconteceu, o tracejado até o previsto, a faixa e o ponto onde o preço foi, com Acertou ou Errou ao lado) e a lista das conferidas, que troca a previsão de perto ao clicar. Filtra por jogo e horizonte; itens no piso de US$ 0,03 ficam de fora. Tem Como usar, falas dos mascotes, item no menu e link na Transparência da landing.
- Retícula de quadrinho (pontinhos) atrás da imagem dos itens, na cor da raridade, forte num canto e sumindo no outro.
- Brilho na cor da raridade atrás da imagem de cada item, no lugar do roxo fixo: no CS2 vem do CSGO-API (coluna `raridade`, preenchida por `app.coleta.icones_cs2` e devolvida pela API); no TF2 sai da qualidade no nome (Strange, Unusual, Genuine...). O card e a vitrine do item ganharam uma faixa fina nessa cor embaixo.
- Diagnóstico do último período de validação do CS2 (choque da atualização de trocas de out/2025) novo teste dos itens irmãos com 531 itens e média do HGB com o LightGBM, ambos descartados (`docs/ml-integracao.md`).
- 76 facas e luvas do CS2 no site (`itens_cs2.txt`), escolhidas pela liquidez no CSFloat, sem StatTrak nem pinturas cujo preço depende da unidade (Doppler, Fade, Case Hardened). Somam uns 50 min à coleta diária.
- Dois experimentos do CS2 na tabela de `docs/ml-integracao.md`: treinar junto com o TF2 (descartado) e
  ampliar de 208 para 531 itens de treino (melhora o 7 dias, piora o 15 dias).
- Workflow `manter-api-acordada`: acessa o `/health` da API a cada 10 minutos, para o Render Free
  não desligá-la e o primeiro visitante não esperar de 30 a 50 segundos.
- 490 itens do CS2 passaram de só treino para o site (`itens_cs2.txt`), levando o CS2 de 41 para 531
  itens com página, previsão e sitemap. Caixas de armas, skins Covert e Classified em Field-Tested,
  Minimal Wear e StatTrak, e cápsulas de adesivo. Saíram 34 cápsulas cujo nome não existe no mercado
  da Steam (a Steam responde 500 para elas).
- `app.coleta.icones_cs2`: imagem dos itens do CS2 que estão sem, tirada do catálogo público CSGO-API
  em 3 pedidos ao GitHub, em vez de um pedido à Steam por item.
- Tarefa agendada da coleta pode durar até 12 horas (era 6), para caber a coleta diária com uns 600 itens.
- Pontos por hora do `pricehistory` (`app/coleta/horas.py`): a Steam já devolve um ponto por hora no
  último mês no mesmo pedido, e a coleta agora guarda esses pontos em
  `%LOCALAPPDATA%\Skinomics\horas\<appid>\<item_id>.csv.gz`, juntando com os das coletas anteriores.
  Fora do banco para caber no Neon gratuito. `--sem-horas` desliga e `--pasta-horas` muda a pasta.
- Preços do CS2 na Buff163, CSFloat e Skinport (`app.coleta.precos_externos`, tabela `preco_externo`,
  migração `3f7a9c2e1b55`): uma foto por dia do menor anúncio e da maior ordem de compra, tirada dos
  arquivos públicos do CSGO Trader (3 pedidos para o mercado inteiro, sem a Steam). No banco entram só
  os itens do CS2 do catálogo; o arquivo completo fica compactado em `%LOCALAPPDATA%\Skinomics\externo`.
  A coleta diária roda o passo depois da Steam. Serve de feature futura para o modelo do CS2.
- Botão "Adicionar ao Discord" no pé do bloco "Compro agora ou espero?", com o link que instala o bot na
  conta da pessoa. O registro dos comandos passa a imprimir os links de conta e de servidor.
- Bot do Discord (`docs/discord.md`): `/preco` (com autocompletar), `/oportunidades` e `/ajuda`, em
  português ou inglês conforme o Discord de quem usa. Roda dentro da API por interações HTTP
  (`/discord/interactions`, assinatura Ed25519 conferida com PyNaCl), sem serviço novo no Render; o
  `/preco` e o `/oportunidades` respondem "pensando…" e completam depois, por causa do prazo de 3 s.
  A conta do "compro ou espero" ganhou versão em Python (`app/servicos/decisao.py`), igual à do site.
- Bloco "Compro agora ou espero?" no detalhe do item (`CompraOuEspera.tsx`, lógica em `lib/decisao.ts`):
  o preço de hoje contra os últimos 90 dias (percentual de dias mais caros e distância da mediana), a
  chance de subir em 7 dias e a chance de revender com lucro depois da taxa da Steam, com um veredito
  (comprar, esperar, sem pressa ou sem resposta segura). As chances saem da faixa da previsão de 7 dias,
  corrigida pela cobertura medida no teste. Passo novo no "Como usar" e falas dos mascotes.
- Preço em real (≈ R$, cotação do dia) abaixo do preço do item quando o site está em português.
- SEO: depois do `vite build`, `frontend/scripts/prerender.mjs` gera uma página HTML pronta para cada
  item (`/itens/<id>`) com título, descrição, preço em dólar e real (câmbio do dia) e a faixa da
  previsão, além da lista `/itens`, `sitemap.xml` e `robots.txt`. O Google lê o conteúdo sem rodar o
  JavaScript; o React assume a página ao carregar. Se a API falhar no build, o deploy segue sem isso.
  A coleta diária chama o Deploy Hook da Vercel (`SKINOMICS_VERCEL_DEPLOY_HOOK` no `backend/.env`) no
  fim, para essas páginas saírem com o preço do dia.
- Lista de treino do CS2 ampliada de 187 para 547 itens: Minimal Wear e StatTrak Field-Tested das
  skins que já estavam nela e 103 cápsulas de adesivo, tiradas do catálogo CSGO-API. Também
  `ml/eventos_cs2.csv`, calendário de eventos do CS2; ele e as features de itens irmãos foram
  testados no modelo, empataram ou pioraram e ficaram registrados em `docs/ml-integracao.md`.
- Tamanho das árvores do HGB configurável no treino (`--hgb-leaves`, `--hgb-min-leaf`,
  `--hgb-max-iter`; padrão 7/200/600, igual ao anterior). O CS2 de 7 dias passa a treinar com
  31/100/2000, que subiu o ganho sobre o ingênuo de ~8,7% para ~10,6% no teste. Os experimentos do
  CS2 já feitos (peso da EMA, SARIMA, idade, tipo de item, calendário) ficaram registrados em
  `docs/ml-integracao.md`, para não serem repetidos.
- Mais 20 itens de CS2 no site, vindos da lista de treino: os mais negociados dela (6 caixas, como a
  Fever e a Prisma 2, e 14 skins em Field-Tested, como a AK-47 Redline e a AWP Asiimov). O site passa
  de 21 para 41 itens de CS2. Sem `--treino`, o `historico_steam` agora reativa um item de treino que
  entrou na lista do site (`ativar_itens`).
- Modelo do CS2 retreinado com os 187 itens de treino: erra menos em 18 dos 20 itens do site nos dois
  horizontes (ganho sobre o ingênuo de 4,1% para 9,4% em 7 dias e de 1,8% para 5,7% em 15 dias).
- Itens de treino do CS2: `historico_steam --treino` cria os itens novos inativos (só para treinar o
  modelo, sem aparecer no site nem ganhar previsão) e não busca a imagem deles. Lista
  `app/coleta/itens_cs2_treino.txt`, com 187 itens montados pelo catálogo público CSGO-API (todas as
  caixas de armas e as skins Covert e Classified das armas mais usadas, em Field-Tested), fora da
  coleta diária. A lista de itens da API passou a esconder itens inativos.
- Uma faca na lista do CS2: ★ Karambit | Tiger Tooth (Factory New).
- Previsão para os itens de CS2, com modelo próprio: cada jogo tem os seus modelos e o seu modelo
  ativo por horizonte (migração `modelo_por_jogo`, `appid` no registro de modelos), e a previsão de
  um item vem sempre do modelo do jogo dele. O CS2 usa a receita do TF2 sem a Key e publica só 7 e
  15 dias (em 30 nenhum modelo ganhou do ingênuo). `--appid` no `ml.train`, `ml.predict` e
  `ml.registry rollback`; o worker atualiza todos os jogos. Oportunidades continua só com TF2.
- Coleta de itens de CS2: o `historico_steam` ganhou `--appid` (440 TF2, 730 CS2) e a lista
  `app/coleta/itens_cs2.txt`, com 20 itens (a M4A1-S Flashback em Minimal Wear, caixas que ainda caem
  e que já saíram do drop, e skins em Factory New de várias faixas de preço). A coleta diária roda o
  CS2 depois do TF2, só quando o TF2 terminou bem. Ainda sem previsão: o modelo do CS2 vem no próximo PR.
- Alertas de preço (US012, #24): "cair até" (para comprar) ou "subir até" (para vender) um
  preço-alvo, criados no detalhe do item (botão ao lado de Acompanhar, com atalhos de -5%, -10%,
  -20% e a faixa da previsão) ou na aba Alertas, que lista os disparados e os que estão vigiando,
  com a barra de quanto falta, pausar, retomar, trocar o alvo e apagar. A checagem roda depois de
  cada coleta diária (`app.servicos.alertas`) e cada alerta dispara uma vez só; o alvo que o preço
  de hoje já atingiu é recusado. O aviso fica só no site: o sino do header fica verde com o número
  de alertas disparados, como o da Steam, sem e-mail. API: `GET/POST /alertas`,
  `PATCH/DELETE /alertas/{id}`, `GET /alertas/avisos` e `POST /alertas/avisos/vistos`; tabela
  `alerta` (migração `5b3e0c7d9a41`). Muninn e Glaux comentam os alertas na aba.
- Coleta diária agendada no Windows (#12): `scripts/coleta_diaria.ps1` baixa só os itens
  pendentes, publica as previsões (`ml.worker --once`), grava log por dia e avisa por notificação
  quando o cookie da Steam vence ou algo falha; `scripts/agendar_coleta.ps1` registra a tarefa
  (3 min após o logon e às 3h, acordando o PC da suspensão).
- `historico_steam --pendentes`: só os itens cuja série ainda não chega a ontem, o que retoma uma
  coleta interrompida e não pede nada à Steam se o dia já foi coletado. `--variacao` sorteia até
  N segundos a mais entre os pedidos. Códigos de saída: 10 (429, tentar depois) e 11 (cookie
  vencido ou conta em outra moeda).
- Explorar itens no visual da landing (US005, #16): filtros por categoria (a mesma dos chaveiros),
  faixa de preço (`preco_min`/`preco_max` da API) e atalhos de ordenação, em chips; visão em grade
  (cards no estilo dos terminais) ou lista; destaques da semana no topo e medalhas nos itens em
  destaque. Chaveiros nos terminais, nos cards (mini, dentro da vitrine) e nas linhas da lista. Os
  filtros ficam na URL.
- Detalhe do item com hero de vitrine (imagem, brilho, medalha e chaveiros), selos de evento e
  qualidade, adesivos com preço, variação, previsão de 7 dias e vendas, link para o Mercado da Steam
  e a seção "Itens parecidos" (mesma categoria).
- Muninn e Glaux de plantão no canto da tela no Explorar e no detalhe do item (`MascotesFixos`),
  empoleirados num card "De plantão" no formato dos terminais, sem voar pela página, comentando os dados dela (`componentes/mascote/analise.ts`): no item, a Glaux lê
  a previsão com a faixa de confiança, o volume e o risco, e o Muninn as medalhas, a variação e o
  histórico; no Explorar, o resultado dos filtros. "Como usar" das duas páginas, apresentado pelos
  dois e aberto só quando pedido (na landing continua abrindo sozinho na primeira visita).

- Leitura do modelo no estilo touro e urso (`lib/sinal.ts`, `componentes/SinalModelo.tsx`): cinco
  níveis tirados da previsão e da faixa de 80% (alta forte quando até o pior caso fica acima do preço
  de hoje), sem leitura com pouco volume, faixa larga demais ou item no piso de US$ 0,03 (no teste,
  99,6% das "altas fortes" eram itens no piso, que não caem mas também não pagam a taxa da Steam).
  O medidor lembra que a alta precisa passar de uns 15% para cobrir a taxa. Medidor no detalhe do item, selo nos
  cards do Explorar, falas do Muninn e da Glaux sobre a leitura e passo no "Como usar". É uma leitura
  do modelo, não recomendação de investimento.

- Vercel Web Analytics no front (`@vercel/analytics`): visitas e páginas vistas, sem cookies, no
  painel do projeto na Vercel. O `vercel.json` deixa os caminhos `/_vercel/*` fora da regra que
  manda tudo para o `index.html`.

### Alterado

- Aba Alertas no visual do resto do site: "Novo alerta" em dois terminais (busca à esquerda, o item
  escolhido numa vitrine com o formulário à direita), os alertas vigiando em cards de terminal com
  a pista até o alvo e os disparados com o item na vitrine e a medalha do movimento. O balão
  "Criar alerta" do item ganhou a faixa de título dos terminais.
- Minha lista (Acompanhar) no visual do site, que ainda era o antigo: vitrines com quem mais subiu e
  quem mais caiu desde que entrou na lista (com os chaveiros pendurados), tabela com chaveiros mini,
  barra de quanto cada item mudou desde que entrou (mesma escala para todos) e tendência de 30 dias,
  mascotes comentando a lista, modo TV e a página em inglês também.
- "Como usar" em Oportunidades, Alertas e Minha lista, que não tinham. O guia pula as partes que não
  estão na tela (sem login, por exemplo, só explica o convite para entrar).
- Chaveiros mini também nas linhas de item do "Novo alerta".
- O site inteiro em inglês: página do item (adesivos e o verso deles, gráfico, períodos, resumo,
  itens parecidos), card de previsão, legenda e dica do gráfico, botão Acompanhar, página de entrar,
  página não encontrada e textos de carregando. Uma varredura procurou texto fora do `t()` em todos
  os componentes.
- Explorar em inglês de verdade: título, filtros (jogo, categoria, preço, ordem), tabela, paginação e
  mensagens seguem o idioma escolhido. Os nomes das categorias (Caixa, Rifle, Chapéu...) passam a ser
  traduzidos em todas as páginas, não só nos chaveiros.
- Filtro por jogo no Explorar (TF2 ou CS2), com o selo de cada jogo e quantos itens ele tem; trocar
  de jogo mostra só as categorias dele. A API de itens aceita `appid`, e o filtro fica no link
  (`?jogo=cs2`).
- Chaveiros próprios do CS2, lidos do nome da skin: o tipo da arma (rifle, sniper, pistola, SMG,
  pesada, faca, luvas, além de adesivo, cápsula e caixa), o desgaste (Factory New a Battle-Scarred,
  em barras do verde ao coral) e as versões StatTrak e Souvenir. A arma é lida só antes do " | ",
  para o nome da skin não confundir (uma AK "Supernova" não vira escopeta). Valem também nos
  filtros por categoria do Explorar.
- Chaveiros nas abas Alertas e Oportunidades, como no Explorar e no item: os grandes pendem do item
  escolhido em "Novo alerta" e das vitrines do pódio; os mini ficam nos cards dos alertas e nas
  linhas do ranking. A API de oportunidades passou a mandar o `appid` do item, para o chaveiro do
  jogo sair certo quando o site tiver mais de um jogo.
- Oportunidades no visual do resto do site: cabeçalho e seletor de cenário como no Explorar,
  adesivos com os números do cenário, pódio com as três maiores margens em vitrines (o primeiro
  lugar leva a medalha "Maior margem"), o resto do ranking no estilo da lista do Explorar, selo de
  risco com medidor de três barras e os motivos ao clicar, e "Como ler o ranking" em cartões. Cada
  vitrine mostra a margem depois da taxa da Steam. Muninn e Glaux de plantão comentam o ranking
  (`analiseDasOportunidades`), e o modo TV passa pelo pódio, pelo ranking e pela explicação.
- O Terminal usa o mesmo header da landing (`componentes/Cabecalho.tsx`): alto, translúcido e fixo,
  com os mesmos botões.
- Modo TV em todas as páginas, não só na landing: no Explorar passa pelos destaques e pela lista;
  no detalhe do item, pelo item, pelos números, pelo gráfico com a previsão e pelos itens parecidos.
  Página sem seções marcadas é descida inteira, e trocar de página desliga o modo TV.
- Detalhe do item: o gráfico cresce até a altura da coluna da leitura do modelo, sem o vão que
  ficava embaixo dele, e o resumo "No período" virou uma faixa no rodapé do gráfico.
- Tutorial: ao rolar até uma parte, deixa espaço em cima para os mascotes e os balões deles (antes
  ficavam fora da tela em partes altas) e não erra a conta quando o header rolou para fora; o balão
  de explicação não cobre os mascotes de plantão.
- O balão de fala dos mascotes da landing passa para baixo deles quando ficaria atrás do header.
- `SKINOMICS_API_PROXY` no `frontend/.env.local` permite rodar o front sem Docker, apontando o
  proxy do Vite para a API publicada (`changeOrigin` ligado).
- Coletor do mercado da Steam (`app.coleta.steam`): requisições espaçadas e parada no primeiro
  HTTP 429, sem novas tentativas que estenderiam o bloqueio do IP.
- `app.coleta.historico_steam`: regrava a série diária completa de cada item ativo a partir do
  `pricehistory` (cookie em `SKINOMICS_STEAM_LOGIN_SECURE`), no mesmo formato do CSV: média do
  dia ponderada pelo volume e dias sem venda preenchidos. Confere a moeda da conta (`--moeda`)
  e aceita uma lista de itens (`--itens`), criando no catálogo os que ainda não existem e
  buscando na página de anúncios o ícone dos que estão sem imagem.
- `app.coleta.catalogo_steam`: acrescenta ao catálogo os itens populares de TF2 acima de um
  preço mínimo, pela busca do mercado, sem login.
- Lista versionada dos itens acompanhados (`app/coleta/itens_tf2.txt`) e opção `--arquivo` no
  `historico_steam`, que coleta a lista inteira sem passar pela busca do mercado.
- Log da coleta mais completo (US016): cada execução guarda quantos itens entraram no catálogo
  (`itens_novos`) e, na tabela `falha_coleta`, quais itens falharam e por quê.
- `app.coleta.execucoes`: mostra as últimas execuções, a taxa de coletas sem falha no período
  (meta de 95% do M1) e os itens que falham em mais de uma execução; `--execucao ID` lista as
  falhas de uma execução.
- `scripts/migrar_precos.py`: copia o catálogo e a série de preços do banco local para outro
  banco (ex.: o Neon de produção), preservando os IDs dos itens do destino; prévia por padrão.

### Corrigido

- Bot do Discord: o /preco que pega o banco dormindo (primeiro pedido depois de uns minutos parado) ficava "pensando…" para sempre. As chamadas ao Discord agora mandam o User-Agent que a API exige (`DiscordBot (...)`), e se editar o "pensando…" falhar a resposta vai como mensagem nova.
- O item que aparece com medalha na vitrine da landing (2º ou 3º do ranking também) chega com a mesma medalha na página dele; antes só o 1º a mantinha.
- Bot do Discord: com o banco (Neon) dormindo, o `/preco` passava de 2 s, caía na resposta adiada e
  ficava "pensando…". A cotação do dólar não segura mais a resposta (sai a guardada e atualiza em
  segundo plano) e o prazo para responder direto subiu para 2,5 s.
- O filtro por categoria do Explorar e os destaques da semana olhavam só os 100 primeiros itens da API
  (o máximo por pedido); com 574 itens, parte sumia. O novo `useCatalogo` junta todas as páginas, em
  paralelo, e é usado no Explorar, na página inicial e no mascote.
- Bot do Discord: `/preco` e `/oportunidades` ficavam "pensando…" para sempre quando a API não
  conseguia completar a resposta no Discord depois. Agora respondem direto quando a mensagem fica pronta
  em até 2 s, que é o normal; só adiam quando demora, e aí tentam de novo se o Discord pedir espera (429).
- Lista de itens e oportunidades bem mais rápidas: o último preço de cada item vinha de um
  `DISTINCT ON` que lia a tabela de preços inteira (1,5 milhão de linhas) várias vezes por pedido;
  agora é um `LATERAL` pelo índice (item_id, data). No Neon a consulta caiu de 1.317 ms para 5 ms, e as
  oportunidades de ~5,9 s para ~1,3 s.
- A coleta do histórico da Steam grava cada item assim que ele baixa. Antes ela só confirmava no fim,
  e um processo que morria no meio (PC que dormiu) perdia horas de coleta; agora o `--pendentes`
  continua de onde parou.
- A série histórica estava em BRL (moeda da conta usada na coleta), embora documentada como USD.
- `finalizada_em` das execuções de coleta guardava a hora do início da transação (`now()`), e
  toda execução aparecia com duração zero; agora é a hora real do fim.
- Coleta interrompida no meio (HTTP 429 no catálogo) ficava como sucesso; agora fica parcial.
- Coleta diária (`scripts/coleta_diaria.ps1`): a janela ficava preta até o fim, porque a saída do
  Python só ia para o log quando ele terminava. Agora cada item aparece na janela e no log na hora,
  com título e aviso para não fechar; o fim ganha uma linha "resultado:" em português simples; as
  notificações trazem o motivo da falha e avisam também quando deu certo; e o Windows não suspende
  no meio da coleta.

## [0.3.1] - 2026-11-02

### Corrigido

- Publicação dos modelos de 7, 15 e 30 dias com prévia, validação de intervalos de 80%,
  preparação dos lotes e promoção atômica; versões anteriores preservadas em caso de falha.
- Inferência pode preparar uma versão específica sem ativá-la (`--model-version`).
- Respostas da API e do proxy Vercel usam `no-store`; configurações de build explícitas.
- API informa sua versão no OpenAPI, oferece `/health/ready` para verificar o banco e
  respeita a variável `PORT` no container.
- Diagnóstico público compara proxy, modelos, datas, intervalos e rankings entre ambientes.
- Guia de deploy Vercel/Render esclarece publicação de dados e artefatos, cookies e workers.
- Teste de importação compara timestamps em UTC independentemente do fuso do PostgreSQL.
- Lint de ML usa os mesmos grupos de imports na raiz e em `ml/`; CI verifica sem alterar arquivos.

## [0.3.0] - 2026-11-01

### Adicionado

- US013 (#23): ranking de oportunidades por margem bruta positiva, com API paginada e
  página no menu do site para os horizontes de 7, 15 e 30 dias.
- Indicador de risco com motivos, baseado em liquidez, volatilidade e intervalo da previsão.
- Validação retrospectiva em amostra, com relatório local, testes de causalidade e integração.
- Estados explícitos para falta de modelo, previsões incompatíveis ou ausência de margem positiva.
- Menu Área de análise compartilhado em todas as páginas, incluindo início e login,
  com acesso a Oportunidades e retorno ao catálogo pela opção Visão geral; menu hambúrguer na landing page.
- US018 (#19): consulta de versões com `ml.registry list`, `show` e `compare`, em tabela ou JSON.
- Acerto de preço com tolerância explícita de 15% e contagem de observações nas métricas
  agregadas e por faixa, junto aos resultados dos candidatos e baselines.
- Identificação do conjunto de teste e avisos para comparações entre avaliações distintas.
- Testes de integração do cadastro automático, consulta e preservação das versões.

### Alterado

- Backend, frontend e ferramentas ML atualizados para 0.3.0; contrato OpenAPI regenerado.
- Proxy de desenvolvimento do frontend aceita `SKINOMICS_API_PROXY`, preservando a porta padrão.
- Ranking aceita dados históricos para testes, com aviso, data-base e janela originais;
  o risco usa o histórico anterior à data-base de cada previsão.
- Treinos com `--database` passam a cadastrar a versão automaticamente, sem ativá-la;
  `--no-register` permite executar experimentos locais. CSV mantém cadastro opcional.
- Falha no cadastro após o treino informa como registrar o artefato salvo sem retreinar.

## [0.2.0] - 2026-11-01

### Adicionado

- US007 (#21): seleção dos horizontes de 7, 15 e 30 dias, compartilhada pelo cartão e
  gráfico, com URL persistente e versões de modelo independentes.
- US008 (#22): intervalo nominal de 80%, calibração temporal separada, avaliação de
  cobertura e aviso “Incerteza elevada”. A faixa aparece no gráfico existente.
- Exibição simplificada da taxa de confiança nominal no cartão, com data-base, data-alvo
  e janela da média futura identificadas. Cobertura de teste permanece nos relatórios e API.
- Migração aditiva, contrato OpenAPI, testes de ML, API, gráfico e integração por horizonte.

### Alterado

- O treino mantém o modelo avaliado, sem retreino sobre calibração/teste.
- Modelos antigos mantêm previsão pontual e informam intervalo indisponível.
- A API aceita exatamente 7, 15 e 30 dias. A preparação operacional está em
  [docs/ml-integracao.md](docs/ml-integracao.md).
