import { describe, expect, jest, test } from '@jest/globals';
import {
	getGodletMaterializationScanMs,
	spawnGodletMaterialization,
} from '../../vfx/godlet-materialization';
import { GHOST_PREVIEW_ALPHA } from '../../utility/const';

jest.mock('../../utility/easing', () => ({
	Easing: {
		Linear: { None: (value: number) => value },
	},
}));

describe('Dark Priest Godlet materialization visual', () => {
	test.each([
		[1, 1400],
		[2, 1600],
		[3, 1800],
	])('scans a %i-hex cardboard for %ims', (size, expectedMs) => {
		expect(getGodletMaterializationScanMs(size)).toBe(expectedMs);
	});

	test('builds the desaturated cardboard from bottom to top before restoring its color', () => {
		const complete = jest.fn();
		const overlay = {
			alpha: 1,
			x: 0,
			y: 0,
			angle: 0,
			setOrigin: jest.fn(),
			setScale: jest.fn(),
			setTint: jest.fn(),
			setDepth: jest.fn(),
			setCrop: jest.fn(),
			destroy: jest.fn(),
		};
		const beam = {
			clear: jest.fn(),
			beginFill: jest.fn(),
			moveTo: jest.fn(),
			lineTo: jest.fn(),
			endFill: jest.fn(),
			lineStyle: jest.fn(),
			strokePath: jest.fn(),
			setDepth: jest.fn(),
			destroy: jest.fn(),
		};
		const scanLine = {
			clear: jest.fn(),
			lineStyle: jest.fn(),
			moveTo: jest.fn(),
			lineTo: jest.fn(),
			strokePath: jest.fn(),
			setDepth: jest.fn(),
			destroy: jest.fn(),
		};
		const tweenRecords: Array<{
			state: { value: number };
			update?: () => void;
			complete?: () => void;
			to: jest.Mock;
			stop: jest.Mock;
		}> = [];
		const gameEngine = {
			time: { now: 0 },
			supportsShaders: false,
			removeTweensFrom: jest.fn(),
			add: {
				sprite: jest.fn(() => overlay),
				graphics: jest.fn().mockReturnValueOnce(beam).mockReturnValueOnce(scanLine),
			},
			tween: jest.fn((state: { value: number }) => {
				const tween = {
					to: jest.fn(),
					start: jest.fn(),
					stop: jest.fn(),
					onUpdateCallback: jest.fn(),
					onComplete: { add: jest.fn() },
				};
				const record = {
					state,
					to: tween.to,
					stop: tween.stop,
				} as (typeof tweenRecords)[number];
				tween.to.mockReturnValue(tween);
				tween.start.mockReturnValue(tween);
				tween.stop.mockReturnValue(tween);
				tween.onUpdateCallback.mockImplementation((callback: () => void) => {
					record.update = callback;
					return tween;
				});
				tween.onComplete.add.mockImplementation((callback: () => void) => {
					record.complete = callback;
				});
				tweenRecords.push(record);
				return tween;
			}),
		};
		const sourceSprite = {
			key: 'Dark-Priest',
			x: 0,
			y: 0,
			frame: { realWidth: 112, realHeight: 200 },
		};
		const targetSprite = {
			key: 'Target',
			x: 0,
			y: 0,
			alpha: 1,
			angle: 0,
			scaleX: 1,
			scaleY: 1,
			frame: { realWidth: 100, realHeight: 180 },
		};
		const targetGroup = { x: 250, y: 300, alpha: 0.3 };
		const preview = { alpha: GHOST_PREVIEW_ALPHA };
		const game = {
			gameEngine,
			grid: {
				creatureGroup: {},
				materialize_overlay: preview,
			},
		};
		const caster = {
			id: 1,
			player: { color: 'red' },
			sprite: sourceSprite,
			grp: { x: 50, y: 60 },
			x: 1,
			y: 2,
		};
		const target = {
			id: 9,
			size: 2,
			sprite: targetSprite,
			grp: targetGroup,
			x: 3,
			y: 2,
		};

		spawnGodletMaterialization(game as never, caster as never, target as never, complete);

		expect(gameEngine.removeTweensFrom).toHaveBeenCalledWith(targetGroup);
		expect(gameEngine.removeTweensFrom).toHaveBeenCalledWith(preview);
		expect(targetGroup.alpha).toBe(1);
		expect(targetSprite.alpha).toBe(GHOST_PREVIEW_ALPHA);
		expect(preview.alpha).toBe(0);
		expect(overlay.setTint).toHaveBeenCalledWith(0x929b9b);
		expect(overlay.setCrop).toHaveBeenLastCalledWith(0, 180, 100, 0);
		expect(tweenRecords[0].to).toHaveBeenCalledWith(
			expect.objectContaining({ value: 1 }),
			1600,
			expect.any(Function),
		);

		tweenRecords[0].state.value = 0.5;
		tweenRecords[0].update?.();

		expect(overlay.setCrop).toHaveBeenLastCalledWith(0, 90, 100, 90);
		expect(beam.moveTo).toHaveBeenCalledWith(100, -34);
		expect(
			beam.lineTo.mock.calls.some(([x, y]) => x === 200 && Math.abs(Number(y) - 210) < 3),
		).toBe(true);
		expect(beam.beginFill).toHaveBeenLastCalledWith(0xff5555, expect.any(Number));
		expect(complete).not.toHaveBeenCalled();

		tweenRecords[0].complete?.();

		expect(targetSprite.alpha).toBe(1);
		expect(complete).toHaveBeenCalledTimes(1);
		expect(overlay.setCrop).toHaveBeenLastCalledWith();
		expect(tweenRecords[1].to).toHaveBeenCalledWith(
			expect.objectContaining({ value: 1 }),
			2200,
			expect.any(Function),
		);
		tweenRecords[1].state.value = 0.5;
		tweenRecords[1].update?.();
		expect(overlay.alpha).toBe(0.5);

		tweenRecords[1].complete?.();
		expect(overlay.destroy).toHaveBeenCalledTimes(1);
		expect(beam.destroy).toHaveBeenCalledTimes(1);
		expect(scanLine.destroy).toHaveBeenCalledTimes(1);
	});

	test('shows the full cardboard and completes immediately without a renderer', () => {
		const complete = jest.fn();
		const targetGroup = { alpha: 0 };
		const targetSprite = { alpha: 0.3 };
		const preview = { alpha: 0.3 };

		spawnGodletMaterialization(
			{
				gameEngine: null,
				grid: { materialize_overlay: preview },
			} as never,
			{} as never,
			{ grp: targetGroup, sprite: targetSprite } as never,
			complete,
		);

		expect(targetGroup.alpha).toBe(1);
		expect(targetSprite.alpha).toBe(1);
		expect(preview.alpha).toBe(0);
		expect(complete).toHaveBeenCalledTimes(1);
	});
});
