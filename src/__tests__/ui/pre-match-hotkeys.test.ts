/* global KeyboardEventInit */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import $j from 'jquery';
import { createPreMatchHotkeys } from '../../ui/pre-match-hotkeys';

describe('pre-match hotkeys', () => {
	let hotkeys: ReturnType<typeof createPreMatchHotkeys>;

	beforeEach(() => {
		document.body.innerHTML = readFileSync(
			join(process.cwd(), 'src/templates/pre-match.html'),
			'utf8',
		);
		hotkeys = createPreMatchHotkeys();
	});

	afterEach(() => {
		document.body.classList.remove('companion-overlay-open');
		document.body.innerHTML = '';
	});

	function key(code: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
		const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
		target.dispatchEvent(event);
		hotkeys.handleKeydown(event);
		return event;
	}

	function find<T extends Element>(selector: string): T {
		const element = document.querySelector<T>(selector);
		if (!element) throw new Error(`Missing test element: ${selector}`);
		return element;
	}

	test.each([
		['KeyM', 'mode'],
		['KeyP', 'plasmaPoints'],
		['KeyS', 'abilityUpgrades'],
		['KeyT', 'turnTime'],
		['KeyD', 'idleDemo'],
		['KeyU', 'activeUnits'],
		['KeyL', 'loot'],
		['KeyC', 'timePool'],
	])('%s cycles %s and notifies the form', (code, name) => {
		const select = find<HTMLSelectElement>(`select[name="${name}"]`);
		if (name === 'mode') select.options[2].disabled = false;
		const enabled = Array.from(select.options).filter((option) => !option.disabled);
		const next =
			enabled[(enabled.findIndex((option) => option.value === select.value) + 1) % enabled.length];
		const changed = jest.fn();
		$j(select).on('change', changed);

		expect(key(code).defaultPrevented).toBe(true);
		expect(select.value).toBe(next.value);
		expect(changed).toHaveBeenCalledTimes(1);
	});

	test('wraps and skips disabled options, and respects a disabled setting', () => {
		const select = find<HTMLSelectElement>('select[name="activeUnits"]');
		select.value = '1';
		select.options[0].disabled = true;
		key('KeyU');
		expect(select.value).toBe('6');

		select.disabled = true;
		key('KeyU');
		expect(select.value).toBe('6');
	});

	test('ignores repeats, modified keys, editing, and the companion view', () => {
		const select = find<HTMLSelectElement>('select[name="idleDemo"]');
		const input = find<HTMLInputElement>('#lobbyCode');
		key('KeyD', { repeat: true });
		key('KeyD', { ctrlKey: true });
		key('KeyD', { shiftKey: true });
		key('KeyD', {}, input);
		key('KeyD', {}, select);
		document.body.classList.add('companion-overlay-open');
		key('KeyD');
		expect(select.value).toBe('1');
	});

	test('opens with / or ?, blocks menu actions, and closes with Escape or the button', () => {
		const modal = find<HTMLElement>('#prematch-hotkeys');
		const select = find<HTMLSelectElement>('select[name="idleDemo"]');
		key('Slash', { key: '/' });
		expect(hotkeys.isOpen()).toBe(true);
		expect(modal.getAttribute('aria-hidden')).toBe('false');
		expect(key('KeyD').defaultPrevented).toBe(true);
		expect(key('Space').defaultPrevented).toBe(true);
		expect(select.value).toBe('1');
		expect(key('Tab').defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(modal.querySelector('.close-button'));
		key('Escape');
		expect(hotkeys.isOpen()).toBe(false);

		key('Slash', { key: '?', shiftKey: true });
		expect(hotkeys.isOpen()).toBe(true);
		find<HTMLButtonElement>('#prematch-hotkeys .close-button').click();
		expect(hotkeys.isOpen()).toBe(false);
		key('Slash', { key: '/' });
		expect(hotkeys.isOpen()).toBe(true);
		key('Slash', { key: '/' });
		expect(hotkeys.isOpen()).toBe(false);
	});

	test('keeps the close button keyboard-operable and preserves browser shortcuts', () => {
		key('Slash', { key: '/' });
		const closeButton = find<HTMLButtonElement>('#prematch-hotkeys .close-button');
		expect(key('Enter', {}, closeButton).defaultPrevented).toBe(false);
		expect(key('KeyR', { ctrlKey: true }, closeButton).defaultPrevented).toBe(false);
	});
});
