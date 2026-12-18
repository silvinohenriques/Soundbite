# Soundbite na Google Play (Trusted Web Activity)

A app Android é só uma "casca" que abre https://soundbite.moondrafts.dev/ em ecrã inteiro, através do Chrome. O código continua a ser o do site: cada atualização em `main` chega também à app da loja, sem publicar versão nova.

Esta pasta tem a configuração para o [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap), a ferramenta da Google que gera o pacote Android.

- `twa-manifest.json`: configuração (pacote `dev.moondrafts.soundbite`, cores, ícones, versão).
- `assetlinks-modelo.json`: modelo do ficheiro que prova à Android que a app e o site são do mesmo dono.

**Nunca envies para o repositório a chave (`android.keystore`) nem as palavras-passe.** O site é público. Guarda a chave e as palavras-passe num sítio seguro (por exemplo num gestor de palavras-passe): sem elas não consegues publicar atualizações.

## 1. Gerar o pacote (uma vez, no computador)

1. Instala o [Node.js LTS](https://nodejs.org/).
2. Num terminal: `npm install -g @bubblewrap/cli`
3. Cria uma pasta fora do repositório (por exemplo `soundbite-android`), entra nela e corre:
   `bubblewrap init --manifest=https://soundbite.moondrafts.dev/manifest.webmanifest`
   - Na primeira vez pergunta se instala o JDK e o Android SDK: responde que sim.
   - Responde às perguntas com estes valores (os restantes, aceita o que propõe):
     - Domain: `soundbite.moondrafts.dev`
     - Application name: `Soundbite – ensaios da banda`; Short name: `Soundbite`
     - Application ID: `dev.moondrafts.soundbite`
     - Display mode: `standalone`; Notifications: **não**
     - Key store location: `./android.keystore`; Key name: `soundbite`
   - No fim, cria a chave de assinatura: escolhe e guarda as duas palavras-passe.
4. `bubblewrap build` gera `app-release-bundle.aab` (para a Play Store) e `app-release-signed.apk` (para instalar num telemóvel e testar).

Para uma atualização da casca (raro): sobe `appVersionCode` e `appVersionName` em `twa-manifest.json` (ou corre `bubblewrap update`) e volta a fazer `bubblewrap build`.

## 2. Play Console

1. Cria a app em <https://play.google.com/console> (nome Soundbite, app gratuita).
2. **Testar e lançar > Teste fechado**: cria uma faixa, adiciona os testadores (pelo menos 12 emails com conta Google) e carrega o `.aab`. Aceita a **Assinatura de apps do Google Play**.
3. **Integridade da app > Assinatura de apps**: copia a impressão digital **SHA-256** do *certificado da chave de assinatura de apps* e envia-a ao Claude.
4. O Claude põe o ficheiro `.well-known/assetlinks.json` no site com essa impressão digital (e a da tua chave de upload, que o Bubblewrap mostra em `bubblewrap fingerprint list`). Sem este ficheiro a app abre com a barra de endereço do Chrome no topo.
5. Os testadores têm de ter a app instalada durante **14 dias seguidos** antes de poderes pedir o acesso a produção.

## 3. Ficha da loja

- Ícone 512×512: `icons/icon-512.png`.
- Imagem de destaque 1024×500 (falta fazer).
- Capturas de ecrã do telemóvel (2 a 8).
- Política de privacidade: https://soundbite.moondrafts.dev/privacidade.html
- Email de suporte: soundbite-suporte@googlegroups.com
- Formulário **Segurança dos dados**: tem de bater certo com a política de privacidade (email e nome da conta Google para login; gravações ficam no Drive do utilizador; comentários e membros no Firebase).
