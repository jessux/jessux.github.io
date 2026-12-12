"""depart-test/osm/*_*.json -> osm/index.json : par zone, nombre de parcours, km, nombre par activité (s, un parcours compte dans chacune) et par activité principale (p, une seule : la somme fait n) ; o = parcours officiels (open data)."""
import json, glob, os, sys
d = sys.argv[1] if len(sys.argv) > 1 else 'depart-test/osm'
idx = {}
for f in sorted(glob.glob(os.path.join(d, '*_*.json'))):
    try: R = json.load(open(f, encoding='utf-8'))['routes'].values()
    except Exception: continue
    s, p = {}, {}
    for r in R:
        for k in r['sports']: s[k] = s.get(k, 0) + 1
        k = r.get('sport') or r['sports'][0]; p[k] = p.get(k, 0) + 1
    idx[os.path.basename(f)[:-5]] = {'n': len(R), 'km': round(sum(r['distance'] for r in R)), 's': s, 'p': p, 'o': sum(r.get('createdBy') == 'officiel' for r in R)}
json.dump(idx, open(os.path.join(d, 'index.json'), 'w'), separators=(',', ':'))
print(len(idx), 'zones,', sum(v['n'] for v in idx.values()), 'parcours')
