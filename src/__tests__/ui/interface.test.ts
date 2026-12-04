import { describe, expect, jest, test } from '@jest/globals';
import type Game from '../../game';
import {
	areMetaPowersEnabledForBuild,
	areTurnActionButtonsDisabled,
	formatTutorialQuickInfo,
	shouldShowRoundMarkerGrid,
} from '../../ui/interface';

const gameWithTurn = ({
	controller = 'human',
	multiplayer = false,
	isMyTurn = true,
}: {
	controller?: 'human' | 'bot';
	multiplayer?: boolean;
	isMyTurn?: boolean;
} = {}) =>
	({
		activeCreature: { player: { controller } },
		multiplayer,
		lobby: { isMyTurn: jest.fn(() => isMyTurn) },
		isSeatBotControlled: (player: { controller?: string } | undefined) =>
			player?.controller === 'bot',
		isReplayInProgress: false,
	} as unknown as Game);

describe('turn action button availability', () => {
	test('disables skip and delay for bot-controlled turns', () => {
		expect(areTurnActionButtonsDisabled(gameWithTurn({ controller: 'bot' }))).toBe(true);
	});

	describe('tutorial round marker hover', () => {
		test('does not show the board grid or coordinates for tutorial rounds', () => {
			expect([1, 2, 3].map(shouldShowRoundMarkerGrid)).toEqual([false, false, false]);
			expect(shouldShowRoundMarkerGrid(4)).toBe(true);
		});
	});

	test('formats Tutorial hover guidance for the quick-info lens', () => {
		const host = document.createElement('div');
		host.innerHTML = formatTutorialQuickInfo();

		expect(host.querySelector('.hexinfo .name')?.textContent).toBe('Tutorial');
		expect(host.querySelector('.hexinfo .name + p')?.innerHTML).toBe(
			'<span class="tutorial-intro">You will learn to:</span><br>- create units<br>- move around<br>- use abilities<br>- skip turn',
		);
		expect(host.querySelector('.hexinfo')?.classList.contains('tutorial-info')).toBe(true);
	});

	test("disables skip and delay during another player's online turn", () => {
		expect(areTurnActionButtonsDisabled(gameWithTurn({ multiplayer: true, isMyTurn: false }))).toBe(
			true,
		);
	});

	test('keeps skip and delay enabled for local human turns', () => {
		expect(areTurnActionButtonsDisabled(gameWithTurn())).toBe(false);
		expect(areTurnActionButtonsDisabled(gameWithTurn({ multiplayer: true, isMyTurn: true }))).toBe(
			false,
		);
	});
});

describe('meta powers build availability', () => {
	test('enables meta powers for local development builds', () => {
		expect(areMetaPowersEnabledForBuild('development', '')).toBe(true);
	});

	test('enables meta powers for Vercel preview builds', () => {
		expect(areMetaPowersEnabledForBuild('production', 'preview')).toBe(true);
	});

	test('keeps meta powers disabled for Vercel production builds', () => {
		expect(areMetaPowersEnabledForBuild('production', 'production')).toBe(false);
	});
});
