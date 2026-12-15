import type * as PhaserTypes from 'phaser';

import type { Creature } from '../creature';
import type Game from '../game';
import { createGameCanvasSurface, type CanvasSurface } from '../display/canvas-surface';
import { unwrap } from '../engine/Phaser4Handles';
import type { GroupHandle, SpriteHandle } from '../engine/types';
import { tryGetPhaser } from '../phaser/runtime';
import { now } from '../timing/clock';
import { extractTextureFrameInfo } from '../utility/bitmapUtils';

const CARD_SIZE = { width: 270, height: 277 };
const CROWN_FIRE_LOOP_MS = 8_000;
const FIRE_ROOT_FADE_PX = 10;
const FIRE_BASE_SPEED = 2;
const GREATER_PYRE_FIRE_SPEED = 4;
const GREATER_PYRE_DURATION_MS = 1_100;
const GREATER_PYRE_ATTACK_MS = 140;
const GREATER_PYRE_RELEASE_MS = 320;
const GREATER_PYRE_STRETCH = 0.18;
const GREATER_PYRE_TOP_PADDING_PX = 28;
const FILTER_NODE = 'FilterAbolishedCrownFireGreaterPyreStretchV11';

type Point = { x: number; y: number };

type PolygonMask = {
	contains(x: number, y: number): boolean;
};

/** Polygon approximation of the updated area.png selection (1.5px tolerance). */
const AREA_FIRE_POLYGON: Point[] = [
	{ x: 32, y: 135 },
	{ x: 34, y: 98 },
	{ x: 91, y: 39 },
	{ x: 146, y: 0 },
	{ x: 199, y: 0 },
	{ x: 204, y: 6 },
	{ x: 257, y: 43 },
	{ x: 269, y: 75 },
	{ x: 267, y: 139 },
	{ x: 256, y: 146 },
	{ x: 248, y: 143 },
	{ x: 240, y: 134 },
	{ x: 234, y: 131 },
	{ x: 225, y: 132 },
	{ x: 220, y: 129 },
	{ x: 209, y: 115 },
	{ x: 195, y: 103 },
	{ x: 183, y: 104 },
	{ x: 179, y: 107 },
	{ x: 157, y: 113 },
	{ x: 140, y: 124 },
	{ x: 132, y: 122 },
	{ x: 111, y: 123 },
	{ x: 83, y: 130 },
	{ x: 49, y: 143 },
	{ x: 39, y: 141 },
];

/** Warps only pixels selected by the polygon traced from area.png. */
const CROWN_FIRE_FRAGMENT = `
	#pragma phaserTemplate(shaderName)
	precision mediump float;

	uniform sampler2D uMainSampler;
	uniform sampler2D uMaskSampler;
	uniform float uTime;
	uniform float uPhase;
	uniform float uStretch;
	varying vec2 outTexCoord;
	#pragma phaserTemplate(fragmentHeader)

	void main ()
	{
		vec2 restingUv = outTexCoord;
		vec2 anchorUv = vec2(
			clamp(restingUv.x, 0.001, 0.999),
			clamp(restingUv.y, 0.001, 0.999)
		);
		float anchorY = texture2D(uMaskSampler, anchorUv).r;
		float stretchFactor = 1.0 + uStretch;
		float aboveAnchor = step(anchorY, restingUv.y);
		float stretchedY = anchorY + ((restingUv.y - anchorY) / stretchFactor);
		vec2 sourceUv = vec2(restingUv.x, mix(restingUv.y, stretchedY, aboveAnchor));
		sourceUv = clamp(sourceUv, vec2(0.001), vec2(0.999));
		float branchPosition = restingUv.x * 19.0;
		float branchIndex = floor(branchPosition);
		float branchMix = smoothstep(0.08, 0.92, fract(branchPosition));
		float phaseOrigin = uPhase / 6.283185307;
		float branchSeed =
			fract(sin((branchIndex + 0.37) * 12.9898) * 4.1414 + 0.5);
		float nextBranchSeed =
			fract(sin((branchIndex + 1.37) * 12.9898) * 4.1414 + 0.5);
		float branchPhase =
			fract(mix(branchSeed, nextBranchSeed, branchMix) + phaseOrigin);
		float phaseA = fract((uTime * 4.0) + branchPhase);
		float phaseB = fract(phaseA + 0.5);
		float branchWave =
			sin((restingUv.y * 43.9823) + (phaseA * 6.283185307) + (uPhase * 0.73));
		float oppositeWave =
			sin((restingUv.y * 56.5487) + (phaseB * 6.283185307) - (uPhase * 0.61));

		vec2 uvA = sourceUv + vec2(branchWave * 0.0048, -phaseA * 0.030);
		vec2 uvB = sourceUv + vec2(oppositeWave * 0.0048, -phaseB * 0.030);
		uvA = clamp(uvA, vec2(0.001), vec2(0.999));
		uvB = clamp(uvB, vec2(0.001), vec2(0.999));

		float maskA = texture2D(uMaskSampler, uvA).g;
		float maskB = texture2D(uMaskSampler, uvB).g;
		float pulseA = sin(phaseA * 3.141592654);
		float pulseB = sin(phaseB * 3.141592654);
		float weightA = pulseA * pulseA * maskA;
		float weightB = pulseB * pulseB * maskB;
		float totalWeight = max(weightA + weightB, 0.0001);

		vec4 resting = boundedSampler(uMainSampler, restingUv);
		vec4 sampleA = boundedSampler(uMainSampler, uvA);
		vec4 sampleB = boundedSampler(uMainSampler, uvB);
		vec4 animated =
			((sampleA * weightA) + (sampleB * weightB)) / totalWeight;
		float sourceSelected = texture2D(uMaskSampler, sourceUv).b;
		gl_FragColor = mix(resting, animated, sourceSelected * min(1.0, totalWeight));
	}
`;

