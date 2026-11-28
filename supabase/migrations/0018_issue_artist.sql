-- The main artist per issue for the detail, from the same Metron issue credits as the writer.
-- artist_synced_at is separate so issues whose writer is already known get asked once for the artist.
alter table comics.issues
  add column if not exists artist text,
  add column if not exists artist_synced_at timestamptz;
