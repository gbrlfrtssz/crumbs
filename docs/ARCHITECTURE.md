# Architecture

React and TypeScript, built with Vite, installed as a web app (PWA) and hosted as static files on GitHub Pages. There is no server.

```
screens (features, ui) -> domain (pure calculations)
                       -> storage (repository, backup) -> IndexedDB through Dexie
                       -> integrations (photos, files)
```

- **Domain** imports only types. It never touches the screen, storage or network.
- **Storage** checks every record with Zod before writing, inside a transaction.
- **Screens** follow the database through live queries, so there is one copy of the data.

## Versions of a recipe

`recipes` points to its original and current version. `recipeVersions` holds the formula and is append-only: Dexie hooks reject updates and deletes. Only a restore the user confirmed can replace the table, in one transaction. Changing just the category, tags, photo or favourite does not create a version.

## Import

```
text, PDF, photo or AI draft -> plain text -> importText (fixed rules) -> review -> library
```

AI only ever returns plain text. Every conversion happens in `importText.ts`, so it is the same each time and can be tested. Each weight is `exact`, `approximate` or missing, with the reason. Lines that do not fit are listed. Warnings are separate from the recipe and never edit it.

Crumbs Reader starts its result with `[Crumbs Reader: photo]` or `[Crumbs Reader: AI draft]`. That line keeps the right label on the import. The PDF reader loads only when needed and is stored for offline use.

`parse-ingredient` was tested and not used: it does not read amounts at the end of a line, two-unit amounts or Portuguese.

## Scaling

A scale is a small record: factor, pieces, locks, target hydration and rounding. The amounts are calculated from the version each time, so there is no second copy to go wrong. "Use for this bake" stores that record beside the drafts, tied to one version. A new version drops it.

## Starter estimates

The peak is `base hours x feed size / temperature speed`. Base is 6 hours at 22°C after a 1:1:1 feed, speed is x2.5 per 10°C, and fridge time counts at 6%. These are rules of thumb taken from SourDough, not measurements, so the app shows a window and the label "Estimated". After three marked peaks, the median of that starter replaces the base and the spread of its peaks sets the window.

Feedings and observations are append-only. A correction is a new record that points to the one it replaces. `StarterRepository` hands out only the current observations.

## Cooking Mode

A bake copies the recipe content at the start, so later edits cannot change its history. Times come from the text of each step: ranges use the middle for the schedule and the shorter time for the timer.

Estimates move only for steps where the dough is rising or resting, in this order: measured rise, then temperature, then "faster" or "slower". Each change is stored in the bake with its reason, and in the audit log as made by the system. `recipeMinutes` keeps what the recipe said.

The start of a step can be corrected. It is also the end of the step before, so both change together, and the running timers of the step can move by the same amount. The audit log keeps the old time.

A timer stores the moment it ends. Web apps on iPhone cannot ring while closed or locked, so the screen says so and offers a calendar event.

## Planner

The target is the start of the dough. The last feeding is placed so that the middle of its estimated peak window falls there. Wake-up feedings come before it when the starter is in the fridge, has no feeding or would be left too long. Night is 11 pm to 6 am, and the first feed size that avoids it is suggested.

Once a real feeding is recorded, the plan follows it. `PlanRepository.refresh` stores the new expected peak with its reason. The start of the dough moves only when the user says so.

## Certainty

Every analysis carries one of four labels: confirmed (recorded or arithmetic), estimated (a model), suggested (a rule of thumb or a pattern), uncertain (too little to go on). A pattern in the bakes is never confirmed.

Patterns compare the marks of two groups with a permutation test. Below three rated bakes on a side, nothing is shown. "Suggested" needs four on each side, a gap of half a star and odds under 5%. Several comparisons run at once, so some will be luck, and the text says so.

## Learning

Three finished steps with the same text in the same recipe replace the time by their median. For rising steps of at least an hour, five of them in any recipe give the user's pace. Results stay between half and double the recipe. Steps over four times the recipe time, or under a quarter, are ignored, because they were probably left open or skipped through. The result is an estimate with a reason in the bake and in the audit log.

## Ask Crumbs

Questions are matched to eleven topics by keywords and answered by fixed rules from the recipe, starter, kitchen and bakes. Without a match nothing is guessed: the context can be read, copied and pasted in Crumbs Reader, where Claude answers.

## Notices

`findNotices` works them out from the records each time, so there is nothing to keep in step. Only dismissals, snoozes and announcements are stored, on this device.

## Sync

```
read head -> three-way merge with the last common copy -> photos -> apply here -> one commit -> remember the common copy
```

- **Remote:** a private GitHub repository with `library.json` and `photos/`. Privacy is checked on every run. The branch only moves forward, so when another device saved first the run starts again.
- **Records that grow** are united. Two versions with the same number: the shared one keeps it, the other gets the next.
- **Records that change** are compared field by field. Fields that belong together, such as the progress of a bake, move together.
- **Both sides changed the same field:** nothing is written on either side until the user chooses.
- **Applying** happens in one transaction, and only if the library is still what was read.
- The key is stored in the `sync` table. It is never exported.

## Offline and updates

The service worker stores the whole app. A new release waits until the user taps Update. Drafts are written on every change, so the reload loses nothing.

Other projects share the `gbrlfrtssz.github.io` address, and so the browser storage. Databases are named `crumbs` and `crumbs-recovery`, and caches start with `crumbs`.

## Protection against data loss

1. Backup file, saved by the user outside the device. The only copy that survives losing the device or clearing the browser.
2. Recovery points in a separate database: daily, before updates, before a changed database structure, before restores.
3. A request for protected storage after the first save. The browser decides.

## Later

Multi-user accounts are not built. Records carry `ownerId`, which is always `local` today.
