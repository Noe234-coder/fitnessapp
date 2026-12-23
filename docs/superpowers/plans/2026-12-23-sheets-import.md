# Sheets Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load the trainer's libraries, the current block and the diet into the app's database, reviewed first.

**Architecture:** `parse.py` turns the workbooks into one plain dict; `to_sql.py` turns the dict into transactional SQL; `verify.py` compares the loaded database with the workbooks.

**Tech Stack:** Python 3 + openpyxl in `/import/.venv`, unittest, the local Supabase stack.

**Spec:** `docs/superpowers/specs/2026-12-23-sheets-import-design.md`

## Global Constraints

- Everything except the spec, this plan and `.gitignore` stays in `/import/` (gitignored).
- No content of the sheets in a commit, a commit message or a PR.
- Hosted: read-only until Noé has seen the review list and said yes.

## Review Focus

- A swap text with two numbers (factor and ml of oil): the factor is the one after "x".
- A name with trailing spaces or other capitals: matches its library row.
- A quote or line break in a note: survives the SQL round trip.
- Running the library load twice: the second run changes nothing and fails.
- A week with no change: no new prescription version.

### Task 1: Cell parsers

**Files:** `/import/parse.py`, `/import/test_parse.py`

**Interfaces — Produces:** `reps(text) -> dict(min, max, per_side, note)`, `effort(value) -> dict(effort, rir_min, rir_max, technique)`, `swap(text) -> dict(factor, factor_max, note)`

- [ ] Tests with invented values: "5/8" → 5–8; "20" → 20–20; "8/10 x lado" → per side; "30 (15-15)" → 15 per side; `20-30"` → 20–30, note "segundos"; 0 → RIR 0–0; "1 A 0" → RIR 0–1; "FALLO"; "F + P" → failure + partials; swap "x1,5", "x6,5-7", "Son equivalentes", factor + oil note; an unknown text raises.
- [ ] Implement until they pass.

### Task 2: Workbooks to one dict

**Interfaces — Produces:** `load(dir) -> dict` with `categories`, `exercises`, `foods`, `swaps`, `block`, `diet`, `review` (list of strings)

- [ ] Every unknown food, exercise or category name raises. `--review` prints counts and the review list.

### Task 3: SQL and local load

**Files:** `/import/to_sql.py`

- [ ] `libraries.sql` (libraries + template) and `diet.sql`, with row-count checks inside the transaction.
- [ ] Load locally for a separate `.test` trainer and athlete; a second run fails and changes nothing.

### Task 4: Verify against the sheets

**Files:** `/import/verify.py`

- [ ] Option macros vs the sheet's totals (±0.1 g), sets per exercise and week vs the sheet, texts round-tripped. Prints only differences and counts.

### Task 5: Review and hosted load

- [ ] Review list to Noé; the right trainer account decided; his OK; hosted load; read-only check of the counts.
