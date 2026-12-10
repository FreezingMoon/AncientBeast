import type { Ability } from '../../ability';
import type { ScoreEvent } from '../../player';
import type { UpgradeValueSpec } from './types';

/**
 * Return whether an ability is currently operating in its upgraded state,
 * respecting runtime overrides (e.g. Miss Creeper's upgrade-silencing effect,
 * which temporarily replaces `ability.isUpgraded` on the instance).
 */
export function checkUpgraded(ability: Pick<Ability, 'isUpgraded' | 'upgraded'>): boolean {
	if (typeof ability.isUpgraded === 'function') {
		return ability.isUpgraded();
	}
	return Boolean(ability.upgraded);
}

/**
 * Select `spec.upgraded` when the ability is upgraded (and `spec.upgraded` is
 * defined), otherwise `spec.regular`. Compatible with `{ regular, upgraded, minimum? }`
 * range objects from unit data.
 */
export function upgradeValue<T>(
	ability: Pick<Ability, 'isUpgraded' | 'upgraded'>,
	spec: UpgradeValueSpec<T>,
): T {
	if (checkUpgraded(ability) && spec.upgraded !== undefined) {
		return spec.upgraded;
	}
	return spec.regular;
}

/**
 * Whether upgrades are enabled in the match (`abilityUpgrades >= 0`) and this
 * ability has been marked upgraded. When `abilityUpgrades === -1`, upgrades are
 * disabled match-wide.
 */
export function hasUpgrade(ability: Pick<Ability, 'game' | 'upgraded'>): boolean {
	const threshold = (ability.game as { abilityUpgrades?: number } | undefined)?.abilityUpgrades;
	return typeof threshold === 'number' && threshold >= 0 && Boolean(ability.upgraded);
}

/**
 * Active (`onQuery`) abilities upgrade by use count; passive/triggered
 * abilities upgrade by active round count.
 */
export function isUpgradedPerUse(ability: Pick<Ability, 'trigger'>): boolean {
	return ability.trigger === 'onQuery';
}

/**
 * Remaining uses (for active abilities) or active rounds (for passive abilities)
 * before the upgrade threshold is reached.
 */
export function usesLeftBeforeUpgrade(
	ability: Pick<Ability, 'game' | 'timesUsed' | 'creature' | 'trigger' | 'isUpgradedPerUse'>,
): number {
	const threshold =
		(ability.game as { abilityUpgrades?: number } | undefined)?.abilityUpgrades ?? 0;
	const perUse =
		typeof ability.isUpgradedPerUse === 'function'
			? ability.isUpgradedPerUse()
			: isUpgradedPerUse(ability);

	if (perUse) {
		return threshold - ability.timesUsed;
	}

	return threshold - ability.creature.turnsActive;
}

/**
 * Default implementation of `Ability.prototype.isUpgraded()`.
 */
export function isAbilityUpgraded(
	ability: Pick<
		Ability,
		| 'game'
		| 'upgraded'
		| 'timesUsed'
		| 'creature'
		| 'trigger'
		| 'hasUpgrade'
		| 'isUpgradedPerUse'
		| 'usesLeftBeforeUpgrade'
	>,
): boolean {
	const unlocked =
		typeof ability.hasUpgrade === 'function' ? ability.hasUpgrade() : hasUpgrade(ability);
	if (!unlocked) {
		return false;
	}
	const remaining =
		typeof ability.usesLeftBeforeUpgrade === 'function'
			? ability.usesLeftBeforeUpgrade()
			: usesLeftBeforeUpgrade(ability);
	return remaining <= 0;
}

/**
 * Log and award score for an ability crossing its upgrade threshold once.
 */
export function announceUpgrade(
	ability: Pick<Ability, 'game' | 'creature' | 'title' | 'id'>,
): void {
	const game = ability.game;
	const upgradeMark = '%CreatureColor' + ability.creature.id + '%▲%EndCreatureColor%';
	game.log(ability.title + ' has been upgraded ' + upgradeMark);

	const bonus: ScoreEvent = {
		type: 'upgrade',
		ability: ability.id,
		creature: ability.creature,
	};

	const matchingBonus = (score: ScoreEvent) =>
		score.type === bonus.type &&
		score.ability === bonus.ability &&
		score.creature.id === bonus.creature.id;

	if (!ability.creature.player.score.find(matchingBonus)) {
		ability.creature.player.score.push(bonus);
	}
}
