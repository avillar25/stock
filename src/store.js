// Stock · capa de datos: guarda todo en este dispositivo y lo sincroniza con tu cuenta de Firebase
// (proyecto propio de Stock) en users/<uid>/stock/<documento>.
// Cada documento es un mapa clave → valor, y cada clave lleva su hora de cambio: si cambias cosas
// en el móvil y en el PC, al juntarlas gana en cada clave la más reciente (y no se pierde nada).
(function () {
  'use strict';
  const FBV = '11.10.0';
  const IN_APP = location.hostname === 'localhost' || location.protocol === 'capacitor:';
  let KEY = 'stock-data-local';
  let docs = {};                      // nombre → { v: {clave: valor}, t: {clave: ms} }
  const dirty = new Set();
  const subs = new Set();
  const SYNC = { on: false, uid: null, email: '', err: null, last: 0, pending: 0 };
  let fb = null, auth = null, fs = null, pushTimer = null, saveTimer = null;

  const notify = (names) => subs.forEach(f => { try { f(names); } catch (e) { console.error(e); } });
  // Copia local en IndexedDB (cabe mucho más que en localStorage: fotos incluidas)
  let dbP = null;
  function idb() {
    if (!dbP) dbP = new Promise((res, rej) => {
      const r = indexedDB.open('stock', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  async function idbGet(k) { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbSet(k, v) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      idbSet(KEY, docs).catch(e => { console.error('[Stock] no se pudo guardar en el dispositivo', e); toast('No se pudo guardar en este dispositivo'); });
    }, 120);
  }
  const D = n => (docs[n] = docs[n] || { v: {}, t: {} });

  /* ---------- API para la app ---------- */
  const Store = {
    get(name) { return (docs[name] && docs[name].v) || {}; },
    times(name) { return (docs[name] && docs[name].t) || {}; },
    val(name, key) { const d = docs[name]; return d ? d.v[key] : undefined; },
    names() { return Object.keys(docs); },
    set(name, key, value) {
      const d = D(name);
      if (value === undefined || value === null) delete d.v[key]; else d.v[key] = value;
      d.t[key] = Date.now();
      dirty.add(name); persist(); notify([name]); pushSoon();
    },
    setMany(name, obj) {   // {clave: valor|null}
      const d = D(name), now = Date.now();
      for (const [k, v] of Object.entries(obj)) { if (v === null || v === undefined) delete d.v[k]; else d.v[k] = v; d.t[k] = now; }
      dirty.add(name); persist(); notify([name]); pushSoon();
    },
    on(f) { subs.add(f); return () => subs.delete(f); },
    sync: SYNC,
    exportAll() { const o = {}; for (const [n, d] of Object.entries(docs)) o[n] = d.v; return { app: 'stock', v: 1, at: new Date().toISOString(), docs: o }; },
    // mode: 'merge' (añade y actualiza), 'missing' (solo añade lo que no está) o 'replace'. Devuelve lo que ha tocado.
    importAll(data, mode) {
      if (!data || !data.docs) throw new Error('El archivo no es una copia de Stock');
      const now = Date.now(), names = [], touched = [];
      for (const [n, v] of Object.entries(data.docs)) {
        const d = D(n);
        if (mode === 'replace') for (const k of Object.keys(d.v)) if (!(k in v)) { delete d.v[k]; d.t[k] = now; }
        for (const [k, val] of Object.entries(v || {})) {
          if (mode === 'missing' && k in d.v) continue;
          d.v[k] = val; d.t[k] = now; touched.push([n, k]);
        }
        dirty.add(n); names.push(n);
      }
      persist(); notify(names); pushSoon();
      return touched;
    },
    countExisting(data) { let e = 0, t = 0; for (const [n, v] of Object.entries((data && data.docs) || {})) for (const k of Object.keys(v || {})) { t++; if (docs[n] && k in docs[n].v) e++; } return { e, t }; },
    signOut() { if (fb && auth) fb.signOut(auth); },
    // Copias semanales en Firebase (users/<uid>/backups/<fecha>), sin las fotos subidas; se guardan las 8 últimas
    async listBackups() {
      if (!SYNC.on || !fb) return [];
      const q = await fb.getDocs(fb.collection(fs, 'users', SYNC.uid, 'backups'));
      return q.docs.map(d => ({ id: d.id, at: d.data().at, n: d.data().n })).sort((a, b) => b.id < a.id ? -1 : 1);
    },
    async getBackup(id) { const d = await fb.getDoc(fb.doc(fs, 'users', SYNC.uid, 'backups', id)); return d.exists() ? JSON.parse(d.data().j) : null; },
    async backupNow(force) {
      if (!SYNC.on || !fb) throw new Error('Sin conexión con Firebase');
      const data = Store.exportAll(); let n = 0;
      for (const k of Object.keys(data.docs)) { if (/^(img|cover)-/.test(k)) delete data.docs[k]; else n += Object.keys(data.docs[k] || {}).length; }
      if (!n) return null;   // nada que guardar (p. ej. aún no han llegado los datos)
      const list = await Store.listBackups(), id = new Date().toISOString().slice(0, force ? 16 : 10).replace(/[:T]/g, '-');
      if (!force && list[0] && Date.now() - list[0].at < 7 * 864e5) return null;
      await fb.setDoc(fb.doc(fs, 'users', SYNC.uid, 'backups', id), { j: JSON.stringify(data), at: Date.now(), n });
      const all = [{ id }, ...list.filter(b => b.id !== id)];
      for (const b of all.slice(8)) await fb.deleteDoc(fb.doc(fs, 'users', SYNC.uid, 'backups', b.id));
      return id;
    },
    inApp: IN_APP,
  };
  window.Store = Store;

  /* ---------- Sincronización con Firestore ---------- */
  function pushSoon() { if (!SYNC.on) { badge(); return; } clearTimeout(pushTimer); pushTimer = setTimeout(push, 700); badge(); }
  async function push() {
    pushTimer = null;
    if (!SYNC.on || !fs) return;
    const names = [...dirty]; dirty.clear();
    SYNC.pending = names.length; badge();
    for (const n of names) {
      try {
        const j = JSON.stringify(docs[n] || { v: {}, t: {} });
        if (j.length > 900000) { SYNC.err = `«${n}» es demasiado grande para la nube (fotos muy pesadas)`; continue; }
        await fb.setDoc(fb.doc(fs, 'users', SYNC.uid, 'stock', n), { j, at: Date.now() });
      } catch (e) { dirty.add(n); SYNC.err = 'No se pudo subir: ' + ((e && e.message) || e); }
    }
    SYNC.pending = dirty.size; if (!dirty.size) SYNC.last = Date.now(); badge();
    if (dirty.size) pushTimer = setTimeout(push, 8000);
  }
  function merge(n, remote) {
    const d = D(n), changed = [];
    let localNewer = false;
    for (const k of new Set([...Object.keys(d.t), ...Object.keys(remote.t || {})])) {
      const tl = d.t[k] || 0, tr = (remote.t || {})[k] || 0;
      if (tr > tl) {
        if (k in (remote.v || {})) d.v[k] = remote.v[k]; else delete d.v[k];
        d.t[k] = tr; changed.push(k);
      } else if (tl > tr) localNewer = true;
    }
    if (localNewer) dirty.add(n);
    return changed.length > 0;
  }
  function onRemote(snap) {
    if (snap.metadata.hasPendingWrites) return;
    const names = [];
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') return;
      let r; try { r = JSON.parse(ch.doc.data().j || '{}'); } catch (e) { return; }
      if (merge(ch.doc.id, r)) names.push(ch.doc.id);
    });
    // lo que solo existe aquí (p. ej. creado sin conexión) también se sube
    if (!onRemote.first) { onRemote.first = true; const there = new Set(snap.docs.map(d => d.id)); for (const n of Object.keys(docs)) if (!there.has(n)) dirty.add(n); }
    SYNC.err = null; SYNC.last = Date.now();
    if (names.length) { persist(); notify(names); }
    if (dirty.size) pushSoon(); else badge();
  }

  /* ---------- Indicador de sincronización ---------- */
  function badge() {
    const b = document.getElementById('syncDot'); if (!b) return;
    let cls = 'ok', t = 'Sincronizado con tu cuenta';
    if (!SYNC.on) { cls = 'off'; t = SYNC.err || 'Sin conexión: los cambios se guardan en este dispositivo'; }
    else if (SYNC.err) { cls = 'err'; t = SYNC.err; }
    else if (dirty.size || pushTimer || SYNC.pending) { cls = 'busy'; t = 'Guardando en tu cuenta…'; }
    b.className = 'sync ' + cls; b.title = t;
  }
  Store.badge = badge;
  function toast(t) { if (window.StockToast) window.StockToast(t); }

  /* ---------- Pantallas de acceso ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ERR = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos', 'auth/wrong-password': 'Correo o contraseña incorrectos',
    'auth/user-not-found': 'Correo o contraseña incorrectos', 'auth/email-already-in-use': 'Ya existe una cuenta con ese correo',
    'auth/weak-password': 'La contraseña es demasiado débil', 'auth/invalid-email': 'El correo no es válido',
    'auth/missing-password': 'Escribe la contraseña', 'auth/network-request-failed': 'Sin conexión a internet',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
  };
  const nice = e => ERR[e && e.code] || (e && e.message) || String(e);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function screen(html, bind) {
    let d = document.getElementById('login');
    if (!d) { d = document.createElement('div'); d.id = 'login'; document.body.appendChild(d); }
    d.innerHTML = `<form class="lbox" novalidate><div class="lhead"><img src="icon-192.png" alt=""><h1>Stock</h1></div>${html}<div class="lmsg" id="lMsg"></div></form>`;
    const $ = id => d.querySelector('#' + id);
    const msg = (t, ok) => { const m = $('lMsg'); m.textContent = t || ''; m.className = 'lmsg' + (ok ? ' ok' : ''); };
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };
    bind($, msg, busy, d.querySelector('form'));
  }
  function showLogin(prefill = '') {
    screen(`<p>Entra con tu cuenta para ver tu colección en cualquier PC o móvil. ¿Primera vez? Pulsa «Crear cuenta».</p>
      <label>Correo<input type="email" id="lEmail" autocomplete="email" inputmode="email"></label>
      <label>Contraseña<input type="password" id="lPass" autocomplete="current-password"></label>
      <button class="btn pri" type="submit" id="lGo">Entrar</button>
      <div class="lrow"><button class="lnk" type="button" id="lReset">He olvidado la contraseña</button>
      <button class="lnk" type="button" id="lNew">Crear cuenta</button></div>`,
    ($, msg, busy, form) => {
      $('lEmail').value = prefill;
      form.onsubmit = ev => { ev.preventDefault(); msg('');
        const em = $('lEmail').value.trim(), pw = $('lPass').value;
        if (!EMAIL_RE.test(em)) return msg('Escribe un correo válido');
        if (!pw) return msg('Escribe la contraseña');
        busy($('lGo'), async () => { try { await fb.signInWithEmailAndPassword(auth, em, pw); } catch (e) { msg(nice(e)); } });
      };
      $('lReset').onclick = () => { const em = $('lEmail').value.trim();
        if (!EMAIL_RE.test(em)) return msg('Escribe arriba tu correo y vuelve a pulsar');
        busy($('lReset'), async () => { try { await fb.sendPasswordResetEmail(auth, em); msg('Si hay una cuenta con ese correo, te llegará un enlace para cambiar la contraseña.', true); } catch (e) { msg(nice(e)); } });
      };
      $('lNew').onclick = () => showSignup($('lEmail').value.trim());
    });
  }
  function showSignup(prefill = '') {
    screen(`<p>Crea una cuenta para guardar tu colección y verla en cualquier PC o móvil.</p>
      <label>Correo<input type="email" id="lEmail" autocomplete="email"></label>
      <label>Contraseña<input type="password" id="lPass" autocomplete="new-password"><span class="hint">Mínimo 8 caracteres, con letras y números.</span></label>
      <button class="btn pri" type="submit" id="lGo">Crear cuenta</button>
      <button class="lnk" type="button" id="lBack">Ya tengo cuenta</button>`,
    ($, msg, busy, form) => {
      $('lEmail').value = prefill;
      form.onsubmit = ev => { ev.preventDefault(); msg('');
        const em = $('lEmail').value.trim(), pw = $('lPass').value;
        if (!EMAIL_RE.test(em)) return msg('Escribe un correo válido');
        if (pw.length < 8 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return msg('La contraseña necesita al menos 8 caracteres, con letras y números');
        busy($('lGo'), async () => { try { const c = await fb.createUserWithEmailAndPassword(auth, em, pw); await fb.sendEmailVerification(c.user); } catch (e) { msg(nice(e)); } });
      };
      $('lBack').onclick = () => showLogin($('lEmail').value.trim());
    });
  }
  function showVerify(u) {
    screen(`<p>Te he enviado un correo a <b>${esc(u.email)}</b> para confirmar la cuenta. Ábrelo y vuelve aquí.</p>
      <button class="btn pri" type="submit" id="lGo">Ya lo he verificado</button>
      <button class="lnk" type="button" id="lOut">Usar otra cuenta</button>`,
    ($, msg, busy, form) => {
      form.onsubmit = ev => { ev.preventDefault();
        busy($('lGo'), async () => { await u.reload(); if (auth.currentUser.emailVerified) enter(auth.currentUser); else msg('Todavía no consta como verificado.'); });
      };
      $('lOut').onclick = () => fb.signOut(auth);
    });
  }

  /* ---------- Arranque ---------- */
  let started = false, resolveReady;
  window.StoreReady = new Promise(r => { resolveReady = r; });
  async function enter(u) {
    if (started) return;
    started = true;
    SYNC.uid = u.uid; SYNC.email = u.email || ''; SYNC.on = !u.offline;
    try { localStorage.setItem('stock-last', JSON.stringify({ uid: u.uid, email: u.email || '' })); } catch (e) {}
    KEY = 'stock-data-' + u.uid;
    try { docs = (await idbGet(KEY)) || {}; } catch (e) { docs = {}; }
    const l = document.getElementById('login'); if (l) l.remove();
    resolveReady(Store);
    if (u.offline) { SYNC.err = 'Sin conexión: los cambios se guardan aquí y se subirán cuando vuelvas a abrir con internet'; badge(); return; }
    fb.onSnapshot(fb.collection(fs, 'users', u.uid, 'stock'), { includeMetadataChanges: true }, onRemote, e => {
      SYNC.err = (e && e.code === 'permission-denied') ? 'Sin permiso en Firebase (revisa las reglas de Firestore)' : String((e && e.message) || e); badge();
    });
    setTimeout(() => Store.backupNow().catch(() => {}), 30000);   // copia semanal automática
    const flush = () => { if (pushTimer) { clearTimeout(pushTimer); push(); } };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
  }
  (async () => {
    // ?local: abre sin cuenta, solo con los datos de este navegador (para pruebas)
    if (new URLSearchParams(location.search).has('local')) { enter({ uid: 'local', email: '', offline: true }); return; }
    screen('<p>Cargando…</p>', () => {});
    try {
      const [app, au, st] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FBV}/firebase-firestore.js`),
      ]);
      fb = { ...au, ...st };
      const fapp = app.initializeApp(window.FIREBASE_CONFIG, 'stock');
      auth = au.getAuth(fapp); auth.languageCode = 'es';
      fs = st.initializeFirestore(fapp, {});
      await au.setPersistence(auth, au.browserLocalPersistence).catch(() => {});
      au.onAuthStateChanged(auth, u => {
        if (!u) { if (started) location.reload(); else showLogin(); return; }
        if (!u.emailVerified) { showVerify(u); return; }
        enter(u);
      });
    } catch (e) {
      let last = null; try { last = JSON.parse(localStorage.getItem('stock-last') || 'null'); } catch (e2) {}
      if (last && last.uid) { enter({ uid: last.uid, email: last.email, offline: true }); return; }
      screen(`<p>No se puede conectar ahora mismo. Comprueba la conexión a internet.</p><button class="btn pri" type="button" id="lR">Reintentar</button>`,
        $ => { $('lR').onclick = () => location.reload(); });
    }
  })();
})();
