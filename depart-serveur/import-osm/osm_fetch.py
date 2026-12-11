"""Télécharge les relations d'itinéraires OSM d'une case (Overpass) : osm_fetch.py <nom> S W N E <sortie.json>"""
import json, os, sys, requests

zone, s, w, n, e, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]
# sans les réseaux internationaux (EuroVelo, GR européens) : des milliers de km répétés dans chaque case, écartés de toute façon
q = f"""[out:json][timeout:900];
relation[type=route][route~"^(hiking|foot|walking|running|bicycle|mtb|fitness_trail)$"][network!~"^(iwn|icn)$"]({s},{w},{n},{e});
out geom;"""
r = requests.post('https://overpass-api.de/api/interpreter', data={'data': q},
                  headers={'User-Agent': 'depart-route-import/1.0'}, timeout=1000)
r.raise_for_status()
d = r.json()
if d.get('remark') and 'error' in d['remark'].lower(): raise SystemExit(d['remark'])
json.dump(d, open(out + '.tmp', 'w', encoding='utf-8')); os.replace(out + '.tmp', out)
print(zone, len(d['elements']), 'relations', flush=True)
