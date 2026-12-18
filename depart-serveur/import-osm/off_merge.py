"""Fusionne, par zone, les parcours OSM (/opt/depart-osm/out), officiels (off/) et étapes de véloroutes (/opt/depart-velo/out) -> merged/<zone>.json.
Un même itinéraire présent deux fois : on garde la version officielle (fiche plus riche), puis l'étape de véloroute, puis le parcours OSM ;
entre deux jeux officiels, le premier.
On ne compare qu'entre activités de même famille : une piste de ski de fond sur un chemin de rando n'est pas un doublon.
Usage (dans /opt/depart-off) : python3 off_merge.py /opt/depart-osm/out /opt/depart-velo/out [/opt/depart-hiver/out]"""
import glob, json, os, sys
from geo import cells, same

osm_dir = sys.argv[1] if len(sys.argv) > 1 else '/opt/depart-osm/out'
velo_dir = sys.argv[2] if len(sys.argv) > 2 else '/opt/depart-velo/out'
hiver_dir = sys.argv[3] if len(sys.argv) > 3 else '/opt/depart-hiver/out'  # osm_hiver.py
fam = lambda r: r['sport'] if r['sport'] in ('skifond', 'raquettes', 'gravel') else ''
zones = {os.path.basename(f)[:-5] for d in (osm_dir, 'off', velo_dir, hiver_dir) for f in glob.glob(f'{d}/*_*.json')}
os.makedirs('merged', exist_ok=True)
gone = dup = 0
for z in sorted(zones):
    load = lambda f: json.load(open(f, encoding='utf-8'))['routes'] if os.path.exists(f) else {}
    O, F, V = load(f'{osm_dir}/{z}.json'), load(f'off/{z}.json'), load(f'{velo_dir}/{z}.json')
    O.update(load(f'{hiver_dir}/{z}.json'))  # même identifiant : la version gravel remplace celle rangée en vélo de route
    keep, kc = {}, {}
    for rid in sorted(F, key=lambda r: r.split('_')[3]):  # ordre des sources : les premiers jeux gagnent
        c = cells(F[rid]['track']); kf = kc.setdefault(fam(F[rid]), [])
        if any(same(c, k) for k in kf): dup += 1; continue
        keep[rid] = F[rid]; kf.append(c)
    for rid, r in V.items():
        c = cells(r['track']); kf = kc.setdefault(fam(r), [])
        if any(same(c, k) for k in kf): gone += 1; continue
        keep[rid] = r; kf.append(c)
    for rid, r in O.items():
        c = cells(r['track']); kf = kc.setdefault(fam(r), [])
        if any(same(c, k) for k in kf): gone += 1; continue
        keep[rid] = r
    json.dump({'routes': keep}, open(f'merged/{z}.json.tmp', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    os.replace(f'merged/{z}.json.tmp', f'merged/{z}.json')
print(len(zones), 'zones ;', gone, 'doublons retirés (version officielle ou étape gardée) ;', dup, 'doublons entre jeux officiels')
