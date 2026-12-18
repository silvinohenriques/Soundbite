# Soundbite: guia de configuração

A Soundbite é uma app web para ouvir e organizar as gravações dos ensaios. Nesta fase é só para ti: abres no telemóvel (iPhone ou Android), entras com a tua conta Google e podes "instalá-la" no ecrã principal, sem passar pelas lojas de apps.

## Como funciona

- **As gravações ficam no teu Google Drive**, numa pasta privada por banda (*Soundbite – Nome da banda*) que a própria app cria. Uma conta pode ter várias bandas: toca no nome da banda no topo para trocar, mudar o nome ou criar outra. Ninguém mais a vê até adicionares membros ou criares um link "ouve isto" (ver *Partilhar com a banda e com amigos*).
- **Cada ensaio é uma subpasta com a data**, por exemplo `2026-11-20 · Ensaio`. A app mostra os ensaios por mês, do mais recente para o mais antigo.
- **Entras com a tua conta Google.** A app só tem acesso à pasta que ela criou e ao que lá carregaste pela app, não ao resto do teu Drive.
- **Para ouvir, a app descarrega a gravação para o telemóvel** (com o teu login) e depois toca. Num ficheiro comprimido de 1 hora são cerca de 30 MB. As últimas 4 gravações ficam guardadas enquanto a app estiver aberta.
- **A compressão é feita no teu telemóvel** antes de enviar, por isso nada passa por outros servidores. Há quatro perfis:

| Perfil | Formato | Tamanho aproximado por hora | Para quê |
|---|---|---|---|
| Ensaio leve | MP3 mono 64 kbps | ~29 MB | Gravações de telemóvel |
| Equilibrado | MP3 estéreo 128 kbps | ~58 MB | Quase tudo |
| Estúdio | MP3 estéreo 256 kbps | ~115 MB | Gravações de estúdio |
| Original | Sem alterações | igual ao ficheiro | Quando queres o ficheiro intacto |

Se um ficheiro já for mais pequeno do que o perfil escolhido, a app envia o original.

## Como a data do ensaio é escolhida

Ao carregar, a app sugere uma data e tu podes mudá-la:
1. Se o nome do ficheiro tiver uma data (por exemplo `Recording_20261120_193012.m4a` ou `ensaio 20-11-2026.wav`), usa essa.
2. Senão, usa a data do próprio ficheiro (normalmente o dia em que foi gravado).

## Passos para pôr a app a funcionar (cerca de 20 minutos, uma vez só)

### 1. Alojamento (já feito)

A app está publicada no GitHub Pages em <https://soundbite.moondrafts.dev/>, a partir do repositório <https://github.com/silvinohenriques/soundbite>. Cada atualização do código no ramo `main` fica online em um ou dois minutos.

O endereço usa o domínio próprio `moondrafts.dev` (comprado no Cloudflare), com um subdomínio por projeto. Como está ligado:

- No repositório, o ficheiro `CNAME` tem `soundbite.moondrafts.dev`.
- No Cloudflare, **DNS > Records**: registo `CNAME` com nome `soundbite` e destino `silvinohenriques.github.io`, com o proxy **desligado** (nuvem cinzenta, "DNS only"), para o GitHub conseguir emitir o certificado HTTPS.
- No GitHub, **Settings > Pages**: *Custom domain* `soundbite.moondrafts.dev` e **Enforce HTTPS** ligado. Os domínios `.dev` só abrem em HTTPS.
- Os endereços antigos (`https://silvinohenriques.github.io/Soundbite/…`, incluindo links da banda e "ouve isto" já enviados) são redirecionados pelo GitHub para o domínio novo.
- O login guardado no telemóvel fica preso ao endereço: no domínio novo é preciso entrar outra vez uma vez, e quem instalou a app no ecrã principal deve instalá-la de novo a partir do endereço novo.

### 2. Criar o login Google na Google Cloud

