"""Outils partagés des imports de parcours (OSM, open data) : distances, assemblage des tronçons, simplification, D+ IGN, commune."""
import json, math, sys, time, urllib.request, urllib.error

REGION = {'11': 'Île-de-France', '24': 'Centre-Val de Loire', '27': 'Bourgogne-Franche-Comté', '28': 'Normandie', '32': 'Hauts-de-France', '44': 'Grand Est', '52': 'Pays de la Loire', '53': 'Bretagne', '75': 'Nouvelle-Aquitaine', '76': 'Occitanie', '84': 'Auvergne-Rhône-Alpes', '93': "Provence-Alpes-Côte d'Azur", '94': 'Corse'}
WINTER = "Itinéraire d'hiver : renseignez-vous sur l'enneigement, l'ouverture et le risque d'avalanche avant de partir."
COUNTRY = {'FR': 'France', 'BE': 'Belgique', 'CH': 'Suisse', 'LU': 'Luxembourg', 'MC': 'Monaco', 'AD': 'Andorre'}

def hav(a, b):
    r = math.pi / 180; x = math.sin((b[0] - a[0]) * r / 2) ** 2 + math.cos(a[0] * r) * math.cos(b[0] * r) * math.sin((b[1] - a[1]) * r / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))

def length(p): return sum(hav(p[i], p[i + 1]) for i in range(len(p) - 1))

def stitch(segs):
    """Enchaîne les ways par extrémités communes ; renvoie la plus longue chaîne et la longueur totale."""
    segs = [s for s in segs if len(s) > 1]; total = sum(length(s) for s in segs); chains = []
    key = lambda p: (round(p[0], 6), round(p[1], 6))
    while segs:
        c = segs.pop(0); grown = True
        while grown:
            grown = False
            for i, s in enumerate(segs):
                if key(s[0]) == key(c[-1]): c = c + s[1:]
                elif key(s[-1]) == key(c[-1]): c = c + s[::-1][1:]
                elif key(s[-1]) == key(c[0]): c = s + c[1:]
                elif key(s[0]) == key(c[0]): c = s[::-1] + c[1:]
                else: continue
                segs.pop(i); grown = True; break
        chains.append(c)
    best = max(chains, key=length) if chains else []
    return best, total

def trail(segs, cap=300000):
    """Plus long trajet continu passant au plus une fois par chaque tronçon.
    Graphe point par point (les raccords OSM tombent souvent au milieu d'un way), trous < 40 m comblés,
    chaînes entre carrefours compressées, puis DFS (plafonnée à `cap` pas)."""
    segs = [x for x in segs if len(x) > 1]
    key = lambda p: (round(p[0], 5), round(p[1], 5))
    pos, nb = {}, {}
    for x in segs:
        for u, v in zip(x, x[1:]):
            a, b = key(u), key(v)
            if a == b: continue
            pos[a], pos[b] = u, v; nb.setdefault(a, set()).add(b); nb.setdefault(b, set()).add(a)
    ends = [n for n in nb if len(nb[n]) == 1]
    for n in ends:  # trous entre tronçons
        c = min((m for m in nb if m != n and m not in nb[n]), key=lambda m: hav(pos[n], pos[m]), default=None)
        if c and hav(pos[n], pos[c]) < 0.04: nb[n].add(c); nb[c].add(n)
    junc = {n for n in nb if len(nb[n]) != 2}
    edges, adj, seen = [], {}, set()
    def walk(j, nxt):
        path = [j, nxt]
        while path[-1] not in junc:
            a, b = path[-2], path[-1]; nx = [m for m in nb[b] if m != a]
            if not nx or path[-1] == j: break
            path.append(nx[0])
            if path[-1] == j: break
        return path
    for comp_start in list(nb):
        if comp_start in seen: continue
        stack, comp = [comp_start], []
        while stack:
            n = stack.pop()
            if n in seen: continue
            seen.add(n); comp.append(n); stack += list(nb[n])
        if not any(n in junc for n in comp): junc.add(comp[0])  # boucle pure
    done = set()
    for j in junc:
        for m in nb[j]:
            if (j, m) in done: continue
            path = walk(j, m)
            for u, v in zip(path, path[1:]): done.add((u, v)); done.add((v, u))
            i = len(edges); edges.append(path); km = sum(hav(pos[u], pos[v]) for u, v in zip(path, path[1:]))
            adj.setdefault(path[0], []).append((i, path[-1], False, km)); adj.setdefault(path[-1], []).append((i, path[0], True, km))
    best, it = (0, []), [0]
    def dfs(n, used, route, km):
        nonlocal best
        it[0] += 1
        if km > best[0]: best = (km, list(route))
        if it[0] > cap: return
        for i, m, rev, k in adj.get(n, []):
            if i in used: continue
            used.add(i); route.append((i, rev)); dfs(m, used, route, km + k); route.pop(); used.discard(i)
    sys.setrecursionlimit(20000)
    odd = [n for n in adj if len(adj[n]) % 2]
    for st in (odd or list(adj)[:1])[:12]:
        it[0] = 0; dfs(st, set(), [], 0)
    line = []
    for i, rev in best[1]:
        e = edges[i][::-1] if rev else edges[i]; line += [pos[k] for k in (e[1:] if line else e)]
    return line, sum(length(x) for x in segs)

