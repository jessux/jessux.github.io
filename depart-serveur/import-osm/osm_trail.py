"""Trail en activité principale pour les sentiers techniques. Utilisé par osm_build.py ;
lancé seul, l'applique aux zones déjà construites : python3 osm_trail.py <dossier des zones>"""
import glob, json, os, sys

# ponytail: « technique » estimé par le dénivelé (l'import ne garde pas sac_scale/trail_visibility des ways) ;
# récupérer ces tags dans osm_fetch.py si le critère se révèle trop grossier
def technical(r): return r['distance'] > 0 and r['elev'] >= 300 and r['elev'] / r['distance'] >= 70

def trail_first(r):
    """Met 'trail' en tête des activités d'une rando technique ; renvoie True si le parcours a changé."""
    if r['sports'][0] == 'trail' or not ('rando' in r['sports'] or 'trail' in r['sports']) or not technical(r): return False
    r['sports'] = ['trail'] + [s for s in r['sports'] if s != 'trail']; r['sport'] = 'trail'; return True

assert trail_first(t := {'sport': 'rando', 'sports': ['rando', 'trail', 'marche'], 'distance': 10, 'elev': 800}) and t['sports'] == ['trail', 'rando', 'marche']
assert not trail_first({'sport': 'rando', 'sports': ['rando', 'trail'], 'distance': 10, 'elev': 400})  # 40 m/km : pas technique
assert not trail_first({'sport': 'vtt', 'sports': ['vtt'], 'distance': 10, 'elev': 900})

if __name__ == '__main__':
    n = 0
    for f in sorted(glob.glob(os.path.join(sys.argv[1], '*_*.json'))):
        d = json.load(open(f, encoding='utf-8')); k = sum(trail_first(r) for r in d['routes'].values())
        if k:
            json.dump(d, open(f + '.tmp', 'w', encoding='utf-8', newline=''), ensure_ascii=False, separators=(',', ':')); os.replace(f + '.tmp', f); n += k
    print(n, 'parcours passés en trail')
