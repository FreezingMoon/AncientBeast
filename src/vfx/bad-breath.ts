import type { Ability } from '../ability';
import type { Creature } from '../creature';
import type Game from '../game';
import { Damage } from '../damage';
import { Easing } from '../utility/easing';
import { offsetCoordsToPx } from '../utility/const';
import { createGameCanvasSurface } from '../display/canvas-surface';
import { getFrameSize } from '../display/texture';
import { Hex } from '../utility/hex';

import type { GameEngine, GroupHandle, SpriteHandle, TweenHandle } from '../engine/types';
import type { CanvasSurface } from '../display/canvas-surface';

type CloudEngine = {
	add?: {
		sprite?: GameEngine['add']['sprite'];
		image?: GameEngine['add']['image'];
		tween?: GameEngine['tween'];
	};
	sprite?: GameEngine['add']['sprite'];
	tween?: GameEngine['tween'];
	removeTweensFrom?: GameEngine['removeTweensFrom'];
};

type Point = { x: number; y: number };

type CloudRecord = {
	hex: Point;
	sprites: SpriteHandle[];
	owner: Creature;
	upgraded: boolean;
	createdTurn: number;
	turnLifetime: number;
	initialCount: number;
	damage: number;
	/** Ability that made the cloud, shown when its hexagon is hovered (#2206). */
	sourceAbility?: Partial<Ability>;
};

const PUSH_DURATION = 360;
const DRIFT_X_DEVIATION = 5.5;
const DRIFT_Y_DEVIATION = 3.8;
const DRIFT_X_LIMIT = 12;
const DRIFT_Y_LIMIT = 8;

type ParticleMotion = {
	anchor: Point;
	tween: TweenHandle | null;
	onCancel?: () => void;
};

const particleMotions = new WeakMap<SpriteHandle, ParticleMotion>();

export function getEngine(game: Game): CloudEngine | undefined {
	return (game as unknown as { gameEngine?: CloudEngine }).gameEngine;
}

function getMouthPoint(creature: Creature): Point {
	const sprite = (creature as unknown as { sprite?: any }).sprite;
	const group = (creature as unknown as { grp?: { x: number; y: number } }).grp;
	const frame = getFrameSize(sprite);
	const texX = 47;
	const texY = 43;
	const originX = sprite?.originX ?? sprite?.anchor?.x ?? 0.5;
	const originY = sprite?.originY ?? sprite?.anchor?.y ?? 0.5;
	const scaleX = sprite?.scaleX ?? sprite?.scale?.x ?? 1;
	const scaleY = sprite?.scaleY ?? sprite?.scale?.y ?? 1;
	const localX = (texX - originX * (frame?.width ?? 0)) * scaleX;
	const localY = (texY - originY * (frame?.height ?? 0)) * scaleY;
	return {
		x: (group?.x ?? 0) + (sprite?.x ?? 0) + localX,
		y: (group?.y ?? 0) + (sprite?.y ?? 0) + localY,
	};
}

function createTween(engine: CloudEngine | undefined, target: object): TweenHandle | undefined {
	if (typeof engine?.tween === 'function') {
		return engine.tween(target);
	}
	if (typeof engine?.add?.tween === 'function') {
		return engine.add.tween(target);
	}
	return undefined;
}

function createCloudSprite(
	engine: CloudEngine | undefined,
	x: number,
	y: number,
	key: string | undefined,
	group: Parameters<GameEngine['add']['sprite']>[4],
): SpriteHandle | undefined {
	if (typeof engine?.add?.sprite === 'function') {
		return engine.add.sprite(x, y, key, undefined, group);
	}
	if (typeof engine?.sprite === 'function') {
		return engine.sprite(x, y, key, undefined, group);
	}
	if (typeof engine?.add?.image === 'function') {
		return engine.add.image(x, y, key, undefined);
	}
	return undefined;
}

