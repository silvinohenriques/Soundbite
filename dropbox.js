/* Soundbite: ligação ao Dropbox (alternativa ao Google Drive para guardar as gravações de uma banda).
   - Login OAuth 2 com PKCE (sem segredo no cliente), acesso "App folder": a app só vê a pasta Apps/<nome da app>
     no Dropbox de quem a liga, tal como o drive.file no Google Drive.
   - O token de acesso dura ~4 horas; o refresh token fica neste aparelho e renova-o sozinho.
   - Este ficheiro só fala com a API do Dropbox. O que é uma banda, um ensaio, etc. está em app.js. */
(() => {
  'use strict';
  const API = 'https://api.dropboxapi.com/2';
  const CONTENT = 'https://content.dropboxapi.com/2';
  const AUTH = 'https://www.dropbox.com/oauth2/authorize';
  const TOKEN = 'https://api.dropboxapi.com/oauth2/token';
  const SIMPLE_MAX = 140 * 1024 * 1024; // acima disto, envio por partes (o limite do upload simples é 150 MB)
  const CHUNK = 32 * 1024 * 1024;

  // O cabeçalho Dropbox-API-Arg só aceita ASCII: acentos e "·" vão como \uXXXX.
  const argHeader = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

  function apiError(status, body) {
    let summary = '', msg = `Erro ${status} do Dropbox`;
    try { const j = JSON.parse(body); summary = j.error_summary || ''; msg = j.user_message && j.user_message.text || summary || msg; } catch (e) { if (body) msg = body.slice(0, 200); }
    const e = new Error(msg);
    e.dbx = true; e.summary = summary; e.httpStatus = status;
    try { e.data = JSON.parse(body); } catch (x) { /* sem JSON */ }
    return e;
  }
  function authError() {
    const e = new Error('O Dropbox pediu para voltares a ligar a conta. Abre o menu da banda (o nome no topo) e carrega em “Ligar Dropbox”.');
    e.dbx = true; e.dbxAuth = true; return e;
  }

  window.SoundbiteDropbox = function (appKey, store, redirectUri) {
    const read = () => { try { return JSON.parse(store.get('dbx.auth') || 'null'); } catch (e) { return null; } };
    let auth = read(); // { at, exp, rt, email, account }
    const save = () => store.set('dbx.auth', auth ? JSON.stringify(auth) : null);

    const D = {
      enabled: !!appKey,
      connected: () => !!(auth && auth.rt),
      email: () => (auth && auth.email) || '',

      // Vai para o Dropbox (a página toda) e volta para a app com ?code=…&state=…
      async connect(pending) {
        if (!appKey) throw new Error('Falta o App key do Dropbox em config.js (ver GUIA.md, “Dropbox”).');
        const verifier = rand(48), state = rand(16);
        const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
        store.set('dbx.pkce', JSON.stringify({ verifier, state, pending: pending || null, at: Date.now() }));
        const u = new URL(AUTH);
        Object.entries({ client_id: appKey, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256',
          token_access_type: 'offline', redirect_uri: redirectUri, state }).forEach(([k, v]) => u.searchParams.set(k, v));
        location.assign(u.toString());
      },

      // Chamado no arranque. Devolve null se o endereço não é o regresso do Dropbox; senão { ok, pending, error }.
      async finish(params) {
        let p = null;
        try { p = JSON.parse(store.get('dbx.pkce') || 'null'); } catch (e) { /* ignora */ }
        if (!p || !params.get('state') || params.get('state') !== p.state) return null;
        store.set('dbx.pkce', null);
        if (params.get('error')) return { ok: false, pending: p.pending, error: params.get('error') === 'access_denied' ? 'Ligação ao Dropbox cancelada.' : 'O Dropbox recusou a ligação: ' + (params.get('error_description') || params.get('error')) };
        const res = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code: params.get('code') || '', grant_type: 'authorization_code', code_verifier: p.verifier, client_id: appKey, redirect_uri: redirectUri }) });
        if (!res.ok) return { ok: false, pending: p.pending, error: 'Não foi possível ligar o Dropbox: ' + apiError(res.status, await res.text()).message };
        const j = await res.json();
        auth = { at: j.access_token, exp: Date.now() + Number(j.expires_in || 14400) * 1000, rt: j.refresh_token, account: j.account_id };
        save();
        try { const me = await D.rpc('/users/get_current_account', null); auth.email = me.email || ''; save(); } catch (e) { /* opcional */ }
        return { ok: true, pending: p.pending };
      },

      async disconnect() {
        if (auth && auth.at) await fetch(API + '/auth/token/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + auth.at } }).catch(() => {});
        auth = null; save();
      },
      forget() { auth = null; save(); },

      async token(force) {
        if (!auth || !auth.rt) throw authError();
        if (!force && auth.at && Date.now() < auth.exp - 60000) return auth.at;
        const res = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: auth.rt, client_id: appKey }) });
        if (res.status === 400 || res.status === 401) { auth.at = ''; auth.rt = ''; save(); throw authError(); }
        if (!res.ok) throw apiError(res.status, await res.text());
        const j = await res.json();
        auth.at = j.access_token; auth.exp = Date.now() + Number(j.expires_in || 14400) * 1000; save();
        return auth.at;
      },

      // Pedido normal (JSON) à API. body null = sem corpo.
      async rpc(path, body) {
        for (let i = 0; i < 2; i++) {
          const headers = { Authorization: 'Bearer ' + await D.token(i > 0) };
          if (body != null) headers['Content-Type'] = 'application/json';
          const res = await fetch(API + path, { method: 'POST', headers, body: body != null ? JSON.stringify(body) : undefined });
          if (res.status === 401 && i === 0) continue;
          if (res.status === 401) throw authError();
          if (!res.ok) throw apiError(res.status, await res.text());
          const txt = await res.text();
          return txt ? JSON.parse(txt) : {};
        }
      },

      // Descarrega um ficheiro (path pode ser "id:…") como Blob, com progresso.
      async download(path, onProgress, mime) {
        let res;
        for (let i = 0; i < 2; i++) {
          res = await fetch(CONTENT + '/files/download', { method: 'POST', headers: { Authorization: 'Bearer ' + await D.token(i > 0), 'Dropbox-API-Arg': argHeader({ path }) } });
          if (res.status !== 401) break;
        }
        if (res.status === 401) throw authError();
        if (!res.ok) throw apiError(res.status, await res.text());
        let meta = {}; try { meta = JSON.parse(res.headers.get('Dropbox-API-Result') || '{}'); } catch (e) { /* ignora */ }
        const total = Number(res.headers.get('Content-Length')) || meta.size || 0;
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
        return new Blob(parts, { type: mime || 'audio/mpeg' });
      },

      // Envia um ficheiro. mode: 'add' (com autorename) ou 'overwrite'. Devolve os metadados do Dropbox (id, path_display, size…).
      async upload(blob, path, mode, onProgress) {
        const commit = { path, mode: mode || 'add', autorename: mode !== 'overwrite', mute: true };
        const prog = (p) => onProgress && onProgress(Math.min(1, p));
        if (blob.size <= SIMPLE_MAX) return D.xhr(CONTENT + '/files/upload', commit, blob, prog);
        let off = 0;
        const first = blob.slice(0, CHUNK);
        const { session_id } = await D.xhr(CONTENT + '/files/upload_session/start', { close: false }, first, (p) => prog((p * first.size) / blob.size));
        off = first.size;
        while (blob.size - off > CHUNK) {
          const part = blob.slice(off, off + CHUNK), base = off;
          await D.xhr(CONTENT + '/files/upload_session/append_v2', { cursor: { session_id, offset: off }, close: false }, part, (p) => prog((base + p * part.size) / blob.size));
          off += part.size;
        }
        const last = blob.slice(off), base = off;
        return D.xhr(CONTENT + '/files/upload_session/finish', { cursor: { session_id, offset: off }, commit }, last, (p) => prog((base + p * last.size) / blob.size));
      },
      async xhr(url, arg, blob, onProgress) {
        for (let i = 0; i < 2; i++) {
          const tok = await D.token(i > 0);
          const r = await new Promise((res, rej) => {
            const x = new XMLHttpRequest();
            x.open('POST', url);
            x.setRequestHeader('Authorization', 'Bearer ' + tok);
            x.setRequestHeader('Dropbox-API-Arg', argHeader(arg));
            x.setRequestHeader('Content-Type', 'application/octet-stream');
            x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
            x.onload = () => res(x);
            x.onerror = () => rej(new Error('O envio para o Dropbox falhou. Verifica a ligação à internet.'));
            x.send(blob);
          });
          if (r.status === 401 && i === 0) continue;
          if (r.status === 401) throw authError();
          if (r.status < 200 || r.status >= 300) throw apiError(r.status, r.responseText);
          return r.responseText ? JSON.parse(r.responseText) : {};
        }
      },

      // Lista uma pasta (com todas as páginas). Pasta que não existe = lista vazia.
      async list(path, recursive) {
        let r;
        try { r = await D.rpc('/files/list_folder', { path, recursive: !!recursive, include_deleted: false, limit: 2000 }); }
        catch (e) { if (/not_found/.test(e.summary || '')) return []; throw e; }
        const out = [...r.entries];
        while (r.has_more) { r = await D.rpc('/files/list_folder/continue', { cursor: r.cursor }); out.push(...r.entries); }
        return out;
      },
      async meta(path) {
        try { return await D.rpc('/files/get_metadata', { path }); }
        catch (e) { if (/not_found/.test(e.summary || '')) return null; throw e; }
      },
      // Cria uma pasta. Se já existir (e autorename for false), devolve a que existe.
      async mkdir(path, autorename) {
        try { return (await D.rpc('/files/create_folder_v2', { path, autorename: !!autorename })).metadata; }
        catch (e) { if (!autorename && /conflict/.test(e.summary || '')) { const m = await D.meta(path); if (m) return m; } throw e; }
      },
      async move(from, to) { return (await D.rpc('/files/move_v2', { from_path: from, to_path: to, autorename: true })).metadata; },
      async copy(from, to) { return (await D.rpc('/files/copy_v2', { from_path: from, to_path: to, autorename: true })).metadata; },
      async remove(path) {
        try { await D.rpc('/files/delete_v2', { path }); }
        catch (e) { if (!/not_found/.test(e.summary || '')) throw e; }
      },
      async readJSON(path) {
        try { const b = await D.download(path, null, 'application/json'); return JSON.parse(await b.text()); }
        catch (e) { if (/not_found/.test(e.summary || '')) return null; throw e; }
      },
      async writeJSON(path, obj) {
        return D.upload(new Blob([JSON.stringify(obj)], { type: 'application/json' }), path, 'overwrite');
      },

      // Link público "só ver" de um ficheiro. Se já existir, devolve o que existe.
      async link(path) {
        try { return (await D.rpc('/sharing/create_shared_link_with_settings', { path })).url; }
        catch (e) {
          if (!/shared_link_already_exists/.test(e.summary || '')) throw e;
          const m = e.data && e.data.error && e.data.error.shared_link_already_exists && e.data.error.shared_link_already_exists.metadata;
          if (m && m.url) return m.url;
          const r = await D.rpc('/sharing/list_shared_links', { path, direct_only: true });
          if (r.links && r.links[0]) return r.links[0].url;
          throw e;
        }
      },
      async unlink(url) {
        try { await D.rpc('/sharing/revoke_shared_link', { url }); }
        catch (e) { if (!/not_found|access_denied/.test(e.summary || '')) throw e; }
      }
    };
    return D;
  };

  // Link partilhado → endereço que toca diretamente no <audio> (e aceita pedidos de outra origem, para o excerto).
  window.SoundbiteDropbox.raw = (url) => {
    try {
      const u = new URL(url);
      if (!/(^|\.)dropbox\.com$/.test(u.hostname) && !/(^|\.)dropboxusercontent\.com$/.test(u.hostname)) return '';
      u.hostname = 'dl.dropboxusercontent.com';
      u.searchParams.delete('dl'); u.searchParams.delete('raw');
      return u.toString();
    } catch (e) { return ''; }
  };
  // Link partilhado → página do Dropbox que descarrega o ficheiro.
  window.SoundbiteDropbox.download = (url) => {
    try { const u = new URL(url); u.searchParams.set('dl', '1'); return u.toString(); } catch (e) { return url; }
  };
})();
