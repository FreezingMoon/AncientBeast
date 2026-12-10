export {
	AbilityType,
	type AbilityDeclarativeSpecs,
	type AbilityDefinition,
	type AbilityEffect,
	type AbilitySlot,
	type AreaTargetSpec,
	type ChoiceTargetSpec,
	type Condition,
	type Cost,
	type CostSpec,
	type CreatureTargetSpec,
	type DamageModifier,
	type DamageModifierMap,
	type DirectionTargetSpec,
	type HexTargetSpec,
	type HitsPerTurnSpec,
	type ModifierContext,
	type NumericTargetValue,
	type PierceThroughBehavior,
	type Requirement,
	type SelfTargetSpec,
	type Target,
	type TargetSpec,
	type Trigger,
	type UpgradeValueSpec,
} from './types';

export {
	defineAbilities,
	type BoundAbilityDefinition,
	type UnitAbilityTuple,
} from './define';

export {
	all,
	any,
	canUseAbility,
	hasTarget,
	not,
	notDisabledBy,
	notUsedThisTurn,
	requirementsMet,
	resolveHitsPerTurn,
	usesPerTurn,
} from './usability';

export { applyCost, resolveCosts, setAbilityCost } from './cost';

export {
	announceUpgrade,
	checkUpgraded,
	hasUpgrade,
	isAbilityUpgraded,
	isUpgradedPerUse,
	upgradeValue,
	usesLeftBeforeUpgrade,
} from './upgrade';

export {
	getTargetHexes,
	hasValidTarget,
	queryTarget,
	resolveNumericTargetValue,
	targetArea,
	targetChoice,
	targetCreature,
	targetDirection,
	targetHex,
	targetSelf,
} from './targeting';

export {
	applyEffect,
	areaDamage,
	createDamage,
	dealDamage,
	getTargets,
	heal,
	pushTarget,
	type ApplyEffectSpec,
	type DealDamageOptions,
	type HealOptions,
	type PushTargetOptions,
} from './actions';

export { applyDamageModifiers, scaleBy, whenUpgraded } from './modifiers';
