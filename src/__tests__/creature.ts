import { jest, expect, describe, test, beforeEach, afterEach, beforeAll } from '@jest/globals';

// The real Phaser bundle needs a canvas context at import time, which jsdom
// does not provide; `plasma-field` reaches it for `BlendModes`.
jest.mock('phaser', () =>
	(
		jest.requireActual('../../test/phaser-mock') as typeof import('../../test/phaser-mock')
	).createPhaserMock(),
);

import { Creature } from '../creature';
import { GHOST_PREVIEW_ALPHA } from '../utility/const';
import { Effect } from '../effect';

// NOTE: ts-comments are necessary in this file to avoid mocking the entire game.
/* eslint-disable @typescript-eslint/ban-ts-comment */

describe('Creature', () => {
	describe('creature.id', () => {
		let game: Game;
		// @ts-ignore
		beforeEach(() => (game = getGameMock()));

		test('"materialized" creatures are automatically assigned separate ids', () => {
			// @ts-ignore
			const creature0 = new Creature(getCreatureObjMock(), game);
			// @ts-ignore
			const creature1 = new Creature(getCreatureObjMock(), game);
			expect(creature0).toBeDefined();
			expect(creature1).toBeDefined();
			expect(creature0.id).not.toBe(creature1.id);
			expect(game.creatures.length).toBe(2);
		});

		test('a "materialized" (not temp) creature will reuse an existing, matching "unmaterialized" creature id', () => {
			const obj = getCreatureObjMock();
			obj.temp = true;
			// @ts-ignore
			const creatureTemp = new Creature(obj, game);
			obj.temp = false;
			// @ts-ignore
			const creatureNotTemp = new Creature(obj, game);
			expect(creatureTemp.id).toBe(creatureNotTemp.id);
		});
	});

	describe('game.creatures', () => {
		test('a "materialized" creature will replace a matching "unmaterialized" creature in game.creatures', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			obj.temp = true;
			// @ts-ignore
			const creatureTemp = new Creature(obj, game);
			expect(game.creatures.length).toBe(1);
			expect(game.creatures.filter((c) => c)[0]).toStrictEqual(creatureTemp);

			obj.temp = false;
			// @ts-ignore
			const creatureNotTemp = new Creature(obj, game);
			expect(game.creatures.length).toBe(1);
			expect(game.creatures.filter((c) => c)[0]).not.toStrictEqual(creatureTemp);
			expect(game.creatures.filter((c) => c)[0]).toStrictEqual(creatureNotTemp);
		});
	});

	describe('Creature materializes in which queue?', () => {
		test('a new Creature normally materializes in next queue, not current', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isInCurrentQueue).toBe(false);
			expect(creature.isInNextQueue).toBe(true);
		});
		test('a new Priest materializes in current queue', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			obj.type = '--';
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isDarkPriest()).toBe(true);
			expect(creature.isInCurrentQueue).toBe(true);
			expect(creature.isInNextQueue).toBe(true);
		});
		test('a creature without materialization sickness materializes in current queue', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			obj.materializationSickness = false;
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isDarkPriest()).toBe(false);
			expect(creature.isInCurrentQueue).toBe(true);
			expect(creature.isInNextQueue).toBe(true);
		});
	});

	describe('creature.canWait()', () => {
		test('a new Creature can wait', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.activate();
			expect(creature.canWait).toBe(true);
		});
		test('a waiting Creature cannot wait', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.activate();
			creature.wait();
			expect(creature.canWait).toBe(false);
		});
		test('a hindered Creature cannot wait', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.activate();
			creature.hinder();
			expect(creature.canWait).toBe(false);
		});
	});

	describe('activation query ownership', () => {
		// activate() defers its opening movement query by a second so the
		// activation animation plays first, and the dash is not input-gated — a
		// player can open it and start an action inside that window. When they
		// confirmed a Dark Priest materialize in it, the deferred queryMove()
		// replaced the placement query *and* destroyed the temp creature that
		// query was carrying, so the summon vanished with a "Canceled" hint
		// instead of asking for a location. The deferred work now stands down
		// when a fresh query has claimed the board since activation.
		beforeEach(() => {
			jest.useFakeTimers();
		});

		afterEach(() => {
			jest.useRealTimers();
		});

		test('installs the active tile highlight before the turn-start cue', () => {
			const game = getQueryGameMock();
			// @ts-ignore
			const creature = new Creature(getCreatureObjMock(), game);
			(game as MockGame).activeCreature = creature;
			const queryMove = jest.spyOn(creature, 'queryMove');

			creature.activate();

			expect(game.grid.updateDisplay).toHaveBeenCalledTimes(1);
			expect(game.grid.showActiveUnitRings).toHaveBeenCalledWith(creature);
			expect(game.grid.updateDisplay.mock.invocationCallOrder[0]).toBeLessThan(
				game.grid.showActiveUnitRings.mock.invocationCallOrder[0],
			);
			expect(queryMove).not.toHaveBeenCalled();
		});

		/**
		 * `getGameMock()` builds a 100x100 board of `jest.fn()`-bearing hexes, which
		 * is most of this file's heap. Nothing here looks at the board, so these
		 * tests get an 8x8 one like the `creature.die()` suite does.
		 */
		function getQueryGameMock() {
			const game = getGameMock();
			const hexes = game.grid.hexes.slice(0, 8).map((row: unknown[]) => row.slice(0, 8));
			game.grid.hexes = hexes;
			game.grid.allhexes = hexes.flat(1);
			return game;
		}

		test('still opens the movement query when nothing claimed the board meanwhile', () => {
			const game = getQueryGameMock();
			// @ts-ignore
			const creature = new Creature(getCreatureObjMock(), game);
			const queryMove = jest.spyOn(creature, 'queryMove');

			creature.activate();
			jest.advanceTimersByTime(1000);

			expect(queryMove).toHaveBeenCalledWith(null);
			expect(game.startTimer).toHaveBeenCalled();
		});

		test('stands down once the player has installed a query of their own', () => {
			const game = getQueryGameMock();
			// @ts-ignore
			const creature = new Creature(getCreatureObjMock(), game);
			const queryMove = jest.spyOn(creature, 'queryMove');

			creature.activate();
			// The materialize placement query: a fresh queryHexes() for the spawn
			// range, with a temp creature queued behind it.
			game.grid.queryHexes({ hexes: [] });
			jest.advanceTimersByTime(1000);

			expect(queryMove).not.toHaveBeenCalled();
			// The activation's own duties still ran: the turn timer is started and
			// the hover replay is refreshed, it just does not re-query the board.
			expect(game.startTimer).toHaveBeenCalled();
			expect(game.grid.refreshHoverState).toHaveBeenCalled();
		});

		test('a redo of the activation query is not mistaken for a takeover', () => {
			const game = getQueryGameMock();
			// @ts-ignore
			const creature = new Creature(getCreatureObjMock(), game);
			const queryMove = jest.spyOn(creature, 'queryMove');

			creature.activate();
			// hover replays re-run the live query rather than claiming the board.
			game.grid.redoLastQuery();
			jest.advanceTimersByTime(1000);

			expect(queryMove).toHaveBeenCalledWith(null);
		});
	});

	describe('creature.die()', () => {
		/**
		 * `getGameMock()` builds a 100x100 board of `jest.fn()`-bearing hexes, which
		 * is most of this file's heap. Dying only ever touches the two hexes a
		 * size-2 creature covers, so these tests get an 8x8 board instead.
		 */
		function getDieGameMock() {
			const game = getGameMock();
			const hexes = game.grid.hexes.slice(0, 8).map((row: unknown[]) => row.slice(0, 8));
			game.grid.hexes = hexes;
			game.grid.allhexes = hexes.flat(1);
			return game;
		}

		/** A victim of `team`, distinct per call so each one can die once. */
		function spawnVictim(game: ReturnType<typeof getGameMock>, team: number) {
			const obj = getCreatureObjMock();
			obj.team = team;
			obj.x = 4 + team;
			// @ts-ignore
			return new Creature(obj, game);
		}

		function bloodEvents(player: { score: { type: string }[] }) {
			return player.score.filter((s) => s.type === 'firstKill');
		}

		test('the first three kills of a match pay 25, then 20, then 15', () => {
			const game = getDieGameMock();
			const killer = spawnVictim(game, 0);

			for (let i = 0; i < 3; i++) {
				spawnVictim(game, 1).die(killer);
			}

			expect(game.bloodCount).toBe(3);
			expect(bloodEvents(game.players[0])).toEqual([
				{ type: 'firstKill', points: 25 },
				{ type: 'firstKill', points: 20 },
				{ type: 'firstKill', points: 15 },
			]);
		});

		test('the ladder is match-wide, so different players can each take a tier', () => {
			const game = getDieGameMock();

			spawnVictim(game, 1).die(spawnVictim(game, 0));
			spawnVictim(game, 0).die(spawnVictim(game, 1));
			spawnVictim(game, 1).die(spawnVictim(game, 0));

			expect(bloodEvents(game.players[0])).toEqual([
				{ type: 'firstKill', points: 25 },
				{ type: 'firstKill', points: 15 },
			]);
			expect(bloodEvents(game.players[1])).toEqual([{ type: 'firstKill', points: 20 }]);
		});

		test('a fourth kill pays nothing', () => {
			const game = getDieGameMock();
			const killer = spawnVictim(game, 0);

			for (let i = 0; i < 4; i++) {
				spawnVictim(game, 1).die(killer);
			}

			expect(game.bloodCount).toBe(3);
			expect(bloodEvents(game.players[0])).toHaveLength(3);
		});

		test('a team kill is a deny and does not consume a tier', () => {
			const game = getDieGameMock();
			// Both creatures share a team, so both players read as the same side.
			const friendly = spawnVictim(game, 0);

			friendly.die(spawnVictim(game, 0));

			expect(game.bloodCount).toBe(0);
			expect(bloodEvents(game.players[0])).toHaveLength(0);
			expect(game.players[0].score.some((s) => s.type === 'deny')).toBe(true);
		});

		/**
		 * The death itself used to hand the turn back to the active creature.
		 * When the kill happens *during* a deferred ability animation — Horn
		 * Head's Meat Sickle striking a foe behind it at melee range — that
		 * turned the caster back to its default facing while its hook was still
		 * flying, and unfroze input mid-animation. `Ability#end(true, true)`
		 * makes the ability itself own the hand-back, so the death must not.
		 */
		test('a death does not hand the turn back while a deferred ability animation is pending', () => {
			const game = getDieGameMock();
			(game as unknown as { _deferredQueryMovePending: number })._deferredQueryMovePending = 1;
			const active = { queryMove: jest.fn() };
			(game as unknown as { activeCreature: unknown }).activeCreature = active;

			spawnVictim(game, 1).die(spawnVictim(game, 0));

			expect(active.queryMove).not.toHaveBeenCalled();
		});

		test('a death hands the turn back when no ability animation is pending', () => {
			const game = getDieGameMock();
			const active = { queryMove: jest.fn() };
			(game as unknown as { activeCreature: unknown }).activeCreature = active;

			spawnVictim(game, 1).die(spawnVictim(game, 0));

			expect(active.queryMove).toHaveBeenCalledTimes(1);
		});
	});

	describe('creature.wait()', () => {
		test('a creature that has waited is delayed', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.activate();
			expect(creature.isDelayed).toBe(false);
			expect(creature.canWait).toBe(true);
			creature.wait();
			expect(creature.isDelayed).toBe(true);
		});
		test('when a round is over, a waited creature is no longer delayed', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.activate();
			expect(creature.isDelayed).toBe(false);
			expect(creature.canWait).toBe(true);
			creature.wait();
			expect(creature.isWaiting).toBe(true);
			creature.deactivate('turn-end');
			expect(creature.isDelayed).toBe(false);
		});
	});

	describe('creature.hinder()', () => {
		test('a hindered creature is delayed', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isHindered).toBe(false);
			expect(creature.isDelayed).toBe(false);
			creature.hinder();
			expect(creature.isHindered).toBe(true);
			expect(creature.isDelayed).toBe(true);
		});
		test('a creature can be hindered', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isHindered).toBe(false);
			creature.hinder();
			expect(creature.isHindered).toBe(true);
		});
		test('a creature whose turn is over, who is then hindered, will be delayed the next round', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.displayHealthStats = () => undefined;

			creature.activate();
			creature.deactivate('turn-end');
			expect(creature.isHindered).toBe(false);
			creature.hinder();
			expect(creature.isHindered).toBe(true);
			creature.activate();
			expect(creature.isHindered).toBe(true);
			creature.deactivate('turn-end');
			expect(creature.isHindered).toBe(false);
		});
		test('a creature whose turn is not over, who is then hindered, will not be delayed the next round from that hinder()', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			expect(creature.isWaiting).toBe(false);
			expect(creature.isDelayed).toBe(false);
			creature.hinder();
			expect(creature.isWaiting).toBe(false);
			expect(creature.isHindered).toBe(true);
			expect(creature.isDelayed).toBe(true);
			creature.activate();
			creature.deactivate('turn-end');
			expect(creature.isWaiting).toBe(false);
			expect(creature.isHindered).toBe(false);
			expect(creature.isDelayed).toBe(false);
		});
	});

	describe('movement preview cleanup', () => {
		test('queryMove uses non-filling hover for movement previews', () => {
			const game = getGameMock();
			const grid = game.grid as MockGrid;
			grid.queryHexes = jest.fn();
			grid.forEachHex = jest.fn();
			grid.xray = jest.fn();
			grid.updateDisplay = jest.fn();
			grid.getFlyingRange = jest.fn(() => []);

			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			(game as MockGame).activeCreature = creature;
			creature.remainingMove = 3;

			creature.queryMove();

			expect(grid.queryHexes).toHaveBeenCalled();
			const args = grid.queryHexes.mock.calls[0][0] as {
				fillHexOnHover: boolean;
				fadeInMovementRange: boolean;
			};
			expect(args.fillHexOnHover).toBe(false);
			expect(args.fadeInMovementRange).toBe(true);
		});

		test('movement hover redraw resets the query before tracing the new path', () => {
			const game = getGameMock();
			const grid = game.grid as MockGrid;
			grid.queryHexes = jest.fn();
			grid.redoLastQuery = jest.fn();
			grid.forEachHex = jest.fn();
			grid.xray = jest.fn();
			grid.updateDisplay = jest.fn();
			grid.getFlyingRange = jest.fn(() => []);

			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			(game as MockGame).activeCreature = creature;
			creature.remainingMove = 3;
			const tracePathSpy = jest.spyOn(creature, 'tracePath').mockImplementation(jest.fn());

			creature.queryMove();

			const queryArgs = grid.queryHexes.mock.calls[0][0] as {
				fnOnSelect: (hex: { x: number; y: number }, payload: { creature: Creature }) => void;
			};
			queryArgs.fnOnSelect({ x: creature.x + 1, y: creature.y }, { creature });

			expect(grid.redoLastQuery).toHaveBeenCalledTimes(1);
			expect(tracePathSpy).toHaveBeenCalledWith({ x: creature.x + 1, y: creature.y });
		});
	});

	describe('stashed movement', () => {
		// Mirrors the upgraded Wing Feathers: bank leftover movement, capped at the
		// creature's base movement.
		const grantingStash = (creature: Creature, cap: number) => {
			creature.abilities[0].stashedMovementCap = () => cap;
		};

		const getScavengerMock = () => {
			const obj = getCreatureObjMock();
			obj.vitals.movement = 7;
			return obj;
		};

		// `displayHealthStats` is UI-only and needs a real engine to draw on.
		// The game mock is shared by every test here: each one builds a full hex grid
		// mock, and this suite sits right at the edge of the default jest heap.
		let sharedGame: Game;

		const getScavenger = (stashes: boolean) => {
			const obj = getScavengerMock();
			// @ts-ignore
			const game: Game = sharedGame;
			// @ts-ignore
			const creature = new Creature(obj, game);
			creature.displayHealthStats = () => undefined;

			if (stashes) {
				grantingStash(creature, creature.baseStats.movement);
			}

			return creature;
		};

		beforeAll(() => {
			// @ts-ignore
			sharedGame = getGameMock();
		});

		test('a creature whose abilities store nothing banks nothing', () => {
			const creature = getScavenger(false);

			creature.activate();
			creature.remainingMove = 7;
			creature.deactivate('turn-end');

			expect(creature.movementPool).toBe(0);
			expect(creature.maxMovement).toBe(7);
		});

		test('a creature that skipped a turn starts next turn with 7 + 7 movement', () => {
			const creature = getScavenger(true);

			creature.activate();
			expect(creature.remainingMove).toBe(7);

			creature.deactivate('turn-end');
			expect(creature.movementPool).toBe(7);
			expect(creature.remainingMove).toBe(0);

			creature.activate();
			expect(creature.maxMovement).toBe(14);
			expect(creature.remainingMove).toBe(14);
		});

		test("spending all of next turn's movement banks nothing", () => {
			const creature = getScavenger(true);

			creature.activate();
			creature.deactivate('turn-end');
			creature.activate();

			creature.remainingMove -= 14;
			creature.deactivate('turn-end');

			expect(creature.movementPool).toBe(0);
		});

		test('leftover movement becomes the pool; the pool itself is not banked again', () => {
			const creature = getScavenger(true);

			// Skip with 3 left over.
			creature.activate();
			creature.remainingMove = 3;
			creature.deactivate('turn-end');
			expect(creature.movementPool).toBe(3);

			// Next turn: 7 + 3 = 10 movement, spending 4 of it leaves 6.
			creature.activate();
			expect(creature.remainingMove).toBe(10);
			creature.remainingMove -= 4;
			creature.deactivate('turn-end');
			expect(creature.movementPool).toBe(6);

			creature.activate();
			expect(creature.remainingMove).toBe(13);
		});

		test('the pool is capped at the base movement, however long a unit rests', () => {
			const creature = getScavenger(true);

			creature.activate();
			creature.deactivate('turn-end');
			creature.activate();
			creature.remainingMove = 20;
			creature.deactivate('turn-end');

			expect(creature.movementPool).toBe(7);

			creature.activate();
			expect(creature.remainingMove).toBe(14);
		});

		test('a delayed turn banks nothing and keeps the movement it had left', () => {
			const creature = getScavenger(true);

			creature.activate();
			creature.remainingMove = 5;
			creature.wait();

			expect(creature.isDelayed).toBe(true);
			expect(creature.movementPool).toBe(0);
			expect(creature.remainingMove).toBe(5);
		});

		test('restored movement cannot exceed movement plus the pool', () => {
			const creature = getScavenger(true);

			creature.activate();
			creature.deactivate('turn-end');
			creature.activate();
			creature.remainingMove = 2;

			creature.restoreMovement(100, false);
			expect(creature.remainingMove).toBe(14);

			creature.movementPool = 0;
			creature.updateAlteration();
			expect(creature.remainingMove).toBe(7);
		});

		test('a pool left over from a lost upgrade is dropped', () => {
			const creature = getScavenger(true);

			creature.activate();
			creature.deactivate('turn-end');
			expect(creature.movementPool).toBe(7);

			grantingStash(creature, 0);
			creature.updateAlteration();

			expect(creature.movementPool).toBe(0);
			expect(creature.maxMovement).toBe(7);
		});
	});

	describe('effect attachment', () => {
		test('addEffect ignores re-attaching the same Effect instance', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			const effect = new Effect('Trap Effect', creature, creature, 'onStepIn', {}, game as never);

			creature.addEffect(effect, undefined, undefined, true, true);
			creature.addEffect(effect, undefined, undefined, true, true);

			expect(creature.effects).toHaveLength(1);
			expect(game.effects).toHaveLength(1);

			effect.deleteEffect();

			expect(creature.effects).toHaveLength(0);
			expect(game.effects).toHaveLength(0);
		});
	});

	describe('Dark Priest indicator bounce behavior', () => {
		test('hover-in on active creature keeps indicator bounce running', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			obj.type = '--';
			// @ts-ignore
			const creature = new Creature(obj, game);

			creature.startBounce();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const sprite: any = (creature as any).creatureSprite;
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const runningTween: any = sprite._healthIndicatorTween;
			expect(runningTween).toBeDefined();
			expect(runningTween.isRunning).toBe(true);

			// Hover-in currently calls startBounce() again for the hovered creature.
			// This must not stop the already-running bounce tween.
			creature.startBounce();

			expect(runningTween.stop).not.toHaveBeenCalled();
			expect(runningTween.isRunning).toBe(true);
			expect(sprite._healthIndicatorTween).toBe(runningTween);
		});

		test('hover-out reset then restart keeps bounce running for active creature', () => {
			const game = getGameMock();
			const obj = getCreatureObjMock();
			obj.type = '--';
			// @ts-ignore
			const creature = new Creature(obj, game);

			creature.startBounce();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const sprite: any = (creature as any).creatureSprite;
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const firstTween: any = sprite._healthIndicatorTween;

			// Hover-out path: reset then restart for active creature.
			creature.resetBounce();
			expect(firstTween.stop).toHaveBeenCalledTimes(1);
			expect(firstTween.isRunning).toBe(false);

			creature.startBounce();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const secondTween: any = sprite._healthIndicatorTween;
			expect(secondTween).toBeDefined();
			expect(secondTween).not.toBe(firstTween);
			expect(secondTween.isRunning).toBe(true);
		});
	});

	describe('health indicator opacity during xray', () => {
		const makeSprite = (game: ReturnType<typeof getGameMock>) => {
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const sprite: any = (creature as any).creatureSprite;
			// Avoid the bitmap redraw branch in tickXray.
			sprite._xrayBmd = null;
			sprite._healthIndicatorGroup = { alpha: 0 };
			return sprite;
		};

		test('nearby obstructor of the active creature keeps an opaque badge', () => {
			const game = getGameMock();
			const active = { id: 999 };
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(game as any).activeCreature = active;
			const sprite = makeSprite(game);

			sprite._xrayAlpha = 1;
			sprite._xrayTargetAlpha = 1;
			sprite._xrayRefCreatures = [active];

			sprite.tickXray();

			expect(sprite._healthIndicatorGroup.alpha).toBe(1);
		});

		test('obstructor of a non-active reference still fades its badge', () => {
			const game = getGameMock();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(game as any).activeCreature = { id: 999 };
			const sprite = makeSprite(game);

			sprite._xrayAlpha = 1;
			sprite._xrayTargetAlpha = 1;
			sprite._xrayRefCreatures = [{ id: 1 }];

			sprite.tickXray();

			expect(sprite._healthIndicatorGroup.alpha).toBeCloseTo(0.2);
		});
	});

	describe('xray bitmap orientation', () => {
		// The xray bitmap replaces the cardboard *texture*, so it is written in
		// the sprite's own texture space and the renderer mirrors it through
		// `sprite.scale.x`. A pre-mirrored bitmap flips a flipped (blue) unit's
		// cardboard a second time, which is why a freshly materialized blue unit
		// faced backwards until hovering its hexagons cleared the xray.
		type Rgba = Uint8ClampedArray;

		const CARD_BOARD_GREY = 128;
		const makeCardboard = (
			width: number,
			height: number,
			columnColor: (x: number) => number,
		): Rgba => {
			const rgba = new Uint8ClampedArray(width * height * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const i = (y * width + x) * 4;
					rgba[i] = columnColor(x);
					rgba[i + 1] = 0;
					rgba[i + 2] = 0;
					rgba[i + 3] = 255;
				}
			}
			return rgba;
		};

		const makeBmd = (width: number, height: number) => {
			let written: Rgba = new Uint8ClampedArray(0);
			const context = {
				createImageData: (_w: number, _h: number) => ({
					width,
					height,
					data: new Uint8ClampedArray(width * height * 4),
				}),
				clearRect: jest.fn(),
				putImageData: (image: { data: Rgba }) => {
					written = image.data;
				},
			};
			return {
				width,
				height,
				ctx: context,
				context,
				commit: jest.fn(),
				destroy: jest.fn(),
				read: () => written,
			};
		};

		const makeSpriteLike = (x: number, y: number, dir: 1 | -1, textureWidth: number) => ({
			x,
			y,
			scale: { x: dir },
			anchor: { x: 0.5, y: 1 },
			texture: { width: textureWidth, height: HEIGHT },
			frame: { name: 'frame' },
			scene: {},
		});

		const HEIGHT = 2;

		// One shared Creature for the whole describe: `_drawXrayBmd` only reads
		// the prototype off its sprite and never mutates the creature, while
		// constructing a fresh one per test drags a fresh 100x100 mock grid
		// (and its timers) into this already heap-hungry suite.
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		let sharedCreatureSpriteProto: any = null;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		let sharedCreature: any = null;
		const xrayProtoAndCreature = () => {
			if (!sharedCreatureSpriteProto) {
				const game = getGameMock();
				// @ts-ignore
				sharedCreature = new Creature(getCreatureObjMock(), game);
				sharedCreatureSpriteProto = Object.getPrototypeOf(sharedCreature.creatureSprite);
			}
			return { proto: sharedCreatureSpriteProto, creature: sharedCreature };
		};

		const drawXray = (
			obstructor: ReturnType<typeof makeSpriteLike>,
			obstructorGrp: { x: number; y: number },
			ref: ReturnType<typeof makeSpriteLike>,
			refGrp: { x: number; y: number },
			original: Rgba,
			refRgba: Rgba,
			width: number,
			height: number = HEIGHT,
			refFadeOnly = false,
		) => {
			const { proto, creature } = xrayProtoAndCreature();
			const refCreature = {
				sprite: ref,
				grp: refGrp,
				name: 'ref',
				...(refFadeOnly ? { xrayFadeOnly: true } : {}),
			};
			const self = {
				_sprite: obstructor,
				_group: obstructorGrp,
				_xrayOriginalAlpha: original,
				_xrayRefAlpha: {
					size: 1,
					entries: [
						{
							rgba: refRgba,
							width: ref.texture.width,
							height,
							xrayDepth: 0,
							alphaScale: (ref as unknown as { alpha?: number }).alpha as number,
						},
					],
				},
				_xrayMaskAlpha: null,
				_xrayAlpha: 1,
				_creature: creature,
			};
			const bmd = makeBmd(width, height);
			proto._drawXrayBmd.call(self, [refCreature], bmd);
			return bmd.read();
		};

		test('a flipped obstructor keeps its cardboard un-mirrored and samples the flipped ref in screen space', () => {
			const WIDTH = 8;
			const REF_WIDTH = 4;
			// Column 0 is the orientation marker: mirroring would move it.
			const original = makeCardboard(WIDTH, HEIGHT, (x) => (x === 0 ? 200 : CARD_BOARD_GREY));
			// Mid-grey under the overlay blend keeps the revealed unit's own
			// column value readable, so the cutout geometry is verifiable.
			const refRgba = makeCardboard(REF_WIDTH, HEIGHT, (x) => 40 * (x + 1));
			const obstructorGrp = { x: 100, y: 200 };
			const obstructor = makeSpriteLike(4, HEIGHT, -1, WIDTH);
			const refGrp = { x: 102, y: 200 };
			const ref = makeSpriteLike(2, HEIGHT, -1, REF_WIDTH);

			const bmd = drawXray(obstructor, obstructorGrp, ref, refGrp, original, refRgba, WIDTH);
			const oLeft = obstructorGrp.x + obstructor.x - WIDTH / 2;
			const rLeft = refGrp.x + ref.x - REF_WIDTH / 2;

			for (let y = 0; y < HEIGHT; y++) {
				for (let b = 0; b < WIDTH; b++) {
					const i = (y * WIDTH + b) * 4;
					// Texture column `b` renders at this screen offset.
					const screenOffset = WIDTH - 1 - b;
					const refColumn = screenOffset - (rLeft - oLeft);
					if (refColumn >= 0 && refColumn < REF_WIDTH) {
						// A flipped ref reads this screen point out of its own mirrored cardboard.
						const t = REF_WIDTH - 1 - refColumn;
						expect(Math.abs(bmd[i] - refRgba[(y * REF_WIDTH + t) * 4])).toBeLessThanOrEqual(2);
					} else {
						// Outside the cutout the cardboard is copied verbatim, in texture space.
						expect(bmd[i]).toBe(original[i]);
					}
				}
			}
			// The marker column keeps its own side of the bitmap; the renderer
			// (sprite.scale.x === -1) is what mirrors the finished cardboard.
			expect(bmd[0]).toBe(200);
			expect(bmd[(WIDTH - 1) * 4]).toBe(CARD_BOARD_GREY);
		});

		test('an unflipped obstructor is unaffected by the texture-space compositor', () => {
			const WIDTH = 8;
			const REF_WIDTH = 4;
			const original = makeCardboard(WIDTH, HEIGHT, (x) => (x === 0 ? 200 : CARD_BOARD_GREY));
			const refRgba = makeCardboard(REF_WIDTH, HEIGHT, (x) => 40 * (x + 1));
			const obstructorGrp = { x: 100, y: 200 };
			const obstructor = makeSpriteLike(4, HEIGHT, 1, WIDTH);
			const refGrp = { x: 102, y: 200 };
			const ref = makeSpriteLike(2, HEIGHT, 1, REF_WIDTH);

			const bmd = drawXray(obstructor, obstructorGrp, ref, refGrp, original, refRgba, WIDTH);
			const oLeft = obstructorGrp.x + obstructor.x - WIDTH / 2;
			const rLeft = refGrp.x + ref.x - REF_WIDTH / 2;

			for (let y = 0; y < HEIGHT; y++) {
				for (let b = 0; b < WIDTH; b++) {
					const i = (y * WIDTH + b) * 4;
					const refColumn = b - (rLeft - oLeft);
					if (refColumn >= 0 && refColumn < REF_WIDTH) {
						expect(Math.abs(bmd[i] - refRgba[(y * REF_WIDTH + refColumn) * 4])).toBeLessThanOrEqual(
							2,
						);
					} else {
						expect(bmd[i]).toBe(original[i]);
					}
				}
			}
			expect(bmd[0]).toBe(200);
		});

		test('a trap sprite under the scaled grid layer fades the obstructor at its screen position without tinting it', () => {
			// Bonfire trap refs reach the xray as `{ sprite, grp: creatureGroup }`
			// stand-ins, but the sprite itself lives in `trapGroup` under the
			// 0.75-squashed `gridGroup` and carries its own fractional scale.
			// Resolving its placement in the stand-in group's local space (the
			// old math) shifted the flame rows down the obstructing unit, and
			// blending the snapshot colours painted flames onto him. Trap refs
			// are fade-only: the real trap sprite renders behind the obstructor,
			// so fading his pixels where it sits reveals it in place.
			const WIDTH = 8;
			const REF_WIDTH = 4;
			const TRAP_HEIGHT = 64;
			const original = makeCardboard(WIDTH, TRAP_HEIGHT, (x) => (x === 0 ? 200 : CARD_BOARD_GREY));
			const refRgba = makeCardboard(REF_WIDTH, TRAP_HEIGHT, (x) => 40 * (x + 1));
			const obstructorGrp = { x: 100, y: 200 };
			const obstructor = makeSpriteLike(4, TRAP_HEIGHT, 1, WIDTH);
			// Stand-in group, as built by HexGrid.xray for a hovered trap hex.
			const refGrp = { x: 0, y: 0 };
			const ref = makeSpriteLike(104, 280, 1, REF_WIDTH);
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const refAny = ref as any;
			refAny.alpha = 0.5;
			refAny.scale = { x: 1, y: 0.5 };
			refAny.parent = {
				scale: { x: 1, y: 0.75 },
				parent: { scale: { x: 1, y: 1 }, parent: null },
				toGlobal: (point: { x: number; y: number }) => ({ x: point.x, y: point.y * 0.75 }),
			};

			const bmd = drawXray(
				obstructor,
				obstructorGrp,
				ref,
				refGrp,
				original,
				refRgba,
				WIDTH,
				TRAP_HEIGHT,
				true,
			);

			// World anchor of the trap is (104, 210) against the obstructor's
			// (104, 264): at an effective Y scale of 0.5 * 0.75 the trap covers
			// only the top of the 64px-tall cardboard (rows ~0-9, columns 2-5).
			// There his alpha drops only in proportion to the trap sprite's own
			// alpha (0.5 here: coverage 128/255 toward the 0.5 floor → 191,
			// not the creature xray's 51) with his colours untouched — no flame
			// tint anywhere — and every lower row, feet included, stays verbatim.
			// Count mismatches instead of expecting per pixel: this suite runs
			// close to the heap limit, and 512 matcher calls are not free.
			const FADED_ALPHA = 191;
			let mismatches = 0;
			for (let y = 0; y < TRAP_HEIGHT; y++) {
				for (let b = 0; b < WIDTH; b++) {
					const i = (y * WIDTH + b) * 4;
					const inTrapArea = y < 10 && b >= 2 && b < 2 + REF_WIDTH;
					const expectedAlpha = inTrapArea ? FADED_ALPHA : original[i + 3];
					if (
						bmd[i] !== original[i] ||
						bmd[i + 1] !== original[i + 1] ||
						bmd[i + 2] !== original[i + 2] ||
						bmd[i + 3] !== expectedAlpha
					) {
						mismatches++;
					}
				}
			}
			expect(mismatches).toBe(0);
		});
	});

	describe('cardboard effect initialization path', () => {
		test('creating a cardboard-effect creature calls init without requiring creature.creatureSprite', () => {
			const game = getGameMock();
			const initCardboardEffect = jest.fn();
			(game as unknown as { animations: { initInfernalCardboardEffect: jest.Mock } }).animations = {
				initInfernalCardboardEffect: initCardboardEffect,
			};

			const obj = getCreatureObjMock();
			(obj as unknown as { name: string }).name = 'Infernal';

			expect(() => {
				// @ts-ignore
				new Creature(obj, game);
			}).not.toThrow();
			expect(initCardboardEffect).toHaveBeenCalledTimes(1);
			expect(initCardboardEffect.mock.calls[0][1]).toBeDefined();
		});

		test('summon forces visibility if materialization tween stalls', () => {
			jest.useFakeTimers();
			const game = getGameMock();
			const obj = getCreatureObjMock();
			// @ts-ignore
			const creature = new Creature(obj, game);
			const setAlphaSpy = jest.spyOn(creature.creatureSprite, 'setAlpha');

			creature.hexagons = [
				{
					ghostOverlap: jest.fn(),
					activateTrap: jest.fn(),
				},
			] as unknown as Creature['hexagons'];
			creature.updateHealth = jest.fn();
			creature.healthShow = jest.fn();
			creature.pickupDrop = jest.fn();
			creature.hint = jest.fn();

			creature.summon();

			// The cardboard rises out of the ghost the player was previewing:
			// pinned at the ghost opacity, then faded up to full over the
			// materialization window.
			expect(setAlphaSpy).toHaveBeenCalledWith(GHOST_PREVIEW_ALPHA, 0);
			expect(setAlphaSpy).toHaveBeenCalledWith(1, 2000);
			jest.advanceTimersByTime(2050);
			expect(setAlphaSpy).toHaveBeenCalledWith(1);

			jest.useRealTimers();
		});
	});
});

