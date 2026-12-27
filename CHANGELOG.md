# Changelog

Crumbs uses [Semantic Versioning](https://semver.org). `VERSION` is the single source for the number.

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
