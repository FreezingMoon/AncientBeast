import { describe, expect, jest, test } from '@jest/globals';

import registerAbolishedAbilities from '../../abilities/Abolished';
import type { Creature } from '../../creature';
import type Game from '../../game';
import { AbolishedCrownFire } from '../../vfx/abolished-fire';

type AbolishedSpriteMock = {
	x: number;
	y: number;
	angle: number;
	key: string;
	alpha: number;
	blendMode: number | null;
	visible: boolean;
	exists: boolean;
	active: boolean;
	originX: number;
	originY: number;
	scaleX: number;
	scaleY: number;
	width: number;
	height: number;
	parent: AbolishedGroupMock;
	texture: {
		frame: { x: number; y: number; width: number; height: number };
		width: number;
		height: number;
		baseTexture?: { source?: CanvasImageSource };
	};
	setOrigin: jest.Mock;
	setPosition: jest.Mock;
	setScale: jest.Mock;
	setTexture: jest.Mock;
	enableFilters: jest.Mock;
	filterCamera: unknown | null;
	filters: {
		internal: {
			list: AbolishedFilterControllerMock[];
			add: (filter: AbolishedFilterControllerMock) => AbolishedFilterControllerMock;
			remove: (filter: AbolishedFilterControllerMock) => void;
		};
	} | null;
	scene: unknown;
	destroy: jest.Mock;
};

type AbolishedGroupMock = {
	children: AbolishedSpriteMock[];
	active: boolean;
	alpha: number;
	add: (sprite: AbolishedSpriteMock) => AbolishedSpriteMock;
	addAt: (sprite: AbolishedSpriteMock, index: number) => AbolishedSpriteMock;
	remove: (sprite: AbolishedSpriteMock, destroy?: boolean) => void;
	getIndex: (sprite: AbolishedSpriteMock) => number;
};

type AbolishedCanvasContextMock = {
	key: string;
	width: number;
	height: number;
	clearRect: jest.Mock;
	drawImage: jest.Mock;
	getImageData: jest.Mock;
	createImageData: jest.Mock;
	putImageData: jest.Mock;
};

type AbolishedFilterControllerMock = {
	active: boolean;
	time: number;
	phase: number;
	stretch: number;
	maskTexture: unknown;
	destroy: () => void;
};

type FilterNodeMock = {
	fragmentSource?: string;
};

const createGroup = (): AbolishedGroupMock =>
	({
		children: [],
		active: true,
		alpha: 1,
		add(sprite: AbolishedSpriteMock) {
			return this.addAt(sprite, this.children.length);
		},
		addAt(sprite: AbolishedSpriteMock, index: number) {
			this.children = this.children.filter((child) => child !== sprite);
			const clamped = Math.max(0, Math.min(index, this.children.length));
			this.children.splice(clamped, 0, sprite);
			sprite.parent = this;
			return sprite;
		},
		remove(sprite: AbolishedSpriteMock, destroy?: boolean) {
			this.children = this.children.filter((child) => child !== sprite);
			if (destroy) {
				sprite.destroy();
			}
		},
		getIndex(sprite: AbolishedSpriteMock) {
			return this.children.indexOf(sprite);
		},
	} as AbolishedGroupMock);

