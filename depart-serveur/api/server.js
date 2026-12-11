// Départ – collecte des traces anonymes. POST /traces, GET /sante.
import http from 'node:http';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const SPORTS = /^[a-z]{2,12}$/;
const MAX_BODY = 512 * 1024, MAX_PTS = 20000;

// Anti-abus simple : 30 envois par IP et par heure (l'IP n'est jamais stockée).
const hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
const tooMany = ip => { const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > 30; };

const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
  res.end(body ? JSON.stringify(body) : '');
};

function valid(t) {
  if (!t || !SPORTS.test(t.sport) || !Array.isArray(t.pts) || t.pts.length < 2 || t.pts.length > MAX_PTS) return false;
  if (!(t.km > 0 && t.km < 1000) || !(t.sec > 0 && t.sec < 7 * 86400) || !Number.isFinite(Date.parse(t.heure))) return false;
  return t.pts.every(p => Array.isArray(p) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204);
  if (req.method === 'GET' && req.url === '/sante') return send(res, 200, { ok: true });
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
