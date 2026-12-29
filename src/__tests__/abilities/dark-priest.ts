import { beforeEach, describe, expect, jest, test } from '@jest/globals';

jest.mock('jquery', () => ({
	extend: (...args: unknown[]) => Object.assign({}, ...args),
}));

jest.mock('../../game', () => ({
	__esModule: true,
	default: class GameMock {},
}));

jest.mock('../../utility/hex', () => ({
	__esModule: true,
	Hex: class HexMock {},
}));

jest.mock('../../creature', () => ({
	Creature: class CreatureMock {
		sprite = { alpha: 1 };
		cleanHex = jest.fn();
	},
}));

jest.mock('../../vfx/disruptor', () => ({
	spawnDisruptorBeam: jest.fn(),
}));

jest.mock('../../vfx/godlet-materialization', () => ({
	spawnGodletMaterialization: jest.fn(),
}));

jest.mock('../../vfx/lightning/effect', () => ({
	spawnChainLightning: jest.fn(),
}));

import { Creature } from '../../creature';
import loadDarkPriestAbilities from '../../abilities/Dark-Priest';
import { spawnDisruptorBeam } from '../../vfx/disruptor';
import { spawnGodletMaterialization } from '../../vfx/godlet-materialization';
import { spawnChainLightning } from '../../vfx/lightning/effect';
import type { CreatureDeathAnimationType } from '../../creature';

(globalThis as { Phaser?: unknown }).Phaser = {};

type MockHex = {
	x: number;
	y: number;
	pos: { x: number; y: number };
	reachable: boolean;
	setReachable: ReturnType<typeof jest.fn>;
	unsetReachable: ReturnType<typeof jest.fn>;
	isWalkable: ReturnType<typeof jest.fn>;
};

const makeHex = (x: number, y: number, reachable = true): MockHex => ({
	x,
	y,
	pos: { x, y },
	reachable,
	setReachable: jest.fn(function (this: MockHex) {
		this.reachable = true;
	}),
	unsetReachable: jest.fn(function (this: MockHex) {
		this.reachable = false;
	}),
	isWalkable: jest.fn(() => true),
});

