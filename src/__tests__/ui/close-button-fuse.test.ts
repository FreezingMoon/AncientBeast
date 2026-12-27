import { afterEach, describe, expect, test } from '@jest/globals';
import { getCloseButtonFuseState, updateCloseButtonFuse } from '../../ui/close-button-fuse';

afterEach(() => updateCloseButtonFuse(null));

describe('close button fuse', () => {
	test('starts full and drains with remaining turn duration', () => {
		const timer = {
			turnDurationMs: 20000,
			poolDurationMs: 600000,
			poolRemainingMs: 600000,
			playerColor: 'red' as const,
		};

		expect(getCloseButtonFuseState({ elapsedMs: 0, ...timer })).toEqual({
			color: '#f55',
			progress: 1,
		});
		expect(getCloseButtonFuseState({ elapsedMs: 5000, ...timer })).toEqual({
			color: '#f55',
			progress: 0.75,
		});
	});

	test('falls back to the remaining total pool when turn time is disabled', () => {
		expect(
			getCloseButtonFuseState({
				elapsedMs: 150000,
				turnDurationMs: -1000,
				poolDurationMs: 600000,
				poolRemainingMs: 600000,
				playerColor: 'blue',
			}),
		).toEqual({
			color: '#88f',
			progress: 0.75,
		});
	});

	test('hides the fuse when both timers are disabled and clamps exhausted time', () => {
		expect(
			getCloseButtonFuseState({
				elapsedMs: 1000,
				turnDurationMs: -1000,
				poolDurationMs: -1000,
				poolRemainingMs: -1000,
				playerColor: 'green',
			}),
		).toBeNull();
		expect(
			getCloseButtonFuseState({
				elapsedMs: 21000,
				turnDurationMs: 20000,
				poolDurationMs: 600000,
				poolRemainingMs: 600000,
				playerColor: 'orange',
			}),
		).toEqual({
			color: '#fa5',
			progress: 0,
		});
	});

	test('shares player color and progress through the page body', () => {
		updateCloseButtonFuse({ color: '#5f5', progress: 0.25 });

		expect(document.body.classList.contains('time-panic')).toBe(true);
		expect(document.body.style.getPropertyValue('--close-fuse-color')).toBe('#5f5');
		expect(document.body.style.getPropertyValue('--close-fuse-progress')).toBe('90.00deg');
	});
});
