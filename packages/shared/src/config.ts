/**
 * House rules. Every place where the rules are ambiguous is a setting here,
 * with the default documented in the README.
 */
export interface HouseRules {
  /**
   * What happens to a House/Big House left on a set that is no longer complete
   * (after a steal, a payment, or a wild moving away).
   *  - bank:    moves to the owner's bank as money (default)
   *  - discard: goes to the discard pile
   *  - keep:    stays on the set; it only adds rent once the set is complete again
   */
  orphanBuildings: 'bank' | 'discard' | 'keep';
  /** Houses/Big Houses on the table can be used to pay debts (they go to the receiver's bank). */
  buildingsPayable: boolean;
  /** Playing Say No during your own turn uses one of your plays. */
  cancelOnOwnTurnCostsPlay: boolean;
  /** A set made only of Rainbow wilds counts as complete and can be charged rent. */
  rainbowOnlySets: boolean;
  /** Maximum 2x Rent cards on a single rent card (each uses a play). */
  maxRentSurges: 0 | 1 | 2;
  /** Moving a wild (including a Rainbow) between your sets uses one of your plays. */
  wildMoveCostsPlay: boolean;
  /** A Big House can go on a complete set that has no House yet. */
  bigHouseWithoutHouse: boolean;
}

export interface GameConfig {
  houseRules: HouseRules;
  playsPerTurn: number;
  handLimit: number;
  startingHand: number;
  drawPerTurn: number;
  drawWhenEmpty: number;
  setsToWin: number;
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  orphanBuildings: 'bank',
  buildingsPayable: true,
  cancelOnOwnTurnCostsPlay: false,
  rainbowOnlySets: false,
  maxRentSurges: 2,
  wildMoveCostsPlay: true,
  bigHouseWithoutHouse: true,
};

export const DEFAULT_CONFIG: GameConfig = {
  houseRules: DEFAULT_HOUSE_RULES,
  playsPerTurn: 3,
  handLimit: 7,
  startingHand: 5,
  drawPerTurn: 2,
  drawWhenEmpty: 5,
  setsToWin: 3,
};

export function makeConfig(houseRules: Partial<HouseRules> = {}): GameConfig {
  return { ...DEFAULT_CONFIG, houseRules: { ...DEFAULT_HOUSE_RULES, ...houseRules } };
}