jest.mock('../ability');
jest.mock('../utility/hex', () => {
	return {
		default: () => {
			// Do nothing
		},
	};
});

import { unitData } from '../units';
import Game from '../game';

type MockGrid = {
	queryHexes: jest.Mock;
	redoLastQuery: jest.Mock;
	forEachHex: jest.Mock;
	xray: jest.Mock;
	updateDisplay: jest.Mock;
	showActiveUnitRings: jest.Mock;
	getFlyingRange: jest.Mock;
	orderCreatureZ: jest.Mock;
	hexes: ReturnType<typeof getHexesMock>;
	allhexes: unknown[];
	refreshActiveCreatureXray: jest.Mock;
	healthIndicatorUiGroup: { add: jest.Mock; remove: jest.Mock };
};

type MockGame = {
	grid: MockGrid;
	activeCreature?: Creature;
};

type MockPhaser = {
	/** Retained only for the members still on the facade; see the comment below. */
	position: { set: jest.Mock };
	isRunning?: boolean;
	add: () => MockPhaser;
	create: () => MockPhaser;
	each: () => MockPhaser;
	group: () => MockPhaser;
	remove: () => MockPhaser;
	start: () => MockPhaser;
	text: () => MockPhaser;
	to: () => MockPhaser;
	tween: () => MockPhaser;
	yoyo: () => MockPhaser;
	repeat: () => MockPhaser;
	onUpdateCallback: () => MockPhaser;
	stop?: jest.Mock;
	update: jest.Mock;
	onComplete: MockPhaser;
	parent: MockPhaser;
	sprite: MockPhaser;
	/** Native Phaser 4 members, replacing the facade's `anchor`/`scale` shims. */
	setOrigin: () => MockPhaser;
	setScale: () => MockPhaser;
	setPosition: () => MockPhaser;
	setActive: () => MockPhaser;
	active: boolean;
	originX: number;
	originY: number;
	scaleX: number;
	scaleY: number;
	key?: string;
	/** Phaser 4 has no DataManager; gameplay no longer reads it. */
	data: Record<string, unknown>;
	texture: { width: number; height: number };
};

