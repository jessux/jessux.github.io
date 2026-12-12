"""Véloroutes trop longues pour un seul parcours (> 150 km, et EuroVelo, absentes de l'import OSM) -> étapes de 100 km au plus.
raw.json : Overpass, relation[type=route][route=bicycle][network~"^(icn|ncn|rcn)$"](area France); out geom;
Usage (dans /opt/depart-velo) : python3 velo_build.py raw.json towns.json  -> out/<zone>.json"""
import glob, json, math, os, re, sys
from concurrent.futures import ThreadPoolExecutor
import geo
from geo import hav, length, ordered, dp, thin, gain, alti, cells, same

EV = {'EV1': 'La Vélodyssée', 'EV3': 'La Scandibérique', 'EV4': 'La Vélomaritime', 'EV5': 'Via Romea Francigena', 'EV6': 'Eurovéloroute des fleuves',
      'EV8': 'La Méditerranée à vélo', 'EV15': 'Véloroute du Rhin', 'EV17': 'ViaRhôna', 'EV19': 'La Meuse à vélo'}  # relations nommées « EV1 » tout court
STAGE, MIN = 100, 30  # km : étape au plus, tronçon continu au moins

def pieces(line, gap=2):
    """Coupe la ligne là où elle saute de plus de 2 km (tronçon manquant, réseau en étoile) ; un trou plus petit reste en ligne droite."""
    out = [[line[0]]]
    for a, b in zip(line, line[1:]):
        if hav(a, b) > gap: out.append([b])
        else: out[-1].append(b)
    # tronçons rangés dans le désordre dans la relation : on recolle bout à bout ce qui se touche
    done = []
    while out:
        c = out.pop(0); grown = True
        while grown:
            grown = False
            for i, x in enumerate(out):
                for y in (x, x[::-1]):
                    if hav(c[-1], y[0]) <= gap: c = c + y; break
                    if hav(y[-1], c[0]) <= gap: c = y + c; break
                else: continue
                out.pop(i); grown = True; break
        done.append(c)
    return done

def stages(p):
    """Découpe un tronçon en n étapes de longueur égale, n = plus petit nombre d'étapes de STAGE km au plus."""
    d = [0]
    for a, b in zip(p, p[1:]): d.append(d[-1] + hav(a, b))
    n = math.ceil(d[-1] / STAGE); cut = [0]
    for k in range(1, n): cut.append(min(range(len(d)), key=lambda i: abs(d[i] - d[-1] * k / n)))
    cut.append(len(p) - 1)
    return [p[cut[k]:cut[k + 1] + 1] for k in range(n)]

def in_france(s):
    """Au moins 70 % du tracé à moins de 16 km d'une commune française (towns.json n'a pas l'Allemagne ; en Lozère, jusqu'à 15 km entre deux communes listées)."""
    T = geo._towns; P = thin(s, 20); ok = 0
    for q in P:
        k = math.cos(q[0] * math.pi / 180)
        t = min(T, key=lambda t: (t[3] - q[0]) ** 2 + ((t[4] - q[1]) * k) ** 2)
        ok += t[5] == 'FR' and hav(q, (t[3], t[4])) < 16
    return ok >= 0.7 * len(P)

l = [[0, 0], [0, 0.001], [0, 0.002], [0, 1], [0, 1.001]]  # saut de 111 km
assert [len(x) for x in pieces(l)] == [3, 2]
assert [len(x) for x in pieces([[0, 0], [0, 0.001], [0, 2], [0, 2.001], [0, 0.002], [0, 0.003]])] == [4, 2]  # désordre recollé
assert [round(length(x)) for x in stages([[0, i / 100] for i in range(301)])] == [83, 83, 83, 83]  # 333 km -> 4 étapes égales

