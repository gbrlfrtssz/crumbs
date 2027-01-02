# Changelog

Crumbs uses [Semantic Versioning](https://semver.org). `VERSION` is the single source for the number.

## [0.17.1] - 2027-01-02

### Changed

- "Loading…" only shows when a screen takes longer than 300 ms, so it no longer flashes. Starters, Recipes, Planner and Activity keep their title while they wait.

## [0.17.0] - 2027-01-01

### Added

- Edit time in Cooking Mode: correct when a step started if next step was tapped late. Every step that has started can be corrected in the timeline.
- The step before it finishes at the same time, a running timer can move with the correction, and the estimates follow.

## [0.16.0] - 2026-12-31

### Added

- Edit times: correct when a starter was fed, peaked and started to fall, or remove a peak or fall. Old peaks and falls have a Correct button in the history. The old records are kept.
- The time it started to fall shows at the top of the starter page.
- Tapping the name Crumbs goes to the home screen.

### Changed

- The feeding time is the first field of the feeding form.
- Backup format 9. A device on an older version asks for an update before it syncs again.

## [0.15.0] - 2026-12-27

Phase 3: Cloud Sync

### Added

- Sync between devices through a private GitHub repository. Crumbs refuses a public one.
- Changes made apart are joined field by field. When both devices changed the same thing, Crumbs asks and changes nothing until you choose.
- A recovery point is saved before the first sync that changes the library each day, and GitHub keeps every earlier copy.
- The recipe editor asks before saving when the recipe changed on another device or tab in the meantime.
- The key stays on the device, outside backups, recovery points and the shared copy.

## [0.14.0] - 2026-12-27

Phase 3: Smart Notifications

### Added

- Notices for starters, fermentation, cooking, planner and insights, on Home and on their own screen.
- Each category can be switched off and has its own priority and repeat time. Any notice can be snoozed or dismissed.
- Quiet hours, and how early to be told about a plan.
- Optional system notifications while Crumbs is open. Each one is shown once.

## [0.13.0] - 2026-12-27

Phase 3: Personalised learning

### Added

- Step times learned from your bakes: the same recipe after three bakes, rising steps in any recipe after five.
- Learned times are used when a bake starts and in the planner. The recipe keeps its own times, and each change says why.
- A switch to turn learning off.

## [0.12.0] - 2026-12-27

Phase 3: Baking Profile and analysis

### Added

- A profile built from finished bakes: marks, hydration, dough temperature, rising pace, flours and equipment.
- Patterns in your marks, tested against chance. They are called suggested or uncertain, never confirmed, and hidden when the bakes are too few.
- What is missing in your records, and what each certainty label means.

## [0.11.0] - 2026-12-27

Phase 3: Recipe Versioning

### Added

- Experiments: try a change beside the current version. It is promoted only when you say so.
- Side-by-side comparison of ingredients, method, technical summary and results.
- Any version can still be made current again, and the original never changes.
- Backup format 8.

## [0.10.0] - 2026-12-27

Phase 2: Ask Crumbs

### Added

- Ask Crumbs on each recipe and bake. It answers offline from the recipe, the starter, the kitchen and past bakes, and says how sure it is and where the answer comes from.
- Expert and Child modes. The recipe stays the same in both.
- Questions without a rule are never guessed. Their context can be copied, and read first, for Claude in Crumbs Reader, which has a new Ask tab.
- A technical check of each recipe: salt, water, leavening, oven and ingredients missing from the method.

## [0.9.0] - 2026-12-27

Phase 2: Baking History

### Added

- Marks for crust, texture, flavour, structure, fermentation and appearance, all optional.
- What worked, what did not and what to change next time. That wish shows on the recipe before the next bake.
- Up to six photos for each bake.
- Activity can be searched and filtered, and two bakes compared side by side.
- Backup format 7.

## [0.8.0] - 2026-12-27

Phase 2: Kitchen Profile

### Added

- Ovens, scales, bannetons, mixers and other equipment.
- The dial correction of an oven, from one thermometer reading.
- Notes on each recipe for your kitchen: oven limits, fan, small weights and missing tools. The recipe never changes.
- Each bake can note the equipment used.

## [0.7.0] - 2026-12-27

Phase 2: Ingredient Database

### Added

- Your own products with brand, notes and the fields that fit each kind: protein, flour type, milling and absorption for flour.
- Side-by-side comparison that says how sure each statement is.
- Swaps for yeast, flour, fat, sugar and milk, with the new amount.
- Each bake can note the products used, and each product lists its bakes.
- Backup format 6.

## [0.6.0] - 2026-12-27

Phase 2: Smart Planner

### Added

- Plans that work back from the start of the dough to the starter feedings, fridge time included.
- Four feed sizes, so the last feeding can stay out of the night.
- Estimated windows with the reason for each feeding, and a warning when there is not enough time.
- Plans follow the real feedings and marked peaks. Every change to an estimate is written down.
- Calendar events for each time, and the rest of the recipe laid out after the dough.
- Recipes without a starter can be planned too.
- Database structure 2 and backup format 5. A recovery point is saved before the change.

## [0.5.0] - 2026-12-27

Phase 1, Block 5: Cooking Mode. This completes Phase 1.

### Added

- One step at a time, with large text, manual confirmation and a way back.
- Timers read from the step, or typed. They keep the end time, show on every screen and ring while the app is open.
- A timeline with real times for finished steps and estimates for the rest. Minutes can be changed.
- Dough notes, rise and temperature. In rising steps they can move the estimate, always with the reason written down.
- Progress is kept when leaving or closing the app. Bakes can be stopped and continued.
- A result with stars, notes and a photo, all optional, and the bake history on each recipe and in Activity.
- Each bake keeps its own copy of the recipe and amounts used.
- The end of a step can go to the calendar, for waits with the app closed.

### Changed

- Backup files use format 4. Older files still restore.

## [0.4.0] - 2026-12-27

Phase 1, Block 4: Starter Management.

### Added

- Several starters, each with its flour, feeding ratio, hydration, reminders and notes.
- Feedings with weights, temperature, starting height and time. Corrections keep the old record.
- Checks with height, bubbles, consistency, smell and notes. Growth is measured from the feeding height.
- Peak window, always marked as estimated. After three marked peaks it learns from that starter.
- Fridge mode with its own reminder, five days at first, and steps to wake the starter up.
- A mix calculator for the amount a dough needs.
- Calendar files with an alarm for the next feeding and the estimated peak.
- Choose one of your starters when scaling a recipe, so its hydration counts.
- Activity shows recipes, feedings and checks.

### Changed

- Backup files use format 3. Older files still restore.

## [0.3.0] - 2026-12-27

Phase 1, Block 3: Recipe Scaling.

### Added

- Scale by number of pieces, weight of each, weight of everything, or the weight of any one ingredient.
- Locks that keep an ingredient fixed, and a target hydration that only changes the water.
- Rounding to 0.1, 1 or 5 g. Weights under 10 g always keep one decimal.
- Notes on what changed: hydration, starter, yeast, salt, piece weight and eggs that are not whole.
- "Use for this bake" keeps the amounts without touching the recipe. "Save as new version" keeps them for good.
- Weights can be shown in ounces and pounds. Recipes stay stored in grams.

## [0.2.0] - 2026-12-27

Phase 1, Block 2: Recipe Import.

### Added

- Import from pasted text, PDF files, photos and screenshots, and AI drafts. English and Portuguese.
- Crumbs Reader, a separate Claude page that copies the words from photos and writes drafts.
- One review screen for every import, with the original beside it, a label on each weight and separate warnings. Unfinished reviews are kept.
- Australian or US cups and spoons, chosen in the review.
- The source text and the warnings stay with the recipe, word for word.
- Ingredients marked "As needed", left out of the weight and hydration, and recipe parts such as "For the crust".

### Changed

- Total time is optional. It is filled in only when the source states it, and never added up from its parts.
- "New recipe" opens the choice of ways to add one.
- Backup files use format 2. Files from 0.1.0 still restore.

### Not included

- Importing from a link. Planned for 0.2.1.

## [0.1.0] - 2026-12-27

First version. Phase 1, Block 1: Base and Recipe Library.

### Added

- Installable app that opens and saves offline.
- Sidebar on computers, icon rail on tablets, bottom bar on phones. Light and dark colours follow the device.
- Create, edit, search, filter, sort, favourite, delete and restore recipes.
- Every edit is a new version. The storage layer refuses to change or delete a stored version.
- Hydration and baker's percentages that count the flour and water inside the starter.
- Photos, reduced to 1600 px, and labelled illustrations when there is no photo.
- Drafts that survive leaving the screen or closing the app.
- Backup file with recipes, versions and photos. The whole file is checked before anything is replaced.
- Recovery points on the device: once a day, before updates and before restores. The last seven are kept.
