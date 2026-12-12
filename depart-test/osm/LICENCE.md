# Licence des fichiers de ce dossier

Les fichiers `*.json` de ce dossier (parcours de l'application Départ) sont une base de données dérivée
d'OpenStreetMap, complétée par des itinéraires officiels publiés en open data (liste plus bas). Les étapes des
véloroutes (EuroVelo, véloroutes nationales et régionales) sont découpées dans les relations OpenStreetMap.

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

## Itinéraires officiels (open data)

Les parcours marqués « officiel » (`createdBy: "officiel"`) viennent des jeux de données ci-dessous, publiés sur
data.gouv.fr sous Licence Ouverte (Etalab) ou ODbL. Chaque parcours garde sa source dans son champ `src`, et
l'application l'affiche. Départ en a simplifié le tracé, calculé la distance et le dénivelé (IGN), et retiré les
doublons avec OpenStreetMap. Les jeux sous ODbL restent sous ODbL, comme le reste de ces fichiers.

- Département des Alpes de Haute-Provence : « Plan Départemental des Itinéraires de Promenade et de Randonnée des Alpes de Haute Provence » (Licence Ouverte 2.0, 2270 parcours) : https://www.data.gouv.fr/datasets/66fa99e733b5afe2d5679c5c/
- Madada : « Plan départemental des itinéraires de promenades et de randonnées du département de l'Allier » (Licence Ouverte 2.0, 2062 parcours) : https://www.data.gouv.fr/datasets/5e7c81b607fe99377c06d0a4/
- Conseil départemental de la Dordogne : « Boucles de randonnée inscrites au Plan Départemental des Itinéraires de Petite Randonnée du Département de la Dordogne  » (Licence Ouverte 2.0, 821 parcours) : https://www.data.gouv.fr/datasets/62ac8931c76809b8f9f93798/
- Madada : « Plan départemental des itinéraires de promenades et de randonnées du département du Pas-de-Calais » (Licence Ouverte, 634 parcours) : https://www.data.gouv.fr/datasets/616d8beeb2c0d299aa11e606/
- Département de l'Ain : « PDIPR itineraire » (Licence Ouverte 2.0, 467 parcours) : https://www.data.gouv.fr/datasets/66fb3ba6a4e405027d436d8c/
- Clermont Auvergne Métropole : « Les circuits inscrits au Plan Départemental des Itinéraires de Promenade et de Randonnée - Puy-de-Dôme (spatial) - Ville de Clermont-Ferrand » (Licence Ouverte 2.0, 429 parcours) : https://www.data.gouv.fr/datasets/6a46fe2f5417274350b55a20/
- Département du Doubs : « Itinéraires de randonnée » (ODbL, 429 parcours) : https://www.data.gouv.fr/datasets/667a094466049add63c4be0e/
- Parc national des Cévennes : « Itinéraires de randonnée du Parc national des Cévennes » (Licence Ouverte, 428 parcours) : https://www.data.gouv.fr/datasets/610bf2a1d6fecd30e6cdfdb9/
- Département de Maine-et-Loire : « Circuits d'itinérance touristique en Maine-et-Loire » (Licence Ouverte 2.0, 371 parcours) : https://www.data.gouv.fr/datasets/5e33f2f6dee7e7710df5c8ef/
- Département de Loire-Atlantique : « Plan départemental des itinéraires de promenade et de randonnée (PDIPR) en Loire-Atlantique » (Licence Ouverte 2.0, 237 parcours) : https://www.data.gouv.fr/datasets/5ff3e487a6e290535b5d201e/
- Parc national des Écrins : « Randonnées du Parc national des Écrins » (Licence Ouverte 2.0, 168 parcours) : https://www.data.gouv.fr/datasets/5bf88cf28b4c4151e7a136d2/
- Région Centre-Val de Loire : « Cyclotourisme - Boucles cyclo » (Licence Ouverte 2.0, 142 parcours) : https://www.data.gouv.fr/datasets/5c4aea8906e3e725ac1b2dd3/
- Conseil départemental de la Haute-Garonne - Haute-Garonne Open Data : « Plan départemental des itinéraires de promenade et de randonnée (PDIPR) » (Licence Ouverte 2.0, 103 parcours) : https://www.data.gouv.fr/datasets/627dd852bcea1b008a902161/
- Lannion-Trégor Communauté : « Itinéraires de randonnée pédestre de Lannion-Trégor Communauté » (Licence Ouverte 2.0, 100 parcours) : https://www.data.gouv.fr/datasets/67b4b3c4539be6f4e220099c/
- Collectivité : « Chemins de randonnées - CA Grand Châtellerault » (Licence Ouverte 2.0, 93 parcours) : https://www.data.gouv.fr/datasets/6936f41bee3c013313ed0666/
- Département des Alpes de Haute-Provence : « Parcours de randonnée du Plan Départemental des Itinéraires de Promenade et de Randonnée » (Licence Ouverte 2.0, 80 parcours) : https://www.data.gouv.fr/datasets/66fa9a0033b5afe2d5679c7e/
- Communauté d'Agglomération Saint-Lô Agglo : « Circuits de randonnées - Direction du Développement économique et de la Promotion du territoire, Saint-Lô Agglo / Attitude Manche - 2023 » (Licence Ouverte 2.0, 62 parcours) : https://www.data.gouv.fr/datasets/64f6705524becd3ebaae9bff/
- DDTM Pas-de-Calais : « Itinéraires Cyclotouristiques en Pas-de-Calais » (Licence Ouverte 2.0, 61 parcours) : https://www.data.gouv.fr/datasets/67377ff41018607db6c40c4c/
- Département du Gard : « PDIPR - chemin de petite randonnée (PR) » (Licence Ouverte 2.0, 58 parcours) : https://www.data.gouv.fr/datasets/602effc57a4806b0f07ce5b6/
- Grand Avignon : « Itinéraires de découverte du Grand Avignon » (Licence Ouverte 2.0, 52 parcours) : https://www.data.gouv.fr/datasets/6681f1b0308599523b36b501/
- CapAtlantique La Baule-Guérande Agglo : « Circuits de randonnées pour le territoire de Cap Atlantique » (Licence Ouverte 2.0, 52 parcours) : https://www.data.gouv.fr/datasets/5cb490e69ce2e718e0bc8896/
- Métropole de Lyon : « Boucles communales de randonnée de la Métropole de Lyon » (Licence Ouverte 2.0, 51 parcours) : https://www.data.gouv.fr/datasets/6836369a81e855e997d74935/
- Tours Métropole Val de Loire : « Tracés des circuits Randonnées pédestres - Tours Métropole » (Licence Ouverte 2.0, 35 parcours) : https://www.data.gouv.fr/datasets/5f23618789b0d6ca01d05ffd/
- Département de l'Hérault : « Boucles cyclotouristiques de l’Hérault » (Licence Ouverte 2.0, 31 parcours) : https://www.data.gouv.fr/datasets/5ef33f27b905fdd2594fc1c3/
- Communauté d'Agglomération du Grand Cahors : « LES CHEMINS DE PETITES RANDONNEES DU TERRITOIRE DU GRAND CAHORS (FORMAT SHP) » (Licence Ouverte, 30 parcours) : https://www.data.gouv.fr/datasets/58a1847888ee385ead9b81a4/
- Mulhouse Alsace Agglomération : « Les circuits de randonnées pédestres sur le territoire de m2A » (Licence Ouverte 2.0, 27 parcours) : https://www.data.gouv.fr/datasets/60a84a15ebaae75d8e7a1e4b/
- Conseil départemental d'Eure-et-Loir : « Circuits de randonnée à vélo en Eure-et-Loir » (Licence Ouverte 2.0, 26 parcours) : https://www.data.gouv.fr/datasets/62c3fb37cfd111e77c538363/
- Clermont Auvergne Métropole : « 21 Circuits de randonnée « la Métro en balade » » (Licence Ouverte 2.0, 21 parcours) : https://www.data.gouv.fr/datasets/6397c0fa13052a0a79c8cd21/
- Collectivité : « Boucles cyclotouristes - CA Grand Châtellerault » (Licence Ouverte 2.0, 20 parcours) : https://www.data.gouv.fr/datasets/6936f761134f97116e794f56/
- Département des Alpes de Haute-Provence : « Boucles cyclo des Alpes de Haute-Provence » (Licence Ouverte 2.0, 18 parcours) : https://www.data.gouv.fr/datasets/66fa9a1f33b5afe2d5679ca9/
- Communauté d'agglomération du Val de Fensch : « Sentiers de randonnée » (ODbL, 18 parcours) : https://www.data.gouv.fr/datasets/62cd8bfe2d30462cbcb9ee58/
- Métropole Nice Côte d'Azur : « Cartographie des sentiers VTT des communes de la Métropole  » (Licence Ouverte 2.0, 17 parcours) : https://www.data.gouv.fr/datasets/59aea7e6a3a72917daf3fc84/
- Saint-Nazaire agglo - La CARENE : « Circuits de randonnées sur le territoire de Saint-Nazaire Agglo » (Licence Ouverte 2.0, 17 parcours) : https://www.data.gouv.fr/datasets/66fb3be2370262b757436db2/
- Communauté d'Agglomération Ventoux Comtat Venaissin : « Circuits vélo de la Communauté d'agglomération Ventoux Comtat Venaissin » (Licence Ouverte 2.0, 16 parcours) : https://www.data.gouv.fr/datasets/5d11dd2d06e3e7211dc89a55/
- Département du Gard : « Plan Départemental des Itinéraires de Promenades et de Randonnées - PDIPR - chemin de grande randonnée (GR) » (Licence Ouverte 2.0, 15 parcours) : https://www.data.gouv.fr/datasets/602effc52cdee5deab7ce5b8/
- Parc national de Port-Cros : « Itinéraires pédestres du Parc national de Port-Cros » (Licence Ouverte 2.0, 14 parcours) : https://www.data.gouv.fr/datasets/689d9232041749f3afbd1e04/
- Clermont Auvergne Métropole : « Liste des randonnées de l’Escapad’ » (Licence Ouverte 2.0, 14 parcours) : https://www.data.gouv.fr/datasets/69e2cb2eb6c8f312caa21d46/
- Département du Doubs : « Itinéraires cyclables » (ODbL, 13 parcours) : https://www.data.gouv.fr/datasets/6a026d87d782645ac12c49d0/
- CapAtlantique La Baule-Guérande Agglo : « Circuits vélo pour le territoire de Cap Atlantique » (Licence Ouverte 2.0, 11 parcours) : https://www.data.gouv.fr/datasets/5deee1059ce2e74b8db62c09/
- Communauté de Communes du Pays d'Orange en Provence : « Vélotourisme : Boucles locales - CCPOP » (Licence Ouverte 2.0, 10 parcours) : https://www.data.gouv.fr/datasets/67e343bcefc54deb6b388bc3/
- Communauté d'Agglomération Lunel Agglo : « Circuits vtt » (Licence Ouverte 2.0, 9 parcours) : https://www.data.gouv.fr/datasets/610d5317e07f1d7e5193323d/
- Communauté de Communes du Pays d'Orange en Provence : « Circuits pédestres - CCPOP » (Licence Ouverte 2.0, 9 parcours) : https://www.data.gouv.fr/datasets/67e343daefc54deb6b388be3/
- Département du Gers : « Itinéraires de cyclotourisme du Gers » (Licence Ouverte 2.0, 8 parcours) : https://www.data.gouv.fr/datasets/5d26ec959ce2e73529f50c5c/
- Clermont Auvergne Métropole : « Randonnées Ceyrando - Ville de Ceyrat » (Licence Ouverte 2.0, 8 parcours) : https://www.data.gouv.fr/datasets/6397c0f71ab5b84650a18343/
- Toulouse métropole : « Itinéraires des balades sur Toulouse Métropole » (Licence Ouverte 2.0, 6 parcours) : https://www.data.gouv.fr/datasets/66516543bf9d1e79a16740f0/
- Département du Gard : « PDIPR - chemin de grande randonnée de pays (GRP) » (Licence Ouverte 2.0, 4 parcours) : https://www.data.gouv.fr/datasets/602effc5cd5437e8ec7ce5a9/
- Parc national de Port-Cros : « Itinéraires vélo du Parc national de Port-Cros » (Licence Ouverte 2.0, 3 parcours) : https://www.data.gouv.fr/datasets/6aba3ca57d893e3869d17f62/
- Mairie de Cannes : « Parcours sportifs - Cannes Urban Trail » (Licence Ouverte 2.0, 3 parcours) : https://www.data.gouv.fr/datasets/61fa5656ce0716ca51952885/
- Communauté d'Agglomération du Grand Cahors : « LES CHEMINS DE GRANDES RANDONNEES DU DEPARTEMENT DU LOT (FORMAT SHP) » (Licence Ouverte, 3 parcours) : https://www.data.gouv.fr/datasets/58a1814088ee385d0d9b81a4/
- Conseil départemental de l'Isère : « PDESI - VTT » (Licence Ouverte 2.0, 3 parcours) : https://www.data.gouv.fr/datasets/68779dd3d0dfa38e7a74db0e/
- Département du Loiret : « Cyclotourisme - Les boucles cyclotouristiques - Département du Loiret » (Licence Ouverte 2.0, 3 parcours) : https://www.data.gouv.fr/datasets/61a5158eb894fbbbfc4ed79c/
- Conseil départemental d'Eure-et-Loir : « Circuits de randonnée VTT en Eure-et-Loir » (Licence Ouverte 2.0, 3 parcours) : https://www.data.gouv.fr/datasets/62c3fb378a8cf773dda1f848/
- Mairie de Cannes : « Parcours sportifs - Vélo » (Licence Ouverte 2.0, 2 parcours) : https://www.data.gouv.fr/datasets/61fa5656695f15efbe952885/

Les scripts qui produisent ces fichiers sont dans `depart-serveur/import-osm/` (`osm_*.py`, `off_*.py`, `velo_build.py`).