1. Vai a <https://console.cloud.google.com/> com a tua conta Google e cria um projeto novo (por exemplo "Soundbite").
2. Em **APIs e serviços > Biblioteca**, procura **Google Drive API** e carrega em **Ativar**.
3. Em **APIs e serviços > Ecrã de consentimento OAuth** (ou "Google Auth Platform"):
   - Tipo de utilizador: **Externo**.
   - Nome da app: Soundbite. Email de suporte: o teu.
   - Em **Utilizadores de teste** adiciona o teu próprio email.
   - Deixa a app em modo **Teste**. Como só tu a usas, não é preciso pedir verificação à Google. Ao entrar vais ver um aviso "a Google não verificou esta app": carrega em **Continuar**.
4. Em **APIs e serviços > Credenciais > Criar credenciais > ID de cliente OAuth**:
   - Tipo: **Aplicação Web**.
   - Em **Origens JavaScript autorizadas** põe `https://soundbite.moondrafts.dev` (sem `/` no fim).
   - Copia o **ID de cliente** (termina em `.apps.googleusercontent.com`).

Já não é precisa nenhuma chave de API nem partilhar a pasta.

### 3. Preencher o `config.js`

Abre `config.js` num editor de texto e preenche:

```js
bandName: "Nome da banda",
googleClientId: "o ID de cliente OAuth"
```

Ou, mais simples, envia o ID de cliente ao Claude, que o põe na app e publica.

### 4. Primeira utilização

1. Abre https://soundbite.moondrafts.dev/ no telemóvel e carrega em **Entrar com Google**.
2. Carrega em **Criar a pasta**.
3. Carrega em **Carregar** para enviar as primeiras gravações.

Para a ter no ecrã principal:
- **iPhone:** no Safari, botão Partilhar > **Adicionar ao ecrã principal**.
- **Android:** no Chrome, menu ⋮ > **Instalar app** (ou "Adicionar ao ecrã principal").

## Dicas para carregar gravações

- **Memos de voz do iPhone:** na app Memos de voz, toca na gravação > Partilhar > **Guardar em Ficheiros**. Depois, na Soundbite, escolhe o ficheiro a partir de Ficheiros.
- **Gravações muito longas** (mais de 1h30): a compressão precisa de bastante memória e no telemóvel pode falhar. Se acontecer, faz esse envio no computador (abrindo a app no browser) ou escolhe "Original".
- Deixa o ecrã ligado enquanto envia.
- **Vários takes da mesma música:** se deres a uma gravação um nome que já existe nesse ensaio (ao carregar ou no lápis), a app sugere logo o take seguinte, por exemplo «Maré Baixa – take 3». Basta tocar no botão para o usar; também podes guardar com o nome que escreveste.

## Várias bandas

- Toca no **nome da banda no topo** para ver as tuas bandas, trocar de banda, mudar o nome da que está aberta ou criar uma nova.
- Cada banda é uma pasta principal à parte no teu Drive, com os seus ensaios, o seu **link da banda** e os seus **Apagados**. A pasta dos **Originais** é comum a todas.
- Mudar o nome da banda também muda o nome da pasta no Drive, mas o link da banda continua o mesmo.
- Quem recebe links de várias bandas vê-as todas no mesmo sítio: no modo banda, tocar no nome no topo mostra as bandas já abertas naquele telemóvel.
- Para apagar uma banda inteira, por agora, apaga a pasta dela no Google Drive.

## Abrir a app a outras bandas (uma vez só, cerca de 20 minutos)

Até aqui a app estava em modo de **Teste** na Google, que só deixa entrar os emails da lista de utilizadores de teste. Para qualquer pessoa poder entrar com a sua conta Google e criar a sua banda, há três passos.

### A. Política de privacidade (já está na app)

A política está em <https://soundbite.moondrafts.dev/privacidade.html> e tem ligação no ecrã de entrada. O email de contacto é `soundbite-suporte@googlegroups.com` (um Grupo Google, para não expor o email pessoal). É também este o email de suporte a pôr no ecrã de consentimento OAuth.

### B. Registo de utilizadores com o Firebase (gratuito)

O Firebase Authentication guarda a lista de quem entrou na app: email, data de inscrição e data do último acesso. O plano gratuito (Spark) chega bem: não precisa de cartão.

