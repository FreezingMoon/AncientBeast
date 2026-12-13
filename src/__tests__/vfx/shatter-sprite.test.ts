import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type Game from '../../game';
import type { SpriteHandle } from '../../engine/types';
import { createGameCanvasSurface } from '../../display/canvas-surface';
import { shatterSprite } from '../../vfx/shatter-sprite';

jest.mock('../../display/canvas-surface', () => ({
	createGameCanvasSurface: jest.fn(),
}));

type FakeSurface = {
	key: string;
	width: number;
	height: number;
	ctx: {
		clearRect: jest.Mock;
		drawImage: jest.Mock;
		save: jest.Mock;
		restore: jest.Mock;
		beginPath: jest.Mock;
		moveTo: jest.Mock;
		lineTo: jest.Mock;
		closePath: jest.Mock;
		clip: jest.Mock;
	};
	commit: jest.Mock;
	destroy: jest.Mock;
};

type FakeTween = {
	target: unknown;
	props?: Record<string, number>;
	duration?: number;
	onCompleteCallback?: () => void;
	to: jest.Mock;
	start: jest.Mock;
	onComplete: { add: jest.Mock };
};

type FakeShard = {
	x: number;
	y: number;
	key: string;
	rotation: number;
	alpha: number;
	setOrigin: jest.Mock;
	setScale: jest.Mock;
	setDepth: jest.Mock;
	destroy: jest.Mock;
};

const SOURCE = { id: 'crushing-globe-source' };

const makeProjectile = (overrides: Record<string, unknown> = {}) => ({
	x: 100,
	y: 200,
	rotation: 0,
	alpha: 1,
	scaleX: 1,
	scaleY: 1,
	scale: { x: 1, y: 1 },
	depth: 7,
	texture: {
		width: 56,
		height: 56,
		frame: { x: 0, y: 0, width: 56, height: 56 },
		baseTexture: { source: SOURCE },
	},
	...overrides,
});

const makeGame = () => {
	const surfaces: FakeSurface[] = [];
	const shards: FakeShard[] = [];
	const tweens: FakeTween[] = [];
	let surfaceId = 0;

	(createGameCanvasSurface as jest.Mock).mockImplementation(
		(_game: unknown, w: number, h: number) => {
			const surface: FakeSurface = {
				key: `shard-surface-${surfaceId++}`,
				width: w,
				height: h,
				ctx: {
					clearRect: jest.fn(),
					drawImage: jest.fn(),
					save: jest.fn(),
					restore: jest.fn(),
					beginPath: jest.fn(),
					moveTo: jest.fn(),
					lineTo: jest.fn(),
					closePath: jest.fn(),
					clip: jest.fn(),
				},
				commit: jest.fn(),
				destroy: jest.fn(),
			};
			surfaces.push(surface);
			return surface;
		},
	);

	const game = {
		gameEngine: {
			add: {
				sprite: jest.fn((x: number, y: number, key: string) => {
					const shard: FakeShard = {
						x,
						y,
						key,
						rotation: 0,
						alpha: 1,
						setOrigin: jest.fn(),
						setScale: jest.fn(),
						setDepth: jest.fn(),
						destroy: jest.fn(),
					};
					shards.push(shard);
					return shard;
				}),
			},
			tween: jest.fn((target: unknown) => {
				const tween = {} as FakeTween;
				tween.target = target;
				tween.to = jest.fn((props: Record<string, number>, duration: number) => {
					tween.props = props;
					tween.duration = duration;
					return tween;
				});
				tween.start = jest.fn(() => tween);
				tween.onComplete = {
					add: jest.fn((callback: () => void) => {
						tween.onCompleteCallback = callback;
					}),
				};
				tweens.push(tween);
				return tween;
			}),
			removeTweensFrom: jest.fn(),
		},
		grid: { creatureGroup: { id: 'creature-group' } },
	};

	return { game, surfaces, shards, tweens };
};

