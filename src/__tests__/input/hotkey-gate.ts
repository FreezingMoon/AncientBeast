/* global KeyboardEventInit */
import { describe, expect, jest, test } from '@jest/globals';

import {
	isAudioModeHotkey,
	isCombatLocationHotkey,
	isScoreboardHotkey,
	isUtilityHotkey,
	type HotkeyGateContext,
} from '../../input/hotkey-gate';
import { Hotkeys } from '../../ui/hotkeys';
import type { UI } from '../../ui/interface';

/** A keydown as the hotkey gate sees it — a native event, since jQuery forwards the original. */
const key = (code: string, modifiers: Partial<KeyboardEventInit> = {}) =>
	new KeyboardEvent('keydown', { code, ...modifiers });

const shift = { shiftKey: true };

/** The gate's inputs for a match in progress with nothing open. */
const context = (overrides: Partial<HotkeyGateContext> = {}): HotkeyGateContext => ({
	dashOpen: false,
	interfaceViewOpen: false,
	scoreboardOpen: false,
	replayInProgress: false,
	...overrides,
});

describe('isAudioModeHotkey', () => {
	test('claims bare A only', () => {
		expect(isAudioModeHotkey(key('KeyA'))).toBe(true);
		expect(isAudioModeHotkey(key('KeyA', shift))).toBe(false);
	});
});

describe('isCombatLocationHotkey', () => {
	test('claims Ctrl+Space only', () => {
		expect(isCombatLocationHotkey(key('Space', { ctrlKey: true }))).toBe(true);
		expect(isCombatLocationHotkey(key('Space'))).toBe(false);
		expect(isCombatLocationHotkey(key('Space', shift))).toBe(false);
		expect(isCombatLocationHotkey(key('Space', { ctrlKey: true, shiftKey: true }))).toBe(false);
		expect(isCombatLocationHotkey(key('Space', { ctrlKey: true, altKey: true }))).toBe(false);
		// Cmd+Space is the OS spotlight/search shortcut, never the game’s.
		expect(isCombatLocationHotkey(key('Space', { metaKey: true }))).toBe(false);
		expect(isCombatLocationHotkey(key('Space', { ctrlKey: true, metaKey: true }))).toBe(false);
		expect(isCombatLocationHotkey(key('KeyA', { ctrlKey: true }))).toBe(false);
	});
});

