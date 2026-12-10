-- Metron's series type, so collected editions (trade paperbacks, hardcovers, omnibuses, graphic
-- novels, box sets) stay out of the catalog. They share the name of the comic they collect.
-- collected mirrors isCollectedType in supabase/functions/_shared/collections.ts.
alter table comics.series
  add column if not exists series_type text,
  add column if not exists collected boolean
    generated always as (coalesce(series_type ~* 'trade paperback|hard ?cover|omnibus|graphic novel|box set', false)) stored;