const seededRandom = (seed: number) => {
	let state = seed;
	return () => {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

describe('shatterSprite', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	test('slices the sprite into varied-size triangles that scatter across the hexagon and fade away', () => {
		jest.spyOn(Math, 'random').mockImplementation(seededRandom(1234567));
		const { game, surfaces, shards, tweens } = makeGame();
		const projectile = makeProjectile();

		const shattered = shatterSprite(
			game as unknown as Game,
			projectile as unknown as SpriteHandle,
			{
				scatterRadius: 45,
			},
		);

		expect(shattered).toBe(true);
		expect(surfaces.length).toBeGreaterThanOrEqual(20);
		expect(shards).toHaveLength(surfaces.length);
		expect(tweens).toHaveLength(surfaces.length);

		const withinHexagon = (x: number, y: number) => {
			const dx = x - 100;
			const dy = y - 200;
			expect(Math.abs(dx)).toBeLessThanOrEqual(45 + 1e-9);
			expect(Math.abs(0.5 * dx + (Math.sqrt(3) / 2) * dy)).toBeLessThanOrEqual(45 + 1e-9);
			expect(Math.abs(-0.5 * dx + (Math.sqrt(3) / 2) * dy)).toBeLessThanOrEqual(45 + 1e-9);
		};

		let totalTriangleArea = 0;
		const triangleAreas: number[] = [];
		const rects = surfaces.map((surface) => {
			expect(surface.ctx.clearRect).toHaveBeenCalledWith(0, 0, surface.width, surface.height);
			expect(surface.commit).toHaveBeenCalledTimes(1);
			expect(surface.ctx.save).toHaveBeenCalledTimes(1);
			expect(surface.ctx.restore).toHaveBeenCalledTimes(1);
			expect(surface.ctx.beginPath).toHaveBeenCalledTimes(1);
			expect(surface.ctx.closePath).toHaveBeenCalledTimes(1);
			expect(surface.ctx.clip).toHaveBeenCalledTimes(1);
			expect(surface.ctx.moveTo).toHaveBeenCalledTimes(1);
			expect(surface.ctx.lineTo).toHaveBeenCalledTimes(2);
			const vertices = [
				surface.ctx.moveTo.mock.calls[0],
				...surface.ctx.lineTo.mock.calls,
			] as unknown as Array<[number, number]>;
			const [[x1, y1], [x2, y2], [x3, y3]] = vertices;
			const triangleArea = Math.abs((x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1)) / 2;
			triangleAreas.push(triangleArea);
			totalTriangleArea += triangleArea;
			const [source, sx, sy, sw, sh, dx, dy, dw, dh] = surface.ctx.drawImage.mock
				.calls[0] as unknown as [
				unknown,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
				number,
			];
			expect(source).toBe(SOURCE);
			expect([dx, dy, dw, dh]).toEqual([0, 0, sw, sh]);
			return { sx, sy, sw, sh };
		});

		expect(totalTriangleArea).toBeGreaterThan(3000);
		expect(totalTriangleArea).toBeLessThanOrEqual(56 * 56 + 1);
		expect(Math.max(...triangleAreas)).toBeGreaterThan(3 * Math.min(...triangleAreas));
		expect(Math.min(...rects.map((rect) => rect.sx))).toBe(0);
		expect(Math.max(...rects.map((rect) => rect.sx + rect.sw))).toBe(56);
		expect(Math.min(...rects.map((rect) => rect.sy))).toBe(0);
		expect(Math.max(...rects.map((rect) => rect.sy + rect.sh))).toBe(56);

		const endDistances: number[] = [];
		shards.forEach((shard, index) => {
			const rect = rects[index];
			expect(shard.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(shard.rotation).toBe(0);
			expect(shard.x).toBeCloseTo(100 + rect.sx + rect.sw / 2 - 28);
			expect(shard.y).toBeCloseTo(200 + rect.sy + rect.sh / 2 - 28);
			expect(shard.setDepth).toHaveBeenCalledWith(7);

			const props = tweens[index].props;
			expect(props).toBeDefined();
			endDistances.push(Math.hypot((props?.x ?? 0) - 100, (props?.y ?? 0) - 200));
			expect(props?.rotation).not.toBe(0);
			expect(Math.abs(props?.rotation ?? 0)).toBeLessThanOrEqual(Math.PI * 0.3 + 1e-9);
			withinHexagon(props?.x ?? 0, props?.y ?? 0);
			expect(tweens[index].start).toHaveBeenCalledTimes(1);
		});

		expect(endDistances.some((distance) => distance < 12)).toBe(true);
		expect(endDistances.some((distance) => distance > 30)).toBe(true);

		const travelTweenCount = tweens.length;
		tweens[0].onCompleteCallback?.();
		expect(tweens).toHaveLength(travelTweenCount + 1);
		expect(tweens[travelTweenCount].target).toBe(shards[0]);
		expect(tweens[travelTweenCount].props?.alpha).toBe(0);
		withinHexagon(tweens[travelTweenCount].props?.x ?? 0, tweens[travelTweenCount].props?.y ?? 0);
		expect(shards[0].destroy).not.toHaveBeenCalled();

		tweens[travelTweenCount].onCompleteCallback?.();
		expect(shards[0].destroy).toHaveBeenCalledTimes(1);
		expect(surfaces[0].destroy).toHaveBeenCalledTimes(1);
	});

	test('reconstructs the pieces at the impact rotation of a spinning projectile', () => {
		jest.spyOn(Math, 'random').mockImplementation(seededRandom(7654321));
		const { game, surfaces, shards } = makeGame();
		const rotation = Math.PI / 2;
		const projectile = makeProjectile({ rotation });

		const shattered = shatterSprite(game as unknown as Game, projectile as unknown as SpriteHandle);

		expect(shattered).toBe(true);
		shards.forEach((shard, index) => {
			const [, sx, sy, sw, sh] = surfaces[index].ctx.drawImage.mock.calls[0] as unknown as [
				unknown,
				number,
				number,
				number,
				number,
			];
			const offsetX = sx + sw / 2 - 28;
			const offsetY = sy + sh / 2 - 28;
			expect(shard.rotation).toBe(rotation);
			expect(shard.x).toBeCloseTo(
				100 + offsetX * Math.cos(rotation) - offsetY * Math.sin(rotation),
			);
			expect(shard.y).toBeCloseTo(
				200 + offsetX * Math.sin(rotation) + offsetY * Math.cos(rotation),
			);
		});
	});

	test('returns false and spawns nothing when the texture source cannot be read', () => {
		const { game, surfaces, shards } = makeGame();
		const projectile = makeProjectile({
			texture: { width: 56, height: 56, frame: { x: 0, y: 0, width: 56, height: 56 } },
		});

		const shattered = shatterSprite(game as unknown as Game, projectile as unknown as SpriteHandle);

		expect(shattered).toBe(false);
		expect(surfaces).toHaveLength(0);
		expect(shards).toHaveLength(0);
	});

	test('returns false when the engine is unavailable', () => {
		const projectile = makeProjectile();

		expect(shatterSprite({} as Game, projectile as unknown as SpriteHandle)).toBe(false);
	});

	test('cleans up the pieces already spawned when a later piece fails to spawn', () => {
		jest.spyOn(Math, 'random').mockImplementation(seededRandom(99));
		const { game, surfaces, shards } = makeGame();
		const spriteMock = game.gameEngine.add.sprite as unknown as jest.Mock;
		let calls = 0;
		spriteMock.mockImplementation((x: number, y: number, key: string) => {
			calls += 1;
			if (calls === 3) {
				throw new Error('spawn failed');
			}
			const shard: FakeShard = {
				x,
				y,
				key,
				rotation: 0,
				alpha: 1,
				setOrigin: jest.fn(),
				setScale: jest.fn(),
				setDepth: jest.fn(),
				destroy: jest.fn(),
			};
			shards.push(shard);
			return shard;
		});
		const projectile = makeProjectile();

		const shattered = shatterSprite(game as unknown as Game, projectile as unknown as SpriteHandle);

		expect(shattered).toBe(false);
		expect(shards).toHaveLength(2);
		shards.forEach((shard) => {
			expect(game.gameEngine.removeTweensFrom).toHaveBeenCalledWith(shard);
			expect(shard.destroy).toHaveBeenCalledTimes(1);
		});
		expect(surfaces).toHaveLength(3);
		surfaces.forEach((surface) => {
			expect(surface.destroy).toHaveBeenCalledTimes(1);
		});
	});
});
