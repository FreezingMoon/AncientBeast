import { jest, expect, describe, test, afterEach } from '@jest/globals';

// Mock heavy dependencies before importing bot
jest.mock('../ability');
jest.mock('../utility/hex', () => {
	return {
		Hex: class Hex {},
	};
});
// Provide a minimal Creature class so that `instanceof Creature` works in
// BotController.scoreAbilityHex without pulling in the full creature module
// (which transitively requires jQuery and other DOM dependencies).
jest.mock('../creature', () => ({
	Creature: class Creature {},
}));

import BotController, { unitStrategies } from '../bot';
import { createGameChannels } from '../events/factory';
import { Creature } from '../creature';
import type Game from '../game';
import { Hex } from '../utility/hex';
import { Team } from '../utility/team';

// Minimal mock creature for testing.
// Object.create(Creature.prototype) ensures `instanceof Creature` is true in
// BotController.scoreAbilityHex so the creature-scoring branches actually run.
const makeCreature = ({
	id,
	team,
	x,
	y,
	controller = 'human',
	type = 'T0',
	health = 100,
	maxHealth = 100,
	size = 1,
	endurance = 100,
	maxEndurance = 100,
}: {
	id: number;
	team: number;
	x: number;
	y: number;
	controller?: 'human' | 'bot';
	type?: string;
	health?: number;
	maxHealth?: number;
	size?: number;
	endurance?: number;
	maxEndurance?: number;
}) => {
	const creature = Object.create(Creature.prototype);
	const player = {
		id: team,
		controller,
		plasma: 0,
		creatures: [] as Creature[],
	};
	Object.assign(creature, {
		id,
		team,
		type,
		level: 1,
		x,
		y,
		health,
		size,
		dead: false,
		temp: false,
		hexagons: [{ x, y, pos: { x, y } }],
		player,
		abilities: [],
		remainingMove: 0,
		isDarkPriest: () => type === '--',
		calculatePath: jest.fn(() => []),
		queryMove: jest.fn(),
		stats: {
			health: maxHealth,
			energy: 100,
			endurance: maxEndurance,
		},
		energy: 100,
		endurance,
		protectedFromFatigue: false,
		isFatigued: () => false,
		effects: [],
	});
	return creature as Creature & {
		id: number;
		team: number;
		type: string;
		x: number;
		y: number;
		health: number;
		size: number;
		level: number;
		dead: boolean;
		temp: boolean;
		hexagons: { x: number; y: number; pos: { x: number; y: number } }[];
		player: {
			id: number;
			controller: 'human' | 'bot';
			plasma: number;
			creatures: Creature[];
		};
		abilities: unknown[];
		remainingMove: number;
		isDarkPriest: () => boolean;
		calculatePath: jest.Mock;
		queryMove: jest.Mock;
		stats: { health: number; energy: number; endurance: number };
		energy: number;
		endurance: number;
		protectedFromFatigue: boolean;
		isFatigued: () => boolean;
		effects: unknown[];
	};
};

// Minimal mock game for testing
const makeGame = (activeCreature: ReturnType<typeof makeCreature>, otherCreatures = []) =>
	({
		activeCreature,
		creatures: [activeCreature, ...otherCreatures],
		drops: [],
		grid: {
			lastQueryOpt: undefined,
			hexes: [[makeHex({ x: 0, y: 0 })]],
			findCreatureMovementHexes: () => [],
		},
		multiplayer: false,
		gameState: 'playing',
		turn: 0,
		minimumTurnBeforeFleeing: 12,
		freezedInput: false,
		turnThrottle: false,
		channels: createGameChannels(),
		skipTurn: jest.fn(),
		retrieveCreatureStats: () => ({ size: 1 }),
		isSeatBotControlled: (player: { controller?: string } | undefined) =>
			player?.controller === 'bot',
	} as unknown as Game);

