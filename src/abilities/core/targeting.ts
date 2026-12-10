import type { Ability } from '../../ability';
import type { Hex } from '../../utility/hex';
import { Team } from '../../utility/team';
import type {
	AreaTargetSpec,
	ChoiceTargetSpec,
	CreatureTargetSpec,
	DirectionTargetSpec,
	HexTargetSpec,
	NumericTargetValue,
	SelfTargetSpec,
	TargetSpec,
} from './types';
import { upgradeValue } from './upgrade';

export function resolveNumericTargetValue(ability: Ability, value: NumericTargetValue): number {
	if (typeof value === 'number') {
		return value;
	}
	if (typeof value === 'function') {
		return value(ability);
	}
	return upgradeValue(ability, value);
}

function resolveDirectionDistance(ability: Ability, spec: DirectionTargetSpec): number {
	if (spec.distance !== undefined) {
		return resolveNumericTargetValue(ability, spec.distance);
	}
	if (spec.range !== undefined) {
		return upgradeValue(ability, spec.range);
	}
	if (ability.range !== undefined) {
		return upgradeValue(ability, ability.range);
	}
	return 0;
}

function buildDirectionQueryOptions(ability: Ability, spec: DirectionTargetSpec) {
	const crea = ability.creature;
	const distance = resolveDirectionDistance(ability, spec);
	const distanceFalloff =
		typeof spec.distanceFalloff === 'function'
			? spec.distanceFalloff(ability)
			: spec.distanceFalloff;

	const optTest = spec.optTest;
	const ignoreCreatureTest = spec.ignoreCreatureTest;

	return {
		team: spec.team ?? Team.Enemy,
		distance,
		...(spec.minDistance !== undefined ? { minDistance: spec.minDistance } : {}),
		...(distanceFalloff !== undefined ? { distanceFalloff } : {}),
		...(spec.directions !== undefined ? { directions: spec.directions } : {}),
		...(spec.includeCreature !== undefined ? { includeCreature: spec.includeCreature } : {}),
		...(spec.stopOnCreature !== undefined ? { stopOnCreature: spec.stopOnCreature } : {}),
		...(spec.pierceNumber !== undefined ? { pierceNumber: spec.pierceNumber } : {}),
		...(spec.pierceThroughBehavior !== undefined
			? { pierceThroughBehavior: spec.pierceThroughBehavior }
			: {}),
		...(spec.dashedHexesAfterCreatureStop !== undefined
			? { dashedHexesAfterCreatureStop: spec.dashedHexesAfterCreatureStop }
			: {}),
		...(spec.dashedHexesDistance !== undefined
			? { dashedHexesDistance: spec.dashedHexesDistance }
			: {}),
		...(spec.dashedHexesUnderCreature !== undefined
			? { dashedHexesUnderCreature: spec.dashedHexesUnderCreature }
			: {}),
		...(optTest ? { optTest: (c: typeof crea) => optTest(c, ability) } : {}),
		...(ignoreCreatureTest
			? { ignoreCreatureTest: (c: typeof crea) => ignoreCreatureTest(c, ability) }
			: {}),
		sourceCreature: crea,
	};
}

/**
 * Compute candidate hexes for a stateless `TargetSpec` without opening a UI query
 * or mutating `ability.message`.
 */
export function getTargetHexes(ability: Ability, spec: TargetSpec): Hex[] {
	const crea = ability.creature;
	const grid = ability.game?.grid;

	switch (spec.kind) {
		case 'self':
			return crea?.hexagons ? [...crea.hexagons] : [];

		case 'creature':
			if (spec.hexes) {
				return spec.hexes(ability);
			}
			if (spec.pattern) {
				return crea.getHexMap(spec.pattern, Boolean(spec.invertFlipped));
			}
			if (spec.distance !== undefined) {
				return crea.adjacentHexes(resolveNumericTargetValue(ability, spec.distance));
			}
			return grid?.allhexes ?? [];

		case 'hex':
			if (spec.hexes) {
				return spec.hexes(ability);
			}
			if (spec.flyingRange !== undefined) {
				const r = resolveNumericTargetValue(ability, spec.flyingRange);
				return grid ? grid.getFlyingRange(crea.x, crea.y, r, crea.size, crea.id) : [];
			}
			if (spec.pattern) {
				return crea.getHexMap(spec.pattern, Boolean(spec.invertFlipped));
			}
			if (spec.distance !== undefined) {
				return crea.adjacentHexes(resolveNumericTargetValue(ability, spec.distance));
			}
			return grid?.allhexes ?? [];

		case 'area':
			if (spec.hexes) {
				return spec.hexes(ability);
			}
			if (spec.pattern) {
				return crea.getHexMap(spec.pattern, Boolean(spec.invertFlipped));
			}
			return crea.adjacentHexes(
				spec.distance !== undefined ? resolveNumericTargetValue(ability, spec.distance) : 1,
			);

		case 'direction': {
			const savedMessage = ability.message;
			ability.testDirections(buildDirectionQueryOptions(ability, spec));
			ability.message = savedMessage;
			return ability._abilityRangeHexes ?? [];
		}

		case 'choice': {
			const choices = spec.choices(ability);
			return choices.reduce<Hex[]>((acc, choice) => acc.concat(choice), []);
		}
	}
}