type MaskPlan = {
	selected: Uint8Array;
	motion: Uint8Array;
	anchor: Uint8Array;
};

const maskPlans = new Map<string, MaskPlan>();

type CrownFireState = {
	sprite: SpriteHandle;
	group: GroupHandle;
	maskSurface?: CanvasSurface;
	filter?: CrownFireFilterController;
	phase: number;
	stretch: number;
	ready: boolean;
	maskErrorLogged: boolean;
	flowTime: number;
	lastSyncAt: number;
	greaterPyreStartedAt: number | null;
	greaterPyreDurationMs: number;
};

type CrownFireFilterController = PhaserTypes.Filters.Controller & {
	maskTexture: PhaserTypes.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
	time: number;
	phase: number;
	stretch: number;
};

function smoothstep(value: number): number {
	const x = Math.max(0, Math.min(1, value));
	return x * x * (3 - 2 * x);
}

function getGreaterPyreIntensity(state: CrownFireState, currentTime: number): number {
	if (state.greaterPyreStartedAt === null || state.greaterPyreDurationMs <= 0) {
		return 0;
	}
	const elapsed = currentTime - state.greaterPyreStartedAt;
	const duration = state.greaterPyreDurationMs;
	if (elapsed <= 0 || elapsed >= duration) {
		return 0;
	}
	const attackEnd = Math.min(GREATER_PYRE_ATTACK_MS, duration);
	const releaseStart = Math.max(attackEnd, duration - GREATER_PYRE_RELEASE_MS);
	const attack = smoothstep(elapsed / attackEnd);
	const release =
		elapsed <= releaseStart
			? 1
			: 1 - smoothstep((elapsed - releaseStart) / (duration - releaseStart));
	return Math.min(attack, release);
}

function createPolygonMask(points: Point[], width: number, height: number): PolygonMask {
	const scaledPoints = points.map(({ x, y }) => ({
		x: (x / CARD_SIZE.width) * width,
		y: (y / CARD_SIZE.height) * height,
	}));
	const Polygon = tryGetPhaser()?.Geom?.Polygon;
	if (Polygon) {
		return new Polygon(scaledPoints);
	}

	return {
		contains: (x: number, y: number) => {
			let inside = false;
			for (
				let current = 0, previous = scaledPoints.length - 1;
				current < scaledPoints.length;
				previous = current++
			) {
				const currentPoint = scaledPoints[current];
				const previousPoint = scaledPoints[previous];
				const crossesY = currentPoint.y > y !== previousPoint.y > y;
				const boundaryX =
					((previousPoint.x - currentPoint.x) * (y - currentPoint.y)) /
						(previousPoint.y - currentPoint.y) +
					currentPoint.x;
				if (crossesY && x < boundaryX) {
					inside = !inside;
				}
			}
			return inside;
		},
	};
}

