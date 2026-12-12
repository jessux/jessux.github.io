"""Fusionne, par zone, les parcours OSM (/opt/depart-osm/out), officiels (off/) et étapes de véloroutes (/opt/depart-velo/out) -> merged/<zone>.json.
Un même itinéraire présent deux fois : on garde la version officielle (fiche plus riche), puis l'étape de véloroute, puis le parcours OSM ;
entre deux jeux officiels, le premier.
Usage (dans /opt/depart-off) : python3 off_merge.py /opt/depart-osm/out /opt/depart-velo/out"""
import glob, json, os, sys
from geo import cells, same

osm_dir = sys.argv[1] if len(sys.argv) > 1 else '/opt/depart-osm/out'
velo_dir = sys.argv[2] if len(sys.argv) > 2 else '/opt/depart-velo/out'
zones = {os.path.basename(f)[:-5] for d in (osm_dir, 'off', velo_dir) for f in glob.glob(f'{d}/*_*.json')}
os.makedirs('merged', exist_ok=True)
gone = dup = 0
for z in sorted(zones):
    load = lambda f: json.load(open(f, encoding='utf-8'))['routes'] if os.path.exists(f) else {}
    O, F, V = load(f'{osm_dir}/{z}.json'), load(f'off/{z}.json'), load(f'{velo_dir}/{z}.json')
    keep, kc = {}, []
    for rid in sorted(F, key=lambda r: r.split('_')[3]):  # ordre des sources : les premiers jeux gagnent
        c = cells(F[rid]['track'])
        if any(same(c, k) for k in kc): dup += 1; continue
        keep[rid] = F[rid]; kc.append(c)
    for rid, r in V.items():
        c = cells(r['track'])
        if any(same(c, k) for k in kc): gone += 1; continue
        keep[rid] = r; kc.append(c)
    for rid, r in O.items():
        c = cells(r['track'])
        if any(same(c, k) for k in kc): gone += 1; continue
        keep[rid] = r
    json.dump({'routes': keep}, open(f'merged/{z}.json.tmp', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    os.replace(f'merged/{z}.json.tmp', f'merged/{z}.json')
print(len(zones), 'zones ;', gone, 'doublons retirés (version officielle ou étape gardée) ;', dup, 'doublons entre jeux officiels')
