import type { Ability } from '../../ability';
import type { Creature } from '../../creature';
import type { DamageStats } from '../../damage';
import type { DamageModifier, DamageModifierMap, ModifierContext } from './types';
import { checkUpgraded } from './upgrade';

/**
 * Apply declarative damage modifiers to a base damage map without mutating the
 * source `ability.damages` object. Non-numeric display properties (such as
 * `special` strings from unit card metadata) are preserved untouched.
 */
export function applyDamageModifiers(
	ability: Ability,
	baseDamages: DamageStats | undefined,
	modifiers?: DamageModifierMap,
	extra?: { target?: Creature },
): DamageStats {
	const result: Record<string, unknown> = { ...(baseDamages ?? {}) };
	if (!modifiers) {
		return result as DamageStats;
	}

	const upgraded = checkUpgraded(ability);
	const wildcard = modifiers['*'];

	for (const key of Object.keys(result)) {
		const current = result[key];
		if (typeof current !== 'number') {
			continue;
		}

		const damageType = key as keyof DamageStats;
		const ctx: ModifierContext = {
			ability,
			caster: ability.creature,
			target: extra?.target,
			upgraded,
			damageType,
		};

		let next = current;
		const specific = modifiers[damageType];
		if (specific) {
			next = specific(next, ctx);
		}
		if (wildcard) {
			next = wildcard(next, ctx);
		}
		result[key] = next;
	}

	return result as DamageStats;
}

/**
 * Multiply damage entries by a constant or context-derived factor.
 */
export function scaleBy(factor: number | ((ctx: ModifierContext) => number)): DamageModifier {
	return (value, ctx) => value * (typeof factor === 'function' ? factor(ctx) : factor);
}

/**
 * Add a flat bonus or custom transform only when the ability is upgraded.
 */
export function whenUpgraded(
	bonusOrFn: number | ((value: number, ctx: ModifierContext) => number),
): DamageModifier {
	return (value, ctx) => {
		if (!ctx.upgraded) {
			return value;
		}
		return typeof bonusOrFn === 'function' ? bonusOrFn(value, ctx) : value + bonusOrFn;
	};
}
