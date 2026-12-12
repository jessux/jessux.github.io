// Départ – collecte des traces anonymes (POST /traces), relais IA de Bip bip (POST /bip), personnes en ligne (POST /presence),
// communauté (commu.js : pseudos, parcours, J'aime, abonnements, signalements), GET /sante.
import http from 'node:http';
import pg from 'pg';
import { commu, MIGRATION } from './commu.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const ORIGINS = (process.env.ALLOWED_ORIGIN || '*').split(',');  // plusieurs origines possibles, séparées par des virgules (ex. le site + l'aperçu local)
const SPORTS = /^[a-z]{2,12}$/;
const MAX_BODY = 512 * 1024, MAX_PTS = 20000;

// Anti-abus simple : 30 envois par IP et par heure (l'IP n'est jamais stockée).
const hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
const tooMany = (ip, k = '', max = 30) => { const n = (hits.get(k + ip) || 0) + 1; hits.set(k + ip, n); return n > max; };

// Bip bip : relaie la conversation vers OpenRouter (la clé reste ici). Les outils tournent dans le téléphone ;
// rien n'est stocké ni journalisé. ponytail: 60 questions/h/IP en mémoire, à revoir si l'appli grossit.
// Modèle fixe : le routeur openrouter/free tombe parfois sur un modèle qui ne répond pas (> 45 s). Si celui-ci disparaît, changer BIP_MODEL.
const OR_KEY = process.env.OPENROUTER_API_KEY, OR_MODEL = process.env.BIP_MODEL || 'meta/muse-ember-1.1:free';
async function bip(req, res) {
  if (!OR_KEY) return send(res, 503, { erreur: 'ia non configurée' });
  if (tooMany(req.headers['x-forwarded-for'] || req.socket.remoteAddress, 'bip:', 60)) return send(res, 429, { erreur: 'trop de requêtes' });
  let raw = '', size = 0;
  for await (const c of req) { size += c.length; if (size > 96 * 1024) return send(res, 413, { erreur: 'trop gros' }); raw += c; }
  let b; try { b = JSON.parse(raw); } catch { return send(res, 400, { erreur: 'json invalide' }); }
  if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 40 || (b.tools && (!Array.isArray(b.tools) || b.tools.length > 8))) return send(res, 400, { erreur: 'requête invalide' });
  // reasoning low + 4000 jetons : sinon la réflexion du modèle mange tout le budget et la réponse sort vide
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(30e3),
      headers: { Authorization: 'Bearer ' + OR_KEY, 'Content-Type': 'application/json', 'X-Title': 'Depart' },
      body: JSON.stringify({ model: OR_MODEL, messages: b.messages, tools: b.tools, max_tokens: 4000, reasoning: { effort: 'low' } }) });
    const j = await r.json().catch(() => ({}));
    const m = j.choices && j.choices[0] && j.choices[0].message;
    if (!r.ok || !m) { console.error('bip', r.status, j.error && j.error.message); return send(res, r.status === 429 ? 429 : 502, { erreur: 'ia indisponible' }); }
    send(res, 200, { content: m.content || '', tool_calls: m.tool_calls || [] });
  } catch (e) { console.error('bip', e.message); send(res, 502, { erreur: 'ia indisponible' }); }
}

// Personnes avec l'appli ouverte. Chaque appli tire un nombre au hasard à l'ouverture (jamais enregistré, ni ici ni sur le téléphone)
// et le renvoie chaque minute tant qu'elle est à l'écran ; on le garde 2 min 30 en mémoire. Ni IP, ni lieu, ni pseudo.
const here = new Map(), LIVE = 150e3;
setInterval(() => { const t = Date.now() - LIVE; for (const [k, v] of here) if (v < t) here.delete(k); }, 60e3).unref();
async function presence(req, res) {
  if (tooMany(req.headers['x-forwarded-for'] || req.socket.remoteAddress, 'la:', 600)) return send(res, 429, { erreur: 'trop de requêtes' });
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 200) return send(res, 413, { erreur: 'trop gros' }); }
  let id; try { id = JSON.parse(raw).id; } catch { return send(res, 400, { erreur: 'json invalide' }); }
  if (typeof id !== 'string' || !/^[a-z0-9]{8,40}$/.test(id)) return send(res, 400, { erreur: 'id invalide' });
  if (here.size < 1e5 || here.has(id)) here.set(id, Date.now());  // ponytail: plafond anti-gonflement ; au-delà, compteur figé jusqu'au ménage
  const t = Date.now() - LIVE; let n = 0;
  for (const v of here.values()) n += v >= t;
  send(res, 200, { n });
}

const send = (res, code, body) => {
  const o = res.req && res.req.headers.origin, allow = ORIGINS.includes('*') ? '*' : ORIGINS.includes(o) ? o : ORIGINS[0];
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allow, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
  res.end(body ? JSON.stringify(body) : '');
};

function valid(t) {
  if (!t || !SPORTS.test(t.sport) || !Array.isArray(t.pts) || t.pts.length < 2 || t.pts.length > MAX_PTS) return false;
  if (!(t.km > 0 && t.km < 1000) || !(t.sec > 0 && t.sec < 7 * 86400) || !Number.isFinite(Date.parse(t.heure))) return false;
  return t.pts.every(p => Array.isArray(p) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
}

const ipOf = req => req.headers['x-forwarded-for'] || req.socket.remoteAddress;
const community = commu({ pool, send, tooMany, ipOf, secret: process.env.COMMU_SECRET, adminKey: process.env.ADMIN_KEY, origins: ORIGINS });
await pool.query(MIGRATION);  // tables de la communauté (schema.sql ne s'applique qu'à la création de la base)

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204);
  if (req.method === 'GET' && req.url === '/sante') return send(res, 200, { ok: true });
  if (req.method === 'POST' && req.url === '/bip') return bip(req, res);
  if (req.method === 'POST' && req.url === '/presence') return presence(req, res);
  if (req.method === 'POST' && await community(req, res)) return;
  if (req.method !== 'POST' || req.url !== '/traces') return send(res, 404, { erreur: 'introuvable' });
  if (tooMany(req.headers['x-forwarded-for'] || req.socket.remoteAddress)) return send(res, 429, { erreur: 'trop de requêtes' });
  let raw = '', size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) return send(res, 413, { erreur: 'trop gros' }); raw += c; }
  let t; try { t = JSON.parse(raw); } catch { return send(res, 400, { erreur: 'json invalide' }); }
  if (!valid(t)) return send(res, 400, { erreur: 'trace invalide' });
  const h = new Date(t.heure); h.setUTCMinutes(0, 0, 0);
  const wkt = 'LINESTRING(' + t.pts.map(([la, lo]) => `${+lo} ${+la}`).join(',') + ')';
  try {
    await pool.query('INSERT INTO traces (sport, heure, km, duree_s, geom) VALUES ($1, $2, $3, $4, ST_GeomFromText($5, 4326))', [t.sport, h, t.km, Math.round(t.sec), wkt]);
    send(res, 201, { ok: true });
  } catch (e) { console.error(e.message); send(res, 500, { erreur: 'serveur' }); }
}).listen(3000, () => console.log('API traces sur :3000'));
