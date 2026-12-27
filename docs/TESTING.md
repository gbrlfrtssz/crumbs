# Testing

| Suite | Command | Covers |
| --- | --- | --- |
| Unit | `npm test` | 21 kinds of ingredient line, whole recipes, warnings, scaling, starter estimates, calendar files, times in steps, schedule, calculations checked by hand, 500 random doughs, typed numbers, filters, drafts |
| Storage | `npm test` | Versions, failed saves, backup and damaged files, interrupted restores, recovery points, structure changes |
| Browser | `npm run build && npm run test:e2e` | Twenty-seven full flows on phone, tablet and computer sizes, with offline use |

Set `CHROME_PATH` to use an installed Chrome. Set `WEBKIT=1` to add the Safari engine after `npx playwright install webkit`. GitHub runs both engines on every push to `main`. The offline flow is skipped on the Safari engine, because the test tool cannot do it there.

## Check on a real iPhone

1. Open the site in Safari, tap Share, then Add to Home Screen. Open Crumbs from the icon.
2. Add a recipe with a photo from the camera.
3. Turn on Flight Mode, close the app fully and open it again. The recipe and photo should be there.
4. In Settings, save a backup file to iCloud Drive.
5. Delete the recipe, then restore the file.
6. Start a bake, start a short timer and check that it rings. Add a step to the calendar and check the alarm.
7. Add a recipe, Photo or screenshot: open Crumbs Reader, read a real photo, copy, return and paste.

## Phases 2 and 3

- `tests/storage/sync.test.ts` runs two devices against `tests/fakeGitHub.ts`, an imitation of the parts of the GitHub API that sync uses. One test plays random mixes of actions on both and checks that they end the same, with no version lost.
- The real GitHub API, with a real key, still has to be tried by hand: connect the phone and the computer, change something on each, and check both.
- Notifications: allow them on the phone and leave Crumbs open until a notice is due.
- Ask Crumbs: copy a question, paste it in Crumbs Reader and read the answer.
