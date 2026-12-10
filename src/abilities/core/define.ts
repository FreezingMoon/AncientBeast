import type { Ability } from '../../ability';
import type { Damage } from '../../damage';
import type Game from '../../game';
import type { Hex } from '../../utility/hex';
import { queryTarget } from './targeting';
import type { AbilityDeclarativeSpecs, AbilityDefinition } from './types';
import { canUseAbility } from './usability';

export type BoundAbilityDefinition<S extends object = object> = AbilityDefinition<S> &
	ThisType<Ability & S>;

export type UnitAbilityTuple<S extends object = object> = [
	BoundAbilityDefinition<S>,
	BoundAbilityDefinition<S>,
	BoundAbilityDefinition<S>,
	BoundAbilityDefinition<S>,
];

function wireDeclarativeDefaults<S extends object>(
	def: AbilityDefinition<S>,
): AbilityDefinition<S> {
	const normalized: AbilityDefinition<S> = { ...def };

	if (normalized.require === undefined) {
		normalized.require = function (this: Ability & AbilityDeclarativeSpecs, arg?: Damage | Hex) {
			if (typeof (this as { canUse?: (a?: Damage | Hex) => boolean }).canUse === 'function') {
				return (this as unknown as { canUse: (a?: Damage | Hex) => boolean }).canUse(arg);
			}
			return canUseAbility(this, arg);
		};
	}

	if (
		normalized.query === undefined &&
		normalized.targeting !== undefined &&
		normalized.trigger === 'onQuery'
	) {
		const fallbackTargeting = normalized.targeting;
		normalized.query = function (this: Ability & AbilityDeclarativeSpecs) {
			return queryTarget(this, this.targeting ?? fallbackTargeting);
		};
	}

	return normalized;
}

/**
 * Register the 4 slot definitions (`Passive`, `Basic`, `Special`, `Ultimate`)
 * for a unit on `G.abilities[unitId]`.
 *
 * Assigns plain definition objects directly to `G.abilities[unitId]` so both
 * `new Ability(...)` (`$j.extend(true, this, ...)`) and Jest tests that spread
 * `...game.abilities[unitId][slot]` or invoke `.call(fakeThis)` continue to
 * work without change.
 */
export function defineAbilities<S extends object = object>(
	G: Game,
	unitId: string,
	defs: UnitAbilityTuple<S> & ThisType<Ability & S>,
): void {
	G.abilities[unitId] = defs.map((def) => wireDeclarativeDefaults(def));
}
