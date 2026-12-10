/**
 * @jest-environment <rootDir>/test/jsdom-environment.ts
 * @jest-environment-options {"resources": "usable"}
 */
import { describe, expect, jest, test } from '@jest/globals';
import type { QueueEventSnapshot } from '../engine/GameSnapshot';

jest.setTimeout(120000);

async function setupHumanTurnGame(abilityLoaders: Array<(game: any) => void> = []) {
	const { createGame } = await import('./simulation/botgeria');
	const game: any = await createGame(abilityLoaders);
	game.players[0].controller = 'human';
	game.players[1].controller = 'human';
	game.turn = 1;
	game.round = 1;
	game.gameState = 'playing';
	game.multiplayer = false;
	game.isReplayInProgress = false;
	game.freezedInput = false;
	game.turnThrottle = false;
	game.animationQueue = [];
	game._deferredQueryMovePending = 0;
	game._undoSlot = null;
	game.undoUsedRoundByPlayer.clear();

	const priest0 = game.players[0].creatures[0];
	const priest1 = game.players[1].creatures[0];
	priest0.materializationSickness = false;
	priest1.materializationSickness = false;
	priest0.remainingMove = priest0.stats.movement;
	priest1.remainingMove = priest1.stats.movement;
	game.activeCreature = priest0;
	return { game, priest0, priest1 };
}

function simulateCommittedMove(game: any, creature: any, targetX: number, targetY: number) {
	const origin = { x: creature.x, y: creature.y };
	const destHex = game.hexAt(targetX, targetY);
	game.captureUndoSnapshot(creature);
	game.gamelog.add(
		{
			action: 'move',
			target: { x: targetX, y: targetY },
			path: [origin, { x: targetX, y: targetY }],
		},
		{ id: creature.id, name: creature.name, player: creature.player.id },
	);
	creature.setPosition(targetX, targetY);
	creature.remainingMove = Math.max(0, creature.remainingMove - 1);
	creature.travelDist += 1;
	creature.pickupDrop();
	game.freezedInput = false;
	game.animationQueue = [];
	game._deferredQueryMovePending = 0;
	game.onTurnActionCommitted();
	return destHex;
}

