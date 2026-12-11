/* Départ – remplace les services de claude.ai par des équivalents du navigateur.
   Données : stockées sur l'appareil (localStorage). Prototype de test, sans serveur. */
(() => {
  const KEY = 'depart-db-v1', store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  const subs = new Set();
  const notify = () => queueMicrotask(() => subs.forEach(f => { try { f(); } catch (e) {} }));
  const snapDoc = (id, data) => ({ id, data: () => JSON.parse(JSON.stringify(data)) });
  const db = {
    collection(c) {
      const docs = () => Object.keys(store).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => snapDoc(k.slice(c.length + 1), store[k]));
      return { onSnapshot(cb) { const f = () => cb({ docs: docs() }); subs.add(f); f(); return () => subs.delete(f); } };
    },
    doc(p) {
      return {
        async set(v) { store[p] = JSON.parse(JSON.stringify(v)); persist(); notify(); },
        async delete() { delete store[p]; persist(); notify(); },
        onSnapshot(cb) { const f = () => cb({ exists: p in store, data: () => store[p] && JSON.parse(JSON.stringify(store[p])) }); subs.add(f); f(); return () => subs.delete(f); }
      };
    }
  };
  // ponytail: plus de parcours d'exemple (remplacés par les itinéraires OpenStreetMap) ; on retire ceux déjà installés
  const seeded = (async () => {
    if ((store.__seeded || 0) >= 3) return;
    for (const k of Object.keys(store)) if (k === 'profiles/depart-exemples' || (k.startsWith('routes/') && store[k] && store[k].createdBy === 'depart-exemples')) delete store[k];
    store.__seeded = 3; persist(); notify();
  })();

  try { const a = new URLSearchParams(location.search).get('admin'); if (a === '1') localStorage.setItem('depart-admin', '1'); if (a === '0') localStorage.removeItem('depart-admin'); } catch (e) {}
  let uid; try { uid = localStorage.getItem('depart-uid'); if (!uid) { uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem('depart-uid', uid); } } catch (e) { uid = 'invite'; }
  const user = { id: async () => uid, canEdit: async () => { try { return localStorage.getItem('depart-admin') === '1'; } catch (e) { return false; } }, can: async () => true };

  const downloads = { async save({ filename, data }) { const b = data instanceof Blob ? data : new Blob([data], { type: /\.svg$/.test(filename) ? 'image/svg+xml' : 'application/gpx+xml' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } };

  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
    let rec = null; const cb = {};
    return {
      start() { return new Promise((res, rej) => { let ok = false; rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = true;
        rec.onstart = () => { ok = true; cb.s && cb.s({ state: 'listening' }); res(); };
        rec.onresult = e => { let fin = '', part = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else part += t; } if (fin) cb.f && cb.f({ text: fin.trim() }); else if (part) cb.p && cb.p({ text: part.trim() }); };
        rec.onerror = e => { if (!ok) rej({ code: e.error === 'not-allowed' ? 'not_granted' : 'error' }); };
        rec.onend = () => cb.s && cb.s({ state: 'idle', reason: 'stopped' });
        try { rec.start(); } catch (e) { rej({ code: 'error' }); } }); },
      stop() { try { rec && rec.stop(); } catch (e) {} return Promise.resolve(); },
      onPartial(f) { cb.p = f; }, onFinal(f) { cb.f = f; }, onState(f) { cb.s = f; }
    };
  }
  // voix française la plus naturelle : « Natural/Online » (Edge, voix neuronales), puis Google (Chrome), puis une voix fr-FR
  window.frVoice = () => { const V = (window.speechSynthesis && speechSynthesis.getVoices() || []).filter(v => /^fr/i.test(v.lang));
    return V.find(v => /natural|online|neural/i.test(v.name)) || V.find(v => /google/i.test(v.name)) || V.find(v => /fr[-_]FR/i.test(v.lang)) || V[0] || null; };
  function makeTts() {
    if (!('speechSynthesis' in window)) return null;
    let cb = null; const voice = () => window.frVoice();
    return {
      speak(text) { return new Promise(res => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; const v = voice(); if (v) u.voice = v; u.rate = 1.05;
        u.onstart = () => cb && cb({ state: 'speaking' }); u.onend = u.onerror = () => { cb && cb({ state: 'idle' }); res(); }; speechSynthesis.speak(u); }); },
      stop() { speechSynthesis.cancel(); cb && cb({ state: 'idle' }); }, onState(f) { cb = f; }
    };
  }

  /* ---------- Bip bip local : compréhension par mots-clés, sans IA ---------- */
  const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’]/g, ' ').replace(/\s+/g, ' ').trim();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const SP = [['cx', /cyclo ?cross/], ['vtt', /\bvtt\b|velo tout terrain|mountain bike/], ['gravel', /gravel/], ['trail', /\btrail/], ['rando', /\brando|randonnee/], ['marche', /\bmarche|balade|promenade|marcher/], ['course', /\bcourse a pied|\bcourir|running|footing|jogging|\brun\b|\bcourse\b/], ['route', /\bvelo|\broute\b|rouler|cyclo|\bbike|\bbicyclette/]];
  const WORDN = { une: 1, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, dix: 10, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, cent: 100 };
  function parse(raw) {
    const t = N(raw).replace(/\b(une|un|deux|trois|quatre|cinq|six|dix|quinze|vingt|trente|quarante|cinquante|cent)\b(?= ?(km|kilometre|h\b|heure|minute|min\b|propos))/g, m => WORDN[m]);
    const q = { sports: [] };
    for (const [k, re] of SP) if (re.test(t) && !(k === 'route' && q.sports.some(s => ['vtt', 'gravel', 'cx'].includes(s))) && !(k === 'course' && /course (officielle|sur route)/.test(t) && !/courir|running|a pied/.test(t))) q.sports.push(k);
    let m;
    if ((m = t.match(/(?:entre|de) (\d+(?:[.,]\d+)?) (?:et|a) (\d+(?:[.,]\d+)?) ?(?:km|kilometre)/))) { q.dmin = +m[1].replace(',', '.'); q.dmax = +m[2].replace(',', '.'); }
    else if ((m = t.match(/(\d+(?:[.,]\d+)?) ?(?:km|kilometre|bornes)/))) q.km = +m[1].replace(',', '.');
    if ((m = t.match(/(\d+) ?h(?:eures?)? ?(\d+)?/))) q.min = +m[1] * 60 + (+m[2] || 0);
    else if ((m = t.match(/(\d+) ?(?:min|minutes)\b/))) q.min = +m[1];
    else if (/demi heure/.test(t)) q.min = 30;
    else if (/une heure|1 heure/.test(t)) q.min = 60;
    if ((m = t.match(/(\d+) (?:propositions?|parcours|idees|suggestions)/))) q.lim = Math.min(+m[1], 10);
    q.moi = /autour de moi|pres de moi|pres d ici|\bici\b|a cote|chez moi|ma position|du coin/.test(t);
    q.off = /officiel|reconnaitre|reconnaissance/.test(t);
    q.up = /denivele|grimpe|montee|col\b|cols\b|montagne|costaud/.test(t) && !/sans denivele|pas de denivele|peu de denivele/.test(t);
    q.flat = /\bplat\b|sans denivele|peu de denivele|pas de denivele/.test(t);
    q.tri = /paysage|beau|joli/.test(t) ? 'paysage' : /facile|tranquille|cool|debutant/.test(t) ? 'facilite' : /nouveau|recent/.test(t) ? 'recent' : null;
    q.create = /\b(cree|creer|creez|fabrique|trace|tracer|invente|genere|dessine|construis)\b|fais moi une boucle|fais moi un parcours|nouvelle boucle|nouveau parcours/.test(t);
    q.aller = /aller simple|aller retour/.test(t) ? 'ar' : null;
    q.stats = /combien|chiffres|communaute|statistiques? de/.test(t) && !q.create;
    q.hello = /^(salut|bonjour|coucou|hello|yo|bonsoir|hey)\b/.test(t) && t.split(' ').length < 4;
    q.t = t; return q;
  }
  function findTown(t) {
    const D = window.__depart; const towns = D && D.towns(); if (!towns) return null;
    const words = t.split(' '), idx = new Map();
    for (const tw of towns) if (!idx.has(tw.k)) idx.set(tw.k, tw);
    let best = null;
    for (let i = 0; i < words.length; i++) for (let n = Math.min(6, words.length - i); n >= 1; n--) {
      const k = words.slice(i, i + n).join(' ').replace(/\bsaint\b/g, 'st'); const tw = idx.get(k);
      if (tw && k.length > 2 && !/^(le|la|les|de|du|des|un|une|moi|ici|velo|route|trail|marche|course|boucle|parcours|plat|col|pres|bois|vers|sur|sous|ville|centre|mont|port|plage|lac)$/.test(k) && (!best || k.length > best.k.length)) { best = tw; break; }
    }
    return best;
  }
  const label = k => ({ course: 'course à pied', trail: 'trail', rando: 'randonnée', marche: 'marche', route: 'vélo de route', gravel: 'gravel', vtt: 'VTT', cx: 'cyclo-cross' })[k] || k;
  const dur = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(Math.round(m % 60)).padStart(2, '0') : '') : Math.round(m) + ' min';
  const HI = ['Bip bip ! 💨', 'Bip bip, me voilà !', 'Accroche ton dossard…', 'Chaussures lacées ? Bip bip !', 'Hop hop hop !'];
  async function localBip(conv, { tools }) {
    const T = Object.fromEntries(tools.map(x => [x.name, x]));
    const last = conv[conv.length - 1].content.split('Première demande : ').pop();
    const q = parse(last);
    const D = window.__depart; if (D) await D.loadTowns();
    const town = findTown(q.t);
    if (q.hello) return { text: `${pick(HI)} Dis-moi ce qui te ferait plaisir : « un trail de 15 km près de Montpellier », « une marche d'1 h autour de moi » ou « crée-moi une boucle vélo de 40 km depuis Vailhauquès ».\nPARCOURS:` };
    if (q.stats && T.chiffres_communaute) { const r = await T.chiffres_communaute.execute({}); return { text: `${pick(HI)} La communauté, c'est ${r.inscrits} sportif${r.inscrits > 1 ? 's' : ''} et ${r.parcours} parcours. Par activité : ${Object.entries(r.par_activite).filter(x => x[1]).map(([a, n]) => a + ' ' + n).join(', ')}.\nPARCOURS:` }; }
    if (q.create && T.creer_parcours) {
      if (!town && !q.moi) return { text: `Je veux bien te tracer une boucle, mais depuis où ? Dis par exemple « crée une boucle de 30 km à vélo depuis Vailhauquès », ou « … autour de moi ».\nPARCOURS:` };
      const sp = q.sports[0] || 'route';
      let km = q.km || (q.dmin ? (q.dmin + q.dmax) / 2 : 0);
      if (!km && q.min) km = Math.round(q.min / 60 * ({ course: 10, trail: 8, rando: 4.5, marche: 5, route: 25, gravel: 20, vtt: 15, cx: 15 })[sp]);
      const r = await T.creer_parcours.execute({ activite: sp, depart: q.moi && !town ? 'moi' : 'ville', ville: town && town.n, distance_km: km || undefined, aller_retour: q.aller === 'ar' });
      if (r.erreur) return { text: `Oups, ${r.erreur}\nPARCOURS:` };
      return { text: `${pick(HI)} Tout chaud sorti du four : « ${r.nom} », ≈ ${r.distance_km} km de ${label(sp)} par ${r.etapes.join(' → ')}.\nC'est une estimation à vol d'oiseau × 1,3 : vérifie l'itinéraire sur Google Maps avant de partir. Il est publié sous ton pseudo (+50 points !).\nPARCOURS: ${r.id}` };
    }
    const args = { activites: q.sports, autour: q.moi ? 'moi' : town ? 'ville' : 'partout', ville: town && town.n, rayon_km: 25, limite: q.lim || 5, officiels_seulement: q.off || undefined, tri: q.tri || undefined };
    if (q.min) { args.duree_min_minutes = q.min * 0.75; args.duree_max_minutes = q.min * 1.25; }
    if (q.km) { args.distance_min_km = q.km * 0.75; args.distance_max_km = q.km * 1.25; }
    if (q.dmin) { args.distance_min_km = q.dmin; args.distance_max_km = q.dmax; }
    if (q.up) args.denivele_min_m = 250; if (q.flat) args.denivele_max_m = 150;
    let r = await T.chercher_parcours.execute(args), widened = '';
    if (r.erreur) return { text: r.erreur.replace(/relance.*$/, '') + ' Dis-moi ta commune, par exemple « autour de Vailhauquès ».\nPARCOURS:' };
    if (!r.parcours.length && args.autour !== 'partout') { r = await T.chercher_parcours.execute({ ...args, rayon_km: 80 }); widened = ' (j\'ai élargi à 80 km)'; }
    if (!r.parcours.length && (q.min || q.km)) { const a2 = { ...args, rayon_km: 80 }; delete a2.duree_min_minutes; delete a2.duree_max_minutes; delete a2.distance_min_km; delete a2.distance_max_km; r = await T.chercher_parcours.execute(a2); widened = ' (sans tenir compte de la durée ni de la distance)'; }
    if (!r.parcours.length) return { text: `Bip… bip… rien dans la bibliothèque${town ? ' autour de ' + town.n : ''} pour l'instant. Mais je peux t'en créer un : dis « crée une boucle de ${q.km || 20} km ${q.sports[0] ? 'de ' + label(q.sports[0]) + ' ' : ''}${town ? 'depuis ' + town.n : q.moi ? 'autour de moi' : 'depuis ta commune'} ».\nPARCOURS:` };
    const lines = r.parcours.map(p => `• ${p.nom} · ${p.distance_km} km${p.denivele_m ? ' · ' + p.denivele_m + ' m D+' : ''} · ≈ ${dur(Object.values(p.duree_estimee_min)[0])}${p.a_km_du_centre != null ? ' · à ' + p.a_km_du_centre + ' km' : ''}${p.officiel ? ' · ★ ' + p.officiel : ''}`);
    return { text: `${pick(HI)} Voilà ${r.parcours.length > 1 ? 'mes ' + r.parcours.length + ' idées' : 'mon idée'}${r.centre ? ' autour de ' + r.centre : ''}${widened} :\n${lines.join('\n')}\nDurées estimées avec des allures types. ${pick(['Le canapé peut attendre.', 'Les excuses, elles, restent à la maison.', 'Pense à la gourde !', 'Le coyote n\'a qu\'à bien se tenir.'])}\nPARCOURS: ${r.parcours.map(p => p.id).join(',')}` };
  }

  /* ---------- Bip bip IA : relais OpenRouter (window.BIP_URL), outils exécutés ici ; mots-clés si l'IA ne répond pas ---------- */
  async function aiBip(conv, opts) {
    const url = window.BIP_URL; if (!url) return localBip(conv, opts);
    const T = Object.fromEntries(opts.tools.map(x => [x.name, x]));
    const tools = opts.tools.map(x => ({ type: 'function', function: { name: x.name, description: x.description, parameters: x.inputSchema } }));
    const msgs = conv.map(m => ({ role: m.role, content: m.content }));
    try {
      for (let i = 0; i < 6; i++) { // ponytail: 6 allers-retours d'outils max, puis repli mots-clés
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: msgs, tools }), signal: opts.signal });
        if (r.status === 429) throw { code: 'rate_limited' };
        if (!r.ok) throw new Error('bip ' + r.status);
        const m = await r.json();
        if (!m.tool_calls || !m.tool_calls.length) { if (!m.content) throw new Error('vide'); opts.onText && opts.onText({ text: m.content }); return { text: /PARCOURS\s*:/i.test(m.content) ? m.content : m.content + '\nPARCOURS:' }; }
        msgs.push({ role: 'assistant', content: m.content || null, tool_calls: m.tool_calls });
        for (const c of m.tool_calls) {
          let out; try { const t = T[c.function && c.function.name]; out = t ? await t.execute(JSON.parse(c.function.arguments || '{}')) : { erreur: 'outil inconnu' }; } catch (e) { out = { erreur: 'outil en échec' }; }
          msgs.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) });
        }
      }
      throw new Error('trop d\'outils');
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw e;
      if (e && e.code === 'rate_limited') throw e;
      return localBip(conv, opts);
    }
  }

  /* ---------- appli Android (Capacitor) : voix et partage natifs ---------- */
  const P = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? window.Capacitor.Plugins : null;
  window.__native = !!P;
  if (P && P.TextToSpeech) {
    window.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = 'fr-FR'; this.rate = 1; };
    // ponytail: voix « network » de Google (neuronale, en ligne) si présente, sinon une voix française locale ; ajouter un choix de voix dans le profil si un téléphone tombe mal
    let natVoice; P.TextToSpeech.getSupportedVoices().then(({ voices }) => {
      const fr = (voices || []).map((v, i) => ({ v, i })).filter(o => /^fr[-_]FR/i.test(o.v.lang)), id = o => (o.v.name || '') + ' ' + (o.v.voiceURI || '');
      const best = fr.find(o => /network/i.test(id(o))) || fr.find(o => /local/i.test(id(o))) || fr[0]; if (best) natVoice = best.i;
    }).catch(() => {});
    const say = (u, voice) => P.TextToSpeech.speak({ text: u.text, lang: 'fr-FR', rate: 1.0, category: 'playback', ...(voice != null ? { voice } : {}) });
    window.speechSynthesis = { getVoices: () => [], cancel() { P.TextToSpeech.stop().catch(() => {}); },
      speak(u) { u.onstart && u.onstart(); say(u, natVoice).catch(() => natVoice != null ? say(u) : Promise.reject()).then(() => u.onend && u.onend(), () => u.onerror && u.onerror()); } };  // voix réseau hors ligne : on retombe sur la voix par défaut
  }
  /* Micro : la WebView Android n'a pas de reconnaissance vocale qui marche, on passe par le plugin natif */
  function makeNativeDictation() {
    const S = P.SpeechRecognition; let cb = {}, last = '', subs = [], ended = true, guard = null;
    const finish = () => { if (ended) return; ended = true; clearTimeout(guard); if (last) cb.f && cb.f({ text: last }); last = ''; subs.forEach(h => h.remove && h.remove()); subs = []; cb.s && cb.s({ state: 'idle', reason: 'stopped' }); };
    return {
      async start() {
        const a = await S.available().catch(() => ({ available: false })); if (!a.available) throw { code: 'error' };
        let pm = await S.checkPermissions(); if (pm.speechRecognition !== 'granted') pm = await S.requestPermissions();
        if (pm.speechRecognition !== 'granted') throw { code: 'not_granted' };
        last = ''; ended = false;
        // Android : « stopped » arrive en fin de parole, puis le résultat final en dernier partialResults
        subs.push(await S.addListener('partialResults', d => { const t = d.matches && d.matches[0]; if (t) { last = t; cb.p && cb.p({ text: t }); } if (guard) finish(); }));
        subs.push(await S.addListener('listeningState', d => { if (d.status === 'stopped') { clearTimeout(guard); guard = setTimeout(finish, 1500); } }));
        // ponytail: sans parole ni résultat, le plugin ne prévient pas : on coupe au bout de 12 s
        guard = setTimeout(finish, 12000);
        try { await S.start({ language: 'fr-FR', maxResults: 1, partialResults: true, popup: false }); } catch (e) { ended = true; subs.forEach(h => h.remove && h.remove()); subs = []; throw { code: 'error' }; }
        cb.s && cb.s({ state: 'listening' });
      },
      stop() { S.stop().catch(() => {}); clearTimeout(guard); guard = setTimeout(finish, 1500); return Promise.resolve(); },
      onPartial(f) { cb.p = f; }, onFinal(f) { cb.f = f; }, onState(f) { cb.s = f; }
    };
  }
  /* GPS appli fermée : suivi par un service Android avec notification, à la place de watchPosition */
  window.__bgGps = !!(P && P.BackgroundGeolocation);
  if (window.__bgGps) {
    const BG = P.BackgroundGeolocation, ids = {}; let n = 0;
    const toPos = l => ({ coords: { latitude: l.latitude, longitude: l.longitude, accuracy: l.accuracy, altitude: l.altitude, speed: l.speed, heading: l.bearing }, timestamp: l.time || Date.now() });
    // Android 13+ : sans cette autorisation, la notification de suivi reste invisible (le suivi marche quand même)
    const notif = () => P.LocalNotifications ? P.LocalNotifications.requestPermissions().catch(() => {}) : Promise.resolve();
    navigator.geolocation.watchPosition = (ok, err) => { const k = ++n;
      ids[k] = notif().then(() => BG.addWatcher({ backgroundTitle: 'Départ suit votre sortie', backgroundMessage: 'Touchez pour revenir à l\'appli. Terminez la sortie pour couper le GPS.', requestPermissions: true, stale: false, distanceFilter: 0 },
        (l, e) => { if (e) return err && err({ code: e.code === 'NOT_AUTHORIZED' ? 1 : 2, message: e.message || '' }); if (l) ok(toPos(l)); }));
      return k; };
    navigator.geolocation.clearWatch = k => { const w = ids[k]; delete ids[k]; if (w) w.then(id => BG.removeWatcher({ id })).catch(() => {}); };  // w = promesse (notif().then) de l'id
  }
  window.__shareFile = async (file, text) => {
    if (!P || !P.Filesystem || !P.Share) return false;
    const data = await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(file); });
    const w = await P.Filesystem.writeFile({ path: file.name, data, directory: 'CACHE' });
    await P.Share.share({ text, files: [w.uri], dialogTitle: 'Partager' }); return true;
  };
  downloads.save = (orig => async o => { const b = o.data instanceof Blob ? o.data : new Blob([o.data]); if (await window.__shareFile(new File([b], o.filename), o.filename).catch(() => false)) return; return orig(o); })(downloads.save);

  const services = { db: async () => { await seeded; return db; }, user: async () => user, downloads: async () => downloads, dictation: async () => P && P.SpeechRecognition ? makeNativeDictation() : makeDictation(), tts: async () => makeTts(), sample: async () => aiBip };
  window.claude = { use: n => services[n] ? services[n]() : Promise.reject(new Error('indisponible')) };
})();
