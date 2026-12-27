# Database schema

Database `crumbs`, structure version 1. Validation lives in `src/models/recipe.ts`.

| Table | Key and indexes | Holds | Rule |
| --- | --- | --- | --- |
| `recipes` | `id`, `updatedAt` | Category, tags, favourite, photo, original and current version | Soft delete with `deletedAt` |
| `recipeVersions` | `id`, `recipeId`, unique `recipeId + number` | Title, description, times, oven, ingredients, steps, note | Never updated or deleted |
| `media` | `id` | Photos as JPEG bytes, at most 1600 px | Removed only when no recipe and no recovery point uses them |
| `auditLog` | `id`, `at`, `entityId` | What changed, when, who and why | Only grows |
| `drafts` | `id` | Unsaved form text, one per recipe plus `new` | Removed on save or discard. Not in backups |
| `settings` | `id` | One record, `local`: device id, app version, units, last backup | Stays with the device |

The title lives in the version, so a renamed recipe keeps its first name in the original.

Declared and empty, for later blocks: `importSources`, `starters`, `feedings`, `observations`, `bakes`, `timers`. Backups start to include each one when its block is built.

## Ingredient

`name`, `grams`, `kind`, `starterHydration` (starters only), `originalText` (as written in the source), and `conversion`, which is `exact` or `approximate`.

## Recovery

Database `crumbs-recovery`, table `points`: date, reason, and a copy of `recipes`, `recipeVersions` and `auditLog`. The last seven are kept.

## Changing the structure

1. Raise `SCHEMA_VERSION` and add a new `version(n).stores().upgrade()` block. Never edit an old one.
2. Add a test that opens the previous structure with data in it.
3. If the backup content changes, raise `formatVersion` and keep reading the old one.
