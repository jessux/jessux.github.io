#!/bin/bash
# Télécharge chaque jeu de données ouvert (sources.json) et le convertit en GeoJSON WGS84 : gj/<clé>.geojson
cd /opt/depart-off && mkdir -p raw gj
python3 -c "import json;[print(s['key'],s['url']) for s in json.load(open('sources.json'))]" | while read k u; do
  [ -s gj/$k.geojson ] && continue
  d=raw/$k; rm -rf $d; mkdir -p $d
  curl -sfL -m 600 -A "depart-route-import/1.0" "$u" -o $d/file || { echo "$k téléchargement en échec"; continue; }
  case "$(head -c 16 $d/file | od -An -c | tr -d ' \n')" in   # type d'après les premiers octets
    PK*) (cd $d && unzip -qo file && rm file) ;;
    SQLite*) mv $d/file $d/file.gpkg ;;
    *) if head -c 2000 $d/file | grep -q "<gpx"; then mv $d/file $d/file.gpx
       elif head -c 2000 $d/file | grep -q "<kml"; then mv $d/file $d/file.kml
       else mv $d/file $d/file.geojson; fi ;;
  esac
  src=$(find $d \( -iname "*.gpkg" -o -iname "*.shp" -o -iname "*.geojson" -o -iname "*.gpx" -o -iname "*.kml" -o -iname "*.json" \) | head -1)
  [ -z "$src" ] && { echo "$k aucun fichier géographique"; continue; }
  lay=""
  case "$src" in
    *.gpx) lay="tracks" ;;
    *.gpkg) lay=$(ogrinfo -q "$src" | grep -i "line" | head -1 | sed -E 's/^[0-9]+: ([^ ]+).*/\1/') ;;  # la couche de lignes, pas la signalétique
  esac
  ogr2ogr -q -f GeoJSON -t_srs EPSG:4326 -nlt PROMOTE_TO_MULTI gj/$k.geojson "$src" $lay 2> raw/$k.err || echo "$k conversion en échec : $(head -c 150 raw/$k.err)"
done
echo fini