const createSprite = (
	group: AbolishedGroupMock,
	x: number,
	y: number,
	key: string,
	scaleX: 1 | -1 = 1,
): AbolishedSpriteMock => {
	const sprite = {
		x,
		y,
		angle: 0,
		key,
		alpha: 1,
		blendMode: null,
		visible: true,
		exists: true,
		active: true,
		originX: 0.5,
		originY: 1,
		scaleX,
		scaleY: 1,
		width: 120,
		height: 180,
		parent: group,
		filterCamera: {},
		filters: {
			internal: {
				list: [],
				add(filter: AbolishedFilterControllerMock) {
					this.list.push(filter);
					return filter;
				},
				remove(filter: AbolishedFilterControllerMock) {
					this.list = this.list.filter((item) => item !== filter);
					filter.destroy();
				},
			},
		},
		scene: {},
		texture: {
			frame: { x: 0, y: 0, width: 120, height: 180 },
			width: 120,
			height: 180,
		},
		setOrigin: jest.fn((originX: number, originY: number) => {
			sprite.originX = originX;
			sprite.originY = originY;
			return sprite;
		}),
		setPosition: jest.fn((nextX: number, nextY: number) => {
			sprite.x = nextX;
			sprite.y = nextY;
			return sprite;
		}),
		setScale: jest.fn((nextScaleX: number, nextScaleY: number = nextScaleX) => {
			sprite.scaleX = nextScaleX;
			sprite.scaleY = nextScaleY;
			return sprite;
		}),
		setTexture: jest.fn((nextKey: string) => {
			sprite.key = nextKey;
			return sprite;
		}),
		enableFilters: jest.fn(() => sprite),
		destroy: jest.fn(() => {
			sprite.active = false;
			sprite.exists = false;
			sprite.parent.children = sprite.parent.children.filter((child) => child !== sprite);
		}),
	} as AbolishedSpriteMock;
	return sprite;
};

const createGame = (supportsShaders = true) => {
	const canvasContexts: AbolishedCanvasContextMock[] = [];
	const textureFrames = new Map<string, { glTexture: { key: string } }>();
	const nodeConstructors = new Map<string, new (manager: unknown) => FilterNodeMock>();
	let surfaceId = 0;
	const renderNodes = {
		hasNode: (name: string) => nodeConstructors.has(name),
		addNodeConstructor: (name: string, constructor: new (manager: unknown) => FilterNodeMock) => {
			nodeConstructors.set(name, constructor);
		},
	};
	const textures = {
		createCanvas: jest.fn((_key: string, width: number, height: number) =>
			createCanvasTexture(width, height),
		),
		getFrame: jest.fn((key: string) => textureFrames.get(key) ?? null),
		remove: jest.fn((key: string) => textureFrames.delete(key)),
	};
	const createCanvasTexture = (width: number, height: number) => {
		const key = `__abolished_test_${surfaceId++}`;
		const data = new Uint8ClampedArray(width * height * 4);
		for (let index = 0; index < data.length; index += 4) {
			data[index] = 210;
			data[index + 1] = 80;
			data[index + 2] = 190;
			data[index + 3] = 255;
		}
		if (canvasContexts.length === 0 && width === 120 && height === 180) {
			const edgeX = Math.round((70 / 270) * width);
			const edgeY = Math.floor((145 / 277) * height);
			const edgeIndex = (edgeY * width + edgeX) * 4;
			data[edgeIndex] = 80;
			data[edgeIndex + 1] = 70;
			data[edgeIndex + 2] = 60;
		}
		const imageData = { data, width, height };
		const context: AbolishedCanvasContextMock = {
			key,
			width,
			height,
			clearRect: jest.fn(),
			drawImage: jest.fn(),
			getImageData: jest.fn(() => imageData),
			createImageData: jest.fn((imageWidth: number, imageHeight: number) => ({
				data: new Uint8ClampedArray(imageWidth * imageHeight * 4),
			})),
			putImageData: jest.fn((next: { data: Uint8ClampedArray }) => {
				data.set(next.data);
			}),
		};
		canvasContexts.push(context);
		textureFrames.set(key, { glTexture: { key } });
		return {
			key,
			canvas: { width, height } as HTMLCanvasElement,
			getContext: () => context,
			refresh: jest.fn(),
		};
	};
	const bindSprite = (sprite: AbolishedSpriteMock, filtersAvailable = true) => {
		sprite.scene = {
			renderer: { renderNodes },
			textures,
		};
		if (!filtersAvailable) {
			sprite.filterCamera = null;
			sprite.filters = null;
		}
		return sprite;
	};
	const game = {
		Phaser: {
			textures,
		},
		gameEngine: {
			supportsShaders,
			add: {},
		},
	};
	return { game, canvasContexts, nodeConstructors, bindSprite };
};

type GameBundle = ReturnType<typeof createGame>;