const getPlayerMock = (id = 0) => {
	return {
		id,
		score: [] as { type: string; points?: number }[],
		flipped: Boolean(id % 2),
		isAnnihilated: () => false,
		deactivate: jest.fn(),
	};
};

const getRandomString = (length: number) => {
	return Array(length + 1)
		.join((Math.random().toString(36) + '00000000000000000').slice(2, 18))
		.slice(0, length);
};

const getCreatureObjMock = () => {
	return {
		vitals: {
			health: 10,
			movement: 10,
		},
		temp: false,
		team: 0,
		materializationSickness: true,
		type: getRandomString(5),
		display: {
			'offset-x': true,
		},
		size: 2,
		x: 4,
		y: 4,
	};
};

const getHexesMock = () => {
	const arr = [];
	for (let y = 0; y < 100; y++) {
		const row = [];
		for (let x = 0; x < 100; x++) {
			row.push({
				displayPos: { x, y },
				creature: 0,
				overlayVisualState: jest.fn(),
				displayVisualState: jest.fn(),
				cleanDisplayVisualState: jest.fn(),
				cleanOverlayVisualState: jest.fn(),
			});
		}
		arr.push(row);
	}
	return arr;
};

const getGameMock = () => {
	const self = {
		turn: 0,
		creatures: [],
		effects: [],
		effectId: 0,
		players: [],
		queue: { update: jest.fn() },
		updateQueueDisplay: jest.fn(),
		// Mirrors HexGrid.queryHexes(): a fresh query bumps the generation, which
		// is how deferred turn-opening work detects that the board has already
		// been claimed (see the activation query ownership tests above).
		grid: {
			queryGeneration: 0,
			queryHexes: jest.fn(function (this: { queryGeneration: number }, _o: unknown) {
				this.queryGeneration++;
			}),
			redoLastQuery: jest.fn(),
			forEachHex: jest.fn(),
			xray: jest.fn(),
			updateDisplay: jest.fn(),
			showActiveUnitRings: jest.fn(),
			getFlyingRange: jest.fn(() => []),
			orderCreatureZ: jest.fn(),
			fadeOutTempCreature: jest.fn(),
			hexes: getHexesMock(),
			allhexes: [] as unknown[],
			getMovementRange: jest.fn(() => []),
			refreshActiveCreatureXray: jest.fn(),
			refreshHoverState: jest.fn(),
			healthIndicatorUiGroup: { add: jest.fn(), remove: jest.fn() },
		},
		Phaser: getPhaserMock(),
		engine: getPhaserMock(),
		get gameEngine() {
			return this.engine;
		},
		retrieveCreatureStats: (type: string) => {
			for (const d of unitData) {
				if (d.type === type || d.realm + d.level === type) {
					return d;
				}
			}
			return {};
		},
		abilities: jest.fn(),
		animations: {
			initInfernalCardboardEffect: jest.fn(),
			tickInfernalCardboardEffect: jest.fn(),
			disposeInfernalCardboardEffect: jest.fn(),
			death: jest.fn(),
			melt: jest.fn(),
			shatterDown: jest.fn(),
		},
		signals: {
			metaPowers: {
				add: jest.fn(),
			},
		},
		UI: {
			selectedAbility: -1,
			healthBar: { animSize: jest.fn() },
			energyBar: { animSize: jest.fn() },
		},
		triggers: {
			oncePerDamageChain: {
				test: jest.fn(() => false),
			},
		},
		plasma_amount: 10,
		onReset: jest.fn(),
		// Game.defer()/poll() as the real ones behave: plain timers, and poll()
		// stops as soon as the callback reports it is done.
		defer(callback: () => void, ms: number) {
			setTimeout(callback, ms);
		},
		poll(callback: () => boolean | void, ms: number) {
			const handle = setInterval(() => {
				if (callback() === true) {
					clearInterval(handle);
				}
			}, ms);
		},
		startTimer: jest.fn(),
		onCreatureDeath: jest.fn(),
		bloodCount: 0,
		unitDrops: 0,
		multiplayer: false,
		onStartPhase: jest.fn(),
		onEndPhase: jest.fn(),
		onEffectAttach: jest.fn(),
		log: jest.fn(),
		onHeal: jest.fn(),
	};
	self.grid.allhexes = self.grid.hexes.flat(1);
	self.players = [getPlayerMock(0), getPlayerMock(1)];
	return self;
};

