# Changelog

## [Unreleased]

### Changed

- Character sheet: no title bar (the window buttons sit on the header band, which drags the window) the tabs are bookmarks outside the left edge, and Play / Edit is a lock switch among the window buttons.
- Character sheet: lower Pool cards (about 94 px, from 150), with the top-left corner cut along the slanted Pool name, a d20 button that rolls the stat in that corner, the steppers beside the number, and the defenses stacked at the right.
- Character sheet: item rows have a context menu (right click or the ⋮ button) with Expand, Open item, Send to chat and Delete, in place of the edit and delete buttons. **Send to chat** posts the item's name, type and description.
- Character sheet: narrower right column with tighter wound tracks, short recovery labels (1 Action, 10 min, 1 hour, 10 hours), the recovery roll on a line of its own between the non-rest recovery and new day buttons, the cypher limit on one line of diamonds (the number is typed in Edit mode), a larger portrait, and different icons for Block, Dodge, the stat defense and the non-rest recovery.

- Character sheet: in Edit mode the Superhero panel shows only in a Superhero world, or for a character that already has superhero values.
- Verified on Foundry VTT 14.371.

### Fixed

- A minimized sheet shrinks to its title bar (the sheets' minimum sizes kept it full size).

### Added

- **`&Reference[key]{label}` text enricher:** links a rule reference page, showing the page as a tooltip on hover (capped height) and opening it on click. Keys are slugs or page names that content modules map to pages in their manifest (`flags.cypher.references`), or any journal page UUID. A missing or hidden page shows as plain text (with a tooltip for the GM).
- Optional rule **Weakness** (Rules menu): the creation wizard's Pools step offers a weakness of 1 in one stat for +1 Edge in another, with warnings that never block. A negative Edge on any sheet is a weakness: actions of that stat that spend points cost that many more; free actions stay free.
- Optional rule **Graduated Success** (Rules menu): the task card names the difficulty a roll beat when it is higher or lower than the one rolled against (not on attacks, defenses or routine tasks).
- **Rules** menu (GM only) with the genre, Offer Every Genre, the optional rules (Desperate Actions, Action Wounds, Action Wound Treatment, Splitting XP, Rally Major Wounds) and the genre add-ons; these settings left the settings sidebar and keep their stored values. Each row cites its page.
- Choosing a new genre offers the rules it suggests (Superhero, Real World) in a window with Apply and Keep current.
- **Magic** add-on: the pickers, the wizard and the Compendium Browser also offer the fantasy genre abilities, items tagged `magic` (the magic foci) and fantasy artifacts, in any genre.
- A **Magic** label on abilities and items tagged Magic in the Compendium Browser and the pickers.
- Setting **Really Impossible Tasks**: difficulties and NPC and vehicle levels up to 15 in the task dialog, Roll Request, NPC initiative and the sheets.
- **Superheroes:** types have a **rank**; applying one asks the Superheroics Pool and writes the character's rank and Pool (removed with the type). The creation wizard has a **Power shifts** block, and the Abilities tab a **Superhero** panel (editable in Edit mode, with warnings). Power shifts are task dialog rows, ticked when they fit, with damage rows for Strength, Power and Single Attack. **Superheroics**: Effort + rank on its Pool (beyond 6 levels), **Push yourself** for two free levels and a moderate wound (taken with the costs, or by a card button), and +rank recovery points into that Pool.
- **Horror** add-on with **Horror Mode**: a banner above the chat log where the GM starts, raises, lowers (never under 2) and ends the GM intrusion range, each change announced in the chat; players see it while Horror Mode is on. A character's d20 at or under the range stored on the task is a GM intrusion like a 1 (no XP, no intrusion button); a reroll is read against the same range.

- Automation levels: the Automation menu picks **Assisted** (the default) or **Automated** and shows **Custom** when the groups match neither; Turn all on / off are gone. Assisted applies your own clicks to your own sheet and leaves die results on card buttons; Automated turns every group on. Any value can still be edited by hand and no button is required.
- The task dialog has a **Spend from Pool** box beside the cost; a cost spent at the roll shows on the card with **Refund**, used once.
- Automation groups **Apply damage on a hit** (a character's successful attack damages targeted NPCs and objects), **Prompt for defense** (an NPC attack opens the defense choice for the targeted character's player) and **Open requested rolls** (a request naming characters opens their roll dialogs), off in Assisted.
- **Undo** on the card for damage applied on a hit and defense results applied on their own, including a hazard on a visible roll request.

### Fixed

- After damage applied on a hit, a reroll that raises the damage says so on the card, and Apply damage adds only the difference; a target the automatic write didn't reach (or a write that failed) keeps the button.
- Undo after the GM reset a defense row no longer clears the new row's hit; the undone row says so and can no longer be taken.
- Several prompted defenses for one player open one after another; the Spend from Pool box is hidden when the roll costs nothing.

- Hold Shift while clicking a Pool, skill, ability, weapon or defense on a character sheet, or a hotbar macro, to roll without the task dialog (no Effort, no assets). Shift+E switches the sheet in front between Play and Edit. Both keys can be changed in Configure Controls.
- Dragging a character's usable ability, weapon, skill, cypher or artifact, or a Pool's roll button, to the hotbar makes a macro that does what the sheet click does; dropping it again reuses the macro.
- Character tokens show Might, Speed and Intellect as a ring around the token, with an icon for the worst wound and the skull overlay when dead. The ring follows the token's Display Bars option; NPC tokens keep the core bars. A client setting turns it off.
- Rulers label and colour distances as immediate, short, long, very long or beyond ("Short · 35 ft") on scenes measured in feet or metres, when dragging a token and with the measuring tool. A client setting turns it off.
- A short text floats over a token when its character's Pools or wounds, or its NPC's health, change ("−4 Might", "+Minor wound", "−3 health"), in the Pool or wound colour. It follows the token's Display Bars option. A client setting turns it off.
- Automation group **Mark dead characters defeated** (off by default): a character's combatants are marked defeated when it dies and unmarked when it stops being dead.
- Compendium Browser for GM and players (Browse in the Compendiums tab, Shift+B): tabs per Item category, filters per category, search, preview, double click to open, drag to a sheet. It follows Foundry's compendium and Item permissions.
- Recovery and artifact depletion cards carry their dice roll, so dice animation modules show those dice; a reroll on a task, recovery or depletion card adds its die to the card's roll and shows the new die through Dice So Nice when it is active.
- NPC sheet as a stat block: Motive, Environment, movement notes, a GM-only fold (Interaction, Use, Loot, GM Intrusion), a limited view with only the portrait, name and Description, and a health hint with a reset to level × 3.
- NPC attacks can inflict several wounds with one defense, a wound even on a successful dodge, Pool damage that ignores Armor and a level of their own; a new attack starts with the usual wound for the NPC's level.
- NPC modifications as rows of task and level: a character targeting one NPC gets them as unticked rows in the task dialog, and a ticked row sets the difficulty.
- An NPC at 0 health gets the core Dead status, removed when healed.
- Group GM intrusion from the Party sheet: each character picked gets 1 XP and shares none.
- Artifacts have a Form line and a Level formula (such as `1d6 + 2`), shown in place of the level until the GM fixes it with the GM-only **Roll level** button (a whispered roll); the description is labelled Effect on artifacts.
- Dropping a descriptor or focus on a character that already has one offers **Replace**, **Additional** and, for a focus, **Switch focus**: a switched focus stays as a former focus with its abilities, the new one offers lower-tier abilities; an additional focus takes two tier 1 abilities and later picks may come from either focus. The sentence lists every active focus.
- **Vehicle** actor: a level, an optional Armor and parts (body, control, power source, computer, weapon, shields), each damaged as an object after the vehicle's Armor, with only the shields open to attack while one stands. A broken or destroyed part posts a card with what it means; a broken body or weapon offers the GM a roll request preset to a Might hazard (difficulty 5, moderate wound). The sheet groups the parts by kind with steppers, hints, a status line and a folding reference of the maneuver difficulties. The task card's Apply damage works on vehicle tokens; vehicles are kept out of the combat tracker.
- A new world opens on a Cypher welcome Scene (the system's own background, without the core logo and lights) instead of core's.

### Changed

- Automation groups start at the Assisted level: spending costs, recovery results, character options, tier advance and removing used cyphers are on in a new world. **Cypher and artifact upkeep** is split into **Remove used cyphers** and **Roll artifact depletion**, and **Apply treatment results** is split from Apply recovery results; a world's stored upkeep value is ignored.

- The wizard, advancement picks and Item Awards choose through the Compendium Browser; the old item picker is gone.
- Verified on Foundry VTT 14.370.
- Task chat cards are more compact: the d20 total, the result and the damage share one line, and Reroll, GM intrusion and Change verdict are icon buttons (with a tooltip) beside the main action.
- The task dialog no longer has an "An ally helps" rule row: an ally's help is marked with the asset steps (it gives one or two assets, or none, depending on the helper).

### Fixed

- Artifact depletion reads "1 in 1d00" as a d100, "automatic" as depleted by its first use (no roll and no reroll; Mark depleted on the card with upkeep off) and ignores a note after the die or the dash. Before, these never depleted and the sheet warned.
- Pool and weight checkboxes in grant lists stay on one wrapping line under Foundry 14.370, which draws checkbox groups as a grid.
- `link-foundry` and the icon test also find Foundry installed per user (`%LOCALAPPDATA%Programs`), or at `FOUNDRY_PATH`.
- Running the creation wizard again replaces the items and background it added last time and puts back the skills it raised, instead of adding them twice.
- A character without a focus (or a Real World one) gets a warning, not an error, when taking a focus ability; a Real World character can't take a free genre ability.
- Desperate Actions count a wound value above its maximum as the maximum.
- Reveal skips a character deleted since it answered, and Reveal all goes on with the other rows.
- A cypher table result that links to a deleted item warns instead of giving a blank cypher; a Party draw with no table warns once; a deleted `cypherTable` setting no longer hides a module's table.
- An artifact's depletion die is limited to 100 dice of up to 1000 faces.
- The task dialog hides a rule row tied to another stat (such as the Speed-only armor row on a Might task).
- With Apply recovery results on, a successful Treat card says the wound was healed.
- The creation wizard's skill fields show their own scrolling list inside the window (typing narrows it), and the type's backgrounds are a list of choices instead of a dropdown.

### Changed

- The optional Action rules are world settings of their own (Action Wounds, Action Wound Treatment, next to Desperate Actions), so the GM can use them in any game. The "Real world (action)" genre is gone: a world that used it becomes Real World with both settings on.
- New worlds are manual: nothing is written to a sheet as a side effect until the GM turns on the matching Automation group. Existing worlds become manual too; Turn all on brings back the old behaviour.
- The system is now called **Cypher** (id `cypher`, previously `cypher-2026`). Worlds created with the old id must be pointed at the new one; world settings and flags stored under the old id are not migrated.
- Development files live outside this repository.
- The system ships with no compendia and works without any module: create your own content as world Items. A content module can name a default cypher table in its manifest (`flags.cypher.cypherTable`). The content generator and its tests left the repository.
- The character sheet and the setup screen show the "Compatible with Cypher" logo, and the license carries the Cypher Open License's legal text.

- Manual mode: with Pre-check rule rows off, the detected rows (weapon, armor, wounds) still show in the task dialog, unchecked; the card lists the ones left unticked ("Not ticked: �"). Roll All whispers the GMs who was wounded and left unhindered in initiative.
- Manual mode: a successful Treat no longer heals by itself when Apply recovery results is off; the card shows **Heal** (one click, once), and a reroll shows or hides it.

### Added

- Cards keep a written trace of what was applied by hand: Spent N, the lucky shot's XP, Pool damage taken, Removed (cypher), Not depleted, the ten-hour rest's "major wound stays", and every die of a recovery roll.
- New items get a specific icon from Foundry's own library instead of the generic bag: by keyword in the name (weapons, armor, gear), weapon family or range, armor weight, cypher kind, and otherwise one icon per item type (one for every ability). A new Party gets a banner. When the world loads, items and Parties whose image the system set by itself get the current icon, the one of their compendium entry when they came from one; a chosen image is never replaced.
- Splitting XP setting (optional rule): half and half, or by where the XP came from. The sheet shows a reminder; no spend is blocked.
- Automation: a GM settings menu with seven groups (spend costs, defense results, recovery results, character options, advance tier, pre-check rule rows, cypher and artifact upkeep), all off by default, with Turn all on/off. With a group off, the card or the sheet shows the result with a one-shot button that applies it; with Pre-check rule rows off, the detected rows (weapon, armor, area, wounds) are left out of the task dialog and the steps go in Other easing or hindering steps. Wound hindrance is now a rule row in the task dialog.
- Item sheets edit the last three fields only pack data could set: genres on every item, Pool choices on sentence items, and equipment choices ("one light weapon") on a type's bundle and a focus's equipment.
- Take the attack: a button on an NPC attack card, after a character takes the hit. Another character takes it instead, with one more minor wound, and the first gets the hit back.
- Non-rest recovery: a shield beside the recoveries spends one with no points and no wounds removed, with an optional stat defense.
- Task dialog: an unchecked row on every defense for guarding, and rule hints on the asset and other-steps fields for help and distraction, which stay by hand.
- Recovery: a card with the roll, and a window to split the points across the Pools as the player likes. Recovery and depletion rolls can be rerolled for 1 XP from their cards.
- Lucky shot: a row in the weapon attack dialog (1 XP, hindered by four steps).
- Party: a `party` Actor, opened by the GM and players from the Actors directory, with a table of the group (Pools, wounds, recoveries, cyphers, XP and story awards to the marked characters), an Advancement & Arcs tab, a hidden Item Awards tab and a Claims tab. Players see full details only for their own characters. They claim revealed items, the GM settles ties by choosing or rolling, and one Award button delivers everything. The old inventory setting migrates once on the active GM's ready.
- Character sheet: a Spend button replaces the XP steppers in Play mode, with a choice of player intrusion, reroll, lucky shot (1 XP each) or Other with any amount. It also proposes player intrusions, which no longer have their own button or a description box.
- New characters have linked tokens, so what happens to a token reaches the actor, its sheet and the Party Sheet.
- Roll Request: the GM asks one or more characters for a task or a hazard roll from the token tools, with the difficulty visible, hinted or hidden, and reveals concealed results and their consequences from the card.

### Fixed

- A shield defense is titled "Block with {shield}". A roll request with one row waiting shows only that row's Reveal. In the item picker a double click chooses an entry. The progress card's Advance button goes once the tier was advanced from the sheet.

### Changed

- Player intrusion: the card asks the GM to Accept or Refuse, and the XP is spent only on Accept.

### Fixed

- Advancement: with Advance tier off, a fifth advancement could be bought in a tier whose four were done. Buy now waits for Advance to tier N.
- Character sheet: a Pool value typed in Play mode no longer stays above the maximum.
- Item sheet: Play mode benefits left out Pool choices, such as "+2 Speed / Might".
- NPC attack card: the defense buttons stayed disabled after cancelling the dialog.
- Task card: free Effort was counted twice in the Effort shown on the list's title.

### Documentation

- Phase 7c: README rewritten in English (features, installation, compendia build, development, layout) and a new user guide, `docs/USER-GUIDE.md`.

### Changed

- Item sheets: a one-line header in every family, with Play/Edit in the window title bar and a fade under the header. Mechanics come before the description, and flavor is set apart. Cyphers read Cypher, Manifest Cypher or Power Boost Cypher, with power and NS icons beside the name and a small level.
- Compendia: descriptions no longer repeat what the item sheet shows. Rebuild the packs to get them; items already in a world keep their old text.
- Rolls from the sheet start with the difficulty not announced: the card shows the die and steps, and the GM rules with Success or Failure buttons. Picking a number still resolves the roll at once, and treatment and the rest roll for a major wound keep their set difficulty.
- Roll Request: a visible request's dialog states the difficulty and target number the GM set, instead of a row of disabled choices.
- NPC attack card: the defense dialog states the difficulty and target number from the NPC's level, so the player can no longer change them.
- Roll Request: Hazard is now a switch with a framed panel. Defense takes the Stat's place in the same row, wounds have an explicit None, the Pool damage stat stays off until there is an amount, Area fades on a stat defense, and a line sums up what a failure costs.
- Character sheet: tooltips with the rule of each wound, recovery and advancement; the recovery roll moved to the Recoveries title; hovering a wound box no longer changes its fill.
- Task dialog and card: every eased and hindered step names its source (skill, assets, Effort, armor, area attack, wounds, other). Worn armor and area attacks on block and dodge are now pre-checked rule rows instead of hidden values in the manual steppers. The card's list is always titled Details, and the skill moved to the card's header.
- Character sheet: wound capacity editable in Edit mode, and Weapon Use / Armor Use shown in the Equipment tab (toggled in Edit mode), as on the official sheet.
- NPC sheet: creature card layout (band with `level (target number)`, pinned health and quick damage, stat block lines in book order, Notes fold) and a new Combat field; replaces the Apply Damage dialog and the health steppers.
- Item sheets: five visual families drawn from the rulebook (Sentence banner, Ability glyph line, Skill box, Cypher catalogue entry, Equipment number blocks), each with its own accent, header and part order.
- Phase 8a: book-style motifs (double-rule headings, stepped header band, cut-corner right-column panels, rail dash, hatched Tier tag), colour tokens, 24 px steppers, keyboard-activatable portraits, tablist rail, wound tooltips, Apply damage disabled after success.
- Phase 7b visual theme: dark theme split into `styles/tokens.css`, `base.css`, `character.css`, `npc.css`, `chat.css`, `items.css`, `apps.css` (replaces `styles/cypher.css`).
- Character sheet: header band, Pool cards with ring gauge, Edge hexagon and +/− steppers, left tab rail, right column with wounds, recoveries, cypher limit and intrusions; XP editable in Play mode.
- NPC sheet, chat cards, item sheets, item picker, character creator and dialogs restyled on the same tokens.
- Accessibility: labelled icon-only buttons, keyboard-reachable clickable names, visible focus everywhere, AA text contrast, reduced-motion support.

### Fixed

- NPC sheet with attacks failing to render in Play mode; empty NPC health bar; raw keys in the NPC Move select; item sheet body clipped at small heights; task roll breakdown not expanding.

### Added

- Rules engine: task resolution (skill, assets, Effort, hindrance), Edge, special rolls, attack damage, defenses with armor, NPC and object damage, recoveries, rest, rally and treatment, with unit tests.
- `TaskRoll` and a task dialog (`DialogV2`) with live difficulty and cost preview.
- Actor actions: `rollTask`, `rollDefense`, `spendPoints`, `applyDamage`, `takeWound`, `healWound`, `rally`, `treat`, `useRecovery`, `resetRecoveries`; `Item#roll` for skills, abilities and weapons.
- Initiative: PCs roll Speed (±3 per step), NPCs use their target number, ties go to PCs.
- World settings: genre (treatment times) and rallying major wounds.

## [0.1.0]

### Added

- System manifest for Foundry VTT v14 (`cypher`).
- Actor types `character` and `npc`; Item types `type`, `descriptor`, `focus`, `species`, `ability`, `skill`, `cypher`, `artifact`, `equipment`, `weapon`, `armor`, each with a `TypeDataModel`.
- `CONFIG.CYPHER` with stats, task difficulties, skill levels, wound severities, ranges and recoveries.
- Pure task helpers (target number, Effort cost, Edge) with unit tests.
- Localization: English, Português (Portugal), Português (Brasil).
- Tooling: ESLint, Prettier, Vitest, Foundry type links, release workflow.