def ordered(segs):
    """Tronçons dans l'ordre de la relation OSM, chacun retourné pour coller au précédent ; renvoie la ligne et la somme des sauts (km)."""
    segs = [x for x in segs if len(x) > 1]
    if not segs: return [], 0
    a = segs[0]
    if len(segs) > 1 and min(hav(a[0], segs[1][0]), hav(a[0], segs[1][-1])) < min(hav(a[-1], segs[1][0]), hav(a[-1], segs[1][-1])): a = a[::-1]
    line, jump = list(a), 0
    for x in segs[1:]:
        if hav(line[-1], x[-1]) < hav(line[-1], x[0]): x = x[::-1]
        g = hav(line[-1], x[0]); jump += g if g > 0.03 else 0
        line += x[1:] if g < 1e-6 else x
    return line, jump

def dp(p, tol):
    """Douglas-Peucker (tolérance en degrés, ~1e-4 = 10 m)."""
    if len(p) < 3: return p
    a, b = p[0], p[-1]; dx, dy = b[1] - a[1], b[0] - a[0]; L = math.hypot(dx, dy) or 1e-12
    i, dmax = 0, 0
    for k in range(1, len(p) - 1):
        d = abs(dy * (p[k][1] - a[1]) - dx * (p[k][0] - a[0])) / L if L > 1e-12 else math.hypot(p[k][1] - a[1], p[k][0] - a[0])
        if d > dmax: i, dmax = k, d
    return dp(p[:i + 1], tol)[:-1] + dp(p[i:], tol) if dmax > tol else [a, b]

def thin(p, n):
    if len(p) <= n: return p
    step = (len(p) - 1) / (n - 1); return [p[round(i * step)] for i in range(n)]

def gain(z, t=5):
    up, b = 0, z[0]
    for v in z:
        if v < b: b = v
        elif v - b >= t: up += v - b; b = v
    return round(up)

def alti(P, tries=12, timeout=60):
    """Altitudes IGN (RGE ALTI, France ; gratuit, sans clé, 5000 points max par appel)."""
    body = json.dumps({'lon': '|'.join(f'{p[1]:.5f}' for p in P), 'lat': '|'.join(f'{p[0]:.5f}' for p in P),
                                   'resource': 'ign_rge_alti_wld', 'zonly': 'true'}).encode()
    req = urllib.request.Request('https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json', data=body,
                                 headers={'User-Agent': 'depart-route-import/1.0', 'Content-Type': 'application/json'})
    for i in range(tries):
        try: return [z for z in json.load(urllib.request.urlopen(req, timeout=timeout))['elevations'] if z > -20]  # IGN : valeurs aberrantes (-99999, mais aussi -847 en plein Aubrac)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            if getattr(e, 'code', 0) in (401, 403): break  # service fermé : insister ne sert à rien
            if getattr(e, 'code', 0) != 429: print('IGN', e, 'nouvel essai', flush=True)
            time.sleep(2 + 3 * i)
    raise SystemExit('IGN indisponible')

assert gain([100, 102, 99, 110, 108, 120]) == 23
assert stitch([[[0, 0], [0, 1]], [[0, 2], [0, 1]], [[0, 2], [0, 3]]])[0] == [[0, 0], [0, 1], [0, 2], [0, 3]]
assert ordered([[[0, 0], [0, 1]], [[0, 2], [0, 1]]])[0] == [[0, 0], [0, 1], [0, 2]]
assert len(trail([[[0, 0], [0, 1]], [[0, 1], [0, 2]], [[0, 1], [1, 1]], [[1, 1], [0, 2]]])[0]) == 5  # boucle + branche
assert dp([[0, 0], [0, 1e-6], [0, 1]], 1e-4) == [[0, 0], [0, 1]]


# --- doublons : deux tracés qui se longent à plus de 70 % dans les deux sens ---
G = 0.0006  # maille de comparaison (~60 m)

def cells(track):
    """Mailles traversées par le tracé, points intercalés tous les ~30 m."""
    P = [tuple(map(float, x.split(','))) for x in track.split(';') if x]; out = set()
    for a, b in zip(P, P[1:] or P):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / (G / 2)))
        for i in range(n + 1):
            out.add((round((a[0] + (b[0] - a[0]) * i / n) / G), round((a[1] + (b[1] - a[1]) * i / n) / G)))
    return out

def near(c, S): return any((c[0] + i, c[1] + j) in S for i in (-1, 0, 1) for j in (-1, 0, 1))

def overlap(A, B):
    """Part des mailles de A qui longent B."""
    return sum(near(c, B) for c in A) / len(A) if A else 0

def same(A, B): return overlap(A, B) > 0.7 and overlap(B, A) > 0.7

assert same(cells('43.0,3.0;43.0,3.01'), cells('43.0001,3.0;43.0001,3.0101'))
assert not same(cells('43.0,3.0;43.0,3.01'), cells('43.0,3.0;43.0,3.03'))


_towns = None
def locate(la, lo, towns_p='towns.json'):
    global _towns
    if _towns is None: _towns = json.load(open(towns_p, encoding='utf-8'))
    k = math.cos(la * math.pi / 180)
    t = min(_towns, key=lambda t: (t[3] - la) ** 2 + ((t[4] - lo) * k) ** 2)
    return {'country': COUNTRY.get(t[5], t[5]), 'region': REGION.get(t[2], '') if t[5] == 'FR' else '', 'dept': t[1] if t[5] == 'FR' else '', 'city': t[0]}
