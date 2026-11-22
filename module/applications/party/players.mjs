/**
 * The players who own a character, the GM left out.
 * @param {Actor} actor
 * @returns {User[]}
 */
export function characterPlayers(actor) {
  return game.users.filter(user => !user.isGM && actor.testUserPermission(user, "OWNER"));
}

/**
 * The colour of the player whose character this is: the one who picked it as their character, else the
 * first owner. Null when no player owns it.
 * @param {Actor} actor
 * @returns {string|null}  A CSS colour.
 */
export function playerColor(actor) {
  const players = characterPlayers(actor);
  const player = players.find(user => user.character?.id === actor.id) ?? players[0];
  return player?.color?.css ?? null;
}