// Helper to create minimal Hex mock for testing
const makeHex = ({
	x,
	y,
	creature,
	trap,
	adjacentHex,
}: {
	x: number;
	y: number;
	creature?: ReturnType<typeof makeCreature>;
	trap?: {
		effects: Array<{
			trigger?: string;
			name?: string;
			specialHint?: string;
			effectFn?: (...args: unknown[]) => unknown;
		}>;
	};
	adjacentHex?: (radius: number) => Hex[];
}) =>
	({
		x,
		y,
		creature,
		trap,
		adjacentHex: adjacentHex ?? ((_radius: number) => [] as Hex[]),
	} as unknown as Hex);

/** A Poisonous Vine trap: damages the unit standing on it when it steps out. */
const makeDepartureTrap = () => ({
	effects: [
		{
			trigger: 'onStepOut',
			name: 'Poisonous Vine',
			effectFn: () => {
				/* noop */
			},
		},
	],
});

/** A fire trap: damages whatever steps into it. */
const makeEntryTrap = () => ({
	effects: [
		{
			trigger: 'onStepIn',
			name: 'burn damage',
			effectFn: () => {
				/* noop */
			},
		},
	],
});

const makeAbility = (upgraded: boolean) =>
	({
		isUpgraded: () => upgraded,
	} as unknown as Creature['abilities'][number]);

