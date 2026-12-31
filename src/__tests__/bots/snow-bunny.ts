/* eslint-disable @typescript-eslint/no-explicit-any */
import { jest, expect, describe, test } from '@jest/globals';

// Mock heavy dependencies
jest.mock('../../utility/hex', () => ({
	Hex: class Hex {},
}));
jest.mock('../../creature', () => ({
	Creature: class Creature {},
}));
jest.mock('../../utility/team', () => ({
	Team: { Enemy: 'Enemy', Ally: 'Ally', Both: 'Both' },
	isTeam: jest.fn((reference: { team: number }, other: { team: number }, relation: string) => {
		if (relation === 'Enemy') return other.team !== reference.team;
		if (relation === 'Ally') return other.team === reference.team;
		return true;
	}),
}));

import SnowBunnyStrategy from '../../bots/Snow-Bunny';
import { Creature } from '../../creature';
import { Hex } from '../../utility/hex';

const { isRetreating, getPreferredX, scoreMoveHex, scoreAbilityHex, getAbilityPriority } =
	SnowBunnyStrategy as Required<typeof SnowBunnyStrategy>;

// ---------------------------------------------------------------------------
// Shared mock builders
// ---------------------------------------------------------------------------

/** Create a minimal Creature-like mock that satisfies instanceof Creature. */
const makeCreature = ({
	id = 1,
	team = 0,
	x = 0,
	y = 0,
	health = 55,
	maxHealth = 55,
	energy = 75,
	maxEnergy = 75,
	level = 1,
	size = 1,
	frozen = false,
	flipped = false,
	abilities = [] as any[],
	adjacentHexes = (_: number) => [] as Hex[],
}: Partial<{
	id: number;
	team: number;
	x: number;
	y: number;
	health: number;
	maxHealth: number;
	energy: number;
	maxEnergy: number;
	level: number;
	size: number;
	frozen: boolean;
	flipped: boolean;
	abilities: any[];
	adjacentHexes: (n: number) => Hex[];
}> = {}) => {
	const c = Object.create(Creature.prototype);
	Object.assign(c, {
		id,
		team,
		x,
		y,
		health,
		stats: { health: maxHealth, energy: maxEnergy },
		energy,
		level,
		size,
		dead: false,
		temp: false,
		hexagons: [{ x, y }],
		player: { id: team, flipped, controller: 'bot' },
		abilities,
		isFrozen: () => frozen,
		adjacentHexes,
	});
	return c as Creature & { team: number };
};

/** Create a minimal Hex mock. */
const makeHex = ({
	x = 0,
	y = 0,
	creature = undefined as (Creature & { team: number }) | undefined,
	adjacentHex = (_: number) => [] as (Hex & { creature?: Creature & { team: number } })[],
} = {}) =>
	({
		x,
		y,
		creature,
		adjacentHex,
	} as unknown as Hex);

/** Create a minimal BotController mock used when calling strategy methods. */
const makeController = ({
	activeCreature,
	creatures = [] as (Creature & { team: number })[],
	drops = [] as any[],
	_flipped = false,
	hexAt = (_x: number, _y: number) => undefined as Hex | undefined,
	closestDistanceToEnemyFn = (_pos: { x: number; y: number }) => 10,
	isRetreatingFn = (_c: Creature) => false,
}: {
	activeCreature: Creature & { team: number };
	creatures?: (Creature & { team: number })[];
	drops?: any[];
	_flipped?: boolean;
	hexAt?: (x: number, y: number) => Hex | undefined;
	closestDistanceToEnemyFn?: (pos: { x: number; y: number }) => number;
	isRetreatingFn?: (c: Creature) => boolean;
}) => ({
	game: {
		activeCreature,
		creatures: [activeCreature, ...creatures],
		loot: drops,
		grid: {
			hexes: [Array(16).fill(null)],
			hexAt,
		},
	},
	getStrategyFor: () => undefined,
	closestDistanceToEnemy: closestDistanceToEnemyFn,
	isRetreating: isRetreatingFn,
	getPreferredX: (c: Creature & { player: { flipped: boolean } }) => {
		const boardWidth = 15;
		return c.player.flipped ? boardWidth * 0.95 : boardWidth * 0.05;
	},
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SnowBunnyStrategy.isRetreating', () => {
	test('returns true at 44% health (above generic 30% threshold)', () => {
		const creature = makeCreature({ health: 24, maxHealth: 55 }); // ~43.6%
		const controller = makeController({ activeCreature: creature });
		expect(isRetreating(creature, controller as any)).toBe(true);
	});

	test('returns false at 50% health (safe range for Snow Bunny)', () => {
		const creature = makeCreature({ health: 28, maxHealth: 55 }); // ~50.9%
		const controller = makeController({ activeCreature: creature });
		expect(isRetreating(creature, controller as any)).toBe(false);
	});

	test('returns true when energy is below 25%', () => {
		const creature = makeCreature({ health: 55, maxHealth: 55, energy: 18, maxEnergy: 75 }); // 24%
		const controller = makeController({ activeCreature: creature });
		expect(isRetreating(creature, controller as any)).toBe(true);
	});
});

