import { afterEach, describe, expect, jest, test } from '@jest/globals';
import type { Creature } from '../../creature';
import type Game from '../../game';
import type { Hex } from '../../utility/hex';
import type { UI } from '../../ui/interface';
import { Hotkeys } from '../../ui/hotkeys';
import { Tutorial } from '../../ui/tutorial';

describe('Tutorial', () => {
	let tutorial: Tutorial | undefined;
	let restoreAnimationFrame: (() => void) | undefined;

	afterEach(() => {
		jest.useRealTimers();
		tutorial?.destroy();
		tutorial = undefined;
		document.body.className = '';
		document.body.replaceChildren();
		restoreAnimationFrame?.();
		restoreAnimationFrame = undefined;
	});

	test('nudges idle first-round tutorial controls every seven seconds in their layout direction', () => {
		jest.useFakeTimers();
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			dead: false,
			stats: { moveable: true, movement: 0 },
			remainingMove: 0,
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ id: 0, color: 'red' }],
			creatures: [priest],
			turn: 1,
			freezedInput: false,
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
		} as unknown as Game;
		const marker = document.createElement('div');
		marker.className = 'roundmarker tutorial-entry';
		marker.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 80, bottom: 80, width: 80, height: 80 } as DOMRect);
		const fullscreenButton = document.createElement('button');
		fullscreenButton.id = 'fullscreen';
		fullscreenButton.className = 'tutorial-only';
		fullscreenButton.append(document.createElement('div'));
		fullscreenButton.getBoundingClientRect = () =>
			({ left: 900, top: 0, right: 1000, bottom: 80, width: 100, height: 80 } as DOMRect);
		document.body.append(marker, fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		const nudgeTutorialEntries = jest.spyOn(
			tutorial as unknown as { nudgeTutorialEntries: () => void },
			'nudgeTutorialEntries',
		);

		(
			tutorial as unknown as {
				scheduleEntryNudge: (delay?: number) => void;
			}
		).scheduleEntryNudge();
		jest.advanceTimersByTime(6999);
		expect(nudgeTutorialEntries).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		expect(nudgeTutorialEntries).toHaveBeenCalledTimes(1);
		expect(marker.classList.contains('tutorial-nudge-vertical')).toBe(true);
		expect(fullscreenButton.classList.contains('tutorial-nudge-horizontal')).toBe(true);
		jest.advanceTimersByTime(6999);
		expect(nudgeTutorialEntries).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(1);
		expect(nudgeTutorialEntries).toHaveBeenCalledTimes(2);

		(
			tutorial as unknown as {
				recordTutorialPromptAction: (creature: Creature) => void;
			}
		).recordTutorialPromptAction(priest);
		expect(marker.classList.contains('tutorial-nudge-vertical')).toBe(false);
		expect(fullscreenButton.classList.contains('tutorial-nudge-horizontal')).toBe(false);
		jest.advanceTimersByTime(20000);
		expect(marker.classList.contains('tutorial-nudge-vertical')).toBe(false);
		expect(fullscreenButton.classList.contains('tutorial-nudge-horizontal')).toBe(false);
	});

	test('normalizes pointer and mouse coordinates during one board gesture', () => {
		const fullscreenButton = document.createElement('button');
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = jest.fn(
			() =>
				({
					left: 0,
					top: 0,
					right: 1000,
					bottom: 700,
					width: 1000,
					height: 700,
				} as DOMRect),
		);
		combatwrapper.append(canvas);
		document.body.append(fullscreenButton, combatwrapper);

		const hoveredGetBounds = jest.fn(() => ({ x: 100, y: 200, width: 80, height: 60 }));
		const otherGetBounds = jest.fn(() => ({ x: 200, y: 200, width: 80, height: 60 }));
		const hoveredHex = {
			x: 4,
			y: 2,
			hitBox: {
				getBounds: hoveredGetBounds,
			},
		} as unknown as Hex;
		const otherHex = {
			x: 5,
			y: 2,
			hitBox: {
				getBounds: otherGetBounds,
			},
		} as unknown as Hex;
		const game = {
			grid: {
				allhexes: [otherHex, hoveredHex],
				lastMouseHex: hoveredHex,
			},
			channels: {
				creature: {
					on: jest.fn(),
					off: jest.fn(),
				},
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		const hitTest = (
			tutorial as unknown as {
				getHexAtClientPoint: (event: MouseEvent) => Hex | null;
			}
		).getHexAtClientPoint.bind(tutorial);
		const pointerEvent = { clientX: 140.75, clientY: 230.5 } as PointerEvent;
		const mouseEvent = { clientX: 140, clientY: 230 } as MouseEvent;

		expect(hitTest(pointerEvent)).toBe(hoveredHex);
		expect(hitTest(mouseEvent)).toBe(hoveredHex);
		expect(hoveredGetBounds).toHaveBeenCalledTimes(1);
		expect(otherGetBounds).not.toHaveBeenCalled();
		expect(canvas.getBoundingClientRect).toHaveBeenCalledTimes(1);
		expect(
			(
				tutorial as unknown as {
					boardPointHit: { clientX: number; clientY: number };
				}
			).boardPointHit,
		).toEqual(expect.objectContaining({ clientX: 140, clientY: 230 }));
	});

	test('guides materialization, placement, movement, and turn ending; its control cancels', async () => {
		const requestAnimationFrame = jest.fn(() => 1);
		const cancelAnimationFrame = jest.fn();
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: requestAnimationFrame,
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: cancelAnimationFrame,
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
			id: 1,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0 }],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 4,
			displayPos: { x: 400, y: 400 },
			hitBox: { getBounds: () => ({ x: 390, y: 390, width: 20, height: 20 }) },
		};
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [moveHex] },
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const marker = document.createElement('div');
		marker.className = 'tutorial-entry';
		const markerLabel = document.createElement('div');
		markerLabel.className = 'stats';
		markerLabel.textContent = 'Tutorial';
		marker.appendChild(markerLabel);
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		const unit = document.createElement('button');
		unit.className = 'vignette';
		unit.setAttribute('creature', 'A1');
		unit.getBoundingClientRect = () =>
			({ left: 80, top: 220, right: 120, bottom: 260, width: 40, height: 40 } as DOMRect);
		unit.classList.add('locked');
		unit.getBoundingClientRect = () =>
			({ left: 80, top: 200, right: 120, bottom: 240, width: 40, height: 40 } as DOMRect);
		const availableUnit = document.createElement('button');
		availableUnit.className = 'vignette';
		availableUnit.setAttribute('creature', 'A2');
		availableUnit.getBoundingClientRect = () =>
			({ left: 180, top: 100, right: 220, bottom: 140, width: 40, height: 40 } as DOMRect);
		grid.append(unit, availableUnit);
		const confirm = document.createElement('button');
		confirm.id = 'materialize_button';
		confirm.style.display = 'none';
		confirm.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect);
		const card = document.createElement('div');
		card.id = 'card';
		const cardA = document.createElement('button');
		cardA.className = 'card sideA';
		cardA.getBoundingClientRect = () =>
			({ left: 500, top: 220, right: 900, bottom: 740, width: 400, height: 520 } as DOMRect);
		card.appendChild(cardA);
		const skip = document.createElement('button');
		skip.id = 'skip';
		document.body.append(fullscreenButton, marker, ability, grid, card, confirm, skip);

		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			showCompactCardA: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(ui as unknown as { tutorial: Tutorial }).tutorial = tutorial;

		tutorial.start();
		expect(document.body.classList.contains('tutorial-active')).toBe(true);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Cancel tutorial');
		expect(markerLabel.textContent).toBe('Cancel');
		expect(document.querySelector('.tutorial-label')?.textContent).toContain('[1/6]');
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here.',
		);

		listeners.get('movementComplete')?.({ creature: priest });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			"Let's materialize a new unit.",
		);

		ui.selectedAbility = 3;
		ability.click();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			"Let's pick this available unit.",
		);
		const arrow = document.querySelector<HTMLElement>('.tutorial-arrow');
		const label = document.querySelector<HTMLElement>('.tutorial-label');
		expect(label?.style.display).toBe('block');
		expect(arrow?.style.display).toBe('block');
		expect(parseFloat(label?.style.left ?? '')).toBeGreaterThanOrEqual(8);
		expect(parseFloat(arrow?.style.left ?? '')).toBeGreaterThanOrEqual(4);

		ui.selectedCreature = 'A2';
		availableUnit.click();
		await Promise.resolve();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm your unit selection.',
		);
		expect(ui.showCompactCardA).toHaveBeenCalled();
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.display).toBe('block');
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.left).toBe('500px');
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.top).toBe('220px');
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.width).toBe('400px');
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.height).toBe('520px');

		cardA.click();
		listeners.get('abilityend')?.({ creature: priest });
		await Promise.resolve();
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(document.querySelector('.tutorial-label')?.textContent).toContain('[6/6]');
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);

		(game as unknown as { freezedInput: boolean }).freezedInput = true;
		(
			tutorial as unknown as {
				positionOverlay: () => void;
			}
		).positionOverlay();
		expect(document.querySelector<HTMLElement>('.tutorial-label')?.style.display).toBe('none');
		expect(document.querySelector<HTMLElement>('.tutorial-arrow')?.style.display).toBe('none');

		(game as unknown as { freezedInput: boolean }).freezedInput = false;
		(
			tutorial as unknown as {
				positionOverlay: () => void;
			}
		).positionOverlay();
		expect(document.querySelector<HTMLElement>('.tutorial-label')?.style.display).toBe('block');
		expect(document.querySelector<HTMLElement>('.tutorial-label')?.style.display).toBe('block');

		const nextCreature = {
			isDarkPriest: () => false,
			player: { id: 1 },
		} as unknown as Creature;
		game.activeCreature = nextCreature;
		listeners.get('activate')?.({ creature: nextCreature });
		expect(document.body.classList.contains('tutorial-active')).toBe(false);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Start tutorial');
		expect(markerLabel.textContent).toBe('Tutorial');
		expect(document.querySelector('.tutorial-overlay')?.getAttribute('aria-hidden')).toBe('true');

		tutorial.start();
		tutorial.toggle();
		expect(document.body.classList.contains('tutorial-active')).toBe(false);
	});

	test('returns to step 1 when the Dark Priest dash closes during unit selection', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
		} as unknown as Creature;
		const moveHex = {
			x: 1,
			y: 1,
			reachable: true,
			displayPos: { x: 100, y: 100 },
			hitBox: { getBounds: () => ({ x: 90, y: 90, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			creatures: [priest],
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: jest.fn(() => [moveHex]),
				getFlyingRange: jest.fn(() => [moveHex]),
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: 'A1',
			dashopen: true,
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
		tutorial['renderStep']();
		expect(tutorial.resetForDarkPriestDashExit()).toBe(true);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here.',
		);

		(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
		tutorial['renderStep']();
		expect(tutorial.resetForDarkPriestDashExit()).toBe(true);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here.',
		);

		(tutorial as unknown as { stepIndex: number }).stepIndex = 3;
		tutorial['renderStep']();
		(tutorial as unknown as { confirmationPending: boolean }).confirmationPending = true;
		expect(tutorial.resetForDarkPriestDashExit()).toBe(false);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm your unit selection.',
		);
	});

	test('step 2 arrow keys register the indicated unit selection', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [
				{
					color: 'blue',
					creatures: [],
					availableCreatures: ['A2'],
					plasma: 30,
				},
			],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'A2' ? { playable: true, size: 1 } : undefined,
			),
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const unitA = document.createElement('button');
		unitA.className = 'vignette';
		unitA.setAttribute('creature', 'A1');
		unitA.getBoundingClientRect = () =>
			({ left: 80, top: 200, right: 120, bottom: 240, width: 40, height: 40 } as DOMRect);
		const unitB = document.createElement('button');
		unitB.className = 'vignette';
		unitB.setAttribute('creature', 'A2');
		unitB.getBoundingClientRect = () =>
			({ left: 180, top: 100, right: 220, bottom: 140, width: 40, height: 40 } as DOMRect);
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		grid.append(unitA, unitB);
		document.body.append(fullscreenButton, ability, grid);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			dashopen: true,
			selectedPlayer: 0,
			showCreature: jest.fn((type: string) => {
				ui.selectedCreature = type;
			}),
			gridSelectLeft: jest.fn(),
			gridSelectRight: jest.fn(() => {
				ui.selectedCreature = 'A2';
			}),
			gridSelectUp: jest.fn(),
			gridSelectDown: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		ui.selectedAbility = 3;
		ability.click();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			"Let's pick this available unit",
		);

		ui.selectedCreature = 'A1';
		(tutorial as unknown as { suggestedUnitForStep: string }).suggestedUnitForStep = 'A2';
		document.dispatchEvent(
			new KeyboardEvent('keydown', {
				code: 'ArrowRight',
				key: 'ArrowRight',
				bubbles: true,
				cancelable: true,
			}),
		);
		await Promise.resolve();
		expect(ui.gridSelectRight).not.toHaveBeenCalled();
		expect(ui.showCreature).toHaveBeenCalledWith('A2', 0, 'grid');
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm your unit selection.',
		);
	});

	test('hides tutorial guidance over dash, scoreboard, and audio views', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
			id: 1,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
			dashopen: false,
			chat: { isOpen: false },
		} as unknown as UI;

		const scoreboard = document.createElement('div');
		scoreboard.id = 'scoreboard';
		scoreboard.className = 'hide';
		const music = document.createElement('div');
		music.id = 'musicplayerwrapper';
		music.className = 'hide';
		const hotkeys = document.createElement('div');
		hotkeys.id = 'hotkeys';
		hotkeys.className = 'hide';
		const metaPowers = document.createElement('div');
		metaPowers.id = 'meta-powers';
		metaPowers.className = 'hide';
		const secret = document.createElement('div');
		secret.id = 'ab-secret-view';
		secret.style.display = 'none';
		document.body.append(scoreboard, music, hotkeys, metaPowers, secret);

		tutorial = new Tutorial(ui);
		tutorial.start();
		const overlay = document.querySelector<HTMLElement>('.tutorial-overlay');
		expect(overlay?.getAttribute('aria-hidden')).toBe('false');

		if (ui.chat) {
			ui.chat.isOpen = true;
			tutorial.syncOverlayVisibility();
			expect(overlay?.getAttribute('aria-hidden')).toBe('false');
			ui.chat.isOpen = false;
		}

		ui.dashopen = true;
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');
		expect(overlay?.classList.contains('tutorial-view-open')).toBe(true);

		ui.dashopen = false;
		(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
		tutorial['renderStep']();
		ui.dashopen = true;
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('false');
		expect(overlay?.classList.contains('tutorial-view-open')).toBe(false);

		ui.dashopen = false;
		scoreboard.classList.remove('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		scoreboard.classList.add('hide');
		music.classList.remove('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		music.classList.add('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('false');
		expect(overlay?.classList.contains('tutorial-view-open')).toBe(false);

		hotkeys.classList.remove('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		hotkeys.classList.add('hide');
		metaPowers.classList.remove('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		metaPowers.classList.add('hide');
		secret.style.display = 'flex';
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		secret.style.display = 'none';
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('false');

		const framedModal = document.createElement('div');
		framedModal.className = 'framed-modal';
		const framedWrapper = document.createElement('div');
		framedWrapper.className = 'framed-modal__wrapper';
		framedWrapper.appendChild(framedModal);
		document.body.appendChild(framedWrapper);
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('true');

		framedWrapper.classList.add('hide');
		tutorial.syncOverlayVisibility();
		expect(overlay?.getAttribute('aria-hidden')).toBe('false');
	});

	test('Escape cancels the tutorial and blocks unrelated tutorial actions', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		fullscreenButton.id = 'fullscreen';
		const skip = document.createElement('button');
		skip.id = 'skip';
		document.body.append(fullscreenButton, skip);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		const blockedClick = new MouseEvent('click', {
			bubbles: true,
			cancelable: true,
		});
		skip.dispatchEvent(blockedClick);
		expect(blockedClick.defaultPrevented).toBe(true);
		expect(document.body.classList.contains('tutorial-active')).toBe(true);

		for (const code of [
			'KeyD',
			'KeyS',
			'Enter',
			'ArrowUp',
			'ArrowDown',
			'ArrowLeft',
			'ArrowRight',
		]) {
			const blockedKey = new KeyboardEvent('keydown', {
				key: code,
				code,
				bubbles: true,
				cancelable: true,
			});
			document.dispatchEvent(blockedKey);
			expect(blockedKey.defaultPrevented).toBe(true);
		}

		document.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'Escape',
				code: 'Escape',
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(document.body.classList.contains('tutorial-active')).toBe(false);
	});

	test('advances after choosing the indicated unit', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		const unit = document.createElement('button');
		unit.className = 'vignette';
		unit.setAttribute('creature', 'A2');
		unit.getBoundingClientRect = () =>
			({ left: 180, top: 100, right: 220, bottom: 140, width: 40, height: 40 } as DOMRect);
		grid.append(unit);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			selectedPlayer: 0,
			lastViewedCreature: '',
			showCreature: jest.fn((type: string) => {
				ui.selectedCreature = type;
			}),
		} as unknown as UI;
		document.body.append(fullscreenButton, ability, grid);
		tutorial = new Tutorial(ui);

		tutorial.start();
		ui.selectedAbility = 3;
		ability.click();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			"Let's pick this available unit.",
		);

		ui.selectedCreature = 'A2';
		unit.click();
		await Promise.resolve();
		expect(ui.showCreature).toHaveBeenCalledWith('A2', 0, 'grid');
		expect(ui.lastViewedCreature).toBe('A2');
		expect(ui.selectedCreature).toBe('A2');
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm your unit selection.',
		);
	});

	test('places compact Card A guidance at the side at 500x420', async () => {
		const originalInnerWidth = window.innerWidth;
		const originalInnerHeight = window.innerHeight;
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: 500,
		});
		Object.defineProperty(window, 'innerHeight', {
			configurable: true,
			value: 420,
		});
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			Object.defineProperty(window, 'innerWidth', {
				configurable: true,
				value: originalInnerWidth,
			});
			Object.defineProperty(window, 'innerHeight', {
				configurable: true,
				value: originalInnerHeight,
			});
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		const unit = document.createElement('button');
		unit.className = 'vignette';
		unit.setAttribute('creature', 'A1');
		grid.appendChild(unit);
		const card = document.createElement('div');
		card.id = 'card';
		const cardA = document.createElement('button');
		cardA.className = 'card sideA';
		cardA.getBoundingClientRect = () =>
			({ left: 250, top: 160, right: 450, bottom: 400, width: 200, height: 240 } as DOMRect);
		card.appendChild(cardA);
		const confirm = document.createElement('button');
		confirm.id = 'materialize_button';
		confirm.style.display = 'none';
		confirm.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect);
		document.body.append(fullscreenButton, ability, grid, card, confirm);

		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			showCompactCardA: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		ui.selectedAbility = 3;
		ability.click();
		ui.selectedCreature = 'A1';
		unit.click();
		await Promise.resolve();

		const label = document.querySelector<HTMLElement>('.tutorial-label');
		expect(label?.style.display).toBe('block');
		expect(parseFloat(label?.style.left ?? '')).toBeGreaterThanOrEqual(8);
	});

	test('places tutorial guidance at the side when it cannot fit above a compact unit', () => {
		const originalInnerWidth = window.innerWidth;
		const originalInnerHeight = window.innerHeight;
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: 500,
		});
		Object.defineProperty(window, 'innerHeight', {
			configurable: true,
			value: 420,
		});
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			Object.defineProperty(window, 'innerWidth', {
				configurable: true,
				value: originalInnerWidth,
			});
			Object.defineProperty(window, 'innerHeight', {
				configurable: true,
				value: originalInnerHeight,
			});
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const dial = document.createElement('div');
		dial.id = 'compact-realm-dial';
		const unit = document.createElement('button');
		unit.className = 'compact-unit';
		unit.dataset.type = 'A1';
		unit.getBoundingClientRect = () =>
			({ left: 430, top: 64, right: 470, bottom: 120, width: 40, height: 56 } as DOMRect);
		dial.appendChild(unit);
		document.body.append(fullscreenButton, ability, dial);

		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			showCompactCardA: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		ui.selectedAbility = 3;
		ability.click();

		const label = document.querySelector<HTMLElement>('.tutorial-label');
		const arrow = document.querySelector<HTMLElement>('.tutorial-arrow');
		expect(label?.style.display).toBe('block');
		expect(arrow?.style.display).toBe('block');
		expect(parseFloat(label?.style.left ?? '')).toBeGreaterThanOrEqual(8);
		expect(parseFloat(arrow?.style.left ?? '')).toBeGreaterThanOrEqual(4);
	});

	test('pauses enabled tutorials across turns and resumes each player independently', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			dead: false,
			stats: { moveable: false, movement: 0 },
			remainingMove: 0,
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }, { color: 'red' }],
			channels: { creature: channels },
			freezedInput: false,
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.appendChild(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		const state = tutorial as unknown as {
			enabledPlayerIds: Set<number>;
			playerId: number;
		};
		expect(state.enabledPlayerIds.has(0)).toBe(true);

		const foreignCreature = {
			id: 2,
			isDarkPriest: () => true,
			player: { id: 1 },
			dead: false,
			stats: { moveable: false, movement: 0 },
			remainingMove: 0,
		} as unknown as Creature;
		game.activeCreature = foreignCreature;
		listeners.get('activate')?.({ creature: foreignCreature });
		expect(document.body.classList.contains('tutorial-active')).toBe(false);
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Start tutorial');

		tutorial.start();
		expect(tutorial.isActive).toBe(true);
		expect(state.enabledPlayerIds.has(1)).toBe(true);
		expect(state.playerId).toBe(1);

		game.activeCreature = priest;
		listeners.get('activate')?.({ creature: priest });
		expect(tutorial.isActive).toBe(true);
		expect(state.playerId).toBe(0);
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(state.enabledPlayerIds.has(1)).toBe(true);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Cancel tutorial');

		tutorial.cancel();
		expect(state.enabledPlayerIds.has(0)).toBe(false);
		expect(state.enabledPlayerIds.has(1)).toBe(true);
		expect(tutorial.isActive).toBe(false);

		game.activeCreature = foreignCreature;
		listeners.get('activate')?.({ creature: foreignCreature });
		expect(tutorial.isActive).toBe(true);
		expect(state.playerId).toBe(1);

		(tutorial as unknown as { complete: () => void }).complete();
		expect(state.enabledPlayerIds.has(1)).toBe(true);
		expect(tutorial.isActive).toBe(false);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Cancel tutorial');

		const nextForeignCreature = {
			...foreignCreature,
			id: 3,
		} as Creature;
		game.activeCreature = nextForeignCreature;
		listeners.get('activate')?.({ creature: nextForeignCreature });
		expect(tutorial.isActive).toBe(true);
		expect(state.playerId).toBe(1);
		expect(state.enabledPlayerIds.has(1)).toBe(true);
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(2);
	});

	test('keeps Tutorial II active when red Infernal hands off to red Scavenger', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const makeUnit = (id: number, playerId: number, type: string) =>
			({
				id,
				type,
				isDarkPriest: () => false,
				player: { id: playerId },
				team: playerId,
				dead: false,
				temp: false,
				stats: { moveable: false, movement: 0 },
				remainingMove: 0,
				abilities: [],
				hexagons: [{ x: id, y: 0 }],
			} as unknown as Creature);
		const infernal = makeUnit(10, 0, 'L2');
		const scavenger = makeUnit(20, 0, 'P3');
		const game = {
			turn: 2,
			activeCreature: infernal,
			players: [
				{ id: 0, color: 'red' },
				{ id: 1, color: 'blue' },
			],
			creatures: [infernal, scavenger],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { hexes: [] },
				allhexes: [],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.appendChild(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const state = tutorial as unknown as {
			enabledPlayerIds: Set<number>;
			tutorialDifficulty: number;
			complete: () => void;
		};
		state.complete();
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(tutorial.isActive).toBe(false);

		game.activeCreature = scavenger;
		listeners.get('activate')?.({ creature: scavenger });
		expect(tutorial.isActive).toBe(true);
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(state.tutorialDifficulty).toBe(2);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Cancel tutorial');
	});

	test('keeps Tutorial III enabled from red Dark Priest to red Scavenger', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const redPlayer = { id: 0, color: 'red' };
		const makeUnit = (id: number, type: string, isDarkPriest: boolean) =>
			({
				id,
				type,
				isDarkPriest: () => isDarkPriest,
				player: redPlayer,
				team: 0,
				dead: false,
				temp: false,
				stats: { moveable: false, movement: 0 },
				remainingMove: 0,
				abilities: [],
				hexagons: [{ x: id, y: 0 }],
			} as unknown as Creature);
		const priest = makeUnit(1, '--', true);
		const scavenger = makeUnit(2, 'P3', false);
		const game = {
			turn: 3,
			activeCreature: priest,
			players: [redPlayer, { id: 1, color: 'blue' }],
			creatures: [priest, scavenger],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { hexes: [] },
				allhexes: [],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.appendChild(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const state = tutorial as unknown as {
			enabledPlayerIds: Set<number>;
			tutorialDifficulty: number;
			complete: () => void;
		};
		expect(state.tutorialDifficulty).toBe(3);
		state.complete();
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(tutorial.isActive).toBe(false);

		game.activeCreature = scavenger;
		listeners.get('activate')?.({ creature: scavenger });
		expect(tutorial.isActive).toBe(true);
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(state.tutorialDifficulty).toBe(3);

		game.turn = 4;
		listeners.get('activate')?.({ creature: scavenger });
		expect(tutorial.isActive).toBe(false);
		expect(state.enabledPlayerIds.has(0)).toBe(false);
	});

	test('starts Tutorial II on round 2 Infernal when round 1 was still on placement', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const player = { id: 0, color: 'red' };
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player,
			team: 0,
			dead: false,
			stats: { moveable: false, movement: 0 },
			remainingMove: 0,
		} as unknown as Creature;
		const infernal = {
			id: 2,
			type: 'L2',
			name: 'Infernal',
			isDarkPriest: () => false,
			player,
			team: 0,
			dead: false,
			stats: { moveable: false, movement: 0 },
			remainingMove: 0,
			abilities: [],
		} as unknown as Creature;
		const game = {
			turn: 1,
			activeCreature: priest,
			players: [player, { id: 1, color: 'blue' }],
			creatures: [priest, infernal],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { hexes: [] },
				allhexes: [],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.appendChild(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();
		const tutorialState = tutorial as unknown as {
			stepIndex: number;
			getCurrentSteps: () => Array<{ kind?: string }>;
		};
		tutorialState.stepIndex = tutorialState
			.getCurrentSteps()
			.findIndex((step) => step.kind === 'place');
		expect((tutorial as unknown as { currentStepKind: string }).currentStepKind).toBe('place');

		game.turn = 2;
		game.activeCreature = infernal;
		listeners.get('activate')?.({ creature: infernal });

		const state = tutorial as unknown as {
			enabledPlayerIds: Set<number>;
			tutorialDifficulty: number;
			playerId: number;
		};
		expect(tutorial.isActive).toBe(true);
		expect(state.enabledPlayerIds.has(0)).toBe(true);
		expect(state.playerId).toBe(0);
		expect(state.tutorialDifficulty).toBe(2);
		expect(fullscreenButton.getAttribute('aria-label')).toBe('Cancel tutorial');
	});

	test('skips the Dark Priest movement step when it cannot move', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			dead: false,
			stats: { moveable: false, movement: 7 },
			remainingMove: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
			grid: { lastQueryOpt: { targeting: false, id: 1, hexes: [] }, hexes: [] },
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '3');
		const unit = document.createElement('button');
		unit.className = 'vignette';
		unit.setAttribute('creature', 'A1');
		unit.getBoundingClientRect = () =>
			({ left: 80, top: 200, right: 120, bottom: 240, width: 40, height: 40 } as DOMRect);
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		grid.appendChild(unit);
		const confirm = document.createElement('button');
		confirm.id = 'materialize_button';
		document.body.append(fullscreenButton, ability, grid, confirm);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			showCompactCardA: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		ui.selectedAbility = 3;
		ability.click();
		ui.selectedCreature = 'A1';
		unit.click();
		await Promise.resolve();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm your unit selection.',
		);
		confirm.click();
		listeners.get('abilityend')?.({ creature: priest });
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);
	});

	test('does not recurse while calculating the movement range', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const reachableHex = {
			x: 4,
			y: 4,
			reachable: true,
			displayPos: { x: 400, y: 400 },
			hitBox: { getBounds: () => ({ x: 390, y: 390, width: 20, height: 20 }) },
		} as unknown as Hex;
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
		} as unknown as Creature;
		const getMovementRange = jest.fn(() => [reachableHex]);
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: true, id: 1, hexes: [reachableHex] },
				allhexes: [reachableHex],
				hexes: [[reachableHex]],
				getMovementRange,
				getFlyingRange: jest.fn(() => [reachableHex]),
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const state = tutorial as unknown as {
			stepIndex: number;
			movementHoverCandidatesKey: string;
			getMovementCandidates: (diagonalOnly?: boolean) => Hex[];
		};
		state.stepIndex = 0;
		state.movementHoverCandidatesKey = '';
		getMovementRange.mockClear();

		getMovementRange.mockImplementation(() => {
			expect(tutorial.isTutorialBoardHoverAllowed(reachableHex)).toBe(true);
			return [reachableHex];
		});
		expect(state.getMovementCandidates(false)).toEqual([reachableHex]);
		expect(getMovementRange).toHaveBeenCalledTimes(1);
	});

	test('blocks hover and confirmation outside the indicated board hex', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const targetHex = {
			x: 4,
			y: 4,
			reachable: true,
			displayPos: { x: 400, y: 400 },
			hitBox: { getBounds: () => ({ x: 390, y: 390, width: 20, height: 20 }) },
		} as unknown as Hex;
		const outsideHex = {
			x: 1,
			y: 1,
			reachable: false,
			displayPos: { x: 100, y: 100 },
			hitBox: { getBounds: () => ({ x: 90, y: 90, width: 20, height: 20 }) },
		} as unknown as Hex;
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 } as DOMRect);
		combatwrapper.append(canvas);
		document.body.append(combatwrapper);
		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [
				{
					x: 0,
					y: 0,
					displayPos: { x: 0, y: 0 },
				},
			],
			movementType: () => 'walking',
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [outsideHex, targetHex] },
				allhexes: [outsideHex, targetHex],
				hexes: [[outsideHex, targetHex]],
				getMovementRange: () => [outsideHex, targetHex],
				getFlyingRange: () => [outsideHex, targetHex],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(ui as unknown as { tutorial: Tutorial }).tutorial = tutorial;

		tutorial.start();
		(tutorial as unknown as { stepIndex: number }).stepIndex = 0;
		tutorial['renderStep']();

		expect(tutorial.isTutorialBoardHoverAllowed(targetHex)).toBe(true);
		expect(tutorial.isTutorialBoardHoverAllowed(outsideHex)).toBe(false);
		expect(tutorial.isTutorialBoardConfirmAllowed(targetHex)).toBe(true);
		expect(tutorial.isTutorialBoardConfirmAllowed(outsideHex)).toBe(false);

		const targetConfirm = jest.fn();
		(targetHex as unknown as { onConfirmFn: () => void }).onConfirmFn = targetConfirm;
		const grid = game.grid as unknown as {
			selectedHex: Hex;
			confirmHex: () => void;
		};
		grid.selectedHex = outsideHex;
		grid.confirmHex = jest.fn(() => {
			if (tutorial?.isTutorialBoardConfirmAllowed(grid.selectedHex)) {
				(targetHex as unknown as { onConfirmFn: (hex: Hex) => void }).onConfirmFn(targetHex);
			}
		});

		const outsideMouseDown = new MouseEvent('mousedown', {
			clientX: 100,
			clientY: 100,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(outsideMouseDown);
		const outsideClick = new MouseEvent('click', {
			clientX: 100,
			clientY: 100,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(outsideClick);
		expect(outsideMouseDown.defaultPrevented).toBe(true);
		expect(outsideClick.defaultPrevented).toBe(true);
		expect(targetConfirm).not.toHaveBeenCalled();

		const targetMouseDown = new MouseEvent('mousedown', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(targetMouseDown);
		expect(grid.selectedHex).toBe(targetHex);
		expect(targetMouseDown.defaultPrevented).toBe(false);

		const targetMouseUp = new MouseEvent('mouseup', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(targetMouseUp);
		expect(targetMouseUp.defaultPrevented).toBe(true);
		expect(targetConfirm).toHaveBeenCalledTimes(1);

		const targetClick = new MouseEvent('click', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(targetClick);
		expect(targetClick.defaultPrevented).toBe(false);
		expect(targetConfirm).toHaveBeenCalledTimes(1);

		targetConfirm.mockClear();
		grid.selectedHex = outsideHex;
		const handledMouseDown = new MouseEvent('mousedown', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(handledMouseDown);
		tutorial.markBoardPointerHandled(targetHex);
		grid.confirmHex();
		expect(targetConfirm).toHaveBeenCalledTimes(1);
		const handledClick = new MouseEvent('click', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(handledClick);
		expect(targetConfirm).toHaveBeenCalledTimes(1);

		targetConfirm.mockClear();
		grid.selectedHex = targetHex;
		tutorial.markBoardPointerHandled(targetHex);
		grid.confirmHex();
		canvas.dispatchEvent(
			new MouseEvent('click', {
				clientX: 400,
				clientY: 400,
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(targetConfirm).toHaveBeenCalledTimes(1);

		targetConfirm.mockClear();
		grid.selectedHex = outsideHex;
		const targetPointerDown = new MouseEvent('pointerdown', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(targetPointerDown);
		expect(grid.selectedHex).toBe(targetHex);
		expect(targetConfirm).not.toHaveBeenCalled();
		expect(targetPointerDown.defaultPrevented).toBe(false);
		const targetPointerUp = new MouseEvent('pointerup', {
			clientX: 400,
			clientY: 400,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(targetPointerUp);
		expect(targetPointerUp.defaultPrevented).toBe(true);
		expect(targetConfirm).toHaveBeenCalledWith(targetHex);

		targetConfirm.mockClear();
		grid.selectedHex = outsideHex;
		document.dispatchEvent(
			new KeyboardEvent('keydown', {
				code: 'Space',
				key: ' ',
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(targetConfirm).not.toHaveBeenCalled();

		grid.selectedHex = targetHex;
		document.dispatchEvent(
			new KeyboardEvent('keydown', {
				code: 'Enter',
				key: 'Enter',
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(targetConfirm).toHaveBeenCalledWith(targetHex);

		const selectHexRight = jest.fn();
		(game.grid as unknown as { selectHexRight: () => void }).selectHexRight = selectHexRight;
		const hotkeys = new Hotkeys(ui);
		hotkeys.pressArrowRight();
		expect(selectHexRight).toHaveBeenCalledTimes(1);
	});

	test('keeps Bounty Hunter on the highest-health target and avoids lethal targets', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const bountyHunter = {
			id: 1,
			type: 'A2',
			isDarkPriest: () => false,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			health: 65,
			stats: { health: 65, moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true, damages: { pierce: 20 } },
				{ used: false, require: () => true, damages: { pierce: 10 } },
				{ used: false, require: () => true },
			],
		} as unknown as Creature;
		const uncle = {
			id: 2,
			type: 'G3',
			isDarkPriest: () => false,
			team: 1,
			player: { id: 1 },
			dead: false,
			temp: false,
			health: 113,
			stats: { health: 113, moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 4,
			y: 0,
			hexagons: [
				{ x: 4, y: 0, displayPos: { x: 400, y: 0 } },
				{ x: 3, y: 0, displayPos: { x: 350, y: 0 } },
			],
		} as unknown as Creature;
		const impaler = {
			id: 3,
			isDarkPriest: () => false,
			team: 1,
			player: { id: 1 },
			dead: false,
			temp: false,
			health: 65,
			stats: { health: 65, moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 1,
			y: 4,
			hexagons: [{ x: 1, y: 4, displayPos: { x: 100, y: 400 } }],
		} as unknown as Creature;
		const uncleHex = {
			x: 4,
			y: 0,
			reachable: true,
			creature: uncle,
			displayPos: { x: 400, y: 0 },
			hitBox: { getBounds: () => ({ x: 390, y: 0, width: 20, height: 20 }) },
		} as unknown as Hex;
		const impalerHex = {
			x: 1,
			y: 4,
			reachable: true,
			creature: impaler,
			displayPos: { x: 100, y: 400 },
			hitBox: { getBounds: () => ({ x: 90, y: 390, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: bountyHunter,
			players: [{ color: 'blue' }, { color: 'green' }],
			creatures: [bountyHunter, uncle, impaler],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: true,
					id: 1,
					hexes: [uncleHex, impalerHex],
				},
				hexes: [[uncleHex, impalerHex]],
				getMovementRange: () => [uncleHex, impalerHex],
				getFlyingRange: () => [uncleHex, impalerHex],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: 1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const state = tutorial as unknown as {
			stepIndex: number;
			mode: string;
			activeGeneralAbilityIndex: number;
			targetHistory: number[];
			getTutorialHex: (step: {
				text: string;
				target: () => null;
				hexTarget: 'furthest';
				kind: 'target';
			}) => Hex | null;
		};
		state.mode = 'general';
		state.stepIndex = 0;
		state.activeGeneralAbilityIndex = 1;
		const targetStep = {
			text: 'Confirm ability on this target.',
			target: () => null,
			hexTarget: 'furthest' as const,
			kind: 'target' as const,
		};
		expect(state.getTutorialHex(targetStep)).toBe(uncleHex);
		state.activeGeneralAbilityIndex = 2;
		expect(state.getTutorialHex(targetStep)).toBe(uncleHex);
		expect(state.targetHistory).toEqual([]);

		uncle.health = 15;
		state.activeGeneralAbilityIndex = 1;
		state.targetHistory = [];
		(
			tutorial as unknown as { preferredTargetByAbility: Map<number, number> }
		).preferredTargetByAbility.clear();
		(tutorial as unknown as { tutorialHexCacheKey: string }).tutorialHexCacheKey = '';
		expect(state.getTutorialHex(targetStep)).toBe(impalerHex);
	});

	test('prefers enemy-inline placement and movement targets', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [
				{
					x: 0,
					y: 0,
					displayPos: { x: 0, y: 0 },
				},
			],
			movementType: () => 'walking',
		} as unknown as Creature;
		const enemy = {
			id: 2,
			team: 1,
			player: { id: 1 },
			dead: false,
			temp: false,
			x: 4,
			y: 0,
			hexagons: [
				{
					x: 4,
					y: 0,
					displayPos: { x: 400, y: 400 },
				},
			],
		} as unknown as Creature;
		const inlinePlace = {
			x: 3,
			y: 0,
			reachable: true,
			displayPos: { x: 300, y: 300 },
			hitBox: { getBounds: () => ({ x: 290, y: 290, width: 20, height: 20 }) },
		} as unknown as Hex;
		const farPlace = {
			x: 1,
			y: 8,
			reachable: true,
			displayPos: { x: 100, y: 800 },
			hitBox: { getBounds: () => ({ x: 90, y: 790, width: 20, height: 20 }) },
		} as unknown as Hex;
		const inlineMove = {
			x: 3,
			y: 0,
			reachable: true,
			displayPos: { x: 300, y: 300 },
			hitBox: { getBounds: () => ({ x: 290, y: 290, width: 20, height: 20 }) },
		} as unknown as Hex;
		const farMove = {
			x: 1,
			y: 8,
			reachable: true,
			displayPos: { x: 100, y: 800 },
			hitBox: { getBounds: () => ({ x: 90, y: 790, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }, { color: 'red' }],
			creatures: [priest, enemy],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: 1,
					hexes: [farPlace, inlinePlace],
				},
				hexes: [[farPlace, inlinePlace]],
				getMovementRange: () => [farMove, inlineMove],
				getFlyingRange: () => [farMove, inlineMove],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const placeStep = {
			text: 'Place the new unit over here.',
			target: () => null,
			hexTarget: 'furthest',
			kind: 'place',
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof placeStep) => Hex | null;
				}
			).getTutorialHex(placeStep),
		).toBe(inlinePlace);

		const moveStep = {
			text: 'Move the unit over here.',
			target: () => null,
			hexTarget: 'diagonal',
			kind: 'move',
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof moveStep) => Hex | null;
				}
			).getTutorialHex(moveStep),
		).toBe(inlineMove);
	});

	test('prioritizes enemy-inline movement when no ability is usable', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const activeUnit = {
			id: 2,
			isDarkPriest: () => false,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			movementType: () => 'walking',
			abilities: [],
		} as unknown as Creature;
		const enemy = {
			id: 3,
			team: 1,
			player: { id: 1 },
			dead: false,
			temp: false,
			x: 4,
			y: 0,
			hexagons: [{ x: 4, y: 0, displayPos: { x: 400, y: 400 } }],
		} as unknown as Creature;
		const inlineMove = {
			x: 3,
			y: 0,
			reachable: true,
			displayPos: { x: 300, y: 300 },
			hitBox: { getBounds: () => ({ x: 290, y: 290, width: 20, height: 20 }) },
		} as unknown as Hex;
		const farMove = {
			x: 1,
			y: 8,
			reachable: true,
			displayPos: { x: 100, y: 800 },
			hitBox: { getBounds: () => ({ x: 90, y: 790, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: activeUnit,
			players: [{ color: 'blue' }, { color: 'red' }],
			creatures: [activeUnit, enemy],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 2, hexes: [farMove, inlineMove] },
				hexes: [[farMove, inlineMove]],
				getMovementRange: () => [farMove, inlineMove],
				getFlyingRange: () => [farMove, inlineMove],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
			isAbilityBlocked: jest.fn(() => true),
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const moveStep = {
			text: 'Move the unit over here.',
			target: () => null,
			hexTarget: 'diagonal',
			kind: 'move',
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof moveStep) => Hex | null;
				}
			).getTutorialHex(moveStep),
		).toBe(inlineMove);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here',
		);
	});

	test.each(['Enter', 'NumpadEnter', 'Space'])(
		'%s on step 3 confirms through the materialize action and closes the dash',
		(code) => {
			Object.defineProperty(window, 'requestAnimationFrame', {
				configurable: true,
				value: jest.fn(() => 1),
			});
			Object.defineProperty(window, 'cancelAnimationFrame', {
				configurable: true,
				value: jest.fn(),
			});
			restoreAnimationFrame = () => {
				delete (window as Partial<Window>).requestAnimationFrame;
				delete (window as Partial<Window>).cancelAnimationFrame;
			};

			const priest = {
				id: 1,
				isDarkPriest: () => true,
				player: { id: 0 },
				team: 0,
				dead: false,
				stats: { moveable: true, movement: 7 },
				remainingMove: 7,
				size: 1,
				x: 0,
				y: 0,
				movementType: () => 'walking',
				hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			} as unknown as Creature;
			const game = {
				activeCreature: priest,
				players: [{ color: 'blue' }],
				channels: { creature: { on: jest.fn(), off: jest.fn() } },
				creatures: [priest],
				freezedInput: false,
				grid: {
					lastQueryOpt: { targeting: false, id: 1, hexes: [] },
					hexes: [[]],
				},
			} as unknown as Game;
			const ui = {
				game,
				fullscreen: { button: document.createElement('button') },
				selectedAbility: -1,
				selectedCreature: 'A2',
				dashopen: true,
				materializeButton: {
					triggerClick: jest.fn(),
				},
			} as unknown as UI;
			ui.materializeButton.triggerClick = jest.fn(() => {
				ui.dashopen = false;
			});
			tutorial = new Tutorial(ui);
			(ui as unknown as { tutorial: Tutorial }).tutorial = tutorial;
			tutorial.start();

			(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
			tutorial['renderStep']();

			document.dispatchEvent(
				new KeyboardEvent('keydown', {
					code,
					key: code === 'Space' ? ' ' : 'Enter',
					bubbles: true,
					cancelable: true,
				}),
			);

			expect(ui.materializeButton.triggerClick).toHaveBeenCalledTimes(1);
			expect(ui.dashopen).toBe(false);
			expect(document.querySelector('.tutorial-label')?.textContent).toContain(
				'Place the new unit over here',
			);
		},
	);

	test('blocks unit switching with arrows and mouse wheel during unit confirmation', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
			id: 1,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0 }],
			movementType: () => 'walking',
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [] },
				hexes: [[]],
				getMovementRange: () => [],
				getFlyingRange: () => [],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: 'A1',
			dashopen: true,
			selectedPlayer: 0,
			gridSelectLeft: jest.fn(),
			gridSelectRight: jest.fn(),
			gridSelectUp: jest.fn(),
			gridSelectDown: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
		tutorial['renderStep']();

		const arrow = new KeyboardEvent('keydown', {
			code: 'ArrowRight',
			key: 'ArrowRight',
			bubbles: true,
			cancelable: true,
		});
		document.dispatchEvent(arrow);
		expect(arrow.defaultPrevented).toBe(true);
		expect(ui.gridSelectRight).not.toHaveBeenCalled();

		const wheel = new WheelEvent('wheel', {
			deltaY: 100,
			bubbles: true,
			cancelable: true,
		});
		document.dispatchEvent(wheel);
		expect(wheel.defaultPrevented).toBe(true);
		expect(ui.selectedCreature).toBe('A1');
	});

	test('allows S to skip only on the final tutorial step', () => {
		const triggerSkip = jest.fn();
		const tutorialState = {
			isActive: true,
			allowsSkipTurnHotkey: false,
		};
		const ui = {
			tutorial: tutorialState,
			$scoreboard: { hasClass: () => true },
			btnSkipTurn: { triggerClick: triggerSkip },
			game: {},
		} as unknown as UI;
		const hotkeys = new Hotkeys(ui);

		hotkeys.pressS(
			new KeyboardEvent('keydown', {
				code: 'KeyS',
				key: 's',
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(triggerSkip).not.toHaveBeenCalled();

		tutorialState.allowsSkipTurnHotkey = true;
		hotkeys.pressS(
			new KeyboardEvent('keydown', {
				code: 'KeyS',
				key: 's',
				bubbles: true,
				cancelable: true,
			}),
		);
		expect(triggerSkip).toHaveBeenCalledTimes(1);
	});

	test('completes Uncle Fungus leap and reveals a newly viable ability', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		let supperChompUsable = false;
		const uncle = {
			id: 2,
			isDarkPriest: () => false,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [
				{ x: 2, y: 2, displayPos: { x: 200, y: 200 } },
				{ x: 1, y: 2, displayPos: { x: 150, y: 200 } },
			],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => supperChompUsable },
				{
					used: false,
					require: () => true,
					isMovementAbility: true,
					title: 'Frogger Jump',
					_getHexRange: () => [moveHex],
				},
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: uncle,
			players: [{ color: 'blue' }],
			creatures: [uncle],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 2, hexes: [] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '2');
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton, ability);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			isAbilityBlocked: jest.fn((abilityIndex: number) =>
				abilityIndex === 1 ? !supperChompUsable : abilityIndex !== 2,
			),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this ability within range.',
		);
		const abilityStep = {
			text: 'Use this ability within range.',
			target: () => document.querySelector<HTMLElement>('.ability[ability="2"]'),
			kind: 'ability' as const,
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof abilityStep) => Hex | null;
				}
			).getTutorialHex(abilityStep),
		).toBe(moveHex);

		ui.selectedAbility = 2;
		ability.click();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm ability on this target',
		);
		supperChompUsable = true;
		uncle.abilities[2].used = true;
		listeners.get('movementComplete')?.({ creature: uncle });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability',
		);
	});

	test('guides the first Frogger Jump without an upgrade but stops on creatures', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const getHexRange = jest.fn(() => [moveHex]);
		const uncle = {
			id: 2,
			type: 'G3',
			isDarkPriest: () => false,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{
					used: false,
					require: () => true,
					isMovementAbility: true,
					title: 'Frogger Jump',
					isUpgraded: () => false,
					_getHexRange: getHexRange,
				},
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: uncle,
			players: [{ color: 'blue' }],
			creatures: [uncle],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 2, hexes: [] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const froggerButton = document.createElement('button');
		froggerButton.className = 'ability slideIn';
		froggerButton.setAttribute('ability', '2');
		froggerButton.getBoundingClientRect = () =>
			({ left: 20, top: 120, right: 100, bottom: 200, width: 80, height: 80 } as DOMRect);
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 } as DOMRect);
		combatwrapper.append(canvas);
		document.body.append(fullscreenButton, froggerButton, combatwrapper);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		expect(
			(
				tutorial as unknown as {
					isAbilityUsable: (abilityIndex: number) => boolean;
				}
			).isAbilityUsable(2),
		).toBe(true);
		expect(getHexRange).toHaveBeenCalledWith(true);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this ability within range.',
		);
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.left).toBe('20px');
		expect(document.querySelector<HTMLElement>('.tutorial-highlight')?.style.top).toBe('120px');
	});

	test('filters unaffordable ultimates after earlier ability costs', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = {
			on: jest.fn(),
			off: jest.fn(),
		};
		const uncle = {
			id: 7,
			type: 'G3',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			health: 113,
			endurance: 36,
			energy: 10,
			stats: { moveable: true, movement: 7, reqEnergy: 0 },
			remainingMove: 0,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: true, require: () => true, costs: { energy: 20 } },
				{ used: true, require: () => true, costs: { energy: 25 } },
				{ used: false, require: () => true, costs: { energy: 30 } },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: uncle,
			players: [{ id: 0, color: 'orange', plasma: 30 }],
			creatures: [uncle],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: true, id: uncle.id, hexes: [] },
				allhexes: [],
				hexes: [[]],
			},
		} as unknown as Game;
		const ultimateButton = document.createElement('button');
		ultimateButton.className = 'ability slideIn';
		ultimateButton.setAttribute('ability', '3');
		document.body.append(ultimateButton);
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		expect(
			(
				tutorial as unknown as {
					isAbilityUsable: (abilityIndex: number) => boolean;
				}
			).isAbilityUsable(3),
		).toBe(false);
		expect(
			(
				tutorial as unknown as {
					getCurrentSteps: () => Array<{ kind?: string }>;
				}
			)
				.getCurrentSteps()
				.map((step) => step.kind),
		).not.toContain('ability');
		expect((tutorial as unknown as { currentStepKind: string }).currentStepKind).toBe('skip');

		uncle.energy = 35;
		uncle.stats.reqEnergy = 6;
		expect(
			(
				tutorial as unknown as {
					isAbilityUsable: (abilityIndex: number) => boolean;
				}
			).isAbilityUsable(3),
		).toBe(false);
	});

	test('does not plan Gumble ultimate when energy after two attacks is insufficient', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const gumble = {
			id: 8,
			type: 'P1',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			health: 70,
			endurance: 50,
			energy: 25,
			stats: { moveable: true, movement: 4, reqEnergy: 0 },
			remainingMove: 0,
			size: 3,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: true, require: () => true, costs: { energy: 25 } },
				{ used: true, require: () => true, costs: { energy: 20 } },
				{ used: false, require: () => true, costs: { energy: 30 } },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: gumble,
			players: [{ id: 0, color: 'blue', plasma: 30 }],
			creatures: [gumble],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: true, id: gumble.id, hexes: [] },
				allhexes: [],
				hexes: [[]],
			},
		} as unknown as Game;
		const ultimateButton = document.createElement('button');
		ultimateButton.className = 'ability slideIn';
		ultimateButton.setAttribute('ability', '3');
		document.body.append(ultimateButton);
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 2);
		tutorial.start();

		expect(
			(
				tutorial as unknown as {
					isAbilityUsable: (abilityIndex: number) => boolean;
				}
			).isAbilityUsable(3),
		).toBe(false);
		expect((tutorial as unknown as { currentStepKind: string }).currentStepKind).toBe('skip');
	});

	test('refreshes viable Impaler abilities after movement', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		let chainTargetViable = false;
		const impaler = {
			id: 9,
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{
					used: false,
					require: () => chainTargetViable,
					trigger: 'onQuery',
					title: 'Chain Lightning',
				},
			],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: impaler,
			players: [{ color: 'blue' }],
			creatures: [impaler],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 9, hexes: [moveHex] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			checkAbilities: jest.fn(),
			isAbilityBlocked: jest.fn(() => true),
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		impaler.remainingMove = 0;
		impaler.x = 4;
		impaler.y = 2;
		impaler.hexagons = [{ x: 4, y: 2, displayPos: { x: 400, y: 200 } } as Hex];
		chainTargetViable = true;
		listeners.get('movementComplete')?.({ creature: impaler });

		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability.',
		);
		expect(
			(
				tutorial as unknown as {
					activeGeneralAbilityIndex: number;
				}
			).activeGeneralAbilityIndex,
		).toBe(3);
		expect(ui.checkAbilities).not.toHaveBeenCalled();
		expect(
			(
				tutorial as unknown as {
					generalReplanTimer: number | null;
				}
			).generalReplanTimer,
		).not.toBeUndefined();
	});

	test('goes straight to Skip when Impaler has no usable ability after moving', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const impaler = {
			id: 9,
			isDarkPriest: () => false,
			team: 0,
			player: { id: 0 },
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: impaler,
			players: [{ color: 'blue' }],
			creatures: [impaler],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 9, hexes: [moveHex] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
			isAbilityBlocked: jest.fn(() => true),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here',
		);
		impaler.remainingMove = 0;
		(
			tutorial as unknown as {
				onMovementComplete: (payload: { creature: Creature }) => void;
			}
		).onMovementComplete({ creature: impaler });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);
	});

	test('suggests a unit unused across every 2v2 player', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			isDarkPriest: () => true,
			player: { id: 0 },
			id: 1,
		} as unknown as Creature;
		const players = [
			{
				id: 0,
				color: 'blue',
				plasma: 30,
				creatures: [{ type: 'A1' }],
				availableCreatures: ['A1', 'A2', 'G3', 'A4', 'P6'],
			},
			{
				id: 1,
				color: 'red',
				plasma: 30,
				creatures: [{ type: 'A2' }],
				availableCreatures: ['A1', 'A2', 'G3', 'A4', 'P6'],
			},
			{
				id: 2,
				color: 'blue',
				plasma: 30,
				creatures: [{ type: 'G3' }],
				availableCreatures: ['A1', 'A2', 'G3', 'A4', 'P6'],
			},
			{
				id: 3,
				color: 'red',
				plasma: 30,
				creatures: [{ type: 'P6' }],
				availableCreatures: ['A1', 'A2', 'G3', 'A4', 'P6'],
			},
		];
		const game = {
			activeCreature: priest,
			players,
			creatures: [{ type: 'A1' }, { type: 'A2' }, { type: 'G3' }, { type: 'P6' }],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				['A1', 'A2', 'G3', 'A4', 'P6'].includes(type) ? { playable: true, size: 1 } : undefined,
			),
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		for (const type of ['A1', 'A2', 'G3', 'A4', 'P6']) {
			const unit = document.createElement('button');
			unit.className = 'vignette';
			unit.setAttribute('creature', type);
			unit.getBoundingClientRect = () =>
				({ left: 180, top: 100, right: 220, bottom: 140, width: 40, height: 40 } as DOMRect);
			grid.append(unit);
		}
		document.body.append(fullscreenButton, grid);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			selectedPlayer: 0,
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const target = (
			tutorial as unknown as {
				getAvailableUnitTarget: () => HTMLElement | null;
			}
		).getAvailableUnitTarget();
		expect(target?.getAttribute('creature')).toBe('A4');
	});

	test('does not guide movement or abilities that are unavailable', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const channels = { on: jest.fn(), off: jest.fn() };
		const activeUnit = {
			isDarkPriest: () => false,
			player: { id: 0 },
			stats: { moveable: false },
			remainingMove: 0,
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: true, require: () => true },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: activeUnit,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const skip = document.createElement('button');
		skip.id = 'skip';
		document.body.append(fullscreenButton, skip);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			isAbilityBlocked: jest.fn(() => true),
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);
		expect(document.querySelector('.tutorial-highlight')?.getAttribute('style')).not.toContain(
			'none',
		);
	});

	test('guides a non-Dark-Priest unit through movement, ability use, and skipping', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const activeUnit = {
			isDarkPriest: () => false,
			player: { id: 0 },
			id: 2,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0 }],
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true },
				{ used: false, require: () => true },
				{ used: false, require: () => true },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: activeUnit,
			players: [{ color: 'blue' }],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: 2,
					hexes: [
						{
							x: 2,
							y: 2,
							displayPos: { x: 200, y: 200 },
							hitBox: {
								getBounds: () => ({ x: 190, y: 190, width: 20, height: 20 }),
							},
						},
					],
				},
				hexes: [],
				getMovementRange: () => [
					{
						x: 2,
						y: 2,
						displayPos: { x: 200, y: 200 },
						hitBox: {
							getBounds: () => ({ x: 190, y: 190, width: 20, height: 20 }),
						},
					},
				],
				getFlyingRange: () => [],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '1');
		const skip = document.createElement('button');
		skip.id = 'skip';
		document.body.append(fullscreenButton, ability, skip);

		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit over here',
		);

		listeners.get('movementComplete')?.({ creature: activeUnit });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability',
		);

		ui.selectedAbility = 1;
		ability.click();
		await Promise.resolve();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm ability on this target',
		);

		listeners.get('abilityend')?.({ creature: activeUnit });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability',
		);

		ui.selectedAbility = 2;
		ability.setAttribute('ability', '2');
		if (game.grid?.lastQueryOpt) {
			(game.grid.lastQueryOpt as unknown as { hexes: unknown[] }).hexes = [];
		}
		ability.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		await Promise.resolve();
		listeners.get('abilityend')?.({ creature: activeUnit });
		expect(
			(tutorial as unknown as { activeGeneralAbilityIndex: number }).activeGeneralAbilityIndex,
		).toBe(3);
		expect(
			(tutorial as unknown as { generalAbilityIndices: number[] }).generalAbilityIndices,
		).toEqual([3]);

		ui.selectedAbility = 3;
		ability.setAttribute('ability', '3');
		ability.click();
		await Promise.resolve();
		listeners.get('abilityend')?.({ creature: activeUnit });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);

		const nextUnit = {
			isDarkPriest: () => false,
			player: { id: 1 },
		} as unknown as Creature;
		game.activeCreature = nextUnit;
		listeners.get('activate')?.({ creature: nextUnit });
		expect(document.body.classList.contains('tutorial-active')).toBe(false);
	});

	test('keeps the tutorial on the current round pass across multiple units', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: false, movement: 0 },
			remainingMove: 0,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0 }],
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			turn: 1,
			players: [
				{
					id: 0,
					color: 'blue',
					plasma: 30,
					creatures: [],
					availableCreatures: ['A1', 'A2'],
				},
			],
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'A1' || type === 'A2' ? { playable: true, size: 1 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [] },
				hexes: [[]],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);

		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(1);
		tutorial.toggle();
		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(1);

		(tutorial as unknown as { complete: () => void }).complete();
		expect((tutorial as unknown as { enabledPlayerIds: Set<number> }).enabledPlayerIds.has(0)).toBe(
			true,
		);
		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(1);

		game.turn = 2;
		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(2);
		(tutorial as unknown as { complete: () => void }).complete();
		expect((tutorial as unknown as { enabledPlayerIds: Set<number> }).enabledPlayerIds.has(0)).toBe(
			true,
		);
		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(2);

		game.turn = 3;
		tutorial.start();
		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(3);
		(tutorial as unknown as { complete: () => void }).complete();
		expect((tutorial as unknown as { enabledPlayerIds: Set<number> }).enabledPlayerIds.has(0)).toBe(
			true,
		);
	});

	test('moves Infernal with mouse in Round 2 and uses area wording', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const infernal = {
			id: 4,
			type: 'L2',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 2 },
			remainingMove: 2,
			size: 3,
			x: 2,
			y: 2,
			movementType: () => 'walking',
			hexagons: [
				{ x: 2, y: 2, displayPos: { x: 200, y: 200 } },
				{ x: 1, y: 2, displayPos: { x: 150, y: 200 } },
				{ x: 0, y: 2, displayPos: { x: 100, y: 200 } },
			],
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true },
				{ used: false, require: () => true },
				{ used: false, require: () => true },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: infernal,
			turn: 2,
			players: [
				{ id: 0, color: 'red', plasma: 30, creatures: [infernal], availableCreatures: ['L2'] },
			],
			creatures: [infernal],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'L2' ? { playable: true, size: 3 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 4, hexes: [moveHex] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move unit within this area.',
		);
		expect(
			(
				tutorial as unknown as {
					isTutorialBoardConfirmAllowed: (hex: Hex) => boolean;
				}
			).isTutorialBoardConfirmAllowed(moveHex),
		).toBe(true);
	});

	test('keeps the Skip step after the second Dark Priest materialization', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: true, require: () => false },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 2,
			y: 2,
			reachable: true,
			displayPos: { x: 200, y: 200 },
			hitBox: { getBounds: () => ({ x: 190, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: priest,
			turn: 2,
			players: [{ id: 0, color: 'red', plasma: 30, creatures: [], availableCreatures: ['A2'] }],
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'A2' ? { playable: true, size: 1 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [moveHex] },
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		(tutorial as unknown as { stepIndex: number }).stepIndex = 0;
		(tutorial as unknown as { movementPending: boolean }).movementPending = true;
		priest.x = 2;
		priest.y = 2;
		priest.hexagons = [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } } as Hex];
		(
			tutorial as unknown as {
				onMovementComplete: (payload: { creature: Creature }) => void;
			}
		).onMovementComplete({ creature: priest });

		expect(document.body.classList.contains('tutorial-active')).toBe(true);
		expect(
			(tutorial as unknown as { getCurrentSteps: () => Array<{ kind?: string }> })
				.getCurrentSteps()
				.map((step) => step.kind),
		).toContain('skip');
	});

	test('keeps the Skip step after third-pass Dark Priest materialization', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
				{ used: false, require: () => true },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			turn: 3,
			players: [{ id: 0, color: 'red', plasma: 30, creatures: [], availableCreatures: ['A2'] }],
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'A2' ? { playable: true, size: 1 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [] },
				allhexes: [],
				hexes: [[]],
				getMovementRange: () => [],
				getFlyingRange: () => [],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 2);
		tutorial.start();

		const placeIndex = (tutorial as unknown as { getCurrentSteps: () => Array<{ kind?: string }> })
			.getCurrentSteps()
			.findIndex((step) => step.kind === 'place');
		(tutorial as unknown as { stepIndex: number }).stepIndex = placeIndex;
		tutorial['renderStep']();

		const summonActivation = {
			id: 2,
			isDarkPriest: () => false,
			player: { id: 0 },
		} as unknown as Creature;
		(
			tutorial as unknown as {
				onActivate: (payload: { creature: Creature }) => void;
			}
		).onActivate({ creature: summonActivation });
		expect((tutorial as unknown as { isActive: boolean }).isActive).toBe(true);

		(
			tutorial as unknown as {
				schedulePlacementAdvance: () => void;
			}
		).schedulePlacementAdvance();
		await new Promise((resolve) => window.setTimeout(resolve, 80));

		expect(
			(
				tutorial as unknown as { getCurrentSteps: () => Array<{ kind?: string }> }
			).getCurrentSteps()[(tutorial as unknown as { stepIndex: number }).stepIndex]?.kind,
		).toBe('skip');
	});

	test('allows second-pass unit switching and relaxes materialization board ranges', async () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
		} as unknown as Creature;
		const moveHex = {
			x: 2,
			y: 4,
			reachable: false,
			displayPos: { x: 225, y: 263 },
			hitBox: { getBounds: () => ({ x: 215, y: 253, width: 20, height: 20 }) },
		} as unknown as Hex;
		const outsideMoveHex = {
			x: 8,
			y: 8,
			reachable: false,
			displayPos: { x: 800, y: 800 },
			hitBox: { getBounds: () => ({ x: 790, y: 790, width: 20, height: 20 }) },
		} as unknown as Hex;
		const placeHex = {
			x: 3,
			y: 4,
			reachable: true,
			displayPos: { x: 300, y: 263 },
			hitBox: { getBounds: () => ({ x: 290, y: 253, width: 20, height: 20 }) },
		} as unknown as Hex;
		const outsidePlaceHex = {
			x: 9,
			y: 9,
			reachable: true,
			displayPos: { x: 900, y: 900 },
			hitBox: { getBounds: () => ({ x: 890, y: 890, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: priest,
			turn: 2,
			players: [
				{
					id: 0,
					color: 'blue',
					plasma: 30,
					creatures: [],
					availableCreatures: ['A1', 'A2'],
				},
			],
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'A1' || type === 'A2' ? { playable: true, size: 1 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [placeHex] },
				hexes: [[placeHex, outsidePlaceHex]],
				allhexes: [moveHex, outsideMoveHex, placeHex, outsidePlaceHex],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		for (const type of ['A1', 'A2']) {
			const unit = document.createElement('button');
			unit.className = 'vignette';
			unit.setAttribute('creature', type);
			unit.getBoundingClientRect = () =>
				({ left: 80, top: 100, right: 120, bottom: 140, width: 40, height: 40 } as DOMRect);
			grid.append(unit);
		}
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 } as DOMRect);
		combatwrapper.append(canvas);
		const cardA = document.createElement('button');
		cardA.className = 'sideA';
		cardA.getBoundingClientRect = () =>
			({ left: 500, top: 220, right: 900, bottom: 740, width: 400, height: 520 } as DOMRect);
		document.body.append(fullscreenButton, grid, combatwrapper);
		const card = document.createElement('div');
		card.id = 'card';
		card.append(cardA);
		document.body.append(card);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: 'A1',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(2);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move the unit within this area.',
		);
		expect(
			(
				tutorial as unknown as { getCurrentSteps: () => Array<{ kind?: string; text: string }> }
			).getCurrentSteps(),
		).toHaveLength(6);
		expect(
			(
				tutorial as unknown as { isTutorialBoardConfirmAllowed: (hex: Hex) => boolean }
			).isTutorialBoardConfirmAllowed(moveHex),
		).toBe(true);
		expect(moveHex.reachable).toBe(true);
		expect(
			(
				tutorial as unknown as { isTutorialBoardConfirmAllowed: (hex: Hex) => boolean }
			).isTutorialBoardConfirmAllowed(outsideMoveHex),
		).toBe(false);

		const pointerMove = new MouseEvent('pointermove', {
			clientX: 225,
			clientY: 263,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(pointerMove);
		expect(pointerMove.defaultPrevented).toBe(false);
		const mouseDown = new MouseEvent('mousedown', {
			clientX: 225,
			clientY: 263,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(mouseDown);
		expect(mouseDown.defaultPrevented).toBe(false);

		(tutorial as unknown as { stepIndex: number }).stepIndex = 2;
		tutorial['renderStep']();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Pick a unit from the grid or card.',
		);
		cardA.click();
		await Promise.resolve();
		expect(ui.selectedCreature).toBe('A2');
		expect((tutorial as unknown as { stepIndex: number }).stepIndex).toBe(3);

		(tutorial as unknown as { stepIndex: number }).stepIndex = 4;
		tutorial['renderStep']();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'[5/6] Place the new unit in the area.',
		);
		expect(
			(
				tutorial as unknown as { isTutorialBoardConfirmAllowed: (hex: Hex) => boolean }
			).isTutorialBoardConfirmAllowed(placeHex),
		).toBe(true);
		(tutorial as unknown as { stepIndex: number }).stepIndex = 5;
		tutorial['renderStep']();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'[6/6] End turn with Skip Turn button.',
		);
	});

	test('uses simultaneous move and ability objectives on the third pass', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const activeUnit = {
			id: 2,
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			movementType: () => 'walking',
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true, trigger: 'onQuery' },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 1,
			y: 1,
			reachable: true,
			displayPos: { x: 100, y: 100 },
			hitBox: { getBounds: () => ({ x: 90, y: 90, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: activeUnit,
			turn: 3,
			players: [{ id: 0, color: 'blue' }],
			creatures: [activeUnit],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: false, id: 2, hexes: [] },
				hexes: [[moveHex]],
				allhexes: [moveHex],
				getMovementRange: () => [moveHex],
				getFlyingRange: () => [moveHex],
			},
		} as unknown as Game;
		const ability = document.createElement('button');
		ability.className = 'ability';
		ability.setAttribute('ability', '1');
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton, ability);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 2);
		tutorial.start();

		expect((tutorial as unknown as { tutorialDifficulty: number }).tutorialDifficulty).toBe(3);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Move unit within this area.',
		);
		const parallelStep = (
			tutorial as unknown as {
				getCurrentSteps: () => Array<{ kind?: string; text: string }>;
			}
		)
			.getCurrentSteps()
			.find((step) => step.kind === 'parallel');
		expect(parallelStep).toBeDefined();
		if (parallelStep) {
			expect(
				(
					tutorial as unknown as {
						getTutorialHex: (step: { kind?: string; text: string }) => Hex | null;
					}
				).getTutorialHex(parallelStep),
			).toBe(moveHex);
		}

		activeUnit.x = 1;
		activeUnit.y = 1;
		activeUnit.hexagons = [{ x: 1, y: 1, displayPos: { x: 100, y: 100 } } as Hex];
		listeners.get('movementComplete')?.({ creature: activeUnit });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability.',
		);

		ui.selectedAbility = 1;
		listeners.get('abilityend')?.({ creature: activeUnit });
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'End turn with Skip Turn button.',
		);
	});

	test('replans Bounty Hunter without rerunning movement or ability requirements', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		const abilityRequirements = [1, 2, 3].map(() => jest.fn(() => true));
		const bounty = {
			id: 4,
			type: 'A2',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 2 },
			remainingMove: 2,
			size: 1,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: abilityRequirements[0], trigger: 'onQuery' },
				{ used: false, require: abilityRequirements[1], trigger: 'onQuery' },
				{ used: false, require: abilityRequirements[2], trigger: 'onQuery' },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const getMovementRange = jest.fn(() => [moveHex]);
		const game = {
			activeCreature: bounty,
			players: [{ id: 0, color: 'blue' }],
			creatures: [bounty],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: bounty.id,
					args: { creature: bounty },
					hexes: [moveHex],
				},
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange,
				getFlyingRange: jest.fn(() => [moveHex]),
			},
		} as unknown as Game;
		const abilityButtons = [1, 2, 3].map((index) => {
			const button = document.createElement('button');
			button.className = index === 1 ? 'ability slideIn' : 'ability disabled';
			button.setAttribute('ability', String(index));
			return button;
		});
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton, ...abilityButtons);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
			checkAbilities: jest.fn(),
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		expect(getMovementRange).not.toHaveBeenCalled();
		abilityRequirements.forEach((requirement) => expect(requirement).not.toHaveBeenCalled());

		bounty.remainingMove = 0;
		bounty.x = 4;
		bounty.y = 2;
		bounty.hexagons = [moveHex];
		listeners.get('movementComplete')?.({ creature: bounty });

		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability.',
		);
		expect(getMovementRange).not.toHaveBeenCalled();
		expect(ui.checkAbilities).not.toHaveBeenCalled();
		abilityRequirements.forEach((requirement) => expect(requirement).not.toHaveBeenCalled());

		const getMovementCandidates = jest.spyOn(
			tutorial as unknown as {
				getMovementCandidates: (diagonalOnly?: boolean) => Hex[];
			},
			'getMovementCandidates',
		);
		for (let index = 0; index < 100; index++) {
			(
				tutorial as unknown as {
					isMovementCandidate: (hex: Hex) => boolean;
				}
			).isMovementCandidate(moveHex);
		}
		expect(getMovementCandidates).not.toHaveBeenCalled();
	});

	test('continues from Uncle Fungus Frogger Jump to a newly available attack', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const listeners = new Map<string, (payload: { creature: Creature }) => void>();
		const channels = {
			on: (event: string, handler: (payload: { creature: Creature }) => void) => {
				listeners.set(event, handler);
			},
			off: (event: string) => {
				listeners.delete(event);
			},
		};
		let attackUsable = false;
		const jumpHex = {
			x: 4,
			y: 2,
			reachable: true,
			displayPos: { x: 400, y: 200 },
			hitBox: { getBounds: () => ({ x: 390, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const uncle = {
			id: 7,
			type: 'G3',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 2,
			x: 2,
			y: 2,
			hexagons: [{ x: 2, y: 2, displayPos: { x: 200, y: 200 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => false },
				{ used: false, require: () => attackUsable, trigger: 'onQuery', title: 'Supper Chomp' },
				{
					used: false,
					require: () => true,
					trigger: 'onQuery',
					isMovementAbility: true,
					title: 'Frogger Jump',
					isUpgraded: () => false,
					_getHexRange: () => [jumpHex],
				},
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const game = {
			activeCreature: uncle,
			players: [{ id: 0, color: 'blue' }],
			creatures: [uncle],
			channels: { creature: channels },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: uncle.id,
					args: { creature: uncle },
					hexes: [jumpHex],
				},
				allhexes: [jumpHex],
				hexes: [[jumpHex]],
				getMovementRange: jest.fn(() => [jumpHex]),
				getFlyingRange: jest.fn(() => [jumpHex]),
			},
		} as unknown as Game;
		const ability = document.createElement('button');
		ability.className = 'ability slideIn';
		ability.setAttribute('ability', '2');
		const fullscreenButton = document.createElement('button');
		document.body.append(fullscreenButton, ability);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 1);
		tutorial.start();

		uncle.remainingMove = 0;
		uncle.x = 4;
		uncle.y = 2;
		uncle.hexagons = [jumpHex];
		listeners.get('movementComplete')?.({ creature: uncle });
		expect(
			(tutorial as unknown as { activeGeneralAbilityIndex: number }).activeGeneralAbilityIndex,
		).toBe(2);

		ui.selectedAbility = 2;
		ability.click();
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Confirm ability on this target.',
		);

		uncle.abilities[2].used = true;
		attackUsable = true;
		listeners.get('movementComplete')?.({ creature: uncle });
		expect(
			(tutorial as unknown as { activeGeneralAbilityIndex: number }).activeGeneralAbilityIndex,
		).toBe(1);
		expect(document.querySelector('.tutorial-label')?.textContent).toContain(
			'Use this available ability.',
		);
		expect((tutorial as unknown as { currentStepKind: string }).currentStepKind).toBe('ability');
	});

	test('allows third-pass Dark Priest movement clicks through to the board', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			movementType: () => 'walking',
		} as unknown as Creature;
		const moveHex = {
			x: 2,
			y: 2,
			reachable: true,
			displayPos: { x: 200, y: 200 },
			hitBox: { getBounds: () => ({ x: 190, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: priest,
			players: [{ id: 0, color: 'blue' }],
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: priest.id,
					args: { creature: priest },
					hexes: [moveHex],
				},
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: jest.fn(() => [moveHex]),
				getFlyingRange: jest.fn(() => [moveHex]),
			},
		} as unknown as Game;
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 } as DOMRect);
		combatwrapper.append(canvas);
		const printer = document.createElement('button');
		printer.className = 'ability slideIn';
		printer.setAttribute('ability', '3');
		document.body.append(combatwrapper, printer);
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 2);
		tutorial.start();

		const confirmHex = jest.fn();
		(game.grid as unknown as { selectedHex?: Hex; confirmHex: () => void }).confirmHex = confirmHex;
		const pointerDown = new MouseEvent('mousedown', {
			clientX: 200,
			clientY: 200,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(pointerDown);
		expect(pointerDown.defaultPrevented).toBe(false);
		expect((game.grid as unknown as { selectedHex?: Hex }).selectedHex).toBe(moveHex);
		expect(confirmHex).not.toHaveBeenCalled();

		const click = new MouseEvent('click', {
			clientX: 200,
			clientY: 200,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(click);
		expect(click.defaultPrevented).toBe(false);
		expect(confirmHex).toHaveBeenCalledTimes(1);
	});

	test('accepts third-pass movement clicks during a parallel objective', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const bounty = {
			id: 4,
			type: 'A2',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 2 },
			remainingMove: 2,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true, trigger: 'onQuery' },
				{ used: false, require: () => false },
				{ used: false, require: () => false },
			],
		} as unknown as Creature;
		const moveHex = {
			x: 2,
			y: 2,
			reachable: true,
			displayPos: { x: 200, y: 200 },
			hitBox: { getBounds: () => ({ x: 190, y: 190, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: bounty,
			players: [{ id: 0, color: 'orange' }],
			creatures: [bounty],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: {
					targeting: false,
					id: bounty.id,
					args: { creature: bounty },
					hexes: [moveHex],
				},
				allhexes: [moveHex],
				hexes: [[moveHex]],
				getMovementRange: jest.fn(() => [moveHex]),
				getFlyingRange: jest.fn(() => [moveHex]),
			},
		} as unknown as Game;
		const combatwrapper = document.createElement('div');
		combatwrapper.id = 'combatwrapper';
		const canvas = document.createElement('canvas');
		canvas.width = 1000;
		canvas.height = 700;
		canvas.getBoundingClientRect = () =>
			({ left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 } as DOMRect);
		combatwrapper.append(canvas);
		const ability = document.createElement('button');
		ability.className = 'ability slideIn';
		ability.setAttribute('ability', '1');
		document.body.append(combatwrapper, ability);
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		(
			tutorial as unknown as {
				tutorialUsageByPlayer: Map<number, number>;
			}
		).tutorialUsageByPlayer.set(0, 2);
		tutorial.start();
		expect((tutorial as unknown as { currentStepKind: string }).currentStepKind).toBe('parallel');

		const selectHexRight = jest.fn();
		(game.grid as unknown as { selectHexRight: () => void }).selectHexRight = selectHexRight;
		const hotkeys = new Hotkeys(ui);
		hotkeys.pressArrowRight();
		expect(selectHexRight).toHaveBeenCalledTimes(1);

		const confirmHex = jest.fn();
		(game.grid as unknown as { selectedHex?: Hex; confirmHex: () => void }).confirmHex = confirmHex;
		const pointerDown = new MouseEvent('mousedown', {
			clientX: 200,
			clientY: 200,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(pointerDown);
		expect(pointerDown.defaultPrevented).toBe(false);
		expect(confirmHex).not.toHaveBeenCalled();

		const click = new MouseEvent('click', {
			clientX: 200,
			clientY: 200,
			bubbles: true,
			cancelable: true,
		});
		canvas.dispatchEvent(click);
		expect(click.defaultPrevented).toBe(false);
		expect(confirmHex).toHaveBeenCalledTimes(1);
	});

	test('suggests Infernal in the avatar grid for a Dark Priest', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 7,
			hexagons: [{ x: 0, y: 7, displayPos: { x: 0, y: 700 } }],
		} as unknown as Creature;
		const players = [
			{ id: 0, color: 'red', creatures: [], plasma: 30, availableCreatures: ['A2', 'L2'] },
			{ id: 1, color: 'blue', creatures: [], plasma: 30, availableCreatures: ['A2', 'L2'] },
		];
		const game = {
			activeCreature: priest,
			turn: 1,
			players,
			creatures: [priest],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'L2'
					? { playable: true, size: 3 }
					: type === 'A2'
					? { playable: true, size: 1 }
					: undefined,
			),
		} as unknown as Game;
		const fullscreenButton = document.createElement('button');
		const grid = document.createElement('div');
		grid.id = 'creatureraster';
		for (const type of ['A2', 'L2']) {
			const unit = document.createElement('button');
			unit.className = 'vignette';
			unit.setAttribute('creature', type);
			unit.getBoundingClientRect = () =>
				({ left: 80, top: 100, right: 120, bottom: 140, width: 40, height: 40 } as DOMRect);
			grid.append(unit);
		}
		document.body.append(fullscreenButton, grid);
		const ui = {
			game,
			fullscreen: { button: fullscreenButton },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		expect(
			(
				tutorial as unknown as {
					getAvailableUnitTarget: () => HTMLElement | null;
				}
			)
				.getAvailableUnitTarget()
				?.getAttribute('creature'),
		).toBe('L2');
	});

	test('places Infernal close to enemies for any Dark Priest', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const priest = {
			id: 1,
			isDarkPriest: () => true,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			stats: { moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [
				{
					x: 0,
					y: 0,
					displayPos: { x: 0, y: 0 },
				},
			],
		} as unknown as Creature;
		const frontPlace = {
			x: 3,
			y: 0,
			reachable: true,
			displayPos: { x: 300, y: 0 },
			hitBox: { getBounds: () => ({ x: 290, y: 0, width: 20, height: 20 }) },
		} as unknown as Hex;
		const inlinePlace = {
			x: 7,
			y: 0,
			reachable: true,
			displayPos: { x: 700, y: 0 },
			hitBox: { getBounds: () => ({ x: 690, y: 0, width: 20, height: 20 }) },
		} as unknown as Hex;
		const enemy = {
			id: 2,
			type: 'G3',
			isDarkPriest: () => false,
			player: { id: 1 },
			team: 1,
			dead: false,
			temp: false,
			health: 100,
			stats: { health: 100, moveable: true, movement: 7 },
			x: 6,
			y: 0,
			hexagons: [{ x: 6, y: 0, displayPos: { x: 600, y: 0 } }],
		} as unknown as Creature;
		const game = {
			activeCreature: priest,
			turn: 1,
			players: [
				{ id: 0, color: 'blue' },
				{ id: 1, color: 'red' },
			],
			creatures: [priest, enemy],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			retrieveCreatureStats: jest.fn((type: string) =>
				type === 'L2' ? { playable: true, size: 3 } : undefined,
			),
			grid: {
				lastQueryOpt: { targeting: false, id: 1, hexes: [inlinePlace, frontPlace] },
				hexes: [[inlinePlace, frontPlace]],
				getMovementRange: () => [],
				getFlyingRange: () => [],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: -1,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		const placeStep = {
			text: 'Place the new unit over here.',
			target: () => null,
			hexTarget: 'furthest' as const,
			kind: 'place' as const,
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof placeStep) => Hex | null;
				}
			).getTutorialHex(placeStep),
		).toBe(inlinePlace);
	});

	test('targets the first hexagon for Sword Slitter on a multihex enemy', () => {
		Object.defineProperty(window, 'requestAnimationFrame', {
			configurable: true,
			value: jest.fn(() => 1),
		});
		Object.defineProperty(window, 'cancelAnimationFrame', {
			configurable: true,
			value: jest.fn(),
		});
		restoreAnimationFrame = () => {
			delete (window as Partial<Window>).requestAnimationFrame;
			delete (window as Partial<Window>).cancelAnimationFrame;
		};

		const bountyHunter = {
			id: 1,
			type: 'A2',
			isDarkPriest: () => false,
			player: { id: 0 },
			team: 0,
			dead: false,
			temp: false,
			health: 100,
			stats: { health: 100, moveable: true, movement: 7 },
			remainingMove: 7,
			size: 1,
			x: 0,
			y: 0,
			hexagons: [{ x: 0, y: 0, displayPos: { x: 0, y: 0 } }],
			movementType: () => 'walking',
			abilities: [
				{ used: false, require: () => true },
				{ used: false, require: () => true, title: 'Sword Slitter', damages: { slash: 15 } },
				{ used: false, require: () => true },
				{ used: false, require: () => true },
			],
		} as unknown as Creature;
		const uncle = {
			id: 2,
			type: 'G3',
			isDarkPriest: () => false,
			player: { id: 1 },
			team: 1,
			dead: false,
			temp: false,
			health: 113,
			stats: { health: 113 },
			size: 2,
			x: 4,
			y: 0,
			hexagons: [
				{ x: 4, y: 0, displayPos: { x: 400, y: 0 } },
				{ x: 3, y: 0, displayPos: { x: 300, y: 0 } },
			],
		} as unknown as Creature;
		const secondHex = {
			x: 3,
			y: 0,
			reachable: true,
			creature: uncle,
			displayPos: { x: 300, y: 0 },
			hitBox: { getBounds: () => ({ x: 290, y: 0, width: 20, height: 20 }) },
		} as unknown as Hex;
		const firstHex = {
			x: 4,
			y: 0,
			reachable: true,
			creature: uncle,
			displayPos: { x: 400, y: 0 },
			hitBox: { getBounds: () => ({ x: 390, y: 0, width: 20, height: 20 }) },
		} as unknown as Hex;
		const game = {
			activeCreature: bountyHunter,
			turn: 1,
			players: [
				{ id: 0, color: 'blue' },
				{ id: 1, color: 'orange' },
			],
			creatures: [bountyHunter, uncle],
			channels: { creature: { on: jest.fn(), off: jest.fn() } },
			freezedInput: false,
			grid: {
				lastQueryOpt: { targeting: true, id: 1, hexes: [secondHex, firstHex] },
				hexes: [[secondHex, firstHex]],
				getMovementRange: () => [],
				getFlyingRange: () => [],
			},
		} as unknown as Game;
		const ui = {
			game,
			fullscreen: { button: document.createElement('button') },
			selectedAbility: 2,
			selectedCreature: '--',
		} as unknown as UI;
		tutorial = new Tutorial(ui);
		tutorial.start();

		(tutorial as unknown as { activeGeneralAbilityIndex: number }).activeGeneralAbilityIndex = 2;
		const targetStep = {
			text: 'Confirm ability on this target.',
			target: () => null,
			hexTarget: 'furthest' as const,
			kind: 'target' as const,
		};
		expect(
			(
				tutorial as unknown as {
					getTutorialHex: (step: typeof targetStep) => Hex | null;
				}
			).getTutorialHex(targetStep),
		).toBe(firstHex);
	});
});
