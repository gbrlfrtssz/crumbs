# Database schema

Database `crumbs`, structure version 2. Validation lives in `src/models/`.

| Table | Key and indexes | Holds | Rule |
| --- | --- | --- | --- |
| `recipes` | `id`, `updatedAt` | Category, tags, favourite, photo, original and current version | Soft delete with `deletedAt` |
| `recipeVersions` | `id`, `recipeId`, unique `recipeId + number` | Title, description, times, oven, ingredients, steps, note | Never updated or deleted |
| `importSources` | `id`, `recipeId` | Source text word for word, origin, cup size, warnings | Never updated or deleted |
| `starters` | `id`, `updatedAt` | Name, flour, ratio, room temperature, reminders, fridge and wake-up dates | Soft delete with `deletedAt` |
| `feedings` | `id`, `starterId`, `at` | Weights, flour, temperature, starting height, what it replaces | Never updated or deleted |
| `observations` | `id`, `subjectId`, `at` | Checks, peaks, falls, fridge moves and dough notes from bakes | Never updated or deleted |
| `bakes` | `id`, `recipeId`, `startedAt` | Copy of the recipe used, steps with real and estimated times, changes, rating, notes, photo | Edited only through the bake repository |
| `timers` | `id`, `bakeId` | Label and end time, or time left while paused | Temporary. Not in backups |
| `plans` | `id`, `recipeId`, `doughAt` | Target time, starter, feed size, expected peak and its changes | Soft delete with `deletedAt` |
| `pantry` | `id`, `kind` | Products and their technical fields | Soft delete with `deletedAt` |
| `equipment` | `id`, `type` | Ovens, scales and other tools | Soft delete with `deletedAt` |
| `notices` | `id` | Dismissed, snoozed and announced notices | Stays with the device |
| `sync` | `id` | `config` with the repository and key, `base` with the last common copy | Stays with the device. Never exported |
| `media` | `id` | Photos as JPEG bytes, at most 1600 px | Removed only when no recipe, bake or recovery point uses them |
| `auditLog` | `id`, `at`, `entityId` | What changed, when, who and why | Only grows |
| `drafts` | `id` | Unsaved form text, one per recipe plus `new`, `import` for an unfinished review, and `scale:<recipe id>` for amounts chosen for the next bake | Removed on save or discard. Not in backups |
| `settings` | `id` | One record, `local`: device id, app version, units, last backup | Stays with the device |

The title lives in the version, so a renamed recipe keeps its first name in the original.

## Ingredient

`name`, `grams` (null means "as needed", outside every calculation), `part` (optional, such as "For the crust"), `kind`, `starterHydration` (starters only), `originalText` (as written in the source), and `conversion`, which is `exact` or `approximate`.

`totalMinutes` and `ovenC` on the version may be null, meaning not set.

## Optional fields

Added later, so older records do not have them: `experiment` and `basedOn` on versions; `used`, `equipment`, `review` and `morePhotos` on bakes; `replaces` and `cancelled` on observations; `askMode`, `learn` and `notices` in the settings.

## Backup formats

| Format | From | Change |
| --- | --- | --- |
| 1 | 0.1.0 | First format |
| 2 | 0.2.0 | Import sources, parts, as-needed amounts, optional time |
| 3 | 0.4.0 | Starters, feedings, observations |
| 4 | 0.5.0 | Bakes |
| 5 | 0.6.0 | Plans |
| 6 | 0.7.0 | Pantry and equipment |
| 7 | 0.9.0 | Detailed results |
| 8 | 0.11.0 | Experiments |
| 9 | 0.16.0 | Corrected starter times |

Structure version 2 came with 0.6.0 and only added tables. Records from 0.1.0 are valid as they are.

## Recovery

Database `crumbs-recovery`, table `points`: date, reason, and a copy of `recipes`, every table that a backup holds, without photos. The last seven are kept, with at most one a day from syncs.

## Changing the structure

1. Raise `SCHEMA_VERSION` and add a new `version(n).stores().upgrade()` block. Never edit an old one.
2. Add a test that opens the previous structure with data in it.
3. If the backup content changes, raise `formatVersion` and keep reading the old one.
