# Soundbite: guia de configuração

A Soundbite é uma app web para ouvir e organizar as gravações dos ensaios. Nesta fase é só para ti: abres no telemóvel (iPhone ou Android), entras com a tua conta Google e podes "instalá-la" no ecrã principal, sem passar pelas lojas de apps.

## Como funciona

- **As gravações ficam no teu Google Drive**, numa pasta privada por banda (*Soundbite – Nome da banda*) que a própria app cria. Uma conta pode ter várias bandas: toca no nome da banda no topo para trocar, mudar o nome ou criar outra. Ninguém mais a vê até criares um link de partilha (ver *Partilhar com a banda e com amigos*).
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

A app está publicada no GitHub Pages em <https://silvinohenriques.github.io/Soundbite/>, a partir do repositório <https://github.com/silvinohenriques/soundbite>. Cada atualização do código no ramo `main` fica online em um ou dois minutos.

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
   - Em **Origens JavaScript autorizadas** põe `https://silvinohenriques.github.io` (sem `/Soundbite` no fim).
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

1. Abre https://silvinohenriques.github.io/Soundbite/ no telemóvel e carrega em **Entrar com Google**.
2. Carrega em **Criar a pasta**.
3. Carrega em **Carregar** para enviar as primeiras gravações.

Para a ter no ecrã principal:
- **iPhone:** no Safari, botão Partilhar > **Adicionar ao ecrã principal**.
- **Android:** no Chrome, menu ⋮ > **Instalar app** (ou "Adicionar ao ecrã principal").

## Dicas para carregar gravações

- **Memos de voz do iPhone:** na app Memos de voz, toca na gravação > Partilhar > **Guardar em Ficheiros**. Depois, na Soundbite, escolhe o ficheiro a partir de Ficheiros.
- **Gravações muito longas** (mais de 1h30): a compressão precisa de bastante memória e no telemóvel pode falhar. Se acontecer, faz esse envio no computador (abrindo a app no browser) ou escolhe "Original".
- Deixa o ecrã ligado enquanto envia.

## Várias bandas

- Toca no **nome da banda no topo** para ver as tuas bandas, trocar de banda, mudar o nome da que está aberta ou criar uma nova.
- Cada banda é uma pasta principal à parte no teu Drive, com os seus ensaios, o seu **link da banda** e os seus **Apagados**. A pasta dos **Originais** é comum a todas.
- Mudar o nome da banda também muda o nome da pasta no Drive, mas o link da banda continua o mesmo.
- Quem recebe links de várias bandas vê-as todas no mesmo sítio: no modo banda, tocar no nome no topo mostra as bandas já abertas naquele telemóvel.
- Para apagar uma banda inteira, por agora, apaga a pasta dela no Google Drive.

## Abrir a app a outras bandas (uma vez só, cerca de 20 minutos)

Até aqui a app estava em modo de **Teste** na Google, que só deixa entrar os emails da lista de utilizadores de teste. Para qualquer pessoa poder entrar com a sua conta Google e criar a sua banda, há três passos.

### A. Política de privacidade (já está na app)

A política está em <https://silvinohenriques.github.io/Soundbite/privacidade.html> e tem ligação no ecrã de entrada. O email de contacto é provisório (`soundbite@example.org`): tem de ser trocado por um email real antes do lançamento nas lojas.

### B. Registo de utilizadores com o Firebase (gratuito)

O Firebase Authentication guarda a lista de quem entrou na app: email, data de inscrição e data do último acesso. O plano gratuito (Spark) chega bem: não precisa de cartão.

1. Vai a <https://console.firebase.google.com/> com a mesma conta Google da Google Cloud.
2. **Criar um projeto** e, no primeiro passo, escolhe **adicionar o Firebase a um projeto Google Cloud existente** (*Add Firebase to Google Cloud project*): escolhe o projeto **Soundbite** onde está o ID de cliente OAuth. É importante ser o mesmo projeto, para o Firebase aceitar o login que a app já faz.
3. Desliga o **Google Analytics** (não é preciso) e conclui.
4. No menu da esquerda: **Criação (Build) > Authentication > Começar**.
5. Separador **Método de início de sessão** > **Google** > **Ativar**. Escolhe o teu email como email de suporte e guarda.
6. Separador **Definições > Domínios autorizados** > **Adicionar domínio**: `silvinohenriques.github.io`.
7. Na roda dentada ao lado de *Visão geral do projeto* > **Definições do projeto** > **Geral** > em *As tuas apps* carrega no ícone **Web** (`</>`). Nome: Soundbite. **Não** ligues o Firebase Hosting. Carrega em **Registar app**.
8. Aparece um bloco de código com `apiKey: "AIza…"`. Envia esse valor ao Claude (ou põe-no em `config.js`, em `firebaseApiKey`).
9. (Recomendado) Na Google Cloud, em **APIs e serviços > Credenciais**, abre a chave *Browser key (auto created by Firebase)* e restringe-a a **Referenciadores HTTP** `https://silvinohenriques.github.io/*`.

**Ver quem usa:** Firebase > **Authentication > Utilizadores**. Cada linha tem o email, a data de criação (inscrição) e a do último início de sessão.

Se o registo não aparecer depois de entrares na app: em **Authentication > Método de início de sessão > Google**, abre *Configuração do SDK da Web* e cola o ID de cliente OAuth (o de `config.js`) em **Lista de IDs de cliente de projetos externos**.

### C. Publicar a app na Google (sair do modo Teste)

