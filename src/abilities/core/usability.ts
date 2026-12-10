import type { Ability } from '../../ability';
import type { Damage } from '../../damage';
import type { Hex } from '../../utility/hex';
import { resolveCosts } from './cost';
import { hasValidTarget } from './targeting';
import type { AbilityDeclarativeSpecs, Condition, HitsPerTurnSpec, TargetSpec } from './types';

type UsableAbility = Ability & AbilityDeclarativeSpecs;

/**
 * Require every condition to pass in order, short-circuiting on the first
 * failure so `ability.message` from that condition is preserved.
 */
export function all(...conditions: Condition[]): Condition {
	return (ability, arg) => {
		for (const condition of conditions) {
			if (!condition(ability, arg)) {
				return false;
			}
		}
		return true;
	};
}

/**
 * Pass as soon as any condition passes. Restores `ability.message` if a
 * later condition succeeds after an earlier branch wrote a failure message.
 */
export function any(...conditions: Condition[]): Condition {
	return (ability, arg) => {
		if (conditions.length === 0) {
			return false;
		}
		const savedMessage = ability.message;
		for (const condition of conditions) {
			if (condition(ability, arg)) {
				ability.message = savedMessage;
				return true;
			}
		}
		return false;
	};
}

/**
 * Negate a condition, optionally setting a custom `ability.message` on failure.
 */
export function not(condition: Condition, failMessage?: string): Condition {
	return (ability, arg) => {
		const savedMessage = ability.message;
		const inner = condition(ability, arg);
		if (inner) {
			ability.message = failMessage !== undefined ? failMessage : savedMessage;
			return false;
		}
		ability.message = savedMessage;
		return true;
	};
}

/**
 * Condition wrapper around `ability.testRequirements()`.
 */
export const requirementsMet: Condition = (ability) => ability.testRequirements();

/**
 * Condition wrapper checking whether `spec` currently has at least one valid target.
 */
export function hasTarget(spec: TargetSpec): Condition {
	return (ability) => hasValidTarget(ability, spec);
}

/**
 * Pass when the ability has not been marked used this turn (or cooldowns are disabled).
 */
export const notUsedThisTurn: Condition = (ability) => {
	if (!ability._disableCooldowns && ability.used) {
		if (ability.game?.msg?.abilities?.alreadyUsed) {
			ability.message = ability.game.msg.abilities.alreadyUsed;
		}
		return false;
	}
	return true;
};

/**
 * Resolve the configured maximum activations per turn for an ability.
 */
export function resolveHitsPerTurn(ability: Ability, maxUses: HitsPerTurnSpec): number {
	return typeof maxUses === 'function' ? maxUses(ability) : maxUses;
}

/**
 * Pass while `ability.timesUsedThisTurn` is strictly below `maxUses` (or
 * cooldowns are disabled via meta powers).
 */
export function usesPerTurn(maxUses: HitsPerTurnSpec): Condition {
	return (ability) => {
		if (ability._disableCooldowns) {
			return true;
		}
		const limit = resolveHitsPerTurn(ability, maxUses);
		if ((ability.timesUsedThisTurn ?? 0) >= limit) {
			if (ability.game?.msg?.abilities?.alreadyUsed) {
				ability.message = ability.game.msg.abilities.alreadyUsed;
			}
			return false;
		}
		return true;
	};
}

/**
 * Pass when the caster does NOT have an active effect with `effectName`.
 */
export function notDisabledBy(effectName: string, failMessage?: string): Condition {
	return (ability) => {
		const found = ability.creature?.findEffect?.(effectName);
		if (found && found.length > 0) {
			ability.message = failMessage ?? `Blocked by ${effectName}`;
			return false;
		}
		return true;
	};
}

/**
 * Evaluate full declarative usability for an ability while preserving the
 * engine's standard `ability.message` precedence:
 *   1. `costSpec` resolution + `testRequirements()`
 *   2. `usability` conditions (in order)
 *   3. `hitsPerTurn` turn-usage cap
 *   4. `targeting` validity (`hasValidTarget`)
 */
export function canUseAbility(ability: UsableAbility, arg?: Damage | Hex): boolean {
	if (typeof ability.testRequirements === 'function') {
		if (!ability.testRequirements()) {
			return false;
		}
	} else {
		resolveCosts(ability, ability.costSpec);
	}

	if (ability.usability) {
		for (const condition of ability.usability) {
			if (!condition(ability, arg)) {
				return false;
			}
		}
	}

	if (ability.hitsPerTurn !== undefined && !usesPerTurn(ability.hitsPerTurn)(ability, arg)) {
		return false;
	}

	if (ability.targeting && !hasValidTarget(ability, ability.targeting)) {
		return false;
	}

	return true;
}