const createCreature = (
	bundle: GameBundle,
	scaleX: 1 | -1 = -1,
	textureReady = true,
	filtersAvailable = true,
) => {
	const group = createGroup();
	const sprite = bundle.bindSprite(
		createSprite(group, 24, 60, 'Abolished', scaleX),
		filtersAvailable,
	);
	group.add(sprite);
	if (textureReady) {
		sprite.texture.baseTexture = {
			source: { width: 120, height: 180 } as unknown as CanvasImageSource,
		};
	}
	const setCardboardVisualTexture = jest.fn((textureKey: string) => {
		if (creatureSprite.xrayAlpha <= 0) {
			sprite.setTexture(textureKey);
		}
	});
	const restoreCardboardVisualTexture = jest.fn((textureKey: string) => {
		if (sprite.key === textureKey && creatureSprite.xrayAlpha <= 0) {
			sprite.setTexture('Abolished');
		}
	});
	const creatureSprite = {
		sprite,
		grp: group,
		xrayAlpha: 0,
		setCardboardVisualTexture,
		restoreCardboardVisualTexture,
	};
	const creature = {
		name: 'Abolished',
		temp: false,
		team: 0,
		id: 42,
		creatureSprite,
	} as unknown as Creature;
	return {
		creature,
		group,
		sprite,
		setCardboardVisualTexture,
		restoreCardboardVisualTexture,
	};
};

const channelAt = (
	context: AbolishedCanvasContextMock,
	x: number,
	y: number,
): { red: number; green: number; blue: number } => {
	const image = context.putImageData.mock.calls[0]?.[0] as { data: Uint8ClampedArray } | undefined;
	const index = (y * context.width + x) * 4;
	return {
		red: image?.data[index] ?? 0,
		green: image?.data[index + 1] ?? 0,
		blue: image?.data[index + 2] ?? 0,
	};
};

const alphaAt = (context: AbolishedCanvasContextMock, x: number, y: number): number => {
	const image = context.putImageData.mock.calls[0]?.[0] as { data: Uint8ClampedArray } | undefined;
	return image?.data[(y * context.width + x) * 4 + 3] ?? 0;
};