describe('BotController', () => {
	afterEach(() => {
		jest.useRealTimers();
	});

	test('2v2 targeting ignores allied players on the same team', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const alliedCreature = makeCreature({
			id: 2,
			team: 2,
			x: 1,
			y: 0,
		});
		const enemyCreature = makeCreature({
			id: 3,
			team: 1,
			x: 5,
			y: 0,
			health: 40,
		});
		const game = makeGame(activeCreature, [alliedCreature, enemyCreature]);
		const bot = new BotController(game);

		expect(bot.closestDistanceToEnemy({ x: 0, y: 0 })).toBe(5);
		// Allied creature at (1,0): team 2, same parity as active team 0 → ally branch → score = -200
		expect(bot.scoreAbilityHex(makeHex({ x: 1, y: 0, creature: alliedCreature }))).toBe(-200);
		// Enemy creature at (5,0): team 1, different parity → enemy branch → score = 1000 - 40 + 1*10 = 970
		// Enemy hex should score higher than allied hex
		expect(bot.scoreAbilityHex(makeHex({ x: 5, y: 0, creature: enemyCreature }))).toBeGreaterThan(
			bot.scoreAbilityHex(makeHex({ x: 1, y: 0, creature: alliedCreature })),
		);
	});

	test('late-match bot aggressively targets a player with no plasma and no units', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: 'S1',
		});
		const enemyDarkPriest = makeCreature({
			id: 2,
			team: 1,
			x: 8,
			y: 0,
			type: '--',
			health: 60,
		});
		enemyDarkPriest.player.plasma = 0;
		enemyDarkPriest.player.creatures = [enemyDarkPriest];

		const game = makeGame(activeCreature, [enemyDarkPriest]);
		game.turn = 18;
		const bot = new BotController(game);

		expect(bot.scoreAbilityHex(makeHex({ x: 8, y: 0, creature: enemyDarkPriest }))).toBeGreaterThan(
			1000 - enemyDarkPriest.health + enemyDarkPriest.size * 10 + 420,
		);
	});

	test('late-match bonus applies to any defenseless Dark Priest, not only the first enemy', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: 'S1',
		});
		const firstEnemyDarkPriest = makeCreature({
			id: 2,
			team: 1,
			x: 2,
			y: 0,
			type: '--',
			health: 60,
		});
		const secondEnemyDarkPriest = makeCreature({
			id: 3,
			team: 3,
			x: 8,
			y: 0,
			type: '--',
			health: 60,
		});
		firstEnemyDarkPriest.player.plasma = 0;
		firstEnemyDarkPriest.player.creatures = [firstEnemyDarkPriest];
		secondEnemyDarkPriest.player.plasma = 0;
		secondEnemyDarkPriest.player.creatures = [secondEnemyDarkPriest];

		const game = makeGame(activeCreature, [firstEnemyDarkPriest, secondEnemyDarkPriest]);
		game.turn = 18;
		const bot = new BotController(game);

		expect(
			bot.scoreAbilityHex(makeHex({ x: 8, y: 0, creature: secondEnemyDarkPriest })),
		).toBeGreaterThan(1000 - secondEnemyDarkPriest.health + secondEnemyDarkPriest.size * 10);
	});

	test('strategy override scoring does not add defenseless bonus when target stats are invalid', () => {
		const strategyType = 'Z7';
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: strategyType,
		});
		const enemyDarkPriest = makeCreature({
			id: 2,
			team: 1,
			x: 8,
			y: 0,
			type: '--',
			health: 60,
		});
		enemyDarkPriest.player.plasma = 0;
		enemyDarkPriest.player.creatures = [enemyDarkPriest];
		enemyDarkPriest.stats.health = 0;

		const game = makeGame(activeCreature, [enemyDarkPriest]);
		game.turn = 18;
		const bot = new BotController(game);
		const originalStrategy = unitStrategies[strategyType];
		unitStrategies[strategyType] = {
			scoreAbilityHex: () => 123,
		};

		expect(bot.scoreAbilityHex(makeHex({ x: 8, y: 0, creature: enemyDarkPriest }))).toBe(123);

		if (originalStrategy) {
			unitStrategies[strategyType] = originalStrategy;
		} else {
			delete unitStrategies[strategyType];
		}
	});

	test('late-match defenseless-player bonus does not apply while opponent still has units', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: 'S1',
		});
		const enemyDarkPriest = makeCreature({
			id: 2,
			team: 1,
			x: 8,
			y: 0,
			type: '--',
			health: 60,
		});
		const enemyUnit = makeCreature({
			id: 3,
			team: 1,
			x: 9,
			y: 0,
			type: 'S1',
		});
		enemyDarkPriest.player.plasma = 0;
		enemyDarkPriest.player.creatures = [enemyDarkPriest, enemyUnit];

		const game = makeGame(activeCreature, [enemyDarkPriest, enemyUnit]);
		game.turn = 18;
		const bot = new BotController(game);
		const targetHex = makeHex({ x: 8, y: 0, creature: enemyDarkPriest });

		const scoreWithUnits = bot.scoreAbilityHex(targetHex);
		enemyUnit.dead = true;
		const scoreWithoutUnits = bot.scoreAbilityHex(targetHex);

		expect(scoreWithoutUnits).toBeGreaterThan(scoreWithUnits);
	});

	test('late-match movement favors closing distance to a defenseless Dark Priest', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: 'S1',
		});
		const enemyDarkPriest = makeCreature({
			id: 2,
			team: 1,
			x: 8,
			y: 0,
			type: '--',
		});
		enemyDarkPriest.player.plasma = 0;
		enemyDarkPriest.player.creatures = [enemyDarkPriest];

		const game = makeGame(activeCreature, [enemyDarkPriest]);
		game.turn = 18;
		const bot = new BotController(game);
		const farHex = makeHex({ x: 1, y: 0 });
		const closeHex = makeHex({ x: 7, y: 0 });

		expect(bot.scoreMoveHex(closeHex)).toBeGreaterThan(bot.scoreMoveHex(farHex));
	});

	test('query resolution schedules a fallback decision after confirm', () => {
		jest.useFakeTimers();

		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
			health: 30,
		});
		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;
		bot.pendingAction = { type: 'ability', abilityIndex: 0 };

		const onSelect = jest.fn();
		const onConfirm = jest.fn();
		const queueDecisionSpy = jest.spyOn(bot, 'queueDecision').mockImplementation(() => undefined);

		bot.resolveQuery(
			{ hexes: [makeHex({ x: 1, y: 0, creature: enemyCreature })] },
			{
				onSelect,
				onConfirm,
			},
		);

		jest.advanceTimersByTime(50);
		expect(onSelect).toHaveBeenCalled();

		jest.advanceTimersByTime(90);
		expect(onConfirm).toHaveBeenCalled();
		jest.runOnlyPendingTimers();
		expect(bot.pendingAction).toBeNull();
		expect(queueDecisionSpy).toHaveBeenCalledWith(1260);
	});

	test('query resolution preserves pending ability for chained bot queries', () => {
		jest.useFakeTimers();

		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const firstTarget = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
			health: 30,
		});
		const destinationHex = makeHex({ x: 2, y: 0 });
		const game = makeGame(activeCreature, [firstTarget]);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;
		bot.pendingAction = { type: 'ability', abilityIndex: 3 };
		jest.spyOn(bot, 'queueDecision').mockImplementation(() => undefined);

		const secondOnSelect = jest.fn();
		const secondOnConfirm = jest.fn();
		const firstOnConfirm = jest.fn(() => {
			bot.resolveQuery(
				{ hexes: [destinationHex] },
				{
					onSelect: secondOnSelect,
					onConfirm: secondOnConfirm,
				},
			);
		});

		bot.resolveQuery(
			{ hexes: [makeHex({ x: 1, y: 0, creature: firstTarget })] },
			{
				onSelect: jest.fn(),
				onConfirm: firstOnConfirm,
			},
		);

		jest.advanceTimersByTime(140);
		expect(firstOnConfirm).toHaveBeenCalled();
		expect(bot.pendingAction).not.toBeNull();
		expect(bot.isResolvingQuery).toBe(true);
		expect(bot.pendingAction).not.toBeNull();

		jest.advanceTimersByTime(50);
		expect(secondOnSelect).toHaveBeenCalled();

		jest.advanceTimersByTime(90);
		expect(secondOnConfirm).toHaveBeenCalled();
		jest.runOnlyPendingTimers();
		expect(bot.pendingAction).toBeNull();
	});

	test('query resolution clears pending action when onConfirm throws', () => {
		jest.useFakeTimers();

		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
			health: 30,
		});
		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;
		bot.pendingAction = { type: 'ability', abilityIndex: 2 };
		const queueDecisionSpy = jest.spyOn(bot, 'queueDecision').mockImplementation(() => undefined);

		bot.resolveQuery(
			{ hexes: [makeHex({ x: 1, y: 0, creature: enemyCreature })] },
			{
				onSelect: jest.fn(),
				onConfirm: jest.fn(() => {
					throw new Error('confirm failed');
				}),
			},
		);

		jest.advanceTimersByTime(140);
		expect(bot.pendingAction).toBeNull();
		expect(bot.failedAbilityIds.has(2)).toBe(true);
		expect(queueDecisionSpy).toHaveBeenCalledWith(120);
	});

	test('stale pending ability action is cleared to avoid turn freeze', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const game = makeGame(activeCreature);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;
		bot.pendingAction = { type: 'ability', abilityIndex: 1 };
		(bot as unknown as { pendingActionSetAt: number }).pendingActionSetAt = 100;
		(bot as unknown as { stalePendingActionMs: number }).stalePendingActionMs = 200;

		const queueDecisionSpy = jest.spyOn(bot, 'queueDecision').mockImplementation(() => undefined);
		const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(1000);

		bot.takeTurn();

		expect(bot.pendingAction).toBeNull();
		expect(bot.failedAbilityIds.has(1)).toBe(true);
		expect(queueDecisionSpy).toHaveBeenCalledWith(120);

		dateNowSpy.mockRestore();
	});

	test('ability query skips low-value target when strategy minimum score is not met', () => {
		const strategyType = 'Z9';
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			type: strategyType,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
		});
		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'ability', abilityIndex: 0 };

		const originalStrategy = unitStrategies[strategyType];
		unitStrategies[strategyType] = {
			scoreAbilityHex: () => 180,
			getAbilityMinScore: () => 220,
		};

		const picked = bot.chooseHexForCurrentQuery([makeHex({ x: 1, y: 0, creature: enemyCreature })]);

		expect(picked).toBeUndefined();

		if (originalStrategy) {
			unitStrategies[strategyType] = originalStrategy;
		} else {
			delete unitStrategies[strategyType];
		}
	});

	test('ability query selects target when strategy minimum score is met', () => {
		const strategyType = 'Z8';
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			type: strategyType,
			x: 0,
			y: 0,
			controller: 'bot',
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
		});
		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'ability', abilityIndex: 0 };

		const targetHex = makeHex({ x: 1, y: 0, creature: enemyCreature });

		const originalStrategy = unitStrategies[strategyType];
		unitStrategies[strategyType] = {
			scoreAbilityHex: () => 260,
			getAbilityMinScore: () => 220,
		};

		const picked = bot.chooseHexForCurrentQuery([targetHex]);

		expect(picked).toBe(targetHex);

		if (originalStrategy) {
			unitStrategies[strategyType] = originalStrategy;
		} else {
			delete unitStrategies[strategyType];
		}
	});

	test('bot does not get stuck when ability use opens no query', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});

		const abilityUse = jest.fn();
		activeCreature.abilities = [
			{
				used: false,
				getTrigger: () => 'onQuery',
				require: () => true,
				use: abilityUse,
				creature: activeCreature,
				game: {} as unknown as Game,
				id: 0,
				priority: 0,
				timesUsed: 0,
				timesUsedThisTurn: 0,
				token: 0,
				upgraded: false,
				title: 'Test Ability',
				_disableCooldowns: false,
				_infiniteEnergy: false,
				_energySelfUpgraded: 0,
				_getMaxDistance: () => 0,
				_targetTeam: Team.Enemy,
				_targets: [],
				_addOffenseBuff: () => undefined,
				_maxTransferAmount: 0,
				_damaged: false,
				_executeHealthThreshold: 0,
				_getDirections: () => [],
				_activateOnAttacker: () => false,
				_activateOnTarget: () => undefined,
			} as unknown as Creature['abilities'][number],
		];
		activeCreature.remainingMove = 0;

		const game = makeGame(activeCreature);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;

		bot.takeTurn();

		expect(abilityUse).toHaveBeenCalledTimes(1);
		expect(bot.pendingAction).toBeNull();
		expect(bot.failedAbilityIds.has(0)).toBe(true);
		expect(game.skipTurn).toHaveBeenCalledWith({ noTooltip: true });
	});

	test('bot does not get stuck when ability use opens an empty query (no viable targets)', () => {
		// Reproduces the "no energy / no targets" freeze: ability.use() calls queryHexes
		// with an empty hexes array, which causes resolveQuery to clear pendingAction
		// synchronously *inside* ability.use().  The guard must not return true in this case.
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});

		const abilityUse = jest.fn().mockImplementation(function () {
			// Simulate queryHexes being called with no valid hexes, causing resolveQuery
			// to clear pendingAction and mark the ability as failed before use() returns.
			bot.resolveQuery({ hexes: [] }, { onSelect: jest.fn(), onConfirm: jest.fn() });
		});

		activeCreature.abilities = [
			{
				used: false,
				getTrigger: () => 'onQuery',
				require: () => true,
				use: abilityUse,
				creature: activeCreature,
				game: {} as unknown as Game,
				id: 0,
				priority: 0,
				timesUsed: 0,
				timesUsedThisTurn: 0,
				token: 0,
				upgraded: false,
				title: 'Test Ability',
				_disableCooldowns: false,
				_infiniteEnergy: false,
				_energySelfUpgraded: 0,
				_getMaxDistance: () => 0,
				_targetTeam: Team.Enemy,
				_targets: [],
				_addOffenseBuff: () => undefined,
				_maxTransferAmount: 0,
				_damaged: false,
				_executeHealthThreshold: 0,
				_getDirections: () => [],
				_activateOnAttacker: () => false,
				_activateOnTarget: () => undefined,
			} as unknown as Creature['abilities'][number],
		];
		activeCreature.remainingMove = 0;

		const game = makeGame(activeCreature);
		// Simulate lastQueryOpt changing (queryHexes DID run, just with empty hexes).
		game.grid.lastQueryOpt = {};
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;

		bot.takeTurn();

		expect(abilityUse).toHaveBeenCalledTimes(1);
		expect(bot.pendingAction).toBeNull();
		expect(bot.failedAbilityIds.has(0)).toBe(true);
		expect(game.skipTurn).toHaveBeenCalledWith({ noTooltip: true });
	});

	test('immoveable bot with remaining movement does not queue move action', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
		});

		activeCreature.remainingMove = 3;
		activeCreature.stats.moveable = false;

		const game = makeGame(activeCreature);
		const bot = new BotController(game);
		bot.activeCreatureId = activeCreature.id;

		bot.takeTurn();

		expect(activeCreature.queryMove).not.toHaveBeenCalled();
		expect(bot.pendingAction).toBeNull();
		expect(game.skipTurn).toHaveBeenCalledWith({ noTooltip: true });
	});

	test('low-health bot prefers a safe tile over a damaging trap tile', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 18,
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 10,
			y: 0,
		});

		const safeHex = makeHex({ x: 3, y: 0 });
		const trapHex = makeHex({
			x: 1,
			y: 0,
			trap: {
				effects: [
					{
						trigger: 'onStepIn',
						name: 'burn damage',
					},
				],
			},
		});

		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		const picked = bot.chooseHexForCurrentQuery([trapHex, safeHex]);

		expect(picked).toBe(safeHex);
		expect(bot.scoreMoveHex(safeHex)).toBeGreaterThan(bot.scoreMoveHex(trapHex));
	});

	test('low-health bot avoids routes that cross damaging traps when a safe route exists', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 20,
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 10,
			y: 0,
		});

		const damagingTrap = {
			effects: [
				{
					trigger: 'onStepOut',
					effectFn: () => {
						/* noop */
					},
				},
			],
		};

		const safeDestination = makeHex({ x: 2, y: 1 });
		const riskyDestination = makeHex({ x: 2, y: 0 });

		activeCreature.calculatePath.mockImplementation(({ x, y }: { x: number; y: number }) => {
			if (x === 2 && y === 0) {
				return [makeHex({ x: 1, y: 0, trap: damagingTrap }), riskyDestination];
			}
			return [safeDestination];
		});

		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		const picked = bot.chooseHexForCurrentQuery([riskyDestination, safeDestination]);

		expect(picked).toBe(safeDestination);
		expect(bot.scoreMoveHex(safeDestination)).toBeGreaterThan(bot.scoreMoveHex(riskyDestination));
	});

	test('low-health bot waits when all movement options are trapped', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 14,
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 10,
			y: 0,
		});

		const trapHexA = makeHex({
			x: 1,
			y: 0,
			trap: {
				effects: [
					{
						trigger: 'onStepIn',
						name: 'poison damage',
					},
				],
			},
		});

		const trapHexB = makeHex({
			x: 1,
			y: 1,
			trap: {
				effects: [
					{
						trigger: 'onStepOut',
						name: 'burn damage',
					},
				],
			},
		});

		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		const picked = bot.chooseHexForCurrentQuery([trapHexA, trapHexB]);

		expect(picked).toBeUndefined();
	});

	test('retreating bot prefers safe path over farther trapped path', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 18,
		});
		const enemyCreature = makeCreature({
			id: 2,
			team: 1,
			x: 1,
			y: 0,
		});

		const safeRetreat = makeHex({ x: 2, y: 0 });
		const trapRetreat = makeHex({
			x: 4,
			y: 0,
			trap: {
				effects: [
					{
						trigger: 'onStepIn',
						name: 'burn damage',
					},
				],
			},
		});

		const game = makeGame(activeCreature, [enemyCreature]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		const picked = bot.chooseHexForCurrentQuery([trapRetreat, safeRetreat]);

		expect(bot.isRetreating(activeCreature)).toBe(true);
		expect(picked).toBe(safeRetreat);
		expect(bot.scoreMoveHex(safeRetreat)).toBeGreaterThan(bot.scoreMoveHex(trapRetreat));
	});

	test('advantaged side is less likely to retreat at borderline health', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 28,
			maxHealth: 100,
		});
		activeCreature.level = 7;
		activeCreature.abilities = [
			makeAbility(true),
			makeAbility(true),
			makeAbility(true),
			{} as unknown as Creature['abilities'][number],
		];

		const strongAlly = makeCreature({
			id: 2,
			team: 2,
			x: 1,
			y: 0,
			health: 100,
			maxHealth: 100,
		});
		strongAlly.level = 6;
		strongAlly.abilities = [
			makeAbility(true),
			makeAbility(true),
			{} as unknown as Creature['abilities'][number],
			{} as unknown as Creature['abilities'][number],
		];

		const weakEnemy = makeCreature({
			id: 3,
			team: 1,
			x: 10,
			y: 0,
			health: 20,
			maxHealth: 100,
		});
		weakEnemy.level = 1;

		const game = makeGame(activeCreature, [strongAlly, weakEnemy]);
		const bot = new BotController(game);

		expect(bot.isRetreating(activeCreature)).toBe(false);
	});

	test('disadvantaged side retreats earlier at moderate health', () => {
		const activeCreature = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			health: 32,
			maxHealth: 100,
		});
		activeCreature.level = 1;

		const strongEnemyA = makeCreature({
			id: 2,
			team: 1,
			x: 8,
			y: 0,
			health: 100,
			maxHealth: 100,
		});
		strongEnemyA.level = 7;
		strongEnemyA.abilities = [
			makeAbility(true),
			makeAbility(true),
			makeAbility(true),
			{} as unknown as Creature['abilities'][number],
		];

		const strongEnemyB = makeCreature({
			id: 3,
			team: 3,
			x: 9,
			y: 0,
			health: 95,
			maxHealth: 100,
		});
		strongEnemyB.level = 6;
		strongEnemyB.abilities = [
			makeAbility(true),
			makeAbility(true),
			{} as unknown as Creature['abilities'][number],
			{} as unknown as Creature['abilities'][number],
		];

		const game = makeGame(activeCreature, [strongEnemyA, strongEnemyB]);
		const bot = new BotController(game);

		expect(bot.isRetreating(activeCreature)).toBe(true);
	});
});

