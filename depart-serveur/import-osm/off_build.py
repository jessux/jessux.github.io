"""Open data (parcs, départements, collectivités) : gj/<clé>.geojson + sources.json -> off/<lat>_<lon>.json, au format de l'appli.
Chaque parcours garde sa source (producteur, jeu de données, licence) pour l'attribution.
Usage (dans /opt/depart-off) : python3 off_build.py towns.json"""
import json, glob, hashlib, html, math, os, re, sys
from concurrent.futures import ThreadPoolExecutor
from geo import WINTER, hav, length, ordered, trail, dp, thin, gain, alti, locate

towns_p = sys.argv[1] if len(sys.argv) > 1 else 'towns.json'
LIC = {'lov2': 'Licence Ouverte 2.0', 'fr-lo': 'Licence Ouverte', 'odc-odbl': 'ODbL', 'cc-by': 'CC BY'}
MINKM = {'route': 8, 'gravel': 8, 'vtt': 5}
MAXKM = {'route': 150, 'gravel': 150, 'vtt': 120}  # au-delà : plusieurs jours
NAME = ['nom_itineraire', 'nomcyclo', 'nom_itiner', 'nom_circui', 'Nom boucle', 'nom_itin', 'nomoffre', 'name_fr', 'g_nom_iti', 'cpdipr_circuit_nom', 'nom_complet', 'nom_parcours', 'designatio', 'NOM_BOUCLE', 'libelle', 'title',
        'parcours', 'name', 'Name', 'nom', 'NOM', 'Nom', 'NOM_CIRCUI', 'nom_circuit', 'NOM_ITI', 'nom_iti', 'NOM_SENTIE', 'nom_sentier', 'intitule', 'titre']
PRAT = ['pratique', 'practice', 'cpdipr_pratique_circuit', 'g_usage', 'd_type', 'nom_activite', 'vocation', 'nature', 'type_pratique', 'PRATIQUE', 'activite', 'typ']
DESC = ['presentation_courte', 'descriptifsynthetique', 'presentati', 'Descriptif', 'presentation', 'd_descriptionweb', 'descriptif', 'description', 'commentair', 'RESUME', 'resume', 'DESCRIPTIF', 'ambiance']
ELEV = ['denivele_positif', 'deniv_posi', 'Dénivelé', 'deniv_num', 'DENIVELE', 'denivele', 'denivele_parcours', 'slope', 'DENIV_POS']
URL = ['url', 'lien_url', 'lien_web', 'url_fiche', 'site_ot', 'LIEN', 'lien', 'fiche', 'GPX', 'gpx']
DEP = ['depart', 'Départ', 'departure', 'g_pt_dep', 'd_depart', 'depart_libelle', 'parking_depart', 'DEPART', 'depart_arr']
NOT = re.compile(r'[ée]questre|cheval|nautique|cano[ëe]|kayak|ski|snow|nordique|alpinisme|vertical|sublimes routes|[ée]quitation|moto|4x4|quad|accessible pmr seul', re.I)

def field(p, keys):
    for k in keys:
        v = p.get(k)
        if v not in (None, '') and str(v).strip().lower() not in ('non précisé', 'non renseigné', 'null', 'none', '0'): return str(v).strip()
    return ''

def sports_of(prat, default, name):
    t = (prat + ' ' + name).lower()
    if re.search(r'raquette', prat, re.I): return ['raquettes']
    if re.search(r'ski de fond|ski nordique', prat, re.I): return ['skifond']
    if re.search(r'marche nordique', prat, re.I): return ['nordique', 'marche']
    if NOT.search(prat): return None  # « Nordique » seul (Vercors) = ski de randonnée nordique hors piste
    if 'trail' in t: return ['trail', 'course']
    if re.search(r'\bvtt(ae)?\b|v\.t\.t|mountain', t): return ['vtt']
    if re.search(r'gravel', t): return ['gravel', 'route']
    if re.search(r'v[ée]lo|cyclo|cyclable|bicycl', t): return ['route']
    if re.search(r'course|running|urban trail', t): return ['course']
    if re.search(r'p[ée]destre|pied|marche|rando|balade|promenade|walk|hiking', t): return ['rando', 'trail']
    return {'route': ['route'], 'vtt': ['vtt'], 'course': ['course'], 'marche': ['marche', 'rando'], 'rando': ['rando', 'trail'], 'mix': ['rando', 'trail']}[default]

