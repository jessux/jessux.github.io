# Départ – serveur de collecte des traces

API + PostgreSQL/PostGIS + HTTPS automatique (Caddy).

## Installation sur le VPS
1. Faire pointer un sous-domaine (ex. `traces.exemple.fr`) vers l'IP du VPS (enregistrement DNS A).
2. Ports 80 et 443 ouverts, Docker installé.
3. ```sh
   git clone https://github.com/jessux/jessux.github.io && cd jessux.github.io/depart-serveur
   cp .env.example .env   # renseigner DOMAIN et POSTGRES_PASSWORD
   docker compose up -d --build
   curl https://$DOMAIN/sante   # → {"ok":true}
   ```
4. Dans `depart-test/index.html`, mettre l'adresse dans `TRACES_URL` (ex. `https://traces.exemple.fr/traces`).

## Mise à jour
`git pull && docker compose up -d --build`

## Sauvegarde
`docker compose exec db pg_dump -U depart depart | gzip > depart-$(date +%F).sql.gz`

## Exemple d'exploitation (fréquentation par maille d'environ 100 m, seuil de 10 traces)
```sql
SELECT ST_AsText(ST_SnapToGrid(p.geom, 0.001)) AS maille, sport, count(DISTINCT t.id) AS traces
FROM traces t, LATERAL ST_DumpPoints(ST_Segmentize(t.geom::geography, 50)::geometry) p
GROUP BY 1, 2 HAVING count(DISTINCT t.id) >= 10;
```
Ne jamais exporter de trace individuelle : uniquement des agrégats avec un seuil minimum.
