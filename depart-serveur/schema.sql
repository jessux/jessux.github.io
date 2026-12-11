-- Traces anonymes : ni identifiant d'utilisateur, ni début/fin exacts (coupés côté appli).
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE IF NOT EXISTS traces (
  id         bigserial PRIMARY KEY,
  sport      text        NOT NULL,
  heure      timestamptz NOT NULL,          -- arrondie à l'heure
  km         real        NOT NULL,
  duree_s    integer     NOT NULL,
  geom       geometry(LineString, 4326) NOT NULL,
  recu_le    date        NOT NULL DEFAULT current_date
);
CREATE INDEX IF NOT EXISTS traces_geom ON traces USING gist (geom);