1. Vai a <https://console.firebase.google.com/> com a mesma conta Google da Google Cloud.
2. **Criar um projeto** e, no primeiro passo, escolhe **adicionar o Firebase a um projeto Google Cloud existente** (*Add Firebase to Google Cloud project*): escolhe o projeto **Soundbite** onde está o ID de cliente OAuth. É importante ser o mesmo projeto, para o Firebase aceitar o login que a app já faz.
3. Desliga o **Google Analytics** (não é preciso) e conclui.
4. No menu da esquerda: **Criação (Build) > Authentication > Começar**.
5. Separador **Método de início de sessão** > **Google** > **Ativar**. Escolhe o teu email como email de suporte e guarda.
6. Separador **Definições > Domínios autorizados** > **Adicionar domínio**: `soundbite.moondrafts.dev`.
7. Na roda dentada ao lado de *Visão geral do projeto* > **Definições do projeto** > **Geral** > em *As tuas apps* carrega no ícone **Web** (`</>`). Nome: Soundbite. **Não** ligues o Firebase Hosting. Carrega em **Registar app**.
8. Aparece um bloco de código com `apiKey: "AIza…"`. Envia esse valor ao Claude (ou põe-no em `config.js`, em `firebaseApiKey`).
9. (Recomendado) Na Google Cloud, em **APIs e serviços > Credenciais**, abre a chave *Browser key (auto created by Firebase)* e restringe-a a **Referenciadores HTTP** `https://soundbite.moondrafts.dev/*`.

**Ver quem usa:** Firebase > **Authentication > Utilizadores**. Cada linha tem o email, a data de criação (inscrição) e a do último início de sessão.

Se o registo não aparecer depois de entrares na app: em **Authentication > Método de início de sessão > Google**, abre *Configuração do SDK da Web* e cola o ID de cliente OAuth (o de `config.js`) em **Lista de IDs de cliente de projetos externos**.

### C. Publicar a app na Google (sair do modo Teste)

Na Google Cloud, projeto Soundbite, **Google Auth Platform** (ou *APIs e serviços > Ecrã de consentimento OAuth*):

1. **Marca (Branding)**:
   - Nome da app: Soundbite. Email de apoio ao utilizador: o teu.
   - Página inicial da aplicação: `https://soundbite.moondrafts.dev/`
   - Link da política de privacidade: `https://soundbite.moondrafts.dev/privacidade.html`
   - Domínios autorizados: `moondrafts.dev` (a Google só aceita o domínio principal, sem o `soundbite.`). Se a Google pedir para provar que o domínio é teu, segue a ligação para a Search Console, escolhe **Domínio** com `moondrafts.dev` e o método por registo DNS: a Search Console oferece-se para criar o registo TXT no Cloudflare sozinha.
   - **Não** carregues logótipo: isso obriga a uma verificação da Google que demora dias.
2. **Público (Audience)** > **Publicar app** > confirmar. O estado passa de *Teste* para *Em produção*.

A app só pede permissões "não sensíveis" (`drive.file` e email), por isso não precisa da verificação da Google: qualquer pessoa pode entrar logo. Pode continuar a aparecer o aviso "a Google não verificou esta app" até a marca ser verificada; basta carregar em **Continuar**.

**Limites:** a chave da API e o login da Google são gratuitos para este uso. O Firebase Authentication gratuito permite até 50 000 utilizadores ativos por mês.

## Limitações desta versão de teste

- **A sessão Google dura cerca de 1 hora.** Depois disso a app volta a pedir "Entrar com Google" (é só um toque).
- **Só aparecem as gravações carregadas pela app.** Ficheiros que metas à mão na pasta pelo Google Drive não aparecem, porque a app só tem acesso ao que ela própria criou. Isto protege o resto do teu Drive.
- Renomear ou apagar gravações faz-se no Google Drive, diretamente (botão do Drive em cada gravação).
- Sem rede não há reprodução.

## Partilhar com a banda e com amigos

Há três formas de abrir a app:

| Quem | Como entra | O que pode fazer |
|---|---|---|
| Tu (dono) | Endereço normal, com login Google | Tudo: carregar, mudar nomes, gerir membros |
| Membros da banda | Link da banda (`soundbite.moondrafts.dev/?banda=…`), com a conta Google do email que adicionaste | Ouvir, descarregar e comentar todos os ensaios. Não muda nomes, não apaga, não carrega |
| Amigos | Link "ouve isto" (`soundbite.moondrafts.dev/?ouvir=…`), sem login | Ouvir uma só gravação, numa página simples com um botão de play. Não vê comentários |

- **Membros da banda:** no topo da app, botão com as duas pessoas > escreve o email Google de cada pessoa > **Adicionar**. Depois **Enviar link da banda** (por exemplo para o grupo do WhatsApp). Cada membro abre o link, carrega em **Entrar com Google** uma vez e passa a ver todos os ensaios. Quem não estiver na lista vê "Ainda não tens acesso".
- **Remover um membro:** no mesmo ecrã, caixote ao lado do email (toca duas vezes). Deixa logo de ver a lista de ensaios e os comentários.
- **Ouve isto:** em cada gravação, botão de partilhar (a seta para cima) > **Enviar link**. O amigo vê o nome da gravação, da banda e do ensaio e um botão de play. Não vê os outros ensaios. **Desligar este link** corta o acesso.
- Se num telemóvel abriste o link da banda e queres voltar a entrar como dono, abre `soundbite.moondrafts.dev/?dono`.

**Como funciona por dentro.** A lista de membros, a lista de ensaios que eles veem e os comentários ficam no Firestore do Firebase, e as regras (`firestore.rules`) só deixam entrar o dono e os emails da lista. O som continua a vir do teu Drive. Ao adicionares o primeiro membro, a pasta da banda fica "qualquer pessoa com o link pode ver" (sem isso a app de um membro não consegue tocar as gravações), e é também partilhada com o email de cada membro, que a vê em *Partilhados comigo*. Os endereços das gravações só chegam a quem é membro. Quando removes o último membro, a pasta volta a ser privada.

Limite a ter em conta: quem foi membro e guardou o endereço direto de uma gravação (por exemplo, descarregou-a) continua com essa gravação. Remover tira o acesso à banda na app, não apaga o que a pessoa já tem.

### Chave da API (uma vez só, cerca de 3 minutos)

O link "ouve isto" funciona sem login e os membros da banda não têm acesso ao teu Drive, por isso a app precisa de uma chave da API para tocar o que está partilhado.

1. Em <https://console.cloud.google.com/>, no mesmo projeto "Soundbite", vai a **APIs e serviços > Credenciais > Criar credenciais > Chave de API**.
2. Abre a chave criada e em **Restrições da aplicação** escolhe **Sites (referenciadores HTTP)** e adiciona `https://soundbite.moondrafts.dev/*`.
3. Em **Restrições da API** escolhe **Restringir chave** e marca só **Google Drive API**. Guarda.
4. Envia a chave ao Claude, que a põe em `config.js` (`googleApiKey`) e publica.

Com estas restrições a chave só funciona a partir da app e só para ler o Drive, por isso não faz mal ficar visível no código.

## Partilhar um excerto nas redes sociais

Enquanto ouves uma gravação, toca no botão com o retângulo e as barras, à direita do leitor em baixo.

1. O excerto começa onde ias a ouvir. Ajusta o início na barra e escolhe 15, 30 ou 60 segundos. **Ouvir** toca só esse bocado.
2. Escolhe o formato: **Story 9:16** (stories do Instagram, estado do WhatsApp) ou **Quadrado 1:1** (publicação normal).
3. Opcional: **Fotografia de fundo** (da galeria ou tirada na hora). Em **Mudar os textos** podes mudar o nome da gravação, da banda, do ensaio e a data.
4. **Criar vídeo** grava o vídeo no próprio telemóvel, em tempo real: um excerto de 30 segundos demora 30 segundos. Deixa a app aberta enquanto grava. As barras do vídeo são o som verdadeiro do excerto.
5. **Partilhar** abre o menu do telemóvel para escolheres Instagram, WhatsApp, etc. **Guardar** descarrega o ficheiro.

