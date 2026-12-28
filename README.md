# Correio Elegante

App de encontros gratuito, aberto e sem servidor central. Funciona no navegador do celular (Android e iPhone) e pode ser instalado na tela inicial.

> Nome provisório. Versão 0.4.0: protótipo funcional, ainda sem auditoria de segurança. Não divulgue para o público geral antes de resolver a lista "Antes de abrir ao público".

## Como funciona

1. O celular cria uma chave secreta. Ela é a conta; não há e-mail nem telefone.
2. O perfil é assinado e publicado em mensageiros (*relays*) públicos do protocolo [Nostr](https://github.com/nostr-protocol/nips). Qualquer pessoa pode manter um. Se um cair, os outros seguem.
3. O celular baixa os perfis da região e escolhe até 7 por dia. O cálculo acontece no aparelho.
4. Um "bilhete" é gravado num endereço que só os dois envolvidos conseguem calcular, assinado por uma chave descartável. Quem recebe só o encontra se também mandar um.
5. Com bilhete dos dois lados, abre a conversa, cifrada de ponta a ponta (NIP-44).

## O que foi feito diferente

| Apps comerciais | Aqui |
|---|---|
| Fila sem fim | 7 pessoas por dia |
| Pagar para ver quem curtiu | Ninguém vê; só existe o par |
| Destaque pago, nota de popularidade | Ordem = o que você pediu + 1 surpresa por dia |
| "98% compatível" | "Atende 4 de 5 coisas que você pediu", com a lista |
| Dezenas de conversas paradas | Até 5 conversas, com botão de encerrar com gentileza |
| Perfis fantasmas | O perfil expira em 30 dias sem uso |

## A IA (roda no celular)

- **Entrevista.** A Casamenteira escolhe a próxima pergunta entre 30, pela que mais separa as pessoas disponíveis e mais muda a previsão. As perguntas vêm de um banco pronto; ela não é um chat de texto livre. Cada resposta pode ser pública ou só da IA.
- **Redes neurais** (`src/model.js`). Três redes de duas torres (2.899 parâmetros cada), em JavaScript puro. Cada uma prevê: vai curtir, a conversa vai render, vai querer rever. O encontro pesa mais do que a curtida.
- **Sinais.** Bilhetes e recusas; conversa com 5 ou mais mensagens de cada lado; motivo de não ter havido encontro; retorno depois do encontro. Tudo fica no aparelho.
- **Dois lados.** A nota combina o que a rede prevê para mim e o que o modelo coletivo prevê que a outra pessoa sentiria.
- **Exploração.** Uma das 7 pessoas do dia é uma aposta em que as redes discordam.
- **Aprendizado coletivo.** Quem aceita envia, por semana, só os pesos da rede, limitados, com ruído e sem identificação. Cada celular junta 8 ou mais com média aparada e só adota o resultado se ele não piorar as próprias previsões. Não há garantia formal de privacidade diferencial, e alguém com muitos aparelhos ainda pode tentar influenciar o modelo.
- **Fora da IA:** fotos, popularidade e texto das conversas. Filtros indispensáveis nunca são contornados.

Simulação (`npm run simula`, cerca de 8 min, 160 pessoas inventadas). Acerto ao dizer qual de duas pessoas combina mais; 0,5 é cara ou coroa:

| | Sozinho | Com a rede |
|---|---|---|
| Só o declarado | 0,584 | |
| 10 pessoas avaliadas | 0,602 | 0,632 |
| 40 pessoas avaliadas | 0,630 | 0,676 |
| 120 pessoas avaliadas | 0,689 | 0,719 |

Isso mostra que o mecanismo aprende quando existe um padrão. Não prova que pessoas reais seguem esse padrão.

## Três olhares (`src/gap.js`)

Compara o que a pessoa **diz**, o que as escolhas dela **mostram** e o que os outros **perceberam** ao vivo.

- Depois do encontro, cada um responde até 3 perguntas neutras sobre como o outro é. Nada de nota.
- A percepção vai cifrada para a própria pessoa, que só a vê somada, a partir de 3 pessoas. Só contam encontros confirmados pelos dois. Um app adulterado conseguiria ver quem disse o quê; por isso as perguntas são neutras.
- A diferença entra na IA como dúvida. O perfil público só muda se a pessoa concordar.
- A rede treina com a pessoa como ela foi no encontro (75%) e como se descreveu (25%).
- Encontro muito diferente dos outros da mesma pessoa: o app pergunta o motivo, ajusta o peso e procura o que aquela pessoa tinha de incomum.

Simulação (`npm run simula2`), com 30% de respostas que não batem com o jeito real e 70% de acerto de quem percebe: com 5 pessoas, o app acha 53% das diferenças e o retrato certo sobe de 71% para 89%; alarme falso, 1%. Padrão inventado por acaso: até 1%. Preferência forte e real é achada em 15% dos casos com 30 avaliações, 63% com 60 e 98% com 120.

### Grupos (testado, ainda não ligado)

Para quem acabou de chegar, 5 grupos flexíveis acertam 0,717 num mundo em que existem tipos de pessoas (média geral 0,632; rede coletiva 0,597). Num mundo sem tipos, perdem um pouco para a média geral (0,566 contra 0,581). Falta desenhar como formar os grupos sem expor o gosto de cada um, e eles só fazem sentido com cerca de 100 pessoas ou mais.

## Encontros

- O encontro só existe quando **os dois confirmam**, em até 7 dias. Um lado sozinho não trava o outro; negar ou ignorar não tem custo.
- Confirmado, cada um deve o próprio retorno antes de receber novas sugestões, e se destrava sozinho ao responder. Conversas, denúncia e bloqueio nunca travam.
- "Prefiro não falar sobre isso" conta como resposta, para ninguém ser obrigado a reviver algo ruim.
- Pedir ajuda, bloquear e denunciar não dependem de confirmação do outro, que não é avisado.
- "Encontramos alguém": convite aceito pelos dois recolhe os dois perfis.

## Quem começa e quem convida

Entre mulher e homem, cada mulher escolhe no perfil: "Eu começo" (padrão) ou "Pode me escrever primeiro". Se ela começa, o celular dela segura o que chegar antes e pergunta se quer ler, e o par que espera por ela não ocupa vaga dele. A escolha é pública e vale para os próximos pares. Nos demais pares, qualquer um começa.

O convite pode partir de qualquer um e já leva programa, lugar, dia e período, para ninguém ficar com o trabalho de escolher. Quem recebe aceita, pede outro lugar ou recusa. Depois de um não, quem convidou espera 7 dias ou um convite da outra pessoa.

Para todos: foto recebida só abre com um toque, aviso a alguém de confiança e denúncias de segurança no topo da lista do verificador.

## Verificação de identidade (obrigatória)

Feita fora do app, por uma empresa especializada ([Didit](https://didit.me)), com um robô nosso no meio (`robo/worker.js`).

1. O app pede ao robô uma sessão e abre a página da Didit. A pessoa mostra o documento e o rosto lá.
2. O robô pergunta à Didit se documento, prova de vida e comparação do rosto foram aprovados, e compara cada foto do perfil com o rosto.
3. Se tudo passou e a pessoa tem 18 anos ou mais, o robô assina um comprovante com idade, resumo das fotos aprovadas e uma marca do CPF que não pode ser revertida sem o segredo do robô.
4. O comprovante viaja dentro do perfil, e qualquer celular confere a assinatura. O app pede à Didit que apague a sessão.

Menor de 18: o perfil é retirado. Mesmo documento em duas contas: só a mais recente aparece. O robô não tem banco de dados e não registra dados pessoais. Trocar ou incluir fotos exige nova verificação para elas aparecerem.

**Ligar o robô** (Cloudflare Workers): crie um Worker com o conteúdo de `robo/worker.js`; cadastre os segredos `DIDIT_API_KEY`, `WORKFLOW_ID` e `SEGREDO` (aleatório, 32 caracteres ou mais) e a variável `SITE`; copie o endereço e o que aparece em `/chave` para `src/config.js`; rode `npm run build`. Na Didit, o fluxo precisa ter documento, prova de vida e comparação facial, e a retenção de dados deve ser a menor possível. Use a chave de produção: com a chave de testes, as aprovações são falsas.

**Custo** (tabela da Didit consultada em 28/12/2026): US$ 0,33 por verificação e US$ 0,05 por foto comparada. **Limite:** é preciso confiar no robô e em quem guarda o segredo dele.

`verificador.html` continua disponível para moderação (receber denúncias e retirar selos, com o código em `MODERATORS`) e para quem preferir verificar pessoalmente.

## Onde fica cada informação

| Informação | Onde fica | Quem vê | Por quanto tempo |
|---|---|---|---|
| Apelido, idade, gênero, região, respostas, frases | mensageiros públicos | qualquer pessoa | 30 dias sem uso, depois expira |
| Fotos do perfil (até 6) | mensageiros públicos | qualquer pessoa; o app só mostra as conferidas | 30 dias sem uso |
| Bilhetes e mensagens | mensageiros públicos, cifrados | só o par | 60 dias |
| Preferências, curtidas, retorno de encontros, IA | só o celular | só a pessoa | até apagar |
| Chave da conta | só o celular | só a pessoa | até apagar |
| Documento e rosto | Didit | Didit | até o app pedir a exclusão, logo após o resultado |
| CPF e nascimento | passam pelo robô, sem gravar | ninguém | segundos |

Expirar ou apagar é um pedido: um mensageiro pode não obedecer, e alguém pode ter copiado antes.

## Rodar e publicar

    npm install
    npm run build      # gera docs/ e correio-elegante.html
    npm test
    npm run test:robo  # robô de verificação, com uma Didit simulada

`test/e2e.mjs` simula dois celulares e dois mensageiros locais (requer Chromium do Playwright; aponte `CHROME` para o executável).

Para publicar de graça: copie o conteúdo de `docs/` para a raiz do repositório e, em Settings > Pages, escolha o ramo `main` e a pasta `/ (root)`. Neste repositório, os arquivos do site na raiz (`index.html`, `verificador.html`, `sw.js`, `manifest.webmanifest`) são gerados: edite `src/`, não eles. São arquivos estáticos; qualquer hospedagem serve.

Os mensageiros usados por padrão estão em `src/net.js`. Eles são de terceiros, podem sair do ar ou mudar de regra; confira a lista de vez em quando.

## Protocolo

Todos os eventos usam o tipo 30078 (NIP-78) e têm data de expiração (NIP-40).

| Evento | Assinado por | Marcas | Conteúdo |
|---|---|---|---|
| Perfil | chave da pessoa, com prova de trabalho de 14 bits (NIP-13) | `d`,`t` = `correio-elegante-v1`; `g` = geohash de 4 letras | JSON aberto |
| Bilhete | chave descartável | `d` = HMAC(chave do par, "bilhete" + autor) | cifrado |
| Foto | chave da pessoa | `d` = `correio-elegante-v1-foto-N` | imagem JPEG, aberta |
| Selo ou retirada de selo | verificador ou moderador | `d` = selo + chave da pessoa; `u` = marca do CPF | JSON aberto |
| Pedido ou denúncia | chave descartável | `p` = verificador | cifrado |
| Pesos da rede | chave descartável, com prova de trabalho | `t` = `correio-elegante-v1-modelo-m1` | JSON aberto |
| Mensagem | chave descartável | `t` = HMAC(chave do par, "conversa") | cifrado |

## Limites conhecidos

- **O perfil é público.** Gênero e quem a pessoa quer conhecer podem revelar orientação sexual, que é dado sensível na LGPD. O app avisa e pede consentimento.
- **Apagar não é garantido.** O pedido é enviado, mas um mensageiro pode ignorar ou alguém pode ter copiado.
- **O bilhete é discreto, não invisível.** Um app adulterado pode procurar bilhetes para o próprio dono sem ele ter mandado nenhum.
- **Mensageiros veem o endereço IP** e os horários de uso, embora não leiam o conteúdo.
- **Sem sigilo futuro:** quem obtiver a chave secreta lê também as mensagens antigas ainda guardadas. A chave fica no armazenamento do navegador, sem senha.
- **A verificação depende de um serviço central** (a Didit e o robô). É a única parte que não é descentralizada. Um app adulterado pode ignorar a regra do selo para si, mas não consegue aparecer nas versões normais.
- **Sem notificação com o app fechado.** É preciso abrir para receber.
- Mensageiros públicos podem mudar regras, recusar eventos ou descartar dados.

## Antes de abrir ao público

1. Testar com pessoas de confiança nos mensageiros reais e manter ao menos 2 próprios.
2. Ligar o robô de verificação, definir quem modera as denúncias e testar com CNH e carteira de identidade reais.
3. Confirmar com advogado se a verificação atende ao ECA Digital (Lei 15.211/2025) e às normas da ANPD.
4. Revisão jurídica (LGPD, Marco Civil) e canal de contato para denúncias.
5. Auditoria independente da criptografia.
6. Notificações e pacote Android (F-Droid).

## Licença

Fontes embutidas no app: Caprasimo e Figtree, sob a SIL Open Font License 1.1. Bibliotecas: nostr-tools (Unlicense) e @noble/hashes (MIT).

AGPL-3.0: qualquer um pode usar e modificar, mas quem oferecer uma versão modificada ao público precisa abrir o código também.
