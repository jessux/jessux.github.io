"""raw_<zone>.json (Overpass) -> depart-test/osm/<zone>.json : parcours au format de l'appli.
Usage : osm_build.py raw.json towns.json out.json S W N E"""
import json, math, re, sys, time, urllib.request, urllib.error, urllib.parse
import geo
from geo import hav, length, stitch, trail, ordered, dp, thin, gain, alti

raw, towns_p, out = sys.argv[1:4]
S, W, N, E = map(float, sys.argv[4:8])
SPORTS = {'hiking': ['rando', 'trail'], 'foot': ['marche', 'rando'], 'walking': ['marche', 'rando'], 'running': ['course'],
          'fitness_trail': ['course', 'marche'], 'bicycle': ['route'], 'mtb': ['vtt']}
MINKM = {'route': 8, 'vtt': 5}  # en dessous : bout de piste cyclable urbaine, pas une sortie
MAXKM = {'route': 150, 'vtt': 120}  # au-delà : itinéraire de plusieurs jours (GR, véloroute nationale), pas un parcours

CELL = __import__('os').path.basename(out).rsplit('.', 1)[0]  # osm/43_3.json -> 43_3
def locate(la, lo): return geo.locate(la, lo, towns_p)

try: prev = json.load(open(out, encoding='utf-8'))['routes']  # reprise : on garde le D+ déjà calculé
except Exception: prev = {}
res, skip, todo = {}, {}, []
for el in json.load(open(raw, encoding='utf-8'))['elements']:
    t = el['tags']; name = (t.get('name') or t.get('ref') or '').strip()
    why = None
    if not name: why = 'sans nom'
    elif t.get('state') in ('proposed', 'disused') or re.search(r'projet|étude|future|proposée|intention', name, re.I): why = 'en projet'
    elif name.startswith('Véloligne'): why = 'réseau vélo urbain'  # ponytail: Montpellier ; filtrer network=lcn + nom générique si d'autres villes ont l'équivalent
    if why: skip[why] = skip.get(why, 0) + 1; continue
    segs = [[[g['lat'], g['lon']] for g in m['geometry']] for m in el.get('members', [])
            if m['type'] == 'way' and m.get('geometry') and m.get('role', '') in ('', 'forward', 'backward', 'main')]
    total = sum(length(x) for x in segs if len(x) > 1)
    if 0.85 * total > MAXKM.get(SPORTS[t['route']][0], 50): skip['plusieurs jours'] = skip.get('plusieurs jours', 0) + 1; continue
    line, jump = ordered(segs)
    if not line or jump > 0.03 * length(line): line, total = trail(segs)  # ordre OSM inutilisable : plus long trajet continu
    km = length(line) if line else 0
    sports = SPORTS[t['route']]
    if not line or km < MINKM.get(sports[0], 1.5): why = 'trop court'
    elif km < 0.85 * total: why = 'tracé en morceaux'
    elif km > MAXKM.get(sports[0], 50): why = 'plusieurs jours'
    elif not (S <= line[0][0] <= N and W <= line[0][1] <= E): why = 'départ hors zone'
    if why: skip[why] = skip.get(why, 0) + 1; continue
    loop = hav(line[0], line[-1]) < 0.3 or t.get('roundtrip') == 'yes'
    if t['route'] in ('hiking', 'foot', 'walking') and km <= 12 and 'marche' not in sports: sports = sports + ['marche']
    pts = thin(dp(line, 8e-5), 400)
    rid = f'osm_{CELL}_{el["id"]}'
    elev = (prev.get(rid) or {}).get('elev') or 0
    if not elev and str(t.get('ascent', '')).isdigit(): elev = int(t['ascent'])
    if not elev: todo.append((rid, thin(line, 600)))
    ref = t.get('ref', '')
    title = f'{ref} · {name}' if re.match(r'(GRP?|PR|EV|V)\s?\d', ref) and ref not in name else name  # « GR 74 · … », pas « PR · » ni « 3005 · »
    bits = [t.get('description', '').strip()]
    if t.get('from') and t.get('to'): bits.append(f"De {t['from']} à {t['to']}.")
    bits.append(f"Itinéraire balisé{' ' + ref if ref else ''}{' (' + t['operator'] + ')' if t.get('operator') else ''}. "
                f"Tracé issu d'OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL) : openstreetmap.org/relation/{el['id']}. Vérifiez le balisage sur place.")
    res[rid] = {'name': title[:120], 'sport': sports[0], 'sports': sports, 'track': ';'.join(f'{p[0]:.5f},{p[1]:.5f}' for p in pts),
                'distance': round(km, 1), 'elev': elev, 'notes': ' '.join(b for b in bits if b)[:1500], 'waypoints': [], 'loop': loop,
                'estimated': False, 'off': None, **locate(*line[0]), 'proposedBy': '', 'createdBy': 'osm', 'createdAt': 1, 'updatedAt': 1}
def elev_of(job):
    z = alti(job[1]); return job[0], (gain(z) if z else 0) or 1
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(2) as ex:  # IGN répond 429 au-delà
    for rid, e in ex.map(elev_of, todo): res[rid]['elev'] = e
from osm_trail import trail_first
for r in res.values(): trail_first(r)  # sentier technique (fort dénivelé) : trail en activité principale
json.dump({'routes': res}, open(out + '.tmp', 'w', encoding='utf-8', newline=''), ensure_ascii=False, separators=(',', ':'))
__import__('os').replace(out + '.tmp', out)  # jamais de fichier à moitié écrit pour la synchro
print(len(res), 'parcours ;', 'écartés :', skip)