describe('Abolished cardboard flame', () => {
	test('animates the cardboard sprite through one filter without replacing its texture', () => {
		const bundle = createGame(true);
		const { game, canvasContexts, nodeConstructors } = bundle;
		const fire = new AbolishedCrownFire(game as never);
		const { creature, group, sprite, setCardboardVisualTexture } = createCreature(bundle);

		fire.init(creature, sprite as never);

		expect(group.children).toEqual([sprite]);
		expect(sprite.visible).toBe(true);
		expect(sprite.setTexture).not.toHaveBeenCalled();
		expect(setCardboardVisualTexture).not.toHaveBeenCalled();
		expect(sprite.enableFilters).toHaveBeenCalledTimes(1);
		expect(sprite.filters?.internal.list).toHaveLength(1);
		const controller = sprite.filters?.internal.list[0] as AbolishedFilterControllerMock;
		expect(controller).toBeDefined();
		expect(controller.time).toEqual(expect.any(Number));

		const Node = nodeConstructors.get('FilterAbolishedCrownFireGreaterPyreStretchV11');
		expect(Node).toBeDefined();
		const node = new (Node as new (manager: unknown) => FilterNodeMock)({});
		const source = node.fragmentSource ?? '';
		expect(source).toContain('uniform float uStretch');
		expect(source).toContain('anchorY = texture2D(uMaskSampler, anchorUv).r');
		expect(source).toContain('(restingUv.y - anchorY) / stretchFactor');
		expect(source).toContain('float sourceSelected = texture2D(uMaskSampler, sourceUv).b');
		expect(source).toContain('mix(restingUv.y, stretchedY, aboveAnchor)');
		expect(source).toContain('branchPosition = restingUv.x * 19.0');
		expect(source).toContain('branchMix = smoothstep(0.08, 0.92, fract(branchPosition))');
		expect(source).toContain('branchSeed =');
		expect(source).toContain('phaseA = fract((uTime * 4.0) + branchPhase)');
		expect(source).toContain('phaseB = fract(phaseA + 0.5)');
		expect(source).toContain('-phaseA * 0.030');
		expect(source).toContain('-phaseB * 0.030');
		expect(source).toContain('weightA = pulseA * pulseA * maskA');
		expect(source).toContain('weightB = pulseB * pulseB * maskB');
		expect(source).toContain('sourceSelected * min(1.0, totalWeight)');
		expect(source).toContain('boundedSampler(uMainSampler, restingUv)');
		expect(source).not.toMatch(/,\s*\)/);

		expect(canvasContexts).toHaveLength(1);
		const [maskContext] = canvasContexts;
		expect(maskContext.width).toBe(sprite.texture.width);
		expect(maskContext.height).toBe(sprite.texture.height);
		expect(maskContext.createImageData).toHaveBeenCalledTimes(1);
		const width = sprite.texture.width;
		const height = sprite.texture.height;
		for (const firePoint of [
			{ x: 40, y: 95 },
			{ x: 95, y: 120 },
			{ x: 105, y: 82 },
			{ x: 225, y: 82 },
			{ x: 225, y: 120 },
			{ x: 255, y: 95 },
		]) {
			const x = Math.round((firePoint.x / 270) * width);
			const y = Math.floor((firePoint.y / 277) * height);
			const channels = channelAt(maskContext, x, y);
			expect(channels.green).toBeGreaterThan(0);
			expect(channels.blue).toBe(255);
			expect(alphaAt(maskContext, x, y)).toBe(255);
		}

		const outerHead = channelAt(
			maskContext,
			Math.round((40 / 270) * width),
			Math.floor((95 / 277) * height),
		);
		expect(outerHead.blue).toBe(255);
		expect(
			alphaAt(maskContext, Math.round((40 / 270) * width), Math.floor((95 / 277) * height)),
		).toBe(255);
		const outerRump = channelAt(
			maskContext,
			Math.round((255 / 270) * width),
			Math.floor((95 / 277) * height),
		);
		expect(outerRump.blue).toBe(255);
		expect(
			alphaAt(maskContext, Math.round((255 / 270) * width), Math.floor((95 / 277) * height)),
		).toBe(255);
		for (const rootPoint of [
			{ x: 55, y: 132 },
			{ x: 120, y: 115 },
			{ x: 245, y: 132 },
			{ x: 255, y: 136 },
		]) {
			const x = Math.round((rootPoint.x / 270) * width);
			const y = Math.floor((rootPoint.y / 277) * height);
			expect(channelAt(maskContext, x, y).green).toBeLessThan(255);
			expect(channelAt(maskContext, x, y).blue).toBe(255);
		}
		for (const protectedPoint of [
			{ x: 55, y: 151 },
			{ x: 37, y: 148 },
			{ x: 95, y: 138 },
			{ x: 160, y: 138 },
			{ x: 225, y: 145 },
		]) {
			const x = Math.round((protectedPoint.x / 270) * width);
			const y = Math.floor((protectedPoint.y / 277) * height);
			const channels = channelAt(maskContext, x, y);
			expect(channels.green).toBe(0);
			expect(channels.blue).toBe(0);
		}

		const headColumnFire = channelAt(
			maskContext,
			Math.round((40 / 270) * width),
			Math.floor((95 / 277) * height),
		);
		const headColumnBody = channelAt(
			maskContext,
			Math.round((40 / 270) * width),
			Math.floor((180 / 277) * height),
		);
		expect(headColumnBody.red).toBe(headColumnFire.red);
		expect(headColumnBody.blue).toBe(0);

		group.alpha = 0.25;
		fire.tick(creature);
		expect(controller.time).toEqual(expect.any(Number));
		expect(sprite.alpha).toBe(1);

		group.alpha = 1;
		(creature.creatureSprite as unknown as { xrayAlpha: number }).xrayAlpha = 0.5;
		sprite.key = '__abolished_xray';
		sprite.x = 38;
		sprite.y = 71;
		sprite.angle = 4;
		fire.tick(creature);
		expect(sprite.filters?.internal.list[0]).toBe(controller);
		expect(sprite.visible).toBe(true);
		expect(sprite.setTexture).not.toHaveBeenCalled();

		fire.dispose(creature);
		expect(sprite.filters?.internal.list).toHaveLength(0);
		expect(sprite.visible).toBe(true);
		expect(game.Phaser.textures.remove).toHaveBeenCalledTimes(1);
	});

	test('runs at 2x and boosts Greater Pyre to 4x with rooted stretch', () => {
		const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
		try {
			const bundle = createGame(true);
			const fire = new AbolishedCrownFire(bundle.game as never);
			const { creature, sprite } = createCreature(bundle);
			fire.init(creature, sprite as never);
			const controller = sprite.filters?.internal.list[0] as AbolishedFilterControllerMock;

			clock.mockReturnValue(1_100);
			fire.tick(creature);
			expect(controller.time).toBeCloseTo(0.025, 6);
			expect(controller.stretch).toBe(0);

			fire.boostGreaterPyre(creature, 1_100);
			clock.mockReturnValue(1_240);
			fire.tick(creature);
			const peakStart = controller.time;
			expect(controller.stretch).toBeCloseTo(0.18, 6);

			clock.mockReturnValue(1_340);
			fire.tick(creature);
			const fourTimesAdvance = controller.time - peakStart;
			expect(fourTimesAdvance).toBeCloseTo(0.05, 6);

			clock.mockReturnValue(2_200);
			fire.tick(creature);
			expect(controller.stretch).toBe(0);
		} finally {
			clock.mockRestore();
		}
	});

	test('Greater Pyre starts its crown boost when the ability animation begins', () => {
		const boostAbolishedGreaterPyre = jest.fn();
		const abilities: Record<string, unknown[]> = {};
		const game = {
			abilities,
			animations: { boostAbolishedGreaterPyre },
			registerSnapshotEffectBehavior: jest.fn(),
		} as unknown as Game;
		registerAbolishedAbilities(game);

		const greaterPyre = abilities['42ei5e6'][3] as {
			getAnimationData: (this: { creature: Creature }) => { noTilt: boolean };
		};
		const creature = { name: 'Abolished' } as Creature;
		const animationData = greaterPyre.getAnimationData.call({ creature });

		expect(boostAbolishedGreaterPyre).toHaveBeenCalledWith(creature);
		expect(animationData.noTilt).toBe(true);
	});

	test('keeps the normal cardboard unchanged on Canvas', () => {
		const bundle = createGame(false);
		const { game, canvasContexts } = bundle;
		const fire = new AbolishedCrownFire(game as never);
		const { creature, group, sprite } = createCreature(bundle, 1);

		fire.init(creature, sprite as never);
		fire.tick(creature);

		expect(group.children).toEqual([sprite]);
		expect(canvasContexts).toHaveLength(0);
		expect(sprite.enableFilters).not.toHaveBeenCalled();
		expect(sprite.setTexture).not.toHaveBeenCalled();
	});

	test('keeps the cardboard visible when filters are unavailable', () => {
		const bundle = createGame(true);
		const { game, canvasContexts } = bundle;
		const fire = new AbolishedCrownFire(game as never);
		const { creature, group, sprite } = createCreature(bundle, -1, true, false);

		fire.init(creature, sprite as never);
		fire.tick(creature);

		expect(canvasContexts).toHaveLength(1);
		expect(group.children).toEqual([sprite]);
		expect(sprite.visible).toBe(true);
		expect(sprite.key).toBe('Abolished');
		expect(sprite.setTexture).not.toHaveBeenCalled();
	});

	test('waits for the real cardboard and creates the mask only once', () => {
		const bundle = createGame(true);
		const { game, canvasContexts } = bundle;
		const fire = new AbolishedCrownFire(game as never);
		const { creature, group, sprite } = createCreature(bundle, -1, false);

		fire.init(creature, sprite as never);
		fire.tick(creature);
		expect(canvasContexts).toHaveLength(0);
		expect(group.children).toHaveLength(1);

		sprite.texture.baseTexture = {
			source: { width: 120, height: 180 } as unknown as CanvasImageSource,
		};
		fire.tick(creature);
		fire.tick(creature);
		expect(canvasContexts).toHaveLength(1);
		expect(group.children).toEqual([sprite]);
		expect(sprite.filters?.internal.list).toHaveLength(1);
	});
});
