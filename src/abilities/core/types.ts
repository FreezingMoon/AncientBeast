import type { Ability, AbilitySlot, PierceThroughBehavior, Trigger } from '../../ability';
import type { Creature } from '../../creature';
import type { Damage, DamageStats } from '../../damage';
import type { Hex } from '../../utility/hex';
import type { AugmentedMatrix } from '../../utility/matrices';
import type { Team } from '../../utility/team';

/**
 * Canonical slot roles for every playable unit's four abilities.
 * Numeric values match {@link AbilitySlot} (`0 | 1 | 2 | 3`).
 */
export enum AbilityType {
	Passive = 0,
	Basic = 1,
	Special = 2,
	Ultimate = 3,
}

export type Cost = {
	special?: string;
	plasma?: string | number;
	energy?: number;
	health?: number;
};

export type Requirement = { plasma?: number; energy?: number } | Cost;

export type Target = { hexesHit: number; target: Creature };

export type AbilityEffect = {
	special?: string;
	offense?: number;
	defense?: number;
	regrowth?: number;
	frost?: number;
};

export interface CostSpec {
	base?: Cost;
	upgraded?: Partial<Cost>;
}

export interface UpgradeValueSpec<T> {
	regular: T;
	upgraded?: T;
	minimum?: number;
}

export type Condition = (ability: Ability, arg?: Damage | Hex) => boolean;

export type HitsPerTurnSpec = number | ((ability: Ability) => number);

export type NumericTargetValue = number | UpgradeValueSpec<number> | ((ability: Ability) => number);

export interface SelfTargetSpec {
	kind: 'self';
	confirmText?: string;
	fnOnSelect?: (creature: Creature, args?: unknown) => void;
	fnOnCancel?: (creature: Creature, args?: unknown) => void;
}

export interface CreatureTargetSpec {
	kind: 'creature';
	team?: Team;
	pattern?: AugmentedMatrix;
	invertFlipped?: boolean;
	distance?: NumericTargetValue;
	hexes?: (ability: Ability) => Hex[];
	optTest?: (creature: Creature, ability: Ability) => boolean;
	ignoreCreatureTest?: (creature: Creature, ability: Ability) => boolean;
	pierceThroughBehavior?: PierceThroughBehavior;
	replaceEmptyHexesWithDashed?: boolean;
}

export interface HexTargetSpec {
	kind: 'hex';
	id?: number;
	pattern?: AugmentedMatrix;
	invertFlipped?: boolean;
	distance?: NumericTargetValue;
	flyingRange?: NumericTargetValue;
	hexes?: (ability: Ability) => Hex[];
	hideNonTarget?: boolean;
	requireNonEmpty?: boolean;
	previewOnHover?: boolean;
}

export interface AreaTargetSpec {
	kind: 'area';
	pattern?: AugmentedMatrix;
	invertFlipped?: boolean;
	distance?: NumericTargetValue;
	hexes?: (ability: Ability) => Hex[];
	team?: Team;
	requireCreature?: boolean;
	hideNonTarget?: boolean;
	targeting?: boolean;
	fillHexOnHover?: boolean;
	previewOnHover?: boolean;
}

export interface DirectionTargetSpec {
	kind: 'direction';
	team?: Team;
	directions?: number[];
	distance?: NumericTargetValue;
	range?: UpgradeValueSpec<number>;
	minDistance?: number;
	distanceFalloff?: number | ((ability: Ability) => number);
	includeCreature?: boolean;
	stopOnCreature?: boolean;
	pierceNumber?: number;
	pierceThroughBehavior?: PierceThroughBehavior;
	requireCreature?: boolean;
	dashedHexesAfterCreatureStop?: boolean;
	dashedHexesDistance?: number;
	dashedHexesUnderCreature?: boolean;
	optTest?: (creature: Creature, ability: Ability) => boolean;
	ignoreCreatureTest?: (creature: Creature, ability: Ability) => boolean;
}

export interface ChoiceTargetSpec {
	kind: 'choice';
	choices: (ability: Ability) => Hex[][];
	team?: Team;
	requireCreature?: boolean | number;
	optTest?: (creature: Creature, ability: Ability) => boolean;
}

/**
 * Stateless declarative targeting specification.
 *
 * `TargetSpec` objects must never store per-creature mutable state because
 * `Ability` clones definition objects via `$j.extend(true, ...)`.
 */
export type TargetSpec =
	| SelfTargetSpec
	| CreatureTargetSpec
	| HexTargetSpec
	| AreaTargetSpec
	| DirectionTargetSpec
	| ChoiceTargetSpec;

export interface ModifierContext {
	ability: Ability;
	caster: Creature;
	target?: Creature;
	upgraded: boolean;
	damageType: keyof DamageStats;
}

export type DamageModifier = (value: number, ctx: ModifierContext) => number;

export type DamageModifierMap = Partial<Record<keyof DamageStats | '*', DamageModifier>>;

/**
 * Declarative properties added by the modular ability API.
 *
 * Property names are distinct from `unitData.ability_info` fields (`costs`,
 * `range`, `damages`, `effects`, `title`, `desc`, `info`, `upgrade`) so
 * `$j.extend(true, this, def, ability_info)` in `Ability` never overwrites them.
 */
export interface AbilityDeclarativeSpecs {
	usability?: Condition[];
	costSpec?: CostSpec;
	targeting?: TargetSpec;
	hitsPerTurn?: HitsPerTurnSpec;
	modifiers?: DamageModifierMap;
}

export type AbilityDefinition<S = object> = Partial<Ability> & AbilityDeclarativeSpecs & S;

export type { AbilitySlot, PierceThroughBehavior, Trigger };
