import { OPTIONAL_RULE_KEYS, genrePreset, ruleLabel, ruleSections } from "../rules/rule-variants.mjs";
import { SYSTEM_ID, getSetting } from "../settings.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * GM settings menu: the world's genre, the optional rules and the genre add-ons, built from
 * `CYPHER.optionalRules`. Save writes the changed values; a new genre then offers its suggested rules in
 * a dialog, which writes nothing unless the GM applies them.
 */
export default class RulesConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "cypher-rules",
    tag: "form",
    classes: ["cypher", "themed", "theme-dark", "rules-config"],
    window: { title: "CYPHER.Rules.Name", icon: "fa-solid fa-scroll" },
    position: { width: 560 },
    form: { handler: RulesConfig.#onSubmit, closeOnSubmit: true }
  };

  /** @override */
  static PARTS = {
    form: { template: "systems/cypher/templates/apps/rules.hbs", scrollable: [""] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { CYPHER } = CONFIG;
    const name = key => `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    return Object.assign(context, {
      sections: ruleSections().map(({ group, keys }) => ({
        legend: `CYPHER.Rules.Section.${name(group)}`,
        rules: keys.map(key => {
          const rule = CYPHER.optionalRules[key];
          const value = getSetting(key);
          return {
            key,
            ...ruleLabel(key),
            source: rule.page ? game.i18n.format("CYPHER.Rules.Source", { page: rule.page }) : "",
            boolean: rule.type === "boolean",
            checked: value === true,
            options:
              rule.type === "choice"
                ? Object.entries(CYPHER[rule.choices]).map(([choice, entry]) => ({
                    value: choice,
                    label: entry.label ?? entry,
                    selected: choice === value
                  }))
                : []
          };
        })
      })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }]
    });
  }

  /**
   * Store the changed rules; a new genre then offers its preset.
   * @this {RulesConfig}
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} form
   */
  static async #onSubmit(_event, form) {
    const values = {};
    for (const key of OPTIONAL_RULE_KEYS) {
      const input = form.elements.namedItem(key);
      if (!input) continue;
      values[key] = input.type === "checkbox" ? input.checked : input.value;
    }
    const genreChanged = values.genre !== undefined && values.genre !== getSetting("genre");
    for (const [key, value] of Object.entries(values)) {
      if (getSetting(key) !== value) await game.settings.set(SYSTEM_ID, key, value);
    }
    if (genreChanged) await RulesConfig.offerPreset(values.genre);
  }

  /**
   * The diff dialog: the rules a genre suggests that differ from the current ones, with Apply and Keep
   * current. No dialog when nothing differs.
   * @param {string} genreKey
   * @returns {Promise<boolean>}  Whether rules were applied.
   */
  static async offerPreset(genreKey) {
    const { CYPHER } = CONFIG;
    const current = Object.fromEntries(OPTIONAL_RULE_KEYS.map(key => [key, getSetting(key)]));
    const rows = genrePreset(genreKey, current);
    if (!rows.length) return false;
    const genre = game.i18n.localize(CYPHER.genres[genreKey]?.label ?? genreKey);
    const shown = value =>
      typeof value === "boolean"
        ? game.i18n.localize(value ? "CYPHER.Rules.Preset.On" : "CYPHER.Rules.Preset.Off")
        : foundry.utils.escapeHTML(String(value ?? ""));
    const body = rows
      .map(
        row => `<tr><td>${game.i18n.localize(ruleLabel(row.key).name)}</td>
          <td>${shown(row.current)}</td><td>${shown(row.suggested)}</td></tr>`
      )
      .join("");
    const content = `<p>${game.i18n.format("CYPHER.Rules.Preset.Intro", { genre })}</p>
      <table class="cy-rules-preset"><thead><tr>
        <th>${game.i18n.localize("CYPHER.Rules.Preset.Setting")}</th>
        <th>${game.i18n.localize("CYPHER.Rules.Preset.Current")}</th>
        <th>${game.i18n.localize("CYPHER.Rules.Preset.Suggested")}</th>
      </tr></thead><tbody>${body}</tbody></table>`;
    const apply = await DialogV2.wait({
      window: { title: game.i18n.format("CYPHER.Rules.Preset.Title", { genre }) },
      classes: ["cypher", "themed", "theme-dark"],
      content,
      buttons: [
        { action: "apply", label: "CYPHER.Rules.Preset.Apply", icon: "fa-solid fa-check", default: true },
        { action: "keep", label: "CYPHER.Rules.Preset.Keep", icon: "fa-solid fa-xmark" }
      ],
      rejectClose: false
    });
    if (apply !== "apply") return false;
    for (const row of rows) await game.settings.set(SYSTEM_ID, row.key, row.suggested);
    return true;
  }
}
