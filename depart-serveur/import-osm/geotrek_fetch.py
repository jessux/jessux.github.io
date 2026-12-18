"""Parcours des portails Geotrek (parcs, départements) -> gj/gt-<clé>.geojson + sources_geotrek.json, lus ensuite par off_build.py.
Une API ouverte ne vaut pas droit de republier : lic = None tant que le producteur n'a pas donné son accord (ou publié sous licence
ouverte), et off_build.py écarte ces sources. Accord obtenu : mettre ici la licence (clé de LIC dans off_build.py) et relancer.
Usage (dans /opt/depart-off) : python3 geotrek_fetch.py [clé ...]"""
import json, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

# clé : (API, portail, producteur, licence)
PORTAILS = {
    'ahp': ('admin.rando-alpes-haute-provence.fr', 'www.rando-alpes-haute-provence.fr', 'Département des Alpes de Haute-Provence', None),
    'bauges': ('geotrek.parcdesbauges.com', 'rando.parcdesbauges.com', 'Parc naturel régional du Massif des Bauges', None),
    'ecrins': ('geotrek-admin.ecrins-parcnational.fr', 'rando.ecrins-parcnational.fr', 'Parc national des Écrins', None),  # Licence Ouverte sur data.gouv.fr, mais sans raquettes ni gravel
    'forets': ('admin-geotrek.forets-parcnational.fr', 'rando.forets-parcnational.fr', 'Parc national de forêts', None),
    'gard': ('geotrek-aggr.gard.fr', 'rando.gard.fr', 'Département du Gard', None),
    'hautesalpes': ('geotrek-cd05-aggregator.makina-corpus.net', 'www.alpesrando.net', 'Département des Hautes-Alpes', None),  # reprend les Écrins
    'livradois': ('geotrek-agg.parc-livradois-forez.org', 'rando.parc-livradois-forez.org', 'Parc naturel régional Livradois-Forez', None),
    'loireatlantique': ('admin-rando.loire-atlantique.fr', 'rando.loire-atlantique.fr', 'Département de Loire-Atlantique', None),
    'mercantour': ('adminrando.marittimemercantour.eu', 'rando.marittimemercantour.eu', 'Parc national du Mercantour', None),
    'morvan': ('geotrek.parcdumorvan.org', 'rando.parcdumorvan.org', 'Parc naturel régional du Morvan', None),
    'paca': ('admin.cheminsdesparcs.fr', 'www.cheminsdesparcs.fr', 'Parcs naturels régionaux de Provence-Alpes-Côte d\'Azur', None),
    'vanoise': ('adminrando.vanoise.com', 'rando.vanoise.com', 'Parc national de la Vanoise', None),
    'vercors': ('geo.pnr-vercors.fr', 'rando.parc-du-vercors.fr', 'Parc naturel régional du Vercors', None),
    'vosgesnord': ('geotrek.parc-vosges-nord.fr', 'rando.parc-vosges-nord.fr', 'Parc naturel régional des Vosges du Nord', None),
}
FIELDS = 'id,name,practice,ascent,departure,description_teaser,geometry,published'

def get(url, tries=3):
    for i in range(tries):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'depart-route-import/1.0'}), timeout=60))
        except Exception:
            if i == tries - 1: raise
            time.sleep(3 + 5 * i)

def fr(v): return (v.get('fr') if isinstance(v, dict) else v) or ''

def pages(url):
    while url:
        d = get(url); yield from d['results']; url = d.get('next')

def feature(t, prat, portail):
    """Fiche Geotrek -> objet GeoJSON aux noms de champs connus d'off_build.py ; None si non publiée ou sans tracé."""
    g = t.get('geometry') or {}
    pub = t.get('published'); pub = pub.get('fr') if isinstance(pub, dict) else pub
    if not pub or g.get('type') not in ('LineString', 'MultiLineString'): return None
    return {'type': 'Feature', 'geometry': g, 'properties': {
        'name': fr(t.get('name')), 'pratique': prat.get(t.get('practice'), ''), 'denivele_positif': t.get('ascent') or '',
        'depart': fr(t.get('departure')), 'presentation_courte': fr(t.get('description_teaser')), 'url': f"https://{portail}/trek/{t['id']}"}}

def one(k):
    api, portail, org, lic = PORTAILS[k]; base = f'https://{api}/api/v2'
    try:
        prat = {p['id']: fr(p['name']) for p in pages(f'{base}/trek_practice/?language=fr&page_size=100')}
        F = [f for f in (feature(t, prat, portail) for t in pages(f'{base}/trek/?language=fr&page_size=100&fields={FIELDS}')) if f]
    except Exception as e: return k, f'échec, ancien fichier gardé : {str(e)[:100]}'
    out = f'gj/gt-{k}.geojson'
    json.dump({'type': 'FeatureCollection', 'features': F}, open(out + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False); os.replace(out + '.tmp', out)
    return k, f"{len(F)} parcours{'' if lic else ' (licence à obtenir : ignorés par off_build.py)'}"

_t = {'id': 7, 'name': {'fr': 'Le lac'}, 'practice': 2, 'ascent': 120, 'published': {'fr': True}, 'geometry': {'type': 'LineString', 'coordinates': [[6, 45, 1], [6, 46, 1]]}}
assert feature(_t, {2: 'Raquette'}, 'p')['properties']['pratique'] == 'Raquette' and feature(_t, {}, 'p')['properties']['name'] == 'Le lac'
assert feature({**_t, 'published': {'fr': False}}, {}, 'p') is None and feature({**_t, 'geometry': None}, {}, 'p') is None

if __name__ == '__main__':
    os.makedirs('gj', exist_ok=True)
    with ThreadPoolExecutor(7) as ex:  # une seule requête à la fois par portail
        for r in ex.map(one, sys.argv[1:] or PORTAILS): print(*r, flush=True)
    json.dump([{'key': f'gt-{k}', 'sport': 'rando', 'org': org, 'title': f'Portail {portail}', 'license': lic, 'page': f'https://{portail}/'}
               for k, (api, portail, org, lic) in PORTAILS.items()], open('sources_geotrek.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