describe('SnowBunnyStrategy.getPreferredX', () => {
	test('returns ~5% from left edge for non-flipped player', () => {
		const creature = makeCreature({ flipped: false });
		const controller = makeController({ activeCreature: creature });
		expect(getPreferredX(creature, controller as any)).toBeCloseTo(0.75); // 15 * 0.05
	});

	test('returns ~95% from left edge for flipped player', () => {
		const creature = makeCreature({ flipped: true });
		const controller = makeController({ activeCreature: creature });
		expect(getPreferredX(creature, controller as any)).toBeCloseTo(14.25); // 15 * 0.95
	});
});

describe('SnowBunnyStrategy.scoreMoveHex', () => {
	test('returns undefined when retreating (falls through to generic)', () => {
		const bunny = makeCreature({ x: 5 });
		const controller = makeController({
			activeCreature: bunny,
			isRetreatingFn: () => true,
		});
		const hex = makeHex({ x: 5, y: 3 });
		expect(scoreMoveHex(hex, controller as any)).toBeUndefined();
	});

	test('penalises hexes adjacent to enemies', () => {
		const bunny = makeCreature({ team: 0, x: 5 });
		const enemy = makeCreature({ team: 1, x: 6 });
		const safeHex = makeHex({ x: 5, y: 3, adjacentHex: () => [] });
		const dangerHex = makeHex({
			x: 5,
			y: 3,
			adjacentHex: () => [{ ...makeHex({ x: 6, y: 3 }), creature: enemy }] as any,
		});
		const controller = makeController({ activeCreature: bunny });

		const safeScore = scoreMoveHex(safeHex, controller as any) as number;
		const dangerScore = scoreMoveHex(dangerHex, controller as any) as number;
		expect(dangerScore).toBeLessThan(safeScore);
	});

	test('rewards hexes adjacent to allies', () => {
		const bunny = makeCreature({ team: 0, x: 5 });
		const ally = makeCreature({ team: 0, id: 2, x: 4 });
		const openHex = makeHex({ x: 5, y: 3, adjacentHex: () => [] });
		const coveredHex = makeHex({
			x: 5,
			y: 3,
			adjacentHex: () => [{ ...makeHex({ x: 4, y: 3 }), creature: ally }] as any,
		});
		const controller = makeController({ activeCreature: bunny, creatures: [ally] });

		const openScore = scoreMoveHex(openHex, controller as any) as number;
		const coveredScore = scoreMoveHex(coveredHex, controller as any) as number;
		expect(coveredScore).toBeGreaterThan(openScore);
	});

	test('prefers home-side x position (non-flipped: low x is better)', () => {
		const bunny = makeCreature({ team: 0, flipped: false, x: 5 });
		const controller = makeController({ activeCreature: bunny });

		const homeHex = makeHex({ x: 1, y: 3, adjacentHex: () => [] });
		const midHex = makeHex({ x: 8, y: 3, adjacentHex: () => [] });
		const homeScore = scoreMoveHex(homeHex, controller as any) as number;
		const midScore = scoreMoveHex(midHex, controller as any) as number;
		expect(homeScore).toBeGreaterThan(midScore);
	});

	test('penalises staying on same row as enemy after Freezing Spit is used', () => {
		const freezingSpitAbility = { used: true };
		const bunny = makeCreature({
			team: 0,
			x: 3,
			y: 3,
			abilities: [null, null, { used: false }, freezingSpitAbility],
		});
		const enemy = makeCreature({ team: 1, x: 10, y: 3 });
		// Same row as enemy (y=3) vs safe off-row hex (y=4)
		const inLineHex = makeHex({ x: 3, y: 3, adjacentHex: () => [] });
		const offLineHex = makeHex({ x: 3, y: 4, adjacentHex: () => [] });
		const controller = makeController({ activeCreature: bunny, creatures: [enemy] });

		const inLineScore = scoreMoveHex(inLineHex, controller as any) as number;
		const offLineScore = scoreMoveHex(offLineHex, controller as any) as number;
		expect(inLineScore).toBeLessThan(offLineScore);
	});

	test('penalises staying on diagonal axis as enemy after Blowing Wind is used', () => {
		const blowingWindAbility = { used: true };
		const bunny = makeCreature({
			team: 0,
			x: 4,
			y: 4,
			abilities: [null, null, blowingWindAbility, { used: false }],
		});
		// Enemy at (6, 6): dx=2, dy=2, floor(2/2)=1 ≠ 2 — NOT diagonal
		// Enemy at (6, 4): dx=2, dy=0 — same row (straight)
		// Let's use: enemy at (6, 6): dx=2, dy=2, floor(dy/2)=1 ≠ dx=2 → not diagonal
		// Use: enemy at (5, 6): dx=1, dy=2, floor(2/2)=1 === dx=1 → diagonal ✓
		const enemy = makeCreature({ team: 1, x: 5, y: 6 });
		const diagHex = makeHex({ x: 4, y: 4, adjacentHex: () => [] }); // same diagonal as enemy
		const safeHex = makeHex({ x: 4, y: 5, adjacentHex: () => [] }); // dy=1, dx=0 → not diagonal
		const controller = makeController({ activeCreature: bunny, creatures: [enemy] });

		const diagScore = scoreMoveHex(diagHex, controller as any) as number;
		const safeScore = scoreMoveHex(safeHex, controller as any) as number;
		expect(diagScore).toBeLessThan(safeScore);
	});

	test('does NOT penalise in-line position when abilities have not been used', () => {
		const bunny = makeCreature({
			team: 0,
			x: 3,
			y: 3,
			abilities: [null, null, { used: false }, { used: false }],
		});
		const enemy = makeCreature({ team: 1, x: 10, y: 3 });
		const inLineHex = makeHex({ x: 3, y: 3, adjacentHex: () => [] });
		const controller = makeController({ activeCreature: bunny, creatures: [enemy] });

		// Score should not have the penalty — just check it is not massively negative
		const score = scoreMoveHex(inLineHex, controller as any) as number;
		// Without the penalty the score is only zone-preference based; should be > -50
		expect(score).toBeGreaterThan(-50);
	});
});

