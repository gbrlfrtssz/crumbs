# Architecture

React and TypeScript, built with Vite, installed as a web app (PWA) and hosted as static files on GitHub Pages. There is no server in 0.1.0.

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

## Offline and updates

The service worker stores the whole app. A new release waits until the user taps Update. Drafts are written on every change, so the reload loses nothing.

Other projects share the `gbrlfrtssz.github.io` address, and so the browser storage. Databases are named `crumbs` and `crumbs-recovery`, and caches start with `crumbs`.

## Protection against data loss

1. Backup file, saved by the user outside the device. The only copy that survives losing the device or clearing the browser.
2. Recovery points in a separate database: daily, before updates, before a changed database structure, before restores.
3. A request for protected storage after the first save. The browser decides.

## Ready for sync, not built

Records carry `ownerId`, `deviceId`, `revision`, dates and `deletedAt`. Versions and the audit log only grow, so two devices rarely conflict. Phase 3 adds an outgoing queue and asks the user when both sides changed the same field.