describe('isUtilityHotkey', () => {
	// The reported bug: pressing A to step through the audio modes did nothing
	// during a bot match. `game.freezedInput` is true for every ability
	// animation and animation-queue drain, which is most of what a bot does,
	// and bare A was missing from the list of keys that survive it.
	test('lets bare A cycle the audio mode while input is frozen', () => {
		expect(isUtilityHotkey(key('KeyA'), context())).toBe(true);
	});

	// With the dash open the same key is `gridSelectLeft`, i.e. board
	// navigation. It has to answer to the freeze exactly like the arrow keys,
	// or a frozen turn would accept a move the hex grid refuses.
	test('withholds bare A while the dash is open', () => {
		expect(isUtilityHotkey(key('KeyA'), context({ dashOpen: true }))).toBe(false);
	});

	test('keeps the audio view toggle live, dashed or not', () => {
		// Shift+A opens the music player, which is a view and never board input.
		expect(isUtilityHotkey(key('KeyA', shift), context({ dashOpen: true }))).toBe(true);
	});

	test('lets Ctrl+Space re-roll the combat location while input is frozen', () => {
		// Cosmetic scenery only: it survives the freeze and an open dash,
		// where bare Space would confirm the hex / materialize instead.
		expect(isUtilityHotkey(key('Space', { ctrlKey: true }), context())).toBe(true);
		expect(isUtilityHotkey(key('Space', { ctrlKey: true }), context({ dashOpen: true }))).toBe(
			true,
		);
	});

	test('lets bare F toggle replay speed while a replay is in progress', () => {
		expect(isUtilityHotkey(key('KeyF'), context({ replayInProgress: true }))).toBe(true);
	});

	test('withholds bare F when no replay is in progress', () => {
		expect(isUtilityHotkey(key('KeyF'), context({ replayInProgress: false }))).toBe(false);
	});

	test('keeps the other board-free hotkeys live', () => {
		// F11, Shift+F, Shift+T / Shift+S / Shift+D, the combat log, the
		// meta-powers panel, the log save shortcut and the meta-powers chord.
		for (const event of [
			key('F11'),
			key('KeyF', shift),
			key('KeyT'),
			key('KeyS', shift),
			key('KeyD', shift),
			key('Backquote'),
			key('Backspace'),
			key('Slash'),
			key('KeyX', { shiftKey: true, ctrlKey: true }),
			key('KeyP', { metaKey: true, altKey: true }),
		]) {
			expect(isUtilityHotkey(event, context())).toBe(true);
		}
	});

	test('does not let gameplay keys through', () => {
		// Ability buttons, grid navigation, hex confirmation, delay/skip and
		// the meta-power number keys all act on the board or the turn.
		for (const code of ['KeyQ', 'KeyW', 'KeyE', 'KeyS', 'KeyR', 'ArrowUp', 'Space', 'Digit1']) {
			expect(isUtilityHotkey(key(code), context())).toBe(false);
		}
	});

	test('treats Escape as live only once a view is open', () => {
		expect(isUtilityHotkey(key('Escape'), context())).toBe(false);
		expect(isUtilityHotkey(key('Escape'), context({ interfaceViewOpen: true }))).toBe(true);
	});

	test('treats the scoreboard actions as live only while the scoreboard is open', () => {
		// Bare R/S/X double as ability, skip-turn and exit outside the
		// scoreboard, so they stay frozen-gated there.
		for (const code of ['KeyR', 'KeyS', 'KeyX']) {
			expect(isUtilityHotkey(key(code), context())).toBe(false);
			expect(isUtilityHotkey(key(code), context({ scoreboardOpen: true }))).toBe(true);
		}
	});
});

describe('isScoreboardHotkey', () => {
	test('keeps scoreboard actions, view switching, fullscreen and Escape', () => {
		for (const event of [
			key('Escape'),
			key('KeyS'),
			key('KeyR'),
			key('KeyX'),
			key('KeyT'),
			key('KeyS', shift),
			key('KeyA', shift),
			key('KeyD', shift),
			key('KeyF', shift),
		]) {
			expect(isScoreboardHotkey(event)).toBe(true);
		}
	});

	test('rejects the keys the scoreboard has no business answering', () => {
		// The scoreboard filter runs first and stops everything that is not
		// listed above — including bare A, which stays a gameplay-position key
		// there even though it cycles audio everywhere else.
		for (const code of ['KeyA', 'KeyQ', 'KeyW', 'KeyE', 'Space', 'Backquote']) {
			expect(isScoreboardHotkey(key(code))).toBe(false);
		}
	});
});