describe('BotController trap handling', () => {
	/** Creature pinned by a Poisonous Vine: leaving the hex triggers damage. */
	const makeVinedAbolished = (health = 100) => {
		const abolished = makeCreature({
			id: 1,
			team: 0,
			x: 0,
			y: 0,
			controller: 'bot',
			type: 'P7',
			health,
		});
		abolished.level = 7;
		// The vine sits under the hexes the unit occupies.
		abolished.hexagons = [
			{ x: 0, y: 0, pos: { x: 0, y: 0 }, trap: makeDepartureTrap() },
		] as unknown as Creature['hexagons'];
		return abolished;
	};

	test('departure traps are priced into every move, so holding can win', () => {
		const abolished = makeVinedAbolished();
		const farEnemy = makeCreature({ id: 2, team: 1, x: 10, y: 0 });

		const plainHex = makeHex({ x: 2, y: 0 });
		const otherPlainHex = makeHex({ x: 3, y: 0 });
		const game = makeGame(abolished, [farEnemy]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		expect(bot.scoreMoveHex(plainHex)).toBeLessThan(bot.getHoldPositionScore(abolished) as number);
		// Both candidates are dragged under the hold bar by the vine, so the bot
		// stands its ground instead of stepping out for no gain.
		expect(bot.chooseHexForCurrentQuery([plainHex, otherPlainHex])).toBeUndefined();
	});

	test('bot leaves a Poisonous Vine when the destination clearly beats staying', () => {
		const abolished = makeVinedAbolished();
		const farEnemy = makeCreature({ id: 2, team: 1, x: 10, y: 0 });

		// Six allied hexes around the destination: cover worth more than the
		// poison the departure triggers.
		const cover = Array.from({ length: 6 }, (_, i) =>
			makeCreature({ id: 10 + i, team: 0, x: 2, y: i }),
		);
		const shelteredHex = makeHex({
			x: 2,
			y: 0,
			adjacentHex: () => cover.map((ally) => makeHex({ x: 2, y: 1, creature: ally })),
		});
		const plainHex = makeHex({ x: 4, y: 0 });

		const game = makeGame(abolished, [farEnemy, ...cover]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		expect(bot.scoreMoveHex(shelteredHex)).toBeGreaterThan(bot.scoreMoveHex(plainHex));
		expect(bot.chooseHexForCurrentQuery([shelteredHex, plainHex])).toBe(shelteredHex);
	});

	test('low-health bot waits rather than poison itself leaving a vine', () => {
		const vined = makeVinedAbolished(18);
		const farEnemy = makeCreature({ id: 2, team: 1, x: 10, y: 0 });

		const hexA = makeHex({ x: 2, y: 0 });
		const hexB = makeHex({ x: 3, y: 0 });
		const game = makeGame(vined, [farEnemy]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'move' };

		expect(bot.chooseHexForCurrentQuery([hexA, hexB])).toBeUndefined();
	});

	test('materialization prefers a safe hex over one covered by a fire trap', () => {
		const darkPriest = makeCreature({
			id: 1,
			team: 0,
			x: 1,
			y: 1,
			controller: 'bot',
			type: '--',
		});

		const fireTrapHex = makeHex({ x: 3, y: 1, trap: makeEntryTrap() });
		const safeHex = makeHex({ x: 3, y: 2 });
		const farEnemy = makeCreature({ id: 2, team: 1, x: 12, y: 1 });
		const game = makeGame(darkPriest, [farEnemy]);
		const bot = new BotController(game);
		bot.pendingAction = { type: 'summon', abilityIndex: 3, summonType: 'A1' };

		expect(bot.scoreSummonHex(safeHex)).toBeGreaterThan(bot.scoreSummonHex(fireTrapHex));
		expect(bot.chooseHexForCurrentQuery([fireTrapHex, safeHex])).toBe(safeHex);
	});

	test('materialization avoids traps covering any part of the new unit', () => {
		// The summoned unit is size 3, so it also triggers traps sitting next to
		// the confirmed hex — not just the one it is clicked on.
		const darkPriest = makeCreature({
			id: 1,
			team: 0,
			x: 1,
			y: 1,
			controller: 'bot',
			type: '--',
		});

		const hexRows: Hex[][] = [];
		for (let y = 0; y < 3; y++) {
			hexRows.push(Array.from({ length: 16 }, (_, x) => makeHex({ x, y })));
		}
		// Fire sits one hex left of the anchor, squarely inside the footprint.
		hexRows[1][4] = makeHex({ x: 4, y: 1, trap: makeEntryTrap() });

		const underFire = hexRows[1][5];
		const clean = hexRows[1][8];
		const farEnemy = makeCreature({ id: 2, team: 1, x: 12, y: 1 });
		const game = makeGame(darkPriest, [farEnemy]);
		game.grid.hexes = hexRows;
		// The summoned unit is size 3, so it triggers traps under all its hexes.
		(game as unknown as { retrieveCreatureStats: () => { size: number } }).retrieveCreatureStats =
			() => ({ size: 3 });
		const bot = new BotController(game);
		bot.pendingAction = { type: 'summon', abilityIndex: 3, summonType: 'A2' };

		expect(bot.scoreSummonHex(clean)).toBeGreaterThan(bot.scoreSummonHex(underFire));
		expect(bot.chooseHexForCurrentQuery([underFire, clean])).toBe(clean);
	});
});