function gaussian(): number {
	const u = Math.max(Number.EPSILON, Math.random());
	const v = Math.random();
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function gaussianOffset(deviation: number, limit: number): number {
	return Math.max(-limit, Math.min(limit, gaussian() * deviation));
}

function isActive(sprite: SpriteHandle): boolean {
	return sprite.active !== false && sprite.exists !== false;
}

function applyParticleProperties(sprite: SpriteHandle, properties: Record<string, number>): void {
	const target = sprite as unknown as Record<string, number>;
	for (const [key, value] of Object.entries(properties)) {
		target[key] = value;
	}
}

function stopParticleMotion(sprite: SpriteHandle, engine: CloudEngine | undefined): void {
	const motion = particleMotions.get(sprite);
	if (!motion) return;

	particleMotions.delete(sprite);
	const onCancel = motion.onCancel;
	motion.onCancel = undefined;
	if (motion.tween) {
		try {
			motion.tween.stop();
		} catch {
			// The sprite may already have been removed by Phaser.
		}
		try {
			engine?.removeTweensFrom?.(sprite);
		} catch {
			// The sprite may already have been removed by Phaser.
		}
	}
	onCancel?.();
}

function startParticleTween(
	sprite: SpriteHandle,
	engine: CloudEngine | undefined,
	properties: Record<string, number>,
	duration: number,
	easing: Parameters<TweenHandle['to']>[2],
	anchor: Point,
	options: {
		delay?: number;
		onComplete?: () => void;
		onCancel?: () => void;
		completeWithoutTween?: boolean;
	} = {},
): boolean {
	stopParticleMotion(sprite, engine);

	const motion: ParticleMotion = {
		anchor,
		tween: null,
		onCancel: options.onCancel,
	};
	particleMotions.set(sprite, motion);

	let tween: TweenHandle | undefined;
	try {
		tween = createTween(engine, sprite)?.to(
			properties,
			duration,
			easing,
			false,
			options.delay ?? 0,
		);
	} catch {
		tween = undefined;
	}

	const settleWithoutTween = () => {
		if (particleMotions.get(sprite) !== motion) return;
		particleMotions.delete(sprite);
		applyParticleProperties(sprite, properties);
		options.onComplete?.();
	};

	if (!tween || typeof tween.onComplete?.add !== 'function' || typeof tween.start !== 'function') {
		if (options.completeWithoutTween !== false) settleWithoutTween();
		else particleMotions.delete(sprite);
		return false;
	}

	motion.tween = tween;
	tween.onComplete.add(() => {
		if (particleMotions.get(sprite) !== motion || motion.tween !== tween) return;
		motion.tween = null;
		motion.onCancel = undefined;
		options.onComplete?.();
	});

	try {
		tween.start();
		return true;
	} catch {
		motion.tween = null;
		motion.onCancel = undefined;
		if (options.completeWithoutTween !== false) settleWithoutTween();
		else particleMotions.delete(sprite);
		return false;
	}
}

function startGaussianDrift(sprite: SpriteHandle, engine: CloudEngine | undefined): void {
	if (!isActive(sprite)) return;

	const anchor = particleMotions.get(sprite)?.anchor ?? { x: sprite.x, y: sprite.y };
	const destination = {
		x: anchor.x + gaussianOffset(DRIFT_X_DEVIATION, DRIFT_X_LIMIT),
		y: anchor.y + gaussianOffset(DRIFT_Y_DEVIATION, DRIFT_Y_LIMIT),
	};
	startParticleTween(
		sprite,
		engine,
		destination,
		2200 + Math.random() * 1400,
		Easing.Sinusoidal.InOut,
		anchor,
		{
			completeWithoutTween: false,
			onComplete: () => startGaussianDrift(sprite, engine),
		},
	);
}

function moveParticle(
	sprite: SpriteHandle,
	engine: CloudEngine | undefined,
	destination: Point,
	options: {
		alpha?: number;
		duration?: number;
		delay?: number;
		easing?: Parameters<TweenHandle['to']>[2];
		onComplete?: () => void;
		onCancel?: () => void;
	},
): boolean {
	const properties: Record<string, number> = {
		x: destination.x,
		y: destination.y,
	};
	if (options.alpha !== undefined) properties.alpha = options.alpha;

	return startParticleTween(
		sprite,
		engine,
		properties,
		options.duration ?? PUSH_DURATION,
		options.easing ?? Easing.Sinusoidal.InOut,
		destination,
		{
			delay: options.delay,
			onComplete: options.onComplete,
			onCancel: options.onCancel,
		},
	);
}

export function fadeDestroy(sprite: SpriteHandle, engine: CloudEngine | unknown, delay = 0): void {
	const cloudEngine = engine as CloudEngine | undefined;
	stopParticleMotion(sprite, cloudEngine);

	let tween: TweenHandle | undefined;
	try {
		tween = createTween(cloudEngine, sprite)?.to(
			{ alpha: 0 },
			500,
			Easing.Linear.None,
			false,
			delay,
		);
	} catch {
		tween = undefined;
	}
	if (!tween || typeof tween.onComplete?.add !== 'function' || typeof tween.start !== 'function') {
		try {
			sprite.destroy?.();
		} catch {
			// ignore
		}
		return;
	}

	try {
		tween.onComplete.add(() => {
			try {
				sprite.destroy();
			} catch {
				// ignore
			}
		});
		tween.start();
	} catch {
		try {
			sprite.destroy();
		} catch {
			// ignore
		}
	}
}

function destroyParticle(sprite: SpriteHandle, engine: CloudEngine | undefined): void {
	stopParticleMotion(sprite, engine);
	particleMotions.delete(sprite);
	try {
		sprite.destroy();
	} catch {
		// ignore
	}
}

function moveCloudThenFade(
	cloud: CloudRecord,
	engine: ReturnType<typeof getEngine>,
	getDestination: (sprite: SpriteHandle) => { x: number; y: number },
): void {
	for (const sprite of cloud.sprites) {
		const destination = getDestination(sprite);
		moveParticle(sprite, engine, destination, {
			alpha: 0,
			duration: 300,
			easing: Easing.Sinusoidal.InOut,
			onComplete: () => destroyParticle(sprite, engine),
		});
	}
}

export function pushCloudAway(
	game: Game,
	cloud: CloudRecord,
	clouds: CloudRecord[],
	visited: Set<CloudRecord> = new Set(),
	from?: { x: number; y: number },
): boolean {
	const engine = getEngine(game);
	const source = from ?? cloud.owner;
	if (visited.has(cloud)) return false;
	visited.add(cloud);

	const cx = cloud.hex.x;
	const cy = cloud.hex.y;
	const toAxial = (x: number, y: number) => ({
		q: x + Math.floor(y / 2),
		r: y,
	});
	const hexDistance = (x: number, y: number) => {
		const point = toAxial(x, y);
		const origin = toAxial(source.x, source.y);
		const dq = point.q - origin.q;
		const dr = point.r - origin.r;
		return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq - dr));
	};
	const distance = hexDistance(cx, cy);
	if (distance === 0) return false;

	const offsets =
		cy % 2 === 0
			? [
					{ dx: 1, dy: 0 },
					{ dx: 1, dy: 1 },
					{ dx: 0, dy: 1 },
					{ dx: -1, dy: 0 },
					{ dx: 0, dy: -1 },
					{ dx: 1, dy: -1 },
			  ]
			: [
					{ dx: 1, dy: 0 },
					{ dx: 0, dy: 1 },
					{ dx: -1, dy: 1 },
					{ dx: -1, dy: 0 },
					{ dx: -1, dy: -1 },
					{ dx: 0, dy: -1 },
			  ];

	const position = (x: number, y: number) => ({
		x: x + Math.floor(y / 2) - y / 2,
		y: (y * Math.sqrt(3)) / 2,
	});
	const sourcePosition = position(source.x, source.y);
	const cloudPosition = position(cx, cy);
	const away = {
		x: cloudPosition.x - sourcePosition.x,
		y: cloudPosition.y - sourcePosition.y,
	};
	let bestOffset: (typeof offsets)[number] | undefined;
	let bestScore = -Infinity;
	for (const off of offsets) {
		const x = cx + off.dx;
		const y = cy + off.dy;
		if (hexDistance(x, y) <= distance) continue;

		const current = position(cx, cy);
		const next = position(x, y);
		const score = away.x * (next.x - current.x) + away.y * (next.y - current.y);
		if (score > bestScore) {
			bestScore = score;
			bestOffset = off;
		}
	}
	if (!bestOffset || bestScore <= 0) return false;

	const candOff = { x: cx + bestOffset.dx, y: cy + bestOffset.dy };
	const grid = (
		game as unknown as {
			grid?: { hexAt?: (x: number, y: number) => Hex | undefined };
			hexAt?: (x: number, y: number) => Hex | undefined;
		}
	)?.grid;
	const findHex = (x: number, y: number): Hex | undefined =>
		typeof grid?.hexAt === 'function'
			? grid.hexAt(x, y)
			: (game as unknown as { hexAt?: (x: number, y: number) => Hex | undefined })?.hexAt?.(x, y);
	const hexObj = findHex(candOff.x, candOff.y);
	const currentHexPosition =
		(hexObj ? findHex(cx, cy)?.displayPos : undefined) ?? offsetCoordsToPx({ x: cx, y: cy });
	const destinationHexPosition = hexObj?.displayPos ?? offsetCoordsToPx(candOff);
	const cloudDelta = {
		x: destinationHexPosition.x - currentHexPosition.x,
		y: destinationHexPosition.y - currentHexPosition.y,
	};
	if (!hexObj) {
		const cloudIndex = clouds.indexOf(cloud);
		if (cloudIndex >= 0) clouds.splice(cloudIndex, 1);
		moveCloudThenFade(cloud, engine, (sprite) => ({
			x: sprite.x + cloudDelta.x,
			y: sprite.y + cloudDelta.y,
		}));
		return true;
	}

	const occupant = clouds.find(
		(c) => c !== cloud && c.hex.x === candOff.x && c.hex.y === candOff.y,
	);
	if (occupant) {
		if (!pushCloudAway(game, occupant, clouds, visited, source)) return false;
	}

	const bumpedCreature = hexObj?.creature;
	if (
		bumpedCreature &&
		bumpedCreature.name !== 'Swampler' &&
		!bumpedCreature.dead &&
		typeof bumpedCreature.takeDamage === 'function'
	) {
		bumpedCreature.takeDamage(new Damage(cloud.owner, { poison: cloud.damage }, 1, [], game));
		const cloudIndex = clouds.indexOf(cloud);
		if (cloudIndex >= 0) clouds.splice(cloudIndex, 1);
		moveCloudThenFade(cloud, engine, (sprite) => ({
			x: sprite.x + cloudDelta.x,
			y: sprite.y + cloudDelta.y,
		}));
		return true;
	}

	cloud.hex = { x: candOff.x, y: candOff.y };
	for (const sprite of cloud.sprites) {
		moveParticle(
			sprite,
			engine,
			{
				x: sprite.x + cloudDelta.x,
				y: sprite.y + cloudDelta.y,
			},
			{
				duration: PUSH_DURATION + Math.random() * 80,
				delay: Math.random() * 35,
				onComplete: () => startGaussianDrift(sprite, engine),
			},
		);
	}
	return true;
}