describe('Undo Move mechanic (#2704)', () => {
	test('undoes a move in-place: restores hex occupancy, remainingMove, gamelog, Delay availability, drops, and preserves live timers', async () => {
		const { Drop } = await import('../drop');
		const { game, priest0 } = await setupHumanTurnGame();

		const startX = priest0.x;
		const startY = priest0.y;
		const startMove = priest0.remainingMove;
		const startOffense = priest0.stats.offense;
		const initialLogLen = game.gamelog.actions.length;

		// Place an uncollected drop on the destination hex to verify mid-tween pickup rollback
		const boardDrop = new Drop('Test Shard', { offense: 5 }, startX + 1, startY, game);
		const dropId = boardDrop.id;

		const captureStartTime = new Date(Date.now() - 10_000);
		game.players[0].startTime = captureStartTime;
		game.players[0].totalTimePool = 180_000;
		game.players[0].bonusTimePool = 15_000;

		simulateCommittedMove(game, priest0, startX + 1, startY);

		expect(priest0.x).toBe(startX + 1);
		expect(priest0.y).toBe(startY);
		expect(game.hexAt(startX, startY).creature).toBeUndefined();
		expect(game.hexAt(startX + 1, startY).creature).toBe(priest0);
		expect(priest0.remainingMove).toBe(startMove - 1);
		expect(priest0.stats.offense).toBe(startOffense + 5);
		expect(game.gamelog.actions.length).toBe(initialLogLen + 1);
		expect(game.canUndo()).toBe(true);

		// Advance live timer clocks after snapshot capture — undo must NOT refund elapsed time
		const liveStartTime = new Date(Date.now() - 2_000);
		game.players[0].startTime = liveStartTime;
		game.players[0].totalTimePool = 172_500;
		game.players[0].bonusTimePool = 12_000;

		const undone = game.undoLastAction();
		expect(undone).toBe(true);
		expect(game.canUndo()).toBe(false);

		// Same Creature object restored in-place
		expect(game.activeCreature).toBe(priest0);
		expect(priest0.x).toBe(startX);
		expect(priest0.y).toBe(startY);
		expect(game.hexAt(startX, startY).creature).toBe(priest0);
		expect(game.hexAt(startX + 1, startY).creature).toBeUndefined();
		expect(priest0.remainingMove).toBe(startMove);
		expect(priest0.canWait).toBe(true);
		expect(game.gamelog.actions.length).toBe(initialLogLen);

		// Drop restored cleanly on the board and removed from creature dropCollection
		expect(priest0.dropCollection).toHaveLength(0);
		expect(priest0.stats.offense).toBe(startOffense);
		const restoredDrop = game.drops.find((d: any) => d.id === dropId);
		expect(restoredDrop).toBeDefined();
		expect(restoredDrop.pickedUp).toBeFalsy();
		expect(restoredDrop.x).toBe(startX + 1);
		expect(restoredDrop.y).toBe(startY);

		// Live timer fields preserved rather than rewound to capture time
		expect(game.players[0].startTime).toBe(liveStartTime);
		expect(game.players[0].totalTimePool).toBe(172_500);
		expect(game.players[0].bonusTimePool).toBe(12_000);
	});

	test('reverts only the 2nd action of a turn and keeps Delay eligible when canUndo() is false', async () => {
		const { game, priest0 } = await setupHumanTurnGame();
		const startX = priest0.x;
		const startY = priest0.y;

		// 1st action commits
		simulateCommittedMove(game, priest0, startX + 1, startY);
		expect(game.canUndo()).toBe(true);

		// 2nd action commits (overwrites undo slot with state after 1st action)
		simulateCommittedMove(game, priest0, startX + 2, startY);
		expect(priest0.x).toBe(startX + 2);
		expect(game.canUndo()).toBe(true);

		expect(game.undoLastAction()).toBe(true);
		// Reverts only the 2nd action (back to startX + 1); undo is spent and Delay remains eligible
		expect(priest0.x).toBe(startX + 1);
		expect(game.canUndo()).toBe(false);
		expect(priest0.canWait).toBe(true);

		// Partial move after spending this round's undo (with remainingMove > 0) still leaves Delay eligible
		priest0.remainingMove = priest0.stats.movement;
		simulateCommittedMove(game, priest0, startX + 2, startY);
		expect(game.canUndo()).toBe(false);
		expect(priest0.remainingMove).toBeGreaterThan(0);
		expect(priest0.canWait).toBe(true);

		// Multiplayer disables Undo, leaving Delay eligible after a partial move
		game.multiplayer = true;
		game.nextRound();
		game.freezedInput = false;
		game.turnThrottle = false;
		game.animationQueue = [];
		game._deferredQueryMovePending = 0;
		game.activeCreature = priest0;
		priest0.remainingMove = priest0.stats.movement;
		simulateCommittedMove(game, priest0, startX + 1, startY);
		expect(game.canUndo()).toBe(false);
		expect(priest0.canWait).toBe(true);
	});

	test('undoes an active ability in-place: restores energy/health/cooldowns, removes orphan traps/effects without firing onDestroyFn, and avoids duplicate queue events', async () => {
		const { Effect } = await import('../effect');
		const { Trap } = await import('../utility/trap');
		const { game, priest0, priest1 } = await setupHumanTurnGame();

		// Register a snapshot-capable queue event behavior and place one pre-existing queued event
		const TEST_EVENT_BEHAVIOR = 'test.undo-queue-event.v1';
		game.registerSnapshotEventBehavior(TEST_EVENT_BEHAVIOR, (snap: QueueEventSnapshot) => ({
			isEvent: true as const,
			id: snap.id,
			type: 'test',
			turn: snap.turn,
			initiative: snap.initiative,
			delayed: snap.delayed,
			title: snap.title,
			data: snap.data,
			snapshotBehaviorId: snap.snapshotBehaviorId,
			snapshotBehaviorData: snap.data,
			resolve: (done: () => void) => done(),
		}));

		game.queue.addEvent({
			isEvent: true as const,
			id: 'pre-existing-event',
			type: 'test',
			turn: game.turn,
			initiative: 1,
			title: 'Pre-existing Event',
			data: { tag: 'before' },
			snapshotBehaviorId: TEST_EVENT_BEHAVIOR,
			snapshotBehaviorData: { tag: 'before' },
			resolve: (done: () => void) => done(),
		});

		const initialEnergy = priest0.energy;
		const foeInitialHealth = priest1.health;
		const ability = priest0.abilities[1];
		ability.trigger = 'onQuery';
		ability.used = false;
		ability.timesUsed = 0;
		ability.timesUsedThisTurn = 0;

		const initialLogLen = game.gamelog.actions.length;
		const orphanTrapOnDestroy = jest.fn();

		// Capture undo snapshot before the active ability executes
		game.captureUndoSnapshot(priest0);
		game.gamelog.add(
			{
				action: 'ability',
				target: { type: 'creature', crea: priest1.id },
				id: ability.id,
				args: [],
			},
			{ id: priest0.id, name: priest0.name, player: priest0.player.id },
		);

		// Simulate ability effects: spend energy, damage foe, attach effect, lay trap with onDestroyFn, enqueue event
		priest0.energy = initialEnergy - 15;
		priest1.health = foeInitialHealth - 12;
		ability.used = true;
		ability.timesUsed = 1;
		ability.timesUsedThisTurn = 1;

		const createdEffect = new Effect(
			'Ability Debuff',
			priest0,
			priest1,
			'onStartPhase',
			{ alterations: { defense: -3 }, turnLifetime: 1 },
			game,
		);
		priest1.addEffect(createdEffect);

		const createdTrap = new Trap(5, 4, 'mud-bath', [], priest0.player, {}, game, 'Orphan Trap');
		createdTrap.onDestroyFn = orphanTrapOnDestroy;

		game.queue.addEvent({
			isEvent: true as const,
			id: 'ability-spawned-event',
			type: 'test',
			turn: game.turn,
			initiative: 2,
			title: 'Ability Spawned Event',
			data: { tag: 'after' },
			snapshotBehaviorId: TEST_EVENT_BEHAVIOR,
			snapshotBehaviorData: { tag: 'after' },
			resolve: (done: () => void) => done(),
		});

		game.onTurnActionCommitted();
		expect(game.canUndo()).toBe(true);
		expect(game.queue.pendingEvents).toHaveLength(2);

		expect(game.undoLastAction()).toBe(true);

		expect(priest0.energy).toBe(initialEnergy);
		expect(priest1.health).toBe(foeInitialHealth);
		expect(ability.used).toBe(false);
		expect(ability.timesUsed).toBe(0);
		expect(ability.timesUsedThisTurn).toBe(0);
		expect(game.gamelog.actions.length).toBe(initialLogLen);

		// Orphan trap and effect removed WITHOUT triggering onDestroyFn
		expect(orphanTrapOnDestroy).not.toHaveBeenCalled();
		expect(game.traps.some((t: any) => t.id === createdTrap.id)).toBe(false);
		expect(game.effects.some((e: any) => e.id === createdEffect.id)).toBe(false);
		expect(priest1.effects.some((e: any) => e.id === createdEffect.id)).toBe(false);

		// Pre-existing queued event restored without duplication, and spawned event removed
		expect(game.queue.pendingEvents).toHaveLength(1);
		expect(game.queue.pendingEvents[0].id).toBe('pre-existing-event');
	});

	test('enforces once-per-round per player in hotseat and resets on nextRound()', async () => {
		const { game, priest0, priest1 } = await setupHumanTurnGame();

		// Player 0 moves and uses their round 1 undo
		const p0StartX = priest0.x;
		const p0StartY = priest0.y;
		simulateCommittedMove(game, priest0, p0StartX + 1, p0StartY);
		expect(game.canUndo()).toBe(true);
		expect(game.undoLastAction()).toBe(true);
		expect(priest0.x).toBe(p0StartX);

		// Player 0 moves again in the same round -> Undo must NOT be offered a second time
		simulateCommittedMove(game, priest0, p0StartX + 1, p0StartY);
		expect(game.canUndo()).toBe(false);
		expect(game.undoLastAction()).toBe(false);
		expect(priest0.x).toBe(p0StartX + 1);

		// Hand turn to Player 1 in the SAME round -> Player 1 still has their own undo!
		game._undoSlot = null;
		game.activeCreature = priest1;
		const p1StartX = priest1.x;
		const p1StartY = priest1.y;
		simulateCommittedMove(game, priest1, p1StartX - 1, p1StartY);
		expect(game.canUndo()).toBe(true);
		expect(game.undoLastAction()).toBe(true);
		expect(priest1.x).toBe(p1StartX);

		// Advance to next round (`nextRound()` increments `game.turn`) -> Player 0 can undo again
		game.nextRound();
		game.freezedInput = false;
		game.turnThrottle = false;
		game.animationQueue = [];
		game._deferredQueryMovePending = 0;
		game.activeCreature = priest0;

		const round2X = priest0.x;
		simulateCommittedMove(game, priest0, round2X + 1, priest0.y);
		expect(game.canUndo()).toBe(true);
		expect(game.undoLastAction()).toBe(true);
		expect(priest0.x).toBe(round2X);
	});

	test('SnapshotCompatibilityError clears undo slot cleanly without keeping stale slot or calling alert', async () => {
		const { Effect } = await import('../effect');
		const { game, priest0 } = await setupHumanTurnGame();
		const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined);

		try {
			const startX = priest0.x;
			const startY = priest0.y;

			// Action 1 succeeds in capturing a valid undo slot
			simulateCommittedMove(game, priest0, startX + 1, startY);
			expect(game._undoSlot).not.toBeNull();
			expect(game.canUndo()).toBe(true);

			// Attach an unregistered runtime callback effect so serializeSnapshot() throws SnapshotCompatibilityError
			const unsafelyBoundEffect = new Effect(
				'Unregistered Callback',
				priest0,
				priest0,
				'onStartPhase',
				{ effectFn: () => undefined },
				game,
			);
			priest0.addEffect(unsafelyBoundEffect);

			// Action 2 attempts capture -> must drop Action 1's stale slot and never alert
			simulateCommittedMove(game, priest0, startX + 2, startY);
			expect(game._undoSlot).toBeNull();
			expect(game.canUndo()).toBe(false);
			expect(game.undoLastAction()).toBe(false);
			expect(alertSpy).not.toHaveBeenCalled();
		} finally {
			alertSpy.mockRestore();
		}
	});

	test('reversibility fingerprint blocks undo after unit death, summon, player loss, or Bad Breath cloud changes', async () => {
		const { game, priest0, priest1 } = await setupHumanTurnGame();
		const startX = priest0.x;
		const startY = priest0.y;

		// 1) Death invalidates undo
		simulateCommittedMove(game, priest0, startX + 1, startY);
		expect(game.canUndo()).toBe(true);
		priest1.dead = true;
		expect(game.canUndo()).toBe(false);
		expect(game.undoLastAction()).toBe(false);
		priest1.dead = false;
		expect(game.canUndo()).toBe(true);

		// 2) Summon of a non-temp creature invalidates undo
		game.players[0].summon('G2', { x: 3, y: 4 });
		expect(game.canUndo()).toBe(false);
		expect(game.undoLastAction()).toBe(false);

		// Capture a fresh move with the summoned unit now part of baseline fingerprint
		simulateCommittedMove(game, priest0, startX + 2, startY);
		expect(game.canUndo()).toBe(true);

		// 3) Player loss invalidates undo
		game.players[1].hasLost = true;
		expect(game.canUndo()).toBe(false);
		game.players[1].hasLost = false;
		expect(game.canUndo()).toBe(true);

		// 4) Bad Breath cloud count change invalidates undo
		game.badBreathClouds.push({ x: 5, y: 4 });
		expect(game.canUndo()).toBe(false);
		game.badBreathClouds.pop();
		expect(game.canUndo()).toBe(true);
	});
});
