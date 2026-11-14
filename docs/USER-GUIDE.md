# User guide

How to run a game with the Cypher system. It assumes you know the Cypher System rules. The system suggests and never enforces: it shows every sum, cost and rule, and by default it writes nothing to a sheet unless someone clicks to apply it (see [Automation](#automation)). Everything can be fixed by hand.

## World setup

Open **Game Settings → Configure Settings → Cypher**:

| Setting                | Effect                                                                   |
| ---------------------- | ------------------------------------------------------------------------ |
| Rules (menu)           | GM only. The world's genre, optional rules and genre add-ons (see below) |
| Content Sources (menu) | GM only. Picks which Item compendia feed character creation              |
| Cypher table           | A RollTable used to draw random cyphers                                  |
| Automation (menu)      | GM only. Which side effects the system applies on its own (see below)    |

### Rules

**Configure Rules** (GM only) holds three sections. Each row's hint names the page of the book it comes from.

| Rule                    | Effect                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Genre                   | Sets the suggested time to treat wounds and which compendium content is offered in the browser and wizard                                                                                                                                                                                                                                                             |
| Offer Every Genre       | Shows items from every genre instead of only the world's genre                                                                                                                                                                                                                                                                                                        |
| Desperate Actions       | Optional Action rule: one reroll per round without XP for a badly wounded character (a reminder on the card)                                                                                                                                                                                                                                                          |
| Action Wounds           | Optional Action rule: two more minor wounds and one more moderate wound, added by the character creator                                                                                                                                                                                                                                                               |
| Action Wound Treatment  | Optional Action rule: treatment takes a Last action, one minute or ten minutes, whatever the genre                                                                                                                                                                                                                                                                    |
| Splitting XP            | Optional rule: half and half, or by where the XP came from. Only a reminder on the XP label and the Advancement tab                                                                                                                                                                                                                                                   |
| Rally Major Wounds      | Allows rallying a major wound (a superhero genre rule), costing 10 Might                                                                                                                                                                                                                                                                                              |
| Really Impossible Tasks | Difficulties and NPC levels up to 15 (superhero games): the task dialog, Roll Request and NPC/vehicle sheets go to 15                                                                                                                                                                                                                                                 |
| Weakness                | The creation wizard's Pools step offers a weakness of 1 in one stat for +1 Edge in another (see [Drawbacks](#drawbacks-and-other-table-rules))                                                                                                                                                                                                                        |
| Graduated Success       | The task card names the difficulty a roll beat when it is higher or lower than the one rolled against: "Also beats difficulty 5 (1 higher)", "Would have beaten difficulty 3 (1 lower)". The number is on the scale the GM set the difficulty on; what it gives is the GM's call. Not shown on attacks, defenses, routine tasks or tasks with no announced difficulty |
| Magic                   | Genre add-on: the pickers also offer the fantasy genre abilities, the magic foci and fantasy artifacts, in any genre                                                                                                                                                                                                                                                  |
| Horror                  | Genre add-on: the Horror Mode banner above the chat, read by task cards                                                                                                                                                                                                                                                                                               |

Saving a new genre offers the rules that genre suggests (Superhero: Rally Major Wounds and Really Impossible Tasks; Real World: Action Wounds and Action Wound Treatment) in a small window listing each rule's current and suggested value. **Apply** sets them, **Keep current** changes nothing; no window opens when the rules already match. Every rule can still be changed by hand afterwards.

Abilities tagged Magic show a **Magic** label in the Compendium Browser and the pickers. Nothing is hidden: in Swords & Sorcery the GM may forbid them, and in a Historical game a fantasy type takes them only with the Magic add-on.

By hand, with no setting:

- **Fantasy cypher limit:** the GM's Guide suggests a fantasy character's cypher limit go up by 1 at tiers 1, 3 and 5. Raise **Cypher Limit** in Edit mode when the character reaches those tiers.
- **Magic that doesn't count toward the cypher limit:** when the GM rules that some magic items are exempt, raise the character's Cypher Limit by as many in Edit mode, and lower it again when they go.

### Superheroes

A **type with a rank** (rank 1–5, set on the type's sheet in Edit mode) makes a superhero.

- **Applying the type** asks the **Superheroics Pool** (Might, Speed or Intellect), for every rank; the type's Superheroics points go to that Pool. The character's rank and Superheroics Pool are written with the type's other benefits and go back to what they were when the type is removed.
- **Creation wizard.** With a superhero type, the Sentence step asks the Superheroics Pool and the Pools step shows a **Power shifts** block: a counter per category, the targets (Single Attack's kind of attack, Savant's two skills, Power's ability) and warnings when the total differs from the rank's number (2 at rank 1 up to 6 at rank 5) or a category has more than 3. Warnings never block: the GM may change the number.
- **Superhero panel** at the top of the Abilities tab: rank, Superheroics Pool and the power shifts above 0 with their targets. In Edit mode every value can be changed by hand, with the same warnings; the panel is offered there only in a world whose genre is Superhero, or for a character that already has a rank, a Superheroics Pool or power shifts.
- **Power shifts in rolls.** Each category with shifts that can apply shows as a row in the task dialog: Accuracy (attacks), Dexterity (Speed tasks, dodge, initiative), Intelligence (Intellect tasks and defense), Resilience (Might tasks, block), Strength (Might tasks; +3 damage per shift on attacks), Power (+3 damage per shift on an ability), Single Attack (eased and +3 damage per shift), Savant (two skills). A row is ticked when the system knows it fits (Accuracy on a weapon attack, Dexterity on a dodge, Speed defense or initiative, Intelligence on an Intellect defense, Resilience on a block or Might defense, Strength damage on a melee weapon, Power, Single Attack and Savant when the ability, weapon or skill name contains the target), with the **Pre-check rule rows** automation on; the others are left for the player to tick. Damage rows add to the attack's damage; an ability carries no damage on the card, so the row is listed there for the player to add. Defenses rolled from card buttons use the ticked rows too.
- **Superheroics.** On the Superheroics Pool the Effort you can apply is Effort + rank, and a task may take more than 6 levels up to that number. **Push yourself** (a checkbox next to Effort, on that Pool only) gives two free levels of Effort, within that Pool's limit, for a moderate wound. The wound is a cost: taken at the roll with **Spend from Pool**, otherwise the card has a **Take the push wound** button (and spending the cost from the card takes it too). A 20 gives the points back but not the wound. When the moderate wounds are full the box's tooltip says the wound becomes major. Each recovery adds rank points to the Superheroics Pool only (shown on the recovery card; points that don't fit are lost).

By hand, with no setting:

- **Flight, Healing, Increased Range and Prodigy** shifts have their own rules and make no rows; the panel shows a reference line. Healing's extra one-action recovery: untick the used box by hand.
- **Adapting another genre's type** into a superhero: in Edit mode, set rank, Superheroics Pool and power shifts, and replace the Pool points by hand.
- **Armored Body** needs rank 2 or more: nothing checks it.
- **Power boost cyphers** (one more shift for a round): tick the row or add the steps by hand for that roll.

### Horror

With the **Horror** add-on on, a banner sits at the top of the chat log.

- **Horror Mode.** The GM sees **Start** while it is off. Start sets the GM intrusion range to 1–2; **+1** raises it (there is no maximum), **−1** lowers it but never under 2, and **End** turns it off. Each change posts a short line in the chat so everyone knows. Players see the banner only while Horror Mode is on. Raising the range is always the GM's call: the system never escalates by itself.
- **Task cards.** A character's roll (a task or a defense) stores the range in force when it is rolled. A d20 at or under that range is a GM intrusion just like a 1: the card says "GM intrusion! (Horror Mode, 1–N)", there is no GM intrusion button and no XP, and the task still succeeds or fails as usual. A reroll is read against the same stored range, so a die above it takes the intrusion away. NPC rolls and initiative are not affected.
- **Shock**, by hand: send a **Roll request** for an Intellect defense with the difficulty set to the shock level and **Pool damage** set to the same level. If the GM prefers the "lose control for a round" result instead, leave Pool damage at 0 and narrate it.
- **Madness**, by hand: when shock damage empties the Intellect Pool, lower the Intellect maximum by 1 in Edit mode, then the character recovers 1d6 + tier Intellect points (roll it and add them). A partially insane character's changes (Pool, Edge, skill) are also made in Edit mode.

## Your own content

The system ships with no compendia. To play, create your content as Items in the Items directory: descriptors, species, types, foci, abilities, skills, equipment, weapons, armor, cyphers and artifacts. The creation wizard and the Compendium Browser offer every world Item, along with any Item compendia you have.

- A type, focus, descriptor or species lists what it gives (Pool bonuses, Edge, skills, abilities, equipment) in Edit mode on its sheet. Drop abilities and items on those lists.
- **Add Pool choice** gives points the player puts in one of the Pools you tick, for "+2 to Might or Speed". The wizard and the sheet ask which one.
- **Add a choice**, on a type's bundle and a focus's equipment, lets the player pick an item when the character is created: a weapon, armor or equipment, with weights and weapon families to narrow it. If no item answers the filter, the list is empty and the wizard still finishes, with a warning.
- Every item has **Genres** in Edit mode. Leave it empty for an item that fits every genre; a tagged item is hidden from the browser when the world's genre doesn't match it, and the GM can show it anyway.
- An item whose `flags.cypher.tags` includes `magic` (set by a content module) is offered in any genre while the Magic add-on is on, and shows the Magic label.
- An artifact has a **Level**, a **Form** (one line on what it looks like), its **Effect** (the description) and a **Depletion**. When the level is a roll such as `1d6 + 2`, write it in **Level formula** and leave Level empty: the formula shows in place of the level, to everyone. The GM fixes it with the die button beside it (**Roll level**): the roll is whispered to the GMs and the result goes into Level. Rolling again replaces it, and Level can always be typed by hand. Text that is not a roll ("Varies") shows as written, with no button.
- To draw cyphers, create a RollTable whose results link your cyphers, and choose it in the **Cypher table** setting. A content module can also name a default table in its manifest, under `flags.cypher.cypherTable`; the setting wins.

### Compendium Browser

**Browse** at the top of the Compendiums tab (or Shift+B, rebindable in Configure Controls) opens the Compendium Browser for everyone. Tabs list Types, Descriptors, Foci, Species, Abilities, Skills, Cyphers, Artifacts and Equipment; the left column filters the tab (abilities by tier, origin, cost Pool and activation; cyphers by kind; artifacts by level; equipment by type, weight, price and weapon family; every tab by source), the search field narrows by name, and a click shows the item on the right. Double click opens its sheet; drag an entry onto a sheet, the Party or a journal.

Each user sees only what Foundry lets them see: compendia whose permission hides them from a role don't appear for that role, and world Items follow their own permissions. The cog (GM only) opens Content Sources, which also limits the wizard. The browser remembers its tab, filters and search until you reload.

The wizard, the advancement picks and the Party's Item Awards open the same browser locked on what they need, with a **Choose** button; double clicking an entry or dropping an item on the window also chooses it.

## Characters

### Creating one

Creating a character opens the **creation wizard** (it can be reopened from the sheet while the character is not marked as created). Five steps: Sentence, Pools, Skills, Equipment, Summary. Warnings (for example overlapping skills or unspent extra points) never block you; the GM may allow exceptions.

The sentence is "I am a/an [descriptor] [species] [type] who [focus]". Dropping a descriptor, species, type or focus on the sheet replaces the previous one, applies its benefits (Pool bonuses, Edge, skills, abilities, wounds) and reverses them exactly if you remove it.

A character can also be started above tier 1: create it at tier 1, award the XP and buy the advancements. For a character who begins with no type or focus at all, create a Real World character (a profession) and later drop a type, and then a focus, on the sheet.

### The sheet

- **Header:** portrait, name, sentence, Tier, Effort, XP, and the **Play / Edit** lock switch among the window buttons (top right).
- **Play mode** locks the structural values (Pool maximums, Edge, Effort, Tier, XP, cypher limit, recovery bonus). Pool current values stay editable with +/− or by typing, up to the maximum. **Spend**, next to XP, spends XP: pick a player intrusion, a reroll or a lucky shot made without a card (1 XP each), or Other with any amount. Nothing is typed; say what it is for at the table.
- **Edit mode** unlocks everything, for building or correcting by hand. Here a Pool can be typed above its maximum, for Perfected Form.
- **Pool cards:** current/max with a ring gauge, Edge, and a roll button per stat. Might has a **Block** button and Speed a **Dodge** button.
- **Right column** (always visible): wounds, rally and treat buttons, recoveries, cypher limit.
- **Tabs** (bookmarks outside the window's left edge): Abilities, Skills, Cyphers, Equipment, Arc & Advancement, Notes, Effects. The sheet has no title bar: drag it by the top strip of its header, where the window buttons are.

### Wounds and recoveries

- Click an empty wound box to take that wound, a filled box to heal it. Wounds hinder tasks (a **Wounds** row in the task dialog) and a character with all major wounds is dead.
- **Rally** and **Treat** are listed by severity; the tooltip shows the cost. Major rally only appears if the setting is on.
- **Recoveries** (one action, ten minutes, one hour, ten hours) roll 1d6 + tier + bonus and remove wounds as the rest rules say (with Apply recovery results off, **Apply recovery** on the card does both, against the Pools at that moment). A card shows the roll and a window asks how to split the points across the Pools; if you close it, **Distribute** on the card opens it again. With room in a single Pool the points go there on their own, and points no Pool has room for are lost. **Reroll** (1 XP) on the card keeps the better die, and a better one adds the difference to split. Using the one-action recovery as your last action gives +2. **Reset** clears the used marks.
- **Non-rest recovery:** the shield beside the Recoveries title spends a recovery against an ongoing effect, with no points and no wounds removed. Pick the recovery and, if you get a new defense, its stat. Cancelling that defense spends nothing.

### Abilities, skills and items

- Every item row works the same way: a click on the **name** opens or closes the description in the row, the **icon** does the item's action, and a **right click** (or the row's ⋮ button) opens a menu with Expand, Open item, Send to chat and Delete.
- The icon shows its action on hover: a d20 rolls an ability, skill or weapon (abilities pay their cost from the indicated Pool), a wand uses a cypher and a bolt uses an artifact. Items with no action, such as armor or a perpetual ability with no cost, have a plain icon.
- **Equipment tab:** equip and unequip weapons, armor and shields. Armor and shields eased or hindered defenses are applied from what is equipped.
- **Cyphers tab:** the count against the cypher limit (a warning shows above it), the wand on a cypher's icon (posts it to chat and removes it, or offers **Remove cypher** on the card with upkeep off) and, for the GM, **Draw random cyphers**. An artifact's icon uses it; the card rolls depletion where the artifact has a depletion line (for example "1 in 1d6").

## Rolling tasks

Any roll opens the **task dialog**: stat, difficulty, skill, assets, Effort (to ease, to add damage or to make the action free) and extra easing or hindrance. A live preview shows the final difficulty, the target number and the cost. A **Rules** section lists the rules it detected (light or heavy weapon, weapon or armor you are not trained in, wounds, area attacks, ignores Armor, an ally helping) with the reason. With Pre-check rule rows on they arrive checked; off, they arrive unchecked and you check what applies. The card lists detected rows left out.

- A roll made from the sheet starts with its difficulty **not announced** (the **?** choice), since the GM doesn't have to tell it. The card shows the die and the steps eased and waits: the GM clicks **Success** or **Failure**, and an attack's damage appears after a success. **Change verdict** clears the ruling, and a reroll asks for a new one. If the GM says the difficulty, pick its number and the card shows the outcome at once. Treatment and the rest roll for a major wound keep their set difficulty.
- Final difficulty 0 is a routine task: no d20, the card says "Routine: automatic success", and the GM can still intrude.
- Effort above your Effort score is refused. Edge is applied once to the total cost.
- A natural 1 and 17–20 trigger the special roll results; a 20 makes the action free and refunds the cost (or, with Spend from Pool unchecked, removes the card's Spend button).

### Hotbar macros

Drag an ability you can use, a weapon, a skill, a cypher or an artifact from your character sheet to the hotbar, or a Pool's name on its card. The macro does what clicking it on the sheet does: it opens the task dialog, or uses the cypher (after asking) or the artifact. Dropping the same thing again reuses your macro. Only the character's owners get these macros; any other drop makes Foundry's usual macro, which opens the sheet. If the item is later deleted, the macro says so.

### Keyboard shortcuts

Hold **Shift** while clicking a Pool, skill, ability, weapon or defense on a character sheet, or a hotbar macro, to roll at once without the task dialog: no Effort and no assets, with the suggested rule rows as the dialog would tick them. Cards from a roll request keep the dialog. **Shift+E** switches the sheet in front (character, NPC or item) between Play and Edit, where you may edit it; it does nothing while you type in a field. Both keys can be changed in Configure Controls.

### The task card

The header shows the difficulty before and after easing. The line below it opens the list of everything chosen in the dialog (values at zero are left out).

Besides the result, the card offers buttons by who may use them:

- **Apply damage** to the targets marked at roll time (selected tokens as fallback). For NPC targets Armor is applied; for PC targets you choose which Pool. Ignores-Armor is passed along.
- **Minor / major effect** on a 19 or 20.
- **Reroll** (1 XP): keeps the better d20. An artifact card has it too when the depletion roll spends the artifact: any roll outside the range saves it.
- **Lucky shot** (1 XP): a row in the Rules of a weapon attack, for a foe whose location you don't know. The attack is hindered by four steps, and the XP goes when you roll.
- **GM intrusion** (GM only, once per card).
- Click the roll to expand its breakdown.

### Roll requests

The GM asks for a roll with the **Roll Request** button (d20 icon) in the token tools of the scene controls. Every choice is a button you click directly. Selected tokens fill in who rolls and a targeted NPC or object sets the difficulty to its level; everything stays editable. A difficulty's name is in its tooltip and beside the row.

- **Difficulty shown:** Visible (the player's dialog states the difficulty and target number, with nothing to change), Hint (the player reads your text instead of the number) or Hidden.
- **Hazard:** open this fold for a trap, poison or gas: choose a wound (click it again to clear it) and/or Pool damage, and which defense applies. The Pool field goes away, since the defense decides it. A failed defense takes the consequence.

The card has one row per character, and only that character's owners (and the GM) can answer. With nobody chosen, the card is open: anyone with a character clicks it and answers once, with their assigned character or the token they have selected, and a row appears for each answer. Each answer posts the normal task card. Cancelling the dialog frees the row.

With Hint or Hidden, the player sees the die, its special results and the steps eased, not the difficulty, target or outcome. The GM sees everything and uses **Reveal** on a row or **Reveal all**; a hazard's consequence applies then, once. Rerolls are open until the Reveal, so use the shield button up front on a concealed hazard: the usual shield prompt would give away the result. The GM can reset a row to ask again; a consequence already applied stays and is fixed on the sheet.

If a player picks another Pool, the card says so. Nothing stops it: that's for the table to discuss.

Hiding is a courtesy: the data is in the message, so a curious player could read it from the console.

## Intrusions and XP

- **GM intrusion** from a task card, or from the bolt on a character's row in the Party tab: the player gains 2 XP and picks on the card who gets 1 of them. With no other player, the affected player keeps both. A free intrusion costs no XP. The player cannot refuse a GM intrusion.
- **Group GM intrusion:** the button in the Party table's header picks the characters it affects (the marked ones, or everyone); each gets 1 XP and shares none, with the usual card.
- An intrusion on a routine task (no roll) is posted by hand, from the character's row in the Party tab. If it takes away the automatic success, ask for a normal roll from the sheet at the task's original difficulty, with a target number of at most 20. The system doesn't make this roll for you.
- Small hazards that are part of the scene (debris, a crowd scattering) and give no XP need no card: describe them, then use a real GM intrusion when things escalate.
- **Player intrusion** (Spend next to XP, or React on the GM intrusion card): posts a proposal; the player says by voice what it changes. The 1 XP is spent only when the GM clicks Accept; on Refuse nothing is spent. As a reaction it improves the situation and does not undo the GM intrusion.
- XP and advancement are in the **Arc & Advancement** tab.

## Advancement and arcs

- Four advancements per tier, 4 XP each: capabilities, perfection, effort, skill (and one "Other"). The **Buy** buttons open a dialog; each purchase posts a short progress card. After four the character advances a tier (with Advance tier off, through **Advance to tier N**; nothing more can be bought until then), receives resource points and picks up free focus and genre abilities (shown as pending until chosen).
- **Changing the sentence in play.** Dropping a descriptor or focus on a character that already has one asks how it joins:
  - **Replace** (the default) swaps it for the one held and takes back what that one gave. Use it to correct a choice, or to switch descriptor.
  - **Switch focus** keeps the old focus as a _former focus_: its abilities stay, marked "Former focus" on the Abilities tab, and it leaves the sentence. The new focus offers one ability of a tier lower than the character's now, and its later picks (a new tier's free pick or "Other → Focus") also stay below the character's tier.
  - **Additional** keeps the one held. An additional descriptor brings its usual benefits; an additional focus asks for two of its tier 1 abilities and joins the sentence ("who X and Y"). Later focus picks may come from either focus.
  - A switch or an additional focus takes the place of the tier's free focus pick if one is waiting; if none is, the dialog warns (these changes normally come on reaching a new tier) and lets you go on. With **Apply character options** off the mode is kept on the item until **Apply benefits**.
  - A switched or additional focus's extra equipment is not added: give it by hand. The game's guidance on what such a change is worth in XP is advice for the GM; the sheet charges nothing.
- **Physical transformations** and similar story rewards have no feature: add the ability, or an Active Effect, by hand. As a rough guide, a small change is worth about one advancement (4 XP) and a large one about a tier.
- **Character arcs:** the first is free, further ones cost 1 XP. The GM moves an arc through step, climax and resolution; the player can start or abandon an arc.

### Drawbacks and other table rules

- **Weakness:** a negative Edge is a weakness. With Edge −1 in Speed, every Speed action that spends points costs 1 more (the task dialog and the card show the full cost); an action that costs nothing stays free. Type it in the Edge hexagon in Edit mode, or turn on the **Weakness** rule and let the wizard make the trade. The wizard warns, and never refuses, when the weak stat already has Edge or when no Edge is taken in exchange (pick "Something else" when the GM gives an extra ability instead, and add it by hand).
- **Other drawbacks** (a hampered sense, limb or movement) have no feature: add the hindering steps in the task dialog when they apply, and add the extra skills or ability the drawback paid for by hand. To buy a drawback off, lower XP in Edit mode; it uses no advancement box.
- **Lasting or permanent damage** and a character spared from death: the GM decides. Leave the wound box filled (don't rally, treat or recover it) and write a note; for something permanent, lower a wound maximum or use an Active Effect.
- **Ammo and limited-use gear:** use the item's Quantity.
- **One character attacking another:** both roll from their sheets and compare by hand.
- **Identifying an artifact:** send a Roll request for Intellect at the artifact's level; keep the artifact on the GM's side until it is identified.

## Party

The party is an Actor of its own type, created by the system when the world has none. The **Party** button in the Actors directory opens its sheet, for the GM and for players. It can't be placed on a scene.

**Members:** drop a character on the sheet to add them, and use the button on their row to remove them. Characters with a player owner who aren't members show in a line under the table, with a button to add them.

**What each person sees:**

| Tab                | GM                                           | Player                                                        |
| ------------------ | -------------------------------------------- | ------------------------------------------------------------- |
| Party              | Full table, marks, story award, Roll Request | Full row for their own characters, a reduced row for the rest |
| Advancement & Arcs | Yes                                          | No                                                            |
| Item Awards        | Everything, hidden rows greyed out           | Only the revealed rows, to claim                              |

A reduced row shows the portrait, name, player, Tier, sentence and one word for the condition: Dead, Hindered, Wounded or Unhurt. This is a filter in the interface: a player's console can still read the documents.

- **Party:** one row per character with Pools, wounds, recoveries (filled when still available), cyphers against the limit and XP, updated live. Click a name to open the sheet. The bar below the table gives a story award (+1, +2, +3) to the marked characters and opens the Roll Request with the marked characters checked.
- **Advancement & Arcs:** each character's tier, advancements of the tier and arcs, where you mark arc progress.
- **Item Awards:** what you hold for the group. **Add** draws from a table, chooses a cypher or adds an item; you can also drop an Item on the tab. New rows are hidden: greyed out, under the revealed ones, and players don't see them. Mark them one by one or with the box in the header, then **Reveal selected** shows them to the players and posts a card with a button that opens the tab. Nothing opens by itself. The `⋯` button on a row has Give to… (see Claims) and, on a hidden row, Reroll (when it came from a table) and Discard, or Hide again on a revealed one.
- **Claims:** on a revealed row, players click **I want it** and, when finished, **I'm done choosing**. Sole askers win without a click. Two or more with no winner are a tie: click a candidate or **Roll** (a d20 each, highest wins, the tied reroll; this is a table tool, not a rule). **Roll all ties** does every tie on one card. On a revealed row, **Give to…** in the `⋯` menu makes that character the winner instead, so it still goes out with the others; on a hidden row it gives the item at once, in private. A cypher that would go over the limit warns on the candidate, and on the card for the GM (p. 253), without blocking.
- **Award N items** gives every settled row to its winner, whoever is still choosing, on one public card. Rows nobody asked for are hidden again and ties stay. **Hide again** takes one row back and **End claims** hides them all.

The marks and the selection stay when you close the sheet, and are lost when the page reloads.

### Effects

An **Active Effect** changes numbers of a sheet for as long as it lasts, without touching the stored values: switch it off or delete it and the sheet is back as it was. The **Effects** tab lists them in two groups, **Active** and **Inactive**, each row with its name and one line saying where it comes from and when it ends (or why it is inactive).

- **Switch:** turns an effect off and on. It works in Play mode. An effect its item keeps off (see below) has no switch.
- **Row menu** (right click or ⋮): **Edit**, **Send to chat** and **Delete**. Edit and Delete need Edit mode, as does **+**, which adds an effect to the character. An effect that comes from an item is edited and deleted on that item's sheet; Edit on its row opens the item.
- **Items:** every item sheet has an **Effects** section. An effect placed there reaches whoever holds the item. For a weapon, armor or shield it only counts while the item is equipped; a depleted artifact and a broken shield give nothing. The list shows such an effect as inactive, with the reason.
- **What an effect can change:** in the editor's Changes tab the key field suggests the supported ones. For a character: each Pool's maximum and Edge, Effort, the wound boxes of each severity, the recovery roll bonus and the cypher limit. For an NPC: level, Armor and maximum health. Use the **Add** type with a positive or negative number. An effect with no changes is a note with a name, a description and an end.
- **In Play mode** the sheet shows the numbers with the effects applied, underlined with dots where they differ from the stored ones. Edit mode shows and edits the stored values.
- **A lowered Pool maximum:** the books do not say what happens to the points above it, so this is the system's own choice, and you can always set the numbers by hand. While the effect lasts the Pool's current value is capped and shown read-only; when it ends, the stored value comes back. Points spent or recovered meanwhile start from the capped value. An effect that raises a maximum adds no points.
- **Ending on a recovery:** in the editor's Duration tab, **Expiry event** offers "Ten-minute or longer recovery", "One-hour or longer recovery" and "Ten-hour recovery", with the duration value left empty. Using that recovery, or a longer one, removes the effect when you click it, before the roll, and the recovery card lists what ended. The one-action recovery and **Reset** end nothing. A non-rest recovery is not automated: end its effects by hand, with the switch or Delete. With the automation group **End effects on a recovery** off, the card shows an **End effects** button instead.
- Durations in rounds, turns or time are core Foundry's own; an effect whose duration runs out is removed.
- **Effects on rolls:** four change types in the editor's Changes tab put a row in the task dialog instead of changing a number: **Ease**, **Hinder** and **Asset** (the value is a number of steps) and **Damage** (points added to an attack). The key says which rolls get the row; the key field suggests them:
  - `all`: every task; `might`, `speed`, `intellect`: tasks of that stat;
  - `defense`, `defense:might`, `defense:speed`, `defense:intellect`: defense tasks;
  - `attack`, `attack:melee`, `attack:ranged`: attacks; `initiative`: the initiative task;
  - `item`: only rolls made with the item that holds the effect (a weapon that eases its own attacks);
  - any other text is a tag compared with the skill's name: `climbing` gives a ticked row on a Climbing roll and an unticked row on every other roll, so you can tick it when it fits.

  A row that fits the roll arrives ticked when **Pre-check rule rows** is on and unticked when it is off; untick any row that does not apply. Nothing is added to a roll without its row. Asset rows count against the limit of two assets; Damage rows only appear on attacks. An unequipped weapon's effect gives no rows. NPCs roll no tasks, so these change types do nothing on an NPC.

- **Conditions:** the token HUD has **Dazed** (every task hindered by one step, as a row), **Stunned**, **Poison**, **Disease** and **Paralysis**. Only Dazed changes a roll; the others are reminders, since what they do is the GM's call.

## NPCs

The NPC sheet is a creature card laid out for play: a band with the name and `level (target number)`, then health, Armor and Movement (with free notes such as "climbs walls") pinned under it, and below them Modifications, Damage Inflicted, Combat and GM Intrusion. Description, Motive and Environment sit in a **Description** fold (closed in Play mode, open in Edit; it is not drawn in Play when empty), followed by a **GM only** fold (Interaction, Use, Loot, never shown to players) and a Notes fold. A fold you open or close stays that way when the sheet re-renders. Play mode shows the fields as text and hides empty ones; Edit mode makes them editable. A player with Limited permission sees only the portrait, the name and the Description.

- **Health:** an NPC starts with level × 3. In Edit mode a hint shows that default, and a reset button sets health back to it when it differs; changing the level never changes health on its own.
- **Dead status:** at 0 health a creature gets the core Dead status on its tokens, and loses it when healed above 0. For another outcome (unconscious, fled), change the status on the token HUD.

- **Quick damage:** type an amount next to the health bar and press Enter to apply it after Armor, or use the buttons (the second ignores Armor).
- **Damage Inflicted:** a list of attacks (wound inflicted, area, defense stat, Pool damage). Target the PCs and click an attack: each target gets a chat card with Block, Dodge, Shield, Defend and Don't defend. The defense dialog states the difficulty (the NPC's level) and target number, with nothing to change; steps still ease or hinder it. A new attack starts with the usual wound for the NPC's level, which you can change. An attack can also have:
  - **Wounds** (1–5): several wounds from one defense roll. A block lowers each one a step; a dodge avoids them all. Shield is not offered against more than one wound.
  - **Wound on a dodge:** taken once even when the dodge succeeds; a block ignores it.
  - **Ignores Armor:** its Pool damage still lands through a block or a dodge; only a successful stat defense avoids it.
  - **Level:** the attack's own difficulty; 0 uses the NPC's level.
- **Modifications:** rows of task and level ("Speed defense 5", "Perception 7", or Other with a label), plus free text. When a character targets exactly one NPC, the task dialog lists the rows that fit the roll (defenses on an attack, the others on any other task) unticked; ticking one sets the difficulty to that level, and the highest ticked one wins. The NPC's own attack modification stays on the sheet for the GM.
- **Take the attack:** after a character takes a full hit, another can step in from the card's row, using their assigned character or a selected token. The first character gets the hit back and the new one takes it, with one more minor wound. The once-per-turn limit is up to the table.
- **Effects:** an **Effects** fold under GM Intrusion lists the NPC's Active Effects, with the same rows, switch and menu as the character's [Effects](#effects) tab. It is not drawn in Play mode when empty; **Add effect** shows in Edit mode.
- **Object mode:** level equals Armor and health. Damage lowers the level; at 0 the object is broken, and excess damage equal to the original level destroys it.
- Followers and allies are plain NPCs. When two NPCs fight, the GM decides it by hand.

## Vehicles

A **Vehicle** actor is a level, an optional Armor (0 unless the vehicle has some) and a list of **parts**: body, control, power source, computer, weapon and shields. A new vehicle starts with one Body; add the others with **Add part** under the list. Each part has the vehicle's level unless you type its own (backup weapons are often a level or two lower), and can be renamed ("Port thrusters").

- **Damage:** type an amount in the box under the band, pick the part (the body by default) and apply it; tick the shield icon to skip the vehicle's Armor. The vehicle's Armor comes off first, then the part takes the rest as an object: what gets past its level lowers it, at 0 it is broken, and more damage equal to its original level destroys it. While a shield part is not broken, only shields can be picked. A task card's **Apply damage** on a targeted vehicle token asks which part when more than one can be hit.
- **Part states:** each row shows `current/original` with steppers (the + is a repair; raising a part from 0 clears its damage at 0), the damage taken at 0 once there, and the state. Broken or destroyed parts show what that means under the row, and a line under the parts sums up the vehicle (inoperable, control lost or hindered by two steps, shields down, destroyed).
- **Part card:** when damage breaks or destroys a part, a chat card says so with the same hint. For a broken body or weapon the GM gets **Request Might roll**, which opens the roll request as a Might hazard, difficulty 5, with a moderate wound on a failure; pick who is inside (or the exposed gunner) and send it. The same button sits under the broken row on the sheet.
- **Reference:** a fold on the sheet lists the difficulties to attack the vehicle (the driver's level), its exposed occupants, the maneuvers, regaining control and avoiding a collision. The driver rolls those from their own sheet, with their driving or piloting skill.
- **By hand:** who is inside, the minor wound on a successful Might roll, the major wound when the vehicle is destroyed, crashes (the GM picks the part that breaks), going out of control, speed (write it in the description) and the damage of the vehicle's weapons (the gunner attacks from their own sheet). Steppers never post a card.
- **Combat:** a vehicle takes no turn; its token is refused by the combat tracker. Add the driver and the crew instead.

## Combat

**On the canvas.** A character's token shows a ring split in three: Might on top, Speed lower right, Intellect lower left, each filled as far as its Pool. A drop icon in the corner shows the worst wound taken (yellow minor, orange moderate, red major) and a dead character gets the skull. The ring follows the token's **Display Bars** option, so set it to Always (or Owner) to see it. Rulers show the range category with the distance ("Short · 35 ft") and colour the path green, yellow, orange, red, then grey beyond very long, on scenes measured in feet or metres. When a character's Pools or wounds change, or an NPC's health, a short text floats over the token for a moment ("−4 Might", "+Minor wound", "−3 health"), in the Pool or wound colour; it follows Display Bars too. All three can be turned off per user in **Game Settings → Cypher** (Pool ring on tokens, Range categories on the ruler, Scrolling text on tokens).

Initiative: a PC rolls 1d20 modified by 3 per step of ease or hindrance (wounds hinder), an NPC uses its target number, ties go to PCs. When a single player rolls their own PC, the task dialog opens in initiative mode so skill, assets and Effort (paid from Speed) can ease it. "Roll all" applies wounds only.

Cooperative actions are mostly in your hands, so the GM can rule on them as needed. Every defense has an unchecked row for **Guarding**. To draw an attack, the GM attacks the character who drew it; when that took an Intellect action, put the 2 steps in Other hindering steps. Help and distraction use the Asset and Other easing fields of the task dialog, whose labels explain the rule on hover.

## Known limits

The main limits to know at the table:

- Two-user flows (a player defending from a card, a player applying damage) have been tested only as GM.
- Real World characters in the wizard are not done. Inexplicably Unbroken and recharging are handled by hand: after the player intrusion, or when the GM allows a depleted artifact to be recharged or repaired (resource points, an ability), the GM clears Depleted on the artifact.
- Where the book is ambiguous the system follows an interpretation of its own; the book always wins.
