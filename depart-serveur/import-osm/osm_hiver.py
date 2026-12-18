"""Ski de fond, raquettes, marche nordique et gravel balisés dans OSM, que l'import principal ne demande pas (ou range en vélo de route).
Une requête Overpass par bande de latitude, puis osm_build.py par case de 1°. Reprend là où il s'est arrêté.
Usage (à côté de towns.json) : python3 osm_hiver.py <dossier de sortie> [S N]"""
import glob, json, math, os, subprocess, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

D = os.path.dirname(os.path.abspath(__file__))
SERVERS = ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
BANDS = [(41, 43), (43, 44), (44, 45), (45, 46), (46, 47), (47, 49), (49, 52)]

def query(s, n, w, e):
    return f"""[out:json][timeout:90][bbox:{s},{w},{n},{e}];area["ISO3166-1"="FR"][admin_level=2]->.f;
(relation[type=route][route~"^(ski|piste)$"]["piste:type"~"nordic|hike"](area.f);
relation[type=route][route~"^(snowshoe|nordic_walking)$"](area.f);
relation[type=route][route~"^(bicycle|mtb)$"][name~"gravel",i](area.f););out geom;"""

def fetch(s, n, w=-5.3, e=9.7):
    for i in range(12):
        for url in SERVERS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query(s, n, w, e)}).encode(), headers={'User-Agent': 'depart-route-import/1.0'})
                d = json.load(urllib.request.urlopen(req, timeout=100))
            except Exception as ex: print(s, n, w, e, url.split('/')[2], str(ex)[:120], flush=True); continue
            if not d.get('remark'): return d['elements']
            print(s, n, w, e, d['remark'][:120], flush=True)  # réponse tronquée : zone trop lourde, on coupe en deux
            if e - w < 1: raise SystemExit('zone trop lourde')
            m = (w + e) / 2
            return fetch(s, n, w, m) + fetch(s, n, m, e)  # doublons retirés ensuite par identifiant
        time.sleep(min(20 * (i + 1), 90))  # serveurs en panne : on patiente
    raise SystemExit(f'{s}-{n} : aucun serveur Overpass ; relancer plus tard, les bandes reçues sont gardées')

def cells_of(b):
    """Cases de 1° touchées par l'emprise ; osm_build.py ne garde ensuite que celle du départ."""
    return [(la, lo) for la in range(math.floor(b['minlat']), math.floor(b['maxlat']) + 1) for lo in range(math.floor(b['minlon']), math.floor(b['maxlon']) + 1)]

assert cells_of({'minlat': 45.9, 'maxlat': 46.1, 'minlon': -0.1, 'maxlon': 0.1}) == [(45, -1), (45, 0), (46, -1), (46, 0)]

if __name__ == '__main__':
    out = sys.argv[1]; s0, n0 = map(int, sys.argv[2:4]) if len(sys.argv) > 3 else (0, 90)
    raw = os.path.join(out, 'raw'); os.makedirs(raw, exist_ok=True)
    els = {}
    for s, n in BANDS:
        if s < s0 or n > n0: continue
        f = f'{raw}/bande_{s}_{n}.json'
        if not os.path.exists(f):
            E = fetch(s, n); json.dump(E, open(f + '.tmp', 'w', encoding='utf-8')); os.replace(f + '.tmp', f); time.sleep(5)  # politesse envers Overpass
        for e in json.load(open(f, encoding='utf-8')): els[e['id']] = e
        print(s, n, len(els), 'relations', flush=True)
    by = {}
    for e in els.values():
        for c in cells_of(e['bounds']) if e.get('bounds') else []: by.setdefault(c, []).append(e)
    def build(c):
        (la, lo), E = c; name = f'{la}_{lo}'; r = f'{raw}/{name}.json'
        json.dump({'elements': E}, open(r, 'w', encoding='utf-8'))
        p = subprocess.run([sys.executable, '-X', 'utf8', f'{D}/osm_build.py', r, f'{D}/towns.json', f'{out}/{name}.json', *map(str, (la, lo, la + 1, lo + 1)), 'partiel'],
                           capture_output=True, text=True, encoding='utf-8')
        os.remove(r)
        return name, (p.stdout if p.returncode == 0 else 'ÉCHEC ' + p.stderr[-300:]).strip()
    with ThreadPoolExecutor(2) as ex:  # ponytail: 2 cases de front, l'IGN répond 429 au-delà
        for r in ex.map(build, sorted(by.items())): print(*r, flush=True)
