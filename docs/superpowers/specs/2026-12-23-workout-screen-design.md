# Workout screen redesign and brand colour — design

Approved by Noé on 2026-12-23 from a clickable mockup. Replaces the "Day / session screen" layout of `2026-12-17-athlete-training-design.md`; its data rules stay.

## Why
A real session is 5–6 phone screens long with every exercise open, last week's numbers have to be retyped, and the screen can turn off between sets. The athlete uses it standing up, between sets, with weak signal.

## Goals
- The set to log next is on screen without searching for it.
- Repeating last week takes one tap per set.
- Works offline. No database change, no new dependency.

## Not goals
Load suggestions, progress charts, trainer-set rest times, alerts while the phone is locked or another app is in front (a web app can't do it reliably).

## Approaches
1. One exercise per screen with next/previous: least on screen, but jumping around when a machine is busy is slow.
2. **Accordion, one exercise open (chosen):** order stays free, finished work stays visible as one line.
3. Everything open, only tighter: still a long scroll.

## Workout screen
- **Header (sticky):** back to the week, day name, "3 de 14 series", and a bar with one segment per exercise, as wide as its number of sets.
- **Exercises:** the first one that isn't complete is open. Any line can be opened, in any order; opening one closes the other. A closed line shows its state and either the logged sets or the target.
- **A set is done when it has reps.** The total is the prescribed sets plus logged extra sets; an empty extra row doesn't count.
- **Nothing advances by itself.** "Siguiente: …" goes to the next incomplete exercise (wrapping round) and turns primary when the open one is complete.
- **Copy:** a set with neither reps nor kg shows "Copiar 9 × 55". It fills that set only, never one the athlete already typed. Never a whole exercise: a set that wasn't done must not be recorded.
- **Technique and coach notes:** technique behind "Técnica". The trainer's notes for this program stay visible, because they are specific to the plan.
- **Inputs:** large numbers with "reps" and "kg" always visible.
- **Rest timer:** fixed at the bottom, in the place of the bottom bar. 15 s steps, 15 s to 10 min, 2:00 at first, then the last one used (on the device). Runs on the end time, so it survives a reload. At the end it says so for 30 s and vibrates where the browser can (not on iPhone).
- **Bottom bar:** hidden on this route.
- **Screen on:** Screen Wake Lock while a workout is being logged; ignored where unsupported.
- **Finish:** allowed with sets missing, and says how many.
- **Future weeks:** same list, targets only, no timer.

## Summary
Shown after finishing, and when a finished workout is opened. Sets done, and the exercises improved compared with the most recent earlier week of the block: more kg with at least the minimum target reps (for an extra set, at least the previous reps), or more reps at the same kg. One line per exercise, kg before reps, the largest first. "Corregir algo" goes back to the list; the workout stays finished. "Reabrir" stays in the list.

## Colour and dark mode (second change)
- `--primary` is the trainer's yellow, `#ffc72e`, with near-black text. The exact brand value is to be confirmed.
- Yellow text on white is unreadable, so accent text and selected borders use a dark gold (`--highlight-foreground`), and soft fills use `--highlight`.
- Dark mode follows the phone, in CSS only (`prefers-color-scheme`): no setting, no script, no flash.

## Left out on purpose
Renaming the all-caps exercises: a one-time change to the library, from a list Noé approves.