describe('Hotkeys.pressSpace', () => {
	const createHotkeys = () => {
		const randomizeCombatLocation = jest.fn();
		const confirmHex = jest.fn();
		const triggerClick = jest.fn();
		const ui = {
			dashopen: false,
			game: {
				randomizeCombatLocation,
				toggleDevAutoPlay: jest.fn(),
				grid: { confirmHex },
			},
			materializeButton: { triggerClick },
		} as unknown as UI;
		return { hotkeys: new Hotkeys(ui), ui, randomizeCombatLocation, confirmHex, triggerClick };
	};

	const space = (modifiers: Partial<KeyboardEventInit> = {}) =>
		new KeyboardEvent('keydown', { code: 'Space', ...modifiers });

	test('Ctrl+Space changes the combat location instead of confirming a hex', () => {
		const { hotkeys, randomizeCombatLocation, confirmHex, triggerClick } = createHotkeys();

		hotkeys.pressSpace(space({ ctrlKey: true }));

		expect(randomizeCombatLocation).toHaveBeenCalledTimes(1);
		expect(confirmHex).not.toHaveBeenCalled();
		expect(triggerClick).not.toHaveBeenCalled();
	});

	test('Ctrl+Space changes the combat location even with the dash open', () => {
		const { hotkeys, ui, randomizeCombatLocation, triggerClick } = createHotkeys();
		ui.dashopen = true;

		hotkeys.pressSpace(space({ ctrlKey: true }));

		expect(randomizeCombatLocation).toHaveBeenCalledTimes(1);
		expect(triggerClick).not.toHaveBeenCalled();
	});

	test('a held Ctrl+Space chord changes the location only once', () => {
		// jQuery re-wraps the native event and drops `repeat`, so pressSpace
		// reads it off `originalEvent` (see Hotkeys.pressSpace).
		const { hotkeys, randomizeCombatLocation } = createHotkeys();
		const held = { code: 'Space', ctrlKey: true, originalEvent: { repeat: true } };

		hotkeys.pressSpace(held as unknown as KeyboardEvent);

		expect(randomizeCombatLocation).not.toHaveBeenCalled();
	});

	test('bare Space still confirms the hovered hex', () => {
		const { hotkeys, randomizeCombatLocation, confirmHex } = createHotkeys();

		hotkeys.pressSpace(space());

		expect(confirmHex).toHaveBeenCalledTimes(1);
		expect(randomizeCombatLocation).not.toHaveBeenCalled();
	});

	test('Ctrl+Shift+Space does not change the combat location', () => {
		const { hotkeys, randomizeCombatLocation } = createHotkeys();

		hotkeys.pressSpace(space({ ctrlKey: true, shiftKey: true }));

		expect(randomizeCombatLocation).not.toHaveBeenCalled();
	});
});

describe('Hotkeys.pressEscape', () => {
	const showFramedModal = (wrapped: boolean) => {
		const modal = document.createElement('div');
		modal.className = 'framed-modal';
		modal.getBoundingClientRect = () => ({ width: 320, height: 240, x: 0, y: 0 } as DOMRect);

		const root = wrapped ? document.createElement('div') : modal;
		if (wrapped) {
			root.className = 'framed-modal__wrapper';
			root.appendChild(modal);
		}
		document.body.appendChild(root);
		return root;
	};

	const createHotkeys = (interfaceViewOpen: boolean) => {
		const cancelTutorial = jest.fn();
		const closeOpenInterfaceViews = jest.fn();
		const ui = {
			companionViewOpen: false,
			isViewOpen: jest.fn(() => false),
			closeReccoView: jest.fn(),
			tutorial: { isActive: true, cancel: cancelTutorial },
			isInterfaceViewOpen: jest.fn(() => interfaceViewOpen),
			activeAbility: false,
			fullscreen: { updateButtonState: jest.fn() },
			closeOpenInterfaceViews,
		} as unknown as UI;

		return { hotkeys: new Hotkeys(ui), cancelTutorial, closeOpenInterfaceViews };
	};

	test('closes a framed interface view instead of cancelling the tutorial', () => {
		document.body.replaceChildren();
		const root = showFramedModal(true);
		const { hotkeys, cancelTutorial, closeOpenInterfaceViews } = createHotkeys(true);

		hotkeys.pressEscape();

		expect(closeOpenInterfaceViews).toHaveBeenCalledTimes(1);
		expect(cancelTutorial).not.toHaveBeenCalled();
		root.remove();
	});

	test('leaves a standalone confirmation dialog to its own Escape handler', () => {
		document.body.replaceChildren();
		const root = showFramedModal(false);
		const { hotkeys, cancelTutorial, closeOpenInterfaceViews } = createHotkeys(true);

		hotkeys.pressEscape();

		expect(closeOpenInterfaceViews).not.toHaveBeenCalled();
		expect(cancelTutorial).not.toHaveBeenCalled();
		root.remove();
	});
});