describe('SnowBunnyStrategy.scoreAbilityHex – Freezing Spit (index 3)', () => {
	test('returns NEGATIVE_INFINITY for non-enemy hex', () => {
		const bunny = makeCreature({ team: 0, x: 5 });
		const ally = makeCreature({ team: 0, id: 2, x: 3 });
		const hex = makeHex({ x: 3, y: 3, creature: ally });
		const controller = makeController({ activeCreature: bunny });
		expect(scoreAbilityHex(hex, 3, controller as any)).toBe(Number.NEGATIVE_INFINITY);
	});

	test('prefers more distant enemies (higher crush damage scaling)', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const nearEnemy = makeCreature({ team: 1, x: 7, y: 3, health: 30 });
		const farEnemy = makeCreature({ team: 1, x: 9, y: 3, health: 30 });
		const nearHex = makeHex({ x: 7, y: 3, creature: nearEnemy });
		const farHex = makeHex({ x: 9, y: 3, creature: farEnemy });
		const controller = makeController({ activeCreature: bunny, creatures: [nearEnemy, farEnemy] });

		const nearScore = scoreAbilityHex(nearHex, 3, controller as any) as number;
		const farScore = scoreAbilityHex(farHex, 3, controller as any) as number;
		expect(farScore).toBeGreaterThan(nearScore);
	});

	test('prefers unfrozen target over a healthy frozen one (re-freeze bonus wasted)', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const frozenEnemy = makeCreature({
			team: 1,
			x: 8,
			y: 3,
			health: 40,
			maxHealth: 55,
			frozen: true,
		});
		const normalEnemy = makeCreature({
			team: 1,
			x: 8,
			y: 3,
			health: 40,
			maxHealth: 55,
			frozen: false,
		});
		const frozenHex = makeHex({ x: 8, y: 3, creature: frozenEnemy });
		const normalHex = makeHex({ x: 8, y: 3, creature: normalEnemy });
		const controller = makeController({ activeCreature: bunny });

		const frozenScore = scoreAbilityHex(frozenHex, 3, controller as any) as number;
		const normalScore = scoreAbilityHex(normalHex, 3, controller as any) as number;
		expect(frozenScore).toBeLessThan(normalScore);
	});

	test('prioritises finishing a low-health frozen target', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const dyingFrozenEnemy = makeCreature({
			team: 1,
			x: 8,
			y: 3,
			health: 5,
			maxHealth: 55,
			frozen: true,
		});
		const healthyEnemy = makeCreature({
			team: 1,
			x: 8,
			y: 3,
			health: 40,
			maxHealth: 55,
			frozen: false,
		});
		const dyingHex = makeHex({ x: 8, y: 3, creature: dyingFrozenEnemy });
		const healthyHex = makeHex({ x: 8, y: 3, creature: healthyEnemy });
		const controller = makeController({ activeCreature: bunny });

		const dyingScore = scoreAbilityHex(dyingHex, 3, controller as any) as number;
		const healthyScore = scoreAbilityHex(healthyHex, 3, controller as any) as number;
		expect(dyingScore).toBeGreaterThan(healthyScore);
	});
});