def clean(t):
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t)); return re.sub(r'\s+', ' ', t).strip()

def elev_num(v):
    m = re.search(r'\+\s*(\d+)', v) or re.search(r'(\d+)', v.replace(' ', ''))
    n = int(m.group(1)) if m else 0
    return n if 0 < n < 6000 else 0

assert sports_of('Pédestre', 'mix', 'x') == ['rando', 'trail'] and sports_of('VTT', 'rando', '') == ['vtt'] and sports_of('Equestre', 'rando', '') is None
assert sports_of('Raquette', 'rando', 'Le lac à pied') == ['raquettes'] and sports_of('VTTAE', 'rando', '') == ['vtt'] and sports_of('Gravel', 'rando', '')[0] == 'gravel'
assert all(sports_of(p, 'rando', 'x') is None for p in ('Nordique', 'Snow trail', 'Alpinisme', 'Ski alpin', 'Équitation'))
assert elev_num('-3720m +3719m (0.0)') == 3719 and elev_num('450 m') == 450 and elev_num('') == 0

S = json.load(open('sources.json', encoding='utf-8'))
if os.path.exists('sources_geotrek.json'): S += json.load(open('sources_geotrek.json', encoding='utf-8'))  # geotrek_fetch.py
for s in S:
    if s['license'] not in LIC: print(s['key'], 'ignoré : licence à obtenir auprès de', s['org'])
S = [s for s in S if s['license'] in LIC]
prev = {}
cache = json.load(open('alti.json')) if os.path.exists('alti.json') else {}  # D+ IGN déjà calculés, sauvés au fil de l'eau
for f in glob.glob('off/*.json'):
    prev.update(json.load(open(f, encoding='utf-8'))['routes'])  # reprise : D+ déjà calculé
