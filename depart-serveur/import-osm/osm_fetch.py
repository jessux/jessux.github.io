"""Télécharge les relations d'itinéraires OSM d'une zone (Overpass) -> raw_<zone>.json"""
import json, sys, requests

zone, s, w, n, e = sys.argv[1], *map(float, sys.argv[2:6])
q = f"""[out:json][timeout:300];
relation[type=route][route~"^(hiking|foot|walking|running|bicycle|mtb|fitness_trail)$"]({s},{w},{n},{e});
out geom;"""
r = requests.post('https://overpass-api.de/api/interpreter', data={'data': q},
                  headers={'User-Agent': 'depart-route-import/1.0'}, timeout=400)
r.raise_for_status()
d = r.json()
out = sys.argv[6]
json.dump(d, open(out, 'w', encoding='utf-8'))
print(len(d['elements']), 'relations ->', out)
