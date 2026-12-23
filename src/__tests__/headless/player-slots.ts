/**
 * @jest-environment <rootDir>/test/jsdom-environment.ts
 * @jest-environment-options {"resources": "usable"}
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeAll, describe, expect, jest, test } from '@jest/globals';

jest.mock('pixi', () => ({}), { virtual: true });
jest.mock('p2', () => ({}), { virtual: true });
jest.mock('../../ui/interface', () => {
	const deepNoop = () =>
		new Proxy(function () {}, { get: () => deepNoop(), apply: () => deepNoop() });
	class UIStub {
		constructor() {
			return new Proxy(
				{
					selectedAbility: -1,
					active: false,
					dashopen: false,
					materializeToggled: false,
					glowInterval: undefined,
				},
				{
					get: (target, property) => (property in target ? (target as any)[property] : deepNoop()),
					set: (target, property, value) => {
						(target as any)[property] = value;
						return true;
					},
				},
			);
		}
	}
	return { UI: UIStub };
});

import { createHeadlessGame, destroyHeadlessGame } from '../../engine/headlessGame';
import { loadRealPhaser } from '../../phaser/runtime';
import { resolvePlayerSlots } from '../../ui/player-slots';
import loadDarkPriestAbilities from '../../abilities/Dark-Priest';

jest.setTimeout(90_000);

beforeAll(async () => {
	await loadRealPhaser();
});

let liveGame: any = null;

afterEach(() => {
	if (liveGame) {
		destroyHeadlessGame(liveGame);
		liveGame = null;
	}
});

describe('asymmetric player slots', () => {
	test.each([
		{
			name: '1vs2',
			slots: ['local', 'bot', 'closed', 'bot'],
			closedPlayer: 2,
			positions: [
				[0, 0, 4],
				[1, 15, 1],
				[3, 15, 7],
			],
		},
		{
			name: '2vs1',
			slots: ['local', 'bot', 'bot', 'closed'],
			closedPlayer: 3,
			positions: [
				[0, 0, 1],
				[1, 14, 4],
				[2, 0, 7],
			],
		},
	] as const)('creates an actual $name match without a closed-seat priest', async (scenario) => {
		const config = resolvePlayerSlots(scenario.slots);
		liveGame = await createHeadlessGame([loadDarkPriestAbilities], {
			config: {
				gameMode: config.gameMode,
				players: config.players,
				playerSlots: config.slots,
			},
		});

		expect(liveGame.gameMode).toBe(4);
		expect(liveGame.players).toHaveLength(4);
		expect(liveGame.creatures).toHaveLength(3);
		expect(liveGame.players[scenario.closedPlayer].hasLost).toBe(true);
		expect(liveGame.players[scenario.closedPlayer].creatures).toHaveLength(0);
		expect(liveGame.players[scenario.closedPlayer].totalTimePool).toBe(0);
		expect(
			liveGame.players.filter((player: any) => !player.hasLost).map((player: any) => player.id),
		).toEqual(config.activePlayers);
		expect(liveGame.activeCreature.player.hasLost).toBe(false);
		for (const [playerId, x, y] of scenario.positions) {
			expect(liveGame.players[playerId].creatures[0]).toMatchObject({ x, y });
		}

		liveGame.players[1].deactivate();
		expect(liveGame.gameState).toBe(scenario.name === '2vs1' ? 'ended' : 'playing');
	});
});
