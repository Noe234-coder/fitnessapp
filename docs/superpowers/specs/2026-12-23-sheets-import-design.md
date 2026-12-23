# Step 5 — Import from the trainer's sheets: design

Approved by Noé on 2026-12-23 in the conversation (the trainer agrees to
exercises, foods, swaps and the diet going in). Data model: `docs/schema-v1.md`.
This repo is public: this document names no content of the sheets.

## Intent

The trainer opens the app and finds his own exercises, foods and swaps, and
Noé finds his current block and diet, without anyone typing them again.

## Goals

1. **Libraries:** movement categories, exercises (technique notes, video link),
   foods (macros per 100 g, units), swaps (factor or range, the rest as a note).
2. **Current block** as a template, with every week-to-week change as a
   prescription version, and the mobility routine (from the previous block's
   workbook, the current one has none) as its warm-up day.
3. **Diet** as a draft meal plan of one athlete: meals, options, items, option
   notes; guidelines, supplements and fruit portions as the plan's text.

## Non-goals

Logged sets, daily metrics, check-ins, measurements and the macro history; an
import screen in the app; older blocks. Consequence: the first week in the app
shows no "last week" numbers.

## Anti-goals

- Anything from the sheets in git, in CI logs or in an artifact.
- A partial load, or a second load on top of an existing library.
- A silent guess: every value the sheets don't state is on the review list.

## Approaches

1. **Local script → one SQL file per load, run once** (picked). No new app
   dependency, everything can be reviewed and tried locally first.
2. An import screen for the trainer: reusable, but needs an xlsx parser in the
   app and a mapping screen, for a one-time job.
3. Typing it in the app: no code, hours of work and typing mistakes.

## How it works

- The workbooks, the importer (Python, openpyxl) and its output live in
  `/import/`, which is gitignored. The importer isn't committed either: its
  corrections quote the sheets.
- It takes a trainer id (and an athlete id for the diet) and writes two SQL
  files, each one transaction with its own row-count checks. The library load
  refuses to run if the trainer already has library rows.
- Imported rows have `source = 'sheet_import'` and `source_ref` = tab and row.
- Checks: every meal option's macros from `meal_option_macros` equal the
  sheet's own totals; every week's sets equal the sheet's rows; every
  category, exercise, food and swap is accounted for.
- Order: local database → review list to Noé → hosted, after his explicit OK.

## Mapping decisions (Claude's calls)

- Names stay as written in the sheet, trimmed.
- An exercise in both blocks takes its notes and link from the current one.
- The food database is per 100 g; foods counted by unit need a weight there.
  The per-unit macros are kept and the weight is an estimate on the review
  list: a wrong weight changes the grams shown, never the macros of a unit.
- An item without an amount becomes "al gusto" in the option's note.
- "Equivalentes" = factor 1. Swaps that only the diet tab has are added; where
  both tabs have the pair, the swap table wins. Legumes go under carbs.
- Where the series count and the rows of sets disagree, the rows win.
- An exercise with no sets in the block's latest week was dropped: it stays in
  the library but not in the block (the app has no "no sets" prescription).
- Reps in seconds keep the numbers, with "segundos" in the set's note.
- The meal plan and the assigned block start as drafts; the trainer activates.

## Hosted load

Done on 2026-12-23 into Noé's own account (a trainer and his own athlete), run
by Noé and checked read-only. The block and the meal plan were activated in the
same transaction. For the trainer's own account the import is run again; loaded
rows can't be moved to another trainer.
