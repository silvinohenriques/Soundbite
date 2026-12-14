/* Soundbite: gravações de ensaio guardadas no Google Drive (ou, por banda, no Dropbox: ver "Dropbox"), organizadas por data.
   Três modos:
   - Dono (endereço normal): entra com Google e pode carregar, mudar nomes e partilhar.
   - Banda (?banda=<id da pasta>): cada membro entra com a sua conta Google (só nome e email, sem acesso ao Drive dele)
     e, se o dono o adicionou à banda, ouve, descarrega e comenta. Ver "Firebase: membros da banda" mais abaixo.
   - Ouve isto (?ouvir=<id do ficheiro>): página simples com uma só gravação, para amigos.
   O som das gravações (banda e "ouve isto") é lido do Drive com a chave da API (googleApiKey em config.js).
   - Permissão drive.file: a app só vê e mexe no que ela própria criou (a pasta "Soundbite – Ensaios").
   - A compressão é feita no próprio aparelho (MP3 com lamejs), antes de enviar. */
(() => {
  'use strict';

  const CFG = window.SOUNDBITE_CONFIG || {};
  const params = new URLSearchParams(location.search);
  const store = {
    get(k) { try { return localStorage.getItem('sb.' + k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem('sb.' + k) : localStorage.setItem('sb.' + k, v); } catch (e) { /* sem armazenamento */ } }
  };

  // ?dono volta ao modo do dono num telemóvel onde se abriu um link da banda.
  if (params.has('dono')) store.set('bandFolder', null);
  if (params.get('banda')) store.set('bandFolder', params.get('banda'));
  const LISTEN_ID = params.get('ouvir') || '';
  const BAND_FOLDER = LISTEN_ID ? '' : (params.get('banda') || store.get('bandFolder') || '');
  const MODE = LISTEN_ID ? 'listen' : BAND_FOLDER ? 'band' : 'owner';
  const READONLY = MODE !== 'owner';
  const DEMO = !!window.SOUNDBITE_FORCE_DEMO || params.has('demo') || (!READONLY && !CFG.googleClientId);
  // Várias bandas: cada banda é uma pasta principal no Drive (appProperties soundbite=root, bandName=<nome>).
  // folderId é a banda que está aberta. A lista fica em cache no telemóvel para o seletor abrir logo.
  const readJSON = (k, d) => { try { return JSON.parse(store.get(k) || 'null') || d; } catch (e) { return d; } };
  let folderId = READONLY ? BAND_FOLDER : DEMO ? 'demo-1' : (store.get('folderId') || '');
  let bands = DEMO && !READONLY ? [{ id: 'demo-1', name: CFG.bandName || 'A nossa banda' }] : readJSON('bands', []);
  // No modo banda guarda os links da banda já abertos neste telemóvel, para trocar entre eles.
  let bandLinks = readJSON('bandLinks', []);
  if (MODE === 'band' && !bandLinks.some((b) => b.id === BAND_FOLDER)) { bandLinks.unshift({ id: BAND_FOLDER, name: '' }); store.set('bandLinks', JSON.stringify(bandLinks)); }
  const DEFAULT_BAND = CFG.bandName || 'A minha banda';
  function bandName() {
    if (MODE === 'listen') return store.get('bandNamePublic') || 'Soundbite';
    const list = READONLY ? bandLinks : bands;
    const b = list.find((x) => x.id === folderId);
    if (b && b.name) return b.name;
    if (READONLY) return store.get('bandNamePublic') || 'Soundbite';
    return folderId ? (store.get('bandName') || DEFAULT_BAND) : 'Soundbite';
  }
  function rememberBandName(id, name) {
    if (!name) return;
    if (READONLY) {
      store.set('bandNamePublic', name);
      const b = bandLinks.find((x) => x.id === id);
      if (b && b.name !== name) { b.name = name; store.set('bandLinks', JSON.stringify(bandLinks)); }
      return;
    }
    const b = bands.find((x) => x.id === id);
    if (b) b.name = name; else bands.push({ id, name });
    if (!DEMO) store.set('bands', JSON.stringify(bands));
  }
  // Endereço base da app, para montar os links de partilha.
  const APP_URL = location.origin + location.pathname.replace(/index\.html$/, '');
  const bandLink = (id) => `${APP_URL}?banda=${encodeURIComponent(id)}`;
  const listenLink = (id) => `${APP_URL}?ouvir=${encodeURIComponent(id)}`;

  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const FOLDER = 'application/vnd.google-apps.folder';
  const AUDIO_EXT = /\.(m4a|mp3|wav|aac|flac|ogg|oga|opus|aif|aiff|caf|webm|mp4|3gp|amr|wma)$/i;

  // Perfis de compressão. MB por hora = kbps × 0,45.
  const PROFILES = {
    leve:     { label: 'Ensaio leve', desc: 'Mono, 64 kbps. Gravações de telemóvel.', channels: 1, kbps: 64 },
    normal:   { label: 'Equilibrado', desc: 'Estéreo, 128 kbps. Bom para quase tudo.', channels: 2, kbps: 128 },
    estudio:  { label: 'Estúdio', desc: 'Estéreo, 256 kbps. Quase igual ao original.', channels: 2, kbps: 256 },
    original: { label: 'Original', desc: 'Envia o ficheiro tal como está.', channels: 0, kbps: 0 }
  };

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtDur = (s) => {
    if (!isFinite(s) || s == null) return '';
    s = Math.round(s);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
  };
  const fmtDurLong = (s) => {
    s = Math.round(s || 0);
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    return h ? `${h} h ${pad(m)} min` : `${m} min`;
  };
  const nf1 = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 });
  const fmtSize = (b) => {
    if (b == null || isNaN(b)) return '';
    b = Number(b);
    return b >= 1e9 ? nf1.format(b / 1e9) + ' GB' : b >= 1e6 ? nf1.format(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' kB';
  };
  const parseLocalDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const dfWeek = new Intl.DateTimeFormat('pt-PT', { weekday: 'short' });
  const dfLong = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const dfMonth = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' });
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const stripExt = (n) => n.replace(/\.[a-z0-9]{2,5}$/i, '');

  // Tenta encontrar uma data no nome: 2026-11-20, 20261120, 20-11-2026, 20.11.2026
  function dateFromName(name) {
    let m = name.match(/(20\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})/);
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
    m = name.match(/(\d{1,2})[-_.](\d{1,2})[-_.](20\d{2})/);
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return null;
  }
  const isAudio = (f) => f.mimeType !== FOLDER && ((f.mimeType || '').startsWith('audio/') || AUDIO_EXT.test(f.name));

  // ---------- Estado ----------
  // needLogin: falta entrar com Google; noFolder: ainda não existe a pasta de ensaios.
  const demoBands = {}; // modo demo: ensaios de cada banda, em memória
  const S = { view: store.get('view') === 'songs' ? 'songs' : 'reh', openSongs: new Set(), rehearsals: [], open: new Set(), loading: true, current: null, needLogin: false, noFolder: false };

  // ---------- Google Drive ----------
  async function driveError(res) {
    let msg = `Erro ${res.status}`;
    try { const j = await res.json(); msg = j.error && j.error.message || msg; } catch (e) { /* sem corpo */ }
    const err = new Error(msg); err.status = res.status; return err;
  }

  // Sem login (banda e "ouve isto") o Drive é lido com a chave da API: só funciona para o que está partilhado por link.
  function needKey() {
    if (!CFG.googleApiKey) { const e = new Error('Este link ainda não está pronto: falta a chave da API em config.js (ver GUIA.md).'); e.noKey = true; throw e; }
    return CFG.googleApiKey;
  }
  async function driveGet(path, query) {
    const u = new URL(API + path);
    Object.entries(query || {}).forEach(([k, v]) => u.searchParams.set(k, v));
    const headers = {};
    if (READONLY) u.searchParams.set('key', needKey()); else headers.Authorization = 'Bearer ' + await token();
    const res = await fetch(u, { headers });
    if (!res.ok) throw await driveError(res);
    return res.json();
  }

  // Procura a pasta da app no Drive (útil se a app foi aberta noutro browser ou se os dados do browser foram apagados).
  // Lê do Drive todas as bandas desta conta (todas as pastas principais criadas pela app) e escolhe a que estava aberta.
  async function findRootFolder() {
    if (DEMO) return folderId;
    const r = await driveGet('/files', { q: `mimeType = '${FOLDER}' and appProperties has { key='soundbite' and value='root' } and trashed = false`,
      fields: 'files(id,name,createdTime,appProperties)', orderBy: 'createdTime', pageSize: '100' });
    const prev = bands;
    bands = r.files.map((f) => ({ id: f.id, name: (f.appProperties && f.appProperties.bandName) || (prev.find((b) => b.id === f.id) || {}).name || (r.files.length === 1 && store.get('bandName')) || DEFAULT_BAND }));
    // Bandas guardadas no Dropbox (se estiver ligado). Se o Dropbox falhar, ficam as que já se conheciam.
    if (DBX_ON && DBX.connected()) {
      let dbxList = null;
      try { dbxList = await dbxListBands(); } catch (e) { console.warn('Soundbite: Dropbox', e); }
      (dbxList || prev.filter((b) => isDbx(b.id))).forEach((b) => {
        const old = prev.find((x) => x.id === b.id);
        bands.push(Object.assign({}, b, old && old.name ? { name: old.name } : {}));
      });
    } else prev.filter((b) => isDbx(b.id)).forEach((b) => bands.push(b));
    bands.sort((a, b) => a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' }));
    store.set('bands', JSON.stringify(bands));
    // Pastas antigas (de antes de haver várias bandas) podem não ter o nome guardado no Drive: guarda-o agora, uma vez.
    r.files.filter((f) => !(f.appProperties && f.appProperties.bandName)).forEach((f) => {
      const name = bands.find((b) => b.id === f.id).name;
      driveUpdate(f.id, { appProperties: { bandName: name }, properties: { bandName: name } }).catch(() => {});
    });
    if (!bands.some((b) => b.id === folderId)) folderId = bands[0] ? bands[0].id : '';
    store.set('folderId', folderId || null);
    if (folderId) store.set('bandName', bandName());
    return folderId;
  }

  async function listChildren(parentIds) {
    const out = [];
    for (let i = 0; i < parentIds.length; i += 30) {
      const ids = parentIds.slice(i, i + 30);
      let pageToken = '';
      do {
        const q = { q: `(${ids.map((id) => `'${id}' in parents`).join(' or ')}) and trashed = false`,
          fields: 'nextPageToken, files(id,name,mimeType,size,createdTime,parents,appProperties,properties,webViewLink)',
          pageSize: '1000', orderBy: 'name' };
        if (pageToken) q.pageToken = pageToken;
        const r = await driveGet('/files', q);
        out.push(...r.files);
        pageToken = r.nextPageToken;
      } while (pageToken);
    }
    return out;
  }

  function toTrack(f) {
    const ap = Object.assign({}, f.properties, f.appProperties);
    return { id: f.id, name: stripExt(f.name), file: f.name, size: f.size ? Number(f.size) : null,
      duration: ap.duration ? Number(ap.duration) : null, profile: ap.profile || null, mime: f.mimeType,
      hash: ap.hash || null, originalSize: ap.originalSize ? Number(ap.originalSize) : null,
      link: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` };
  }

  // ---------- Lista de ensaios para os membros da banda ----------
  // Os membros não conseguem listar a pasta do Drive do dono, por isso a app do dono guarda a lista de ensaios e
  // gravações no Firestore (bands/<id>/private/index, só o dono e os membros a leem) sempre que a lista carrega.
  // Versões antigas guardavam-na num ficheiro público soundbite-indice.json na pasta: esse vai para o lixo do Drive.
  let indexId = '';
  let bandPublic = null; // null = ainda não se sabe
  function indexData() {
    return { v: 1, bandName: bandName(), rehearsals: S.rehearsals.map((r) => ({ id: r.id, date: r.date, title: r.title, loose: !!r.loose,
      tracks: r.tracks.map((t) => ({ id: t.id, name: t.name, file: t.file, size: t.size, duration: t.duration, profile: t.profile, mime: t.mime, link: t.link, ...(t.url ? { url: t.url } : {}) })) })) };
  }
  async function syncIndex(force) {
    if (DEMO || READONLY || !folderId || !hasToken() || !FB_KEY) return;
    const fid = folderId; // se entretanto se trocar de banda, para aqui
    try {
      await claimBand(fid);
      if (fid !== folderId) return;
      // Dropbox: com membros, cada gravação precisa do seu link (as novas, ou as que vieram de fora da app).
      if (dbxBand(fid) && dbxMeta[fid] && dbxMeta[fid].shared && S.rehearsals.some((r) => r.tracks.some((t) => !t.url))) await dbxShareBand(true);
      if (fid !== folderId) return;
      const body = JSON.stringify(indexData());
      if (force || store.get('fsIndex.' + fid) !== body) { await writeBandIndex(fid, body); store.set('fsIndex.' + fid, body); }
      if (indexId) {
        const old = indexId; indexId = '';
        await driveUpdate(old, { trashed: true }).catch(() => {});
        await driveUpdate(fid, { properties: { index: null } }).catch(() => {});
      }
    } catch (e) { /* tenta outra vez da próxima vez que a lista carregar */ }
  }

  async function loadFromDrive() {
    const top = await listChildren([folderId]);
    const idx = top.find((f) => f.appProperties && f.appProperties.soundbite === 'index');
    if (idx) indexId = idx.id;
    const folders = top.filter((f) => f.mimeType === FOLDER);
    const loose = top.filter(isAudio);
    const inner = folders.length ? await listChildren(folders.map((f) => f.id)) : [];
    const list = folders.map((f) => {
      const date = dateFromName(f.name) || f.createdTime.slice(0, 10);
      const title = f.name.replace(/^\s*\d{4}-\d{2}-\d{2}\s*[·\-–—:|]*\s*/, '').trim() || 'Ensaio';
      const tracks = inner.filter((x) => x.parents && x.parents.includes(f.id) && isAudio(x)).map(toTrack);
      return { id: f.id, date, title, tracks };
    }).filter((r) => r.tracks.length);
    // Ficheiros soltos na pasta principal: agrupados pela data no nome (ou pela data em que foram carregados).
    const byDate = {};
    loose.forEach((f) => {
      const d = (f.appProperties && f.appProperties.recorded) || dateFromName(f.name) || f.createdTime.slice(0, 10);
      (byDate[d] = byDate[d] || []).push(toTrack(f));
    });
    Object.entries(byDate).forEach(([date, tracks]) => list.push({ id: 'loose-' + date, date, title: 'Gravações soltas', tracks, loose: true }));
    return list;
  }

  // Login Google (só para carregar ficheiros)
  let gisPromise = null, accessToken = null, tokenExp = 0, tokenClient = null, userEmail = store.get('email') || '';
  function loadGis() {
    if (!gisPromise) gisPromise = new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { gisPromise = null; rej(new Error('Não foi possível carregar o login da Google. Verifica a ligação à internet.')); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }
  const hasToken = () => accessToken && Date.now() < tokenExp - 60000;
  // A sessão (válida ~1 hora) fica guardada neste aparelho para sobreviver a um recarregar da app.
  function saveSession() { store.set('session', accessToken ? JSON.stringify({ t: accessToken, exp: tokenExp }) : null); }
  function clearSession() { accessToken = null; tokenExp = 0; saveSession(); }
  try { const ss = JSON.parse(store.get('session') || 'null'); if (ss && ss.exp > Date.now() + 60000) { accessToken = ss.t; tokenExp = ss.exp; } } catch (e) { /* ignora */ }
  // Tem de ser chamado diretamente num clique (senão o browser bloqueia a janela de login).
  function signIn() {
    return new Promise((res, rej) => {
      if (!(window.google && google.accounts && google.accounts.oauth2)) return rej(new Error('O login da Google ainda está a carregar. Tenta outra vez dentro de um segundo.'));
      if (!CFG.googleClientId) return rej(new Error('Falta o ID de cliente OAuth em config.js (ver GUIA.md).'));
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId,
        scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
        callback: async (r) => {
          if (r.error) return rej(new Error('Login cancelado ou recusado.'));
          accessToken = r.access_token; tokenExp = Date.now() + Number(r.expires_in || 3600) * 1000; saveSession();
          store.set('loggedOut', null);
          try {
            const me = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } }).then((x) => x.json());
            userEmail = me.email || ''; store.set('email', userEmail);
          } catch (e) { /* opcional */ }
          registerUser(accessToken);
          res(accessToken);
        },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'A janela de login foi fechada.' : 'Não foi possível entrar com Google.'))
      });
      // Depois de terminar sessão pergunta qual conta usar, para se poder entrar com outra.
      const pick = store.get('loggedOut') === '1';
      tokenClient.requestAccessToken(pick ? { prompt: 'select_account' } : { prompt: '', login_hint: userEmail || undefined });
    });
  }
  // Registo de utilizadores: entra no Firebase Authentication com o mesmo login Google. O Firebase guarda só o email,
  // a data de inscrição e a do último acesso, e o dono da app vê a lista na consola do Firebase. Não guarda gravações.
  // Uma vez por dia e por conta, em segundo plano; se falhar, a app funciona na mesma.
  async function registerUser(at) {
    if (DEMO || !CFG.firebaseApiKey || !at) return;
    const k = 'registered.' + (userEmail || 'conta');
    if (store.get(k) === todayISO()) return;
    try {
      const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=' + encodeURIComponent(CFG.firebaseApiKey), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postBody: 'access_token=' + encodeURIComponent(at) + '&providerId=google.com', requestUri: location.origin, returnSecureToken: true })
      });
      if (res.ok) { store.set(k, todayISO()); saveFb(fbFrom(await res.json(), { email: userEmail })); } else console.warn('Soundbite: registo no Firebase falhou', res.status, await res.text().catch(() => ''));
    } catch (e) { console.warn('Soundbite: registo no Firebase falhou', e); }
  }
  async function token() {
    if (hasToken()) return accessToken;
    const e = new Error('A sessão Google terminou. Carrega em “Entrar com Google” outra vez.'); e.status = 401; throw e;
  }

  async function drivePost(path, body) {
    const res = await fetch(API + path, { method: 'POST', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw await driveError(res);
    return res.json();
  }

  async function driveUpdate(id, body, query) {
    const q = new URLSearchParams(Object.assign({ fields: 'id,name,parents' }, query || {}));
    const res = await fetch(`${API}/files/${encodeURIComponent(id)}?${q}`, { method: 'PATCH',
      headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw await driveError(res);
    return res.json();
  }
  async function createRootFolder(name) {
    const f = await drivePost('/files?fields=id', { name: `Soundbite – ${name}`, mimeType: FOLDER,
      appProperties: { soundbite: 'root', bandName: name }, properties: { bandName: name }, description: `Gravações de ensaio de ${name} (criado pela app Soundbite).` });
    return f.id;
  }

  async function ensureRehearsalFolder(date, title) {
    const name = `${date} · ${title}`;
    const existing = S.rehearsals.find((r) => !r.loose && r.date === date && r.title.toLowerCase() === title.toLowerCase());
    if (existing) return existing.id;
    if (dbxBand()) return dbxEnsureRehearsal(date, title);
    const f = await drivePost('/files?fields=id', { name, mimeType: FOLDER, parents: [folderId] });
    return f.id;
  }

  function xhrPut(url, blob, onProgress) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open('PUT', url);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => (x.status >= 200 && x.status < 300) ? res(JSON.parse(x.responseText || '{}')) : rej(new Error(`O envio falhou (erro ${x.status}).`));
      x.onerror = () => rej(new Error('O envio falhou. Verifica a ligação à internet.'));
      x.send(blob);
    });
  }

  async function uploadToDrive(blob, name, parentId, appProperties, onProgress) {
    const meta = { name, parents: [parentId], appProperties };
    const init = await fetch(`${UPLOAD}?uploadType=resumable&fields=id,name,size,parents,appProperties,webViewLink`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': blob.type || 'application/octet-stream' },
      body: JSON.stringify(meta)
    });
    if (!init.ok) throw await driveError(init);
    const loc = init.headers.get('Location');
    if (!loc) throw new Error('O Google Drive não devolveu o endereço de envio.');
    return xhrPut(loc, blob, onProgress);
  }

  // ---------- Dropbox ----------
  // Cada banda escolhe onde guarda as gravações: no Google Drive (como até aqui) ou no Dropbox de quem a cria.
  // A conta continua a ser a Google (login, membros, comentários no Firebase); o Dropbox é só o armazenamento.
  // No Dropbox a app usa uma "App folder" (Apps/<nome da app>): cada banda é uma pasta lá dentro, com uma subpasta
  // "AAAA-MM-DD · Nome" por ensaio, como no Drive. Pastas especiais: "Apagados" e "Originais".
  // O Dropbox não guarda propriedades nos ficheiros, por isso cada banda tem um ficheiro .soundbite.json com o nome da
  // banda e, por gravação (id do Dropbox, que não muda ao mudar o nome ou de pasta): duração, qualidade, tamanho do
  // original, impressão digital, link partilhado e, se foi apagada, de onde saiu.
  // Os membros ouvem pelo link partilhado de cada gravação (público mas impossível de adivinhar, como o "qualquer
  // pessoa com o link" do Drive). Os links só existem enquanto a banda tem membros (ou para um "ouve isto").
  // Os ids das bandas do Dropbox começam por "dbx-" (o id da pasta sem o "id:"); os das gravações por "id:".
  const DBX = window.SoundbiteDropbox ? window.SoundbiteDropbox(CFG.dropboxAppKey || '', store, APP_URL) : { enabled: false, connected: () => false, email: () => '' };
  const DBX_ON = !!DBX.enabled && !DEMO && !READONLY;
  const isDbx = (id) => typeof id === 'string' && (id.startsWith('dbx-') || id.startsWith('id:'));
  const dbxBand = (id = folderId) => isDbx(id);
  const where = (id = folderId) => isDbx(id) ? 'Dropbox' : 'Drive';
  const dbxFolderId = (band) => 'id:' + band.slice(4);
  const dbxBandId = (fid) => 'dbx-' + fid.replace(/^id:/, '');
  const DBX_DEL = '/Apagados', DBX_ORIG = '/Originais', DBX_META = '.soundbite.json';
  const dbxReserved = (n) => ['apagados', 'originais'].includes(n.toLowerCase());
  const dbxSafe = (s) => (s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim() || 'Banda';
  const dbxPath = {}; // id → caminho no Dropbox (bandas, ensaios e gravações), preenchido ao listar
  const dbxMeta = {}; // banda → conteúdo do .soundbite.json
  function dbxNeed() {
    if (!DBX.enabled) throw new Error('O Dropbox ainda não está configurado nesta app (falta dropboxAppKey em config.js).');
    if (!DBX.connected()) { const e = new Error('Esta banda está no Dropbox. Abre o menu da banda (o nome no topo) e carrega em “Ligar Dropbox”.'); e.dbxAuth = true; throw e; }
  }
  async function dbxBandPath(band = folderId) {
    const fid = dbxFolderId(band);
    if (dbxPath[fid]) return dbxPath[fid];
    const b = bands.find((x) => x.id === band);
    if (b && b.path) return (dbxPath[fid] = b.path);
    dbxNeed();
    const m = await DBX.meta(fid);
    if (!m) { const e = new Error('A pasta desta banda já não existe no Dropbox.'); e.dbx = true; throw e; }
    return (dbxPath[fid] = m.path_display);
  }
  async function dbxListBands() {
    const out = (await DBX.list('', false)).filter((f) => f['.tag'] === 'folder' && !dbxReserved(f.name));
    return out.map((f) => { dbxPath[f.id] = f.path_display; return { id: dbxBandId(f.id), name: f.name, path: f.path_display, dbx: true }; });
  }
  async function dbxLoadMeta(band = folderId) {
    const m = await DBX.readJSON(`${await dbxBandPath(band)}/${DBX_META}`);
    dbxMeta[band] = Object.assign({ v: 1, bandName: '', shared: false, files: {} }, m || {});
    if (!dbxMeta[band].files) dbxMeta[band].files = {};
    return dbxMeta[band];
  }
  async function dbxSaveMeta(band = folderId) {
    const m = dbxMeta[band] || await dbxLoadMeta(band);
    await DBX.writeJSON(`${await dbxBandPath(band)}/${DBX_META}`, m);
  }
  const dbxFile = (id, band = folderId) => ((dbxMeta[band] || {}).files || {})[id] || {};
  async function dbxSetFile(id, patch, band = folderId) {
    const m = dbxMeta[band] || await dbxLoadMeta(band);
    const f = Object.assign({}, m.files[id], patch);
    Object.keys(f).forEach((k) => { if (f[k] == null || f[k] === '') delete f[k]; });
    m.files[id] = f;
    await dbxSaveMeta(band);
  }
  async function dbxCreateBand(name) {
    dbxNeed();
    const f = await DBX.mkdir('/' + dbxSafe(name), true);
    dbxPath[f.id] = f.path_display;
    const id = dbxBandId(f.id);
    dbxMeta[id] = { v: 1, bandName: name, shared: false, files: {} };
    await dbxSaveMeta(id);
    const b = bands.find((x) => x.id === id);
    if (b) Object.assign(b, { path: f.path_display, dbx: true }); else bands.push({ id, name, path: f.path_display, dbx: true });
    return id;
  }
  function dbxTrack(f, meta) {
    const ap = meta || {};
    return { id: f.id, name: stripExt(f.name), file: f.name, size: f.size != null ? Number(f.size) : null, path: f.path_display,
      duration: ap.duration ? Number(ap.duration) : null, profile: ap.profile || null, mime: dbxMime(f.name),
      hash: ap.hash || null, originalSize: ap.originalSize ? Number(ap.originalSize) : null,
      url: ap.url || '', link: ap.url || '', dbx: true };
  }
  function dbxMime(name) {
    const ext = ((name || '').match(/\.([a-z0-9]{2,5})$/i) || [, ''])[1].toLowerCase();
    return { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf', '3gp': 'audio/3gpp', amr: 'audio/amr' }[ext] || 'audio/mpeg';
  }
  async function loadFromDropbox() {
    dbxNeed();
    const band = folderId;
    const root = await dbxBandPath(band);
    const meta = await dbxLoadMeta(band);
    if (meta.bandName) rememberBandName(band, meta.bandName);
    const all = await DBX.list(root, true);
    const lower = root.toLowerCase();
    const folders = all.filter((f) => f['.tag'] === 'folder' && f.path_lower.slice(0, f.path_lower.lastIndexOf('/')) === lower);
    const files = all.filter((f) => f['.tag'] === 'file' && f.name !== DBX_META && AUDIO_EXT.test(f.name));
    all.forEach((f) => { dbxPath[f.id] = f.path_display; });
    const parentOf = (f) => f.path_lower.slice(0, f.path_lower.lastIndexOf('/'));
    const list = folders.map((f) => {
      const date = dateFromName(f.name) || todayISO();
      const title = f.name.replace(/^\s*\d{4}-\d{2}-\d{2}\s*[·\-–—:|]*\s*/, '').trim() || 'Ensaio';
      const tracks = files.filter((x) => parentOf(x) === f.path_lower).map((x) => dbxTrack(x, meta.files[x.id]));
      return { id: f.id, date, title, tracks, path: f.path_display };
    }).filter((r) => r.tracks.length);
    const byDate = {};
    files.filter((f) => parentOf(f) === lower).forEach((f) => {
      const d = (meta.files[f.id] || {}).recorded || dateFromName(f.name) || (f.client_modified || f.server_modified || '').slice(0, 10) || todayISO();
      (byDate[d] = byDate[d] || []).push(dbxTrack(f, meta.files[f.id]));
    });
    Object.entries(byDate).forEach(([date, tracks]) => list.push({ id: 'loose-' + date, date, title: 'Gravações soltas', tracks, loose: true, path: root }));
    list.forEach((r) => r.tracks.sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true })));
    return list;
  }
  async function dbxEnsureRehearsal(date, title) {
    const existing = S.rehearsals.find((r) => !r.loose && r.date === date && r.title.toLowerCase() === title.toLowerCase());
    if (existing) return existing.id;
    const f = await DBX.mkdir(`${await dbxBandPath()}/${dbxSafe(`${date} · ${title}`)}`, false);
    dbxPath[f.id] = f.path_display;
    return f.id;
  }
  // Caminho da pasta de um ensaio (ou da banda, para as gravações soltas).
  async function dbxParentPath(r) { return r.loose ? dbxBandPath() : (r.path || dbxPath[r.id] || (await DBX.meta(r.id)).path_display); }
  async function dbxUpload(blob, name, parentId, props, onProgress) {
    const parent = parentId.startsWith('dbx-') ? await dbxBandPath(parentId) : dbxPath[parentId] || (await DBX.meta(parentId)).path_display;
    const f = await DBX.upload(blob, `${parent}/${name}`, 'add', onProgress);
    dbxPath[f.id] = f.path_display;
    await dbxSetFile(f.id, props);
    // Se a banda já tem membros, a gravação nova precisa do seu link para eles a ouvirem.
    if (dbxMeta[folderId] && dbxMeta[folderId].shared) await dbxLinkFor(f.id).catch(() => {});
    return f;
  }
  async function dbxLinkFor(id) {
    const cur = dbxFile(id).url;
    if (cur) return cur;
    const url = await DBX.link(id);
    await dbxSetFile(id, { url });
    return url;
  }
  async function dbxUnlinkFor(id) {
    const cur = dbxFile(id).url;
    if (!cur) return;
    await DBX.unlink(cur);
    await dbxSetFile(id, { url: null });
  }
  // Link da banda (membros): liga ou desliga os links de todas as gravações da banda.
  async function dbxShareBand(on) {
    const m = dbxMeta[folderId] || await dbxLoadMeta();
    const ids = S.rehearsals.flatMap((r) => r.tracks.map((t) => t.id)).filter(isDbx);
    if (on) {
      m.shared = true;
      for (const id of ids) if (!m.files[id] || !m.files[id].url) { const url = await DBX.link(id); m.files[id] = Object.assign({}, m.files[id], { url }); }
    } else {
      m.shared = false;
      for (const id of Object.keys(m.files)) if (m.files[id].url) { await DBX.unlink(m.files[id].url).catch(() => {}); delete m.files[id].url; }
    }
    await dbxSaveMeta();
    S.rehearsals.forEach((r) => r.tracks.forEach((t) => { if (t.dbx) { t.url = t.link = (m.files[t.id] || {}).url || ''; } }));
  }

  // ---------- Demonstração ----------
  function demoData() {
    const base = new Date(); base.setHours(12, 0, 0, 0);
    const back = (days) => { const d = new Date(base); d.setDate(d.getDate() - days); return todayISO(d); };
    let n = 0;
    const t = (name, duration, profile, size) => ({ id: 'demo' + (n++), name, duration, profile, size, demo: true });
    return [
      { id: 'r1', date: back(4), title: 'Ensaio', tracks: [t('Aquecimento + afinação', 412, 'leve', 3.3e6), t('Tema novo – ideia do refrão', 268, 'leve', 2.1e6), t('Cais do Sodré (versão lenta)', 331, 'leve', 2.6e6), t('Jam final', 905, 'leve', 7.2e6)] },
      { id: 'r2', date: back(11), title: 'Estúdio – pré-produção', tracks: [t('Cais do Sodré – take 3', 238, 'estudio', 7.6e6), t('Maré Baixa – take 1', 254, 'estudio', 8.1e6), t('Maré Baixa – take 2 (boa)', 249, 'estudio', 8.0e6)] },
      { id: 'r3', date: back(18), title: 'Ensaio', tracks: [t('Ensaio completo', 5420, 'leve', 43.4e6), t('Ideia de baixo do Rui', 96, 'normal', 1.5e6)] },
      { id: 'r4', date: back(39), title: 'Concerto no Musicbox', tracks: [t('Concerto – set completo', 3110, 'normal', 49.8e6)] }
    ];
  }

  let demoLoopUrl = null;
  async function demoLoop() {
    if (demoLoopUrl) return demoLoopUrl;
    const sr = 22050, secs = 16;
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(1, sr * secs, sr);
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 293.7]];
    chords.forEach((ch, i) => {
      for (let rep = 0; rep < 2; rep++) {
        const t0 = (i * 2 + rep) * 2;
        ch.forEach((f) => {
          const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
          const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.12, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.01, t0 + 1.9);
          o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + 2);
        });
        for (let b = 0; b < 4; b++) {
          const tb = t0 + b * 0.5;
          const k = ctx.createOscillator(); k.frequency.setValueAtTime(120, tb); k.frequency.exponentialRampToValueAtTime(40, tb + 0.15);
          const kg = ctx.createGain(); kg.gain.setValueAtTime(0.5, tb); kg.gain.exponentialRampToValueAtTime(0.001, tb + 0.2);
          k.connect(kg).connect(ctx.destination); k.start(tb); k.stop(tb + 0.25);
        }
      }
    });
    const buf = await new Promise((res, rej) => { const p = ctx.startRendering(); if (p && p.then) p.then(res, rej); else ctx.oncomplete = (e) => res(e.renderedBuffer); });
    demoLoopUrl = URL.createObjectURL(wavBlob([buf.getChannelData(0)], sr));
    return demoLoopUrl;
  }

  function wavBlob(chs, sr) {
    const n = chs[0].length, nc = chs.length, bytes = n * nc * 2;
    const v = new DataView(new ArrayBuffer(44 + bytes));
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true);
    v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, bytes, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const s = Math.max(-1, Math.min(1, chs[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Blob([v], { type: 'audio/wav' });
  }

  // ---------- Lista ----------
  let loadSeq = 0;
  async function load() {
    const seq = ++loadSeq; // ao trocar de banda a meio, só conta o último carregamento
    S.loading = true; render();
    showError('');
    try {
      if (DEMO) S.rehearsals = demoBands[folderId] || (demoBands[folderId] = folderId === 'demo-1' ? demoData() : []);
      else if (READONLY) {
        S.denied = false;
        if (!fb) { S.needLogin = true; S.rehearsals = []; }
        else { S.needLogin = false; S.rehearsals = await loadMemberBand(folderId); }
      }
      else if (!hasToken()) { S.needLogin = true; S.rehearsals = []; }
      else {
        S.needLogin = false;
        await findRootFolder();
        S.noFolder = !folderId;
        const list = !folderId ? [] : dbxBand() ? await loadFromDropbox() : await loadFromDrive();
        if (seq !== loadSeq) return;
        S.rehearsals = list;
        syncIndex();
        refreshTrashInfo();
      }
      S.rehearsals.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
      if (!S.open.size && S.rehearsals[0]) S.open.add(S.rehearsals[0].id);
    } catch (e) {
      if (seq !== loadSeq) return;
      if (READONLY && e.needLogin) { S.needLogin = true; S.rehearsals = []; }
      else if (READONLY && (e.status === 403 || e.status === 404)) { S.denied = true; S.rehearsals = []; }
      else if (e.status === 401 && !READONLY) { clearSession(); S.needLogin = true; S.rehearsals = []; }
      else showError(e.message);
    }
    S.loading = false; render();
    if (seq === loadSeq && !S.needLogin && !S.noFolder && !S.denied) loadComments();
  }

  function showError(msg) { const el = $('#error'); el.textContent = msg; el.hidden = !msg; }

  const shortDate = (iso) => parseLocalDate(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
  function trackRow(r, t, song) {
    const cur = S.current && S.current.track.id;
    return `<li class="track${cur === t.id ? ' playing' : ''}">
                <button class="t-play" data-play="${esc(r.id)}|${esc(t.id)}${song ? '|' + esc(song) : ''}" aria-label="${cur === t.id && !audio.paused ? 'Pausa' : 'Tocar'} ${esc(t.name)}"><svg><use href="#i-${cur === t.id && !audio.paused ? 'pause' : 'play'}"/></svg></button>
                <div class="t-main"><span class="t-name">${song ? esc(`${shortDate(r.date)} · ${r.title}`) : esc(t.name)}</span>
                  <span class="t-meta">${song ? `<span>${esc(t.name)}</span>` : ''}${t.duration ? `<span class="num">${fmtDur(t.duration)}</span>` : ''}${t.size ? `<span class="num">${fmtSize(t.size)}</span>` : ''}${t.profile && PROFILES[t.profile] ? `<span class="badge ${t.profile}">${esc(PROFILES[t.profile].label)}</span>` : ''}${t.saved ? `<span class="badge">${esc(t.saved)}</span>` : ''}${cmCount(r, t)}</span></div>
                ${READONLY ? '' : `<button class="icon-btn t-share" data-share="${esc(r.id)}|${esc(t.id)}" title="Enviar a um amigo (ouve isto)" aria-label="Enviar ${esc(t.name)} a um amigo"><svg><use href="#i-share"/></svg></button>
                <button class="icon-btn t-edit" data-rename="${esc(r.id)}|${esc(t.id)}" title="Editar (nome, ensaio, apagar)" aria-label="Editar ${esc(t.name)}"><svg><use href="#i-edit"/></svg></button>`}
                ${t.link ? (() => { const dx = isDbx(t.id), w = dx ? 'Dropbox' : 'Google Drive', href = dx && READONLY ? window.SoundbiteDropbox.download(t.link) : t.link;
                  return `<a class="icon-btn t-open" href="${esc(href)}" target="_blank" rel="noopener" title="${READONLY ? (dx ? 'Descarregar' : 'Descarregar ou abrir no Google Drive') : 'Abrir no ' + w}" aria-label="Abrir ${esc(t.name)} no ${w}"><svg><use href="#i-drive"/></svg></a>`; })() : ''}
              </li>`;
  }

  function cmCount(r, t) {
    const n = CM.list.filter((c) => c.trackId === t.id).length;
    return n ? `<button type="button" class="cm-count" data-comments="${esc(r.id)}|${esc(t.id)}" aria-label="${n} ${n === 1 ? 'comentário' : 'comentários'}"><svg aria-hidden="true"><use href="#i-comment"/></svg>${n}</button>` : '';
  }

  // ---------- Músicas: a mesma música em ensaios diferentes ----------
  // Junta gravações com o mesmo nome, ignorando maiúsculas, acentos, "(take 2)", "v2", números no fim, etc.
  function songLabel(name) {
    return name.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ')
      .replace(/[\s\-–—_·,:]*\b(take|tk|versao|versão|v|ver|parte|pt)\s*\.?\s*\d*\s*$/i, '')
      .replace(/[\s\-–—_·#,:]*\d+\s*$/, '')
      .replace(/\s+/g, ' ').trim() || name.trim();
  }
  function songKey(name) {
    return songLabel(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function songGroups() {
    const map = new Map();
    S.rehearsals.forEach((r) => r.tracks.forEach((t) => {
      const k = songKey(t.name); if (!k) return;
      if (!map.has(k)) map.set(k, { key: k, items: [] });
      map.get(k).items.push({ r, t });
    }));
    const list = [...map.values()];
    list.forEach((g) => {
      g.items.sort((a, b) => b.r.date.localeCompare(a.r.date) || a.t.name.localeCompare(b.t.name, 'pt', { numeric: true }));
      g.label = songLabel(g.items[0].t.name); // nome da versão mais recente
    });
    return list.sort((a, b) => a.label.localeCompare(b.label, 'pt', { sensitivity: 'base', numeric: true }));
  }
  function renderSongs(list) {
    list.innerHTML = `<section class="month">${songGroups().map((g) => {
      const open = S.openSongs.has(g.key);
      const n = g.items.length;
      const rehs = new Set(g.items.map((x) => x.r.id)).size;
      return `<article class="reh song${open ? ' open' : ''}">
        <button class="reh-head" data-song-toggle="${esc(g.key)}" aria-expanded="${open}">
          <span class="note"><svg><use href="#i-note"/></svg></span>
          <span class="reh-text"><strong>${esc(g.label)}</strong><span class="muted">${n} ${n === 1 ? 'gravação' : 'gravações'}${rehs > 1 ? ` em ${rehs} ensaios` : ''} · última a ${esc(shortDate(g.items[0].r.date))}</span></span>
          <svg class="chev"><use href="#i-chev"/></svg>
        </button>
        ${open ? `<ol class="tracks">${g.items.map(({ r, t }) => trackRow(r, t, g.key)).join('')}</ol>` : ''}
      </article>`;
    }).join('')}</section>`;
  }

  function render() {
    $('#band-name').textContent = bandName();
    document.title = bandName() === 'Soundbite' ? 'Soundbite' : bandName() + ' · Soundbite';
    $('#demo-banner').hidden = !DEMO;
    $('#btn-upload').hidden = READONLY || (!DEMO && (S.needLogin || S.noFolder));
    $('#btn-share').hidden = READONLY || (!DEMO && (S.needLogin || S.noFolder));
    $('#band-btn').disabled = !DEMO && !READONLY && S.needLogin; // com sessão abre sempre (nem que seja só para terminar sessão)
    $('#band-btn').title = READONLY ? 'Trocar de banda' : 'Trocar de banda ou mudar o nome';
    document.querySelectorAll('.where').forEach((el) => { el.textContent = where(); });
    renderTrashLink();
    const list = $('#list');
    $('#tabs').hidden = true;

    const total = S.rehearsals.reduce((a, r) => a + r.tracks.length, 0);
    $('#summary').textContent = S.loading ? 'A carregar…' : (!DEMO && S.needLogin) ? 'Sem sessão iniciada' : S.denied ? 'Sem acesso' : `${S.rehearsals.length} ${S.rehearsals.length === 1 ? 'ensaio' : 'ensaios'} · ${total} ${total === 1 ? 'gravação' : 'gravações'}`;

    gate(!DEMO && !(S.loading && !S.rehearsals.length) && (S.needLogin || (READONLY && S.denied)));
    if (S.loading && !S.rehearsals.length) { list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>'; return; }
    if (READONLY && !DEMO && (S.needLogin || S.denied)) { list.innerHTML = gateInvite(); return; }
    if (!DEMO && S.needLogin) { list.innerHTML = S.driveInfo ? gateDrive() : gateEntry(); return; }
    if (!DEMO && S.noFolder) {
      list.innerHTML = `<div class="empty"><h2>Ainda não tens nenhuma banda</h2><p>A app cria no teu Drive uma pasta privada para os ensaios da banda. Mais tarde podes juntar outras bandas.</p><p><button class="btn primary" data-action="create">Criar a primeira banda</button></p></div>`;
      return;
    }
    if (!S.rehearsals.length) {
      list.innerHTML = READONLY ? `<div class="empty"><h2>${$('#error').hidden ? 'Ainda não há gravações' : 'Sem gravações para mostrar'}</h2></div>`
        : `<div class="empty"><h2>Ainda não há gravações</h2><p>Carrega as primeiras com o botão <strong>Carregar</strong>.</p></div>`;
      return;
    }

    $('#tabs').hidden = false;
    document.querySelectorAll('#tabs [data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === S.view)));
    if (S.view === 'songs') { renderSongs(list); return; }

    const months = [];
    S.rehearsals.forEach((r) => {
      const key = r.date.slice(0, 7);
      let m = months[months.length - 1];
      if (!m || m.key !== key) months.push(m = { key, items: [] });
      m.items.push(r);
    });
    list.innerHTML = months.map((m) => `
      <section class="month">
        <h2>${esc(cap(dfMonth.format(parseLocalDate(m.key + '-01'))))}</h2>
        ${m.items.map((r) => {
          const d = parseLocalDate(r.date);
          const open = S.open.has(r.id);
          const dur = r.tracks.reduce((a, t) => a + (t.duration || 0), 0);
          const meta = [`${r.tracks.length} ${r.tracks.length === 1 ? 'gravação' : 'gravações'}`];
          if (dur) meta.push(fmtDurLong(dur));
          return `<article class="reh${open ? ' open' : ''}" data-reh="${esc(r.id)}">
            <button class="reh-head" data-toggle="${esc(r.id)}" aria-expanded="${open}">
              <span class="cal"><b>${d.getDate()}</b><small>${esc(dfWeek.format(d).replace('.', ''))}</small></span>
              <span class="reh-text"><strong>${esc(r.title)}</strong><span class="muted">${esc(cap(dfLong.format(d)))} · ${meta.join(' · ')}</span></span>
              <svg class="chev"><use href="#i-chev"/></svg>
            </button>
            ${open ? `<ol class="tracks">${r.tracks.map((t) => trackRow(r, t)).join('')}</ol>` : ''}
          </article>`;
        }).join('')}
      </section>`).join('');
  }

  // ---------- Leitor ----------
  const audio = new Audio();
  audio.preload = 'metadata';

  async function play(rehId, trackId, queue) {
    const r = S.rehearsals.find((x) => x.id === rehId); if (!r) return;
    const t = r.tracks.find((x) => x.id === trackId); if (!t) return;
    if (S.current && S.current.track.id === t.id) { audio.paused ? audio.play() : audio.pause(); return; }
    S.current = { reh: r, track: t, queue: queue || null };
    const sub = `${r.title} · ${parseLocalDate(r.date).toLocaleDateString('pt-PT')}`;
    audio.pause(); audio.removeAttribute('src');
    $('#player').hidden = false;
    $('#pl-title').textContent = t.name;
    $('#pl-sub').textContent = sub;
    $('#pl-bubble').hidden = true;
    render(); renderMarks();
    let src;
    try { src = t.blobUrl || (t.demo ? await demoLoop() : READONLY ? memberSrc(t) : await fetchAudio(t)); }
    catch (e) {
      if (e.status === 401 && !READONLY) { clearSession(); S.needLogin = true; load(); }
      toast(e.message); return;
    }
    if (!S.current || S.current.track !== t) return; // entretanto escolheu outra gravação
    $('#pl-sub').textContent = sub;
    audio.src = src;
    audio.play().catch(() => toast('Toca no botão de play para ouvir.'));
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: bandName(), album: `${r.title} · ${r.date}` });
      navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
      navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
    }
    render();
  }
  // A pasta é privada, por isso a gravação é descarregada com o teu login antes de tocar.
  // As últimas 4 ficam guardadas em memória para não descarregar outra vez.
  // Sem login, a gravação toca diretamente do Drive (começa logo, sem descarregar tudo primeiro).
  const mediaUrl = (id) => `${API}/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(needKey())}`;
  // Membros: gravações do Dropbox tocam pelo link partilhado; as do Drive pela chave da API.
  function memberSrc(t) {
    if (t.url) { const u = window.SoundbiteDropbox && window.SoundbiteDropbox.raw(t.url); if (u) return u; }
    if (isDbx(t.id)) { const e = new Error('Esta gravação ainda não tem link. Pede ao dono da banda para abrir a app, para a lista se atualizar.'); throw e; }
    return mediaUrl(t.id);
  }
  const blobCache = [];
  async function downloadFile(t, onProgress) {
    if (t.blobUrl) return (await fetch(t.blobUrl)).blob();
    if (t.dbx || isDbx(t.id)) { dbxNeed(); return DBX.download(t.id, onProgress, t.mime); }
    const res = await fetch(`${API}/files/${encodeURIComponent(t.id)}?alt=media`, { headers: { Authorization: 'Bearer ' + await token() } });
    if (!res.ok) throw await driveError(res);
    const total = Number(res.headers.get('Content-Length')) || t.size || 0;
    const parts = [];
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader(); let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); got += value.length;
        if (total && onProgress) onProgress(Math.min(0.99, got / total));
      }
    } else parts.push(await res.arrayBuffer());
    return new Blob(parts, { type: t.mime || 'audio/mpeg' });
  }
  function cacheBlob(id, blob) {
    const url = URL.createObjectURL(blob);
    blobCache.push({ id, url });
    while (blobCache.length > 4) URL.revokeObjectURL(blobCache.shift().url);
    return url;
  }
  function uncacheBlob(id) {
    const i = blobCache.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [hit] = blobCache.splice(i, 1);
    if (!(S.current && S.current.track.id === id)) URL.revokeObjectURL(hit.url); // não corta o que está a tocar
  }
  async function fetchAudio(t) {
    const hit = blobCache.find((x) => x.id === t.id);
    if (hit) return hit.url;
    const blob = await downloadFile(t, (p) => {
      if (S.current && S.current.track === t) $('#pl-sub').textContent = `A descarregar… ${Math.round(p * 100)}%`;
    });
    return cacheBlob(t.id, blob);
  }

  function step(dir) {
    if (!S.current) return;
    const { reh, track, queue } = S.current;
    if (queue) { // a ouvir a partir de "Músicas": anterior/seguinte = outras versões da mesma música
      const i = queue.findIndex((x) => x.t === track) + dir;
      if (i >= 0 && i < queue.length) play(queue[i].r.id, queue[i].t.id, queue);
      return;
    }
    const i = reh.tracks.indexOf(track) + dir;
    if (i >= 0 && i < reh.tracks.length) play(reh.id, reh.tracks[i].id);
  }
  function syncPlayer() {
    $('#pl-play use').setAttribute('href', audio.paused ? '#i-play' : '#i-pause');
    $('#pl-play').setAttribute('aria-label', audio.paused ? 'Tocar' : 'Pausa');
    render();
  }
  audio.addEventListener('play', syncPlayer);
  audio.addEventListener('pause', syncPlayer);
  audio.addEventListener('ended', () => step(1));
  let seeking = false;
  audio.addEventListener('timeupdate', () => {
    $('#pl-cur').textContent = fmtDur(audio.currentTime) || '0:00';
    $('#pl-dur').textContent = fmtDur(audio.duration) || '0:00';
    if (!seeking && audio.duration) $('#pl-seek').value = Math.round((audio.currentTime / audio.duration) * 1000);
  });
  audio.addEventListener('error', () => { if (audio.src) toast(`Não foi possível tocar esta gravação. Experimenta abri-la no ${S.current && isDbx(S.current.track.id) ? 'Dropbox' : 'Google Drive'}.`); });
  $('#pl-seek').addEventListener('input', () => { seeking = true; });
  $('#pl-seek').addEventListener('change', (e) => { if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration; seeking = false; });
  $('#pl-play').addEventListener('click', () => audio.paused ? audio.play() : audio.pause());
  $('#pl-next').addEventListener('click', () => step(1));
  $('#pl-prev').addEventListener('click', () => step(-1));

  // Ecrã de entrada (antes do login): ocupa o ecrã todo, em fundo escuro como o de carregamento.
  const GOOGLE_G = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const WAVE = '<svg class="gt-mark" viewBox="80 100 350 300" aria-hidden="true"><g fill="#F0A53A"><rect x="92" y="226" width="36" height="76" rx="18"/><rect x="148" y="170" width="36" height="188" rx="18"/><rect x="204" y="118" width="36" height="292" rx="18"/><rect x="260" y="186" width="36" height="156" rx="18"/><rect x="316" y="208" width="36" height="174" rx="18"/><rect x="372" y="218" width="36" height="92" rx="18"/></g><circle cx="334" cy="164" r="22" fill="#E5484D"/></svg>';
  const WORDMARK = '<span class="gt-wm">soundb<span class="gt-i">ı</span>te</span>';
  const PRIVACY = '<a href="privacidade.html">Política de privacidade</a>';
  let gateShown = false;
  function gate(on) {
    if (on === gateShown) return;
    gateShown = on;
    document.body.classList.toggle('gate-on', on);
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) { if (!m.dataset.light) m.dataset.light = m.content; m.content = on ? '#171A21' : m.dataset.light; }
  }
  function gateEntry() {
    return `<section class="gate gate-entry" aria-labelledby="gt-title">
      <div class="gt-hero">${WAVE}<h2 id="gt-title" aria-label="Soundbite">${WORDMARK}</h2>
        <p class="gt-lead">Os ensaios da banda, todos no mesmo sítio. Ouve, comenta e partilha.</p></div>
      <div class="gt-actions">
        <button class="gt-google" data-action="login">${GOOGLE_G}<span>Entrar com Google</span></button>
        <button class="gt-ghost" type="button" data-action="join-toggle" aria-expanded="false" aria-controls="join-form">Tenho um link de uma banda</button>
        <form class="gt-join" id="join-form" hidden><label for="join-link">Cola aqui o link que te enviaram</label><div><input id="join-link" type="url" placeholder="https://…?banda=…" autocomplete="off"><button class="gt-ghost" type="submit">Abrir</button></div></form>
        <p class="gt-legal">Ao entrar, o teu email fica registado como utilizador da Soundbite. ${PRIVACY}</p>
      </div></section>`;
  }
  // Antes do primeiro login do dono: explica o que a permissão do Drive deixa fazer, porque o aviso da Google é genérico
  // ("ver, editar, criar e apagar ficheiros do Google Drive") e assusta. Só aparece uma vez neste telemóvel.
  function gateDrive() {
    const top = `<div class="gt-brand">${WAVE}${WORDMARK}</div>`;
    return `<section class="gate gate-invite gate-drive" aria-labelledby="gt-title">${top}
      <div class="gt-mid">
        <div class="gt-card"><span class="gt-eyebrow">Antes de entrar</span><h2 id="gt-title">O teu Drive continua teu</h2>
          <p>As gravações ficam guardadas no teu Google Drive, em pastas que o Soundbite cria com o nome <strong>Soundbite – …</strong></p></div>
        <ul class="gt-feats">
          <li><svg aria-hidden="true"><use href="#i-folder"/></svg>O Soundbite só vê as pastas e os ficheiros que ele próprio cria.</li>
          <li><svg aria-hidden="true"><use href="#i-lock"/></svg>Nunca vê, altera nem apaga os teus outros ficheiros.</li>
          <li><svg aria-hidden="true"><use href="#i-undo"/></svg>Podes retirar o acesso quando quiseres, na tua conta Google.</li>
        </ul>
      </div>
      <div class="gt-actions">
        <p class="gt-hint">A seguir, a Google mostra um aviso genérico de acesso ao Drive. É a permissão mais restrita que a Google tem, e cobre só os ficheiros do Soundbite.</p>
        <button class="gt-google" data-action="login-go">${GOOGLE_G}<span>Continuar com Google</span></button>
        <button class="gt-ghost" type="button" data-action="gate-back">Voltar</button>
        <p class="gt-legal">${PRIVACY}</p>
      </div></section>`;
  }
  function gateInvite() {
    const named = bandName() !== 'Soundbite', band = named ? esc(bandName()) : 'A tua banda';
    const bars = [8, 14, 22, 16, 28, 34, 24, 14, 30, 36, 26, 18, 10, 20, 28, 34, 22, 12, 8, 16, 24, 30, 20, 12, 8, 14, 10, 6]
      .map((h) => `<i style="height:${h}px"></i>`).join('');
    const top = `<div class="gt-brand">${WAVE}${WORDMARK}</div>`;
    if (S.denied) {
      return `<section class="gate gate-invite" aria-labelledby="gt-title">${top}
        <div class="gt-mid"><div class="gt-card"><span class="gt-eyebrow">Sem acesso</span><h2 id="gt-title">${band}</h2>
          <p>A conta <strong>${esc((fb && fb.email) || '')}</strong> não está na lista de membros. Pede ao dono da banda para te adicionar com este email, ou entra com outra conta.</p></div></div>
        <div class="gt-actions"><button class="gt-google" data-action="member-login">${GOOGLE_G}<span>Entrar com outra conta</span></button>
          <button class="gt-ghost" type="button" data-action="refresh">Tentar outra vez</button></div></section>`;
    }
    return `<section class="gate gate-invite" aria-labelledby="gt-title">${top}
      <div class="gt-mid">
        <div class="gt-card"><span class="gt-eyebrow">Convite</span><h2 id="gt-title">${band}</h2>
          <p>Foste adicionado como membro. Os ensaios desta banda ficam à tua espera depois de entrares.</p>
          <div class="gt-bars" aria-hidden="true">${bars}</div></div>
        <ul class="gt-feats">
          <li><svg aria-hidden="true"><use href="#i-play"/></svg>Ouvir e descarregar os ensaios</li>
          <li><svg aria-hidden="true"><use href="#i-comment"/></svg>Comentar no segundo certo</li>
        </ul>
      </div>
      <div class="gt-actions">
        <p class="gt-hint">Usa a conta Google do email que deste ao dono da banda. Só precisas de entrar uma vez neste telemóvel.</p>
        <button class="gt-google" data-action="member-login">${GOOGLE_G}<span>Entrar com Google</span></button>
        <p class="gt-legal">A app só fica a saber o teu nome e email, não mexe no teu Drive. ${PRIVACY}</p>
      </div></section>`;
  }

  $('#list').addEventListener('click', (e) => {
    const st = e.target.closest('[data-song-toggle]');
    if (st) { const k = st.dataset.songToggle; S.openSongs.has(k) ? S.openSongs.delete(k) : S.openSongs.add(k); render(); return; }
    const tg = e.target.closest('[data-toggle]');
    if (tg) { const id = tg.dataset.toggle; S.open.has(id) ? S.open.delete(id) : S.open.add(id); render(); return; }
    const ac = e.target.closest('[data-action]');
    // Primeiro login neste telemóvel: mostra antes o ecrã que explica a permissão do Drive.
    if (ac && ac.dataset.action === 'login' && !store.get('driveInfo')) { S.driveInfo = true; render(); window.scrollTo(0, 0); return; }
    if (ac && (ac.dataset.action === 'login' || ac.dataset.action === 'login-go')) {
      signIn().then(() => { store.set('driveInfo', '1'); S.driveInfo = false; load(); }).catch((err) => toast(err.message));
      return;
    }
    if (ac && ac.dataset.action === 'gate-back') { S.driveInfo = false; render(); return; }
    if (ac && ac.dataset.action === 'create') { openSetup(); return; }
    if (ac && ac.dataset.action === 'refresh') { load(); return; }
    if (ac && ac.dataset.action === 'join-toggle') {
      const f = $('#join-form'), open = f.hidden; f.hidden = !open; ac.setAttribute('aria-expanded', String(open));
      if (open) $('#join-link').focus();
      return;
    }
    if (ac && ac.dataset.action === 'member-login') { memberSignIn().then(() => load()).catch((err) => toast(err.message)); return; }
    const sh = e.target.closest('[data-share]');
    if (sh) { const [r, t] = sh.dataset.share.split('|'); openListenShare(r, t); return; }
    const cc = e.target.closest('[data-comments]');
    if (cc) { const [r, t] = cc.dataset.comments.split('|'); openComments(r, t); return; }
    const rn = e.target.closest('[data-rename]');
    if (rn) { const [r, t] = rn.dataset.rename.split('|'); openRename(r, t); return; }
    const pl = e.target.closest('[data-play]');
    if (pl) {
      const [r, t, k] = pl.dataset.play.split('|');
      const g = k && songGroups().find((x) => x.key === k);
      play(r, t, g ? g.items : null);
    }
  });

  $('#list').addEventListener('submit', (e) => {
    if (e.target.id !== 'join-form') return;
    e.preventDefault();
    const v = $('#join-link').value.trim();
    const id = bandIdFrom(v);
    if (!id) { toast('Esse não parece um link da banda.'); return; }
    location.href = bandLink(id);
  });

  let toastTimer = null;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }

  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    S.view = b.dataset.view; store.set('view', S.view); render(); window.scrollTo(0, 0);
  });
  $('#btn-refresh').addEventListener('click', () => load());

  // ---------- Takes: o mesmo nome no mesmo ensaio ----------
  // "Maré – take 2 (boa)" → { base: "Maré", n: 2 }; sem take conta como take 1.
  const nameKey = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function takeParts(name) {
    const s = (name || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(.*?)[\s\-–—_·,:]*\b(?:take|tk)\s*\.?\s*(\d+)\s*(?:[([][^)\]]*[)\]]\s*)*$/i);
    if (m && m[1].trim()) return { base: m[1].trim(), n: Number(m[2]), take: true };
    return { base: s.replace(/(?:\s*[([][^)\]]*[)\]])+\s*$/, '').trim() || s, n: 1, take: false };
  }
  // Se o nome já existe entre os outros, sugere o take seguinte livre: «Maré» → «Maré – take 2».
  function takeSuggestion(name, others) {
    const k = nameKey(name); if (!k) return null;
    const { base, take } = takeParts(name), bk = nameKey(base);
    // Choca com um nome igual, ou (se ainda não diz o take) com um take da mesma música: «Maré» ao lado de «Maré – take 1».
    const clash = others.find((o) => nameKey(o) === k) || (!take && others.find((o) => { const p = takeParts(o); return p.take && nameKey(p.base) === bk; }));
    if (!clash) return null;
    let max = 1;
    [...others, name].forEach((o) => { const p = takeParts(o); if (nameKey(p.base) === bk) max = Math.max(max, p.n); });
    return { clash, name: `${takeParts(clash).base} – take ${max + 1}` }; // com a grafia do nome que já existe
  }
  function takeHint(sug, attr) {
    return sug ? `<span>Já há «${esc(sug.clash)}» neste ensaio.</span><button type="button" class="btn" ${attr}>Usar «${esc(sug.name)}»</button>` : '';
  }

  // ---------- Mudar o nome de uma gravação ----------
  // Muda o nome do ficheiro no Google Drive (mantendo a extensão) e/ou passa-o para outro ensaio.
  const rnDlg = $('#rename');
  let renaming = null;
  const rehLabel = (r) => `${parseLocalDate(r.date).toLocaleDateString('pt-PT')} · ${r.title}`;
  function openRename(rehId, trackId) {
    const r = S.rehearsals.find((x) => x.id === rehId); if (!r) return;
    const t = r.tracks.find((x) => x.id === trackId); if (!t) return;
    renaming = { t, r };
    $('#rn-name').value = t.name;
    const opts = S.rehearsals.filter((x) => !x.loose || x === r);
    $('#rn-reh').innerHTML = opts.map((x) => `<option value="${esc(x.id)}"${x === r ? ' selected' : ''}>${esc(rehLabel(x))}</option>`).join('');
    $('#rn-status').textContent = '';
    rnTake();
    $('#rn-go').disabled = false;
    $('#rn-delete').disabled = false;
    $('#rn-size').hidden = !canCompress(t);
    $('#rn-split-row').hidden = READONLY;
    $('#rn-size-val').textContent = [fmtSize(t.size) || 'tamanho desconhecido', t.profile && PROFILES[t.profile] ? PROFILES[t.profile].label : ''].filter(Boolean).join(' · ');
    rnDlg.showModal();
  }
  function rnTake() {
    if (!renaming) return;
    const dest = S.rehearsals.find((x) => x.id === $('#rn-reh').value) || renaming.r;
    const sug = takeSuggestion($('#rn-name').value, dest.tracks.filter((x) => x !== renaming.t).map((x) => x.name));
    const box = $('#rn-take');
    box.innerHTML = takeHint(sug, 'data-take-use');
    box.hidden = !sug;
    box.dataset.name = sug ? sug.name : '';
  }
  $('#rn-name').addEventListener('input', rnTake);
  $('#rn-reh').addEventListener('change', rnTake);
  $('#rn-take').addEventListener('click', (e) => {
    if (!e.target.closest('[data-take-use]')) return;
    $('#rn-name').value = $('#rn-take').dataset.name; rnTake(); $('#rn-name').focus();
  });
  $('#rn-close').addEventListener('click', () => rnDlg.close());
  $('#rn-delete').addEventListener('click', async () => {
    if (!renaming) return;
    const { t, r } = renaming;
    $('#rn-delete').disabled = true; $('#rn-go').disabled = true;
    $('#rn-status').textContent = 'A apagar…';
    try {
      await deleteTrack(r, t);
      rnDlg.close();
      toast(`“${t.name}” foi para os Apagados. Podes recuperá-la lá em baixo.`);
    } catch (err) {
      if (err.status === 401) clearSession();
      $('#rn-status').textContent = err.message;
      $('#rn-go').disabled = false;
    }
    $('#rn-delete').disabled = false;
  });
  $('#rn-compress').addEventListener('click', () => { if (!renaming) return; rnDlg.close(); openCompress(renaming.r, renaming.t); });
  $('#rn-split').addEventListener('click', () => { if (!renaming) return; rnDlg.close(); openSplit(renaming.r, renaming.t); });
  $('#rn-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!renaming) return;
    const { t, r } = renaming;
    const name = $('#rn-name').value.replace(/[\/\\]/g, '-').replace(/\s+/g, ' ').trim();
    if (!name) { $('#rn-status').textContent = 'Escreve um nome.'; return; }
    const dest = S.rehearsals.find((x) => x.id === $('#rn-reh').value) || r;
    const renamed = name !== t.name, moved = dest !== r;
    if (!renamed && !moved) { rnDlg.close(); return; }
    const ext = ((t.file || '').match(/\.[a-z0-9]{2,5}$/i) || [''])[0];
    $('#rn-go').disabled = true;
    $('#rn-status').textContent = 'A guardar…';
    try {
      if (!DEMO && !t.demo && t.dbx) {
        dbxNeed();
        const f = await DBX.move(t.id, `${await dbxParentPath(dest)}/${name + ext}`);
        dbxPath[t.id] = t.path = f.path_display;
        if (moved && !r.loose && r.tracks.length === 1) await DBX.remove(r.id).catch(() => {});
      } else if (!DEMO && !t.demo) {
        const body = renamed ? { name: name + ext } : {};
        const query = moved ? { addParents: dest.id, removeParents: r.loose ? folderId : r.id } : {};
        await driveUpdate(t.id, body, query);
        // Se o ensaio antigo ficou vazio, a pasta vai para o lixo do Drive (pode ser recuperada de lá).
        if (moved && !r.loose && r.tracks.length === 1) await driveUpdate(r.id, { trashed: true }).catch(() => {});
      }
      t.name = name; t.file = name + ext;
      if (moved) {
        r.tracks.splice(r.tracks.indexOf(t), 1);
        dest.tracks.push(t);
        dest.tracks.sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true }));
        if (!r.tracks.length) S.rehearsals.splice(S.rehearsals.indexOf(r), 1);
        S.open.add(dest.id);
        if (S.current && S.current.track === t) S.current.reh = dest;
      }
      if (S.current && S.current.track === t) {
        $('#pl-title').textContent = name;
        if ('mediaSession' in navigator && navigator.mediaSession.metadata) navigator.mediaSession.metadata.title = name;
      }
      rnDlg.close();
      render();
      syncIndex();
      toast(moved ? `Passou para ${rehLabel(dest)}.` : 'Nome mudado.');
    } catch (err) {
      if (err.status === 401) { clearSession(); }
      $('#rn-status').textContent = err.message;
      $('#rn-go').disabled = false;
    }
  });

  // ---------- Originais ----------
  // Cópia do ficheiro original (antes de comprimir) numa pasta à parte, "Soundbite – Originais", fora da pasta dos
  // ensaios: assim não aparece na lista e não fica visível com o link da banda.
  let origFolderId = store.get('origFolder') || '';
  const demoOriginals = [];
  const keepOriginal = () => store.get('keepOriginal') !== '0';
  async function originalsFolder(create) {
    if (origFolderId) {
      try { const f = await driveGet('/files/' + encodeURIComponent(origFolderId), { fields: 'id,trashed' }); if (!f.trashed) return origFolderId; }
      catch (e) { if (e.status === 401) throw e; }
    }
    const r = await driveGet('/files', { q: `mimeType = '${FOLDER}' and appProperties has { key='soundbite' and value='originals' } and trashed = false`, fields: 'files(id)', pageSize: '1' });
    origFolderId = r.files[0] ? r.files[0].id : '';
    if (!origFolderId && create) {
      origFolderId = (await drivePost('/files?fields=id', { name: 'Soundbite – Originais', mimeType: FOLDER,
        appProperties: { soundbite: 'originals' }, description: 'Cópias dos ficheiros originais, antes de comprimir (criado pela app Soundbite).' })).id;
    }
    store.set('origFolder', origFolderId || null);
    return origFolderId;
  }
  // Dropbox: "Originais/<id da gravação sem o id:>/<nome>", para saber de que gravação é cada cópia sem precisar de metadados.
  async function dbxListOriginals() {
    dbxNeed();
    const all = await DBX.list(DBX_ORIG, true);
    return all.filter((f) => f['.tag'] === 'file').map((f) => {
      const parts = f.path_display.split('/');
      return { id: f.id, size: f.size, path: f.path_display, appProperties: { of: parts.length > 3 ? 'id:' + parts[parts.length - 2] : '' } };
    });
  }
  const dbxOrigPath = (ofId, name) => `${DBX_ORIG}/${ofId.replace(/^id:/, '')}/${name || 'original'}`;
  async function listOriginals() {
    if (DEMO) return demoOriginals;
    if (dbxBand()) return dbxListOriginals();
    const id = await originalsFolder(false);
    if (!id) return [];
    const out = []; let pageToken = '';
    do {
      const q = { q: `'${id}' in parents and trashed = false`, fields: 'nextPageToken, files(id,size,appProperties)', pageSize: '1000' };
      if (pageToken) q.pageToken = pageToken;
      const r = await driveGet('/files', q);
      out.push(...r.files); pageToken = r.nextPageToken;
    } while (pageToken);
    return out;
  }
  const origName = (r, name, ext) => `${r ? `${r.date} · ${r.title} · ` : ''}${name}${ext}`;
  // Ficheiro novo (no upload): envia o original para a pasta.
  async function backupUpload(file, name, ofId, onProgress) {
    if (DEMO) { demoOriginals.push({ id: 'o' + Date.now(), size: file.size, appProperties: { of: ofId } }); return; }
    if (dbxBand()) { await DBX.upload(file, dbxOrigPath(ofId, name), 'add', onProgress); return; }
    const parent = await originalsFolder(true);
    await uploadToDrive(file, name, parent, { soundbite: 'original', of: ofId }, onProgress);
  }
  // Ficheiro que já está no Drive (no comprimir): cópia feita pelo próprio Drive, sem voltar a enviar nada.
  async function backupCopy(t, name, size) {
    const have = (await listOriginals()).some((f) => f.appProperties && f.appProperties.of === t.id);
    if (have) return false; // já há uma cópia (por exemplo, guardada no upload)
    if (DEMO) { demoOriginals.push({ id: 'o' + Date.now(), size, appProperties: { of: t.id } }); return true; }
    if (t.dbx) { await DBX.copy(t.id, dbxOrigPath(t.id, name)); return true; }
    const parent = await originalsFolder(true);
    await drivePost(`/files/${encodeURIComponent(t.id)}/copy?fields=id`, { name, parents: [parent], appProperties: { soundbite: 'original', of: t.id } });
    return true;
  }
  async function clearOriginals() {
    if (DEMO) { demoOriginals.length = 0; return; }
    if (dbxBand()) { dbxNeed(); await DBX.remove(DBX_ORIG); return; }
    for (const f of await listOriginals()) {
      const res = await fetch(`${API}/files/${encodeURIComponent(f.id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + await token() } });
      if (!res.ok && res.status !== 404) throw await driveError(res);
    }
  }
  // Caixa "Guardar uma cópia do original" (igual no Carregar e no Comprimir).
  async function renderKeepBox(box) {
    $('[data-keep]', box).checked = keepOriginal();
    const info = $('[data-orig-info]', box), btn = $('[data-orig-clear]', box);
    btn.hidden = true; btn.classList.remove('danger'); btn.textContent = 'Esvaziar'; delete btn.dataset.armed;
    if (!DEMO && !hasToken()) { info.textContent = ''; return; }
    if (dbxBand() && !DBX.connected()) { info.textContent = ''; return; }
    info.textContent = 'Pasta dos originais: a verificar…';
    try {
      const list = await listOriginals();
      const bytes = list.reduce((a, f) => a + Number(f.size || 0), 0);
      info.textContent = list.length ? `Pasta dos originais: ${list.length} ${list.length === 1 ? 'ficheiro' : 'ficheiros'}, ${fmtSize(bytes)}` : 'Pasta dos originais: vazia';
      btn.hidden = !list.length;
    } catch (e) { info.textContent = ''; }
  }
  document.querySelectorAll('.keep-box').forEach((box) => {
    $('[data-keep]', box).addEventListener('change', (e) => { store.set('keepOriginal', e.target.checked ? '1' : '0'); syncCpWarn(); });
    $('[data-orig-clear]', box).addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.classList.add('danger'); btn.textContent = 'Apagar de vez?'; return; }
      btn.disabled = true; btn.textContent = 'A apagar…';
      try { await clearOriginals(); toast('Pasta dos originais esvaziada.'); }
      catch (err) { if (err.status === 401) clearSession(); toast(err.message); }
      btn.disabled = false;
      renderKeepBox(box);
    });
  });
  function syncCpWarn() { $('#cp-warn').textContent = $('#cp-keep').checked ? 'O original fica guardado na pasta dos originais.' : 'Sem a cópia, a versão antiga é apagada e não dá para voltar atrás.'; }

  // ---------- Apagados ----------
  // Apagar uma gravação não a apaga logo: passa para uma pasta à parte, "Soundbite – Apagados", fora da pasta dos
  // ensaios (não aparece na app nem com o link da banda). Guarda de onde saiu, para "Recuperar" a pôr no mesmo ensaio.
  // "Esvaziar" apaga-as de vez (e as cópias dos originais dessas gravações).
  let delFolderId = store.get('delFolder') || '';
  const demoDeleted = [];
  let trashInfo = null; // { n, bytes } ou null se ainda não se sabe
  async function deletedFolder(create) {
    if (delFolderId) {
      try { const f = await driveGet('/files/' + encodeURIComponent(delFolderId), { fields: 'id,trashed' }); if (!f.trashed) return delFolderId; }
      catch (e) { if (e.status === 401) throw e; }
    }
    const r = await driveGet('/files', { q: `mimeType = '${FOLDER}' and appProperties has { key='soundbite' and value='deleted' } and trashed = false`, fields: 'files(id)', pageSize: '1' });
    delFolderId = r.files[0] ? r.files[0].id : '';
    if (!delFolderId && create) {
      delFolderId = (await drivePost('/files?fields=id', { name: 'Soundbite – Apagados', mimeType: FOLDER,
        appProperties: { soundbite: 'deleted' }, description: 'Gravações apagadas na app Soundbite. Podem ser recuperadas na app até esvaziares a pasta.' })).id;
    }
    store.set('delFolder', delFolderId || null);
    return delFolderId;
  }
  // Dropbox: as apagadas vão para a pasta "Apagados" (comum às bandas do Dropbox); de onde saíram fica no .soundbite.json
  // da banda, por isso cada banda só vê as suas.
  async function dbxListDeleted() {
    dbxNeed();
    const meta = dbxMeta[folderId] || await dbxLoadMeta();
    const all = await DBX.list(DBX_DEL, false);
    return all.filter((f) => f['.tag'] === 'file' && meta.files[f.id] && meta.files[f.id].delAt).map((f) => {
      dbxPath[f.id] = f.path_display;
      const ap = meta.files[f.id];
      return Object.assign(dbxTrack(f, ap), { delAt: ap.delAt, delFrom: ap.delFrom || '', delDate: ap.delDate || '', delTitle: ap.delTitle || '', delLoose: ap.delLoose === '1', delPublic: false });
    }).sort((a, b) => b.delAt.localeCompare(a.delAt));
  }
  async function listDeleted() {
    if (DEMO) return demoDeleted.filter((x) => x.band === folderId).map((x) => x.item);
    if (dbxBand()) return dbxListDeleted();
    const id = await deletedFolder(false);
    if (!id) return [];
    const out = []; let pageToken = '';
    do {
      const q = { q: `'${id}' in parents and trashed = false`, fields: 'nextPageToken, files(id,name,mimeType,size,createdTime,appProperties,webViewLink)', pageSize: '1000' };
      if (pageToken) q.pageToken = pageToken;
      const r = await driveGet('/files', q);
      out.push(...r.files); pageToken = r.nextPageToken;
    } while (pageToken);
    // Cada banda vê só as suas (as apagadas antes de haver várias bandas aparecem em todas).
    return out.filter((f) => isAudio(f) && (!(f.appProperties && f.appProperties.delBand) || f.appProperties.delBand === folderId)).map((f) => {
      const ap = f.appProperties || {};
      return Object.assign(toTrack(f), { delAt: ap.delAt || f.createdTime, delFrom: ap.delFrom || '', delDate: ap.delDate || '', delTitle: ap.delTitle || '', delLoose: ap.delLoose === '1', delPublic: ap.delPublic === '1' });
    }).sort((a, b) => b.delAt.localeCompare(a.delAt));
  }
  async function refreshTrashInfo() {
    if (READONLY || (!DEMO && (!hasToken() || !folderId || (dbxBand() && !DBX.connected())))) { trashInfo = null; renderTrashLink(); return; }
    try {
      const list = await listDeleted();
      trashInfo = { n: list.length, bytes: list.reduce((a, t) => a + (t.size || 0), 0) };
    } catch (e) { trashInfo = null; }
    renderTrashLink();
  }
  function renderTrashLink() {
    const b = $('#btn-trash');
    b.hidden = READONLY || S.loading || (!DEMO && (S.needLogin || S.noFolder));
    // Espaço ocupado pelas gravações desta banda (os apagados contam à parte, porque ainda ocupam espaço no Drive).
    const u = $('#usage');
    const tracks = S.rehearsals.flatMap((r) => r.tracks);
    const bytes = tracks.reduce((a, t) => a + (t.size || 0), 0);
    u.hidden = b.hidden || !tracks.length;
    if (!u.hidden) {
      const extra = trashInfo && trashInfo.bytes ? ` (${fmtSize(bytes + trashInfo.bytes)} com os apagados)` : '';
      u.textContent = `${tracks.length} ${tracks.length === 1 ? 'gravação ocupa' : 'gravações ocupam'} ${fmtSize(bytes) || '0 kB'} no teu ${where()}${extra}`;
    }
    $('#trash-label').textContent = trashInfo && trashInfo.n
      ? `Apagados · ${trashInfo.n} ${trashInfo.n === 1 ? 'gravação' : 'gravações'}, ${fmtSize(trashInfo.bytes)}` : 'Apagados';
  }

  async function deleteTrack(r, t) {
    if (!DEMO && !t.demo && t.dbx) {
      dbxNeed();
      // O link partilhado (membros e "ouve isto") é desligado: quem o tinha deixa de a ouvir.
      await dbxUnlinkFor(t.id).catch(() => {});
      await DBX.mkdir(DBX_DEL, false);
      const f = await DBX.move(t.id, `${DBX_DEL}/${t.file || t.name}`);
      dbxPath[t.id] = f.path_display;
      await dbxSetFile(t.id, { delFrom: r.loose ? '' : r.id, delAt: new Date().toISOString(), delDate: r.date, delTitle: r.title, delLoose: r.loose ? '1' : '0', recorded: r.loose ? r.date : null });
      if (!r.loose && r.tracks.length === 1) await DBX.remove(r.id).catch(() => {});
    } else if (!DEMO && !t.demo) {
      const dest = await deletedFolder(true);
      const from = r.loose ? folderId : r.id;
      // Se a gravação tinha um link "ouve isto", desliga-o (e volta a ligá-lo se for recuperada).
      let pub = false;
      try { pub = await isPublic(t.id); if (pub) await setPublic(t.id, false); } catch (e) { if (e.status === 401) throw e; }
      await driveUpdate(t.id, { appProperties: { delFrom: from, delAt: new Date().toISOString(), delDate: r.date, delTitle: r.title, delLoose: r.loose ? '1' : '0', delPublic: pub ? '1' : '0', delBand: folderId } },
        { addParents: dest, removeParents: from });
    } else {
      demoDeleted.push({ band: folderId, item: Object.assign({}, t, { delAt: new Date().toISOString(), delFrom: r.id, delDate: r.date, delTitle: r.title, delLoose: !!r.loose }), t });
    }
    r.tracks.splice(r.tracks.indexOf(t), 1);
    if (!r.tracks.length) S.rehearsals.splice(S.rehearsals.indexOf(r), 1);
    if (S.current && S.current.track === t) { audio.pause(); audio.removeAttribute('src'); S.current = null; $('#player').hidden = true; }
    uncacheBlob(t.id);
    render();
    syncIndex();
    refreshTrashInfo();
  }

  async function restoreTrack(d) {
    if (DEMO || d.demo) {
      const i = demoDeleted.findIndex((x) => x.item.id === d.id); if (i < 0) return;
      const { t } = demoDeleted.splice(i, 1)[0];
      let r = S.rehearsals.find((x) => x.id === d.delFrom);
      if (!r) S.rehearsals.push(r = { id: d.delFrom, date: d.delDate, title: d.delTitle, tracks: [], loose: d.delLoose });
      r.tracks.push(t); r.tracks.sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true }));
      S.rehearsals.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
      S.open.add(r.id);
      render(); refreshTrashInfo();
      return r;
    }
    if (!folderId) await findRootFolder();
    if (d.dbx) {
      dbxNeed();
      // Volta para o ensaio de onde saiu; se a pasta já não existe (fica vazia e é apagada), cria-a outra vez.
      let parent = d.delLoose ? await dbxBandPath() : '';
      if (!parent && d.delFrom) { const m = await DBX.meta(d.delFrom).catch(() => null); if (m && m['.tag'] === 'folder') parent = m.path_display; }
      if (!parent) { const id = await dbxEnsureRehearsal(d.delDate || todayISO(), d.delTitle || 'Ensaio'); parent = dbxPath[id]; }
      await DBX.move(d.id, `${parent}/${d.file || d.name}`);
      await dbxSetFile(d.id, { delFrom: null, delAt: null, delDate: null, delTitle: null, delLoose: null });
      await load();
      refreshTrashInfo();
      return S.rehearsals.find((x) => x.tracks.some((t) => t.id === d.id));
    }
    // Volta para o ensaio de onde saiu. Se essa pasta foi para o lixo do Drive, tira-a de lá; se já não existe, cria-a outra vez.
    let target = d.delLoose ? folderId : d.delFrom;
    if (!d.delLoose) {
      try {
        const f = await driveGet('/files/' + encodeURIComponent(target), { fields: 'id,trashed' });
        if (f.trashed) await driveUpdate(target, { trashed: false });
      } catch (e) {
        if (e.status === 401) throw e;
        target = await ensureRehearsalFolder(d.delDate || todayISO(new Date()), d.delTitle || 'Ensaio');
      }
    }
    if (!target) target = folderId;
    const clear = { delFrom: null, delAt: null, delDate: null, delTitle: null, delLoose: null, delPublic: null, delBand: null };
    await driveUpdate(d.id, { appProperties: clear }, { addParents: target, removeParents: await deletedFolder(false) });
    if (d.delPublic) await setPublic(d.id, true).catch(() => {});
    await load();
    refreshTrashInfo();
    return S.rehearsals.find((x) => x.tracks.some((t) => t.id === d.id));
  }

  async function emptyDeleted() {
    if (DEMO) { for (let i = demoDeleted.length - 1; i >= 0; i--) if (demoDeleted[i].band === folderId) demoDeleted.splice(i, 1); return; }
    if (dbxBand()) {
      const list = await dbxListDeleted();
      const ids = new Set(list.map((t) => t.id));
      for (const t of list) await DBX.remove(t.id);
      for (const f of await dbxListOriginals().catch(() => [])) if (ids.has(f.appProperties.of)) await DBX.remove(f.path).catch(() => {});
      const m = dbxMeta[folderId];
      ids.forEach((id) => { delete m.files[id]; });
      await dbxSaveMeta();
      return;
    }
    const list = await listDeleted();
    const ids = new Set(list.map((t) => t.id));
    const auth = async () => ({ Authorization: 'Bearer ' + await token() });
    for (const t of list) {
      const res = await fetch(`${API}/files/${encodeURIComponent(t.id)}`, { method: 'DELETE', headers: await auth() });
      if (!res.ok && res.status !== 404) throw await driveError(res);
    }
    // As cópias dos originais destas gravações já não servem para nada.
    for (const f of await listOriginals().catch(() => [])) {
      if (!(f.appProperties && ids.has(f.appProperties.of))) continue;
      await fetch(`${API}/files/${encodeURIComponent(f.id)}`, { method: 'DELETE', headers: await auth() }).catch(() => {});
    }
  }

  const trDlg = $('#trash');
  let trList = [];
  async function openTrash() {
    $('#tr-status').textContent = '';
    disarmEmpty();
    $('#tr-list').innerHTML = '<li class="tr-empty-msg muted">A carregar…</li>';
    $('#tr-empty').hidden = true;
    trDlg.showModal();
    try { trList = await listDeleted(); renderTrash(); }
    catch (e) { if (e.status === 401) clearSession(); $('#tr-list').innerHTML = ''; $('#tr-status').textContent = e.message; }
  }
  function renderTrash() {
    const bytes = trList.reduce((a, t) => a + (t.size || 0), 0);
    trashInfo = { n: trList.length, bytes }; renderTrashLink();
    $('#tr-list').innerHTML = trList.length ? trList.map((d) => {
      const when = d.delAt ? new Date(d.delAt).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }).replace(/\./g, '') : '';
      const from = d.delDate ? `${shortDate(d.delDate)} · ${d.delTitle || 'Ensaio'}` : 'ensaio desconhecido';
      const meta = [`De ${from}`, d.duration ? fmtDur(d.duration) : '', fmtSize(d.size), when ? `apagada a ${when}` : ''].filter(Boolean).join(' · ');
      return `<li><div class="tr-main"><strong>${esc(d.name)}</strong><span class="muted">${esc(meta)}</span></div>
        <button type="button" class="btn small" data-restore="${esc(d.id)}"><svg aria-hidden="true"><use href="#i-undo"/></svg>Recuperar</button></li>`;
    }).join('') : '<li class="tr-empty-msg muted">Não há gravações apagadas.</li>';
    $('#tr-empty').hidden = !trList.length;
    if (trList.length) $('#tr-empty').textContent = `Esvaziar os apagados (${fmtSize(bytes)})`;
  }
  function disarmEmpty() { const b = $('#tr-empty'); delete b.dataset.armed; b.classList.remove('armed'); b.disabled = false; }
  $('#tr-close').addEventListener('click', () => trDlg.close());
  $('#btn-trash').addEventListener('click', openTrash);
  $('#tr-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-restore]'); if (!b) return;
    const d = trList.find((x) => x.id === b.dataset.restore); if (!d) return;
    b.disabled = true; b.lastChild.textContent = 'A recuperar…';
    try {
      const r = await restoreTrack(d);
      trList = trList.filter((x) => x !== d);
      renderTrash();
      if (r) S.open.add(r.id);
      render();
      toast(r ? `Recuperada para ${rehLabel(r)}.` : 'Gravação recuperada.');
    } catch (err) {
      if (err.status === 401) clearSession();
      $('#tr-status').textContent = err.message;
      b.disabled = false; b.lastChild.textContent = 'Recuperar';
    }
  });
  $('#tr-empty').addEventListener('click', async () => {
    const b = $('#tr-empty');
    if (!b.dataset.armed) {
      b.dataset.armed = '1'; b.classList.add('armed');
      b.textContent = `Apagar de vez ${trList.length} ${trList.length === 1 ? 'gravação' : 'gravações'}? Não dá para desfazer.`;
      return;
    }
    b.disabled = true; b.textContent = 'A apagar…';
    try { await emptyDeleted(); trList = []; toast('Apagados esvaziados.'); }
    catch (err) { if (err.status === 401) clearSession(); $('#tr-status').textContent = err.message; try { trList = await listDeleted(); } catch (e2) { /* fica a lista antiga */ } }
    disarmEmpty();
    renderTrash();
  });

  // ---------- Comprimir uma gravação que já está no Drive ----------
  // Descarrega o ficheiro, comprime-o no aparelho e envia o resultado para o MESMO ficheiro do Drive
  // (o id não muda, por isso os links da banda e "ouve isto" continuam a funcionar). Depois apaga as
  // versões antigas que o Drive guarda, para o espaço ser mesmo libertado.
  const cpDlg = $('#compress');
  let cp = null;
  const canCompress = (t) => !READONLY && (!t.demo || !!t.blobUrl);
  const cpKeys = ['leve', 'normal', 'estudio'];
  function cpOptions(t) {
    return cpKeys.map((k) => {
      const est = t.duration ? t.duration * PROFILES[k].kbps * 125 : null;
      const off = t.profile === k ? 'É a qualidade atual' : (t.size && est && est >= t.size * 0.9) ? 'Já está mais leve do que isto' : '';
      return { k, est, off };
    });
  }
  function openCompress(r, t) {
    cp = { r, t, busy: false };
    const bits = [fmtSize(t.size) || 'tamanho desconhecido'];
    if (t.profile && PROFILES[t.profile]) bits.push(PROFILES[t.profile].label);
    if (t.duration) bits.push(fmtDur(t.duration));
    $('#cp-now').innerHTML = `<strong>${esc(t.name)}</strong><br>Agora: ${esc(bits.join(' · '))}`
      + (t.originalSize && t.size && t.originalSize > t.size * 1.05 ? `<br>O ficheiro original tinha ${esc(fmtSize(t.originalSize))}.` : '');
    const opts = cpOptions(t);
    const pref = store.get('profile');
    const sel = (opts.find((o) => o.k === pref && !o.off) || opts.find((o) => !o.off) || {}).k;
    $('#cp-profiles').innerHTML = opts.map((o) => `
      <label class="profile${o.off ? ' off' : ''}"><input type="radio" name="cp-profile" value="${o.k}"${o.k === sel ? ' checked' : ''}${o.off ? ' disabled' : ''}>
        <strong>${esc(PROFILES[o.k].label)}</strong><span>${esc(PROFILES[o.k].desc)}</span>
        <span class="est">${esc(o.off || (o.est ? `≈ ${fmtSize(o.est)}${t.size ? ` · −${Math.round((1 - o.est / t.size) * 100)}%` : ''}` : `≈ ${nf1.format(PROFILES[o.k].kbps * 0.45)} MB por hora`))}</span></label>`).join('');
    let msg = sel ? '' : 'Esta gravação já está leve: comprimir mais não poupava espaço.';
    if (sel && (t.duration > 5400 || t.size > 400e6)) msg = 'Gravação muito longa: no telemóvel a compressão pode falhar por falta de memória. Se acontecer, faz isto no computador.';
    cpStatus(msg, null);
    $('#cp-go').disabled = !sel;
    $('#cp-go').textContent = 'Comprimir e substituir';
    renderKeepBox($('#cp-keepbox')).then(syncCpWarn);
    syncCpWarn();
    cpDlg.showModal();
  }
  function cpStatus(msg, pct) {
    $('#cp-status').textContent = msg || '';
    $('#cp-bar').hidden = pct == null;
    if (pct != null) $('#cp-bar span').style.width = Math.round(pct * 100) + '%';
  }
  const cpClose = () => { if (cp && cp.busy) toast('Espera que a compressão termine.'); else cpDlg.close(); };
  $('#cp-close').addEventListener('click', cpClose);
  cpDlg.addEventListener('cancel', (e) => { if (cp && cp.busy) { e.preventDefault(); cpClose(); } });

  async function replaceOnDrive(id, blob, meta, onProgress) {
    const init = await fetch(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=resumable&fields=id,name,size,mimeType`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'audio/mpeg' },
      body: JSON.stringify(meta)
    });
    if (!init.ok) throw await driveError(init);
    const loc = init.headers.get('Location');
    if (!loc) throw new Error('O Google Drive não devolveu o endereço de envio.');
    return xhrPut(loc, blob, onProgress);
  }
  // O Drive guarda a versão anterior de um ficheiro (e conta para o espaço ocupado). Apaga todas menos a atual.
  async function dropOldRevisions(id) {
    const f = await driveGet(`/files/${encodeURIComponent(id)}`, { fields: 'headRevisionId' });
    const r = await driveGet(`/files/${encodeURIComponent(id)}/revisions`, { fields: 'revisions(id)', pageSize: '200' });
    for (const v of (r.revisions || [])) {
      if (v.id === f.headRevisionId) continue;
      await fetch(`${API}/files/${encodeURIComponent(id)}/revisions/${encodeURIComponent(v.id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + await token() } });
    }
  }

  $('#cp-go').addEventListener('click', async () => {
    if (cp && cp.done) { cpDlg.close(); return; }
    if (!cp || cp.busy) return;
    const key = ($('input[name="cp-profile"]:checked') || {}).value;
    if (!key) return;
    const { t } = cp;
    const live = !DEMO && !t.demo;
    cp.busy = true; $('#cp-go').disabled = true;
    let wakeLock = null;
    try { wakeLock = navigator.wakeLock && await navigator.wakeLock.request('screen'); } catch (e) { /* opcional */ }
    try {
      cpStatus(`A descarregar do ${where()}…`, 0);
      const src = await downloadFile(t, (p) => cpStatus(`A descarregar… ${Math.round(p * 100)}%`, p * 0.3));
      cpStatus('A ler o áudio…', 0.3);
      const res = await compress(src, key, (p) => cpStatus(`A comprimir… ${Math.round(p * 100)}%`, 0.3 + p * (live ? 0.4 : 0.7)));
      const before = src.size, after = res.blob.size;
      if (after >= before * 0.95) {
        cpStatus(`Comprimir não poupava espaço (${fmtSize(before)} para ${fmtSize(after)}), por isso a gravação ficou como estava.`, null);
        $('#cp-go').disabled = false;
        return;
      }
      const name = t.name + '.mp3';
      const originalSize = t.originalSize && t.originalSize > before ? t.originalSize : before;
      const duration = t.duration || res.duration;
      let kept = false;
      if ($('#cp-keep').checked) {
        cpStatus('A guardar uma cópia do original…', 0.7);
        const ext = ((t.file || '').match(/\.[a-z0-9]{2,5}$/i) || [''])[0];
        kept = await backupCopy(t, origName(cp.r, t.name, ext), before);
      }
      if (live && t.dbx) {
        // Substitui o conteúdo do mesmo ficheiro (o id e o link partilhado mantêm-se) e depois muda a extensão para .mp3.
        // O histórico de versões do Dropbox não conta para o espaço ocupado.
        cpStatus('A enviar para o Dropbox…', 0.7);
        let f = await DBX.upload(res.blob, t.path || dbxPath[t.id] || t.id, 'overwrite', (p) => cpStatus(`A enviar… ${Math.round(p * 100)}%`, 0.7 + p * 0.3));
        if (f.name !== name) f = await DBX.move(t.id, f.path_display.replace(/[^/]*$/, '') + name);
        dbxPath[t.id] = t.path = f.path_display;
        await dbxSetFile(t.id, { profile: key, duration: String(Math.round(duration || 0)), originalSize: String(originalSize) });
      } else if (live) {
        cpStatus('A enviar para o Drive…', 0.7);
        await replaceOnDrive(t.id, res.blob, { name, mimeType: 'audio/mpeg',
          appProperties: { profile: key, duration: String(Math.round(duration || 0)), originalSize: String(originalSize) } },
          (p) => cpStatus(`A enviar… ${Math.round(p * 100)}%`, 0.7 + p * 0.3));
        await dropOldRevisions(t.id).catch(() => { /* fica a versão antiga; o Drive apaga-a sozinho ao fim de 30 dias */ });
      }
      uncacheBlob(t.id);
      if (t.blobUrl) t.blobUrl = URL.createObjectURL(res.blob);
      else cacheBlob(t.id, res.blob);
      Object.assign(t, { size: after, profile: key, file: name, mime: 'audio/mpeg', duration, originalSize, saved: '' });
      const pct = Math.round((1 - after / before) * 100);
      cpStatus(`Pronto: de ${fmtSize(before)} para ${fmtSize(after)} (${pct}% mais pequeno).${kept ? ' O original ficou na pasta dos originais.' : ''}`, 1);
      renderKeepBox($('#cp-keepbox'));
      cp.done = true;
      $('#cp-go').textContent = 'Fechar';
      $('#cp-go').disabled = false;
      render();
      syncIndex();
      toast(`Comprimida: ${fmtSize(before)} → ${fmtSize(after)}.`);
    } catch (e) {
      if (e.status === 401) { clearSession(); }
      cpStatus(e.message || String(e), null);
      $('#cp-go').disabled = false;
    } finally {
      cp.busy = false;
      try { wakeLock && wakeLock.release(); } catch (e) { /* ok */ }
    }
  });

  // ---------- Partir em clips (plano Banda) ----------
  // Uma gravação longa (o ensaio todo de seguida) passa a vários clips no mesmo ensaio, cada um com o seu nome.
  // Os cortes marcam-se à mão numa forma de onda; "Sugerir" procura pausas no volume. Tudo no aparelho: o som não
  // sai do telemóvel nem é analisado por nenhum serviço.
  // MP3 (o normal, depois da compressão): corta nos limites das frames, sem voltar a comprimir, por isso não perde
  // qualidade nem precisa de memória para o áudio todo. Outros formatos: descodifica e comprime cada clip em MP3.
  const spDlg = $('#split');
  const SP_BUCKET = 0.05; // segundos por ponto da forma de onda
  const SP_COLORS = ['#C2650A', '#2F7D53', '#3559C7', '#A23B72', '#0E7C86', '#7A5AF8'];
  const SP_ZOOM = [600, 300, 120, 60, 30, 15];
  let SP = null, spSeq = 0;
  const canSplit = () => DEMO || PLAN.banda;

  // --- MP3: índice das frames (onde começa cada uma), para cortar sem descodificar ---
  const MP3_BR = [[0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]];
  const MP3_SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  function mp3Head(b, i) {
    if (i + 4 > b.length || b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) return null;
    const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, bri = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) return null;
    const v1 = ver === 3, sr = MP3_SR[ver][sri], spf = v1 ? 1152 : 576;
    return { len: Math.floor(spf / 8 * MP3_BR[v1 ? 1 : 0][bri] * 1000 / sr) + ((b[i + 2] >> 1) & 1), sr, spf };
  }
  function mp3Index(ab) {
    const b = new Uint8Array(ab);
    let i = 0, end = b.length;
    if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) + (b[5] & 16 ? 10 : 0);
    if (end > 128 && b[end - 128] === 0x54 && b[end - 127] === 0x41 && b[end - 126] === 0x47) end -= 128; // "TAG" (ID3v1)
    let cap = 1 << 15, off = new Uint32Array(cap), n = 0, sr = 0, spf = 0, junk = 0, last = i;
    while (i < end) {
      const h = mp3Head(b, i), nx = h ? i + h.len : 0;
      if (h && h.len > 4 && nx <= end && (!sr || h.sr === sr) && (nx + 4 > end || mp3Head(b, nx))) {
        if (!sr) {
          sr = h.sr; spf = h.spf;
          let tag = ''; for (let k = i + 4; k < Math.min(nx, i + 44); k++) tag += String.fromCharCode(b[k]);
          if (/Xing|Info|VBRI/.test(tag)) { i = last = nx; continue; } // frame só com metadados, sem som
        }
        if (n === cap) { const o = new Uint32Array(cap *= 2); o.set(off); off = o; }
        off[n++] = i; i = last = nx;
      } else { junk++; i++; }
    }
    if (n < 20 || junk > b.length * 0.05) return null;
    return { off: off.slice(0, n), n, end: last, fdur: spf / sr };
  }
  // Bytes de um bocado [a, b] em segundos, em frames inteiras.
  function mp3Range(ix, a, b) {
    const k0 = Math.max(0, Math.min(ix.n - 1, Math.round(a / ix.fdur))), k1 = Math.max(k0 + 1, Math.min(ix.n, Math.round(b / ix.fdur)));
    return [ix.off[k0], k1 < ix.n ? ix.off[k1] : ix.end];
  }
  function decodeWith(ctx, ab) {
    return new Promise((res, rej) => {
      const fail = () => rej(new Error('Este formato não pode ser lido neste aparelho.'));
      const p = ctx.decodeAudioData(ab, res, fail);
      if (p && p.then) p.then(res, fail);
    });
  }

  // --- Forma de onda: volume (RMS) a cada 50 ms ---
  function spFill(buf, t0) {
    const sr = buf.sampleRate, nc = buf.numberOfChannels, len = buf.length, per = Math.max(1, Math.round(sr * SP_BUCKET));
    const chs = []; for (let c = 0; c < nc; c++) chs.push(buf.getChannelData(c));
    for (let s = 0, j = Math.round(t0 / SP_BUCKET); s < len && j < SP.lv.length; s += per, j++) {
      const e = Math.min(len, s + per); let sum = 0, cnt = 0;
      for (let c = 0; c < nc; c++) { const d = chs[c]; for (let k = s; k < e; k += 2) { sum += d[k] * d[k]; cnt++; } }
      const v = Math.sqrt(sum / (cnt || 1));
      SP.lv[j] = v; if (v > SP.peak) SP.peak = v;
    }
  }
  async function spPeaksMp3(seq) {
    const ix = SP.mp3, Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(1, 22050, 22050);
    const per = Math.max(1, Math.round(30 / ix.fdur)); // ~30 s de cada vez
    for (let k = 0; k < ix.n; k += per) {
      const k1 = Math.min(ix.n, k + per);
      const ab = await SP.src.slice(ix.off[k], k1 < ix.n ? ix.off[k1] : ix.end).arrayBuffer();
      if (seq !== spSeq) return;
      spFill(await decodeWith(ctx, ab), k * ix.fdur);
      if (seq !== spSeq) return;
      SP.peaksTo = k1 * ix.fdur;
      spStatus(`A desenhar a forma de onda… ${Math.round(k1 / ix.n * 100)}%`);
      spDraw();
    }
  }

  // --- Abrir ---
  async function openSplit(r, t) {
    if (!canSplit() && !(await loadPlan())) { openPlan('split'); return; }
    if (!audio.paused) audio.pause();
    spFree();
    const seq = ++spSeq;
    SP = { seq, r, t, dur: 0, segs: [], sel: -1, v0: 0, span: 0, lv: null, peak: 1e-4, peaksTo: 0, cur: 0, stopAt: 0, busy: false, done: false, ready: false, mp3: null, buf: null, src: null, url: null };
    const bits = [t.duration ? fmtDur(t.duration) : '', fmtSize(t.size), t.profile && PROFILES[t.profile] ? PROFILES[t.profile].label : ''].filter(Boolean);
    $('#sp-info').innerHTML = `<strong>${esc(t.name)}</strong><br>${esc(bits.join(' · '))}`;
    $('#sp-del').checked = false;
    $('#sp-go').textContent = 'Criar clips';
    $('#sp-q').hidden = true;
    spStatus(`A descarregar do ${where()}…`, 0);
    spRender();
    spDlg.showModal();
    try {
      const blob = t.demo && !t.blobUrl ? await demoRehearsal() : await downloadFile(t, (p) => { if (seq === spSeq) spStatus(`A descarregar… ${Math.round(p * 100)}%`, p); });
      if (seq !== spSeq) return;
      SP.src = blob;
      spStatus('A preparar…', null);
      const ix = mp3Index(await blob.arrayBuffer());
      if (seq !== spSeq) return;
      if (ix) { SP.mp3 = ix; SP.dur = ix.n * ix.fdur; }
      else {
        if ((t.duration || 0) > 5400 || blob.size > 400e6) spStatus('Gravação muito longa: no telemóvel pode faltar memória. Se falhar, faz isto no computador.');
        SP.buf = await decode(blob);
        if (seq !== spSeq) return;
        SP.dur = SP.buf.duration;
        spProfiles();
      }
      SP.lv = new Float32Array(Math.ceil(SP.dur / SP_BUCKET) + 1);
      SP.span = SP.dur;
      SP.segs = [{ a: 0, b: SP.dur, name: '', keep: true }];
      SP.url = URL.createObjectURL(blob);
      spEl().src = SP.url;
      SP.ready = true;
      spRender();
      if (SP.buf) { spFill(SP.buf, 0); SP.peaksTo = SP.dur; }
      else {
        try { await spPeaksMp3(seq); }
        catch (e) { // sem descodificar aos bocados: lê tudo de uma vez só para a forma de onda
          if (seq !== spSeq) return;
          spFill(await decode(blob), 0); SP.peaksTo = SP.dur;
        }
      }
      if (seq !== spSeq) return;
      SP.peaksTo = SP.dur;
      spStatus(SP.mp3 ? 'Toca na forma de onda para ouvir a partir daí e carrega em «Cortar aqui» onde começa cada música ou take. Os clips ficam com a mesma qualidade, sem voltar a comprimir.'
        : 'Toca na forma de onda para ouvir a partir daí e carrega em «Cortar aqui» onde começa cada música ou take.');
      spRender();
    } catch (e) {
      if (seq !== spSeq) return;
      if (e.status === 401) clearSession();
      spStatus(e.message || String(e), null);
    }
  }
  function spFree() {
    if (!SP) return;
    if (SP.el) { SP.el.pause(); SP.el.removeAttribute('src'); }
    if (SP.url) URL.revokeObjectURL(SP.url);
    SP.buf = null; SP.src = null;
  }
  function spStatus(msg, pct) {
    $('#sp-status').textContent = msg || '';
    $('#sp-bar').hidden = pct == null;
    if (pct != null) $('#sp-bar span').style.width = Math.round(pct * 100) + '%';
  }
  function spProfiles() {
    const def = ['leve', 'normal', 'estudio'].includes(SP.t.profile) ? SP.t.profile : (store.get('profile') && store.get('profile') !== 'original' ? store.get('profile') : 'normal');
    $('#sp-profiles').innerHTML = ['leve', 'normal', 'estudio'].map((k) => `
      <label class="profile"><input type="radio" name="sp-profile" value="${k}"${k === def ? ' checked' : ''}>
        <strong>${esc(PROFILES[k].label)}</strong><span>${esc(PROFILES[k].desc)}</span></label>`).join('');
    $('#sp-q').hidden = false;
  }

  // --- Clips (segmentos entre cortes) ---
  const spColor = (i) => SP_COLORS[Math.max(0, spKept().indexOf(SP.segs[i])) % SP_COLORS.length]; // cor pelo número do clip
  const spSegAt = (t) => { const s = SP.segs; for (let i = 0; i < s.length; i++) if (t < s[i].b) return i; return s.length - 1; };
  const spKept = () => SP.segs.filter((s) => s.keep);
  const fmtDurP = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), x = s - m * 60; return `${m}:${x < 10 ? '0' : ''}${x.toFixed(1).replace('.', ',')}`; };
  function spDefaultName(s) { return `${SP.t.name} – parte ${spKept().indexOf(s) + 1}`; }
  const spName = (s) => (s.name || '').replace(/[\/\\]/g, '-').replace(/\s+/g, ' ').trim() || spDefaultName(s);

  function spCutAt(t) {
    if (!SP || !SP.ready) return;
    t = Math.round(t * 10) / 10;
    const i = spSegAt(t), s = SP.segs[i];
    if (t - s.a < 1 || s.b - t < 1) { toast(t < 1 || SP.dur - t < 1 ? 'Muito perto do princípio ou do fim.' : 'Já há um corte aí perto.'); return; }
    SP.segs.splice(i + 1, 0, { a: t, b: s.b, name: '', keep: s.keep });
    s.b = t;
    SP.sel = i;
    spRender();
  }
  function spUncut(c) {
    const s = SP.segs[c], n = SP.segs[c + 1]; if (!s || !n) return;
    s.b = n.b; s.name = s.name || n.name; s.keep = s.keep || n.keep;
    SP.segs.splice(c + 1, 1);
    SP.sel = -1;
    spRender();
  }
  function spMoveCut(c, t) {
    const s = SP.segs[c], n = SP.segs[c + 1]; if (!s || !n) return;
    t = Math.max(s.a + 1, Math.min(n.b - 1, Math.round(t * 10) / 10));
    s.b = n.a = t;
  }

  // Sugestões: zonas mais baixas do que a música (silêncio ou conversa) durante pelo menos 4 s.
  // Pausas compridas ficam como bocados por guardar (a conversa entre takes); as curtas levam um corte ao meio.
  function spSuggest() {
    const lv = SP.lv, n = Math.min(lv.length, Math.floor(SP.dur / SP_BUCKET));
    const W = 20; // média de 1 s
    const db = new Float32Array(n);
    let acc = 0;
    for (let i = 0; i < n; i++) { acc += lv[i]; if (i >= W) acc -= lv[i - W]; db[i] = 20 * Math.log10(acc / Math.min(i + 1, W) + 1e-5); }
    const sorted = Array.from(db).sort((a, b) => a - b), q = (p) => sorted[Math.floor(p * (n - 1))];
    const lo = q(0.05), hi = q(0.85);
    if (hi - lo < 6) return null; // sem diferença clara entre música e pausas
    const thr = lo + (hi - lo) * 0.4, minQ = 4 / SP_BUCKET;
    const quiet = [];
    for (let i = 0; i < n;) {
      if (db[i] >= thr) { i++; continue; }
      let j = i; while (j < n && db[j] < thr) j++;
      if (j - i >= minQ) quiet.push([i * SP_BUCKET, j * SP_BUCKET]);
      i = j;
    }
    const segs = [];
    let a = 0, tailOff = false;
    const push = (b, keep) => { if (b - a >= 1) segs.push({ a, b, name: '', keep }); a = b; };
    quiet.forEach(([q0, q1]) => {
      if (q0 <= 0.5) push(Math.max(1, q1 - 1.5), false); // pausa no princípio: fica de fora
      else if (q1 >= SP.dur - 1) { push(Math.min(SP.dur - 1, q0 + 1.5), true); tailOff = true; } // pausa no fim
      else if (q1 - q0 >= 12) { push(q0 + 1.5, true); push(q1 - 1.5, false); } // conversa entre takes: fica de fora
      else push((q0 + q1) / 2, true);
    });
    if (SP.dur - a >= 1) segs.push({ a, b: SP.dur, name: '', keep: !tailOff });
    else if (segs.length) segs[segs.length - 1].b = SP.dur;
    segs.forEach((s) => { if (s.keep && s.b - s.a < 20) s.keep = false; }); // bocados muito curtos: provavelmente barulho
    return segs.length > 1 ? segs : null;
  }

  // --- Desenho ---
  function spCanvas(c) {
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }
  function spLevel(t0, t1) {
    const lv = SP.lv, i0 = Math.max(0, Math.floor(t0 / SP_BUCKET)), i1 = Math.min(lv.length, Math.max(i0 + 1, Math.ceil(t1 / SP_BUCKET)));
    let m = 0; for (let i = i0; i < i1; i++) if (lv[i] > m) m = lv[i];
    return Math.min(1, Math.sqrt(m / SP.peak));
  }
  function spBars(ctx, w, top, bh, v0, span, bw) {
    const css = getComputedStyle(spDlg), muted = css.getPropertyValue('--muted').trim(), line = css.getPropertyValue('--line').trim();
    const mid = top + bh / 2;
    for (let px = 0; px < w; px += bw + 1) {
      const t0 = v0 + px / w * span, t1 = v0 + (px + bw + 1) / w * span;
      if (t0 >= SP.dur) break;
      const done = SP.lv && t0 < SP.peaksTo;
      const hh = Math.max(1, (done ? spLevel(t0, t1) : 0.04) * bh / 2 * 0.96);
      const i = spSegAt(t0), s = SP.segs[i];
      ctx.fillStyle = !done ? line : s.keep ? spColor(i) : muted;
      ctx.globalAlpha = done && !s.keep ? 0.45 : 1;
      ctx.fillRect(px, mid - hh, bw, hh * 2);
    }
    ctx.globalAlpha = 1;
  }
  function spDraw() {
    if (!SP || !spDlg.open) return;
    const css = getComputedStyle(spDlg), ink = css.getPropertyValue('--ink').trim(), muted = css.getPropertyValue('--muted').trim(),
      acc = css.getPropertyValue('--accent').trim(), red = css.getPropertyValue('--danger').trim(), surf = css.getPropertyValue('--surface').trim();
    // Vista de perto
    let { ctx, w, h } = spCanvas($('#sp-wave'));
    const v0 = SP.v0, span = SP.span || 1, X = (t) => (t - v0) / span * w;
    const top = 22, bh = h - top - 18;
    if (!SP.ready) {
      ctx.fillStyle = muted; ctx.font = '500 13px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('A preparar a forma de onda…', w / 2, h / 2 + 4);
      spCanvas($('#sp-over'));
      return;
    }
    SP.segs.forEach((s, i) => {
      const a = Math.max(0, X(s.a)), b = Math.min(w, X(s.b)); if (b <= 0 || a >= w) return;
      if (s.keep) { ctx.fillStyle = spColor(i); ctx.globalAlpha = 0.1; ctx.fillRect(a, top, b - a, bh); ctx.globalAlpha = 1; }
    });
    spBars(ctx, w, top, bh, v0, span, 2);
    // Etiquetas dos clips
    ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    SP.segs.forEach((s, i) => {
      const a = Math.max(0, X(s.a)) + 4, b = Math.min(w, X(s.b)) - 4; if (b - a < 18) return;
      const k = spKept().indexOf(s);
      const label = s.keep ? `${k + 1}${s.name ? ' · ' + s.name : ''}` : 'fora';
      const full = ctx.measureText(label).width + 12;
      if (!s.keep && full > b - a) return; // "fora" não cabe: fica só a cor cinzenta
      const tw = Math.min(b - a, full);
      ctx.fillStyle = s.keep ? spColor(i) : muted; ctx.globalAlpha = s.keep ? 1 : 0.5;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(a, 3, tw, 16, 8) : ctx.rect(a, 3, tw, 16); ctx.fill(); ctx.globalAlpha = 1;
      ctx.save(); ctx.beginPath(); ctx.rect(a, 3, tw - 6, 16); ctx.clip();
      ctx.fillStyle = '#fff'; ctx.fillText(label, a + 6, 11.5); ctx.restore();
    });
    // Cortes
    SP.segs.slice(1).forEach((s, c) => {
      const x = X(s.a); if (x < -8 || x > w + 8) return;
      const sel = c === SP.sel;
      ctx.fillStyle = sel ? acc : ink;
      ctx.fillRect(x - (sel ? 1.5 : 1), top - 2, sel ? 3 : 2, bh + 4);
      ctx.beginPath(); ctx.arc(x, top + bh + 6, sel ? 7 : 5, 0, Math.PI * 2); ctx.fill();
      if (sel) { ctx.fillStyle = surf; ctx.beginPath(); ctx.arc(x, top + bh + 6, 2.5, 0, Math.PI * 2); ctx.fill(); }
    });
    // Onde se está a ouvir
    const px = X(SP.cur);
    if (px >= 0 && px <= w) {
      ctx.fillStyle = red; ctx.fillRect(px - 1, top - 4, 2, bh + 8);
      ctx.beginPath(); ctx.moveTo(px - 5, top - 6); ctx.lineTo(px + 5, top - 6); ctx.lineTo(px, top); ctx.fill();
    }
    ctx.fillStyle = muted; ctx.font = '500 10.5px Inter, system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillText(fmtDur(v0) || '0:00', 2, h - 2);
    ctx.textAlign = 'right'; ctx.fillText(fmtDur(v0 + span), w - 2, h - 2);
    // Gravação inteira, com a janela da vista de perto
    ({ ctx, w, h } = spCanvas($('#sp-over')));
    spBars(ctx, w, 3, h - 6, 0, SP.dur, 1);
    SP.segs.slice(1).forEach((s) => { ctx.fillStyle = ink; ctx.fillRect(s.a / SP.dur * w - 0.5, 0, 1.5, h); });
    if (span < SP.dur) {
      const a = v0 / SP.dur * w, b = (v0 + span) / SP.dur * w;
      ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.strokeRect(a + 0.75, 0.75, Math.max(3, b - a - 1.5), h - 1.5);
    }
    ctx.fillStyle = red; ctx.fillRect(SP.cur / SP.dur * w - 1, 0, 2, h);
  }
  function spTime() {
    $('#sp-time').textContent = SP && SP.dur ? fmtDurP(SP.cur) : '0:00';
    const playing = SP && SP.el && !SP.el.paused;
    $('#sp-play use').setAttribute('href', playing ? '#i-pause' : '#i-play');
    $('#sp-play').setAttribute('aria-label', playing ? 'Pausa' : 'Tocar');
  }
  function spRender() {
    const ok = SP && SP.ready, busy = SP && SP.busy;
    ['#sp-play', '#sp-back', '#sp-fwd', '#sp-cut', '#sp-zin', '#sp-zout'].forEach((s) => { $(s).disabled = !ok || busy; });
    $('#sp-zin').disabled = !ok || busy || SP.span <= SP_ZOOM[SP_ZOOM.length - 1];
    $('#sp-zout').disabled = !ok || busy || SP.span >= SP.dur;
    $('#sp-suggest').disabled = !ok || busy || SP.peaksTo < SP.dur;
    const sel = ok && SP.sel >= 0 && SP.sel < SP.segs.length - 1;
    $('#sp-sel').hidden = !sel || busy;
    if (sel) $('#sp-sel-t').textContent = fmtDurP(SP.segs[SP.sel + 1].a);
    spClips();
    const k = ok ? spKept().length : 0;
    $('#sp-go').disabled = !SP || (!SP.done && (!ok || busy || !k || SP.segs.length < 2));
    if (SP && !SP.done) $('#sp-go').textContent = k ? `Criar ${k} ${k === 1 ? 'clip' : 'clips'}` : 'Criar clips';
    spTime();
    spDraw();
  }
  function spClips() {
    const list = $('#sp-clips');
    if (!SP || !SP.ready || SP.segs.length < 2) {
      list.innerHTML = SP && SP.ready ? '<li class="sp-empty muted">Ainda sem cortes. Cada corte divide a gravação em duas partes; cada parte passa a ser um clip.</li>' : '';
      return;
    }
    const busy = SP.busy || SP.done;
    list.innerHTML = SP.segs.map((s, i) => {
      const k = spKept().indexOf(s);
      return `<li class="sp-clip${s.keep ? '' : ' off'}">
        <span class="sp-dot" style="--c:${s.keep ? spColor(i) : 'var(--muted)'}">${s.keep ? k + 1 : '–'}</span>
        <div class="sp-cmain">
          <input type="text" data-spname="${i}" value="${esc(s.name)}" placeholder="${esc(s.keep ? spDefaultName(s) : 'Fica de fora')}" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="Nome do clip ${k + 1}"${s.keep && !busy ? '' : ' disabled'}>
          <span class="muted num">${fmtDur(s.a) || '0:00'} – ${fmtDur(s.b)} · ${fmtDur(s.b - s.a)}</span>
        </div>
        <button type="button" class="icon-btn" data-spplay="${i}" aria-label="Ouvir esta parte"><svg><use href="#i-play"/></svg></button>
        <label class="sp-keep"><input type="checkbox" data-spkeep="${i}"${s.keep ? ' checked' : ''}${busy ? ' disabled' : ''}>Guardar</label>
        <div class="take" data-sptake="${i}" hidden></div>
      </li>`;
    }).join('');
    spTakes();
  }
  // Nomes repetidos (entre os clips ou no ensaio): sugere "take N", como ao carregar.
  function spTakes() {
    const names = SP.r.tracks.filter((x) => x !== SP.t || !$('#sp-del').checked).map((x) => x.name);
    SP.segs.forEach((s, i) => {
      const box = document.querySelector(`[data-sptake="${i}"]`);
      if (!s.keep) { if (box) box.hidden = true; return; }
      const nm = spName(s);
      const sug = s.name.trim() && !SP.busy && !SP.done ? takeSuggestion(nm, names) : null;
      names.push(nm);
      s.take = sug ? sug.name : '';
      if (box) { box.innerHTML = takeHint(sug, `data-sptakeuse="${i}"`); box.hidden = !sug; }
    });
  }

  // --- Ouvir ---
  function spEl() {
    if (!SP.el) {
      const el = SP.el = new Audio(); el.preload = 'auto'; el.playsInline = true;
      el.addEventListener('play', () => { spTime(); requestAnimationFrame(spTick); });
      el.addEventListener('pause', spTime);
    }
    return SP.el;
  }
  function spTick() {
    if (!SP || !SP.el || SP.el.paused) { spTime(); spDraw(); return; }
    SP.cur = SP.el.currentTime;
    if (SP.stopAt && SP.cur >= SP.stopAt) { SP.el.pause(); SP.stopAt = 0; }
    if (SP.span < SP.dur && (SP.cur > SP.v0 + SP.span * 0.95 || SP.cur < SP.v0)) spView(SP.cur - SP.span * 0.1);
    spTime(); spDraw();
    requestAnimationFrame(spTick);
  }
  function spSeek(t) {
    SP.cur = Math.max(0, Math.min(SP.dur - 0.05, t));
    SP.stopAt = 0;
    if (SP.el) try { SP.el.currentTime = SP.cur; } catch (e) { /* ainda sem metadados */ }
    spTime(); spDraw();
  }
  function spView(v0) { SP.v0 = Math.max(0, Math.min(SP.dur - SP.span, v0)); }
  function spZoom(dir) {
    const spans = [SP.dur, ...SP_ZOOM.filter((s) => s < SP.dur * 0.8)];
    let i = spans.findIndex((s) => s <= SP.span + 0.01); if (i < 0) i = 0;
    i = Math.max(0, Math.min(spans.length - 1, i + dir));
    const focus = SP.sel >= 0 && SP.segs[SP.sel + 1] ? SP.segs[SP.sel + 1].a : SP.cur;
    SP.span = spans[i];
    spView(focus - SP.span / 2);
    spRender();
  }

  // --- Gestos na forma de onda: tocar = ouvir dali / escolher um corte; arrastar = andar ou mover o corte ---
  (() => {
    const c = $('#sp-wave');
    let g = null;
    const tAt = (x) => SP.v0 + x / c.clientWidth * SP.span;
    c.addEventListener('pointerdown', (e) => {
      if (!SP || !SP.ready || SP.busy || SP.done) return;
      const r = c.getBoundingClientRect(), x = e.clientX - r.left;
      let cut = -1, best = 16;
      SP.segs.slice(1).forEach((s, i) => { const d = Math.abs((s.a - SP.v0) / SP.span * r.width - x); if (d < best) { best = d; cut = i; } });
      g = { x0: e.clientX, v0: SP.v0, cut, moved: false };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!g) return;
      const dx = e.clientX - g.x0;
      if (!g.moved && Math.abs(dx) < 6) return;
      g.moved = true;
      if (g.cut >= 0) { SP.sel = g.cut; spMoveCut(g.cut, tAt(e.clientX - c.getBoundingClientRect().left)); $('#sp-sel').hidden = false; $('#sp-sel-t').textContent = fmtDurP(SP.segs[g.cut + 1].a); spDraw(); }
      else if (SP.span < SP.dur) { spView(g.v0 - dx / c.clientWidth * SP.span); spDraw(); }
    });
    const end = (e) => {
      if (!g) return;
      const was = g; g = null;
      if (was.moved) { spRender(); return; }
      if (was.cut >= 0) { SP.sel = was.cut; spRender(); return; }
      SP.sel = -1;
      spSeek(tAt(e.clientX - c.getBoundingClientRect().left));
      spRender();
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', () => { g = null; });
    const o = $('#sp-over');
    let og = false;
    const overAt = (e) => { const r = o.getBoundingClientRect(); const t = (e.clientX - r.left) / r.width * SP.dur; spView(t - SP.span / 2); spSeek(t); };
    o.addEventListener('pointerdown', (e) => { if (!SP || !SP.ready || SP.busy) return; og = true; o.setPointerCapture(e.pointerId); overAt(e); });
    o.addEventListener('pointermove', (e) => { if (og) overAt(e); });
    o.addEventListener('pointerup', () => { og = false; });
    o.addEventListener('pointercancel', () => { og = false; });
    window.addEventListener('resize', () => spDraw());
  })();

  $('#sp-play').addEventListener('click', () => {
    if (!SP || !SP.ready) return;
    const el = spEl();
    if (el.paused) { SP.stopAt = 0; try { el.currentTime = SP.cur; } catch (e) { /* ok */ } el.play().catch((e) => toast(e.message)); }
    else el.pause();
  });
  $('#sp-back').addEventListener('click', () => SP && spSeek((SP.el && !SP.el.paused ? SP.el.currentTime : SP.cur) - 5));
  $('#sp-fwd').addEventListener('click', () => SP && spSeek((SP.el && !SP.el.paused ? SP.el.currentTime : SP.cur) + 5));
  $('#sp-zin').addEventListener('click', () => spZoom(1));
  $('#sp-zout').addEventListener('click', () => spZoom(-1));
  $('#sp-cut').addEventListener('click', () => { if (SP) spCutAt(SP.el && !SP.el.paused ? SP.el.currentTime : SP.cur); });
  $('#sp-uncut').addEventListener('click', () => { if (SP && SP.sel >= 0) spUncut(SP.sel); });
  $('#sp-sel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nudge]'); if (!b || !SP || SP.sel < 0) return;
    spMoveCut(SP.sel, SP.segs[SP.sel + 1].a + Number(b.dataset.nudge));
    spSeek(SP.segs[SP.sel + 1].a - 2); // ouve-se o corte logo a seguir
    spRender();
  });
  $('#sp-suggest').addEventListener('click', () => {
    if (!SP || !SP.ready) return;
    const btn = $('#sp-suggest');
    if (SP.segs.length > 1 && !btn.dataset.armed) {
      btn.dataset.armed = '1'; btn.textContent = 'Substituir cortes?';
      setTimeout(() => { delete btn.dataset.armed; btn.textContent = 'Sugerir cortes'; }, 4000);
      return;
    }
    delete btn.dataset.armed; btn.textContent = 'Sugerir cortes';
    const segs = spSuggest();
    if (!segs) { toast('Não encontrei pausas claras. Marca os cortes à mão.'); return; }
    SP.segs = segs; SP.sel = -1;
    const k = spKept().length;
    toast(`${segs.length - 1} ${segs.length === 2 ? 'corte sugerido' : 'cortes sugeridos'}: ${k} ${k === 1 ? 'clip' : 'clips'}. Ouve cada um e acerta o que for preciso.`);
    spRender();
  });
  $('#sp-clips').addEventListener('input', (e) => {
    const i = e.target.dataset.spname; if (i == null || !SP) return;
    SP.segs[i].name = e.target.value;
    spTakes(); spDraw();
  });
  $('#sp-clips').addEventListener('change', (e) => {
    const i = e.target.dataset.spkeep; if (i == null || !SP) return;
    SP.segs[i].keep = e.target.checked;
    spRender();
  });
  $('#sp-clips').addEventListener('click', (e) => {
    if (!SP) return;
    const tk = e.target.closest('[data-sptakeuse]');
    if (tk) { const s = SP.segs[tk.dataset.sptakeuse]; if (s && s.take) { s.name = s.take; spRender(); } return; }
    const p = e.target.closest('[data-spplay]'); if (!p) return;
    const s = SP.segs[p.dataset.spplay];
    if (SP.span < SP.dur) spView(s.a - SP.span * 0.1);
    spSeek(s.a);
    SP.stopAt = s.b;
    spEl().play().catch((err) => toast(err.message));
  });
  $('#sp-del').addEventListener('change', () => SP && SP.ready && spTakes());

  const spClose = () => {
    if (SP && SP.busy) { toast('Espera que os clips fiquem prontos.'); return; }
    spSeq++; spFree(); spDlg.close();
  };
  $('#sp-close').addEventListener('click', spClose);
  spDlg.addEventListener('cancel', (e) => { e.preventDefault(); spClose(); });

  // --- Criar os clips ---
  $('#sp-go').addEventListener('click', async () => {
    if (!SP) return;
    if (SP.done) { spClose(); return; }
    if (SP.busy || !SP.ready) return;
    const { r, t } = SP;
    const clips = spKept().map((s) => ({ s, name: spName(s) }));
    if (!clips.length) return;
    const key = SP.mp3 ? null : (($('input[name="sp-profile"]:checked') || {}).value || 'normal');
    const del = $('#sp-del').checked;
    const live = !DEMO && !t.demo;
    if (SP.el) SP.el.pause();
    SP.busy = true; SP.sel = -1; spRender();
    let wakeLock = null;
    try { wakeLock = navigator.wakeLock && await navigator.wakeLock.request('screen'); } catch (e) { /* opcional */ }
    let ok = 0, parentId = null;
    try {
      // Gravações soltas: os clips vão para um ensaio com a data da gravação.
      if (live) parentId = r.loose ? await ensureRehearsalFolder(r.date, 'Ensaio') : r.id;
      for (const [n, c] of clips.entries()) {
        const head = clips.length > 1 ? `Clip ${n + 1} de ${clips.length}` : 'Clip';
        const p0 = n / clips.length, p1 = (n + 1) / clips.length;
        let blob, profile;
        if (SP.mp3) {
          const [x0, x1] = mp3Range(SP.mp3, c.s.a, c.s.b);
          blob = SP.src.slice(x0, x1, 'audio/mpeg');
          profile = t.profile || 'original';
        } else {
          spStatus(`${head}: a comprimir…`, p0);
          blob = (await encodeRange(SP.buf, key, c.s.a, c.s.b, (p) => spStatus(`${head}: a comprimir… ${Math.round(p * 100)}%`, p0 + (p1 - p0) * (live ? 0.5 : 1) * p))).blob;
          profile = key;
        }
        const duration = c.s.b - c.s.a;
        if (live) {
          const base = SP.mp3 ? 0 : 0.5;
          spStatus(`${head}: a enviar para o ${where()}…`, p0 + (p1 - p0) * base);
          await (dbxBand() ? dbxUpload : uploadToDrive)(blob, c.name + '.mp3', parentId,
            { duration: String(Math.round(duration)), profile, originalSize: String(blob.size) },
            (p) => spStatus(`${head}: a enviar… ${Math.round(p * 100)}%`, p0 + (p1 - p0) * (base + (1 - base) * p)));
        } else {
          r.tracks.push({ id: 'sp' + Date.now() + n, name: c.name, duration, size: blob.size, profile, blobUrl: URL.createObjectURL(blob), demo: true });
        }
        ok++;
      }
      if (del) { spStatus('A pôr a gravação inteira nos Apagados…', 1); await deleteTrack(r, t); }
      SP.done = true;
      spStatus(`Pronto: ${ok} ${ok === 1 ? 'clip criado' : 'clips criados'} em ${rehLabel(r)}.${del ? ' A gravação inteira foi para os Apagados.' : ' A gravação inteira ficou como estava.'}`, 1);
      $('#sp-go').textContent = 'Fechar';
      toast(`${ok} ${ok === 1 ? 'clip criado' : 'clips criados'}.`);
      if (live) { S.open.clear(); await load(); const nr = S.rehearsals.find((x) => x.id === parentId); if (nr) S.open.add(nr.id); }
      else { r.tracks.sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true })); S.open.add(r.id); }
      render();
      if (live) syncIndex();
    } catch (e) {
      if (e.status === 401) clearSession();
      spStatus((ok ? `${ok} ${ok === 1 ? 'clip ficou guardado' : 'clips ficaram guardados'}, mas depois houve um erro: ` : '') + (e.message || String(e)), null);
      if (ok) { SP.done = true; $('#sp-go').textContent = 'Fechar'; if (live) load(); }
    } finally {
      SP.busy = false;
      spRender();
      try { wakeLock && wakeLock.release(); } catch (e) { /* ok */ }
    }
  });

  // Demonstração: um "ensaio" sintético com conversa, a mesma música duas vezes e outra música.
  let demoRehUrl = null;
  async function demoRehearsal() {
    if (demoRehUrl) return (await fetch(demoRehUrl)).blob();
    const sr = 22050, plan = [['talk', 5], ['A', 40], ['talk', 14], ['A', 38], ['quiet', 6], ['B', 44], ['talk', 6]];
    const secs = plan.reduce((a, p) => a + p[1], 0);
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(1, sr * secs, sr);
    const noise = ctx.createBuffer(1, sr * 2, sr); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const songs = { A: [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 293.7]], B: [[146.8, 174.6, 220], [130.8, 164.8, 196], [116.5, 146.8, 174.6], [130.8, 164.8, 196]] };
    let t0 = 0;
    plan.forEach(([kind, len]) => {
      if (kind === 'talk') {
        for (let s = t0; s < t0 + len - 0.5; s += 0.7) {
          const src = ctx.createBufferSource(); src.buffer = noise;
          const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 600; f.Q.value = 3;
          const g = ctx.createGain(); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.05 + Math.random() * 0.05, s + 0.1); g.gain.linearRampToValueAtTime(0, s + 0.5);
          src.connect(f).connect(g).connect(ctx.destination); src.start(s); src.stop(s + 0.6);
        }
      } else if (songs[kind]) {
        const ch = songs[kind], beat = kind === 'A' ? 0.5 : 0.42;
        for (let s = t0, bar = 0; s < t0 + len - 0.5; s += beat * 4, bar++) {
          ch[bar % 4].forEach((fr) => {
            const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
            const g = ctx.createGain(); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.06, s + 0.03); g.gain.exponentialRampToValueAtTime(0.02, s + beat * 4);
            o.connect(g).connect(ctx.destination); o.start(s); o.stop(s + beat * 4);
          });
          for (let b = 0; b < 4; b++) {
            const tb = s + b * beat;
            const k = ctx.createOscillator(); k.frequency.setValueAtTime(110, tb); k.frequency.exponentialRampToValueAtTime(40, tb + 0.15);
            const kg = ctx.createGain(); kg.gain.setValueAtTime(0.6, tb); kg.gain.exponentialRampToValueAtTime(0.001, tb + 0.22);
            k.connect(kg).connect(ctx.destination); k.start(tb); k.stop(tb + 0.25);
            const hs = ctx.createBufferSource(); hs.buffer = noise; const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 6000;
            const hg = ctx.createGain(); hg.gain.setValueAtTime(0.12, tb + beat / 2); hg.gain.exponentialRampToValueAtTime(0.001, tb + beat / 2 + 0.06);
            hs.connect(hf).connect(hg).connect(ctx.destination); hs.start(tb + beat / 2); hs.stop(tb + beat / 2 + 0.08);
          }
        }
      }
      t0 += len;
    });
    const buf = await new Promise((res, rej) => { const p = ctx.startRendering(); if (p && p.then) p.then(res, rej); else ctx.oncomplete = (e) => res(e.renderedBuffer); });
    const blob = wavBlob([buf.getChannelData(0)], sr);
    demoRehUrl = URL.createObjectURL(blob);
    return blob;
  }

  // ---------- Bandas: trocar, mudar o nome, criar ----------
  // O nome da banda no topo abre esta folha. Cada banda tem a sua pasta no Drive, os seus ensaios e o seu link da banda.
  const bandDlg = $('#band');
  function renderBands() {
    const list = READONLY ? bandLinks : bands;
    $('#band-h').textContent = READONLY ? 'Bandas neste telemóvel' : 'As tuas bandas';
    $('#band-list').innerHTML = list.map((b) => {
      const cur = b.id === folderId;
      return `<li><button type="button" class="band-row${cur ? ' current' : ''}" data-band="${esc(b.id)}" aria-current="${cur}">
        <span class="band-dot" aria-hidden="true"></span><span class="band-row-name">${esc(b.name || (cur ? bandName() : 'Banda'))}</span>${cur ? '<span class="muted">aberta</span>' : ''}</button></li>`;
    }).join('');
    $('#band-form').hidden = READONLY || !folderId;
    renderBandNew();
    $('#band-join').hidden = !READONLY;
    $('#band-owner').hidden = !READONLY;
    const me = READONLY ? (fb && fb.email) || '' : (hasToken() || fb) ? userEmail || (fb && fb.email) || '' : '';
    $('#band-me').hidden = DEMO || MODE === 'listen' || !(READONLY ? fb : hasToken() || fb);
    $('#band-me-email').textContent = me || 'a tua conta Google';
    $('#band-input').value = bandName();
    renderBandDbx();
  }
  // Dropbox no menu da banda: escolher onde fica a banda nova, ligar ou desligar a conta.
  function renderBandDbx() {
    const on = DBX_ON && (hasToken() || !!fb);
    $('#band-new-where-row').hidden = !on;
    $('#band-dbx').hidden = !on;
    if (!on) return;
    const n = bands.filter((b) => isDbx(b.id)).length;
    $('#band-dbx-txt').innerHTML = DBX.connected()
      ? `Dropbox ligado${DBX.email() ? ' como <strong>' + esc(DBX.email()) + '</strong>' : ''}.`
      : n ? 'Tens bandas no Dropbox, mas o Dropbox não está ligado neste telemóvel.' : 'Também podes guardar as gravações de uma banda no teu Dropbox.';
    $('#band-dbx-btn').textContent = DBX.connected() ? 'Desligar Dropbox' : 'Ligar Dropbox';
    $('#band-dbx-btn').classList.toggle('danger', DBX.connected());
    delete $('#band-dbx-btn').dataset.armed;
  }
  $('#band-dbx-btn').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!DBX.connected()) { DBX.connect(null).catch((err) => { $('#band-status').textContent = err.message; }); return; }
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Desligar? As bandas do Dropbox deixam de abrir aqui.'; return; }
    b.disabled = true;
    await DBX.disconnect();
    b.disabled = false;
    bandDlg.close();
    toast('Dropbox desligado. As gravações continuam no teu Dropbox.');
    load();
  });
  $('#band-btn').addEventListener('click', () => {
    $('#band-status').textContent = '';
    $('#band-new-input').value = '';
    $('#band-go').disabled = false; $('#band-new-go').disabled = false;
    renderBands();
    bandDlg.showModal();
    loadPlan().then(() => { if (bandDlg.open) renderBandNew(); });
  });
  $('#band-close').addEventListener('click', () => bandDlg.close());
  // Terminar sessão: esquece neste telemóvel o login Google (Drive) e o do Firebase e volta ao ecrã de entrada.
  // Não revoga a autorização da app na conta Google, para não perder o acesso às gravações já carregadas.
  $('#band-logout').addEventListener('click', () => {
    if (!confirm('Terminar sessão neste telemóvel?')) return;
    clearSession();
    DBX.forget();
    ['fb.owner', 'fb.band', 'author', 'email', 'folderId', 'bandName', 'bands', 'origFolder', 'delFolder'].forEach((k) => store.set(k, null));
    try { Object.keys(localStorage).filter((k) => /^sb\.(fsIndex|bandDoc|registered)\./.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignora */ }
    store.set('loggedOut', '1');
    location.replace(location.pathname);
  });

  function switchBand(id) {
    if (id === folderId) { bandDlg.close(); return; }
    if (READONLY) { location.href = bandLink(id); return; }
    audio.pause(); audio.removeAttribute('src'); S.current = null; $('#player').hidden = true;
    folderId = id;
    if (!DEMO) { store.set('folderId', id); store.set('bandName', bandName()); }
    indexId = ''; bandPublic = null; trashInfo = null; CM.list = []; CM.band = null; CM.loaded = false;
    S.rehearsals = []; S.open.clear(); S.openSongs.clear(); S.noFolder = false;
    bandDlg.close();
    window.scrollTo(0, 0);
    load();
  }
  $('#band-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-band]'); if (b) switchBand(b.dataset.band);
  });

  const cleanName = (v) => v.replace(/\s+/g, ' ').trim();
  $('#band-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cleanName($('#band-input').value);
    if (!name) { $('#band-status').textContent = 'Escreve um nome.'; return; }
    if (name === bandName()) { bandDlg.close(); return; }
    $('#band-go').disabled = true;
    $('#band-status').textContent = 'A guardar…';
    try {
      // O id da pasta não muda, por isso o link da banda continua a ser o mesmo.
      if (!DEMO && folderId && dbxBand()) {
        dbxNeed();
        const f = await DBX.move(dbxFolderId(folderId), '/' + dbxSafe(name));
        dbxPath[dbxFolderId(folderId)] = f.path_display;
        const b = bands.find((x) => x.id === folderId); if (b) b.path = f.path_display;
        const m = dbxMeta[folderId] || await dbxLoadMeta(); m.bandName = name; await dbxSaveMeta();
        // Os caminhos das gravações mudaram: volta a ler a lista.
        S.rehearsals.forEach((r) => { r.path = ''; r.tracks.forEach((t) => { t.path = ''; }); });
        load();
      } else if (!DEMO && folderId && hasToken()) await driveUpdate(folderId, { name: `Soundbite – ${name}`, appProperties: { bandName: name }, properties: { bandName: name } });
      rememberBandName(folderId, name);
      if (!DEMO) store.set('bandName', name);
      bandDlg.close();
      render();
      syncIndex();
      toast('Nome da banda mudado.');
    } catch (err) {
      if (err.status === 401) clearSession();
      $('#band-status').textContent = err.message;
      $('#band-go').disabled = false;
    }
  });

  async function newBand(name, where) {
    if (DEMO) { const id = 'demo-' + Date.now(); bands.push({ id, name }); return id; }
    if (where === 'dropbox') {
      // Ainda sem Dropbox ligado: vai ao Dropbox e, no regresso, cria a banda (ver "Regresso do Dropbox" no arranque).
      if (!DBX.connected()) { await DBX.connect({ action: 'newBand', name }); return new Promise(() => {}); }
      const id = await dbxCreateBand(name);
      rememberBandName(id, name);
      return id;
    }
    if (!hasToken()) await signIn();
    const id = await createRootFolder(name);
    rememberBandName(id, name);
    return id;
  }
  $('#band-new-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cleanName($('#band-new-input').value);
    if (!name) { $('#band-status').textContent = 'Escreve o nome da banda nova.'; return; }
    if (bands.some((b) => b.name.toLowerCase() === name.toLowerCase())) { $('#band-status').textContent = 'Já tens uma banda com esse nome.'; return; }
    if (!canAddBand() && !(await loadPlan())) { openPlan(); return; }
    $('#band-new-go').disabled = true;
    $('#band-status').textContent = 'A criar a banda…';
    try {
      const id = await newBand(name, $('#band-new-where') ? $('#band-new-where').value : 'drive');
      bands.sort((a, b) => a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' }));
      switchBand(id);
      toast(`Banda “${name}” criada. Já podes carregar gravações.`);
    } catch (err) {
      if (err.status === 401) clearSession();
      $('#band-status').textContent = err.message;
      $('#band-new-go').disabled = false;
    }
  });

  // Modo banda: abrir outro link da banda (fica na lista deste telemóvel).
  function bandIdFrom(v) {
    let id = '';
    try { id = new URL(v).searchParams.get('banda') || ''; } catch (err) { /* não é um endereço */ }
    if (!id && /^[\w-]{20,}$/.test(v)) id = v;
    return id;
  }
  $('#band-join').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = bandIdFrom($('#band-join-input').value.trim());
    if (!id) { $('#band-status').textContent = 'Esse não parece um link da banda.'; return; }
    location.href = bandLink(id);
  });

  // ---------- Partilhar ----------
  // Partilha do Drive "qualquer pessoa com o link" com papel de leitor: quem tem o link ouve e descarrega,
  // mas o Drive não o deixa mudar nada. Para a banda partilha-se a pasta toda; para um amigo, só uma gravação.
  const demoShared = new Set();
  // Dropbox: uma gravação é "pública" se tem link partilhado; a banda, se está marcada como partilhada (tem membros).
  async function isPublic(id) {
    if (DEMO) return demoShared.has(id);
    if (isDbx(id)) {
      dbxNeed();
      if (id.startsWith('dbx-')) return !!(dbxMeta[id] || await dbxLoadMeta(id)).shared;
      if (!dbxMeta[folderId]) await dbxLoadMeta();
      return !!dbxFile(id).url;
    }
    const r = await driveGet(`/files/${encodeURIComponent(id)}/permissions`, { fields: 'permissions(id,type,role)' });
    return (r.permissions || []).some((p) => p.type === 'anyone');
  }
  async function setPublic(id, on) {
    if (DEMO) { on ? demoShared.add(id) : demoShared.delete(id); return; }
    if (isDbx(id)) {
      dbxNeed();
      if (id.startsWith('dbx-')) { await dbxShareBand(on); return; }
      if (on) await dbxLinkFor(id);
      else {
        await dbxUnlinkFor(id);
        // Os membros ouvem pelo mesmo link: se a banda tem membros, cria logo outro (o antigo, enviado a amigos, morre).
        if (dbxMeta[folderId] && dbxMeta[folderId].shared) await dbxLinkFor(id);
      }
      const t = S.rehearsals.flatMap((r) => r.tracks).find((x) => x.id === id);
      if (t) t.url = t.link = dbxFile(id).url || '';
      if (dbxMeta[folderId] && dbxMeta[folderId].shared) syncIndex(true);
      return;
    }
    const auth = { Authorization: 'Bearer ' + await token() };
    const u = `${API}/files/${encodeURIComponent(id)}/permissions`;
    const res = on
      ? await fetch(u + '?fields=id', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
        body: JSON.stringify({ role: 'reader', type: 'anyone', allowFileDiscovery: false }) })
      : await fetch(u + '/anyoneWithLink', { method: 'DELETE', headers: auth });
    if (!res.ok && !(!on && res.status === 404)) throw await driveError(res);
  }

  const shDlg = $('#share');
  let sharing = null;
  function openBandShare() { openShare({ kind: 'band', id: folderId, name: bandName() }); }
  function openListenShare(rehId, trackId) {
    const r = S.rehearsals.find((x) => x.id === rehId); if (!r) return;
    const t = r.tracks.find((x) => x.id === trackId); if (!t) return;
    openShare({ kind: 'track', id: t.id, name: t.name, reh: r });
  }
  async function openShare(o) {
    sharing = Object.assign({ on: false, busy: true, bandOn: false }, o);
    const band = o.kind === 'band';
    $('#sh-h').textContent = band ? 'Partilhar com a banda' : 'Ouve isto';
    $('#sh-intro').innerHTML = band
      ? '<p>Um link para mandares no grupo da banda. Quem o abrir vê todos os ensaios e pode <strong>ouvir e descarregar</strong>, sem conta Google.</p><p>Não consegue mudar nomes, apagar nem carregar nada: o próprio Google Drive não deixa.</p>'
      : `<p>Um link direto para <strong>${esc(o.name)}</strong>. Abre uma página só com esta gravação e um botão de play, sem login. Não mostra os outros ensaios.</p>`;
    renderShare('A verificar…');
    shDlg.showModal();
    try {
      if (!DEMO && !hasToken()) { const e = new Error('A sessão Google terminou.'); e.status = 401; throw e; }
      if (!DEMO && isDbx(o.id) && sharing.kind !== 'band') { dbxNeed(); await dbxLoadMeta(); }
      sharing.on = await isPublic(o.id);
      if (!band) {
        sharing.bandOn = !!folderId && await isPublic(folderId).catch(() => false);
        // Quem abre o link vê o nome da gravação, do ensaio e da banda (guardados como propriedades públicas do ficheiro).
        if (!sharing.on) await enableShare();
      }
      sharing.busy = false; renderShare();
    } catch (e) { shareError(e); }
  }
  async function enableShare() {
    const o = sharing;
    o.busy = true; renderShare('A criar o link…');
    await setPublic(o.id, true);
    if (!DEMO && !isDbx(o.id)) {
      const props = o.kind === 'band' ? { bandName: bandName() } : { band: bandName(), reh: o.reh.title, date: o.reh.date };
      await driveUpdate(o.id, { properties: props }).catch(() => {});
    }
    if (o.kind === 'band') { bandPublic = true; await syncIndex(true); }
    o.on = true; o.busy = false;
  }
  function shareError(e) {
    if (!sharing) return;
    sharing.busy = false;
    if (e.status === 401) { clearSession(); renderShare('A sessão Google terminou. Fecha, entra outra vez e volta a tentar.'); }
    else renderShare(e.message || String(e));
  }
  // "Ouve isto" do Dropbox: não há como ler o ficheiro sem login, por isso o link da app leva o link partilhado e os nomes.
  function dbxListenLink(o) {
    const u = new URL(APP_URL);
    u.searchParams.set('ouvir', 'dbx');
    u.searchParams.set('u', dbxFile(o.id).url || '');
    u.searchParams.set('n', o.name);
    u.searchParams.set('s', [bandName(), o.reh && o.reh.title, o.reh && o.reh.date].filter(Boolean).join('|'));
    return u.toString();
  }
  const shareUrl = () => sharing.kind === 'band' ? bandLink(sharing.id) : isDbx(sharing.id) ? dbxListenLink(sharing) : listenLink(sharing.id);
  function renderShare(status) {
    const o = sharing; if (!o) return;
    $('#sh-status').textContent = status || (o.on
      ? (o.kind === 'band' ? 'O link da banda está ligado.' : (o.bandOn ? 'Link pronto. (Os membros da banda também a ouvem na app.)' : 'Link pronto.'))
      : (o.kind === 'band' ? 'A pasta ainda é privada: só tu a vês.' : 'Este link está desligado.'));
    $('#sh-link').value = o.on ? shareUrl() : '';
    $('#sh-linkrow').hidden = !o.on;
    $('#sh-on').hidden = o.on;
    $('#sh-on').textContent = o.kind === 'band' ? 'Criar link da banda' : 'Ligar o link outra vez';
    $('#sh-send').hidden = !o.on;
    $('#sh-off').hidden = !o.on;
    $('#sh-off').textContent = o.kind === 'band' ? 'Desligar o link da banda' : 'Desligar este link';
    ['#sh-on', '#sh-send', '#sh-off', '#sh-copy'].forEach((s) => { $(s).disabled = o.busy; });
  }
  $('#sh-close').addEventListener('click', () => shDlg.close());
  $('#sh-on').addEventListener('click', () => enableShare().then(() => renderShare()).catch(shareError));
  $('#sh-off').addEventListener('click', async () => {
    const o = sharing; o.busy = true; renderShare('A desligar…');
    try { await setPublic(o.id, false); if (o.kind === 'band') bandPublic = false; o.on = false; o.busy = false; renderShare(o.kind === 'band' ? 'Link desligado. Quem o tinha deixou de ver as gravações.' : 'Link desligado.'); }
    catch (e) { shareError(e); }
  });
  async function copyLink() {
    const url = shareUrl();
    try { await navigator.clipboard.writeText(url); toast('Link copiado.'); }
    catch (e) { const i = $('#sh-link'); i.select(); try { document.execCommand('copy'); toast('Link copiado.'); } catch (x) { toast('Seleciona o link e copia-o.'); } }
  }
  $('#sh-copy').addEventListener('click', copyLink);
  $('#sh-send').addEventListener('click', async () => {
    const o = sharing;
    const data = o.kind === 'band'
      ? { title: `${bandName()} · ensaios`, text: `Gravações dos ensaios de ${bandName()}:`, url: shareUrl() }
      : { title: o.name, text: `Ouve isto: ${o.name}`, url: shareUrl() };
    if (navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    copyLink();
  });
  $('#btn-share').addEventListener('click', openMembers);

  // ---------- Membros da banda ----------
  // O dono adiciona cada membro pelo email da conta Google. Isso: 1) põe o email na lista de membros no Firestore,
  // que é o que dá acesso aos ensaios e aos comentários; 2) partilha a pasta no Drive com esse email (só ver), para o
  // membro também a ter em "Partilhados comigo"; 3) deixa a pasta "qualquer pessoa com o link", que é o que deixa a app
  // do membro tocar o som. Remover faz o contrário; quando não sobra nenhum membro a pasta volta a ser privada.
  const mbDlg = $('#members');
  const MB = { list: [], busy: false, band: null };
  // Criar banda nova: no plano grátis só há 1 banda tua; a partir daí aparece o plano Banda em vez do formulário.
  function renderBandNew() {
    const limit = !READONLY && !canAddBand();
    $('#band-new-form').hidden = READONLY || limit;
    $('#band-upsell').hidden = !limit;
    $('#band-plan').hidden = READONLY || !PLAN.banda;
  }
  const demoMembers = {};
  const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  async function openMembers() {
    MB.band = folderId; MB.list = []; MB.busy = true;
    $('#mb-h').textContent = 'Membros de ' + bandName();
    $('#mb-email').value = '';
    $('#mb-link').value = bandLink(folderId);
    renderMembers('A carregar…');
    mbDlg.showModal();
    try {
      if (DEMO) MB.list = (demoMembers[folderId] = demoMembers[folderId] || ['ines.baixo@gmail.com', 'rui.bateria@gmail.com']).slice();
      else {
        if (!hasToken()) { const e = new Error('A sessão Google terminou.'); e.status = 401; throw e; }
        await claimBand(folderId);
        MB.list = (await fsList(`${await bandPath(folderId)}/members`)).map((d) => fsVal((d.fields || {}).email) || d.name.split('/').pop()).sort();
        // Pastas que tinham o link da banda antigo (sem login) e ainda não têm membros: deixam de estar públicas.
        if (!MB.list.length && await isPublic(folderId).catch(() => false)) { await setPublic(folderId, false); bandPublic = false; }
      }
      MB.busy = false; renderMembers();
    } catch (e) { MB.busy = false; renderMembers(membersError(e)); }
  }
  function membersError(e) {
    if (e.status === 401 && !e.needLogin) { clearSession(); return 'A sessão Google terminou. Fecha, entra outra vez e volta a tentar.'; }
    return fbProblem(e);
  }
  // Traduz os erros do Firebase para o passo do GUIA.md ("Banda e comentários") que falta, com o texto original no fim.
  function fbProblem(e) {
    const m = (e && e.message) || String(e);
    if (e && e.planLimit) return m;
    const why = /does not exist|NOT_FOUND/i.test(m) && e.status === 404 ? 'Falta criar a base de dados Firestore (passo 1 do GUIA, “Banda e comentários”).'
      : /has not been used|is disabled|SERVICE_DISABLED/i.test(m) ? 'A Cloud Firestore API ainda não está ligada neste projeto (cria a base de dados, passo 1, ou espera uns minutos).'
      : /API.?key|referer|API_KEY|are blocked/i.test(m) ? 'A chave do Firebase não pode usar a Cloud Firestore API (passo 4: junta-a à lista da chave).'
      : /permission/i.test(m) || e.status === 403 ? 'As regras do Firestore não deixam (passo 2: cola as regras de firestore.rules e carrega em Publicar).'
      : /audience|INVALID_IDP/i.test(m) ? 'O Firebase não aceita o login Google desta app (põe o ID de cliente em Authentication > Google > Lista de IDs de cliente permitidos).'
      : e.status === 404 ? 'O Firebase não encontrou o que procurava (passo 1 do GUIA).' : '';
    return why ? `${why} [${m}]` : m;
  }
  function renderMembers(status) {
    const n = MB.list.length;
    $('#mb-list').innerHTML = n ? MB.list.map((m) => `<li class="mb-item"><span class="mb-email">${esc(m)}</span><button type="button" class="icon-btn cm-del" data-mb-del="${esc(m)}" aria-label="Remover ${esc(m)}"><svg><use href="#i-trash"/></svg></button></li>`).join('')
      : `<li class="cm-empty muted">${MB.busy ? '' : 'Ainda não há membros. Adiciona o email de cada pessoa da banda.'}</li>`;
    $('#mb-status').textContent = status || '';
    $('#mb-invite').hidden = !n;
    $('#mb-send').hidden = !n;
    ['#mb-add', '#mb-send', '#mb-copy'].forEach((s) => { $(s).disabled = MB.busy; });
  }
  async function shareFolderWith(email, on) {
    if (dbxBand()) return; // no Dropbox não há partilha por email numa App folder: os membros ouvem pelos links
    const auth = { Authorization: 'Bearer ' + await token() };
    const u = `${API}/files/${encodeURIComponent(folderId)}/permissions`;
    if (on) {
      const res = await fetch(u + '?sendNotificationEmail=false&fields=id', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth), body: JSON.stringify({ role: 'reader', type: 'user', emailAddress: email }) });
      if (!res.ok) throw await driveError(res);
      return;
    }
    const r = await driveGet(`/files/${encodeURIComponent(folderId)}/permissions`, { fields: 'permissions(id,type,emailAddress)' });
    for (const p of (r.permissions || []).filter((x) => x.type === 'user' && (x.emailAddress || '').toLowerCase() === email)) {
      const res = await fetch(`${u}/${encodeURIComponent(p.id)}`, { method: 'DELETE', headers: auth });
      if (!res.ok && res.status !== 404) throw await driveError(res);
    }
  }
  $('#mb-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#mb-email').value.trim().toLowerCase();
    if (!emailOk(email)) { renderMembers('Escreve um email válido.'); return; }
    if (MB.list.includes(email)) { renderMembers('Esse email já está na lista.'); return; }
    if (MB.band !== folderId) return;
    MB.busy = true; renderMembers('A adicionar…');
    try {
      if (DEMO) demoMembers[folderId].push(email);
      else {
        if (!MB.list.length && !(await isPublic(folderId))) await setPublic(folderId, true);
        bandPublic = true;
        await fsFetch(`${await bandPath(folderId)}/members/${encodeURIComponent(email)}`, { method: 'PATCH', body: JSON.stringify(fsFields({ email, added: new Date() })) });
        await syncIndex(true);
        // Partilha no Drive: um extra. Falha para emails que não são conta Google, e isso não impede o acesso pela app.
        await shareFolderWith(email, true).catch(() => {});
      }
      MB.list.push(email); MB.list.sort();
      $('#mb-email').value = '';
      MB.busy = false; renderMembers(`${email} já pode entrar. Envia-lhe o link da banda.`);
    } catch (err) { MB.busy = false; renderMembers(membersError(err)); }
  });
  $('#mb-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mb-del]'); if (!b) return;
    const email = b.dataset.mbDel;
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.classList.add('armed'); renderMembersStatus(`Toca outra vez para remover ${email}.`); return; }
    MB.busy = true; renderMembers('A remover…');
    try {
      if (DEMO) demoMembers[folderId] = demoMembers[folderId].filter((x) => x !== email);
      else {
        await fsFetch(`${await bandPath(folderId)}/members/${encodeURIComponent(email)}`, { method: 'DELETE' });
        await shareFolderWith(email, false).catch(() => {});
        if (MB.list.length === 1) { await setPublic(folderId, false).catch(() => {}); bandPublic = false; }
      }
      MB.list = MB.list.filter((x) => x !== email);
      MB.busy = false; renderMembers(`${email} deixou de ter acesso à banda.`);
    } catch (err) { MB.busy = false; renderMembers(membersError(err)); }
  });
  function renderMembersStatus(m) { $('#mb-status').textContent = m; }
  $('#mb-close').addEventListener('click', () => mbDlg.close());
  async function copyBandLink() {
    const url = bandLink(folderId);
    try { await navigator.clipboard.writeText(url); toast('Link copiado.'); }
    catch (e) { const i = $('#mb-link'); i.select(); try { document.execCommand('copy'); toast('Link copiado.'); } catch (x) { toast('Seleciona o link e copia-o.'); } }
  }
  $('#mb-copy').addEventListener('click', copyBandLink);
  $('#mb-send').addEventListener('click', async () => {
    const data = { title: `${bandName()} · ensaios`, text: `Ensaios de ${bandName()} na Soundbite. Entra com a tua conta Google:`, url: bandLink(folderId) };
    if (navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    copyBandLink();
  });

  // ---------- Excerto para redes sociais ----------
  // Cartão estilo "story" (nome da gravação, banda, ensaio, data e a forma de onda do excerto), com foto de fundo opcional.
  // O vídeo é gravado no próprio telemóvel em tempo real: o excerto toca, a imagem anima-se ao som e o
  // MediaRecorder junta as duas coisas num MP4 (ou WebM, se o browser não souber fazer MP4). Nada sai do telemóvel
  // até se carregar em Partilhar, que abre o menu de partilha do sistema (Instagram, WhatsApp, etc.).
  const clDlg = $('#clip');
  const clCanvas = $('#cl-canvas');
  const CL = { t: null, r: null, fmt: 'story', len: 30, start: 0, dur: 0, photo: null, photoUrl: null, playing: false,
    recording: false, rec: null, out: null, outUrl: null, src: null, el: null, ac: null, fade: null, an: null, dest: null, wave: null, waveDone: false, seq: 0 };
  const clLogo = new Image(); clLogo.src = 'icons/icon.svg';
  const CL_MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const clMime = () => window.MediaRecorder && MediaRecorder.isTypeSupported ? CL_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '' : '';
  const clText = (id) => $(id).value.trim();
  const clStatus = (m) => { $('#cl-status').textContent = m || ''; };
  const slug = (s) => (s || 'excerto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50) || 'excerto';

  // Barras "em repouso" (imagem parada): uma forma de onda inventada mas sempre igual para a mesma gravação.
  function restLevels(seed, n) {
    let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
    const out = []; let v = 0.5;
    for (let i = 0; i < n; i++) { v = v * 0.55 + rnd() * 0.45; out.push(0.18 + 0.82 * v * (0.55 + 0.45 * Math.sin((i / n) * Math.PI))); }
    return out;
  }
  const CL_BARS = 44;

  function fitText(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let s = text; while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }
  function wrapText(ctx, text, maxW, maxLines) {
    const words = text.split(/\s+/).filter(Boolean); const lines = []; let line = '';
    for (let i = 0; i < words.length; i++) {
      const tryL = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(tryL).width <= maxW || !line) { line = tryL; continue; }
      lines.push(line); line = words[i];
      if (lines.length === maxLines - 1) { line = words.slice(i).join(' '); break; }
    }
    if (line) lines.push(line);
    return lines.map((l, i) => i === lines.length - 1 ? fitText(ctx, l, maxW) : l);
  }

  // Desenha o cartão. p = progresso do excerto (0 a 1) ou null na imagem parada; levels = alturas das barras (0 a 1).
  function drawClip(p, levels) {
    const W = 1080, H = CL.fmt === 'story' ? 1920 : 1080;
    if (clCanvas.height !== H) clCanvas.height = H;
    const ctx = clCanvas.getContext('2d');
    const story = CL.fmt === 'story', M = 80;
    // Fundo: a foto a ocupar tudo, ou um gradiente com as cores da app.
    if (CL.photo) {
      const iw = CL.photo.naturalWidth || CL.photo.width, ih = CL.photo.naturalHeight || CL.photo.height;
      const k = Math.max(W / iw, H / ih), dw = iw * k, dh = ih * k;
      ctx.drawImage(CL.photo, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(10,12,18,.22)'; ctx.fillRect(0, 0, W, H);
    } else {
      const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#3A2410'); g.addColorStop(0.45, '#181B22'); g.addColorStop(1, '#0C0E12');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const rg = ctx.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.9);
      rg.addColorStop(0, 'rgba(240,165,58,.35)'); rg.addColorStop(1, 'rgba(240,165,58,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    }
    // Sombra em cima e em baixo para o texto se ler sobre qualquer foto.
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.25); top.addColorStop(0, 'rgba(0,0,0,.55)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.25);
    const bot = ctx.createLinearGradient(0, H * (story ? 0.45 : 0.25), 0, H); bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,.82)');
    ctx.fillStyle = bot; ctx.fillRect(0, 0, W, H);

    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
    const display = '"Bricolage Grotesque", "Avenir Next", system-ui, sans-serif', body = 'Inter, system-ui, -apple-system, sans-serif';
    // Topo: só o logótipo e o lettering "soundbite" (como no ecrã de arranque: âmbar, com a pinta do i vermelha).
    const ty = story ? 130 : 90, ls = story ? 84 : 72, wx = M + ls + 24, wy = ty + ls / 2;
    if (clLogo.complete && clLogo.naturalWidth) ctx.drawImage(clLogo, M, ty, ls, ls);
    const ws = story ? 44 : 40;
    ctx.font = `800 ${ws}px ${display}`; ctx.textBaseline = 'middle'; ctx.fillStyle = '#F0A53A';
    ctx.fillText('soundb\u0131te', wx, wy);
    const ix = wx + ctx.measureText('soundb').width + ctx.measureText('\u0131').width / 2;
    ctx.fillStyle = '#E5484D'; ctx.beginPath(); ctx.arc(ix, wy - ws * 0.42, ws * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';

    // Em baixo, de baixo para cima: tempos, barra de progresso, espectro, dados do ensaio, título.
    let y = H - (story ? 150 : 80);
    const a = CL.start, len = clipLen();
    ctx.font = `500 28px ${body}`; ctx.globalAlpha = 0.75;
    ctx.fillText(fmtDur(a + (p || 0) * len) || '0:00', M, y);
    ctx.textAlign = 'right'; ctx.fillText(fmtDur(a + len), W - M, y); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    y -= 50;
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(M, y - 3, W - M * 2, 6);
    ctx.fillStyle = '#F0A53A'; ctx.fillRect(M, y - 3, (W - M * 2) * Math.max(0, Math.min(1, p || 0)), 6);
    y -= 36;
    const bh = story ? 190 : 120, gap = 8, bw = (W - M * 2 - gap * (CL_BARS - 1)) / CL_BARS;
    for (let i = 0; i < CL_BARS; i++) {
      const played = p == null || (i + 1) / CL_BARS <= p + 1e-9 || p >= 1;
      const lv = played ? levels[i] : CL.restLv[i] * 0.6;
      const h = Math.max(8, lv * bh), x = M + i * (bw + gap);
      ctx.fillStyle = played ? '#F0A53A' : 'rgba(255,255,255,.35)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y - h, bw, h, bw / 2); else ctx.rect(x, y - h, bw, h);
      ctx.fill();
    }
    y -= bh + (story ? 80 : 56);
    // Dados em colunas, como as estatísticas de uma corrida.
    const stats = [['Ensaio', clText('#cl-t-reh')], ['Data', clText('#cl-t-date')], ['Excerto', fmtDur(len)]].filter((s) => s[1]);
    const cw = (W - M * 2) / Math.max(1, stats.length);
    stats.forEach(([k, v], i) => {
      const x = M + i * cw;
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `600 26px ${body}`; ctx.fillText(k.toUpperCase(), x, y - 58);
      ctx.fillStyle = '#fff'; ctx.font = `800 44px ${display}`; ctx.fillText(fitText(ctx, v, cw - 24), x, y);
    });
    y -= story ? 150 : 140;
    ctx.font = `800 ${story ? 100 : 84}px ${display}`; ctx.fillStyle = '#fff';
    const lines = wrapText(ctx, clText('#cl-t-title') || 'Gravação', W - M * 2, story ? 3 : 2);
    const lh = story ? 104 : 88;
    lines.reverse().forEach((l, i) => ctx.fillText(l, M, y - i * lh));
    // Nome da banda por cima do nome da gravação.
    const band = clText('#cl-t-band');
    if (band) {
      ctx.font = `800 ${story ? 50 : 44}px ${display}`; ctx.globalAlpha = 0.9;
      ctx.fillText(fitText(ctx, band, W - M * 2), M, y - (lines.length - 1) * lh - (story ? 112 : 96));
      ctx.globalAlpha = 1;
    }
  }
  const clipLen = () => Math.min(CL.len, CL.dur || CL.len);

  function clRedraw() { if (!CL.playing && !CL.recording) drawClip(null, clLevels()); }
  function clRender() {
    const busy = CL.recording;
    document.querySelectorAll('#clip [data-fmt]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.fmt === CL.fmt)));
    document.querySelectorAll('#clip [data-len]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.len) === CL.len)));
    const max = Math.max(0, Math.floor((CL.dur || 0) - clipLen()));
    const s = $('#cl-start'); s.max = String(max); s.value = String(Math.min(CL.start, max)); s.disabled = busy || !CL.dur;
    $('#cl-start-l').textContent = `${fmtDur(CL.start) || '0:00'} – ${fmtDur(CL.start + clipLen())}`;
    $('#cl-listen use').setAttribute('href', CL.playing ? '#i-pause' : '#i-play');
    $('#cl-listen span').textContent = CL.playing ? 'Parar' : 'Ouvir';
    $('#cl-listen').disabled = busy || !CL.src;
    $('#cl-make').disabled = busy || !CL.src;
    $('#cl-make').textContent = busy ? 'A gravar…' : CL.out ? 'Criar outra vez' : 'Criar vídeo';
    $('#cl-image').disabled = busy;
    $('#cl-share').hidden = !CL.out || busy; $('#cl-save').hidden = !CL.out || busy; clSaveLink();
    $('#cl-make').hidden = !!CL.out && !busy; $('#cl-image').hidden = !!CL.out && !busy;
    $('#cl-photo-l').textContent = CL.photo ? 'Trocar fotografia' : 'Fotografia de fundo';
    $('#cl-nophoto').hidden = !CL.photo;
    document.querySelectorAll('#clip .cl-seg button, #clip .cl-texts input, #cl-photo, #cl-nophoto').forEach((b) => { b.disabled = busy; });
    clRedraw();
  }
  // Qualquer mudança invalida o vídeo já feito.
  function clDirty(resetWave) { if (resetWave === true) { CL.wave = null; CL.waveDone = false; } if (CL.out) { CL.out = null; if (CL.outUrl) URL.revokeObjectURL(CL.outUrl); CL.outUrl = null; clStatus(''); } clRender(); }

  async function openClip() {
    if (!S.current) return;
    const { reh: r, track: t } = S.current;
    const seq = ++CL.seq;
    const startAt = audio.currentTime || 0;
    audio.pause();
    clStop();
    Object.assign(CL, { t, r, out: null, src: null, wave: null, waveDone: false, dur: t.duration || audio.duration || 0, start: 0 });
    CL.restLv = restLevels(t.id, CL_BARS);
    $('#cl-t-title').value = t.name;
    $('#cl-t-band').value = bandName() === 'Soundbite' ? '' : bandName();
    $('#cl-t-reh').value = r.title || '';
    $('#cl-t-date').value = r.date ? shortDate(r.date) : '';
    CL.start = Math.max(0, Math.floor(startAt));
    if (CL.dur) CL.start = Math.min(CL.start, Math.max(0, Math.floor(CL.dur - clipLen())));
    clStatus(CL.dur ? 'Escolhe onde começa o excerto. Começa onde ias a ouvir.' : 'A preparar a gravação…');
    clRender();
    clDlg.showModal();
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('800 80px "Bricolage Grotesque"'), document.fonts.load('600 26px Inter')]).then(clRedraw, () => {});
    try {
      const src = t.blobUrl || (t.demo ? await demoLoop() : READONLY ? memberSrc(t) : await fetchAudio(t));
      if (seq !== CL.seq) return;
      CL.src = src;
      const el = clEl();
      el.src = src;
      if (!CL.dur) {
        await new Promise((res) => { el.addEventListener('loadedmetadata', res, { once: true }); el.addEventListener('error', res, { once: true }); });
        if (seq !== CL.seq) return;
        CL.dur = isFinite(el.duration) ? el.duration : 0;
        CL.start = Math.min(CL.start, Math.max(0, Math.floor(CL.dur - clipLen())));
      }
      clStatus('Escolhe onde começa o excerto e, se quiseres, uma fotografia.');
      clRender();
    } catch (e) {
      if (seq !== CL.seq) return;
      if (e.status === 401 && !READONLY) { clearSession(); clStatus('A sessão Google terminou. Fecha, entra outra vez e volta a tentar. Entretanto podes guardar só a imagem.'); }
      else clStatus(e.message || String(e));
      clRender();
    }
  }

  // O som passa pelo Web Audio para se poder medir (barras) e gravar junto com a imagem.
  function clEl() {
    if (!CL.el) { CL.el = new Audio(); CL.el.crossOrigin = 'anonymous'; CL.el.preload = 'auto'; CL.el.playsInline = true; }
    return CL.el;
  }
  function clGraph() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!CL.ac) {
      CL.ac = new AC();
      const node = CL.ac.createMediaElementSource(clEl());
      CL.fade = CL.ac.createGain();
      CL.an = CL.ac.createAnalyser(); CL.an.fftSize = 2048;
      node.connect(CL.fade); CL.fade.connect(CL.an); CL.an.connect(CL.ac.destination);
      if (CL.ac.createMediaStreamDestination) { CL.dest = CL.ac.createMediaStreamDestination(); CL.fade.connect(CL.dest); }
    }
    if (CL.ac.state === 'suspended') CL.ac.resume();
    return CL.ac;
  }
  // Forma de onda verdadeira, desenhada à medida que o excerto toca: cada barra é o volume de um bocadinho do excerto.
  // Fica guardada, por isso depois de ouvir uma vez a imagem parada também mostra o som real.
  function measure(p) {
    if (!CL.wave) CL.wave = new Array(CL_BARS).fill(0);
    if (!CL.td) CL.td = new Float32Array(CL.an.fftSize);
    CL.an.getFloatTimeDomainData(CL.td);
    let sum = 0; for (let k = 0; k < CL.td.length; k++) sum += CL.td[k] * CL.td[k];
    const v = Math.min(1, Math.max(0.06, Math.sqrt(Math.sqrt(sum / CL.td.length)) * 1.45));
    const i = Math.min(CL_BARS - 1, Math.floor(p * CL_BARS));
    CL.wave[i] = Math.max(CL.wave[i], v);
    if (p >= 1) CL.waveDone = true;
    return CL.wave;
  }
  const clLevels = () => CL.waveDone ? CL.wave : CL.restLv;
  // Toca o excerto (para ouvir ou para gravar), com entrada e saída suaves. onFrame recebe o progresso.
  async function clPlay(onFrame) {
    const ac = clGraph(), el = clEl(), len = clipLen(), a = CL.start;
    if (el.src !== CL.src) el.src = CL.src;
    if (el.readyState < 1) await new Promise((res) => { el.addEventListener('loadedmetadata', res, { once: true }); el.addEventListener('error', res, { once: true }); el.load(); });
    if (Math.abs(el.currentTime - a) > 0.05) {
      await new Promise((res) => { el.addEventListener('seeked', res, { once: true }); el.currentTime = a; setTimeout(res, 4000); });
    }
    const now = ac.currentTime;
    CL.fade.gain.cancelScheduledValues(now); CL.fade.gain.setValueAtTime(0, now); CL.fade.gain.linearRampToValueAtTime(1, now + 0.25);
    await el.play();
    CL.wave = null; CL.waveDone = false;
    let fadeOut = false;
    return new Promise((done) => {
      const tick = () => {
        if (!CL.playing && !CL.recording) { done(false); return; }
        const p = Math.max(0, Math.min(1, (el.currentTime - a) / len));
        if (!fadeOut && el.currentTime >= a + len - 0.6) { fadeOut = true; const t0 = ac.currentTime; CL.fade.gain.setValueAtTime(CL.fade.gain.value, t0); CL.fade.gain.linearRampToValueAtTime(0, t0 + 0.55); }
        drawClip(p, measure(p));
        if (onFrame) onFrame(p);
        if (el.currentTime >= a + len || el.ended) { el.pause(); measure(1); drawClip(1, CL.wave); done(true); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  function clStop() {
    CL.playing = false;
    if (CL.el) CL.el.pause();
    if (CL.rec && CL.rec.state !== 'inactive') { CL.cancelled = true; CL.rec.stop(); }
    CL.recording = false;
  }

  $('#cl-listen').addEventListener('click', async () => {
    if (CL.playing) { clStop(); clRender(); return; }
    CL.playing = true; clRender();
    try { await clPlay(); } catch (e) { clStatus('Não deu para tocar: ' + (e.message || e)); }
    CL.playing = false; clRender();
  });

  $('#cl-make').addEventListener('click', async () => {
    const mime = clMime();
    if (!mime || !clCanvas.captureStream) { clStatus('Este browser não consegue criar vídeos. Usa "Só imagem", ou atualiza o browser.'); return; }
    clGraph();
    if (!CL.dest) { clStatus('Este browser não consegue gravar o som. Usa "Só imagem".'); return; }
    clStop();
    CL.recording = true; CL.cancelled = false; clDirty();
    const len = clipLen();
    clStatus(`A gravar o vídeo em tempo real (${len} s). Deixa a app aberta.`);
    const vtrack = clCanvas.captureStream(30).getVideoTracks()[0];
    const stream = new MediaStream([vtrack, ...CL.dest.stream.getAudioTracks()]);
    const chunks = [];
    let rec;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 160000 }); }
    catch (e) { rec = new MediaRecorder(stream); }
    CL.rec = rec;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    drawClip(0, clLevels());
    rec.start(1000);
    let last = -1;
    let ok = false;
    try {
      ok = await clPlay((p) => { const s = Math.floor(p * len); if (s !== last) { last = s; clStatus(`A gravar o vídeo… ${s} de ${len} s. Deixa a app aberta.`); } });
    } catch (e) { clStatus('Não deu para tocar a gravação: ' + (e.message || e)); }
    await new Promise((r) => setTimeout(r, 250)); // deixa entrar a última imagem
    if (rec.state !== 'inactive') rec.stop();
    await stopped;
    vtrack.stop();
    CL.recording = false; CL.rec = null;
    if (!ok || CL.cancelled || !chunks.length) { if (!CL.cancelled && ok) clStatus('O vídeo saiu vazio. Tenta outra vez ou usa "Só imagem".'); clRender(); return; }
    const type = (rec.mimeType || mime).split(';')[0];
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type });
    CL.out = new File([blob], `${slug(clText('#cl-t-title'))}.${ext}`, { type });
    CL.outUrl = URL.createObjectURL(blob);
    clStatus(`Vídeo pronto (${fmtSize(blob.size)}).${ext === 'webm' ? ' Atenção: este browser só fez WebM, que algumas redes sociais não aceitam.' : ''} Carrega em Partilhar e escolhe a app.`);
    clRender();
  });

  $('#cl-image').addEventListener('click', () => {
    clStop(); drawClip(null, clLevels());
    clCanvas.toBlob((blob) => {
      if (!blob) { clStatus('Não deu para criar a imagem.'); return; }
      CL.out = new File([blob], `${slug(clText('#cl-t-title'))}.png`, { type: 'image/png' });
      CL.outUrl = URL.createObjectURL(blob);
      clStatus('Imagem pronta. Carrega em Partilhar e escolhe a app.');
      clRender();
    }, 'image/png');
  });

  function clSaveLink() { const a = $('#cl-save'); a.href = CL.outUrl || '#'; a.download = CL.out ? CL.out.name : ''; }
  $('#cl-save').addEventListener('click', clSaveLink);
  $('#cl-share').addEventListener('click', async () => {
    if (!CL.out) return;
    const data = { files: [CL.out], title: clText('#cl-t-title'), text: [clText('#cl-t-title'), clText('#cl-t-band')].filter(Boolean).join(' · ') };
    if (navigator.canShare && navigator.canShare({ files: [CL.out] })) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    // Sem menu de partilha com ficheiros (por exemplo no computador): descarrega.
    clSaveLink(); $('#cl-save').click();
    clStatus('Este browser não partilha ficheiros diretamente, por isso o ficheiro foi descarregado.');
  });

  $('#cl-start').addEventListener('input', (e) => { CL.start = Number(e.target.value) || 0; clStop(); clDirty(true); });
  $('#clip').addEventListener('click', (e) => {
    const f = e.target.closest('[data-fmt]'); if (f && !CL.recording) { CL.fmt = f.dataset.fmt; clDirty(); return; }
    const l = e.target.closest('[data-len]'); if (l && !CL.recording) {
      CL.len = Number(l.dataset.len); clStop();
      if (CL.dur) CL.start = Math.min(CL.start, Math.max(0, Math.floor(CL.dur - clipLen())));
      clDirty(true);
    }
  });
  ['#cl-t-title', '#cl-t-band', '#cl-t-reh', '#cl-t-date'].forEach((s) => $(s).addEventListener('input', clDirty));
  $('#cl-photo').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => { if (CL.photoUrl) URL.revokeObjectURL(CL.photoUrl); CL.photo = img; CL.photoUrl = url; clDirty(); };
    img.onerror = () => { URL.revokeObjectURL(url); clStatus('Não deu para abrir essa fotografia. Experimenta outra (JPEG ou PNG).'); };
    img.src = url;
  });
  $('#cl-nophoto').addEventListener('click', () => { if (CL.photoUrl) URL.revokeObjectURL(CL.photoUrl); CL.photo = null; CL.photoUrl = null; clDirty(); });
  $('#cl-close').addEventListener('click', () => clDlg.close());
  clDlg.addEventListener('close', () => { CL.seq++; clStop(); });
  $('#pl-clip').addEventListener('click', openClip);

  // ---------- Firebase: membros da banda, lista de ensaios e comentários ----------
  // A banda já não entra só com um link: cada membro entra com a sua conta Google e o dono adiciona-o pelo email.
  // No Firestore (projeto Firebase do registo de utilizadores) fica, por banda (id da pasta da banda no Drive):
  //   bands/<id>                 dono (uid e email) e nome da banda
  //   bands/<id>/members/<email> quem faz parte da banda
  //   bands/<id>/private/index   a lista de ensaios e gravações, que a app do dono escreve sempre que abre
  //   bands/<id>/comments/*      os comentários (id da gravação no Drive, segundo, texto, nome, uid)
  // As regras (firestore.rules) só deixam ler e comentar o dono e os membros. O som continua a vir do Drive: a pasta
  // fica "qualquer pessoa com o link" enquanto houver membros, porque com a permissão drive.file a conta de um membro
  // não consegue ler ficheiros de outra pessoa. Os ids das gravações só chegam a quem é membro, pela lista acima.
  const FB_KEY = CFG.firebaseApiKey || '';
  const CM = { band: null, list: [], loaded: false, off: false, offMsg: '', busy: false, at: 0, open: null };
  const fbStoreKey = 'fb.' + (READONLY ? 'band' : 'owner');
  let fb = readJSON(fbStoreKey, null);
  function saveFb(s) { fb = s; store.set(fbStoreKey, s ? JSON.stringify(s) : null); }
  const fbFrom = (j, extra) => Object.assign({ idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token,
    uid: j.localId || j.user_id, exp: Date.now() + Number(j.expiresIn || j.expires_in || 3600) * 1000 }, extra);
  async function fbPost(url, body, form) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? body : JSON.stringify(body) });
    if (!res.ok) throw await driveError(res);
    return res.json();
  }
  const IDT = 'https://identitytoolkit.googleapis.com/v1';
  const idpSignIn = (at) => fbPost(`${IDT}/accounts:signInWithIdp?key=${encodeURIComponent(FB_KEY)}`,
    { postBody: 'access_token=' + encodeURIComponent(at) + '&providerId=google.com', requestUri: location.origin, returnSecureToken: true });
  const needLoginErr = () => { const e = new Error('Entra com a tua conta Google.'); e.needLogin = true; return e; };
  // Sessão no Firebase, com a conta Google: o dono a partir do login do Drive, o membro com o login próprio (memberSignIn).
  // Fica guardada no telemóvel e renova-se sozinha, por isso cada membro só entra uma vez.
  async function fbUser() {
    if (!FB_KEY) throw new Error('Falta o Firebase (firebaseApiKey em config.js).');
    if (fb && !READONLY && fb.email !== userEmail) saveFb(null); // outra conta Google
    if (fb && fb.exp > Date.now() + 60000) return fb;
    if (fb && fb.refreshToken) {
      try { const j = await fbPost('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(FB_KEY), 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(fb.refreshToken), true); saveFb(fbFrom(j, { email: fb.email, name: fb.name })); return fb; }
      catch (e) { if (e.status === 400 || e.status === 401 || e.status === 403) saveFb(null); else throw e; }
    }
    if (READONLY) throw needLoginErr();
    const j = await idpSignIn(await token());
    saveFb(fbFrom(j, { email: userEmail, name: j.displayName || '' }));
    return fb;
  }
  // Login de um membro da banda: só pede o email (não pede acesso ao Drive). Tem de ser chamado num clique.
  function memberSignIn() {
    return new Promise((res, rej) => {
      if (!(window.google && google.accounts && google.accounts.oauth2)) return rej(new Error('O login da Google ainda está a carregar. Tenta outra vez dentro de um segundo.'));
      if (!FB_KEY) return rej(new Error('Falta o Firebase (firebaseApiKey em config.js).'));
      google.accounts.oauth2.initTokenClient({
        client_id: CFG.googleClientId,
        scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
        callback: async (r) => {
          if (r.error) return rej(new Error('Login cancelado ou recusado.'));
          try { const j = await idpSignIn(r.access_token); saveFb(fbFrom(j, { email: (j.email || '').toLowerCase(), name: j.displayName || '' })); res(fb); }
          catch (e) { rej(new Error('Não foi possível entrar: ' + e.message)); }
        },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'A janela de login foi fechada.' : 'Não foi possível entrar com Google.'))
      }).requestAccessToken({ prompt: 'select_account' });
    });
  }
  // O id do projeto Firebase (firebaseProjectId em config.js). Perguntar ao Firebase pela chave não serve: devolve o
  // número do projeto, e o Firestore só aceita o id ("soundbite-283d3").
  async function fbProject() {
    if (!CFG.firebaseProjectId) throw new Error('Falta o ID do projeto Firebase (firebaseProjectId em config.js).');
    return CFG.firebaseProjectId;
  }
  const fsBase = async () => `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(await fbProject())}/databases/(default)/documents`;
  const bandPath = async (band) => `${await fsBase()}/bands/${encodeURIComponent(band)}`;
  async function fsFetch(url, opts) {
    const headers = Object.assign({}, opts && opts.body ? { 'Content-Type': 'application/json' } : {}, opts && opts.headers);
    headers.Authorization = 'Bearer ' + (await fbUser()).idToken;
    const u = new URL(url); u.searchParams.set('key', FB_KEY);
    let res = await fetch(u, Object.assign({}, opts, { headers }));
    if (res.status === 401) { fb.exp = 0; headers.Authorization = 'Bearer ' + (await fbUser()).idToken; res = await fetch(u, Object.assign({}, opts, { headers })); }
    if (!res.ok) throw await driveError(res);
    return res.status === 204 ? {} : res.json();
  }
  async function fsList(url) {
    const out = []; let pageToken = '';
    do {
      const j = await fsFetch(`${url}?pageSize=300${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`);
      out.push(...(j.documents || []));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out;
  }
  const fsVal = (v) => v == null ? null : v.stringValue ?? (v.doubleValue != null ? Number(v.doubleValue) : v.integerValue != null ? Number(v.integerValue) : v.timestampValue ?? null);
  const fsFields = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { doubleValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: String(v) }])) });
  const fsMask = (o) => Object.keys(o).map((k) => 'updateMask.fieldPaths=' + k).join('&');

  // O dono regista a banda no Firestore (e atualiza o nome), para os membros e as regras saberem de quem é.
  const claiming = {};
  function claimBand(band) {
    const name = bandName();
    if (store.get('bandDoc.' + band) === name) return Promise.resolve();
    if (!claiming[band]) claiming[band] = doClaim(band, name).finally(() => { delete claiming[band]; });
    return claiming[band];
  }
  async function doClaim(band, name) {
    const k = 'bandDoc.' + band;
    const p = await bandPath(band);
    let doc = null;
    try { doc = await fsFetch(p); } catch (e) { if (e.status !== 404) throw e; }
    const me = await fbUser();
    if (!doc) await createBandDoc(band, me, name);
    else if (fsVal((doc.fields || {}).name) !== name) await fsFetch(`${p}?${fsMask({ name: 1 })}`, { method: 'PATCH', body: JSON.stringify(fsFields({ name })) });
    store.set(k, name);
  }
  // A banda nova entra, no mesmo pedido, na lista de bandas do dono (owners/<uid>). É nessa lista que as regras
  // põem o limite do plano grátis: 1 banda por conta, mais só com o plano Banda (plans/<uid>, que a app não escreve).
  async function createBandDoc(band, me, name) {
    const base = await fsBase();
    const ownerUrl = `${base}/owners/${encodeURIComponent(me.uid)}`;
    let own = null;
    try { own = await fsFetch(ownerUrl); } catch (e) { if (e.status !== 404) throw e; }
    const ids = ((((own || {}).fields || {}).bands || {}).arrayValue || {}).values || [];
    const list = ids.map((v) => v.stringValue).filter(Boolean);
    if (!list.includes(band)) list.push(band);
    const docName = (u) => u.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, '');
    try {
      await fsFetch(`${base}:commit`, { method: 'POST', body: JSON.stringify({ writes: [
        { update: { name: docName(ownerUrl), fields: { bands: { arrayValue: { values: list.map((id) => ({ stringValue: id })) } } } } },
        { update: Object.assign({ name: docName(`${base}/bands/${encodeURIComponent(band)}`) }, fsFields({ ownerUid: me.uid, ownerEmail: userEmail, name })), currentDocument: { exists: false } }
      ] }) });
    } catch (e) {
      if (e.status === 403 && list.length > FREE_BANDS) {
        const err = new Error('Esta banda precisa do plano Banda: no plano grátis só uma banda tua tem membros e comentários.');
        err.status = 403; err.planLimit = true; throw err;
      }
      throw e;
    }
  }

  // ---------- Plano Banda ----------
  // O essencial é grátis com 1 banda tua (ser membro de bandas de outros não tem limite). Mais bandas na mesma conta
  // é do plano Banda. O plano fica em plans/<uid> no Firestore e só se muda na consola (ou, mais tarde, pelo
  // serviço de pagamentos). Quem já tinha mais de uma banda continua a usá-las; só não cria novas.
  const FREE_BANDS = 1;
  const PLAN = { banda: !DEMO && store.get('plan') === 'banda' };
  async function loadPlan() {
    if (DEMO || READONLY || !FB_KEY || !(hasToken() || fb)) return PLAN.banda;
    try {
      const me = await fbUser();
      let doc = null;
      try { doc = await fsFetch(`${await fsBase()}/plans/${encodeURIComponent(me.uid)}`); } catch (e) { if (e.status !== 404) throw e; }
      const f = (doc && doc.fields) || {};
      const until = fsVal(f.until);
      PLAN.banda = fsVal(f.plan) === 'banda' && (!until || Date.parse(until) > Date.now());
      store.set('plan', PLAN.banda ? 'banda' : null);
    } catch (e) { /* sem rede ou Firebase por preparar: fica o que já se sabia */ }
    return PLAN.banda;
  }
  const canAddBand = () => PLAN.banda || bands.length < FREE_BANDS;

  const planDlg = $('#plan');
  function openPlan(why) {
    const have = PLAN.banda;
    $('#plan-why').hidden = have || why !== 'split';
    const waited = !!store.get('planWait');
    $('#plan-have').hidden = !have;
    $('#plan-wait').hidden = have;
    $('#plan-wait').disabled = waited;
    $('#plan-wait').textContent = waited ? 'Já estás na lista' : 'Avisa-me quando abrir';
    $('#plan-status').textContent = have ? '' : waited ? 'Avisamos-te quando o plano Banda abrir.' : 'O plano Banda ainda não está à venda. Avisamos-te no email da tua conta Google quando abrir.';
    if (bandDlg.open) bandDlg.close();
    planDlg.showModal();
  }
  $('#plan-close').addEventListener('click', () => planDlg.close());
  $('#band-upsell-go').addEventListener('click', () => openPlan());
  $('#band-plan').addEventListener('click', () => openPlan());
  // Lista de espera: waitlist/<uid> com o email da conta. Vê-se no Firebase > Firestore Database > waitlist.
  $('#plan-wait').addEventListener('click', async () => {
    const btn = $('#plan-wait');
    btn.disabled = true;
    $('#plan-status').textContent = 'A guardar…';
    try {
      if (!DEMO) {
        if (!FB_KEY) throw new Error('Falta o Firebase (firebaseApiKey em config.js).');
        const me = await fbUser();
        await fsFetch(`${await fsBase()}/waitlist/${encodeURIComponent(me.uid)}`, { method: 'PATCH', body: JSON.stringify(fsFields({ email: me.email || userEmail, created: new Date() })) });
        store.set('planWait', '1');
      }
      btn.textContent = 'Já estás na lista';
      $('#plan-status').textContent = 'Obrigado! Avisamos-te quando o plano Banda abrir.';
    } catch (e) {
      if (e.status === 401 && !e.needLogin) clearSession();
      btn.disabled = false;
      $('#plan-status').textContent = 'Não foi possível guardar. ' + fbProblem(e);
    }
  });

  // A lista de ensaios que os membros veem. Só é escrita quando muda.
  async function writeBandIndex(band, body) {
    await fsFetch(`${await bandPath(band)}/private/index`, { method: 'PATCH', body: JSON.stringify(fsFields({ json: body, updated: new Date() })) });
  }
  // Lido pela app de um membro: nome da banda e lista de ensaios. 403 = esta conta não é membro.
  async function loadMemberBand(band) {
    const p = await bandPath(band);
    const doc = await fsFetch(p);
    const n = fsVal((doc.fields || {}).name);
    if (n) rememberBandName(band, n);
    let ix = null;
    try { ix = await fsFetch(`${p}/private/index`); } catch (e) { if (e.status !== 404) throw e; }
    let j = {};
    try { j = JSON.parse(fsVal(((ix || {}).fields || {}).json) || '{}'); } catch (e) { /* lista estragada: fica vazia */ }
    return (j.rehearsals || []).map((r) => Object.assign({}, r, { tracks: (r.tracks || []).map((t) => Object.assign({}, t)) }));
  }

  function fromDoc(d) {
    const f = d.fields || {};
    return { id: d.name.split('/').pop(), name: d.name, trackId: fsVal(f.trackId) || '', t: Number(fsVal(f.t)) || 0, text: fsVal(f.text) || '',
      author: fsVal(f.author) || 'Alguém', uid: fsVal(f.uid) || '', created: fsVal(f.created) || '' };
  }
  function demoComments() {
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    return [
      { id: 'c1', trackId: 'demo1', t: 42, text: 'Aqui o baixo entra meio tempo atrasado.', author: 'Rui', uid: 'rui', created: ago(30) },
      { id: 'c2', trackId: 'demo1', t: 95, text: 'Este refrão está brutal, fica assim!', author: 'Inês', uid: 'ines', created: ago(5) },
      { id: 'c3', trackId: 'demo1', t: 180, text: 'Experimentar acabar aqui em vez de repetir.', author: 'Silvino', uid: 'me', created: ago(2) },
      { id: 'c4', trackId: 'demo5', t: 12, text: 'Esta é a take boa?', author: 'Inês', uid: 'ines', created: ago(50) }
    ];
  }
  const myUid = () => DEMO ? 'me' : (fb && fb.uid) || '';
  const commentsFor = (trackId) => CM.list.filter((c) => c.trackId === trackId).sort((a, b) => a.t - b.t || a.created.localeCompare(b.created));
  const commentsOn = () => MODE !== 'listen' && (DEMO || !!FB_KEY);

  async function loadComments() {
    if (!commentsOn() || !folderId) return;
    const band = folderId;
    if (DEMO) { if (CM.band !== band) { CM.band = band; CM.list = band === 'demo-1' ? demoComments() : []; } CM.loaded = true; render(); renderComments(); return; }
    try {
      if (!READONLY) await claimBand(band);
      const out = (await fsList(`${await bandPath(band)}/comments`)).map(fromDoc);
      if (band !== folderId) return;
      CM.band = band; CM.list = out; CM.loaded = true; CM.off = false;
    } catch (e) {
      CM.off = true;
      CM.offMsg = e.status === 403 && READONLY ? 'Não tens acesso aos comentários desta banda.' : 'Os comentários não carregaram. ' + fbProblem(e);
    }
    render(); renderComments();
  }

  const rtf = new Intl.RelativeTimeFormat('pt-PT', { numeric: 'auto' });
  function ago(iso) {
    const s = (Date.parse(iso) - Date.now()) / 1000;
    if (!isFinite(s)) return '';
    const a = Math.abs(s);
    if (a < 60) return 'agora';
    if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day');
    return shortDate(iso.slice(0, 10));
  }

  const cmDlg = $('#comments');
  const cmTarget = () => CM.open && S.rehearsals.find((r) => r.id === CM.open.rehId);
  function findTrack(rehId, trackId) { const r = S.rehearsals.find((x) => x.id === rehId); return r && r.tracks.find((x) => x.id === trackId); }
  const isCurrent = (trackId) => S.current && S.current.track.id === trackId;
  function openComments(rehId, trackId) {
    const t = findTrack(rehId, trackId); if (!t) return;
    CM.open = { rehId, trackId };
    CM.at = isCurrent(trackId) ? audio.currentTime || 0 : 0;
    $('#cm-track').textContent = t.name;
    $('#cm-status').textContent = '';
    $('#cm-text').value = '';
    if (!cmDlg.open) cmDlg.showModal();
    renderComments();
    if (!DEMO) loadComments();
  }
  function renderComments() {
    renderMarks();
    if (!CM.open || !cmDlg.open) return;
    const list = commentsFor(CM.open.trackId);
    const me = myUid();
    $('#cm-list').innerHTML = list.length ? list.map((c) => `
      <li class="cm-item${c.uid && c.uid === me ? ' mine' : ''}">
        <button type="button" class="cm-time num" data-cm-seek="${c.t}" title="Ouvir a partir daqui">${fmtDur(c.t) || '0:00'}</button>
        <div class="cm-body"><div class="cm-head"><strong>${esc(c.author)}</strong><span class="muted">${esc(ago(c.created))}</span></div><p>${esc(c.text)}</p></div>
        ${(c.uid && c.uid === me) || !READONLY ? `<button type="button" class="icon-btn cm-del" data-cm-del="${esc(c.id)}" aria-label="Apagar comentário"><svg><use href="#i-trash"/></svg></button>` : ''}
      </li>`).join('')
      : `<li class="cm-empty muted">${CM.off ? esc(CM.offMsg) : !CM.loaded && !DEMO ? 'A carregar…' : isCurrent(CM.open.trackId) ? 'Ainda não há comentários. Escreve o que achas deste ponto da gravação.' : 'Ainda não há comentários. Toca a gravação e carrega no balão no ponto que queres comentar.'}</li>`;
    $('#cm-at').textContent = fmtDur(CM.at) || '0:00';
    const author = store.get('author') || '';
    $('#cm-namerow').hidden = !!author;
    $('#cm-as').hidden = !author;
    $('#cm-as-name').textContent = author;
    if (!author && !$('#cm-name').value) $('#cm-name').value = (fb && fb.name ? fb.name.split(' ')[0] : '') || (!READONLY && userEmail ? cap(userEmail.split('@')[0].split(/[._]/)[0]) : '');
    $('#cm-send').disabled = CM.busy || CM.off;
  }
  // Marcas na barra do leitor, uma por comentário.
  function renderMarks() {
    const box = $('#pl-marks'); if (!box) return;
    const t = S.current && S.current.track;
    const d = audio.duration || (t && t.duration) || 0;
    const list = t && d ? commentsFor(t.id) : [];
    box.innerHTML = list.map((c) => `<i style="left:${Math.min(100, (c.t / d) * 100).toFixed(2)}%"></i>`).join('');
    const n = t ? commentsFor(t.id).length : 0;
    $('#pl-cm-n').textContent = n ? String(n) : '';
    $('#pl-cm-n').hidden = !n;
    $('#pl-comment').hidden = !commentsOn();
  }
  function seekTo(rehId, trackId, sec) {
    if (isCurrent(trackId) && audio.src) { audio.currentTime = sec; if (audio.paused) audio.play().catch(() => {}); return; }
    const once = () => { audio.removeEventListener('loadedmetadata', once); try { audio.currentTime = sec; } catch (e) { /* ignora */ } };
    audio.addEventListener('loadedmetadata', once);
    play(rehId, trackId);
  }
  // Ao ouvir, cada comentário aparece por cima do leitor quando a música passa por ele.
  let lastT = 0, bubbleTimer = null;
  audio.addEventListener('timeupdate', () => {
    const now = audio.currentTime, prev = lastT; lastT = now;
    if (!S.current || audio.paused || now < prev || now - prev > 2) return;
    const c = commentsFor(S.current.track.id).find((x) => x.t > prev && x.t <= now);
    if (!c) return;
    $('#pl-bubble').innerHTML = `<span class="num">${fmtDur(c.t)}</span> <strong>${esc(c.author)}</strong> ${esc(c.text)}`;
    $('#pl-bubble').hidden = false;
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { $('#pl-bubble').hidden = true; }, 6000);
  });
  audio.addEventListener('loadedmetadata', renderMarks);
  $('#pl-bubble').addEventListener('click', () => { if (S.current) openComments(S.current.reh.id, S.current.track.id); });
  $('#pl-comment').addEventListener('click', () => {
    if (!S.current) return;
    audio.pause(); // para marcar o ponto certo
    openComments(S.current.reh.id, S.current.track.id);
  });
  $('#cm-close').addEventListener('click', () => cmDlg.close());
  cmDlg.addEventListener('close', () => { CM.open = null; });
  $('#cm-at-btn').addEventListener('click', () => { if (CM.open && isCurrent(CM.open.trackId)) { CM.at = audio.currentTime || 0; renderComments(); } });
  $('#cm-as-change').addEventListener('click', () => { $('#cm-name').value = store.get('author') || ''; store.set('author', null); renderComments(); $('#cm-name').focus(); });
  $('#cm-list').addEventListener('click', async (e) => {
    const sk = e.target.closest('[data-cm-seek]');
    if (sk && CM.open) { const { rehId, trackId } = CM.open; seekTo(rehId, trackId, Number(sk.dataset.cmSeek)); cmDlg.close(); return; }
    const del = e.target.closest('[data-cm-del]'); if (!del) return;
    const c = CM.list.find((x) => x.id === del.dataset.cmDel); if (!c) return;
    if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.classList.add('armed'); $('#cm-status').textContent = 'Toca outra vez no caixote para apagar.'; return; }
    del.disabled = true;
    try {
      if (!DEMO) await fsFetch(`https://firestore.googleapis.com/v1/${c.name}`, { method: 'DELETE' });
      CM.list = CM.list.filter((x) => x !== c);
      $('#cm-status').textContent = '';
      render(); renderComments();
    } catch (err) { del.disabled = false; $('#cm-status').textContent = err.status === 403 ? 'Só quem escreveu (ou o dono da banda) pode apagar este comentário.' : err.message; }
  });
  $('#cm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!CM.open || CM.busy) return;
    const text = $('#cm-text').value.replace(/\s+\n/g, '\n').trim().slice(0, 1000);
    const author = (store.get('author') || cleanName($('#cm-name').value)).slice(0, 40);
    if (!author) { $('#cm-status').textContent = 'Escreve o teu nome, para a banda saber quem comentou.'; $('#cm-name').focus(); return; }
    if (!text) { $('#cm-text').focus(); return; }
    store.set('author', author);
    const c = { trackId: CM.open.trackId, t: Math.max(0, Math.round(CM.at * 10) / 10), text, author, created: new Date().toISOString() };
    CM.busy = true; renderComments(); $('#cm-status').textContent = 'A enviar…';
    try {
      if (DEMO) Object.assign(c, { id: 'c' + Date.now(), uid: 'me' });
      else {
        const me = await fbUser();
        const doc = await fsFetch(`${await bandPath(folderId)}/comments`, { method: 'POST', body: JSON.stringify(fsFields({ trackId: c.trackId, t: c.t, text, author, uid: me.uid, created: new Date(c.created) })) });
        Object.assign(c, fromDoc(doc));
      }
      CM.list.push(c);
      $('#cm-text').value = '';
      $('#cm-status').textContent = '';
      render();
    } catch (err) {
      $('#cm-status').textContent = err.needLogin || err.status === 401 ? 'A sessão terminou. Entra outra vez com a tua conta Google para comentar.'
        : err.status === 403 ? (READONLY ? 'Esta conta já não faz parte da banda.' : 'Os comentários ainda não estão ligados (ver GUIA.md, “Banda e comentários”).')
        : err.status === 404 ? 'Os comentários ainda não estão ligados (ver GUIA.md, “Banda e comentários”).'
        : err.message;
    }
    CM.busy = false; renderComments();
  });

  // ---------- Ouve isto: página de uma só gravação, para amigos ----------
  async function startListen() {
    document.body.classList.add('listen-mode');
    $('.top').hidden = true; $('main.wrap').hidden = true; $('#listen').hidden = false;
    const la = new Audio(); la.preload = 'metadata';
    const err = (m) => { $('#ls-error').textContent = m; $('#ls-error').hidden = !m; };
    let title = 'Gravação partilhada', sub = '', src = null;
    try {
      if (DEMO) { title = 'Cais do Sodré – take 3'; sub = `${bandName()} · Estúdio – pré-produção · ${shortDate(todayISO())}`; src = await demoLoop(); }
      else if (LISTEN_ID === 'dbx') {
        // Gravação guardada no Dropbox: o link traz o link partilhado e os nomes (banda|ensaio|data).
        title = (params.get('n') || '').slice(0, 120) || title;
        const [b, r, d] = (params.get('s') || '').split('|');
        sub = [b, r, d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? shortDate(d) : ''].filter(Boolean).join(' · ');
        src = window.SoundbiteDropbox ? window.SoundbiteDropbox.raw(params.get('u') || '') : '';
        if (!src) throw Object.assign(new Error('Este link não está completo. Pede um link novo a quem to enviou.'), { status: 0 });
      }
      else {
        const f = await driveGet('/files/' + encodeURIComponent(LISTEN_ID), { fields: 'id,name,properties,appProperties' });
        const pr = Object.assign({}, f.appProperties, f.properties);
        title = stripExt(f.name);
        sub = [pr.band, pr.reh, pr.date && /^\d{4}-\d{2}-\d{2}$/.test(pr.date) ? shortDate(pr.date) : ''].filter(Boolean).join(' · ');
        if (pr.duration) $('#ls-dur').textContent = fmtDur(Number(pr.duration));
        src = mediaUrl(f.id);
      }
    } catch (e) {
      err(e.noKey ? 'Este link ainda não está pronto.' : e.status === 404 || e.status === 403 ? 'Esta gravação já não está partilhada. Pede um link novo a quem to enviou.' : e.message);
    }
    $('#ls-title').textContent = title;
    $('#ls-sub').textContent = sub; $('#ls-sub').hidden = !sub;
    document.title = title === 'Gravação partilhada' ? 'Soundbite' : `${title} · Soundbite`;
    if (!src) { $('#ls-play').hidden = true; $('#ls-seekrow').hidden = true; return; }
    $('#ls-play').disabled = false;
    let started = false;
    $('#ls-play').addEventListener('click', () => {
      if (!started) { started = true; la.src = src; }
      la.paused ? la.play().catch(() => {}) : la.pause();
    });
    const sync = () => { $('#ls-play use').setAttribute('href', la.paused ? '#i-play' : '#i-pause'); $('#ls-play').setAttribute('aria-label', la.paused ? 'Tocar' : 'Pausa'); };
    la.addEventListener('play', sync); la.addEventListener('pause', sync); la.addEventListener('ended', sync);
    la.addEventListener('waiting', () => $('#ls-play').classList.add('loading'));
    la.addEventListener('playing', () => $('#ls-play').classList.remove('loading'));
    la.addEventListener('error', () => { $('#ls-play').classList.remove('loading'); if (la.src) err(LISTEN_ID === 'dbx' ? 'Não deu para tocar esta gravação. Pode já não estar partilhada: pede um link novo a quem to enviou.' : 'Não deu para tocar esta gravação. Tenta outra vez daqui a pouco.'); });
    let seeking = false;
    la.addEventListener('timeupdate', () => {
      $('#ls-cur').textContent = fmtDur(la.currentTime) || '0:00';
      if (la.duration) $('#ls-dur').textContent = fmtDur(la.duration);
      if (!seeking && la.duration) $('#ls-seek').value = Math.round((la.currentTime / la.duration) * 1000);
    });
    $('#ls-seek').addEventListener('input', () => { seeking = true; });
    $('#ls-seek').addEventListener('change', (e) => { if (la.duration) la.currentTime = (e.target.value / 1000) * la.duration; seeking = false; });
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: sub.split(' · ')[0] || 'Soundbite' });
  }

  // ---------- Carregar (upload) ----------
  const up = { files: [], busy: false };
  const dlg = $('#upload');

  function openUpload() {
    if (!DEMO && !folderId) { openSetup(); return; }
    if (!DEMO) loadGis().catch(() => {});
    if (!$('#up-date').value) $('#up-date').value = todayISO();
    suggestTitle();
    renderAccount(); renderProfiles(); renderUpList(); syncGo();
    renderKeepBox($('#up-keepbox'));
    dlg.showModal();
  }
  $('#btn-upload').addEventListener('click', openUpload);
  $('#up-close').addEventListener('click', () => { if (!up.busy) dlg.close(); else toast('Espera que o envio termine.'); });
  dlg.addEventListener('cancel', (e) => { if (up.busy) e.preventDefault(); });

  function renderAccount() {
    const el = $('#up-account');
    if (DEMO) { el.innerHTML = '<span>Demonstração: os ficheiros são comprimidos aqui, mas não são enviados para o Drive.</span>'; return; }
    if (dbxBand() && hasToken()) {
      el.innerHTML = DBX.connected() ? `<span>Vai para o Dropbox${DBX.email() ? ' de <strong>' + esc(DBX.email()) + '</strong>' : ''}.</span>`
        : '<span>Esta banda está no Dropbox, que não está ligado neste telemóvel.</span><button id="up-dbx" class="btn">Ligar Dropbox</button>';
      const b = $('#up-dbx'); if (b) b.addEventListener('click', () => DBX.connect(null).catch((e) => toast(e.message)));
      return;
    }
    el.innerHTML = hasToken()
      ? `<span>Ligado ao Drive${userEmail ? ' como <strong>' + esc(userEmail) + '</strong>' : ''}.</span>`
      : `<span>Para enviar precisas de entrar com a tua conta Google.</span><button id="up-signin" class="btn">Entrar com Google</button>`;
    const b = $('#up-signin');
    if (b) b.addEventListener('click', () => signIn().then(() => { renderAccount(); syncGo(); }).catch((e) => toast(e.message)));
  }

  function totalDuration() { return up.files.reduce((a, f) => a + (f.duration || 0), 0); }
  function totalSize() { return up.files.reduce((a, f) => a + f.file.size, 0); }
  function estimate(key) {
    const p = PROFILES[key];
    if (key === 'original') return up.files.length ? fmtSize(totalSize()) : '';
    const d = totalDuration();
    if (!up.files.length) return `≈ ${nf1.format(p.kbps * 0.45)} MB por hora`;
    if (up.files.some((f) => !f.duration)) return 'tamanho final desconhecido';
    return '≈ ' + fmtSize(d * p.kbps * 125);
  }
  function suggestProfile() {
    if (!up.files.length) return store.get('profile') || 'leve';
    const lossless = up.files.some((f) => /\.(wav|aiff?|flac|caf)$/i.test(f.file.name));
    return lossless ? 'estudio' : (store.get('profile') || 'leve');
  }
  function renderProfiles() {
    const sel = ($('input[name="profile"]:checked') || {}).value || suggestProfile();
    $('#up-profiles').innerHTML = Object.entries(PROFILES).map(([k, p]) => `
      <label class="profile"><input type="radio" name="profile" value="${k}"${k === sel ? ' checked' : ''}>
        <strong>${esc(p.label)}</strong><span>${esc(p.desc)}</span><span class="est">${esc(estimate(k))}</span></label>`).join('');
    updateNote();
  }
  function selectedProfile() { return ($('input[name="profile"]:checked') || {}).value || 'leve'; }
  function updateNote() {
    const key = selectedProfile(), note = $('#up-note');
    let msg = '';
    if (up.files.length && key !== 'original' && up.files.every((f) => f.duration)) {
      const target = totalDuration() * PROFILES[key].kbps * 125;
      const now = totalSize();
      msg = target >= now * 0.9
        ? 'Estes ficheiros já são leves: comprimir quase não poupa espaço. Os que não ficarem mais pequenos são enviados como estão.'
        : `Poupas cerca de ${Math.round((1 - target / now) * 100)}% do espaço (de ${fmtSize(now)} para ${fmtSize(target)}).`;
    }
    if (up.files.some((f) => f.duration > 5400 || f.file.size > 400e6) && key !== 'original')
      msg += (msg ? ' ' : '') + 'Há gravações muito longas: no telemóvel a compressão pode falhar por falta de memória. Se acontecer, faz este envio no computador.';
    note.textContent = msg; note.hidden = !msg;
    $('#up-keepbox').hidden = key === 'original';
  }
  $('#up-profiles').addEventListener('change', () => { store.set('profile', selectedProfile()); renderProfiles(); });

  function probeDuration(file) {
    return new Promise((res) => {
      const a = document.createElement('audio'); const u = URL.createObjectURL(file); let done = false;
      const fin = (d) => { if (done) return; done = true; URL.revokeObjectURL(u); a.removeAttribute('src'); res(d); };
      a.preload = 'metadata';
      a.onloadedmetadata = () => fin(isFinite(a.duration) ? a.duration : null);
      a.onerror = () => fin(null);
      setTimeout(() => fin(null), 8000);
      a.src = u;
    });
  }

  $('#up-files').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const fresh = !up.files.length || up.files.every((f) => f.state === 'done');
    if (fresh) up.files = [];
    files.forEach((file) => up.files.push({ file, song: stripExt(file.name), duration: null, state: 'ready', id: Math.random().toString(36).slice(2) }));
    // Data sugerida: a data no nome do ficheiro, ou a data em que o ficheiro foi gravado/modificado.
    if (fresh) {
      const f0 = files[0];
      $('#up-date').value = dateFromName(f0.name) || todayISO(new Date(f0.lastModified || Date.now()));
      suggestTitle();
    }
    renderUpList(); syncGo();
    checkDuplicates();
    await Promise.all(up.files.filter((f) => f.duration == null).map(async (f) => { f.duration = await probeDuration(f.file); }));
    renderUpList(); renderProfiles();
  });

  // ---------- Ficheiros repetidos ----------
  // "Impressão digital" do ficheiro original: SHA-256 do tamanho + primeiro e último MB.
  // Fica guardada no Drive (appProperties.hash) para avisar se o mesmo ficheiro for carregado outra vez.
  async function fingerprint(file) {
    try {
      if (!(window.crypto && crypto.subtle)) return null;
      const MB = 1 << 20;
      const parts = [new TextEncoder().encode(String(file.size)), await file.slice(0, MB).arrayBuffer()];
      if (file.size > MB) parts.push(await file.slice(Math.max(MB, file.size - MB)).arrayBuffer());
      const buf = await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer());
      return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return null; }
  }
  function findDuplicate(f) {
    for (const r of S.rehearsals) for (const t of r.tracks) {
      if (f.hash && t.hash === f.hash) return { r, t, sure: true };
    }
    // Gravações antigas (sem impressão digital): só dá para comparar pelo tamanho do ficheiro original.
    for (const r of S.rehearsals) for (const t of r.tracks) {
      if (!t.hash && t.originalSize && t.originalSize === f.file.size) return { r, t, sure: false };
    }
    const twin = up.files.find((x) => x !== f && x.hash && x.hash === f.hash && up.files.indexOf(x) < up.files.indexOf(f));
    if (twin) return { twin };
    return null;
  }
  function dupText(f) {
    const d = f.dup;
    if (d.twin) return 'Este ficheiro já está escolhido acima.';
    const where = `no ensaio de ${parseLocalDate(d.r.date).toLocaleDateString('pt-PT')}${d.r.loose ? '' : ` (${d.r.title})`} como «${d.t.name}»`;
    return d.sure ? `Já foi carregado ${where}.` : `Parece já ter sido carregado ${where}.`;
  }
  async function checkDuplicates() {
    for (const f of up.files) {
      if (f.hash === undefined) f.hash = await fingerprint(f.file);
      if (f.dupChecked || f.state !== 'ready') continue;
      f.dupChecked = true;
      f.dup = findDuplicate(f);
      f.skip = !!f.dup;
    }
    renderUpList(); syncGo();
  }

  function renderUpList() {
    $('#up-list').innerHTML = up.files.map((f) => `
      <li class="up-item${f.skip ? ' skipped' : ''}" data-id="${f.id}">
        <input class="song" type="text" data-song="${f.id}" value="${esc(f.song)}" placeholder="Nome da música" aria-label="Nome da música" maxlength="120" autocomplete="off"${f.state === 'ready' || f.state === 'error' ? '' : ' disabled'}>
        <div class="take" data-take-for="${f.id}" hidden></div>
        <span class="name">${esc(f.file.name)}</span>
        <span class="size num">${f.result ? `${fmtSize(f.file.size)} → <strong>${fmtSize(f.result.size)}</strong>` : `${fmtSize(f.file.size)}${f.duration ? ' · ' + fmtDur(f.duration) : ''}`}</span>
        ${f.state !== 'ready' ? `<div class="bar"><i style="width:${Math.round((f.pct || 0) * 100)}%"></i></div>` : ''}
        ${f.status ? `<span class="status ${f.state === 'done' ? 'ok' : f.state === 'error' ? 'err' : ''}">${esc(f.status)}</span>` : ''}
        ${f.dup && f.state === 'ready' ? `<div class="dup"><span>${esc(dupText(f))}${f.skip ? ' Não vai ser enviado.' : ''}</span><button class="btn" data-dup="${f.id}">${f.skip ? 'Enviar na mesma' : 'Não enviar'}</button></div>` : ''}
        ${DEMO && f.state === 'done' && f.track ? `<button class="btn listen" data-listen="${f.id}">Ouvir resultado</button>` : ''}
      </li>`).join('');
    upTakes();
  }
  // Nomes repetidos no ensaio de destino (ou entre os ficheiros escolhidos): sugere "take N".
  function upTakes() {
    const date = $('#up-date').value, title = ($('#up-title').value || 'Ensaio').trim().toLowerCase();
    const r = S.rehearsals.find((x) => !x.loose && x.date === date && x.title.toLowerCase() === title);
    const names = r ? r.tracks.map((t) => t.name) : [];
    up.files.forEach((f) => {
      const box = document.querySelector(`[data-take-for="${f.id}"]`);
      const live = (f.state === 'ready' || f.state === 'error') && !f.skip;
      const song = (f.song || '').trim() || stripExt(f.file.name);
      const sug = live ? takeSuggestion(song, names) : null;
      if (live || f.state === 'done') names.push(song);
      f.take = sug ? sug.name : '';
      if (box) { box.innerHTML = takeHint(sug, `data-take-use="${f.id}"`); box.hidden = !sug; }
    });
  }
  $('#up-list').addEventListener('click', (e) => {
    const tk = e.target.closest('[data-take-use]');
    if (tk) {
      const f = up.files.find((x) => x.id === tk.dataset.takeUse);
      if (f && f.take) { f.song = f.take; const i = document.querySelector(`[data-song="${f.id}"]`); if (i) i.value = f.song; upTakes(); }
      return;
    }
    const d = e.target.closest('[data-dup]');
    if (d) { const f = up.files.find((x) => x.id === d.dataset.dup); if (f) { f.skip = !f.skip; renderUpList(); syncGo(); } return; }
    const b = e.target.closest('[data-listen]'); if (!b) return;
    const f = up.files.find((x) => x.id === b.dataset.listen);
    if (f && f.track) { dlg.close(); play(f.reh.id, f.track.id); }
  });

  $('#up-list').addEventListener('input', (e) => {
    const i = e.target.closest('[data-song]'); if (!i) return;
    const f = up.files.find((x) => x.id === i.dataset.song); if (f) f.song = i.value;
    upTakes();
  });
  // Se já há um ensaio nesse dia, sugere o mesmo nome, para as músicas novas irem para lá.
  let titleTouched = false;
  function suggestTitle() {
    if (titleTouched) return;
    const r = S.rehearsals.find((x) => !x.loose && x.date === $('#up-date').value);
    $('#up-title').value = r ? r.title : '';
  }
  $('#up-date').addEventListener('change', () => { suggestTitle(); upTakes(); });
  $('#up-title').addEventListener('input', () => { titleTouched = !!$('#up-title').value; upTakes(); });

  function syncGo() {
    const go = $('#up-go');
    const pending = up.files.filter((f) => (f.state === 'ready' || f.state === 'error') && !f.skip);
    go.disabled = up.busy || !pending.length || (!DEMO && (!hasToken() || (dbxBand() && !DBX.connected())));
    go.textContent = up.busy ? 'A trabalhar…' : selectedProfile() === 'original' ? 'Enviar' : (DEMO ? 'Comprimir' : 'Comprimir e enviar');
  }
  $('#up-profiles').addEventListener('change', syncGo);

  function setItem(f, patch) { Object.assign(f, patch); renderUpList(); }

  async function decode(file) {
    const data = await file.arrayBuffer();
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(2, 44100, 44100); // descodifica já a 44,1 kHz
    return new Promise((res, rej) => {
      const p = ctx.decodeAudioData(data, res, () => rej(new Error('Este formato não pode ser lido neste aparelho.')));
      if (p && p.then) p.then(res, () => rej(new Error('Este formato não pode ser lido neste aparelho.')));
    });
  }

  function makeWorker() {
    if (window.SOUNDBITE_WORKER_SRC) return new Worker(URL.createObjectURL(new Blob([window.SOUNDBITE_WORKER_SRC], { type: 'text/javascript' })));
    return new Worker('encoder-worker.js');
  }

  // PCM de um bocado do áudio [s0, s1) (em amostras), já em mono se o perfil o pede.
  function pcmFor(buf, p, s0, s1) {
    let chans;
    if (p.channels === 1 || buf.numberOfChannels === 1) {
      const n = s1 - s0, mono = new Float32Array(n);
      const nc = buf.numberOfChannels;
      for (let c = 0; c < nc; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[s0 + i] / nc; }
      chans = [mono];
    } else {
      chans = [buf.getChannelData(0).slice(s0, s1), buf.getChannelData(1).slice(s0, s1)];
    }
    const kbps = chans.length === 1 && p.channels === 2 ? Math.round(p.kbps / 2 / 32) * 32 || 64 : p.kbps;
    return { chans, kbps };
  }
  function encodeMp3(chans, sampleRate, kbps, onProgress) {
    return new Promise((res, rej) => {
      const w = makeWorker();
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') onProgress(m.pct / 100);
        else if (m.type === 'done') { w.terminate(); res(m.blob); }
        else { w.terminate(); rej(new Error('A compressão falhou: ' + m.message)); }
      };
      w.onerror = (e) => { w.terminate(); rej(new Error('A compressão falhou' + (e.message ? ': ' + e.message : '.'))); };
      w.postMessage({ channels: chans, sampleRate, kbps }, chans.map((c) => c.buffer));
    });
  }
  async function compress(file, key, onProgress) {
    const buf = await decode(file);
    const { chans, kbps } = pcmFor(buf, PROFILES[key], 0, buf.length);
    return { blob: await encodeMp3(chans, buf.sampleRate, kbps, onProgress), duration: buf.duration };
  }
  // Um bocado [a, b] (segundos) de áudio já descodificado, em MP3 (para os clips).
  async function encodeRange(buf, key, a, b, onProgress) {
    const s0 = Math.max(0, Math.floor(a * buf.sampleRate)), s1 = Math.min(buf.length, Math.ceil(b * buf.sampleRate));
    const { chans, kbps } = pcmFor(buf, PROFILES[key], s0, s1);
    return { blob: await encodeMp3(chans, buf.sampleRate, kbps, onProgress), duration: (s1 - s0) / buf.sampleRate };
  }

  $('#up-go').addEventListener('click', async () => {
    const date = $('#up-date').value;
    const title = ($('#up-title').value || 'Ensaio').trim();
    if (!date) { toast('Escolhe a data do ensaio.'); return; }
    const key = selectedProfile();
    const keep = key !== 'original' && $('#up-keep').checked;
    up.busy = true; syncGo();
    let wakeLock = null;
    try { wakeLock = navigator.wakeLock && await navigator.wakeLock.request('screen'); } catch (e) { /* opcional */ }
    let parentId = null, reh = null;
    let ok = 0;
    for (const f of up.files.filter((x) => (x.state === 'ready' || x.state === 'error') && !x.skip)) {
      try {
        const song = (f.song || '').replace(/[\/\\]/g, '-').replace(/\s+/g, ' ').trim() || stripExt(f.file.name);
        const ext0 = (f.file.name.match(/\.[a-z0-9]{2,5}$/i) || [''])[0];
        let blob = f.file, name = song + ext0, duration = f.duration, used = 'original';
        if (key !== 'original') {
          setItem(f, { state: 'work', pct: 0, status: 'A ler o áudio…' });
          const r = await compress(f.file, key, (p) => setItem(f, { pct: p * (DEMO ? 1 : 0.5), status: `A comprimir… ${Math.round(p * 100)}%` }));
          duration = r.duration;
          if (r.blob.size < f.file.size * 0.95) { blob = r.blob; name = song + '.mp3'; used = key; }
        }
        f.result = blob;
        if (DEMO) {
          reh = reh || findOrMakeDemoReh(date, title);
          const t = { id: 'up' + f.id, name: stripExt(name), duration, size: blob.size, profile: used, blobUrl: URL.createObjectURL(blob), hash: f.hash || null, originalSize: f.file.size, saved: used === 'original' && key !== 'original' ? 'já era leve' : '' };
          reh.tracks.push(t); f.track = t; f.reh = reh;
          if (keep && blob !== f.file) await backupUpload(f.file, '', t.id);
        } else {
          parentId = parentId || await ensureRehearsalFolder(date, title);
          setItem(f, { state: 'work', status: `A enviar para o ${where()}…` });
          const base = key === 'original' ? 0 : 0.5;
          const backup = keep && blob !== f.file;
          const span = backup ? (1 - base) / 2 : 1 - base;
          const sent = await (dbxBand() ? dbxUpload : uploadToDrive)(blob, name, parentId, { duration: String(Math.round(duration || 0)), profile: used, originalSize: String(f.file.size), ...(f.hash ? { hash: f.hash } : {}) },
            (p) => setItem(f, { pct: base + p * span, status: `A enviar… ${Math.round(p * 100)}%` }));
          if (backup) {
            setItem(f, { status: 'A guardar o original…' });
            await backupUpload(f.file, origName({ date, title }, song, ext0), sent.id,
              (p) => setItem(f, { pct: base + span + p * span, status: `A guardar o original… ${Math.round(p * 100)}%` }));
          }
        }
        ok++;
        const saved = blob !== f.file ? ` · ${Math.round((1 - blob.size / f.file.size) * 100)}% mais pequeno` : (key !== 'original' ? ' · enviado o original, que já era leve' : '');
        setItem(f, { state: 'done', pct: 1, status: (DEMO ? 'Comprimido' : 'Enviado') + saved });
      } catch (e) {
        setItem(f, { state: 'error', status: e.message || String(e) });
      }
    }
    up.busy = false; syncGo();
    try { wakeLock && wakeLock.release(); } catch (e) { /* ok */ }
    renderKeepBox($('#up-keepbox'));
    if (ok) {
      titleTouched = false;
      toast(DEMO ? 'Pronto. Podes ouvir o resultado na lista.' : `${ok} ${ok === 1 ? 'gravação enviada' : 'gravações enviadas'}.`);
      if (DEMO) { S.rehearsals.sort((a, b) => b.date.localeCompare(a.date)); S.open.add(reh.id); render(); }
      else { S.open.clear(); await load(); const r = S.rehearsals.find((x) => x.id === parentId); if (r) { S.open.add(r.id); render(); } }
    }
  });

  function findOrMakeDemoReh(date, title) {
    let r = S.rehearsals.find((x) => x.date === date && x.title.toLowerCase() === title.toLowerCase());
    if (!r) { r = { id: 'demo-' + date + title, date, title, tracks: [] }; S.rehearsals.push(r); }
    return r;
  }

  // ---------- Configuração inicial (criar pasta) ----------
  const setupDlg = $('#setup');
  function openSetup() {
    loadGis().catch((e) => { $('#setup-status').textContent = e.message; });
    if (!$('#setup-name').value) $('#setup-name').value = CFG.bandName || '';
    $('#setup-where-row').hidden = !DBX_ON;
    syncSetupWhere();
    setupDlg.showModal();
  }
  $('#setup-close').addEventListener('click', () => setupDlg.close());
  function syncSetupWhere() {
    const dx = DBX_ON && $('#setup-where').value === 'dropbox';
    document.querySelectorAll('.setup-where-name').forEach((el) => { el.textContent = dx ? 'Dropbox' : 'Google Drive'; });
    $('#setup-go').textContent = dx && !DBX.connected() ? 'Ligar o Dropbox e criar' : 'Criar a banda';
  }
  $('#setup-where').addEventListener('change', syncSetupWhere);
  $('#setup-go').addEventListener('click', async () => {
    const st = $('#setup-status');
    try {
      const name = cleanName($('#setup-name').value);
      if (!name) { st.textContent = 'Escreve o nome da banda.'; $('#setup-name').focus(); return; }
      const whereTo = $('#setup-where') && !$('#setup-where-row').hidden ? $('#setup-where').value : 'drive';
      if (!hasToken()) await signIn();
      st.textContent = whereTo === 'dropbox' && !DBX.connected() ? 'A abrir o Dropbox…' : 'A criar a banda…';
      // Se esta conta já tem bandas (por exemplo noutro telemóvel), usa-as em vez de criar outra.
      if (!(await findRootFolder())) {
        if (whereTo === 'dropbox') folderId = await newBand(name, 'dropbox');
        else { folderId = await createRootFolder(name); rememberBandName(folderId, name); }
      }
      store.set('folderId', folderId);
      store.set('bandName', bandName());
      S.noFolder = false;
      st.textContent = '';
      setupDlg.close();
      toast('Banda criada. Já podes carregar gravações.');
      load();
    } catch (e) { st.textContent = e.message; }
  });

  // ---------- Arranque ----------
  if ('serviceWorker' in navigator && !window.SOUNDBITE_FORCE_DEMO && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
    // Quando uma versão nova da app fica ativa, recarrega uma vez para a usar.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
  // Regresso do Dropbox (?code=…&state=…): troca o código pelo token e, se foi para criar uma banda, cria-a.
  async function dbxReturn() {
    if (!DBX_ON || !params.has('state')) return;
    let r;
    try { r = await DBX.finish(params); } catch (e) { r = { ok: false, error: 'Não foi possível ligar o Dropbox: ' + e.message }; }
    if (!r) return;
    history.replaceState(null, '', location.pathname);
    if (!r.ok) { toast(r.error); return; }
    const p = r.pending;
    if (p && p.action === 'newBand' && p.name) {
      try {
        folderId = await dbxCreateBand(p.name);
        rememberBandName(folderId, p.name);
        store.set('folderId', folderId); store.set('bandName', p.name);
        toast(`Dropbox ligado. Banda “${p.name}” criada: já podes carregar gravações.`);
      } catch (e) { toast(e.message); }
    } else toast('Dropbox ligado.');
  }
  if (MODE === 'listen') startListen();
  else {
    if (!DEMO) loadGis().catch(() => {}); // prepara o botão "Entrar com Google"
    dbxReturn().finally(load);
  }
})();
