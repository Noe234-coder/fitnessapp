-- Step 8 (docs/superpowers/specs/2026-12-17-athlete-training-design.md,
-- "Database"): half reps and a note per logged set.
--
-- His sheets log reps in halves (11.5), and some loads are written as text
-- ("4+15", "5+5 por lado"): the weight stays numeric (kg) and the text goes
-- in a short note per set.
--
-- No view or function reads set_logs.reps (checked: the views and the builder
-- functions don't use set_logs), so the type change needs nothing else.

alter table public.set_logs
  drop constraint set_logs_reps_check;

alter table public.set_logs
  alter column reps type numeric(4, 1);

-- Whole or half repetitions only, 0 or more.
alter table public.set_logs
  add constraint set_logs_reps_half_check
    check (reps is null or (reps >= 0 and reps * 2 = trunc(reps * 2)));

alter table public.set_logs
  add column note text;

-- 1 to 200 characters after trimming; the app sends null for a blank note.
alter table public.set_logs
  add constraint set_logs_note_check
    check (note is null or char_length(btrim(note)) between 1 and 200);

comment on column public.set_logs.reps is
  'Repetitions done: 0 or more, in whole or half steps (11.5). Null until entered: the phone saves each field as it is typed.';
comment on column public.set_logs.note is
  'The athlete''s short note on this set ("+ banda", "5+5 por lado"): 1 to 200 characters after trimming, or null.';
