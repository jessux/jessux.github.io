"""Résumé de chaque gj/<clé>.geojson : nb d'objets, géométries, champs et un exemple de valeurs."""
import json, glob, os, collections
S = {s['key']: s for s in json.load(open('sources.json', encoding='utf-8'))}
for f in sorted(glob.glob('gj/*.geojson')):
    k = os.path.basename(f)[:-8]
    try: F = json.load(open(f, encoding='utf-8'))['features']
    except Exception as e: print(k, 'illisible', e); continue
    g = collections.Counter((x.get('geometry') or {}).get('type') for x in F)
    props = F[0]['properties'] if F else {}
    ex = {a: str(b)[:40] for a, b in props.items() if b not in (None, '')}
    print(f"## {k} {S[k]['sport']} | {S[k]['org'][:30]} | {S[k]['title'][:60]} | {len(F)} objets {dict(g)}")
    print('   ', json.dumps(ex, ensure_ascii=False)[:900])