function buildMaskPlan(width: number, height: number): MaskPlan {
	const areaMask = createPolygonMask(AREA_FIRE_POLYGON, width, height);
	const pixelCount = width * height;
	const selected = new Uint8Array(pixelCount);
	const motion = new Uint8Array(pixelCount);
	const anchor = new Uint8Array(pixelCount);
	const bottomByX = new Int16Array(width);
	bottomByX.fill(-1);

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (areaMask.contains(x, y)) {
				selected[y * width + x] = 1;
				bottomByX[x] = y;
			}
		}
	}

	const fadeLength = Math.max(1, (FIRE_ROOT_FADE_PX / CARD_SIZE.height) * height);
	const normalizedHeight = Math.max(1, height - 1);
	const anchorByX = new Uint8Array(width);
	for (let x = 0; x < width; x++) {
		const bottomY = bottomByX[x];
		if (bottomY >= 0) {
			anchorByX[x] = Math.round((1 - bottomY / normalizedHeight) * 255);
		}
	}
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const index = y * width + x;
			const bottomY = bottomByX[x];
			if (bottomY < 0) {
				continue;
			}
			anchor[index] = anchorByX[x];
			if (!selected[index]) {
				continue;
			}
			const distance = bottomY - y;
			if (distance <= 0) {
				motion[index] = 0;
				continue;
			}
			const edge = Math.max(0, Math.min(1, distance / fadeLength));
			const smoothed = edge * edge * (3 - 2 * edge);
			motion[index] = Math.round(smoothed * 255);
		}
	}

	return { selected, motion, anchor };
}

function getMaskPlan(width: number, height: number): MaskPlan {
	const key = `${width}x${height}`;
	let plan = maskPlans.get(key);
	if (!plan) {
		plan = buildMaskPlan(width, height);
		maskPlans.set(key, plan);
	}
	return plan;
}

function attachCardboardFilter(
	sprite: SpriteHandle,
	mask: CanvasSurface,
	phase: number,
): CrownFireFilterController | undefined {
	const Phaser = tryGetPhaser();
	if (!Phaser) {
		return;
	}

	const nativeSprite = unwrap<PhaserTypes.GameObjects.Sprite>(sprite);
	nativeSprite.enableFilters();
	if (!nativeSprite.filterCamera || !nativeSprite.filters) {
		return;
	}

	const renderer = nativeSprite.scene.renderer as unknown as {
		renderNodes: PhaserTypes.Renderer.WebGL.RenderNodes.RenderNodeManager;
	};
	const renderNodes = renderer.renderNodes;
	if (!renderNodes.hasNode(FILTER_NODE)) {
		class CrownFireFilterNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
			constructor(manager: PhaserTypes.Renderer.WebGL.RenderNodes.RenderNodeManager) {
				super(FILTER_NODE, manager, undefined, CROWN_FIRE_FRAGMENT);
			}

			setupTextures(
				controller: PhaserTypes.Filters.Controller,
				textures: PhaserTypes.Renderer.WebGL.Wrappers.WebGLTextureWrapper[],
			): void {
				textures[1] = (controller as CrownFireFilterController).maskTexture;
			}

			setupUniforms(controller: PhaserTypes.Filters.Controller): void {
				const crown = controller as CrownFireFilterController;
				this.programManager.setUniform('uMaskSampler', 1);
				this.programManager.setUniform('uTime', crown.time);
				this.programManager.setUniform('uPhase', crown.phase);
				this.programManager.setUniform('uStretch', crown.stretch);
			}
		}
		renderNodes.addNodeConstructor(FILTER_NODE, CrownFireFilterNode);
	}

	const maskFrame = nativeSprite.scene.textures.getFrame(mask.key);
	if (!maskFrame?.glTexture) {
		throw new Error('Abolished crown fire mask has no WebGL texture');
	}
	const controller = new Phaser.Filters.Controller(
		nativeSprite.filterCamera,
		FILTER_NODE,
	) as CrownFireFilterController;
	controller.maskTexture = maskFrame.glTexture;
	controller.time = 0;
	controller.phase = phase;
	controller.stretch = 0;
	controller.setPaddingOverride(0, -GREATER_PYRE_TOP_PADDING_PX, 0, 0);
	nativeSprite.filters.internal.add(controller);
	return controller;
}

export class AbolishedCrownFire {
	private readonly states = new WeakMap<Creature, CrownFireState>();
	private readonly game: Game;

	constructor(game: Game) {
		this.game = game;
	}

