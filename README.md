# sgrbj

Protótipo do Sistema de Gerenciamento e Recomendação de Bibliotecas de Jogos Digitais. É independente: não usa o backend Java. Integra com a Steam e a PlayStation e pode ser publicado na Vercel.

## Como funciona

- **No navegador (`src/`)**: telas, contas, biblioteca, backlog, recomendações, conquistas, guias e planilhas. Os dados ficam no IndexedDB de cada navegador.
- **Funções do próprio projeto (`api/` e `server/`)**: falam somente com a Steam, a Sony e o PowerPyx (ficha da platina), que não aceitam chamadas diretas do navegador. Não guardam dados; as sessões das plataformas ficam criptografadas (AES-256-GCM) em cookies `HttpOnly`.

## Executar localmente

Requer Node.js 22 ou superior.

```bash
npm install
cp .env.example .env.local   # opcional
npm run dev
```

O `npm run dev` também executa as funções de `api/`. As variáveis são opcionais em desenvolvimento.

## Publicar na Vercel

1. Envie esta pasta para um repositório e importe-o na Vercel. Se ela for uma subpasta do repositório, selecione-a em **Root Directory**.
2. Em **Settings > Environment Variables**, cadastre:

| Variável | Uso |
| --- | --- |
| `STEAM_API_KEY` | Chave gratuita criada em https://steamcommunity.com/dev/apikey |
| `SESSION_SECRET` | Texto aleatório com 32 caracteres ou mais. Veja o comando em `.env.example` |

3. Publique novamente após alterar as variáveis. Trocar o `SESSION_SECRET` desconecta as plataformas de todos, sem apagar as bibliotecas.

## Conectar as contas

**No próprio computador (`npm run dev`)**: com Chrome, Edge ou Brave instalado, o botão abre uma janela separada no site oficial da Steam ou da Sony. Depois do login, a sessão é capturada automaticamente, a janela fecha e os jogos são importados. Não é preciso ter `STEAM_API_KEY`; nesse caso, a sessão da Steam dura cerca de um dia.

**No site publicado**: um servidor remoto não consegue abrir uma janela no computador do visitante, e o navegador não deixa um site ler a sessão de outro.

- **Steam**: o botão leva ao login oficial e volta conectado, sem copiar nada. Requer `STEAM_API_KEY`, e os “Detalhes dos jogos” precisam estar públicos nas configurações de privacidade da Steam.
- **PlayStation**: a Sony não oferece login para sites de terceiros. A tela abre o login oficial e, em seguida, a página com o código da sessão (NPSSO), que o usuário copia e cola.

O conector da PlayStation usa o protocolo da comunidade (psn-api), que pode mudar sem aviso.

## Requisitos

| Requisitos | Onde |
| --- | --- |
| Cadastro, login, perfil e preferências | Tela de entrada, janela obrigatória no primeiro acesso e **Perfil e preferências** |
| Biblioteca unificada: adicionar, remover, pesquisar, filtrar e ver detalhes | **Minha biblioteca** |
| Vincular plataformas, importar, usar planilha, ver o resultado e atualizar | **Plataformas** |
| Backlog: incluir, retirar, status e prioridade | **Meu backlog** e detalhes do jogo |
| Recomendações: quantidade, critérios, ranking e nova sugestão | **Recomendações** |
| Conquistas, progresso, perdíveis e selo de 100% ou platina | **Conquistas** e detalhes do jogo |
| Guias: ficha da platina (dificuldade, tempo, troféus e perdíveis), consulta na comunidade Steam, leitura no próprio sgrbj e guias salvos | **Guias** e detalhes do jogo |

## Limites do protótipo

- A conta existe apenas no navegador em que foi criada. Limpar os dados do site apaga a biblioteca.
- Xbox e Epic Games não têm conector: use o cadastro manual ou uma planilha.
- A ficha da platina vem das páginas do PowerPyx, que permite consulta automática no `robots.txt`. Guias antigos não têm a ficha e mostram só o link. A raridade vem da Steam e da PlayStation, na sincronização das conquistas.
- Os guias vêm das páginas públicas da comunidade Steam, sem API oficial, e podem falhar se a Steam mudar o formato. Jogos que não existem na Steam ou que exigem confirmação de idade mostram apenas links para outros sites.
- As plataformas não informam quais conquistas são perdíveis. O jogador faz essa marcação.

## Testes

```bash
npm run lint
npm test               # regras e integrações, com plataformas simuladas
npm run test:browser   # fluxo completo; requer o Google Chrome
```