**Só imagem** faz uma imagem parada com os mesmos textos, sem som. Funciona em qualquer telemóvel.

Funciona no modo do dono e com o link da banda. Nada é enviado para lado nenhum até carregares em Partilhar.

## Comentários num ponto da gravação

Enquanto ouves, toca no balão à direita do leitor. A gravação pára no ponto em que estás e escreves o comentário, que fica marcado nesse segundo (por exemplo "1:35 · Inês · este refrão fica assim"). Na lista, tocar no tempo põe a gravação a tocar a partir daí. Os comentários aparecem também como pontos na barra do leitor, num balão por cima do leitor quando a música passa por eles, e com um contador ao lado de cada gravação.

- **Quem comenta:** tu e os membros da banda, cada um com a sua conta Google. O nome que aparece é pedido uma vez (vem preenchido com o nome da conta).
- **Apagar:** cada pessoa apaga os seus; tu (dono) apagas qualquer um.
- Os comentários ficam ligados ao ficheiro do Drive, por isso continuam lá se mudares o nome, passares a gravação para outro ensaio ou a comprimires.

## Banda e comentários: preparar o Firebase (uma vez só, cerca de 5 minutos)

Os membros e os comentários precisam de uma base de dados Cloud Firestore no mesmo projeto Firebase do registo de utilizadores. O plano gratuito chega bem (50 000 leituras e 20 000 escritas por dia).

1. <https://console.firebase.google.com/> > projeto **Soundbite** > **Compilação > Firestore Database** > **Criar base de dados**. Localização `eur3 (europe-west)` (não se pode mudar depois), **modo de produção** > **Criar**.
2. Separador **Regras**: apaga o que lá está, cola o conteúdo do ficheiro `firestore.rules` deste repositório e carrega em **Publicar**.
3. **Authentication > Método de início de sessão**: confirma que o **Google** está ligado (já estava, para o registo). O **Anónimo** não é preciso: se o ligaste, desliga-o.
4. Se restringiste a chave *Browser key (auto created by Firebase)* a uma lista de APIs, junta **Cloud Firestore API** à lista.
5. Em `config.js`, `firebaseProjectId` tem de ser o **ID do projeto** Firebase (Definições do projeto > Geral; aqui é `soundbite-283d3`), não o número.
6. Abre a app como dono uma vez: ela regista a banda e a lista de ensaios no Firestore. Depois adiciona os membros.

Até isto estar feito, a app diz que falta preparar o Firebase e o resto funciona como antes. Atenção: o link da banda antigo (sem login) deixa de funcionar com esta versão; os membros passam a entrar com a conta Google.

## Dropbox: guardar uma banda no Dropbox em vez do Google Drive

Cada banda escolhe onde ficam as gravações: no **Google Drive** (como até aqui) ou no **Dropbox** de quem a cria. A escolha aparece ao criar a banda (primeira banda ou "Nova banda" no menu do nome da banda). A conta continua a ser a Google: o login, os membros e os comentários não mudam.

Como fica no Dropbox:
- A app usa uma "App folder": só vê a pasta `Apps/<nome da app>` do Dropbox, como o `drive.file` no Drive.
- Lá dentro há uma pasta por banda, uma subpasta `AAAA-MM-DD · Nome` por ensaio, e as pastas `Apagados` e `Originais`.
- Cada banda tem um ficheiro `.soundbite.json` com a duração, a qualidade e os links de cada gravação (o Dropbox não guarda propriedades nos ficheiros). Não o apagues.
- Os membros ouvem pelo link partilhado de cada gravação, criado quando adicionas o primeiro membro (e para gravações novas, a partir daí). Remover o último membro desliga todos os links.
- "Ouve isto" usa o mesmo link. "Desligar este link" cria um link novo para os membros e o antigo deixa de funcionar.
- Comprimir substitui o ficheiro no mesmo sítio (o link mantém-se). As versões antigas ficam no histórico do Dropbox, que não conta para o espaço ocupado.

### Criar a app na Dropbox App Console (uma vez só, cerca de 5 minutos)

