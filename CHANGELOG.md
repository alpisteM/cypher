# Changelog

## [Unreleased]

### Added

- Color themes for the sheets, windows and chat cards, chosen by each user in the settings or in an actor sheet's header menu: Default, Ruin and Synth. A module can add its own.

### Fixed

- Artifacts with a depletion written in Portuguese ("1 em 1d20", "automático") now deplete.
- Treating a wound finds the healing skill in Portuguese, and the compendium's skill even if renamed.
- A Pool at 0 gives no Effort and pays for no ability, even when Edge covers the whole cost. Unticking Spend from Pool still rolls.
- A 19 or 20 on a failed task no longer shows a minor or major effect.
- A ten-hour rest no longer gives back the Effort spent on its Might task.
- A reroll that turns a failed treatment, or a rest's failed Might task, into a success can now heal the wound from the card.

### Changed

- The effect row menu offers Edit and Delete in Play mode too, like the item row menu.

## 0.1.0

First public release, for Foundry VTT v14 (verified on 14.371).