describe('Dark Priest materialize query preview guards', () => {
	let spawnHex: MockHex;
	let otherHex: MockHex;
	let queryHexes: ReturnType<typeof jest.fn>;
	let previewCreature: ReturnType<typeof jest.fn>;
	let ability: {
		materialize: (creatureType: string) => void;
		creature: {
			id: number;
			player: { id: number; flipped: boolean; summonCreaturesWithMaterializationSickness: boolean };
			hexagons: [{ adjacentHex: (distance: number) => MockHex[] }];
		};
		isUpgraded: () => boolean;
	};

	beforeEach(() => {
		spawnHex = makeHex(5, 4);
		otherHex = makeHex(9, 4, false);
		queryHexes = jest.fn();
		previewCreature = jest.fn();

		const game = {
			abilities: {} as Record<number, unknown[]>,
			updateQueueDisplay: jest.fn(),
			retrieveCreatureStats: jest.fn(() => ({
				name: 'Test Unit',
				type: 'A1',
				size: 1,
				level: 1,
				display: {
					'offset-x': 0,
					'offset-y': 0,
				},
			})),
			grid: {
				forEachHex: jest.fn((callback: (hex: MockHex) => void) => {
					[spawnHex, otherHex].forEach(callback);
				}),
				queryHexes,
				previewCreature,
			},
			activeCreature: {
				queryMove: jest.fn(),
			},
			gameEngine: {
				add: {
					graphics: () => ({}),
					bitmapData: () => ({}),
					group: () => ({ children: [], add: () => {}, addAt: () => {}, remove: () => {} }),
					tileSprite: () => ({}),
				},
				tween: () => ({
					to: () => ({
						start: () => ({ stop: () => ({}), onComplete: { add: () => {}, addOnce: () => {} } }),
						stop: () => ({}),
						onComplete: { add: () => {}, addOnce: () => {} },
					}),
					start: () => ({ stop: () => ({}), onComplete: { add: () => {}, addOnce: () => {} } }),
					stop: () => ({}),
					onComplete: { add: () => {}, addOnce: () => {} },
				}),
			},
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const baseAbility = game.abilities['71hfe86'][3] as unknown;
		ability = {
			...(baseAbility as object),
			materialize:
				(baseAbility as { materialize?: (creatureType: string) => void })?.materialize || jest.fn(),
			creature: {
				id: 0,
				player: {
					id: 0,
					flipped: false,
					summonCreaturesWithMaterializationSickness: true,
				},
				hexagons: [
					{
						adjacentHex: jest.fn(() => [spawnHex]),
					},
				],
			},
			isUpgraded: () => false,
		};
	});

	test('materialize hover previews only in-range spawn hexes', () => {
		ability.materialize('A1');

		expect(queryHexes).toHaveBeenCalledTimes(1);
		const queryArgs = queryHexes.mock.calls[0][0] as {
			args: { creature: string; spawnRange: MockHex[] };
			fnOnSelect: (hex: MockHex, args: { creature: string; spawnRange: MockHex[] }) => void;
		};

		queryArgs.fnOnSelect(spawnHex, queryArgs.args);
		expect(previewCreature).toHaveBeenCalledWith(
			spawnHex.pos,
			expect.any(Object),
			ability.creature.player,
		);

		previewCreature.mockClear();
		queryArgs.fnOnSelect(otherHex, queryArgs.args);
		expect(previewCreature).not.toHaveBeenCalled();
	});

	test('materialize shows occupied in-range hexes as dashed without making them spawnable', () => {
		const occupiedHex = makeHex(6, 4);
		occupiedHex.isWalkable = jest.fn(() => false);
		(ability.creature.hexagons[0].adjacentHex as ReturnType<typeof jest.fn>).mockReturnValueOnce([
			spawnHex,
			occupiedHex,
		]);

		ability.materialize('A1');

		expect(queryHexes).toHaveBeenCalledTimes(1);
		const queryArgs = queryHexes.mock.calls[0][0] as {
			hexes: MockHex[];
			hexesDashed: MockHex[];
		};

		expect(queryArgs.hexes).toEqual([spawnHex]);
		expect(queryArgs.hexesDashed).toEqual([occupiedHex]);
	});
});

describe('Godlet Printer activation leading to the dash view', () => {
	test('starts a fresh random unit on every usable activation', () => {
		const toggleDash = jest.fn();
		const ui = {
			materializeToggled: false,
			lastViewedCreature: 'A1',
			toggleDash,
		};

		const game = {
			abilities: {} as Record<number, unknown[]>,
			UI: ui,
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const godletPrinter = game.abilities['71hfe86'][3] as unknown as { query: () => void };

		// First activation of the round.
		godletPrinter.query();
		expect(toggleDash).toHaveBeenCalledWith(true);
		expect(ui.materializeToggled).toBe(true);
		expect(ui.lastViewedCreature).toBe('');

		// The first unit has been materialized, but the round still allows
		// another one (e.g. cooldowns disabled), so the remembered unit must not
		// be restored on the next activation.
		ui.lastViewedCreature = 'A1';

		godletPrinter.query();
		expect(toggleDash).toHaveBeenCalledTimes(2);
		expect(ui.lastViewedCreature).toBe('');
	});
});

describe('Dark Priest Plasma Field reactions', () => {
	test('consumes one plasma point and counters each adjacent hit while shielded', () => {
		const runHits = (initialPlasma: number, hitCount: number) => {
			const counterTarget = {
				id: 39,
				takeDamage: jest.fn(),
			};
			const priest = {
				id: 0,
				player: { plasma: initialPlasma },
				protectedFromFatigue: false,
				burstPlasmaField: jest.fn(),
				updateHealth: jest.fn(),
			};
			const game = {
				abilities: {} as Record<number, unknown[]>,
				activeCreature: counterTarget,
				Phaser: { camera: { shake: jest.fn(), SHAKE_HORIZONTAL: 0 } },
				soundsys: { playSFX: jest.fn() },
				log: jest.fn(),
				gameEngine: {
					add: {
						graphics: () => ({}),
						bitmapData: () => ({}),
						group: () => ({ children: [], add: () => {}, addAt: () => {}, remove: () => {} }),
						tileSprite: () => ({}),
					},
					tween: () => ({
						to: () => ({
							start: () => ({ stop: () => ({}), onComplete: { add: () => {}, addOnce: () => {} } }),
							stop: () => ({}),
							onComplete: { add: () => {}, addOnce: () => {} },
						}),
						start: () => ({ stop: () => ({}), onComplete: { add: () => {}, addOnce: () => {} } }),
						stop: () => ({}),
						onComplete: { add: () => {}, addOnce: () => {} },
					}),
				},
			};

			globalThis.G = game as never;
			loadDarkPriestAbilities(game as never);

			type AbilityHook = (this: unknown, ...args: unknown[]) => unknown;
			const baseAbility = game.abilities['71hfe86'][0] as {
				require: AbilityHook;
				activate: AbilityHook;
			};
			const plasmaField = {
				...baseAbility,
				creature: priest,
				game,
				isUpgraded: () => true,
				testRequirements: () => priest.player.plasma > 0,
				end: jest.fn(),
			};

			for (let hit = 0; hit < hitCount; hit++) {
				const damage = {
					melee: true,
					counter: false,
					damages: { slash: 10 },
					effects: [],
				};
				if (baseAbility.require.call(plasmaField)) {
					baseAbility.activate.call(plasmaField, damage);
				}
			}

			return { plasma: priest.player.plasma, counters: counterTarget.takeDamage.mock.calls.length };
		};

		expect(runHits(2, 2)).toEqual({ plasma: 0, counters: 2 });
		expect(runHits(1, 2)).toEqual({ plasma: 0, counters: 1 });
	});
});

describe('Dark Priest Godlet Printer activation', () => {
	test('holds the deferred move query until materialization finishes scanning', () => {
		let finishMaterialization: (() => void) | undefined;
		jest
			.mocked(spawnGodletMaterialization)
			.mockImplementation((_game, _caster, _target, onComplete) => {
				finishMaterialization = onComplete;
			});
		const materialized = { id: 12 };
		const summon = jest.fn(() => materialized);
		const queryMove = jest.fn();
		const caster = {
			player: { plasma: 7, summon },
			queryMove,
		};
		const game = {
			abilities: {} as Record<number, unknown[]>,
		};
		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const baseAbility = game.abilities['71hfe86'][3] as {
			activate: (hex: unknown, args: unknown) => void;
		};
		const end = jest.fn();
		const ability = {
			...baseAbility,
			creature: caster,
			end,
		};
		const hex = { x: 4, y: 3 };

		ability.activate.call(ability, hex, { creature: 'A1', cost: 3 });

		expect(caster.player.plasma).toBe(4);
		expect(end).toHaveBeenCalledWith(false, true);
		expect(summon).toHaveBeenCalledWith('A1', { x: 4, y: 3 });
		expect(spawnGodletMaterialization).toHaveBeenCalledWith(
			game,
			caster,
			materialized,
			expect.any(Function),
		);
		expect(queryMove).not.toHaveBeenCalled();

		finishMaterialization?.();
		expect(queryMove).toHaveBeenCalledTimes(1);
	});
});

describe('Dark Priest Electro Shocker targeting range', () => {
	test.each([
		{ upgraded: false, range: 3 },
		{ upgraded: true, range: 4 },
	])('uses $range hexes when upgraded is $upgraded', ({ upgraded, range }) => {
		const queryCreature = jest.fn();
		const rangeHexes = [{ x: 3, y: 2 }];
		const adjacentHexes = jest.fn(() => rangeHexes);
		const game = {
			abilities: {} as Record<number, unknown[]>,
			grid: { queryCreature },
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		type AbilityHook = (this: unknown, ...args: unknown[]) => unknown;
		const baseAbility = game.abilities['71hfe86'][1] as {
			require: AbilityHook;
			query: AbilityHook;
			_getAbilityRangeHexes: AbilityHook;
		};
		const ability = {
			...baseAbility,
			creature: {
				id: 1,
				player: { flipped: false },
				adjacentHexes,
			},
			isUpgraded: () => upgraded,
			testRequirements: () => true,
			atLeastOneTarget: () => true,
			_abilityRangeHexes: [] as typeof rangeHexes,
		};

		expect(ability.require.call(ability)).toBe(true);
		expect(ability._abilityRangeHexes).toBe(rangeHexes);
		ability.query.call(ability);

		expect(adjacentHexes.mock.calls).toEqual([[range], [range]]);
		expect(queryCreature).toHaveBeenCalledWith(
			expect.objectContaining({
				hexes: rangeHexes,
			}),
		);
	});

	test('refreshes a blocked preview after movement and upgrade state changes', () => {
		const game = {
			abilities: {} as Record<number, unknown[]>,
			grid: { queryCreature: jest.fn() },
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		type AbilityHook = (this: unknown, ...args: unknown[]) => unknown;
		const baseAbility = game.abilities['71hfe86'][1] as {
			require: AbilityHook;
			_getAbilityRangeHexes: AbilityHook;
		};
		let upgraded = false;
		const caster = {
			x: 3,
			y: 2,
			id: 1,
			player: { flipped: false },
			adjacentHexes: jest.fn((distance: number) => [{ x: caster.x, y: caster.y, distance }]),
		};
		const ability = {
			...baseAbility,
			creature: caster,
			isUpgraded: () => upgraded,
			testRequirements: () => false,
			atLeastOneTarget: jest.fn(),
			_abilityRangeHexes: [{ x: -1, y: -1, distance: 3 }],
		};

		expect(ability.require.call(ability)).toBe(false);
		expect(ability._abilityRangeHexes).toEqual([{ x: 3, y: 2, distance: 3 }]);

		caster.x = 7;
		caster.y = 5;
		upgraded = true;
		expect(ability.require.call(ability)).toBe(false);
		expect(ability._abilityRangeHexes).toEqual([{ x: 7, y: 5, distance: 4 }]);
		expect(caster.adjacentHexes.mock.calls).toEqual([[3], [4]]);
		expect(ability.atLeastOneTarget).not.toHaveBeenCalled();
	});

	test('uses a 3-hex regular range and keeps Disruptor Beam at 3 when upgraded', () => {
		const game = {
			abilities: {} as Record<number, unknown[]>,
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const abilities = game.abilities['71hfe86'] as {
			range: { regular: number; upgraded: number };
		}[];

		expect(abilities[1].range).toEqual({ regular: 3, upgraded: 4 });
		expect(abilities[2].range).toEqual({ regular: 3, upgraded: 3 });
	});
});

describe('Dark Priest Electro Shocker activation', () => {
	test('holds movement and backward facing until the lightning finishes', () => {
		let finishLightning: (() => void) | undefined;
		jest.mocked(spawnChainLightning).mockImplementation((_engine, _chain, options) => {
			finishLightning = options.onEnd;
			return { destroy: jest.fn() };
		});

		const game = {
			abilities: {} as Record<number, unknown[]>,
			activeCreature: undefined as
				| { dead: boolean; queryMove: ReturnType<typeof jest.fn> }
				| undefined,
			animationQueue: [],
			_deferredQueryMovePending: 0,
			freezedInput: false,
			multiplayer: false,
			UI: { active: true },
			gameEngine: {},
			Phaser: { textures: {} },
			grid: {
				creatureGroup: {},
				refreshHoverState: jest.fn(),
			},
		};
		const sprite = {
			key: 'darkpriest',
			x: 0,
			y: 0,
			width: 112,
			height: 200,
			scale: { x: 1 },
		};
		const facePlayerDefault = jest.fn(() => {
			sprite.scale.x = 1;
		});
		const queryMove = jest.fn(() => {
			if (game._deferredQueryMovePending > 0) {
				game._deferredQueryMovePending--;
			}
			if (game._deferredQueryMovePending === 0 && game.animationQueue.length === 0) {
				game.freezedInput = false;
			}
		});
		const caster = {
			id: 4,
			x: 5,
			y: 4,
			size: 1,
			dead: false,
			player: { color: 'blue', flipped: false },
			sprite,
			grp: { x: 500, y: 400 },
			creatureSprite: {
				setDir: jest.fn((direction: number) => {
					sprite.scale.x = direction;
				}),
			},
			facePlayerDefault,
			queryMove,
		};
		game.activeCreature = caster;
		const target = {
			x: 4,
			y: 4,
			size: 2,
			sprite: { x: 0, y: 0, height: 180 },
			grp: { x: 420, y: 400 },
			takeDamage: jest.fn(),
		};

		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);
		const baseAbility = game.abilities['71hfe86'][1] as {
			activate: (target: unknown) => void;
		};
		const end = jest.fn((_disableLogMsg?: boolean, deferredEnding?: boolean) => {
			if (deferredEnding) {
				game.freezedInput = true;
				game._deferredQueryMovePending++;
			}
		});
		const ability = {
			...baseAbility,
			creature: caster,
			end,
		};

		ability.activate(target);

		expect(end).toHaveBeenCalledWith(false, true);
		expect(game.freezedInput).toBe(true);
		expect(game._deferredQueryMovePending).toBe(1);
		expect(sprite.scale.x).toBe(-1);
		expect(queryMove).not.toHaveBeenCalled();
		expect(facePlayerDefault).not.toHaveBeenCalled();

		finishLightning?.();

		expect(facePlayerDefault).toHaveBeenCalledTimes(1);
		expect(queryMove).toHaveBeenCalledTimes(1);
		expect(game._deferredQueryMovePending).toBe(0);
		expect(game.freezedInput).toBe(false);
	});
});

describe('Dark Priest Disruptor Beam activation', () => {
	test('require allows 1 plasma against a 1-hex target', () => {
		const caster = {
			player: { plasma: 1 },
			adjacentHexes: jest.fn(() => [{ id: 'h1' }]),
		};
		const target = Object.assign(new (Creature as unknown as new () => object)(), { size: 1 });
		const game = {
			abilities: {} as Record<number, unknown[]>,
			msg: { abilities: { noPlasma: 'No plasma' } },
		};
		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		type AbilityHook = (this: unknown, ...args: unknown[]) => unknown;
		const baseAbility = game.abilities['71hfe86'][2] as { require: AbilityHook };
		const ability = {
			...baseAbility,
			creature: caster,
			message: '',
			_targetTeam: 0,
			isUpgraded: () => false,
			testRequirements: () => true,
			atLeastOneTarget: () => true,
			getTargets: () => [{ target }],
		};
		expect(ability.require.call(ability)).toBe(true);
	});

	test('defers impact and turn input until the scan is complete', () => {
		let finishScan: (() => void) | undefined;
		jest
			.mocked(spawnDisruptorBeam)
			.mockImplementation((_game, _caster, _target, _disintegrate, onComplete) => {
				finishScan = onComplete;
			});

		const queryMove = jest.fn();
		const caster = { player: { plasma: 3 } };
		const target = {
			size: 1,
			baseStats: { health: 100 },
			health: 70,
			dead: false,
			deathAnimationType: 'melt' as const,
			takeDamage: jest.fn(),
		};
		const game = {
			abilities: {} as Record<number, unknown[]>,
			activeCreature: { queryMove },
		};
		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const baseAbility = game.abilities['71hfe86'][2] as {
			activate: (target: unknown) => void;
		};
		const end = jest.fn();
		const ability = {
			...baseAbility,
			creature: caster,
			end,
			isUpgraded: () => false,
		};
		ability.activate.call(ability, target);

		expect(end).toHaveBeenCalledWith(false, true);
		expect(spawnDisruptorBeam).toHaveBeenCalledWith(
			game,
			caster,
			target,
			false,
			expect.any(Function),
		);
		expect(target.takeDamage).not.toHaveBeenCalled();
		expect(queryMove).not.toHaveBeenCalled();

		finishScan?.();

		expect(target.takeDamage).toHaveBeenCalledTimes(1);
		expect(target.deathAnimationType).toBe('melt');
		expect(queryMove).toHaveBeenCalledTimes(1);
	});

	test('marks fatal beam damage for the disintegration death animation', () => {
		let finishScan: (() => void) | undefined;
		jest
			.mocked(spawnDisruptorBeam)
			.mockImplementation((_game, _caster, _target, _disintegrate, onComplete) => {
				finishScan = onComplete;
			});

		const caster = { player: { plasma: 3 } };
		const target = {
			size: 1,
			baseStats: { health: 100 },
			health: 30,
			dead: false,
			deathAnimationType: undefined as CreatureDeathAnimationType | undefined,
			takeDamage: jest.fn(),
		};
		target.takeDamage.mockImplementation(() => {
			target.dead = true;
		});
		const game = {
			abilities: {} as Record<number, unknown[]>,
			activeCreature: { queryMove: jest.fn() },
		};
		globalThis.G = game as never;
		loadDarkPriestAbilities(game as never);

		const baseAbility = game.abilities['71hfe86'][2] as {
			activate: (target: unknown) => void;
		};
		const ability = {
			...baseAbility,
			creature: caster,
			end: jest.fn(),
			isUpgraded: () => false,
		};
		ability.activate.call(ability, target);
		finishScan?.();

		expect(target.deathAnimationType).toBe('disintegrate');
	});
});
