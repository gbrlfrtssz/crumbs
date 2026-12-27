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

Feedings and observations are append-only. A correction is a new feeding that points to the one it replaces.

## Cooking Mode

A bake copies the recipe content at the start, so later edits cannot change its history. Times come from the text of each step: ranges use the middle for the schedule and the shorter time for the timer.

Estimates move only for steps where the dough is rising or resting, in this order: measured rise, then temperature, then "faster" or "slower". Each change is stored in the bake with its reason, and in the audit log as made by the system. `recipeMinutes` keeps what the recipe said.

A timer stores the moment it ends. Web apps on iPhone cannot ring while closed or locked, so the screen says so and offers a calendar event.

## Offline and updates

The service worker stores the whole app. A new release waits until the user taps Update. Drafts are written on every change, so the reload loses nothing.

Other projects share the `gbrlfrtssz.github.io` address, and so the browser storage. Databases are named `crumbs` and `crumbs-recovery`, and caches start with `crumbs`.

## Protection against data loss

1. Backup file, saved by the user outside the device. The only copy that survives losing the device or clearing the browser.
2. Recovery points in a separate database: daily, before updates, before a changed database structure, before restores.
3. A request for protected storage after the first save. The browser decides.

## Ready for sync, not built

Records carry `ownerId`, `deviceId`, `revision`, dates and `deletedAt`. Versions and the audit log only grow, so two devices rarely conflict. Phase 3 adds an outgoing queue and asks the user when both sides changed the same field.
