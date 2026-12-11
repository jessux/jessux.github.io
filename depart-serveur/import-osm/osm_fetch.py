"""Télécharge les relations d'itinéraires OSM d'une case (Overpass) : osm_fetch.py <nom> S W N E <sortie.json>"""
import json, os, sys, requests

zone, s, w, n, e, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]
SERVERS = ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter',
           'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')

def fetch(s, w, n, e, depth=0):
    # sans les réseaux internationaux (EuroVelo, GR européens) : des milliers de km répétés dans chaque case, écartés de toute façon
    q = f"""[out:json][timeout:900];
relation[type=route][route~"^(hiking|foot|walking|running|bicycle|mtb|fitness_trail)$"][network!~"^(iwn|icn)$"]({s},{w},{n},{e});
out geom;"""
    for url in SERVERS:  # serveur principal saturé par moments : miroirs publics à tour de rôle
        try:
            r = requests.post(url, data={'data': q}, headers={'User-Agent': 'depart-route-import/1.0'}, timeout=1000)
            r.raise_for_status(); d = r.json()
            if d.get('remark') and 'error' in d['remark'].lower(): raise RuntimeError(d['remark'][:200])
            return d['elements']
        except Exception as ex: print(zone, depth, url.split('/')[2], str(ex)[:150], flush=True)
    if depth >= 2: raise SystemExit(zone + ' : aucun serveur Overpass')
    # case trop chargée (les serveurs abandonnent) : on la coupe en 4
    ms, mw = (s + n) / 2, (w + e) / 2; seen = {}
    for bb in ((s, w, ms, mw), (s, mw, ms, e), (ms, w, n, mw), (ms, mw, n, e)):
        for el in fetch(*bb, depth + 1): seen[el['id']] = el
    return list(seen.values())

els = fetch(s, w, n, e)
json.dump({'elements': els}, open(out + '.tmp', 'w', encoding='utf-8')); os.replace(out + '.tmp', out)
print(zone, len(els), 'relations', flush=True)
