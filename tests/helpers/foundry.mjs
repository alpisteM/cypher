/**
 * A small stand-in for the parts of Foundry the chat cards and the sheets' files use, so their real code
 * runs in the tests.
 * Every document write takes a moment, as on a server: two actions at once see each other's gaps.
 */

/** Dice the next rolls give, in order. */
export const dice = [];

const wait = () => new Promise(resolve => setTimeout(resolve, 1));
const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

class ForcedDeletion {}

/** Write a dotted path into an object. */
function setPath(target, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  let at = target;
  for (const key of keys) at = at[key] ??= {};
  if (value instanceof ForcedDeletion) delete at[last];
  else at[last] = value;
}

const getPath = (target, path) => path.split(".").reduce((at, key) => at?.[key], target);

class FakeDocument {
  constructor({ uuid, owners = [], ...data }) {
    Object.assign(this, data);
    this.uuid = uuid;
    this.id = uuid.split(".").at(-1);
    this.owners = owners;
    documents.set(uuid, this);
  }

  /** How many writes the document took. */
  writes = 0;

  get isOwner() {
    return this.testUserPermission(globalThis.game.user);
  }

  testUserPermission(user) {
    return user.isGM || this.owners.includes(user.id);
  }

  getFlag(scope, key) {
    return getPath(this.flags?.[scope], key);
  }

  async update(changes) {
    const sent = Object.entries(changes).map(([path, value]) => [
      path,
      path === "rolls" || value instanceof ForcedDeletion ? value : clone(value)
    ]);
    await wait();
    for (const [path, value] of sent) setPath(this, path, value);
    this.writes += 1;
    return this;
  }
}

/** @type {Map<string, FakeDocument>} */
export const documents = new Map();

/** A roll of one kind of die, enough for `TaskRoll` and the rerolls. */
class FakeRoll {
  constructor(formula, _data = {}, options = {}) {
    this.formula = formula;
    this.options = options;
    this.terms = [{ number: 1, results: [] }];
  }

  async evaluate() {
    await wait();
    this.total = dice.shift() ?? 1;
    this.terms[0].results = [{ result: this.total, active: true }];
    this._evaluated = true;
    return this;
  }

  get dice() {
    const active = this.terms[0].results.filter(r => r.active);
    return [{ ...this.terms[0], total: active.reduce((sum, r) => sum + r.result, 0) }];
  }

  toJSON() {
    return clone({ formula: this.formula, terms: this.terms, total: this.total, options: this.options });
  }

  static fromData(data) {
    const roll = new this(data.formula, {}, data.options);
    Object.assign(roll, { terms: data.terms, total: data.total, _evaluated: true });
    return roll;
  }
}

/** Put the globals in place. Called before the modules under test are imported. */
export function installFoundry() {
  const DialogV2 = {};
  globalThis.foundry = {
    applications: {
      api: {
        DialogV2,
        ApplicationV2: class {},
        HandlebarsApplicationMixin: Base => class extends Base {}
      },
      // Classes the sheets extend when their files are imported.
      sheets: {
        ActorSheetV2: class {},
        ItemSheetV2: class {},
        ActiveEffectConfig: class {}
      },
      handlebars: {
        loadTemplates: () => {},
        renderTemplate: async (_path, context) => {
          await wait();
          return JSON.stringify(context);
        }
      }
    },
    data: {
      operators: { ForcedDeletion },
      fields: Object.fromEntries(
        [
          "ArrayField",
          "BooleanField",
          "HTMLField",
          "NumberField",
          "SchemaField",
          "SetField",
          "StringField"
        ].map(name => [name, class {}])
      )
    },
    utils: { escapeHTML: text => text, randomID: () => Math.random().toString(36).slice(2), deepClone: clone }
  };
  globalThis.Roll = FakeRoll;
  globalThis.Hooks = { on: () => {}, callAll: () => {} };
  globalThis.ui = { notifications: { info: () => {}, warn: () => {}, error: () => {} } };
  globalThis.fromUuidSync = uuid => documents.get(uuid) ?? null;
  globalThis.fromUuid = async uuid => documents.get(uuid) ?? null;
}

/** The users of every test: two GMs (the first is the active one) and two players. */
export const users = {
  gm: { id: "gm", name: "GM", isGM: true },
  assistant: { id: "assistant", name: "Assistant", isGM: true },
  ana: { id: "ana", name: "Ana", isGM: false },
  rui: { id: "rui", name: "Rui", isGM: false }
};

/**
 * Empty the world and log a user in on this client.
 * @param {object} CYPHER  The system's config.
 * @param {{user?: object, activeGM?: object|null}} [options]
 */
export function resetWorld(CYPHER, { user = users.gm, activeGM = users.gm } = {}) {
  documents.clear();
  dice.length = 0;
  globalThis.CONFIG = { CYPHER, queries: globalThis.CONFIG?.queries ?? {} };
  globalThis.game = {
    user,
    users: { activeGM },
    i18n: { lang: "en", localize: key => key, format: key => key },
    messages: {
      get: id => documents.get(`ChatMessage.${id}`),
      has: id => documents.has(`ChatMessage.${id}`),
      get contents() {
        return [...documents.values()].filter(document => document.uuid.startsWith("ChatMessage."));
      }
    }
  };
}

/**
 * A document in the world.
 * @param {string} uuid
 * @param {object} data   Its fields; `owners` lists the ids of the players who own it.
 * @returns {FakeDocument}
 */
export function add(uuid, data) {
  return new FakeDocument({ uuid, ...clone(withoutFunctions(data)), ...functionsOf(data) });
}

const functionsOf = data => Object.fromEntries(Object.entries(data).filter(([, v]) => keeps(v)));
const withoutFunctions = data => Object.fromEntries(Object.entries(data).filter(([, v]) => !keeps(v)));
/** Values a clone would lose: methods, and rolls with their class. */
const keeps = value => typeof value === "function" || (Array.isArray(value) && value[0] instanceof FakeRoll);

/**
 * A chat message.
 * @param {string} id
 * @param {{author: object, flags?: object, rolls?: object[]}} data
 * @returns {FakeDocument}
 */
export function addMessage(id, { author, flags = {}, rolls = [] }) {
  const message = add(`ChatMessage.${id}`, {
    flags: { cypher: flags },
    rolls,
    whisper: [],
    owners: [author.id]
  });
  message.author = author;
  return message;
}