if __name__ == '__main__':
    raw, towns_p = sys.argv[1:3]
    geo.locate(0, 0, towns_p)  # charge geo._towns
    cache = json.load(open('alti.json')) if os.path.exists('alti.json') else {}  # D+ IGN déjà calculés
    E = json.load(open(raw, encoding='utf-8'))['elements']
    E.sort(key=lambda e: ('ncn', 'rcn', 'icn').index(e['tags'].get('network')))  # « V80 · … » avant « EuroVelo 3 - partie France 2 »
    res, kc, skip, todo = {}, [], {}, []
    def no(why): skip[why] = skip.get(why, 0) + 1
    for el in E:
        t = el['tags']; name = (t.get('name') or t.get('ref') or '').strip()
        if not name: no('sans nom'); continue
        if t.get('state') in ('proposed', 'disused') or re.search(r'projet|étude|future|proposée|intention', name, re.I): no('en projet'); continue
        segs = [[[g['lat'], g['lon']] for g in m['geometry']] for m in el.get('members', [])
                if m['type'] == 'way' and m.get('geometry') and m.get('role', '') in ('', 'forward', 'main')]
        total = sum(length(x) for x in segs if len(x) > 1)
        if total <= (MIN if t['network'] == 'icn' else 150): continue  # déjà importée d'un seul tenant par osm_build (sauf EuroVelo)
        line, _ = ordered(segs)
        ref = t.get('ref', '')
        if name == ref and ref in EV: name = EV[ref]
        title = f'{ref} · {name}' if re.match(r'(EV|V)\s?\d', ref) and ref not in name else name
        S = []
        for p in pieces(line):
            if length(p) < MIN: no('tronçon trop court'); continue
            for s in stages(p):
                if not in_france(s): no('hors de France'); continue
                c = cells(';'.join(f'{q[0]:.5f},{q[1]:.5f}' for q in thin(dp(s, 8e-5), 400)))
                if any(same(c, k) for k in kc): no('déjà dans une autre véloroute'); continue
                kc.append(c); S.append(s)
        km_fr = round(sum(length(s) for s in S))
        for k, s in enumerate(S, 1):
            A, B = geo.locate(*s[0], towns_p), geo.locate(*s[-1], towns_p)
            way = f"Départ : {A['city']}, arrivée : {B['city']}"
            if len(S) > 1: tail = f" · étape {k}/{len(S)} : {A['city']} → {B['city']}"
            else: tail = '' if re.search(r' [-–] ', name) else f" : {A['city']} → {B['city']}"  # « EV8 France 08, Beaucaire - Cavaillon » a déjà ses villes
            cell = f'{math.floor(s[0][0])}_{math.floor(s[0][1])}'
            rid = f'osm_{cell}_{el["id"]}_e{k}'
            km = length(s); pts = thin(dp(s, 8e-5), 400)
            elev = cache.get(rid, 0)
            if not elev: todo.append((rid, thin(s, 600)))
            what = f"Étape {k} sur {len(S)} de {title} ({km_fr} km en France)" if len(S) > 1 else f"Tronçon de {title}"
            bits = [f"{what}. {way} : ce n'est pas une boucle, prévoyez le retour.",
                    t.get('description', '').strip(),
                    f"Itinéraire balisé{' ' + ref if ref else ''}{' (' + t['operator'] + ')' if t.get('operator') else ''}. "
                    f"Tracé issu d'OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL) : openstreetmap.org/relation/{el['id']}. Vérifiez le balisage sur place."]
            res[rid] = {'name': title[:120 - len(tail)] + tail, 'sport': 'route', 'sports': ['route'], 'track': ';'.join(f'{q[0]:.5f},{q[1]:.5f}' for q in pts),
                        'distance': round(km, 1), 'elev': elev, 'notes': ' '.join(b for b in bits if b)[:1500], 'waypoints': [],
                        'loop': hav(s[0], s[-1]) < 0.3, 'estimated': False, 'off': None, **A, 'proposedBy': '', 'createdBy': 'osm',
                        'createdAt': 1, 'updatedAt': 1}
        if S: print(len(S), 'étapes |', title[:80], flush=True)

    def elev_of(job):
        try: z = alti(job[1], 4, 15)
        except SystemExit: return job[0], 0  # ponytail: D+ inconnu, redemandé au prochain build
        return job[0], (gain(z) if z else 0) or 1
    print(len(todo), "D+ à demander à l'IGN", flush=True)
    with ThreadPoolExecutor(2) as ex:  # IGN répond 429 au-delà
        for i, (rid, e) in enumerate(ex.map(elev_of, todo), 1):
            res[rid]['elev'] = e
            if e: cache[rid] = e
            if i % 50 == 0 or i == len(todo): json.dump(cache, open('alti.json', 'w')); print('IGN', i, '/', len(todo), flush=True)
    zones = {}
    for rid, r in res.items(): zones.setdefault('_'.join(rid.split('_')[1:3]), {})[rid] = r
    os.makedirs('out', exist_ok=True)
    for f in glob.glob('out/*.json'): os.remove(f)
    for z, R in zones.items(): json.dump({'routes': R}, open(f'out/{z}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(res), 'étapes dans', len(zones), 'zones ; écartés :', skip)
