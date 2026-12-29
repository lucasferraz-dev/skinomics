# Bot do Discord

O bot responde comandos no Discord com os dados do Skinomics:

| Comando | Em português | O que faz |
|---|---|---|
| `/price item` | `/preco item` | Preço, ≈ R$, variação, faixa da previsão de 7 dias e a resposta para "compro agora ou espero?", com uma fala do Muninn ou da Glaux. Autocompleta o nome do item. |
| `/opportunities` | `/oportunidades` | As 5 melhores margens previstas para 7 dias após a taxa da Steam, só do TF2. |
| `/help` | `/ajuda` | Explica os comandos (só quem pediu vê). |

O idioma segue o Discord de quem usou o comando: português para pt-BR, inglês para o resto.

## Como funciona

Não há processo do bot rodando: o Discord chama a própria API em
`https://skinomics-api.onrender.com/discord/interactions` (rota em `backend/app/api/discord.py`).
Cada chamada vem assinada e a API confere a assinatura com a chave pública do app; sem ela, recusa.

O Discord exige resposta em até 3 segundos. O `/preco` e o `/oportunidades` respondem direto quando a
mensagem fica pronta em até 2 s, que é o normal. Se demorar (o banco acordando, por exemplo), respondem
"pensando…" e completam a mensagem depois, chamando o Discord; se essa chamada falhar, a mensagem fica
"pensando…" e o motivo aparece no log do Render ("Discord recusou completar a resposta").

A conta do "compro ou espero" fica em `backend/app/servicos/decisao.py` e é a mesma do site
(`frontend/src/lib/decisao.ts`). **Mudou uma, mude a outra.**

## Configurar (uma vez)

1. Entre em <https://discord.com/developers/applications> e clique em **New Application**. Nome:
   `Skinomics`. Na aba **General Information**, coloque o ícone e a descrição, e copie:
   - **Application ID**
   - **Public Key**
2. Na aba **Bot**, clique em **Reset Token** e copie o token. Ele só aparece uma vez.
3. Na aba **Installation**, marque **User Install** e **Guild Install**, e em **Install Link** escolha
   **Discord Provided Link**. Nos dois tipos, o escopo é só `applications.commands`.
4. No `backend/.env` (fora do git), acrescente:

   ```
   SKINOMICS_DISCORD_APPLICATION_ID=...
   SKINOMICS_DISCORD_PUBLIC_KEY=...
   SKINOMICS_DISCORD_BOT_TOKEN=...
   ```

5. No painel do **Render**, serviço `skinomics-api` → **Environment**, crie só
   `SKINOMICS_DISCORD_PUBLIC_KEY` com a Public Key. O token **não** vai para o Render: só serve para
   registrar os comandos, que roda no seu PC.
6. Depois que o Render publicar, volte ao Discord, aba **General Information**, e cole em
   **Interactions Endpoint URL**:

   ```
   https://skinomics-api.onrender.com/discord/interactions
   ```

   Ao salvar, o Discord manda um teste assinado. Se der erro, a chave pública no Render está errada ou o
   deploy ainda não terminou.
7. Registre os comandos, dentro de `backend/`:

   ```
   uv run python -m app.discord.comandos
   ```

   Ele imprime os dois links para adicionar o bot: na conta e num servidor. Rode de novo sempre que mudar algum comando em
   `app/discord/comandos.py`.

## Divulgar

O passo 7 imprime um link para cada jeito de instalar. O da conta também está no site, no bloco
"Compro agora ou espero?" do detalhe do item.

- **No servidor:** quem administra um servidor de CS adiciona, e todo mundo de lá pode usar.
- **Na conta:** a pessoa instala para si e usa o `/preco` em qualquer conversa, até em DM com amigos.
  Cada resposta mostra o Skinomics para quem estiver na conversa.
