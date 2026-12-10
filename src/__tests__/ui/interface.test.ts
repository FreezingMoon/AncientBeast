import $j from 'jquery';
import { describe, expect, jest, test } from '@jest/globals';
import type Game from '../../game';
import { Hotkeys } from '../../ui/hotkeys';
import {
	UI,
	areMetaPowersEnabledForBuild,
	areTurnActionButtonsDisabled,
	formatTutorialQuickInfo,
	getUndoShortcutLabel,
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

describe('Delay / Undo Move UI button and hotkeys', () => {
	test('formats platform-appropriate Undo Move shortcut labels', () => {
		expect(getUndoShortcutLabel('MacIntel')).toBe('hotkey \u2318Z');
		expect(getUndoShortcutLabel('Linux x86_64')).toBe('hotkey Ctrl+Z');
	});

	test('updateDelayUndoButton toggles undoIcon, tooltip copy, and Delay availability', () => {
		document.body.innerHTML = `
			<div class="panel-control delay-control">
				<div id="delay" class="button"></div>
				<div class="desc">
					<div class="arrow"></div>
					<div class="shortcut">hotkey D</div>
					<span>Delay Unit</span>
					<p>Delayed creatures will act at the end of the round, if alive and still able to.</p>
				</div>
			</div>
		`;
		const $button = $j('#delay.button');
		const changeState = jest.fn((state: string) => {
			$button.toggleClass('disabled', state === 'disabled');
		});
		let canUndo = true;
		let multiplayer = false;
		let canWait = true;
		const clearDelayPreview = jest.fn();

		const fakeUi = {
			game: {
				activeCreature: {
					player: { controller: 'human' },
					get canWait() {
						return canWait;
					},
				},
				get multiplayer() {
					return multiplayer;
				},
				isReplayInProgress: false,
				turnThrottle: false,
				isSeatBotControlled: () => false,
				canUndo: () => canUndo,
				queue: { getCurrentQueueLength: () => 2 },
			},
			btnDelay: { $button, changeState },
			queue: { clearDelayPreview },
			isUndoButtonMode: UI.prototype.isUndoButtonMode,
			updateDelayUndoButton: UI.prototype.updateDelayUndoButton,
		} as unknown as UI;

		fakeUi.updateDelayUndoButton();
		expect(clearDelayPreview).toHaveBeenCalledTimes(1);
		expect($button.hasClass('undoIcon')).toBe(true);
		expect(fakeUi.isUndoButtonMode()).toBe(true);
		expect(changeState).toHaveBeenLastCalledWith('normal');
		expect($button.next('.desc').find('span').text()).toBe('Undo Move');
		expect($button.next('.desc').find('p').text()).toBe('Revert your last action. Once per round.');

		// After spending Undo (or in multiplayer) with a partial move (canWait === true), Delay stays enabled
		canUndo = false;
		canWait = true;
		fakeUi.updateDelayUndoButton();
		expect($button.hasClass('undoIcon')).toBe(false);
		expect(fakeUi.isUndoButtonMode()).toBe(false);
		expect(changeState).toHaveBeenLastCalledWith('normal');
		expect($button.next('.desc').find('span').text()).toBe('Delay Unit');
		expect($button.next('.desc').find('.shortcut').text()).toBe('hotkey D');

		multiplayer = true;
		fakeUi.updateDelayUndoButton();
		expect($button.hasClass('undoIcon')).toBe(false);
		expect(changeState).toHaveBeenLastCalledWith('normal');

		// When canUndo() is false and canWait is false, Delay is disabled
		multiplayer = false;
		canWait = false;
		fakeUi.updateDelayUndoButton();
		expect($button.hasClass('undoIcon')).toBe(false);
		expect(changeState).toHaveBeenLastCalledWith('disabled');
	});

	test('Hotkeys#pressD ignores Undo mode and Hotkeys#pressZ triggers Undo on Ctrl+Z / Cmd+Z only', () => {
		const triggerClick = jest.fn();
		let undoReturn = true;
		const undoLastAction = jest.fn(() => undoReturn);
		const setBrandLogoVisible = jest.fn();
		const showGrid = jest.fn();
		let undoMode = true;
		const fakeUi = {
			dashopen: false,
			tutorial: { isActive: false },
			btnDelay: { triggerClick, $button: $j('<div></div>') },
			isUndoButtonMode: () => undoMode,
			setBrandLogoVisible,
			game: {
				botController: { isBotTurn: () => false },
				canUndo: () => undoMode,
				undoLastAction,
				grid: { showGrid },
			},
		} as unknown as UI;

		const hotkeys = new Hotkeys(fakeUi);

		hotkeys.pressD(new KeyboardEvent('keydown', { code: 'KeyD' }));
		expect(triggerClick).not.toHaveBeenCalled();
		expect(undoLastAction).not.toHaveBeenCalled();

		// Bare Z and repeat Ctrl+Z must be ignored
		hotkeys.pressZ(new KeyboardEvent('keydown', { code: 'KeyZ' }));
		hotkeys.pressZ(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, repeat: true }));
		expect(undoLastAction).not.toHaveBeenCalled();

		// Refused undo must not hide logo or grid
		undoReturn = false;
		hotkeys.pressZ(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true }));
		expect(undoLastAction).toHaveBeenCalledTimes(1);
		expect(setBrandLogoVisible).not.toHaveBeenCalled();
		expect(showGrid).not.toHaveBeenCalled();

		// Successful Ctrl+Z and Cmd+Z trigger undoLastAction and hide logo/grid
		undoReturn = true;
		hotkeys.pressZ(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true }));
		expect(undoLastAction).toHaveBeenCalledTimes(2);
		hotkeys.pressZ(new KeyboardEvent('keydown', { code: 'KeyZ', metaKey: true }));
		expect(undoLastAction).toHaveBeenCalledTimes(3);
		expect(setBrandLogoVisible).toHaveBeenCalledTimes(2);
		expect(showGrid).toHaveBeenCalledTimes(2);

		// Once back in Delay mode, D triggers btnDelay
		undoMode = false;
		hotkeys.pressD(new KeyboardEvent('keydown', { code: 'KeyD' }));
		expect(triggerClick).toHaveBeenCalledTimes(1);
	});
});
