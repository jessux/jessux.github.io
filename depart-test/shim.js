/* Départ – remplace les services de claude.ai par des équivalents du navigateur.
   Données : communauté sur le serveur Départ (window.API_BASE) ; le reste sur l'appareil (localStorage). */
(() => {
  const KEY = 'depart-db-v1', store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  const subs = new Set();
  const notify = () => queueMicrotask(() => subs.forEach(f => { try { f(); } catch (e) {} }));
  const snapDoc = (id, data) => ({ id, data: () => JSON.parse(JSON.stringify(data)) });
  /* ---------- communauté : profils, parcours publiés, J'aime, abonnements, signalements sur le serveur (window.API_BASE) ----------
     Règles de confidentialité décidées avec l'utilisateur (voir depart-serveur/api/commu.js) : un pseudo + une clé d'accès (ou 6 mots en secours), rien d'autre.
     Restent sur le téléphone : âge, historique des sorties (dates, temps), zone privée. Les « faits » et les notes partent en totaux sans auteur. */
  const API = () => window.API_BASE || '';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
  const auth = () => { const jeton = ls.get('depart-jeton'), code = ls.get('depart-code'); return jeton ? { id: uid, jeton } : code ? { id: uid, code } : undefined; };
  const adminKey = () => ls.get('depart-admin-key');
  let remote = (() => { try { return JSON.parse(ls.get('depart-commu')); } catch (e) { return null; } })(), mod = null;
  async function call(path, body) {
    const r = await fetch(API() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.erreur || 'refusé'); e.status = r.status; throw e; }
    return j;
  }
  async function refresh() {
    if (!API()) return;
    let j0, m0 = JSON.stringify(mod);
    try { remote = await call('/communaute', { auth: auth() }); j0 = JSON.stringify(remote); if (j0 === ls.get('depart-commu')) j0 = null; else ls.set('depart-commu', j0); } catch (e) { return; }
    if (adminKey()) try { mod = await call('/moderation', { cle: adminKey() }); } catch (e) { mod = null; }
    if (j0 || JSON.stringify(mod) !== m0) notify();  // rien de neuf : pas de nouveau rendu (l'écran clignotait chaque minute)
    bkAuto();
  }
  setInterval(() => { if (!document.hidden) refresh(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  const R = () => remote || { membres: [], parcours: [], jaime: {}, faits: {}, notes: {}, moi: null };
  const localOf = c => Object.keys(store).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => snapDoc(k.slice(c.length + 1), store[k]));
  const mine = () => R().moi || { jaime: [], suivis: [] };
  // vues « à la Firestore » reconstruites depuis le serveur : les J'aime et abonnés des autres sont des totaux, sans auteur
  const remoteDocs = {
    routes: () => { const ids = new Set(R().parcours.map(p => p.id));
      return R().parcours.map(({ id, ...d }) => snapDoc(id, d))
        .concat(Object.keys(store).filter(k => k.startsWith('routes/') && store[k].createdBy === uid && !ids.has(k.slice(7))).map(k => snapDoc(k.slice(7), store[k]))); },  // anciens parcours restés sur le téléphone : visibles pour soi, publiés au prochain enregistrement
    profiles: () => R().membres.map(({ id, abonnes, ...m }) => snapDoc(id, id === uid ? { ...m, ...(store['private/me'] || {}) } : m)),
    likes: () => Object.entries(R().jaime || {}).flatMap(([routeId, n]) => { const my = mine().jaime.includes(routeId);
      return Array.from({ length: Math.max(0, n - (my ? 1 : 0)) }, (_, i) => snapDoc(`anon${i}_${routeId}`, { routeId, uid: 'anon' })).concat(my ? [snapDoc('me_' + routeId, { routeId, uid })] : []); }),
    follows: () => R().membres.flatMap(m => { const my = mine().suivis.includes(m.id);
      return Array.from({ length: Math.max(0, m.abonnes - (my ? 1 : 0)) }, (_, i) => snapDoc(`anon${i}_${m.id}`, { from: 'anon', to: m.id })).concat(my ? [snapDoc(`${uid}_${m.id}`, { from: uid, to: m.id })] : []); }),
    // mes sorties et mes notes : complètes, sur le téléphone ; celles des autres : des totaux / des notes sans auteur (on retire ma part)
    dones: () => { const L = localOf('dones'), my = r => L.filter(d => d.data().uid === uid && d.data().routeId === r).length;
      return L.concat(Object.entries(R().faits || {}).flatMap(([routeId, n]) => Array.from({ length: Math.max(0, n - my(routeId)) }, (_, i) => snapDoc(`anon${i}_${routeId}`, { routeId, uid: 'anon', at: 0 })))); },
    ratings: () => { const L = localOf('ratings');
      return L.concat(Object.entries(R().notes || {}).flatMap(([routeId, list]) => { const m = L.map(d => d.data()).find(x => x.uid === uid && !x.ride && x.routeId === routeId); let skip = !!(m && (m.diff || m.beauty));
        return list.filter(([d, b]) => !(skip && d === (m.diff || 0) && b === (m.beauty || 0) && !(skip = false))).map(([diff, beauty], i) => snapDoc(`anon${i}_${routeId}`, { ride: '', routeId, uid: 'anon', diff, beauty, at: 0 })); })); },
    reports: () => mod ? mod.signalements.flatMap(s => Array.from({ length: s.n }, (_, i) => snapDoc(`anon${i}_${s.route}_${s.motif}`, { r: { [s.route]: { reason: s.motif, at: 0 } } }))) : []
  };
  const isRemote = c => API() && remoteDocs[c];
  const fresh = j => { remote = j ? { ...R(), ...j } : remote; ls.set('depart-commu', JSON.stringify(remote)); notify(); };
  async function remoteSet(p, v) {
    const [c, ...rest] = p.split('/'), key = rest.join('/');
    if (c === 'routes') {
      const j = await call('/parcours/publier', { auth: auth(), id: key, doc: v });
      const doc = { id: key, ...v, createdBy: uid, createdAt: j.createdAt, updatedAt: j.updatedAt };
      delete store[p]; persist(); fresh({ parcours: R().parcours.filter(x => x.id !== key).concat([doc]) });
    } else if (c === 'profiles') {
      if (v.age !== undefined) { store['private/me'] = { age: v.age }; persist(); }
      const { age, at, since, ...profil } = v;
      await call('/membres/profil', { auth: auth(), profil });
      fresh({ membres: R().membres.map(m => m.id === uid ? { ...m, ...profil } : m) });
    } else if (c === 'likes') { const route = key.slice(3, -(uid.length + 1));  // likes/rt_<route>_<uid>
      await call('/jaime', { auth: auth(), route, on: true });
      if (!mine().jaime.includes(route)) fresh({ jaime: { ...R().jaime, [route]: (R().jaime[route] || 0) + 1 }, moi: { ...mine(), jaime: [...mine().jaime, route] } });
    } else if (c === 'follows') { const cible = key.slice(uid.length + 1);
      await call('/suivre', { auth: auth(), cible, on: true });
      if (!mine().suivis.includes(cible)) fresh({ membres: R().membres.map(m => m.id === cible ? { ...m, abonnes: m.abonnes + 1 } : m), moi: { ...mine(), suivis: [...mine().suivis, cible] } });
    } else if (c === 'config' && key === 'mod') {
      for (const route of Object.keys(v.dismissed || {})) if (!(mod && mod.classes[route])) await call('/moderation/classer', { cle: adminKey(), route });
      refresh();
    }
  }
  async function remoteDelete(p) {
    const [c, ...rest] = p.split('/'), key = rest.join('/');
    if (c === 'routes') {
      if (R().parcours.some(x => x.id === key)) await call('/parcours/supprimer', adminKey() && !R().parcours.some(x => x.id === key && x.createdBy === uid) ? { cle: adminKey(), id: key } : { auth: auth(), id: key });
      delete store[p]; persist(); fresh({ parcours: R().parcours.filter(x => x.id !== key) });
    } else if (c === 'profiles') {  // « Tout supprimer » : le serveur efface tout, puis le téléphone repart de zéro
      if (auth()) forgetKeys((await call('/membres/supprimer', { auth: auth() })).cles);
      for (const k of ['depart-db-v1', 'depart-uid', 'depart-code', 'depart-jeton', 'depart-commu', 'depart-zone', 'depart-bk', 'depart-bk-ok']) ls.set(k, null);
      setTimeout(() => location.reload(), 600);
    } else if (c === 'likes') { const route = key.slice(3, -(uid.length + 1));
      await call('/jaime', { auth: auth(), route, on: false });
      if (mine().jaime.includes(route)) fresh({ jaime: { ...R().jaime, [route]: Math.max(0, (R().jaime[route] || 1) - 1) }, moi: { ...mine(), jaime: mine().jaime.filter(x => x !== route) } });
    } else if (c === 'follows') { const cible = key.slice(uid.length + 1);
      await call('/suivre', { auth: auth(), cible, on: false });
      if (mine().suivis.includes(cible)) fresh({ membres: R().membres.map(m => m.id === cible ? { ...m, abonnes: Math.max(0, m.abonnes - 1) } : m), moi: { ...mine(), suivis: mine().suivis.filter(x => x !== cible) } });
    }
  }
  const db = {
    collection(c) {
      const docs = () => isRemote(c) ? remoteDocs[c]() : Object.keys(store).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => snapDoc(k.slice(c.length + 1), store[k]));
      return { onSnapshot(cb) { const f = () => cb({ docs: docs() }); subs.add(f); f(); return () => subs.delete(f); } };
    },
    doc(p) {
      const c = p.split('/')[0], remoteW = API() && ['routes', 'profiles', 'likes', 'follows'].includes(c) || (API() && p === 'config/mod');
      const local = () => p === 'config/mod' && mod ? { dismissed: mod.classes } : store[p];
      return {
        async set(v) {
          if (remoteW) { if (!auth() && c !== 'config') throw new Error('pseudo requis'); return remoteSet(p, JSON.parse(JSON.stringify(v))); }
          if (API() && auth() && c === 'dones' && !store[p] && v.routeId) call('/faits', { auth: auth(), route: v.routeId, d: 1 }).then(() => fresh({ faits: { ...R().faits, [v.routeId]: (R().faits[v.routeId] || 0) + 1 } })).catch(() => {});
          if (API() && auth() && c === 'ratings' && !v.ride && v.routeId) call('/noter', { auth: auth(), route: v.routeId, diff: v.diff || 0, beauty: v.beauty || 0 }).then(refresh).catch(() => {});
          if (API() && c === 'reports' && auth()) for (const [route, x] of Object.entries(v.r || {})) if (!(store[p] && store[p].r && store[p].r[route])) await call('/signaler', { auth: auth(), route, motif: x.reason });
          store[p] = JSON.parse(JSON.stringify(v)); persist(); notify();
        },
        async delete() {
          if (remoteW) return remoteDelete(p);
          const old = store[p];
          if (API() && auth() && old && old.routeId && c === 'dones') call('/faits', { auth: auth(), route: old.routeId, d: -1 }).then(() => fresh({ faits: { ...R().faits, [old.routeId]: Math.max(0, (R().faits[old.routeId] || 1) - 1) } })).catch(() => {});
          if (API() && auth() && old && old.routeId && c === 'ratings' && !old.ride) call('/noter', { auth: auth(), route: old.routeId, diff: 0, beauty: 0 }).then(refresh).catch(() => {});
          delete store[p]; persist(); notify();
        },
        onSnapshot(cb) { const f = () => { const d = local(); cb({ exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)) }); }; subs.add(f); f(); return () => subs.delete(f); }
      };
    }
  };
  // inscription et récupération du pseudo (6 mots tirés dans MOTS, 1166 mots : ~61 bits)
  const MOTS = 'abeille abri abricot acajou accordeon acier adret affiche agate agneau aigle aigrette aiguille ail aile aimant air alcove algue allee alouette alpage amande amarre ambre ambulance ami amiral amphore ananas ancre ane anemone angle anguille animal anis anneau antenne aquarium arbre arbuste arc arche archet ardoise arene argent argile armoire armure arome arpent arrosoir artichaut asperge asphalte atelier atlas atome attelage aube auberge aubergine aulne autel autruche aval avalanche avenue averse avion avocat avoine axe azalee azur babouin bac badge badiane bagage bague baguette baie baignoire balai balcon baleine balise balle ballon bambou banane banc bandeau banjo banquise baobab barbe barge baril barque barrage barriere basalte bassin bastide bateau baton batracien bauge baume bazar bec beffroi beignet belier belvedere benne berceau berger bergerie beton beurre biche bidon bijou bille biscuit bison bivouac blaireau bleuet bobine bocage bocal boeuf bois boisson boite bol bolet bonbon bonnet bord borne bosquet botte bouchon boucle bouee bougie boule bouleau bouquet bourgeon boussole bouteille bouton bouvreuil braise brancard branche bras brasero brebis bretelle bretzel brigantin brin brindille brioche brique brise brochet brosse brouette brouillard brugnon bruine bruyere buche buffle bugle buisson bulle bureau buse butte cabane cabine cacao cactus cadeau cadenas cadran cafe cage cahier caille caillou cairn caisse calanque calcaire calebasse calendrier calice calme camelia camion camomille campanule canal canard canari canne canoe canon canot cantine canyon cape capucine carafe caramel carillon carnet carotte carpe carpette carre carriere carte carton cascade casque casserole cassis castor cave caveau caverne cedre ceinture celeri cendre cerceau cerf cerfeuil cerise cerveau chaise chalet chaloupe chameau chamois champ chandelle chanterelle chapeau charbon chardon chariot chat chataigne chateau chaton chaudron chaume chaussette chemin cheminee chemise chene chenille cheval chevalet chevre chevreuil chicoree chien chiffon chocolat chou choucas chouette ciboulette cidre ciel cierge cigale cigogne cime ciment cirque cirrus citadelle citron citrouille civelle clairiere clairon clarinette clef clematite clementine cloche clocher clou clown cobra coccinelle cochon coffre coin col colibri colline colombe comete compas comptoir concombre condor confiture coq coquelet coquelicot coquille corail corbeau corde cormoran cornemuse cornet corniche corsaire costume coton cotre cou coude couette coulee couleur coupe courge courlis couronne courrier couteau crabe craie cratere crayon crecelle creme crepe cresson crete crevette crique cristal crocodile crocus croissant cube cuillere cuir cuisine cuivre cumin cumulus cygne cypres dague dahlia daim dalle danse dauphin de delta dentelle dentelliere desert desserte dessin diamant digue diligence dindon disque doigt dolmen domino donjon dorade dragon drap drapeau dromadaire dune eau ebene echarpe echelle eclair ecluse ecorce ecran ecrou ecume ecureuil edelweiss edredon eglantine eglise egout elan elephant email embrun encens enclume encre enigme eolienne epee epi epice epicea epinard eponge equerre erable escalier escargot espadon esplanade estrade estuaire etable etage etalon etang etincelle etoile etui eventail fable facteur fagot faisan falaise falot faneur fanfare fanion farine faucon fauteuil fenetre fenil fenouil fer ferme feuillage feuille feutre fiacre ficelle fifre figue figuier filet filon fjord flamant flamme flan fleche fleur fleuve flocon flottille flute foin foire fondue fontaine foret forge fortin fossile fouet fougere foulard four fourche fourmi fourneau fraise framboise fregate frelon frene frise fromage fronton fruit fuchsia fumee furet fusee gabarre galet galette galion garance gargouille garrigue gaufre gave gazelle gazon geai gecko gelee genet geode geyser gibeciere gilet girafe girofle girouette givre glace glaieul gland globe glycine gobelet goeland golfe gomme gondole gong gorge gorille gouache goujon gourde goutte grain graine grange granit grappe gravier grelot grenade grenier grenouille grille grillon griotte grive grotte grue guepard guepe guidon guimauve guitare hache haie halte hamac hameau hamster hangar hanneton harfang harpe hautbois herbe hermine heron hetre hibou hirondelle homard horloge hotte houblon houx hublot huile huitre hutte hysope ibis icone igloo iguane ile iris isard ivoire jacinthe jade jaguar jambon jardin jarre jasmin javelot jet jeton jonc jonquille joue jouet journal jujube jument jungle jupe jus kayak kiwi koala lac lacet lagune laine lait laitier laitue lama lamaneur lampe lampion lance landau lande langouste lanterne lanterneau lapereau lapin larme laurier lavande lavoir lecon legume lentille lezard liane lievre lilas limace lime limon lin linge lion liseron lisiere lit livre loge loriot loup loupe loutre lucarne luciole lune lutin lynx lyre macaron madeleine magnolia maillot main mainate maison malle mammouth manche manchot mandarine manege mangrove mangue manteau marais marbre marche mare marelle marjolaine marmotte marron mars martinet mascotte masque massif mat matelas matelot matin mazurka meandre meche medaille megalithe melon menthe mer merisier merlan merle mesange meteo meteore meule micocoulier miel miette milan millet mimosa minaret minute mirabelle miroir mollet montagne monument moraine morille mortier mosaique moto mouche mouette moufle moulin moulinet mousse moustique mouton muguet mule mur mure muret muscade musee myrtille nacre nappe narcisse nautile navet navire nectar nectarine neige nenuphar nid noisetier noisette noix noria nougat nuage nuit oasis obelisque ocean ocre oeillet oeuf oie oignon oiseau olive ombre ombrelle once ongle opale or orage orange orchidee oreille orge orgue oriel origan orme orque ortie os otarie ouragan ours oursin outil ovale pagaie pagode paille pain palais palmeraie palmier palourde pamplemousse panache panda panier panneau panthere pantoufle paon papillon papyrus paquebot parapluie parasol parc parfum passerelle passiflore pastel pastenague pastille patate pate patin paturage paume pavot peche pedale peigne pelican pelle pelote pelouse pendule peniche perche perdrix pergola perle perron perroquet persil pervenche petale peuplier phare phoque piano pic pie pieuvre pigeon pin pinceau pingouin pioche piolet pipe piquet piscine pistache piste pistil piton pivert placard plage plaine plancton planete plante platane plateau platine plomb plongeon pluie plume pneu poele poire poireau pois poisson poivre poivrier poivron polder pollen pomme pompe poney pont porphyre portail porte portique potager potiron pouce poule poulpe poupee poussin prairie primevere prune puffin puits pull puma punaise pupitre pyramide quai quartz quetsche quille quinoa rabot racine radeau radis rail rainette raisin rame rameau rampe ramure rasoir rateau raton ravin rayon recif refuge reglisse reinette remorque renard renne renoncule requin reseau rhubarbe rigole risotto riviere riz robe roche rocher roitelet romarin ronce rondelle rondin roseau rosee rossignol roue rouleau roulotte route ruban ruche ruisseau sable sabot sabre sac safran salade salamandre salicorne sandale sanglier sapin sardine sarment sarriette satin sauge saule saumon sauterelle savane savon scarabee scie scooter seau seigle sel selle semaine sentier sequoia serac serpent serre sifflet signal silex sillon singe sirop ski sol soleil sommet sorbet sorgho souche soucoupe soufflet source souris sphinx spirale stade stalactite statue steppe sucre sureau table tableau tablier tache taille talus tamaris tambour tamis tanche tandem tapis tarte tartine taupe taureau taverne temple tenaille tente terrasse terre terril tetras theiere thermos thon thym tigre tilleul timbre tipi tiroir tisane toile toit tomate tonneau tonnelle topaze torche torrent tortue toucan toupie tour tourbe tourelle tournesol tourteau toutou train traineau trapeze trefle treille tremplin tresor tribune tricot troene trombone trompette tronc trotteur trottoir truite tuba tuile tulipe tumulus tunnel turban usine vache vague valeriane valise vallee vanille vapeur vasque veau velo velours vent ventre verger vernis verre verveine veste vestiaire viaduc vigie vigne village violette violon vipere vitrail vitrine voile volcan volet voyage wagon yaourt zebre zeste'.split(' ');
  /* ---------- sauvegarde chiffrée de bout en bout (historique, zone privée, réglages) ----------
     K : clé aléatoire gardée sur le téléphone. Le serveur reçoit blob = AES-GCM(K, données), mots = K chiffrée par une clé tirée des 6 mots
     (PBKDF2, 600 000 tours), cle = K chiffrée par la sortie PRF de la clé d'accès. Il n'a jamais K, ni les mots, ni la sortie PRF. */
  const te = new TextEncoder();
  const u8 = x => Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const b64u = b => { b = new Uint8Array(b); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(x).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const aes = k => crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const seal = async (k, data) => { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k), data)), o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64u(o); };
  const unseal = async (k, x) => { const b = u8(x); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(k), b.slice(12))); };
  const norm = c => String(c).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean).join(' ');
  const fromWords = async (code, id) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('depart:' + id), iterations: 600000 },
    await crypto.subtle.importKey('raw', te.encode(norm(code)), 'PBKDF2', false, ['deriveBits']), 256));
  const PRF = te.encode('depart-sauvegarde-v1');
  const bkKey = () => { const k = ls.get('depart-bk'); return k ? u8(k) : null; };
  const payload = () => JSON.stringify({ store, zone: ls.get('depart-zone'), traces: ls.get('depart-traces') });
  function restore(bytes) {  // fusion : ce qui est déjà sur ce téléphone est gardé
    const d = JSON.parse(new TextDecoder().decode(bytes));
    for (const [k, v] of Object.entries(d.store || {})) if (!(k in store)) store[k] = v;
    if (d.zone && !ls.get('depart-zone')) ls.set('depart-zone', d.zone);
    if (d.traces && !ls.get('depart-traces')) ls.set('depart-traces', d.traces);
    persist(); notify();
  }
  /** Ouvre (ou crée) la sauvegarde avec les clés de déverrouillage données ({ mots, cle }), restaure son contenu, puis envoie la version à jour.
      Renvoie false sans rien écrire si une sauvegarde existe et qu'on ne peut pas l'ouvrir : on ne l'écrase jamais. */
  async function bkOpen(a, unlock) {
    const r = await call('/sauvegarde/lire', { auth: a });
    let K = bkKey();
    for (const w of ['cle', 'mots']) if (!K && r[w] && unlock[w]) try { K = await unseal(unlock[w], r[w]); } catch (e) {}
    if (!K && (r.mots || r.cle)) return false;
    K = K || crypto.getRandomValues(new Uint8Array(32));
    if (r.blob) try { restore(await unseal(K, r.blob)); } catch (e) {}
    const up = { auth: a, blob: await seal(K, te.encode(payload())) };
    for (const w of ['cle', 'mots']) if (unlock[w]) up[w] = await seal(unlock[w], K);
    await call('/sauvegarde/ecrire', up);
    ls.set('depart-bk', b64u(K)); ls.set('depart-bk-ok', '1'); lastUp = payload(); return true;
  }
  let lastUp = null, autoTried = false;
  async function backupNow() {  // ponytail: tout le contenu à chaque fois (quelques dizaines de Ko) ; envoyer des différences si ça grossit
    const K = bkKey(), p = payload(); if (!K || !ls.get('depart-bk-ok') || !auth() || !API() || p === lastUp) return;
    try { await call('/sauvegarde/ecrire', { auth: auth(), blob: await seal(K, te.encode(p)) }); lastUp = p; } catch (e) {}
  }
  setInterval(backupNow, 300e3); document.addEventListener('visibilitychange', () => { if (document.hidden) backupNow(); });
  // membres à 6 mots : la sauvegarde s'active toute seule (les mots sont sur le téléphone)
  function bkAuto() { const a = auth(); if (autoTried || ls.get('depart-bk-ok') || !a || !a.code) return; autoTried = true; fromWords(a.code, uid).then(m => bkOpen(a, { mots: m })).catch(() => {}); }
  /** Clé d'accès : assertion vérifiée par le serveur + sortie PRF (si l'appareil la donne ; elle ne part jamais au serveur). */
  // conversions JSON ↔ binaire faites ici : les WebView Android n'ont pas toutes parseCreationOptionsFromJSON / toJSON (arrivés avec Chrome 129)
  const ids = l => (l || []).map(c => ({ ...c, id: u8(c.id) }));
  const parseCreate = o => ({ ...o, challenge: u8(o.challenge), user: { ...o.user, id: u8(o.user.id) }, excludeCredentials: ids(o.excludeCredentials) });
  const parseGet = o => ({ ...o, challenge: u8(o.challenge), allowCredentials: ids(o.allowCredentials) });
  function credJSON(c) {  // sans les résultats d'extension : la sortie PRF ne doit jamais partir au serveur
    const r = c.response, j = { id: c.id, rawId: b64u(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: b64u(r.clientDataJSON) } };
    if (r.attestationObject) Object.assign(j.response, { attestationObject: b64u(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] });
    else Object.assign(j.response, { authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature), userHandle: r.userHandle ? b64u(r.userHandle) : undefined });
    return j;
  }
  // clé d'accès proposée seulement si l'appareil a un authentificateur intégré (empreinte, visage, code) utilisable dans cette page
  let cleDispo = !!window.DepartPasskey;
  if (!cleDispo) try { PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(v => { cleDispo = !!v; notify(); }, () => {}); } catch (e) {}
  /** create / get avec l'extension PRF (pour la sauvegarde) ; si l'appareil la refuse, on réessaie sans (la sauvegarde passera par les 6 mots de secours). */
  async function withPrf(kind, pk) {
    try { return await navigator.credentials[kind]({ publicKey: { ...pk, extensions: { ...(pk.extensions || {}), prf: { eval: { first: PRF } } } } }); }
    catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'AbortError') throw e;
      return navigator.credentials[kind]({ publicKey: pk });
    }
  }
  // dans l'APK : Credential Manager d'Android en natif (MainActivity, window.DepartPasskey) ; il prend et rend du JSON WebAuthn
  const pend = {};
  window.departPasskeyDone = (id, json, err) => { const p = pend[id]; delete pend[id]; if (!p) return;
    if (err) { const e = new Error(err); e.name = /CANCEL/i.test(err) ? 'NotAllowedError' : 'NativeError'; p.reject(e); } else p.resolve(JSON.parse(json)); };
  const native = (kind, o) => new Promise((resolve, reject) => { const id = Math.random().toString(36).slice(2); pend[id] = { resolve, reject }; DepartPasskey[kind](id, JSON.stringify(o)); });
  async function nativePrf(kind, o) {
    try { return await native(kind, { ...o, extensions: { ...(o.extensions || {}), prf: { eval: { first: b64u(PRF) } } } }); }
    catch (e) {
      if (e.name === 'NotAllowedError') throw e;
      return native(kind, o);
    }
  }
  /** Cérémonie complète : { json à envoyer au serveur (sans résultats d'extension), prf : sortie PRF ou null }. */
  async function ceremony(kind, o) {
    if (window.DepartPasskey) {
      const r = await nativePrf(kind, o), x = r.clientExtensionResults || {}, f = x.prf && x.prf.results && x.prf.results.first;
      r.clientExtensionResults = {}; return { json: r, prf: f ? u8(f) : null };
    }
    const c = await withPrf(kind, kind === 'create' ? parseCreate(o) : parseGet(o));
    const json = credJSON(c);
    const p = c.getClientExtensionResults && c.getClientExtensionResults().prf, f = p && p.results && p.results.first;
    return { json, prf: f ? new Uint8Array(f) : null };
  }
  async function keyGet() {
    const { json, prf } = await ceremony('get', await call('/cle/options', {}));
    return { j: await call('/cle/connexion', { cle: json }), prf };
  }

  /** Après « Tout supprimer » : le gestionnaire de mots de passe retire les clés d'accès que le serveur ne connaît plus (API « signal »). */
  function forgetKeys(ids) {
    for (const id of ids || []) try {
      if (window.DepartPasskey && DepartPasskey.forget) DepartPasskey.forget(id);
      else if (window.PublicKeyCredential && PublicKeyCredential.signalUnknownCredential) PublicKeyCredential.signalUnknownCredential({ rpId: location.hostname, credentialId: id }).catch(() => {});
    } catch (e) {}
  }

  window.departCommu = {
    registered: () => !!auth(),
    words: () => (ls.get('depart-code') || '').split(' ').filter(Boolean),
    // clé d'accès (passkey) : la clé secrète reste dans le téléphone (synchronisée par le gestionnaire de mots de passe), le serveur n'a que la clé publique
    cleOk: () => cleDispo,
    withKey: () => !!ls.get('depart-jeton'),
    async registerKey(pseudo, profil) {
      const { age, ...rest } = profil;
      const { json, prf } = await ceremony('create', await call('/cle/options', { pseudo }));
      const j = await call('/membres/inscription', { id: uid, pseudo, profil: rest, cle: json });
      ls.set('depart-jeton', j.jeton); store['private/me'] = { age }; persist();
      if (prf) try { await bkOpen(auth(), { cle: prf }); } catch (e) {}  // certains appareils donnent la sortie PRF dès la création
      await refresh();
    },
    async loginKey() {
      const { j, prf } = await keyGet();
      ls.set('depart-uid', j.id); ls.set('depart-jeton', j.jeton); ls.set('depart-code', null); ls.set('depart-commu', null); ls.set('depart-bk', null); ls.set('depart-bk-ok', null);
      if (prf) try { await bkOpen({ id: j.id, jeton: j.jeton }, { cle: prf }); } catch (e) {}
      location.reload();
    },
    // sauvegarde : on = active sur ce téléphone ; exists = une sauvegarde est sur le serveur ; mots = 6 mots de secours définis
    backup: () => ({ on: !!ls.get('depart-bk-ok'), exists: !!(R().moi && R().moi.sauvegarde), mots: !!(R().moi && R().moi.mots) }),
    backupNow: async () => { lastUp = null; await backupNow(); },
    async backupKey() {  // membre à clé d'accès : active ou restaure la sauvegarde avec son empreinte
      const { j, prf } = await keyGet();
      if (j.id !== uid) { const e = new Error('autre pseudo'); e.name = 'OtherAccount'; throw e; }
      if (!prf) { const e = new Error('PRF indisponible'); e.name = 'NoPrf'; throw e; }
      const ok = await bkOpen(auth(), { cle: prf }); await refresh(); return ok;
    },
    async restoreWords(code) { const ok = await bkOpen(auth(), { mots: await fromWords(code, uid) }); if (ok) await refresh(); return ok; },
    newWords: () => Array.from(crypto.getRandomValues(new Uint32Array(6)), n => MOTS[n % MOTS.length]),
    async setWords(words) {  // 6 mots de secours d'un membre à clé d'accès : ils peuvent aussi rouvrir la sauvegarde
      await call('/membres/mots', { auth: auth(), code: words.join(' ') });
      try { await bkOpen(auth(), { mots: await fromWords(words.join(' '), uid) }); } catch (e) {}
      await refresh();
    },
    async register(pseudo, profil) {
      const words = Array.from(crypto.getRandomValues(new Uint32Array(6)), n => MOTS[n % MOTS.length]);
      const { age, ...rest } = profil;
      await call('/membres/inscription', { id: uid, pseudo, code: words.join(' '), profil: rest });
      ls.set('depart-code', words.join(' ')); store['private/me'] = { age }; persist();
      await refresh(); return words;
    },
    async recover(pseudo, code) {
      const j = await call('/membres/connexion', { pseudo, code });
      ls.set('depart-uid', j.id); ls.set('depart-jeton', null); ls.set('depart-code', norm(code)); ls.set('depart-bk', null); ls.set('depart-bk-ok', null);
      try { await bkOpen({ id: j.id, code: norm(code) }, { mots: await fromWords(code, j.id) }); } catch (e) {}
      ls.set('depart-commu', null); location.reload();
    }
  };
  // ponytail: plus de parcours d'exemple (remplacés par les itinéraires OpenStreetMap) ; on retire ceux déjà installés
  const seeded = (async () => {
    if ((store.__seeded || 0) >= 3) return;
    for (const k of Object.keys(store)) if (k === 'profiles/depart-exemples' || (k.startsWith('routes/') && store[k] && store[k].createdBy === 'depart-exemples')) delete store[k];
    store.__seeded = 3; persist(); notify();
  })();

  // modération : ?admin=<clé ADMIN_KEY du serveur> une fois sur le téléphone de l'admin ; ?admin=0 pour l'oublier
  try { const a = new URLSearchParams(location.search).get('admin'); if (a === '0') localStorage.removeItem('depart-admin-key'); else if (a) localStorage.setItem('depart-admin-key', a); } catch (e) {}
  let uid; try { uid = localStorage.getItem('depart-uid'); if (!uid) { uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem('depart-uid', uid); } } catch (e) { uid = 'invite'; }
  const user = { id: async () => uid, canEdit: async () => !!adminKey(), can: async () => true };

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

  /* ---------- Koli local : compréhension par mots-clés, sans IA ---------- */
  const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’]/g, ' ').replace(/\s+/g, ' ').trim();
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const SP = [['nordique', /marche nordique|nordic walk/], ['orientation', /orientation/], ['skifond', /ski de fond|\bski\b|skating/], ['raquettes', /raquette/], ['cx', /cyclo ?cross/], ['vtt', /\bvtt\b|velo tout terrain|mountain bike/], ['gravel', /gravel/], ['trail', /\btrail/], ['rando', /\brando|randonnee/], ['marche', /\bmarche|balade|promenade|marcher/], ['course', /\bcourse a pied|\bcourir|running|footing|jogging|\brun\b|\bcourse\b/], ['route', /\bvelo|\broute\b|rouler|cyclo|\bbike|\bbicyclette/]];
  const WORDN = { une: 1, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, dix: 10, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, cent: 100 };
  function parse(raw) {
    const t = N(raw).replace(/\b(une|un|deux|trois|quatre|cinq|six|dix|quinze|vingt|trente|quarante|cinquante|cent)\b(?= ?(km|kilometre|h\b|heure|minute|min\b|propos))/g, m => WORDN[m]);
    const q = { sports: [] };
    for (const [k, re] of SP) if (re.test(t) && !(k === 'route' && q.sports.some(s => ['vtt', 'gravel', 'cx'].includes(s))) && !(k === 'marche' && q.sports.includes('nordique')) && !(k === 'course' && q.sports.includes('orientation')) && !(k === 'course' && /course (officielle|sur route)/.test(t) && !/courir|running|a pied/.test(t))) q.sports.push(k);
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
  const label = k => ({ course: 'course à pied', trail: 'trail', rando: 'randonnée', marche: 'marche', route: 'vélo de route', gravel: 'gravel', vtt: 'VTT', cx: 'cyclo-cross', nordique: 'marche nordique', orientation: 'course d\'orientation', skifond: 'ski de fond', raquettes: 'raquettes' })[k] || k;
  const dur = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(Math.round(m % 60)).padStart(2, '0') : '') : Math.round(m) + ' min';
  const HI = ['Koli, me voilà !', 'Salut, c\'est Koli !', 'Accroche ton dossard…', 'Chaussures lacées ? On y va !', 'Hop hop hop !'];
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
      if (!km && q.min) km = Math.round(q.min / 60 * ({ course: 10, trail: 8, rando: 4.5, marche: 5, route: 25, gravel: 20, vtt: 15, cx: 15, nordique: 6, orientation: 7, skifond: 10, raquettes: 3.5 })[sp]);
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

  /* ---------- Koli IA : relais OpenRouter (window.BIP_URL), outils exécutés ici ; mots-clés si l'IA ne répond pas ---------- */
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

  const services = { db: async () => { await seeded; await refresh(); return db; }, user: async () => user, downloads: async () => downloads, dictation: async () => P && P.SpeechRecognition ? makeNativeDictation() : makeDictation(), tts: async () => makeTts(), sample: async () => aiBip };
  window.claude = { use: n => services[n] ? services[n]() : Promise.reject(new Error('indisponible')) };
})();
