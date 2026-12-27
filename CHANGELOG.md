# Changelog

## Unreleased

### Changed

- The card of an attack with no difficulty no longer waits for the GM: it shows the damage of a hit, with its Apply button, and applying it counts as a hit. The GM can still mark success or failure from the two small buttons.

## 0.3.0

### Changed

- New items have the system's own icons, in the style of its windows and sheets. All abilities share one icon, and so do all skills and all artifacts. Characters, NPCs and vehicles with no image have their own icon too, as portrait and token.
- Items that still had an automatic icon, and actors with Foundry's generic figure, change to the new ones when the world loads. An image you chose stays.
- The system also holds the icons of the compendium modules, for foci, types, descriptors and creature abilities. An item that came from a compendium takes its new icon once the module is updated.
- Item sheets are more compact: a small picture beside the name and the values used in play, then the details and the description, with price, weight, tier and genres at the foot. Editing keeps each field where its value is shown.
- Types, descriptors, species and foci show what they give in short blocks: uses freely, Bonus Pool points, trained in and extra wounds. A type's weapons of choice stand with the bundle's weapons.
- A creature's ability reads as a sentence: how to defend, and what a failure or a dodge costs.
- "Inability cancelled" on weapons is now called "Used freely".
- A cypher's sheet is violet, like its gem, and a focus's is red. The icons of types, descriptors, foci, abilities, skills and artifacts take the colour of their sheets.
- Icons in lists keep their cut corners, with no rounded edge behind them.
- An NPC's Armor stands in the same metal shield as a vehicle's.
- Fields in dialogs are plainer: no rim at rest, and one thin ring while in use. A clicked button no longer stays outlined.

### Fixed

- The Party sheet can be resized by its corner again.

## 0.2.1

### Added

- Select all on the Party sheet, for the characters the GM's buttons act on.

### Changed

- A marked character on the Party sheet has a tick and a gold rim, also in Advancement & Arcs. The advancements there take two columns.
- The Roll Request starts with no Pool chosen, and the chosen one stands out. The damage of a hazard asks for its Pool too.
- Turning on Hazard in the Roll Request keeps the Pools in place and adds Block or Dodge beside them.
- The buttons on chat cards have the cut corners of the windows' and sheets' buttons.

## 0.2.0

### Added

- Abilities that attack: mark one as an attack on its sheet, with its damage, area and whether it ignores Armor, and it rolls like a weapon (Effort on damage, the 17–20 bonus, Apply damage).
- Effort on an ability's own options, in the task dialog, for abilities with a "+" in their cost.
- Effects can add to attacks made with abilities (`attack:ability`).
- A module can bring its own set of sheets and its own Active Effect editor, built on base sheets with no look of their own (`cypher.sheets.base`).
- The chat card of a 19 or 20 says which effect it has (`.effect-minor`, `.effect-major`), for modules that restyle the cards.
- The row menu of items and effects works with the keyboard: arrows, Enter and Escape.
- New items with a Portuguese name get an icon from it, as English names do.
- Abilities can be grouped by activation and skills by level: click the column's title. Each user's choice is remembered.
- An ability's cost is greyed out when no Pool that pays it has enough points.

### Fixed

- The Undo button on a chat card can be read.
- A type's equipment bundle notes keep their line breaks when edited.
- Pressing Space on a row, a tab or a card's button no longer also pauses the game, and Tab no longer jumps to a token.
- With the keyboard, a button keeps the focus after it changes the sheet, the Compendium Browser or the creation wizard.
- The Rules window fits the screen and scrolls, with Save always in view. A task or roll request taller than the screen scrolls.
- Someone who can only view a character can change tabs and open item descriptions on its sheet.
- Someone who can only view a focus or a type, or opens it from a locked compendium, can switch between the flowchart and the list and open the abilities.
- Saving a vehicle's Notes or Description in Play mode no longer erases the names and own levels of its parts.
- An item's menu offers "Use artifact" only on artifacts that attack, no longer on every ability.
- Artifacts with a depletion written in Portuguese ("1 em 1d20", "automático") now deplete.
- Treating a wound finds the healing skill in Portuguese, and the compendium's skill even if renamed.
- A Pool at 0 gives no Effort and pays for no ability, even when Edge covers the whole cost. Unticking Spend from Pool still rolls.
- A 19 or 20 on a failed task no longer shows a minor or major effect.
- A ten-hour rest no longer gives back the Effort spent on its Might task.
- A reroll that turns a failed treatment, or a rest's failed Might task, into a success can now heal the wound from the card.
- Two people using a card at the same moment no longer lose a paid reroll, share an intrusion's XP twice or intrude twice on the same task.
- Undo on automatic damage gives back only that hit, keeping any damage the NPC took since.
- Adding a descriptor, species or type while an effect lowers a Pool's maximum no longer loses points of that Pool.
- The character sheet fits a 1366×768 screen. Small text (Edge, Block, Dodge, Defense, the Party's tags and headings) and the wound boxes are larger, and the focus flowchart is easier to read.
- Every rich text field of an NPC is now cleaned by the server.
- A dialog asked for in a detached window opens in that window, no longer behind it in the main one.

### Changed

- New look for the roll dialog, the creation wizard, the Compendium Browser, the small dialogs and the Party sheet.
- Wounds keep their marks to themselves: Effort is a card per use with − and +, a character arc is a trail with its end open until the climax, bought advancements on the Party sheet have a check, and the levels of a vehicle's part are a bar.
- The creation wizard no longer puts your Edge in Might by default: you choose its Pool, and the summary says so while you haven't.
- The character sheet has a new look: a portrait column with wounds, recoveries and the cypher limit always in view, the Pools as dials, its own icons and fonts, and an Edit mode that keeps everything in place.
- The NPC sheet has a new look in the same style: the picture square and clear, the target number with the level, Armor as a shield in front of health (a straight bar), and each modification's level right before its name. Its rows have a menu: Open, Send to chat, Delete.
- Item sheets have a new look in the same style: the picture in the middle with the main values on its sides, each in a shape of its own, a colour for each type of item, and the other details side by side. The Compendium Browser shows items the same way.
- An item is equipped from the character's sheet alone. Gear that carries effects now has that button there, as shields do.
- The vehicle sheet has a new look: level as a gauge, Armor as a shield, a card per part, with a straight bar for its levels and an icon that cracks when it is damaged and splits when it breaks, and the driving difficulties in a tab. Each part has its own damage button.
- The Party sheet has a new look: a card per character, with the Pools as arcs around the portrait. A click on a portrait marks a character; the GM's buttons act on the marked ones, or on everyone when nobody is marked. Item Awards is now the Items tab, with a button to reveal each item or all of them.
- Chat cards have a new look in the same style: a light in the corner in the colour of the Pool, leaning buttons, and the roll on a plate that shows the result (green for a success, red for a failure, a gold rim on a minor effect, all gold on a major effect).
- The effect row menu offers Edit and Delete in Play mode too, like the item row menu.
- With no GM connected, a player can still spend, refund and apply results on their own cards.

## 0.1.0

First public release, for Foundry VTT v14 (verified on 14.371).
