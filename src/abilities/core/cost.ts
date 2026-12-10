import $j from 'jquery';
import type { Ability } from '../../ability';
import type { AbilityDeclarativeSpecs, Cost, CostSpec } from './types';
import { checkUpgraded } from './upgrade';

type CostCarrier = Pick<Ability, 'costs' | 'requirements' | 'isUpgraded' | 'upgraded'> &
	Pick<AbilityDeclarativeSpecs, 'costSpec'>;

/**
 * Explicitly set an ability's active cost while keeping `ability.costs` and
 * `ability.requirements` synchronized so UI tooltips (`getFormattedCosts`) and
 * `testRequirements()` always agree.
 */
export function setAbilityCost(ability: Pick<Ability, 'costs' | 'requirements'>, cost: Cost): Cost {
	const resolved: Cost = { ...cost };
	ability.costs = resolved;
	ability.requirements =
		ability.requirements && typeof ability.requirements === 'object'
			? { ...ability.requirements, ...resolved }
			: { ...resolved };
	return resolved;
}

/**
 * Resolve `spec` (defaulting to `ability.costSpec`) for the ability's current
 * upgrade state and synchronize `ability.costs` + `ability.requirements`.
 *
 * If no `costSpec` is configured, leaves existing `costs` / `requirements`
 * untouched so unmigrated or custom-requirement abilities behave identically.
 */
export function resolveCosts(ability: CostCarrier, spec?: CostSpec): Cost | undefined {
	const effectiveSpec = spec ?? ability.costSpec;
	if (!effectiveSpec) {
		return ability.costs;
	}

	const base: Cost = effectiveSpec.base ?? ability.costs ?? {};
	const resolved: Cost =
		checkUpgraded(ability) && effectiveSpec.upgraded
			? { ...base, ...effectiveSpec.upgraded }
			: { ...base };

	return setAbilityCost(ability, resolved);
}

/**
 * Deduct the ability's resolved costs from its creature, respecting
 * `stats.reqEnergy`, health-cost hints/logs, and the Infinite Energy meta power.
 */
export function applyCost(
	ability: Pick<Ability, 'game' | 'creature' | 'costs' | '_infiniteEnergy'>,
): void {
	const game = ability.game;
	const creature = ability.creature;

	if (ability.costs === undefined) {
		return;
	}

	$j.each(ability.costs, (key: string, value: number) => {
		if (typeof value == 'number') {
			if (key == 'health') {
				creature.hint(value.toString(), 'damage');
				game.log('%CreatureName' + creature.id + '% loses ' + value + ' health');
			} else if (key === 'energy') {
				value += creature.stats.reqEnergy;
			}

			creature[key] = Math.max(creature[key] - value, 0);
		}
	});

	if (ability._infiniteEnergy && creature.stats.energy > 0) {
		creature.energy = creature.stats.energy;
	}

	creature.updateHealth();
	if (creature.id == game.activeCreature?.id) {
		game.UI.energyBar.animSize(creature.energy / creature.stats.energy);
	}
}