const getPhaserMock = () => {
	const self = {
		position: { set: jest.fn() },
		active: true,
		originX: 0.5,
		originY: 0.5,
		scaleX: 1,
		scaleY: 1,
		setOrigin: jest.fn().mockReturnThis(),
		setScale: jest.fn().mockReturnThis(),
		setPosition: jest.fn().mockReturnThis(),
		setActive: jest.fn().mockReturnThis(),
		// Coordinate space conversion (no-op for test double)
		// Returns a point-like object with x/y to match Phaser.Math.Vector2 shape.
		toGlobal: (point: { x: number; y: number }) => ({ x: point.x, y: point.y }),
		toLocal: (point: { x: number; y: number }) => ({ x: point.x, y: point.y }),
	} as unknown as MockPhaser;

	const makeTween = () => {
		const tween = {
			isRunning: true,
			to: jest.fn().mockReturnThis(),
			yoyo: jest.fn().mockReturnThis(),
			repeat: jest.fn().mockReturnThis(),
			onUpdateCallback: jest.fn().mockReturnThis(),
			stop: jest.fn(function (this: { isRunning: boolean }) {
				this.isRunning = false;
				return this;
			}),
			onComplete: {
				add: jest.fn(),
			},
			start: jest.fn().mockReturnThis(),
		};

		return tween as unknown as MockPhaser;
	};

	self.add = () => self;
	self.create = () => self;
	self.each = () => self;
	self.group = () => self;
	self.remove = () => self;
	self.start = () => self;
	self.text = () => self;
	self.to = () => self;
	self.tween = () => makeTween();
	self.yoyo = () => self;
	self.repeat = () => self;
	self.onUpdateCallback = () => self;
	self.update = jest.fn();
	self.data = {};
	self.onComplete = self;
	self.parent = self;
	self.sprite = self;
	self.texture = {
		width: 10,
		height: 10,
	};

	return {
		// `gameEngine.add.sprite(...)` replaced `group.create(...)`, so `add`
		// must expose `sprite` as a factory. `self.sprite` is a plain value, so
		// the function gets its own member rather than aliasing that field.
		add: Object.assign(() => self, self, { sprite: () => self }),
		cache: { getImage: () => null },
		make: self,
		tween: () => makeTween(),
	};
};

beforeAll(() => {
	Object.defineProperty(window, 'Phaser', {
		get() {
			return { Easing: { Linear: { None: 1 }, Quadratic: { InOut: jest.fn((t) => t) } } };
		},
	});

	// Mock jQuery globally
	(global as unknown as { $j: unknown }).$j = jest.fn(() => ({
		removeClass: jest.fn(),
	}));

	// Mock the jquery module
	jest.doMock('jquery', () => ({
		__esModule: true,
		default: jest.fn(() => ({
			removeClass: jest.fn(),
		})),
	}));
});