1. Vai a <https://www.dropbox.com/developers/apps> e entra com a tua conta Dropbox. Carrega em **Create app**.
2. **Choose an API**: *Scoped access*. **Choose the type of access**: *App folder*. **Name your app**: por exemplo `Soundbite` (se estiver ocupado, `Soundbite Moondrafts`). É o nome da pasta em `Apps/`.
3. No separador **Permissions**, marca: `account_info.read`, `files.metadata.write`, `files.metadata.read`, `files.content.write`, `files.content.read`, `sharing.write`, `sharing.read`. Carrega em **Submit** no fundo da página.
4. No separador **Settings**:
   - **OAuth 2 > Redirect URIs**: junta `https://soundbite.moondrafts.dev/` (com a barra no fim) e carrega em **Add**.
   - **Allow public clients (Implicit Grant & PKCE)**: *Allow*.
   - Copia o **App key** (o App secret não é preciso nem deve ir para a app).
5. Cola o App key em `config.js`, em `dropboxAppKey`.

Enquanto a app estiver em *Development*, só a tua conta Dropbox se consegue ligar. Para outras pessoas: **Settings > Development users > Enable additional users** (até 500). Quando 50 contas se ligarem, a Dropbox dá duas semanas para pedir a aprovação para produção (**Apply for production**); sem isso, contas novas deixam de se conseguir ligar.

## Plano Banda (plano pago)

O essencial é grátis com **1 banda tua** por conta. Ser membro das bandas de outros não tem limite. **Mais bandas na mesma conta** é do plano Banda (os avisos de gravação nova e a cópia de segurança noutro serviço aparecem como "brevemente"). Quem já tinha mais de uma banda continua a usá-las todas; só não cria novas.

**Partir em clips** (plano Banda): no lápis de uma gravação, "Partir…" abre a forma de onda da gravação inteira. Toca para ouvir a partir de um sítio, carrega em **Cortar aqui** onde começa cada música ou take (ou **Sugerir cortes**, que procura as pausas pelo volume), dá nome a cada clip e desmarca o que não interessa (conversa entre takes). Os clips ficam no mesmo ensaio; a gravação inteira só vai para os Apagados se marcares essa opção. Tudo é feito no telemóvel: o som não é enviado para nenhum serviço. Gravações MP3 (as comprimidas pela app) são cortadas sem voltar a comprimir; as outras são comprimidas em MP3 no aparelho. No modo de demonstração experimenta-se sem plano.

O pagamento ainda não está ligado. Por agora o botão do plano junta a pessoa a uma lista de espera.

- **Regras**: depois desta versão, volta a colar `firestore.rules` em Firebase > Firestore Database > Regras e carrega em **Publicar**. Sem isso, as bandas novas não ficam registadas (sem membros nem comentários).
- **Dar o plano a alguém** (por exemplo, a ti): Firebase > Authentication > Utilizadores, copia o **UID** da conta. Depois Firestore Database > **Iniciar coleção** `plans`, ID do documento = esse UID, campo `plan` (string) = `banda`. Opcional: campo `until` (timestamp) com a data em que acaba. A app só lê este documento; ninguém o consegue escrever a partir da app.
- **Lista de espera**: Firestore Database > coleção `waitlist` (um documento por pessoa, com o email e a data).
- O limite é verificado na app e também nas regras: cada banda registada entra em `owners/<UID>`, e as regras só deixam ter mais de uma com o plano Banda.

## Ficheiros

- `index.html`, `styles.css`, `app.js`: a app.
- `dropbox.js`: a ligação ao Dropbox (login e pedidos à API).
- `config.js`: as tuas definições.
- `privacidade.html`: a política de privacidade.
- `firestore.rules`: as regras de segurança dos comentários, para colar no Firebase.
- `encoder-worker.js` e `vendor/lame.min.js`: compressão para MP3 (lamejs, licença LGPL, ver `vendor/LAMEJS-LICENSE.txt`).
- `sw.js`, `manifest.webmanifest`, `icons/`: o que permite instalar a app no ecrã principal.
- `tools/build-demo.py`: gera a versão de demonstração num único ficheiro (não é preciso para a app real).
