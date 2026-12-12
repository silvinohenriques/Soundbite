// Configuração da app. Ver GUIA.md para saber onde obter o valor.
// Enquanto googleClientId estiver vazio, a app abre em modo de demonstração.
window.SOUNDBITE_CONFIG = {
  // Nome sugerido para a primeira banda (cada pessoa escolhe o nome da sua banda na própria app).
  bandName: "A nossa banda",

  // ID de cliente OAuth (tipo "Aplicação Web") criado na Google Cloud.
  googleClientId: "1049895800962-d4mhu4te1j9ft0g2g3s6rntpgbs6oa6l.apps.googleusercontent.com",

  // Chave da API (do mesmo projeto Google Cloud), só para os links da banda e "ouve isto", que abrem sem login.
  // Restringe-a a https://silvinohenriques.github.io/* e à Google Drive API (ver GUIA.md).
  googleApiKey: "AIzaSyBzJTJUgIn5yuHTTQ7fMPYyZo_OtkWW3ok",

  // Chave da API web do Firebase (projeto Firebase ligado ao mesmo projeto Google Cloud), para o registo de utilizadores.
  // Vazia = sem registo. Ver GUIA.md, "Abrir a app a outras bandas".
  firebaseApiKey: "AIzaSyAYKtCZ7_pujSZhcobFyNHblu_VEi6Lehw",

  // ID do projeto Firebase (Firebase > Definições do projeto > Geral > ID do projeto), para a base de dados Firestore
  // dos membros da banda e dos comentários.
  firebaseProjectId: "soundbite-283d3",

  // App key da app criada na Dropbox App Console (tipo "App folder"), para guardar bandas no Dropbox.
  // Vazio = só Google Drive. Ver GUIA.md, "Dropbox".
  dropboxAppKey: "11trmdklaryumun"
};