describe('SnowBunnyStrategy.scoreAbilityHex – Big Pliers (index 1)', () => {
	test('scores frozen+upgraded target highest', () => {
		const bigPliersAbility = { isUpgraded: () => true };
		const bunny = makeCreature({
			team: 0,
			x: 5,
			abilities: [null, bigPliersAbility, null, null],
		});
		const frozenEnemy = makeCreature({ team: 1, x: 6, health: 30, frozen: true });
		const normalEnemy = makeCreature({ team: 1, x: 6, health: 30, frozen: false });
		const frozenHex = makeHex({ x: 6, y: 3, creature: frozenEnemy });
		const normalHex = makeHex({ x: 6, y: 3, creature: normalEnemy });
		const controller = makeController({ activeCreature: bunny });

		const frozenScore = scoreAbilityHex(frozenHex, 1, controller as any) as number;
		const normalScore = scoreAbilityHex(normalHex, 1, controller as any) as number;
		expect(frozenScore).toBeGreaterThan(normalScore);
	});

	test('penalises Big Pliers on high-threat frozen targets to preserve freeze control', () => {
		const bigPliersAbility = { isUpgraded: () => true };
		const bunny = makeCreature({
			team: 0,
			x: 5,
			abilities: [null, bigPliersAbility, null, null],
		});
		const highThreatFrozen = makeCreature({
			team: 1,
			x: 6,
			health: 50,
			maxHealth: 55,
			energy: 70,
			maxEnergy: 75,
			level: 6,
			frozen: true,
		});
		const lowThreatFrozen = makeCreature({
			team: 1,
			x: 6,
			health: 20,
			maxHealth: 55,
			energy: 15,
			maxEnergy: 75,
			level: 2,
			frozen: true,
		});
		const highThreatHex = makeHex({ x: 6, y: 3, creature: highThreatFrozen });
		const lowThreatHex = makeHex({ x: 6, y: 3, creature: lowThreatFrozen });
		const controller = makeController({ activeCreature: bunny });

		const highThreatScore = scoreAbilityHex(highThreatHex, 1, controller as any) as number;
		const lowThreatScore = scoreAbilityHex(lowThreatHex, 1, controller as any) as number;
		expect(highThreatScore).toBeLessThan(lowThreatScore);
	});

	test('applies getTargetingPenalty from the target unit strategy', () => {
		const bunny = makeCreature({ team: 0, x: 5 });
		const enemy = makeCreature({ team: 1, x: 6, health: 30, frozen: false });
		// Give the enemy a fake type that maps to a strategy with a penalty
		(enemy as any).type = 'X9';
		const hex = makeHex({ x: 6, y: 3, creature: enemy });
		const controller = makeController({ activeCreature: bunny });

		// Temporarily register a strategy with a -300 penalty for the fake type
		const { unitStrategies } = jest.requireActual('../../bot') as any;
		const restore = unitStrategies['X9'];
		unitStrategies['X9'] = { getTargetingPenalty: () => -300 };

		const penalisedScore = scoreAbilityHex(hex, 1, controller as any) as number;
		unitStrategies['X9'] = restore; // clean up

		const noPenaltyScore = scoreAbilityHex(
			makeHex({ x: 6, y: 3, creature: makeCreature({ team: 1, x: 6, health: 30 }) }),
			1,
			controller as any,
		) as number;

		expect(penalisedScore).toBeLessThan(noPenaltyScore);
	});
});

