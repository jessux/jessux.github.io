# Licence des fichiers de ce dossier

Les fichiers `*.json` de ce dossier (parcours « OpenStreetMap » de l'application Départ) sont une base de données
dérivée d'OpenStreetMap.

**© les contributeurs d'OpenStreetMap** — https://www.openstreetmap.org/copyright

Ces fichiers sont mis à disposition sous la licence **Open Database License (ODbL) 1.0** :
https://opendatacommons.org/licenses/odbl/1-0/

Vous pouvez les copier, les distribuer, les adapter et les utiliser, y compris commercialement, à condition de
citer OpenStreetMap et ses contributeurs et, si vous publiez une base de données adaptée, de la partager sous la
même licence.

Ce que Départ a ajouté aux données d'origine :

- l'assemblage des tronçons de chaque itinéraire en un seul tracé simplifié, la distance et la commune de départ ;
- le dénivelé positif (`elev`), calculé à partir des altitudes de l'**IGN** (RGE ALTI®, service altimétrique de la
  Géoplateforme), sous **Licence Ouverte Etalab 2.0** : https://www.etalab.gouv.fr/licence-ouverte-open-licence/ ;
- le nom de la commune la plus proche, issu de **GeoNames** (CC BY 4.0) : https://www.geonames.org/.

Les scripts qui produisent ces fichiers sont dans `depart-serveur/import-osm/`.
