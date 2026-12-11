"""Import OSM de toute la France, case de 1° par case de 1° (reprend là où il s'est arrêté).
Usage : python3 osm_france.py <dossier de sortie>   (towns.json, osm_fetch.py, osm_build.py à côté)"""
import json, math, os, subprocess, sys, time

D = os.path.dirname(os.path.abspath(__file__)); out_dir = sys.argv[1]; raw_dir = os.path.join(D, 'raw')
os.makedirs(out_dir, exist_ok=True); os.makedirs(raw_dir, exist_ok=True)
towns = os.path.join(D, 'towns.json')
cells = sorted({(math.floor(t[3]), math.floor(t[4])) for t in json.load(open(towns, encoding='utf-8')) if t[5] == 'FR'})
print(len(cells), 'cases', flush=True)
for la, lo in cells:
    name = f'{la}_{lo}'; out = os.path.join(out_dir, name + '.json'); raw = os.path.join(raw_dir, name + '.json')
    bb = [str(x) for x in (la, lo, la + 1, lo + 1)]
    if os.path.exists(out): continue
    if not os.path.exists(raw):
        for i in range(6):
            if subprocess.run([sys.executable, os.path.join(D, 'osm_fetch.py'), name, *bb, raw]).returncode == 0: break
            print(name, 'Overpass en échec, pause', 120 * (i + 1), 's', flush=True); time.sleep(120 * (i + 1))
        else: print(name, 'abandon', flush=True); continue
        time.sleep(10)  # politesse envers Overpass
    t0 = time.time()
    if subprocess.run([sys.executable, os.path.join(D, 'osm_build.py'), raw, towns, out, *bb]).returncode == 0:
        os.remove(raw); print(name, f'construit en {time.time() - t0:.0f} s', flush=True)
    else: print(name, 'construction en échec', flush=True)
print('fini', flush=True)