res, todo, skip = {}, [], {}
def no(why): skip[why] = skip.get(why, 0) + 1
for s in S:
    f = f"gj/{s['key']}.geojson"
    if not os.path.exists(f): continue
    raw = open(f, 'rb').read()
    try: F = json.loads(raw.decode('utf-8'))['features']
    except UnicodeDecodeError: F = json.loads(raw.decode('latin-1'))['features']  # quelques jeux en Latin-1
    except Exception: continue
    n0 = len(res)
    if s.get('group'):  # réseau de tronçons : un parcours = les tronçons qui portent le même nom de circuit
        grp = {}
        for ft in F:
            p, g = ft.get('properties') or {}, ft.get('geometry') or {}
            k = str(p.get(s['group']) or '').strip()
            if not k or g.get('type') not in ('LineString', 'MultiLineString'): continue
            parts = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
            if k in grp: grp[k]['geometry']['coordinates'] += parts
            else: grp[k] = {'properties': p, 'geometry': {'type': 'MultiLineString', 'coordinates': list(parts)}}
        F = list(grp.values())
    for ft in F:
        p, g = ft.get('properties') or {}, ft.get('geometry') or {}
        if g.get('type') not in ('LineString', 'MultiLineString'): no('pas une ligne'); continue
        name = field(p, NAME)
        name = re.sub(r'\.(gpx|kml)$', '', name).replace('_', ' ').strip()
        if not name or re.fullmatch(r'[\d\W]+', name): no('sans nom'); continue
        zone = field(p, ['ZONE_GEO', 'secteur', 'zone'])
        if len(name) <= 6 and zone: name = f'{name} · {zone}'  # code de boucle seul (« GE13 ») : on ajoute le secteur
        if re.search(r'non ouvert|ferm[ée]|abandonn|en projet', field(p, ['ETAT', 'etat', 'statut', 'valide'])): no('fermé ou en projet'); continue
        sp = sports_of(field(p, PRAT), s['sport'], name)
        if not sp: no('pas à pied ni à vélo'); continue
        segs = [[[c[1], c[0]] for c in part] for part in (g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']])]
        line, jump = ordered(segs)
        total = sum(length(x) for x in segs if len(x) > 1)
        if not line or jump > 0.03 * length(line): line, total = trail(segs)
        km = length(line) if line else 0
        if not line or km < MINKM.get(sp[0], 1): no('trop court'); continue
        if km < 0.85 * total: no('tracé en morceaux'); continue
        if km > MAXKM.get(sp[0], 50): no('plusieurs jours'); continue
        if sp[0] == 'rando' and km <= 12: sp = sp + ['marche']
        pts = thin(dp(line, 8e-5), 400)
        cell = f'{math.floor(line[0][0])}_{math.floor(line[0][1])}'
        rid = f"off_{cell}_{s['key']}_{hashlib.sha1((name + '%.4f%.4f' % tuple(line[0])).encode()).hexdigest()[:8]}"
        if rid in res: no('doublon dans le jeu'); continue
        elev = elev_num(field(p, ELEV)); ign = not elev
        if ign: elev = cache.get(rid) or (prev.get(rid) or {}).get('elev') or 0
        if ign and not elev: todo.append((rid, thin(line, 600)))
        url, desc, dep = field(p, URL), clean(field(p, DESC)), clean(field(p, DEP))
        org = s['org'] or clean(field(p, ['producteur', 'structure', 'referent'])) or 'Collectivité'
        bits = [desc[:1000] + ('…' if len(desc) > 1000 else '')]
        if dep and dep.lower() not in desc.lower(): bits.append(f'Départ : {dep}.')
        if url.startswith('http'): bits.append(f'Fiche : {url}')
        if sp[0] in ('raquettes', 'skifond'): bits.append(WINTER)
        bits.append(f"Source : {org}, « {s['title']} » ({LIC[s['license']]}). Vérifiez le balisage sur place.")
        res[rid] = {'name': name[:120], 'sport': sp[0], 'sports': sp, 'track': ';'.join(f'{q[0]:.5f},{q[1]:.5f}' for q in pts),
                    'distance': round(km, 1), 'elev': elev, 'notes': ' '.join(b for b in bits if b), 'waypoints': [],
                    'loop': hav(line[0], line[-1]) < 0.3, 'estimated': False, 'off': None, **locate(*line[0], towns_p),
                    'proposedBy': '', 'createdBy': 'officiel', 'createdAt': 1, 'updatedAt': 1,
                    'src': {'n': org, 't': s['title'], 'l': LIC[s['license']], 'u': s.get('page') or f"https://www.data.gouv.fr/datasets/{s['id']}/", 'ign': ign}}
    print(s['key'], len(res) - n0, 'parcours', '|', s['title'][:70], flush=True)

def elev_of(job):
    try: z = alti(job[1], 4, 15)
    except SystemExit: return job[0], 0  # ponytail: tracé qui bloque l'IGN = D+ inconnu, retenté au prochain build
    return job[0], (gain(z) if z else 0) or 1
print(len(todo), 'D+ à demander à l\'IGN', flush=True)
with ThreadPoolExecutor(2) as ex:  # IGN répond 429 au-delà
    for i, (rid, e) in enumerate(ex.map(elev_of, todo), 1):
        res[rid]['elev'] = e
        if e: cache[rid] = e
        if i % 100 == 0 or i == len(todo):
            json.dump(cache, open('alti.json', 'w')); print('IGN', i, '/', len(todo), flush=True)
from osm_trail import trail_first
for r in res.values(): trail_first(r)
cells = {}
for rid, r in res.items(): cells.setdefault(rid.split('_')[1] + '_' + rid.split('_')[2], {})[rid] = r
os.makedirs('off', exist_ok=True)
for f in glob.glob('off/*.json'): os.remove(f)
for c, R in cells.items(): json.dump({'routes': R}, open(f'off/{c}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(res), 'parcours dans', len(cells), 'zones ; écartés :', skip)
