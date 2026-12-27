# Project index

Version 0.1.0. Read this first in a new session, then the document for the area you will change.

| Path | Holds |
| --- | --- |
| `VERSION` | Current release number. The app, build and changelog follow it |
| `src/models/recipe.ts` | Types and validation for every stored record |
| `src/domain/bakers.ts` | Hydration, baker's percentages, ingredient type suggestions |
| `src/domain/draft.ts` | Typed text to checked recipe, and back |
| `src/domain/library.ts` | Search, filters, sorting |
| `src/domain/format.ts` | Numbers, dates and durations on screen |
| `src/storage/database.ts` | Tables, and the rule that versions never change |
| `src/storage/recipes.ts` | The only way to read or write recipes |
| `src/storage/backup.ts` | Backup file: create, check, restore |
| `src/storage/recovery.ts` | Start-up, recovery points, photo clean-up |
| `src/integrations/` | Photos, files, device storage |
| `src/features/` | One folder per module: home, recipes, starters, planner, activity, settings |
| `src/ui/` | Shared parts: icons, illustrations, messages, live queries |
| `src/app/` | Start, routes, navigation, styles |
| `tests/` | `unit`, `storage` and `e2e` |
| `.github/workflows/ci.yml` | Tests every push, then publishes `main` to the `gh-pages` branch |

## Working rules

1. One approved block at a time: plan, demo, approval, implementation, tests, review.
2. Each block gets a branch and, once released, a tag. Update `VERSION`, `package.json` and `CHANGELOG.md` together.
3. Never change the original recipe silently. Never edit a stored version.
4. Calculations go in `src/domain`, never in a screen.
5. Update these documents in the same change as the code.
