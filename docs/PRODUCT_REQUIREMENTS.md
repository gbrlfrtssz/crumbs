# Product requirements

Crumbs manages recipes, sourdough starters, fermentation, schedules and baking results. Over time it learns from real bakes. It is personal first and ready for more users later.

## Fixed decisions

- Interface in English. Metric and weight first. Volumes are treated as approximate.
- Look: Modern Artisan Bakery. Warm cream, butter yellow, burnt orange, sage green, deep burgundy.
- Main modules: Home, Recipes, Starters, Planner, Activity. Cooking Mode and Ask Crumbs open from a recipe.
- Local first. The app is complete without internet, apart from links, AI and future sync.
- AI reads photos and drafts recipes in a separate Claude artifact, Crumbs Reader. The result is pasted into Crumbs and reviewed.
- Total time is optional and is never added up from its parts.
- Reminders in Phase 1 are in the app and through the phone calendar.
- Illustrations are always labelled as illustrations.

## The app must never, on its own

Change ingredients, quantities or the method, promote a version, or delete history. Automatic changes to estimates are recorded with what changed, when and why.

## Data honesty

Technical values say whether they are measured, confirmed, estimated, suggested or uncertain. Few records never lead to strong conclusions.

## Status

| Requirement | Status |
| --- | --- |
| Recipe library, manual creation, organisation, images | Done in 0.1.0 |
| Original recipe preserved, versions kept | Done in 0.1.0. Side-by-side comparison is Phase 3 |
| Import from text, PDF, photo and AI, with review | Done in 0.2.0. Links are planned for 0.2.1 |
| Scaling, locks, hydration target, imperial display | Done in 0.3.0 |
| Starters, fridge mode, peak estimate, calendar reminders | Done in 0.4.0 |
| Cooking Mode, timers, timeline, simple result | Done in 0.5.0. Detailed ratings come with Baking History in Phase 2 |
| Planner, assistant, ingredient database, equipment, baking history | Phase 2 |
| Baking profile, analysis, cloud sync, smart notifications | Phase 3 |