function hasBoundedCreatureRange(spec: CreatureTargetSpec): boolean {
	return Boolean(spec.hexes || spec.pattern || spec.distance !== undefined);
}

function hasBoundedHexRange(spec: HexTargetSpec): boolean {
	return Boolean(
		spec.hexes || spec.flyingRange !== undefined || spec.pattern || spec.distance !== undefined,
	);
}

/**
 * Test whether at least one valid target exists for `spec`, populating
 * `ability._abilityRangeHexes` ONLY when no valid target is available (and
 * never with `grid.allhexes`), and setting `ability.message` to `noTarget`
 * when no valid target is found.
 */
export function hasValidTarget(ability: Ability, spec: TargetSpec): boolean {
	switch (spec.kind) {
		case 'self':
			return Boolean(ability.creature);

		case 'creature': {
			const hexes = getTargetHexes(ability, spec);
			const optTest = spec.optTest;
			const ignoreCreatureTest = spec.ignoreCreatureTest;
			const prevRangeHexes = ability._abilityRangeHexes;
			const found = ability.atLeastOneTarget(hexes, {
				team: spec.team ?? Team.Enemy,
				...(optTest ? { optTest: (c: typeof ability.creature) => optTest(c, ability) } : {}),
				...(ignoreCreatureTest
					? {
							ignoreCreatureTest: (c: typeof ability.creature) => ignoreCreatureTest(c, ability),
					  }
					: {}),
				...(spec.pierceThroughBehavior
					? { pierceThroughBehavior: spec.pierceThroughBehavior }
					: {}),
			});
			if (!found && !hasBoundedCreatureRange(spec)) {
				ability._abilityRangeHexes = prevRangeHexes;
			}
			return found;
		}

		case 'hex': {
			if (spec.requireNonEmpty === false) {
				if (spec.previewOnHover === true) {
					ability._abilityRangeHexes = getTargetHexes(ability, spec);
				}
				return true;
			}
			const hexes = getTargetHexes(ability, spec);
			if (hexes.length === 0) {
				if (hasBoundedHexRange(spec)) {
					ability._abilityRangeHexes = hexes;
				}
				if (ability.game?.msg?.abilities?.noTarget) {
					ability.message = ability.game.msg.abilities.noTarget;
				}
				return false;
			}
			if (spec.previewOnHover === true) {
				ability._abilityRangeHexes = hexes;
			}
			return true;
		}

		case 'area': {
			const hexes = getTargetHexes(ability, spec);
			if (spec.requireCreature) {
				const found = ability.atLeastOneTarget(hexes, {
					team: spec.team ?? Team.Both,
				});
				if (found && spec.previewOnHover === true) {
					ability._abilityRangeHexes = hexes;
				}
				return found;
			}
			if (hexes.length === 0) {
				ability._abilityRangeHexes = hexes;
				if (ability.game?.msg?.abilities?.noTarget) {
					ability.message = ability.game.msg.abilities.noTarget;
				}
				return false;
			}
			if (spec.previewOnHover === true) {
				ability._abilityRangeHexes = hexes;
			}
			return true;
		}

		case 'direction':
			return ability.testDirection(buildDirectionQueryOptions(ability, spec));

		case 'choice': {
			const choices = spec.choices(ability);
			const flatHexes = choices.reduce<Hex[]>((acc, choice) => acc.concat(choice), []);
			const optTest = spec.optTest;
			const requireCreature = spec.requireCreature ?? true;
			if (requireCreature) {
				return ability.atLeastOneTarget(flatHexes, {
					team: spec.team ?? Team.Enemy,
					...(optTest ? { optTest: (c: typeof ability.creature) => optTest(c, ability) } : {}),
				});
			}
			return true;
		}
	}
}