	private prepare(state: CrownFireState): boolean {
		if (state.ready) {
			return true;
		}

		if (!this.game.gameEngine.supportsShaders) {
			state.ready = true;
			return true;
		}

		const sprite = state.sprite;
		if (sprite.key !== 'Abolished') {
			return false;
		}
		const frameInfo = extractTextureFrameInfo(
			sprite.texture as unknown as Parameters<typeof extractTextureFrameInfo>[0],
		);
		if (!frameInfo || frameInfo.width <= 0 || frameInfo.height <= 0) {
			return false;
		}

		const { width, height } = frameInfo;
		const plan = getMaskPlan(width, height);
		let mask: CanvasSurface | undefined;

		try {
			mask = createGameCanvasSurface(this.game, width, height);
			const maskContext = mask.ctx;
			maskContext.clearRect(0, 0, width, height);
			const maskPixels = maskContext.createImageData(width, height);
			for (let index = 0; index < plan.selected.length; index++) {
				const selected = plan.selected[index];
				const motion = plan.motion[index];
				const anchor = plan.anchor[index];
				if (anchor === 0) {
					continue;
				}
				const sourceIndex = index * 4;
				maskPixels.data[sourceIndex] = anchor;
				maskPixels.data[sourceIndex + 1] = motion;
				maskPixels.data[sourceIndex + 2] = selected ? 255 : 0;
				maskPixels.data[sourceIndex + 3] = 255;
			}

			maskContext.putImageData(maskPixels, 0, 0);
			mask.commit();
			const filter = attachCardboardFilter(sprite, mask, state.phase);
			if (!filter) {
				mask.destroy();
				state.ready = true;
				return true;
			}
			state.maskSurface = mask;
			state.filter = filter;
			state.ready = true;
			return true;
		} catch (error) {
			mask?.destroy();
			if (!state.maskErrorLogged) {
				state.maskErrorLogged = true;
				console.warn('[Abolished] Failed to initialize crown fire:', error);
			}
			return false;
		}
	}

	private sync(state: CrownFireState): void {
		const currentTime = now();
		const elapsed = Math.max(0, currentTime - state.lastSyncAt);
		const intensity = getGreaterPyreIntensity(state, currentTime);
		const speed = FIRE_BASE_SPEED + (GREATER_PYRE_FIRE_SPEED - FIRE_BASE_SPEED) * intensity;
		state.flowTime = (state.flowTime + (elapsed / CROWN_FIRE_LOOP_MS) * speed) % 1;
		state.lastSyncAt = currentTime;
		state.stretch = intensity * GREATER_PYRE_STRETCH;
		if (state.filter) {
			state.filter.time = state.flowTime;
			state.filter.stretch = state.stretch;
		}
	}

	boostGreaterPyre(creature: Creature, durationMs = GREATER_PYRE_DURATION_MS): void {
		const state = this.states.get(creature);
		if (!state) {
			return;
		}
		this.sync(state);
		state.greaterPyreStartedAt = now();
		state.greaterPyreDurationMs = Math.max(0, durationMs);
	}

	init(creature: Creature, spriteRef?: SpriteHandle): void {
		if (creature.name !== 'Abolished' || creature.temp) {
			return;
		}

		const sprite = creature.creatureSprite?.sprite ?? spriteRef;
		const group = (sprite?.parent as GroupHandle | undefined) ?? creature.creatureSprite?.grp;
		if (!sprite || !group) {
			return;
		}

		const existing = this.states.get(creature);
		if (existing) {
			const attached =
				existing.sprite === sprite &&
				existing.group === group &&
				(!existing.filter || existing.filter.active);
			if (attached) {
				return;
			}
			this.dispose(creature);
		}

		const state: CrownFireState = {
			sprite,
			group,
			phase: Math.random() * Math.PI * 2,
			stretch: 0,
			ready: false,
			maskErrorLogged: false,
			flowTime: 0,
			lastSyncAt: now(),
			greaterPyreStartedAt: null,
			greaterPyreDurationMs: 0,
		};
		this.states.set(creature, state);
		this.prepare(state);
		this.sync(state);
	}

	tick(creature: Creature): void {
		const state = this.states.get(creature);
		if (!state) {
			return;
		}

		const sprite = creature.creatureSprite?.sprite ?? state.sprite;
		const group = (sprite?.parent as GroupHandle | undefined) ?? creature.creatureSprite?.grp;
		if (!sprite || !group || state.sprite.active === false || state.group.active === false) {
			this.dispose(creature);
			return;
		}
		if (
			sprite !== state.sprite ||
			group !== state.group ||
			(state.filter && !state.filter.active)
		) {
			this.dispose(creature);
			this.init(creature, sprite);
			return;
		}

		this.prepare(state);
		this.sync(state);
	}

	dispose(creature: Creature): void {
		const state = this.states.get(creature);
		if (!state) {
			return;
		}

		const nativeSprite = unwrap<PhaserTypes.GameObjects.Sprite>(state.sprite);
		if (state.filter && nativeSprite.filters?.internal.list.includes(state.filter)) {
			nativeSprite.filters.internal.remove(state.filter);
		}
		state.maskSurface?.destroy();
		this.states.delete(creature);
	}
}
