import { describe, expect, test } from '@jest/globals';
import { DEFAULT_PRE_MATCH_SCREEN, installPreMatchScreenSwitcher } from '../../ui/pre-match-screen';

function setup(
	screens = [DEFAULT_PRE_MATCH_SCREEN, 'Battle One', 'Battle Two'],
	storage: Pick<Storage, 'getItem' | 'setItem'> | null = null,
) {
	const background = document.createElement('div');
	const logo = document.createElement('div');
	background.append(logo);
	const switcher = installPreMatchScreenSwitcher({
		background,
		logos: [logo],
		screens,
		storage,
		resolveUrl: (screen) => `/assets/interface/screens/${screen}.jpg`,
	});

	return { background, logo, switcher };
}

describe('pre-match screen switcher', () => {
	test('uses Reaper as the default background', () => {
		const { background, switcher } = setup(['Battle One', DEFAULT_PRE_MATCH_SCREEN]);

		expect(switcher.currentScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
		expect(background.dataset.preMatchScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
		expect(background.style.backgroundImage).toContain(
			`/assets/interface/screens/${DEFAULT_PRE_MATCH_SCREEN}.jpg`,
		);
	});

	test('cycles to the next screen and wraps after the last one', () => {
		const { background, logo, switcher } = setup([
			'Battle Two',
			DEFAULT_PRE_MATCH_SCREEN,
			'Battle One',
		]);

		logo.click();
		expect(switcher.currentScreen).toBe('Battle Two');
		expect(background.dataset.preMatchScreen).toBe('Battle Two');

		logo.click();
		expect(switcher.currentScreen).toBe('Battle One');

		logo.click();
		expect(switcher.currentScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
	});

	test('restores and saves the selected screen', () => {
		const values = new Map([['ab:pre-match-screen', 'Battle Two']]);
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => values.set(key, value),
		};
		const { logo, switcher } = setup(
			[DEFAULT_PRE_MATCH_SCREEN, 'Battle One', 'Battle Two'],
			storage,
		);

		expect(switcher.currentScreen).toBe('Battle Two');

		logo.click();

		expect(switcher.currentScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
		expect(values.get('ab:pre-match-screen')).toBe(DEFAULT_PRE_MATCH_SCREEN);
	});

	test('plays the logo shout on right click only', () => {
		const logo = document.createElement('div');
		const background = document.createElement('div');
		background.append(logo);
		let shouts = 0;
		const switcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN],
			onLogoRightClick: () => shouts++,
			storage: null,
			resolveUrl: (screen) => screen,
		});

		logo.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
		expect(shouts).toBe(0);

		const event = new MouseEvent('mousedown', { button: 2, cancelable: true });
		logo.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(true);
		expect(shouts).toBe(1);

		switcher.destroy();
	});

	test('cycles with Ctrl+Space only while the shortcut is active', () => {
		const background = document.createElement('div');
		const logo = document.createElement('div');
		background.append(logo);
		let active = true;
		const switcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN, 'Battle One'],
			keyboardShortcutActive: () => active,
			storage: null,
			resolveUrl: (screen) => screen,
		});

		window.dispatchEvent(
			new KeyboardEvent('keydown', { code: 'Space', ctrlKey: true, cancelable: true }),
		);
		expect(switcher.currentScreen).toBe('Battle One');

		window.dispatchEvent(
			new KeyboardEvent('keydown', {
				code: 'Space',
				ctrlKey: true,
				shiftKey: true,
				cancelable: true,
			}),
		);
		expect(switcher.currentScreen).toBe('Battle One');

		active = false;
		window.dispatchEvent(
			new KeyboardEvent('keydown', { code: 'Space', ctrlKey: true, cancelable: true }),
		);
		expect(switcher.currentScreen).toBe('Battle One');

		switcher.destroy();
	});

	test('ignores key repeat for Ctrl+Space', () => {
		const background = document.createElement('div');
		const logo = document.createElement('div');
		background.append(logo);
		const repeatSwitcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN, 'Battle One'],
			keyboardShortcutActive: () => true,
			storage: null,
			resolveUrl: (screen) => screen,
		});

		window.dispatchEvent(
			new KeyboardEvent('keydown', {
				code: 'Space',
				ctrlKey: true,
				repeat: true,
				cancelable: true,
			}),
		);
		expect(repeatSwitcher.currentScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
		repeatSwitcher.destroy();
	});

	test('removes its logo listener when destroyed', () => {
		const { logo, switcher } = setup();
		switcher.destroy();

		logo.click();

		expect(switcher.currentScreen).toBe(DEFAULT_PRE_MATCH_SCREEN);
	});

	test('fades sibling UI while hovering the logo without hiding its ancestors', () => {
		const background = document.createElement('div');
		const setup = document.createElement('div');
		const logo = document.createElement('div');
		const controls = document.createElement('div');
		const loader = document.createElement('div');
		const badge = document.createElement('div');
		setup.append(logo, controls);
		background.append(loader, setup);

		const switcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN],
			additionalTargets: [badge],
			resolveUrl: (screen) => screen,
		});

		logo.dispatchEvent(new MouseEvent('mouseenter'));

		expect(controls.classList.contains('pre-match-preview-hidden')).toBe(true);
		expect(loader.classList.contains('pre-match-preview-hidden')).toBe(true);
		expect(badge.classList.contains('pre-match-preview-hidden')).toBe(true);
		expect(logo.classList.contains('pre-match-preview-hidden')).toBe(false);
		expect(setup.classList.contains('pre-match-preview-hidden')).toBe(false);

		logo.dispatchEvent(new MouseEvent('mouseleave'));

		expect(controls.classList.contains('pre-match-preview-hidden')).toBe(false);
		expect(loader.classList.contains('pre-match-preview-hidden')).toBe(false);
		expect(badge.classList.contains('pre-match-preview-hidden')).toBe(false);
		switcher.destroy();
	});

	test('fades sibling UI while holding Ctrl and restores on release', () => {
		const background = document.createElement('div');
		const setup = document.createElement('div');
		const logo = document.createElement('div');
		const controls = document.createElement('div');
		const loader = document.createElement('div');
		setup.append(logo, controls);
		background.append(loader, setup);

		const switcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN],
			keyboardShortcutActive: () => true,
			resolveUrl: (screen) => screen,
		});

		window.dispatchEvent(
			new KeyboardEvent('keydown', { code: 'ControlLeft', ctrlKey: true, cancelable: true }),
		);

		expect(controls.classList.contains('pre-match-preview-hidden')).toBe(true);
		expect(loader.classList.contains('pre-match-preview-hidden')).toBe(true);
		expect(logo.classList.contains('pre-match-preview-hidden')).toBe(false);

		window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ControlLeft', ctrlKey: false }));

		expect(controls.classList.contains('pre-match-preview-hidden')).toBe(false);
		expect(loader.classList.contains('pre-match-preview-hidden')).toBe(false);
		switcher.destroy();
	});

	test('Ctrl+Space still cycles screens', () => {
		const background = document.createElement('div');
		const logo = document.createElement('div');
		background.append(logo);
		const switcher = installPreMatchScreenSwitcher({
			background,
			logos: [logo],
			screens: [DEFAULT_PRE_MATCH_SCREEN, 'Battle One'],
			keyboardShortcutActive: () => true,
			storage: null,
			resolveUrl: (screen) => screen,
		});

		window.dispatchEvent(
			new KeyboardEvent('keydown', { code: 'Space', ctrlKey: true, cancelable: true }),
		);
		expect(switcher.currentScreen).toBe('Battle One');

		switcher.destroy();
	});

	test('requires Reaper so the default can never silently change', () => {
		const background = document.createElement('div');

		expect(() =>
			installPreMatchScreenSwitcher({
				background,
				logos: [],
				screens: ['Battle One'],
				resolveUrl: (screen) => screen,
			}),
		).toThrow('Missing default background "Reaper"');
	});
});