export function spawnBadBreathCloud(
	game: Game,
	creature: Creature,
	targets: any[],
	upgraded = false,
	onAnimationComplete?: () => void,
	sourceAbility?: Partial<Ability>,
): void {
	const engine = getEngine(game);
	const mouth = getMouthPoint(creature);
	const originX = mouth.x;
	const originY = mouth.y;

	let surface: CanvasSurface | null = null;
	try {
		surface = createGameCanvasSurface(game as any, 32, 32);
		const ctx = surface.ctx;
		const center = 16;
		const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
		grad.addColorStop(0, 'rgba(90, 200, 90, 0.95)');
		grad.addColorStop(0.45, 'rgba(90, 200, 90, 0.5)');
		grad.addColorStop(1, 'rgba(90, 200, 90, 0)');
		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.arc(center, center, center, 0, Math.PI * 2);
		ctx.fill();
		surface.commit();
	} catch {
		surface = null;
	}

	const group = (game as unknown as { grid?: { creatureGroup?: GroupHandle } })?.grid
		?.creatureGroup;
	const count = upgraded ? 32 : 20;
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	if (!gameAny.badBreathClouds) {
		gameAny.badBreathClouds = [];
	}
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	const lifetime = upgraded ? 6 : 3;
	let pendingAnimations = 0;
	let isSpawning = true;
	let animationComplete = false;
	const completeAnimation = () => {
		pendingAnimations--;
		if (!isSpawning && pendingAnimations === 0 && !animationComplete) {
			animationComplete = true;
			onAnimationComplete?.();
		}
	};
	const completeIfReady = () => {
		if (!isSpawning && pendingAnimations === 0 && !animationComplete) {
			animationComplete = true;
			onAnimationComplete?.();
		}
	};

	for (const target of targets ?? []) {
		const hex =
			target?.hex ??
			target?.hexagons?.[0] ??
			(target?.x != null && target?.y != null
				? { x: target.x, y: target.y, displayPos: { x: 0, y: 0 } }
				: null);
		if (!hex) continue;

		const existing = clouds.find((c) => c.hex.x === hex.x && c.hex.y === hex.y);
		if (existing) {
			const pushed = pushCloudAway(game, existing, clouds, new Set(), creature);
			if (!pushed) {
				if (upgraded || !existing.upgraded) {
					const idx = clouds.indexOf(existing);
					if (idx >= 0) clouds.splice(idx, 1);
					for (const sprite of existing.sprites) destroyParticle(sprite, engine);
				} else {
					// keep upgraded existing
					continue;
				}
			}
		}

		const baseX = hex?.displayPos?.x ?? 0;
		const baseY = (hex?.displayPos?.y ?? 0) - 30;
		const cloudSprites: SpriteHandle[] = [];

		for (let i = 0; i < count; i++) {
			let sprite: SpriteHandle | undefined;
			try {
				sprite = createCloudSprite(engine, originX, originY, surface?.key, group);
			} catch {
				sprite = undefined;
			}
			if (!sprite) continue;
			const emittedSprite = sprite;

			try {
				emittedSprite.anchor?.set?.(0.5, 0.5);
				emittedSprite.setOrigin?.(0.5, 0.5);
			} catch {
				// ignore
			}
			const scale = 0.5 + Math.random() * 0.9;
			try {
				emittedSprite.scale?.set?.(scale, scale);
				emittedSprite.setScale?.(scale, scale);
			} catch {
				// ignore
			}
			emittedSprite.alpha = 0;

			const destination = {
				x: baseX + 45 + gaussianOffset(13, 30),
				y: baseY + gaussianOffset(9, 20),
			};
			pendingAnimations++;
			let completed = false;
			const finishTween = () => {
				if (completed) return;
				completed = true;
				completeAnimation();
			};
			moveParticle(emittedSprite, engine, destination, {
				alpha: upgraded ? 0.65 : 0.55,
				duration: 300 + Math.random() * 300,
				easing: Easing.Sinusoidal.Out,
				onComplete: () => {
					startGaussianDrift(emittedSprite, engine);
					finishTween();
				},
				onCancel: finishTween,
			});

			cloudSprites.push(emittedSprite);
		}

		if (cloudSprites.length) {
			clouds.push({
				hex: { x: hex.x, y: hex.y },
				sprites: cloudSprites,
				owner: creature,
				upgraded,
				createdTurn: (game as unknown as { turn?: number }).turn ?? 0,
				turnLifetime: lifetime,
				initialCount: cloudSprites.length,
				damage: 10,
				sourceAbility,
			});
		}
	}

	isSpawning = false;
	completeIfReady();
}