describe('SnowBunnyStrategy.scoreAbilityHex – Blowing Wind (index 2)', () => {
	test('prefers close small enemies over close large enemies', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const smallEnemy = makeCreature({ team: 1, x: 7, y: 3, size: 1 });
		const largeEnemy = makeCreature({ team: 1, x: 7, y: 3, size: 5 });
		const smallHex = makeHex({ x: 7, y: 3, creature: smallEnemy });
		const largeHex = makeHex({ x: 7, y: 3, creature: largeEnemy });
		const controller = makeController({
			activeCreature: bunny,
			creatures: [smallEnemy, largeEnemy],
		});

		const smallScore = scoreAbilityHex(smallHex, 2, controller as any) as number;
		const largeScore = scoreAbilityHex(largeHex, 2, controller as any) as number;
		expect(smallScore).toBeGreaterThan(largeScore);
	});

	test('prefers frozen close enemies over non-frozen close enemies', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const frozenEnemy = makeCreature({ team: 1, x: 7, y: 3, size: 2, frozen: true });
		const normalEnemy = makeCreature({ team: 1, x: 7, y: 3, size: 2, frozen: false });
		const frozenHex = makeHex({ x: 7, y: 3, creature: frozenEnemy });
		const normalHex = makeHex({ x: 7, y: 3, creature: normalEnemy });
		const controller = makeController({
			activeCreature: bunny,
			creatures: [frozenEnemy, normalEnemy],
		});

		const frozenScore = scoreAbilityHex(frozenHex, 2, controller as any) as number;
		const normalScore = scoreAbilityHex(normalHex, 2, controller as any) as number;
		expect(frozenScore).toBeGreaterThan(normalScore);
	});

	test('penalises pushing enemy next to a low-health ally', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const enemy = makeCreature({ team: 1, x: 7, y: 3, size: 1 });
		// Weak ally sits at x=12 – approximate landing (7 + 5 push steps) = 12
		const weakAlly = makeCreature({
			team: 0,
			id: 3,
			x: 12,
			y: 3,
			health: 10,
			maxHealth: 55,
		});
		// Safe push scenario: no allies near landing
		const safeEnemy = makeCreature({ team: 1, x: 7, y: 3, size: 1 });
		const endangeringHex = makeHex({ x: 7, y: 3, creature: enemy });
		const safeHex = makeHex({ x: 7, y: 3, creature: safeEnemy });

		const dangerController = makeController({
			activeCreature: bunny,
			creatures: [enemy, weakAlly],
		});
		const safeController = makeController({
			activeCreature: bunny,
			creatures: [safeEnemy],
		});

		const dangerScore = scoreAbilityHex(endangeringHex, 2, dangerController as any) as number;
		const safeScore = scoreAbilityHex(safeHex, 2, safeController as any) as number;
		expect(dangerScore).toBeLessThan(safeScore);
	});

	test('penalises pushing ally onto a trap path', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3 });
		const allyInDanger = makeCreature({ team: 0, id: 2, x: 7, y: 3, size: 1 });
		const trapHex = makeHex({ x: 9, y: 3 });
		Object.defineProperty(trapHex, 'trap', { get: () => ({ name: 'spike' }) });

		const allyHex = makeHex({ x: 7, y: 3, creature: allyInDanger });
		const safeAllyHex = makeHex({ x: 7, y: 3, creature: allyInDanger });

		const trapController = makeController({
			activeCreature: bunny,
			creatures: [allyInDanger],
			hexAt: (x, y) => (x === 9 && y === 3 ? (trapHex as any) : undefined),
			closestDistanceToEnemyFn: (pos) => (pos.x <= 7 ? 1 : 5),
		});
		const safeController = makeController({
			activeCreature: bunny,
			creatures: [allyInDanger],
			hexAt: () => undefined,
			closestDistanceToEnemyFn: (pos) => (pos.x <= 7 ? 1 : 5),
		});

		const trapScore = scoreAbilityHex(allyHex, 2, trapController as any) as number;
		const safeScore = scoreAbilityHex(safeAllyHex, 2, safeController as any) as number;
		expect(trapScore).toBeLessThan(safeScore);
	});
});

