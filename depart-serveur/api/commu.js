// Communauté Départ : pseudos, parcours publiés, J'aime, abonnements, signalements.
// Règles de confidentialité (décidées avec l'utilisateur, ne pas les assouplir sans lui) :
// - un membre = un pseudo, sans e-mail ni téléphone ; sa preuve = une clé d'accès (passkey : on ne garde que la clé publique)
//   ou, en secours, un code de 6 mots dont on ne garde que l'empreinte (scrypt) ;
// - le serveur ne connaît que le pseudo, la bio, les activités, les badges affichés et les parcours publiés ;
// - dates arrondies au mois ; le domicile est retiré du tracé par le téléphone avant l'envoi ;
// - J'aime, abonnements, signalements, « faits », notes : seuls des totaux (ou des notes sans auteur) sortent ; « qui » est une empreinte HMAC du membre, jamais son id ;
//   l'historique des sorties (dates, temps) reste sur le téléphone ;
// - sauvegarde du téléphone (historique, zone privée, réglages) : chiffrée par le téléphone avec une clé que le serveur n'a jamais
//   (tirée de la clé d'accès via l'extension PRF, ou des 6 mots) ; le serveur ne garde qu'un bloc illisible ;
// - « Tout supprimer » efface tout de suite et pour de bon.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
const scrypt = promisify(crypto.scrypt);

export const MIGRATION = `
CREATE TABLE IF NOT EXISTS membres (
  id text PRIMARY KEY, pseudo text NOT NULL, cle_pseudo text NOT NULL UNIQUE,
  empreinte text NOT NULL, sel text NOT NULL, profil jsonb NOT NULL DEFAULT '{}', depuis bigint NOT NULL);
CREATE TABLE IF NOT EXISTS parcours (
  id text PRIMARY KEY, membre text NOT NULL REFERENCES membres(id) ON DELETE CASCADE, doc jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS jaime (route text NOT NULL REFERENCES parcours(id) ON DELETE CASCADE, qui text NOT NULL, PRIMARY KEY (route, qui));
CREATE TABLE IF NOT EXISTS suivis (cible text NOT NULL REFERENCES membres(id) ON DELETE CASCADE, qui text NOT NULL, PRIMARY KEY (cible, qui));
CREATE TABLE IF NOT EXISTS signalements (route text NOT NULL REFERENCES parcours(id) ON DELETE CASCADE, qui text NOT NULL, motif text NOT NULL, PRIMARY KEY (route, qui));
CREATE TABLE IF NOT EXISTS classes (route text PRIMARY KEY, quand bigint NOT NULL);
CREATE TABLE IF NOT EXISTS faits (route text NOT NULL, qui text NOT NULL, n integer NOT NULL, PRIMARY KEY (route, qui));
CREATE TABLE IF NOT EXISTS notes (route text NOT NULL, qui text NOT NULL, diff smallint NOT NULL, beaute smallint NOT NULL, PRIMARY KEY (route, qui));
ALTER TABLE membres ALTER empreinte DROP NOT NULL, ALTER sel DROP NOT NULL;  -- membres à clé d'accès : pas de 6 mots
CREATE TABLE IF NOT EXISTS cles (id text PRIMARY KEY, membre text NOT NULL REFERENCES membres(id) ON DELETE CASCADE, cle text NOT NULL, compteur bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sauvegardes (membre text PRIMARY KEY REFERENCES membres(id) ON DELETE CASCADE, blob text, mots text, cle text);
ALTER TABLE jaime DROP CONSTRAINT IF EXISTS jaime_route_fkey;  -- J'aime aussi sur les parcours OSM / officiels (fichiers statiques, pas dans parcours)`;

