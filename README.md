# Cypher — a Foundry VTT system

![Compatible with Cypher](assets/ui/compatible-with-cypher.png)

A Foundry VTT **v14+** system, compatible with Cypher: wounds, recoveries, species, power shifts, character arcs and resource points.

Built from scratch on the modern Foundry API: `TypeDataModel`, `ActorSheetV2`/`ItemSheetV2` with `HandlebarsApplicationMixin`, `DialogV2` and Active Effects.

> **Private project.** There is no public release and no translations (English only). The plan, status and rules notes live outside the system, in the separate dev folder (`Cypher_dev`).

## What it does

- **Characters and NPCs** with a dark-themed sheet: Pool cards (Might, Speed, Intellect) with Edge, the character sentence, wounds (minor, moderate, major), recoveries, cypher limit, Tier, XP and Effort.
- **Rules engine** (pure functions in `module/rules/`, covered by tests): tasks, skills, assets, Effort and Edge, special rolls, GM and player intrusions, rerolls, damage, defenses, shields, recoveries, rally, treatment, initiative.
- **Interactive chat cards:** task results, minor/major effect, apply damage to targets, reroll, GM intrusion, XP sharing, NPC attacks with a defense per target, cyphers and artifacts (depletion).
- **Creation and advancement:** a creation wizard (sentence, Pools, skills, equipment), advancements, tiers, free abilities and character arcs.
- **Party Sheet (GM):** one window with a live overview of the group, XP and story awards, cypher draws, and a shortcut to the Roll Request.

For how to play with it, read the [user guide](docs/USER-GUIDE.md).

## Installation

The system is private and not distributed through a manifest. The repository lives directly in the `Data/systems/cypher` folder of the Foundry installation.

1. Clone the repository into `<Foundry data>/Data/systems/cypher`.
2. Restart Foundry and create a world with the **Cypher** system (Foundry v14.369 verified).

## Your own content

The system ships with no compendia. Create descriptors, types, foci, species, abilities, skills, equipment and cyphers as world Items, and the wizard and pickers offer them. See [Your own content](docs/USER-GUIDE.md#your-own-content) in the user guide.

## Development

```bash
npm install          # development dependencies
npm run link-foundry # link .foundry/ to the installed Foundry types
npm run check        # lint + prettier + tests (must pass before every commit)
npm run format       # apply Prettier
```

Layout:

| Path                   | Content                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `module/rules/`        | Pure rules logic, no Foundry globals                              |
| `module/data/`         | `TypeDataModel` classes for Actors and Items                      |
| `module/documents/`    | `CypherActor`, `CypherItem`, sentence and progression logic       |
| `module/applications/` | Sheets, dialogs, item picker, creation wizard, Party Sheet        |
| `templates/`           | Handlebars templates                                              |
| `styles/`              | CSS in layers `cypher.tokens`, `cypher.base`, `cypher.components` |
| `tests/`               | Vitest tests                                                      |
| `docs/`                | User guide                                                        |

## License

Code under the [MIT license](LICENSE).

This product is an independent production and is not affiliated with Monte Cook Games, LLC. It is published under the Cypher Open License, found at http://col.montecookgames.com.

CYPHER and its logo are trademarks of Monte Cook Games, LLC in the U.S.A. and other countries. All Monte Cook Games characters and character names, and the distinctive likenesses thereof, are trademarks of Monte Cook Games, LLC.