export function disperseBadBreathCloudsAt(
	game: Game,
	x: number,
	y: number,
	creature?: Creature,
): void {
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	if (!creature || creature.name === 'Swampler' || creature.dead) return;
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	if (!clouds.length) return;
	const engine = getEngine(game);
	const remaining: CloudRecord[] = [];
	for (const cloud of clouds) {
		if (cloud.hex.x === x && cloud.hex.y === y) {
			if (creature && !creature.dead) {
				try {
					creature.takeDamage(new Damage(cloud.owner, { poison: cloud.damage }, 1, [], game));
				} catch {
					// ignore
				}
			}
			for (const sprite of cloud.sprites) {
				if (sprite?.active !== false) {
					fadeDestroy(sprite, engine);
				}
			}
		} else {
			remaining.push(cloud);
		}
	}
	gameAny.badBreathClouds = remaining;
}

export function disperseBadBreathCloudsAlongPath(
	game: Game,
	path: Hex[] | undefined,
): CloudRecord[] {
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	if (!path?.length || !clouds.length) return [];
	const set = new Set(path.map((h) => `${h?.x},${h?.y}`));
	const engine = getEngine(game);
	const remaining: CloudRecord[] = [];
	const dispersed: CloudRecord[] = [];
	for (const cloud of clouds) {
		if (set.has(`${cloud.hex.x},${cloud.hex.y}`)) {
			dispersed.push(cloud);
			for (const sprite of cloud.sprites) {
				if (sprite?.active !== false) {
					fadeDestroy(sprite, engine);
				}
			}
		} else {
			remaining.push(cloud);
		}
	}
	gameAny.badBreathClouds = remaining;
	return dispersed;
}

