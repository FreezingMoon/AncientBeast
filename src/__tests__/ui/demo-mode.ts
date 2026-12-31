import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type Game from '../../game';
import { installDemoMode } from '../../ui/demo-mode';

describe('demo mode fuse', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		document.body.innerHTML = `
			<div id="gameSetupContainer">
				<div id="start-btn">
					<input id="startButton" type="submit" value="START">
				</div>
				<div id="start">
					<button type="submit"></button>
				</div>
			</div>
		`;
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
		document.body.innerHTML = '';
	});

	const findElement = <T extends Element>(selector: string) => {
		const element = document.querySelector<T>(selector);
		if (!element) {
			throw new Error(`Missing test element: ${selector}`);
		}
		return element;
	};

	const giveLayout = (
		element: HTMLElement,
		offsetParent: HTMLElement | null,
		width: number,
		height: number,
		left = 0,
		top = 0,
	) => {
		Object.defineProperties(element, {
			offsetParent: { configurable: true, get: () => offsetParent },
			offsetWidth: { configurable: true, get: () => width },
			offsetHeight: { configurable: true, get: () => height },
			clientLeft: { configurable: true, get: () => 0 },
			clientTop: { configurable: true, get: () => 0 },
		});
		element.getBoundingClientRect = () =>
			({
				x: left,
				y: top,
				left,
				top,
				right: left + width,
				bottom: top + height,
				width,
				height,
				toJSON: () => undefined,
			} as DOMRect);
		element.getClientRects = () => [element.getBoundingClientRect()] as unknown as DOMRectList;
	};

	test('sweeps DEMO over START and keeps the mobile border fuse', () => {
		const setup = findElement<HTMLElement>('#gameSetupContainer');
		const desktopHolder = findElement<HTMLElement>('#start-btn');
		const desktopButton = findElement<HTMLElement>('#startButton');
		const framedHolder = findElement<HTMLElement>('#start');
		const framedButton = findElement<HTMLElement>('#start > button');

		giveLayout(setup, document.body, 600, 400);
		giveLayout(desktopHolder, setup, 300, 100, 150, 250);
		giveLayout(desktopButton, desktopHolder, 190, 74, 205, 263);
		desktopButton.style.fontFamily = 'Arial';
		desktopButton.style.fontSize = '22px';
		desktopButton.style.fontWeight = '700';
		desktopButton.style.fontStyle = 'normal';
		giveLayout(framedHolder, setup, 100, 100, 500, 150);
		giveLayout(framedButton, framedHolder, 100, 100, 500, 150);

		let idleDemoEnabled = true;
		const startDemo = jest.fn();
		const controller = installDemoMode(
			{
				multiplayer: false,
				lobby: null,
			} as unknown as Game,
			{
				startDemo,
				enabled: () => idleDemoEnabled,
				idleMs: 10,
				fuseMs: 26_000,
			},
		);

		jest.advanceTimersByTime(10);

		const desktopFuse = desktopButton.nextElementSibling as HTMLElement;
		const framedFuse = framedButton.nextElementSibling as SVGSVGElement;
		const startLabel = findElement<HTMLElement>('#start-btn .demo-fuse__label--start');
		const demoLabel = findElement<HTMLElement>('#start-btn .demo-fuse__label--demo');
		const fill = findElement<HTMLElement>('#start-btn .demo-fuse__fill');
		const baseArt = findElement<HTMLElement>('#start-btn .demo-fuse__art--base');
		const edgeTrack = findElement<HTMLElement>('#start-btn .demo-fuse__edge-track');
		const progressEdge = findElement<SVGSVGElement>('#start-btn .demo-fuse__edge');
		const framedRect = findElement<SVGRectElement>('#start .demo-fuse--outline rect');

		expect(desktopFuse.classList.contains('demo-fuse--progress')).toBe(true);
		expect(desktopFuse.tagName).toBe('SPAN');
		expect(desktopFuse.style.width).toBe('190px');
		expect(desktopFuse.style.height).toBe('74px');
		expect(startLabel.textContent).toBe('START');
		expect(demoLabel.textContent).toBe('DEMO');
		expect(startLabel.style.fontFamily).toBe('Arial');
		expect(startLabel.style.fontSize).toBe('22px');
		expect(startLabel.style.fontWeight).toBe('700');
		expect(demoLabel.style.fontFamily).toBe('Arial');
		expect(demoLabel.style.fontSize).toBe('22px');
		expect(baseArt.nextElementSibling).toBe(startLabel);
		expect(demoLabel.parentElement).toBe(fill);
		expect(progressEdge.parentElement).toBe(edgeTrack);
		expect(progressEdge.querySelectorAll('path')).toHaveLength(1);
		expect(progressEdge.querySelectorAll('animate')).toHaveLength(1);
		const lightningAnimation = progressEdge.querySelector('animate');
		expect(lightningAnimation?.getAttribute('repeatCount')).toBe('indefinite');
		expect(
			lightningAnimation
				?.getAttribute('values')
				?.split(';')
				.every((path) => path.startsWith('M 10 0 ') && path.endsWith('10 100')),
		).toBe(true);
		expect(progressEdge.getAttribute('viewBox')).toBe('-10 0 40 100');
		expect(progressEdge.querySelectorAll('linearGradient')).toHaveLength(1);
		expect(desktopButton.classList.contains('demo-fuse-source')).toBe(true);
		expect(desktopFuse.style.getPropertyValue('--demo-fuse-ms')).toBe('26000ms');

		expect(framedFuse.classList.contains('demo-fuse--outline')).toBe(true);
		expect(framedFuse.getAttribute('viewBox')).toBe('0 0 100 100');
		expect(framedRect.getAttribute('x')).toBe('2');
		expect(framedRect.getAttribute('y')).toBe('2');
		expect(framedRect.getAttribute('width')).toBe('96');
		expect(framedRect.getAttribute('height')).toBe('96');
		expect(framedRect.getAttribute('rx')).toBe('0');

		document.dispatchEvent(new Event('pointerdown', { bubbles: true }));

		expect(document.querySelectorAll('.demo-fuse')).toHaveLength(0);
		expect(desktopButton.classList.contains('demo-fuse-source')).toBe(false);

		idleDemoEnabled = false;
		controller.refresh();
		jest.advanceTimersByTime(40_000);

		expect(startDemo).not.toHaveBeenCalled();
		expect(document.querySelectorAll('.demo-fuse')).toHaveLength(0);

		idleDemoEnabled = true;
		controller.refresh();
		jest.advanceTimersByTime(10 + 26_000);

		expect(startDemo).toHaveBeenCalledTimes(1);
		expect(desktopButton.nextElementSibling?.classList.contains('demo-fuse--progress')).toBe(true);
		expect(desktopButton.classList.contains('demo-fuse-source')).toBe(true);
	});

	test('waits until the pre-match hotkeys view is closed before starting a demo', () => {
		const setup = findElement<HTMLElement>('#gameSetupContainer');
		const button = findElement<HTMLElement>('#startButton');
		giveLayout(setup, document.body, 600, 400);
		giveLayout(button, setup, 190, 74);
		const modal = document.createElement('div');
		modal.id = 'prematch-hotkeys';
		setup.append(modal);
		const startDemo = jest.fn();
		installDemoMode({ multiplayer: false, lobby: null } as unknown as Game, {
			startDemo,
			idleMs: 10,
			fuseMs: 20,
		});

		jest.advanceTimersByTime(40);
		expect(startDemo).not.toHaveBeenCalled();
		expect(document.querySelector('.demo-fuse')).toBeNull();

		modal.classList.add('hide');
		jest.advanceTimersByTime(30);
		expect(startDemo).toHaveBeenCalledTimes(1);
	});
});