/**
 * Open the interactive grid query corresponding to `spec`.
 *
 * By default `fnOnConfirm` forwards the exact callback arguments directly to
 * `ability.animation(...args)` so replay logs (`game.gamelog`) and multiplayer
 * intents remain byte-identical.
 */
export function queryTarget(
	ability: Ability,
	spec: TargetSpec,
	onConfirm?: (...args: unknown[]) => unknown,
): unknown {
	const crea = ability.creature;
	const game = ability.game;
	const grid = game.grid;
	const confirm =
		onConfirm ??
		function (...args: unknown[]) {
			return ability.animation(...args);
		};

	switch (spec.kind) {
		case 'self':
			return grid.querySelf({
				id: crea.id,
				...(spec.confirmText !== undefined ? { confirmText: spec.confirmText } : {}),
				...(spec.fnOnSelect ? { fnOnSelect: spec.fnOnSelect } : {}),
				...(spec.fnOnCancel ? { fnOnCancel: spec.fnOnCancel } : {}),
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
			});

		case 'creature': {
			const optTest = spec.optTest;
			return grid.queryCreature({
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
				team: spec.team ?? Team.Enemy,
				id: crea.id,
				flipped: crea.player.flipped,
				hexes: getTargetHexes(ability, spec),
				...(optTest ? { optTest: (c: typeof crea) => optTest(c, ability) } : {}),
				...(spec.replaceEmptyHexesWithDashed !== undefined
					? { replaceEmptyHexesWithDashed: spec.replaceEmptyHexesWithDashed }
					: {}),
			});
		}

		case 'hex':
			return grid.queryHexes({
				fnOnCancel() {
					game.activeCreature?.queryMove();
				},
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
				...(spec.id !== undefined ? { id: spec.id } : {}),
				hexes: getTargetHexes(ability, spec),
				hideNonTarget: spec.hideNonTarget ?? true,
			});

		case 'area':
			return grid.queryHexes({
				fnOnCancel() {
					game.activeCreature?.queryMove();
				},
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
				id: crea.id,
				hexes: getTargetHexes(ability, spec),
				targeting: spec.targeting ?? false,
				fillHexOnHover: spec.fillHexOnHover ?? false,
				hideNonTarget: spec.hideNonTarget ?? true,
			});

		case 'direction':
			return grid.queryDirection({
				...buildDirectionQueryOptions(ability, spec),
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
				flipped: crea.player.flipped,
				id: crea.id,
				requireCreature: spec.requireCreature ?? true,
				x: crea.x,
				y: crea.y,
			});

		case 'choice':
			return grid.queryChoice({
				fnOnCancel() {
					game.activeCreature?.queryMove();
				},
				fnOnConfirm(...args: unknown[]) {
					confirm(...args);
				},
				team: spec.team ?? Team.Enemy,
				id: crea.id,
				flipped: crea.player?.flipped ?? false,
				requireCreature: spec.requireCreature ?? 1,
				choices: spec.choices(ability),
			});
	}
}

export const targetSelf = (opts: Omit<SelfTargetSpec, 'kind'> = {}): SelfTargetSpec => ({
	kind: 'self',
	...opts,
});

export const targetCreature = (
	opts: Omit<CreatureTargetSpec, 'kind'> = {},
): CreatureTargetSpec => ({
	kind: 'creature',
	...opts,
});

export const targetHex = (opts: Omit<HexTargetSpec, 'kind'> = {}): HexTargetSpec => ({
	kind: 'hex',
	...opts,
});

export const targetArea = (opts: Omit<AreaTargetSpec, 'kind'> = {}): AreaTargetSpec => ({
	kind: 'area',
	...opts,
});

export const targetDirection = (
	opts: Omit<DirectionTargetSpec, 'kind'> = {},
): DirectionTargetSpec => ({
	kind: 'direction',
	...opts,
});

export const targetChoice = (opts: Omit<ChoiceTargetSpec, 'kind'>): ChoiceTargetSpec => ({
	kind: 'choice',
	...opts,
});