Na Google Cloud, projeto Soundbite, **Google Auth Platform** (ou *APIs e serviços > Ecrã de consentimento OAuth*):

1. **Marca (Branding)**:
   - Nome da app: Soundbite. Email de apoio ao utilizador: o teu.
   - Página inicial da aplicação: `https://silvinohenriques.github.io/Soundbite/`
   - Link da política de privacidade: `https://silvinohenriques.github.io/Soundbite/privacidade.html`
   - Domínios autorizados: `silvinohenriques.github.io`. Se a Google pedir para provar que o domínio é teu, segue a ligação para a Search Console, escolhe **Prefixo do URL** com `https://silvinohenriques.github.io/` e o método **Ficheiro HTML**: envia esse ficheiro ao Claude para o pôr no repositório.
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
| Tu (dono) | Endereço normal, com login Google | Tudo: carregar, mudar nomes, partilhar |
| A banda | Link da banda (`…/Soundbite/?banda=…`), sem login | Ouvir e descarregar todos os ensaios. Não muda nomes, não apaga, não carrega |
| Amigos | Link "ouve isto" (`…/Soundbite/?ouvir=…`), sem login | Ouvir uma só gravação, numa página simples com um botão de play |

**Quem garante as permissões é o próprio Google Drive**: a app partilha a pasta (ou a gravação) como *qualquer pessoa com o link pode ver*. Com esse papel de leitor o Drive recusa qualquer alteração ou upload, mesmo que alguém tente fora da app.

- **Link da banda:** no topo da app, botão com as duas pessoas > **Criar link da banda** > **Enviar link** (abre a partilha do telemóvel, por exemplo para o grupo do WhatsApp). Quem abrir o link fica com a app em modo "só para ouvir"; pode adicioná-la ao ecrã principal como tu.
- **Ouve isto:** em cada gravação, botão de partilhar (a seta para cima) > **Enviar link**. O amigo vê o nome da gravação, da banda e do ensaio e um botão de play (sem link para o Google Drive). Não vê os outros ensaios.
- **Desligar:** no mesmo sítio há **Desligar o link**. Quem tinha o link deixa de conseguir ouvir. Enquanto o link da banda estiver ligado, todas as gravações continuam acessíveis a quem o tiver.
- **Quem tem o link consegue ouvir.** Se o link da banda for parar às mãos erradas, desliga-o. Atenção: voltar a ligá-lo dá o mesmo link de antes.
- Se num telemóvel abriste o link da banda e queres voltar a entrar como dono, abre `…/Soundbite/?dono`.

### Chave da API (uma vez só, cerca de 3 minutos)

Os links da banda e "ouve isto" funcionam sem login, por isso a app precisa de uma chave da API para ler o que está partilhado. Sem a chave, o link "ouve isto" abre o Google Drive em vez da página da app, e o link da banda ainda não funciona.

1. Em <https://console.cloud.google.com/>, no mesmo projeto "Soundbite", vai a **APIs e serviços > Credenciais > Criar credenciais > Chave de API**.
2. Abre a chave criada e em **Restrições da aplicação** escolhe **Sites (referenciadores HTTP)** e adiciona `https://silvinohenriques.github.io/*`.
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

- **Quem pode comentar:** tu e quem tem o **link da banda**. Quem ouve pelo link da banda não precisa de conta: escreve o nome uma vez e o telemóvel lembra-se. Os amigos do link **"ouve isto"** não veem nem escrevem comentários.
- **Apagar:** cada pessoa apaga os seus; tu (dono) apagas qualquer um.
- **Onde ficam:** no Cloud Firestore do Firebase (o mesmo projeto do registo de utilizadores), não no Drive, porque quem tem o link da banda não pode escrever no teu Drive. Os comentários ficam ligados ao ficheiro do Drive, por isso continuam lá se mudares o nome, passares a gravação para outro ensaio ou a comprimires.

### Ligar os comentários (uma vez só, cerca de 5 minutos)

1. <https://console.firebase.google.com/> > projeto **Soundbite** > **Compilação > Firestore Database** > **Criar base de dados**. Escolhe a localização `eur3 (europe-west)` (ou outra na Europa) e o **modo de produção**. Carrega em **Criar**.
2. No separador **Regras**, apaga o que lá está, cola o conteúdo do ficheiro `firestore.rules` deste repositório e carrega em **Publicar**.
3. **Authentication > Método de início de sessão > Adicionar novo fornecedor > Anónimo** > ligar > **Guardar**. É isto que deixa a banda comentar sem conta. Em *Utilizadores* vão aparecer linhas "(anónimo)": é uma por telemóvel da banda que já comentou.
4. Se restringiste a chave *Browser key (auto created by Firebase)* a APIs específicas, junta **Cloud Firestore API** à lista.

Até isto estar feito, a app mostra "Os comentários ainda não estão ligados" e tudo o resto funciona como antes. O plano gratuito chega bem (50 000 leituras e 20 000 escritas por dia).

## Ficheiros

- `index.html`, `styles.css`, `app.js`: a app.
- `config.js`: as tuas definições.
- `privacidade.html`: a política de privacidade.
- `firestore.rules`: as regras de segurança dos comentários, para colar no Firebase.
- `encoder-worker.js` e `vendor/lame.min.js`: compressão para MP3 (lamejs, licença LGPL, ver `vendor/LAMEJS-LICENSE.txt`).
- `sw.js`, `manifest.webmanifest`, `icons/`: o que permite instalar a app no ecrã principal.
- `tools/build-demo.py`: gera a versão de demonstração num único ficheiro (não é preciso para a app real).