export function getBadBreathCloudAlongPath(
	game: Game,
	path: Hex[] | undefined,
): CloudRecord | undefined {
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	if (!path?.length) return undefined;
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	const set = new Set(path.map((h) => `${h?.x},${h?.y}`));
	return clouds.find((c) => set.has(`${c.hex.x},${c.hex.y}`));
}

export function ageBadBreathClouds(game: Game): void {
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	if (!clouds.length) return;
	const engine = getEngine(game);
	const currentTurn = (game as unknown as { turn?: number }).turn ?? 0;
	const remaining: CloudRecord[] = [];
	for (const cloud of clouds) {
		const age = Math.max(0, currentTurn - cloud.createdTurn);
		const denom = Math.max(1, cloud.turnLifetime - 1);
		const fraction = Math.max(0.4, 1 - (age / denom) * 0.6);
		const targetCount = Math.max(1, Math.round(cloud.initialCount * fraction));
		while (cloud.sprites.length > targetCount) {
			const idx = Math.floor(Math.random() * cloud.sprites.length);
			const sp = cloud.sprites.splice(idx, 1)[0];
			fadeDestroy(sp, engine);
		}
		remaining.push(cloud);
	}
	gameAny.badBreathClouds = remaining;
}

export function expireBadBreathClouds(game: Game): void {
	const gameAny = game as unknown as { badBreathClouds?: CloudRecord[]; turn?: number };
	const clouds: CloudRecord[] = gameAny.badBreathClouds ?? [];
	if (!clouds.length) return;
	const engine = getEngine(game);
	const currentTurn = (game as unknown as { turn?: number }).turn ?? 0;
	const remaining: CloudRecord[] = [];
	for (const cloud of clouds) {
		const age = currentTurn - cloud.createdTurn;
		if (age >= cloud.turnLifetime) {
			for (const sprite of cloud.sprites) {
				if (sprite?.active !== false) {
					fadeDestroy(sprite, engine);
				}
			}
		} else {
			remaining.push(cloud);
		}
	}
	gameAny.badBreathClouds = remaining;
}

// Aliases for compatibility with possible naming.
export const spawnBadBreath = spawnBadBreathCloud;
export const spawnBadBreathVfx = spawnBadBreathCloud;
export const spawnBadBreathClouds = spawnBadBreathCloud;
export const spawnToxicCloud = spawnBadBreathCloud;
export const spawnToxicClouds = spawnBadBreathCloud;
export const spawnSwamplerBadBreath = spawnBadBreathCloud;
