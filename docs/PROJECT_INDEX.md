# Project index

Version 0.17.0. Read this first in a new session, then the document for the area you will change.

| Path | Holds |
| --- | --- |
| `VERSION` | Current release number. The app, build and changelog follow it |
| `src/models/recipe.ts` | Types and validation for every stored record |
| `src/domain/bakers.ts` | Hydration, baker's percentages, ingredient type suggestions |
| `src/models/starter.ts` | Types and validation for starters, feedings and observations |
| `src/domain/starters.ts` | Peak estimate, learning, fridge time, growth, mix calculator |
| `src/storage/starters.ts` | The only way to read or write starters |
| `src/integrations/calendar.ts` | Calendar files with an alarm |
| `src/models/bake.ts` | Types and validation for bakes and timers |
| `src/domain/cooking.ts` | Times read from steps, schedule, estimate changes, timers |
| `src/storage/bakes.ts` | The only way to read or write bakes and timers |
| `src/models/{shared,plan,kitchen}.ts` | Common record fields, plans, pantry and equipment |
| `src/domain/planner.ts` | Works back from the dough to the starter feedings |
| `src/domain/kitchen.ts` | Comparison, swaps and notes for this kitchen |
| `src/domain/{history,versions}.ts` | Numbers of a bake, comparison of versions |
| `src/domain/{analysis,ask}.ts` | Recipe checks and the rules of Ask Crumbs |
| `src/domain/{profile,learning,certainty}.ts` | Patterns, learned times and how sure each statement is |
| `src/domain/notices.ts` | What deserves attention now |
| `src/domain/merge.ts` | Joins two copies of the library |
| `src/storage/{records,plans,notices,insight,sync}.ts` | Shared rules for simple records, plan updates, notice states, bake facts, sync |
| `src/integrations/{github,notify}.ts` | The shared copy on GitHub, system notifications |
| `public/notify-sw.js` | Opens the right screen from a notification |
| `src/integrations/bell.ts` | Timer sound and keeping the screen on |
| `src/domain/scaling.ts` | Scaling, locks, target hydration, rounding, notes |
| `src/domain/units.ts` | Grams, ounces and pounds on screen |
| `src/domain/importText.ts` | Reads recipe text in English and Portuguese, without AI |
| `src/domain/importReview.ts` | The import review: rows, warnings, checked result |
| `src/domain/draft.ts` | Typed text to checked recipe, and back |
| `src/domain/library.ts` | Search, filters, sorting |
| `src/domain/format.ts` | Numbers, dates and durations on screen |
| `src/storage/database.ts` | Tables, and the rule that versions never change |
| `src/storage/recipes.ts` | The only way to read or write recipes |
| `src/storage/backup.ts` | Backup file: create, check, restore |
| `src/storage/recovery.ts` | Start-up, recovery points, photo clean-up |
| `src/integrations/` | Photos, files, PDF text, device storage, address of Crumbs Reader |
| `src/features/` | One folder per module: home, recipes, import, scaling, starters, cooking, planner, kitchen, ask, notices, planner, activity, settings |
| `src/ui/` | Shared parts: icons, illustrations, messages, live queries |
| `src/app/` | Start, routes, navigation, styles |
| `reader/index.html` | Crumbs Reader. Runs as a private Claude artifact, not in the app. After a change, update the artifact too |
| `tests/` | `unit`, `storage` and `e2e` |
| `.github/workflows/ci.yml` | Tests every push, then publishes `main` to the `gh-pages` branch |

## Working rules

1. One approved block at a time: plan, demo, approval, implementation, tests, review.
2. Each block gets a branch and, once released, a tag. Update `VERSION`, `package.json` and `CHANGELOG.md` together.
3. Never change the original recipe silently. Never edit a stored version.
4. Calculations go in `src/domain`, never in a screen.
5. Update these documents in the same change as the code.
