import { describe, expect, test } from '@jest/globals';

import {
	createPlayerSlotLayout,
	getPlayerSlotStartPrompt,
	resolvePlayerSlots,
	restoreActivePlayerSlots,
	restoreLegacyPlayerSlots,
} from '../../ui/player-slots';
import { getPlayerSeatSetups } from '../../player-controller';

describe('player slots', () => {
	test('maps Local seats to human players without treating Droid seats as local', () => {
		expect(resolvePlayerSlots(['local', 'bot', 'closed', 'closed'])).toEqual({
			slots: ['local', 'bot', 'closed', 'closed'],
			gameMode: 2,
			players: [0],
			activePlayers: [0, 1],
			closedPlayers: [2, 3],
			isDemo: false,
			isValid: true,
		});
	});

	test('keeps a closed lower seat absent in a 1vs2 match', () => {
		const config = resolvePlayerSlots(['local', 'bot', 'closed', 'bot']);
		const seats = getPlayerSeatSetups(config.gameMode, config.players, config.closedPlayers);

		expect(config.gameMode).toBe(4);
		expect(config.activePlayers).toEqual([0, 1, 3]);
		expect(config.isValid).toBe(true);
		expect(seats).toEqual([
			{ active: true, controller: 'human' },
			{ active: true, controller: 'bot' },
			{ active: false, controller: 'bot' },
			{ active: true, controller: 'bot' },
		]);
	});

	test('keeps a closed upper-seat opponent absent in a 2vs1 match', () => {
		const config = resolvePlayerSlots(['local', 'bot', 'bot', 'closed']);
		const seats = getPlayerSeatSetups(config.gameMode, config.players, config.closedPlayers);

		expect(config.gameMode).toBe(4);
		expect(config.activePlayers).toEqual([0, 1, 2]);
		expect(config.isValid).toBe(true);
		expect(seats).toEqual([
			{ active: true, controller: 'human' },
			{ active: true, controller: 'bot' },
			{ active: true, controller: 'bot' },
			{ active: false, controller: 'bot' },
		]);
	});

	test('allows a fixed-color 1vs1 with closed core seats', () => {
		const config = resolvePlayerSlots(['closed', 'local', 'bot', 'closed']);

		expect(config.gameMode).toBe(4);
		expect(config.activePlayers).toEqual([1, 2]);
		expect(config.isValid).toBe(true);
		expect(config.closedPlayers).toEqual([0, 3]);
	});

	test('marks configurations with no players on one side invalid', () => {
		expect(resolvePlayerSlots(['local', 'closed', 'bot', 'closed']).isValid).toBe(false);
		expect(resolvePlayerSlots(['closed', 'bot', 'closed', 'bot']).isValid).toBe(false);
		expect(resolvePlayerSlots(['closed', 'closed', 'closed', 'closed']).isValid).toBe(false);
	});

	test('every selectable slot combination has a matching setup for all four fixed seats', () => {
		const choices = ['local', 'bot', 'closed'] as const;
		for (const red of choices) {
			for (const blue of choices) {
				for (const green of choices) {
					for (const orange of choices) {
						const config = resolvePlayerSlots([red, blue, green, orange]);
						const seats = getPlayerSeatSetups(
							config.gameMode,
							config.players,
							config.closedPlayers,
						);

						expect([2, 4]).toContain(config.gameMode);
						expect(seats).toHaveLength(config.gameMode);
						expect(seats.filter((seat) => seat.active)).toHaveLength(config.activePlayers.length);
					}
				}
			}
		}
	});

	test.each([
		['bot', 'bot', 'closed', 'closed'],
		['closed', 'closed', 'closed', 'closed'],
	] as const)('uses the demo prompt when there is no Local seat: %s', (...slots) => {
		const prompt = getPlayerSlotStartPrompt(resolvePlayerSlots(slots));

		expect(prompt).toEqual({
			prefix: 'VIEW',
			button: 'DEMO',
			suffix: 'MODE',
		});
	});

	test('restores legacy human-player settings as Local and Droid slots', () => {
		expect(restoreLegacyPlayerSlots(4, [0, 3])).toEqual(['local', 'bot', 'bot', 'local']);
	});

	test('normalizes legacy three-seat settings to four seats', () => {
		expect(restoreLegacyPlayerSlots(3, [0, 2])).toEqual(['local', 'bot', 'local', 'bot']);
	});

	test('restores the default controller types for settings from the first slot UI', () => {
		expect(restoreActivePlayerSlots(4, [0, 1, 2, 3])).toEqual(['local', 'bot', 'bot', 'bot']);
	});

	test('preserves closed fixed-color seats from the first slot UI', () => {
		expect(restoreActivePlayerSlots(3, [0, 1, 2])).toEqual(['local', 'bot', 'bot', 'closed']);
	});

	test('creates complete layouts for standalone matches', () => {
		expect(createPlayerSlotLayout(2, [0])).toEqual(['local', 'bot', 'closed', 'closed']);
		expect(createPlayerSlotLayout(4, [0])).toEqual(['local', 'bot', 'bot', 'bot']);
	});
});