describe('SnowBunnyStrategy.getAbilityPriority', () => {
	test('in energy-limited directional turns, prefers Freezing Spit first for far targets', () => {
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			energy: 30,
			maxEnergy: 75,
			adjacentHexes: () => [],
		});
		const farEnemy = makeCreature({ team: 1, x: 10, y: 3 });
		const controller = makeController({ activeCreature: bunny, creatures: [farEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([3, 2, 1]);
	});

	test('in energy-limited directional turns, prefers Blowing Wind first for close targets', () => {
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			energy: 30,
			maxEnergy: 75,
			adjacentHexes: () => [],
		});
		const closeEnemy = makeCreature({ team: 1, x: 7, y: 3 });
		const controller = makeController({ activeCreature: bunny, creatures: [closeEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([2, 3, 1]);
	});

	test('prefers Big Pliers first for adjacent enemies with low push distance', () => {
		const closeBulkyEnemy = makeCreature({ team: 1, x: 6, y: 3, size: 5, frozen: false });
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			energy: 30,
			maxEnergy: 75,
			adjacentHexes: () => [makeHex({ x: 6, y: 3, creature: closeBulkyEnemy })],
		});
		const controller = makeController({ activeCreature: bunny, creatures: [closeBulkyEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([1, 2, 3]);
	});

	test('prefers Blowing Wind before Freezing Spit when both can target an enemy', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3, adjacentHexes: () => [] });
		const enemyInLine = makeCreature({ team: 1, x: 8, y: 3 });
		const controller = makeController({ activeCreature: bunny, creatures: [enemyInLine] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([2, 3, 1]);
	});

	test('prefers Freezing Spit first at melee when upgraded and target is not very low health', () => {
		const meleeEnemy = makeCreature({ team: 1, id: 2, x: 6, y: 3, health: 40, maxHealth: 55 });
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			abilities: [null, null, { used: false }, { isUpgraded: () => true }],
			adjacentHexes: () => [makeHex({ x: 6, y: 3, creature: meleeEnemy })],
		});
		const controller = makeController({ activeCreature: bunny, creatures: [meleeEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([3, 2, 1]);
	});

	test('keeps Blowing Wind first when upgraded melee target is very low health', () => {
		const lowHealthMeleeEnemy = makeCreature({
			team: 1,
			id: 2,
			x: 6,
			y: 3,
			health: 10,
			maxHealth: 55,
		});
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			abilities: [null, null, { used: false }, { isUpgraded: () => true }],
			adjacentHexes: () => [makeHex({ x: 6, y: 3, creature: lowHealthMeleeEnemy })],
		});
		const controller = makeController({
			activeCreature: bunny,
			creatures: [lowHealthMeleeEnemy],
		});
		expect(getAbilityPriority(bunny, controller as any)).toEqual([2, 3, 1]);
	});

	test('Big Pliers goes first when a low-threat frozen enemy is adjacent', () => {
		const frozenEnemy = makeCreature({
			team: 1,
			id: 2,
			health: 20,
			maxHealth: 55,
			energy: 15,
			maxEnergy: 75,
			level: 2,
			frozen: true,
		});
		const adjacentHexWithFrozenEnemy = makeHex({ creature: frozenEnemy as any });
		const bunny = makeCreature({
			adjacentHexes: () => [adjacentHexWithFrozenEnemy],
		});
		const controller = makeController({ activeCreature: bunny, creatures: [frozenEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([1, 3, 2]);
	});

	test('does not open with Big Pliers against high-threat frozen adjacent enemy', () => {
		const highThreatFrozenEnemy = makeCreature({
			team: 1,
			id: 2,
			x: 6,
			y: 3,
			health: 50,
			maxHealth: 55,
			energy: 70,
			maxEnergy: 75,
			level: 6,
			frozen: true,
		});
		const adjacentHexWithFrozenEnemy = makeHex({
			x: 6,
			y: 3,
			creature: highThreatFrozenEnemy as any,
		});
		const bunny = makeCreature({
			team: 0,
			x: 5,
			y: 3,
			adjacentHexes: () => [adjacentHexWithFrozenEnemy],
		});
		const controller = makeController({
			activeCreature: bunny,
			creatures: [highThreatFrozenEnemy],
		});
		expect(getAbilityPriority(bunny, controller as any)).toEqual([2, 3, 1]);
	});

	test('falls back to Freezing Spit first when no shared directional enemy exists', () => {
		const bunny = makeCreature({ team: 0, x: 5, y: 3, adjacentHexes: () => [makeHex()] });
		const offAxisEnemy = makeCreature({ team: 1, x: 6, y: 4 });
		const controller = makeController({ activeCreature: bunny, creatures: [offAxisEnemy] });
		expect(getAbilityPriority(bunny, controller as any)).toEqual([3, 2, 1]);
	});
});
