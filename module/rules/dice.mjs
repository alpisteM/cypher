/**
 * Dice results of a reroll kept in one roll term, so a dice module and the roll tooltip show every die.
 */

/**
 * Results of a term holding every roll of a die group: the kept roll is active, the others discarded.
 * @param {number[]} values  Each die result, roll after roll, `size` dice per roll.
 * @param {number} size      Dice in one roll (2 for "2d6").
 * @param {number} kept      Index of the kept roll.
 * @returns {{result: number, active: boolean, discarded: boolean}[]}
 */
export function keptResults(values, size, kept) {
  return values.map((result, index) => {
    const active = Math.floor(index / size) === kept;
    return { result, active, discarded: !active };
  });
}