const mois = t => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
const plain = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const clePseudo = p => plain(p).replace(/[^a-z0-9]/g, '');
export const normCode = c => { const w = plain(c).split(/[^a-z]+/).filter(Boolean); return w.length === 6 && w.every(x => x.length <= 12) ? w.join(' ') : null; };
const pseudoOk = p => typeof p === 'string' && /^[\p{L}\p{N} _.'-]{3,20}$/u.test(p.trim()) && clePseudo(p).length >= 3;

export function commu({ pool, send, tooMany, ipOf, secret, adminKey, origins = [] }) {
  if (!secret) throw new Error('COMMU_SECRET manquant');
  const qui = id => crypto.createHmac('sha256', secret).update(id).digest('hex').slice(0, 32);
  const hash = async (code, sel) => (await scrypt(code, sel, 32, { N: 16384, r: 8, p: 1 })).toString('hex');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const isAdmin = cle => !!adminKey && typeof cle === 'string' && same(cle, adminKey);
  // jeton des membres à clé d'accès, remis après vérification de la clé ; le même sur tous leurs appareils
  // ponytail: sans état, révocable seulement en supprimant le membre (comme les 6 mots) ; table de jetons si on veut « déconnecter un appareil »
  const jeton = id => crypto.createHmac('sha256', secret).update('jeton:' + id).digest('hex');

  /** Vérifie {id ou pseudo, code} ; renvoie l'id du membre, ou null. Les échecs sont limités par IP (devinette des 6 mots). */
  async function who(req, a) {
    if (!a || typeof a !== 'object') return null;
    if (tooMany(ipOf(req), 'auth:', 300)) return null;
    if (typeof a.jeton === 'string' && a.id) {
      if (same(a.jeton, jeton(String(a.id))) && (await pool.query('SELECT 1 FROM membres WHERE id = $1', [String(a.id)])).rowCount) return String(a.id);
      return fail(req);
    }
    const code = normCode(a.code || ''); if (!code) return null;
    const { rows } = a.id ? await pool.query('SELECT id, empreinte, sel FROM membres WHERE id = $1', [String(a.id)])
      : await pool.query('SELECT id, empreinte, sel FROM membres WHERE cle_pseudo = $1', [clePseudo(a.pseudo || '')]);
    if (rows[0] && rows[0].empreinte && same(await hash(code, rows[0].sel), rows[0].empreinte)) return rows[0].id;
    return fail(req);
  }
  const fail = req => { fails.set(ipOf(req), (fails.get(ipOf(req)) || 0) + 1); return null; };
  // codes refusés : 20 par IP et par heure, puis on bloque (deviner 6 mots parmi 1166 reste de toute façon hors de portée)
  const fails = new Map(); setInterval(() => fails.clear(), 3600e3).unref();
  const failedTooOften = req => (fails.get(ipOf(req)) || 0) >= 20;

  // clés d'accès (WebAuthn) : l'identifiant de site (rpID) est le domaine de la page qui appelle, s'il fait partie des origines autorisées
  // dans l'APK, Android peut signer au nom de l'appli : origine « android:apk-key-hash:<sha256 du certificat> » au lieu du site
  // (empreintes des certificats de signature ; ajouter celui de Google Play le jour de la publication sur le Store)
  const APK = ['4f1d6a2b9f96fbcdfcf76eb02d6c6c3c10f752f6bb24dee3689772e7d0ce84e6'].map(h => 'android:apk-key-hash:' + Buffer.from(h, 'hex').toString('base64url'));
  const rp = req => { const o = req.headers.origin; return o && origins.includes(o) ? { expectedOrigin: [o, ...APK], expectedRPID: new URL(o).hostname } : null; };
  const why = (what, e) => console.error('clé d\'accès refusée (' + what + ') :', e.message);  // la raison seulement, rien sur la personne
  const defis = new Map();  // défi → expiration ; à usage unique
  const defiOk = c => { const t = defis.get(c); defis.delete(c); return !!t && t > Date.now(); };
  setInterval(() => { for (const [c, t] of defis) if (t < Date.now()) defis.delete(c); }, 60e3).unref();
  const moi = async id => { const { rows } = await pool.query('SELECT pseudo, profil, depuis FROM membres WHERE id = $1', [id]); return { pseudo: rows[0].pseudo, ...rows[0].profil, since: +rows[0].depuis }; };

  /** Parcours qui peut recevoir J'aime / faits / notes : un parcours de membre, ou un parcours importé (osm_, off_ : fichiers statiques). */
  const routeOk = async route => /^(osm|off)_[A-Za-z0-9_-]{4,80}$/.test(route) || !!(await pool.query('SELECT 1 FROM parcours WHERE id = $1', [route])).rowCount;
  const ATTACHED = ['jaime', 'faits', 'notes'];  // rattachés à un parcours sans clé étrangère : à nettoyer à la main

  const profil = p => ({
    bio: String(p.bio || '').trim().slice(0, 160),
    sports: (Array.isArray(p.sports) ? p.sports : []).filter(s => /^[a-z]{2,12}$/.test(s)).slice(0, 10),
    vitrine: (Array.isArray(p.vitrine) ? p.vitrine : []).map(String).filter(s => s.length <= 40).slice(0, 3) });
  function routeDoc(d, id, old) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    if (typeof d.name !== 'string' || (d.track && typeof d.track !== 'string') || (d.waypoints && !Array.isArray(d.waypoints))) return null;
    const { createdBy, proposedBy, createdAt, updatedAt, src, ...rest } = d;  // auteur et dates : c'est le serveur qui les fixe
    return { ...rest, createdBy: id, proposedBy: '', createdAt: old ? old.createdAt : mois(Date.now()), updatedAt: mois(Date.now()) };
  }

  const routes = {
    async '/communaute'(req, b) {
      const me = b.auth ? await who(req, b.auth) : null;
      const [M, P, N, J, S, X, F, T] = await Promise.all([
        pool.query('SELECT m.id, m.pseudo, m.profil, m.depuis, (SELECT count(*) FROM suivis s WHERE s.cible = m.id)::int AS abonnes FROM membres m'),
        pool.query('SELECT id, doc FROM parcours'), pool.query('SELECT route, count(*)::int AS n FROM jaime GROUP BY route'),
        me ? pool.query('SELECT route FROM jaime WHERE qui = $1', [qui(me)]) : { rows: [] },
        me ? pool.query('SELECT cible FROM suivis WHERE qui = $1', [qui(me)]) : { rows: [] },
        me ? pool.query('SELECT m.empreinte IS NOT NULL AS mots, s.blob IS NOT NULL AS sauvegarde FROM membres m LEFT JOIN sauvegardes s ON s.membre = m.id WHERE m.id = $1', [me]) : { rows: [] },
        pool.query('SELECT route, sum(n)::int AS n FROM faits GROUP BY route'),
        pool.query('SELECT route, json_agg(json_build_array(diff, beaute)) AS l FROM notes GROUP BY route')]);
      // ponytail: tout d'un bloc ; paginer / filtrer par zone quand il y aura des milliers de parcours de membres
      return { membres: M.rows.map(m => ({ id: m.id, pseudo: m.pseudo, ...m.profil, since: +m.depuis, abonnes: m.abonnes })),
        parcours: P.rows.map(p => ({ id: p.id, ...p.doc })), jaime: Object.fromEntries(N.rows.map(r => [r.route, r.n])),
        faits: Object.fromEntries(F.rows.map(r => [r.route, r.n])), notes: Object.fromEntries(T.rows.map(r => [r.route, r.l])),
        moi: me ? { id: me, jaime: J.rows.map(r => r.route), suivis: S.rows.map(r => r.cible), ...X.rows[0] } : null };
    },
    async '/cle/options'(req, b) {  // avec un pseudo : options de création d'une clé ; sans : options de connexion
      if (tooMany(ipOf(req), 'cle:', 60)) return [429, 'trop de requêtes'];
      const r = rp(req); if (!r) return [400, 'origine inconnue'];
      let o;
      if (b.pseudo !== undefined) {
        if (!pseudoOk(b.pseudo)) return [400, 'requête invalide'];
        if ((await pool.query('SELECT 1 FROM membres WHERE cle_pseudo = $1', [clePseudo(b.pseudo)])).rowCount) return [409, 'pseudo pris'];
        o = await generateRegistrationOptions({ rpName: 'Départ', rpID: r.expectedRPID, userName: b.pseudo.trim(), attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' } });
      } else o = await generateAuthenticationOptions({ rpID: r.expectedRPID, userVerification: 'preferred' });
      defis.set(o.challenge, Date.now() + 300e3); return o;
    },
    async '/membres/inscription'(req, b) {  // avec une clé d'accès (b.cle) ou 6 mots (b.code)
      if (tooMany(ipOf(req), 'inscr:', 10)) return [429, 'trop de requêtes'];
      const code = b.cle ? null : normCode(b.code || ''), id = String(b.id || '');
      if (!/^u[a-z0-9]{6,30}$/.test(id) || !(code || b.cle) || !pseudoOk(b.pseudo)) return [400, 'requête invalide'];
      let cred = null;
      if (b.cle) {
        const r = rp(req); if (!r) return [400, 'origine inconnue'];
        try { const v = await verifyRegistrationResponse({ response: b.cle, expectedChallenge: defiOk, ...r, requireUserVerification: false }); cred = v.verified && v.registrationInfo.credential; } catch (e) { why('création', e); }
        if (!cred) return [403, 'clé refusée'];
      }
      const sel = code && crypto.randomBytes(16).toString('hex'), m = [id, b.pseudo.trim(), clePseudo(b.pseudo), code && await hash(code, sel), sel, profil(b.profil || {}), mois(Date.now())];
      const ins = 'INSERT INTO membres (id, pseudo, cle_pseudo, empreinte, sel, profil, depuis) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id';
      try {
        if (cred) await pool.query(`WITH m AS (${ins}) INSERT INTO cles (id, membre, cle, compteur) SELECT $8, id, $9, $10 FROM m`, [...m, cred.id, Buffer.from(cred.publicKey).toString('base64url'), cred.counter]);
        else await pool.query(ins, m);
      } catch (e) { if (e.code === '23505') return [409, /cle_pseudo/.test(e.constraint) ? 'pseudo pris' : 'id pris']; throw e; }
      return cred ? { ok: true, jeton: jeton(id) } : { ok: true };
    },
    async '/diag'(req, b) {  // ponytail: temporaire, pour comprendre l'échec des clés d'accès dans l'APK ; nom et message d'erreur seulement, rien sur la personne
      if (tooMany(ipOf(req), 'diag:', 30)) return [429, 'trop de requêtes'];
      console.error('diag clé d\'accès :', String(b.t || '').replace(/[^\x20-\x7e\u00a0-\u017f]/g, '?').slice(0, 400)); return { ok: true };
    },
    async '/cle/connexion'(req, b) {
      if (failedTooOften(req)) return [429, 'trop d\'essais, réessaie dans une heure'];
      const r = rp(req), c = r && b.cle && typeof b.cle.id === 'string' && (await pool.query('SELECT id, membre, cle, compteur FROM cles WHERE id = $1', [b.cle.id])).rows[0];
      let v = null;
      if (c) try { v = await verifyAuthenticationResponse({ response: b.cle, expectedChallenge: defiOk, ...r, requireUserVerification: false,
        credential: { id: c.id, publicKey: Buffer.from(c.cle, 'base64url'), counter: +c.compteur } }); } catch (e) { why('connexion', e); }
      if (!v || !v.verified) { fail(req); return [403, 'clé inconnue ou refusée']; }
      await pool.query('UPDATE cles SET compteur = $2 WHERE id = $1', [c.id, v.authenticationInfo.newCounter]);
      return { id: c.membre, jeton: jeton(c.membre), profil: await moi(c.membre) };
    },
    async '/membres/connexion'(req, b) {
      if (failedTooOften(req)) return [429, 'trop d\'essais, réessaie dans une heure'];
      const me = await who(req, { pseudo: b.pseudo, code: b.code });
      if (!me) return [403, 'pseudo ou mots incorrects'];
      return { id: me, profil: await moi(me) };
    },
    async '/membres/profil'(req, b, me) {
      const p = profil(b.profil || {});
      if (b.profil && b.profil.pseudo !== undefined) {
        if (!pseudoOk(b.profil.pseudo)) return [400, 'pseudo invalide'];
        try { await pool.query('UPDATE membres SET pseudo = $2, cle_pseudo = $3, profil = $4 WHERE id = $1', [me, b.profil.pseudo.trim(), clePseudo(b.profil.pseudo), p]); }
        catch (e) { if (e.code === '23505') return [409, 'pseudo pris']; throw e; }
      } else await pool.query('UPDATE membres SET profil = $2 WHERE id = $1', [me, p]);
      return { ok: true };
    },
    async '/membres/supprimer'(req, b, me) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        for (const t of ['jaime', 'suivis', 'signalements', 'faits', 'notes']) await c.query(`DELETE FROM ${t} WHERE qui = $1`, [qui(me)]);
        for (const t of ATTACHED) await c.query(`DELETE FROM ${t} WHERE route IN (SELECT id FROM parcours WHERE membre = $1)`, [me]);
        await c.query('DELETE FROM membres WHERE id = $1', [me]);  // parcours, et ce qui y est attaché, partent en cascade
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
      return { ok: true };
    },
    async '/parcours/publier'(req, b, me) {
      const id = String(b.id || '');
      if (!/^[A-Za-z0-9_-]{4,60}$/.test(id) || /^(osm|off)_/.test(id) || JSON.stringify(b.doc || {}).length > 300e3) return [400, 'parcours invalide'];
      const { rows } = await pool.query('SELECT membre, doc FROM parcours WHERE id = $1', [id]);
      if (rows[0] && rows[0].membre !== me) return [403, 'parcours d\'un autre membre'];
      const doc = routeDoc(b.doc, me, rows[0] && rows[0].doc); if (!doc) return [400, 'parcours invalide'];
      await pool.query('INSERT INTO parcours (id, membre, doc) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET doc = $3', [id, me, doc]);
      return { ok: true, createdAt: doc.createdAt, updatedAt: doc.updatedAt };
    },
    async '/parcours/supprimer'(req, b) {
      const admin = isAdmin(b.cle), me = admin ? null : await who(req, b.auth);
      if (!admin && !me) return [403, 'refusé'];
      const r = await pool.query(admin ? 'DELETE FROM parcours WHERE id = $1' : 'DELETE FROM parcours WHERE id = $1 AND membre = $2', admin ? [String(b.id)] : [String(b.id), me]);
      if (!r.rowCount) return [404, 'introuvable'];
      for (const t of ATTACHED) await pool.query(`DELETE FROM ${t} WHERE route = $1`, [String(b.id)]);
      return { ok: true };
    },
    async '/jaime'(req, b, me) {
      const route = String(b.route || '');
      if (b.on && !(await routeOk(route))) return [404, 'parcours introuvable'];
      await pool.query(b.on ? 'INSERT INTO jaime (route, qui) VALUES ($1, $2) ON CONFLICT DO NOTHING' : 'DELETE FROM jaime WHERE route = $1 AND qui = $2', [route, qui(me)]);
      return { ok: true };
    },
    async '/suivre'(req, b, me) {
      if (b.cible === me) return [400, 'soi-même'];
      await pool.query(b.on ? 'INSERT INTO suivis (cible, qui) SELECT id, $2 FROM membres WHERE id = $1 ON CONFLICT DO NOTHING' : 'DELETE FROM suivis WHERE cible = $1 AND qui = $2', [String(b.cible), qui(me)]);
      return { ok: true };
    },
    async '/membres/mots'(req, b, me) {  // 6 mots de secours pour un membre à clé d'accès (en ajoute ou les remplace)
      const code = normCode(b.code || ''); if (!code) return [400, 'requête invalide'];
      if (!(await pool.query('SELECT 1 FROM cles WHERE membre = $1', [me])).rowCount) return [403, 'réservé aux membres à clé d\'accès'];
      const sel = crypto.randomBytes(16).toString('hex');
      await pool.query('UPDATE membres SET empreinte = $2, sel = $3 WHERE id = $1', [me, await hash(code, sel), sel]);
      return { ok: true };
    },
    async '/sauvegarde/lire'(req, b, me) {
      const { rows } = await pool.query('SELECT blob, mots, cle FROM sauvegardes WHERE membre = $1', [me]);
      return rows[0] || {};
    },
    async '/sauvegarde/ecrire'(req, b, me) {  // blocs chiffrés par le téléphone : on ne vérifie que leur forme et leur taille
      const ok = (x, max) => x === undefined || (typeof x === 'string' && x.length <= max && /^[A-Za-z0-9_-]+$/.test(x));
      if (!ok(b.blob, 380e3) || !ok(b.mots, 200) || !ok(b.cle, 200)) return [400, 'requête invalide'];
      await pool.query(`INSERT INTO sauvegardes (membre, blob, mots, cle) VALUES ($1, $2, $3, $4) ON CONFLICT (membre) DO UPDATE SET
        blob = coalesce($2, sauvegardes.blob), mots = coalesce($3, sauvegardes.mots), cle = coalesce($4, sauvegardes.cle)`, [me, b.blob ?? null, b.mots ?? null, b.cle ?? null]);
      return { ok: true };
    },
    async '/faits'(req, b, me) {  // une sortie faite (+1) ou retirée (-1) ; seul le total par parcours sort
      const route = String(b.route || ''), d = b.d === -1 ? -1 : 1;
      if (d === 1 && !(await routeOk(route))) return [404, 'parcours introuvable'];
      await pool.query('INSERT INTO faits (route, qui, n) VALUES ($1, $2, greatest($3, 0)) ON CONFLICT (route, qui) DO UPDATE SET n = greatest(faits.n + $3, 0)', [route, qui(me), d]);
      await pool.query('DELETE FROM faits WHERE n = 0');
      return { ok: true };
    },
    async '/noter'(req, b, me) {  // difficulté et beauté de 0 à 5 ; 0 et 0 = note retirée
      const route = String(b.route || ''), v = x => Math.max(0, Math.min(5, Math.round(+x) || 0)), diff = v(b.diff), beaute = v(b.beauty);
      if (!diff && !beaute) { await pool.query('DELETE FROM notes WHERE route = $1 AND qui = $2', [route, qui(me)]); return { ok: true }; }
      if (!(await routeOk(route))) return [404, 'parcours introuvable'];
      await pool.query('INSERT INTO notes (route, qui, diff, beaute) VALUES ($1, $2, $3, $4) ON CONFLICT (route, qui) DO UPDATE SET diff = $3, beaute = $4', [route, qui(me), diff, beaute]);
      return { ok: true };
    },
    async '/signaler'(req, b, me) {
      await pool.query('INSERT INTO signalements (route, qui, motif) SELECT id, $2, $3 FROM parcours WHERE id = $1 ON CONFLICT (route, qui) DO UPDATE SET motif = $3',
        [String(b.route), qui(me), String(b.motif || 'autre').slice(0, 30)]);
      return { ok: true };
    },
    async '/moderation'(req, b) {
      if (!isAdmin(b.cle)) return [403, 'refusé'];
      const [S, C] = await Promise.all([pool.query('SELECT route, motif, count(*)::int AS n FROM signalements GROUP BY route, motif'), pool.query('SELECT route, quand FROM classes')]);
      return { signalements: S.rows, classes: Object.fromEntries(C.rows.map(r => [r.route, +r.quand])) };
    },
    async '/moderation/classer'(req, b) {
      if (!isAdmin(b.cle)) return [403, 'refusé'];
      await pool.query('INSERT INTO classes (route, quand) VALUES ($1, $2) ON CONFLICT (route) DO UPDATE SET quand = $2', [String(b.route), Date.now()]);
      return { ok: true };
    } };
  // routes réservées aux membres : le code est vérifié avant d'entrer
  const members = new Set(['/membres/profil', '/membres/supprimer', '/parcours/publier', '/jaime', '/suivre', '/signaler', '/faits', '/noter', '/membres/mots', '/sauvegarde/lire', '/sauvegarde/ecrire']);

  return async function handle(req, res) {
    const f = routes[req.url]; if (!f) return false;
    if (tooMany(ipOf(req), 'commu:', 1200)) { send(res, 429, { erreur: 'trop de requêtes' }); return true; }
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 400e3) { send(res, 413, { erreur: 'trop gros' }); return true; } }
    let b; try { b = raw ? JSON.parse(raw) : {}; } catch { send(res, 400, { erreur: 'json invalide' }); return true; }
    try {
      let me = null;
      if (members.has(req.url)) {
        if (failedTooOften(req)) { send(res, 429, { erreur: 'trop d\'essais' }); return true; }
        me = await who(req, b.auth); if (!me) { send(res, 403, { erreur: 'code refusé' }); return true; }
      }
      const r = await f(req, b, me);
      if (Array.isArray(r)) send(res, r[0], { erreur: r[1] }); else send(res, 200, r);
    } catch (e) { console.error(req.url, e.message); send(res, 500, { erreur: 'serveur' }); }
    return true;
  };
}
