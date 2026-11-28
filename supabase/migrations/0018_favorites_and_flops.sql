-- Favourites and flops instead of a 1 to 10 grade on every read issue.
-- The mark is optional: most read issues stay unmarked.
-- The old grades stay in `rating` as an archive; the app no longer shows or asks for them.
alter table comics.user_issues
  add column if not exists mark text check (mark in ('fav', 'flop'));

comment on column comics.user_issues.mark is 'Optional mark on a read issue: fav or flop. Null is the normal case.';
comment on column comics.user_issues.rating is 'Archive: the old 1 to 10 grade, no longer written by the app. 9 and 10 became favourites (0018).';

-- 9 and 10 become favourites; 2 and 3 flops (below). Other grades get no mark.
update comics.user_issues set mark = 'fav' where rating >= 9 and mark is null;

-- Archivkiste reasons that still speak of grades.
update comics.archive_suggestions
  set reason = regexp_replace(reason, '^Weil du (.+) (zweimal|dreimal|\d+-mal) eine 9 oder 10 gegeben hast$', 'Weil Hefte von \1 zu deinen Favoriten gehören')
  where reason like '%eine 9 oder 10 gegeben hast';

-- Adrian's choice after the switch: 2 and 3 become flops too.
update comics.user_issues set mark = 'flop' where rating in (2, 3) and mark is null;
