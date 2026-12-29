import { describe, expect, jest, test } from '@jest/globals';

import registerAbolishedAbilities from '../../abilities/Abolished';
import {
	Animations,
	GREATER_PYRE_FLARE_HOLD_MS,
	GREATER_PYRE_FLARE_SETTLE_MS,
	GREATER_PYRE_FLARE_TOWER_MS,
} from '../../animations';
import { Creature } from '../../creature';
import type Game from '../../game';
import { Hex } from '../../utility/hex';
import type { Trap } from '../../utility/trap';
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
	paddingOverride: { x: number; y: number; width: number; height: number };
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
		expect(controller.paddingOverride).toEqual({ x: 0, y: 0, width: 0, height: 0 });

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

	test('Greater Pyre keeps Abolished facing (all-around area cast)', () => {
		const abilities: Record<string, unknown[]> = {};
		const game = {
			abilities,
			animations: { boostAbolishedGreaterPyre: jest.fn() },
			registerSnapshotEffectBehavior: jest.fn(),
		} as unknown as Game;
		registerAbolishedAbilities(game);

		const greaterPyre = abilities['42ei5e6'][3] as { keepFacing?: boolean };
		expect(greaterPyre.keepFacing).toBe(true);
	});

	test('Greater Pyre defers its crown boost to activate (sync with the firewall raise)', () => {
		const boostAbolishedGreaterPyre = jest.fn();
		const abilities: Record<string, unknown[]> = {};
		const game = {
			abilities,
			animations: { boostAbolishedGreaterPyre },
			registerSnapshotEffectBehavior: jest.fn(),
		} as unknown as Game;
		registerAbolishedAbilities(game);

		const greaterPyre = abilities['42ei5e6'][3] as {
			getAnimationData: (this: { creature: Creature }) => { noTilt: boolean; sound: string };
		};
		const creature = { name: 'Abolished' } as Creature;
		const animationData = greaterPyre.getAnimationData.call({ creature });

		// Windup start must NOT raise the crown early; activate() boosts it
		// in the same tick the firewall flare launches (covered by the
		// upgraded/base Greater Pyre tests below).
		expect(boostAbolishedGreaterPyre).not.toHaveBeenCalled();
		expect(animationData.noTilt).toBe(true);
		expect(animationData.sound).toBe('sounds/pyre');
	});

	test('Fiery Touch casts with the fireball sound; Bonfire Spring casts silent', () => {
		const abilities: Record<string, unknown[]> = {};
		const game = {
			abilities,
			animations: {},
			registerSnapshotEffectBehavior: jest.fn(),
		} as unknown as Game;
		registerAbolishedAbilities(game);

		type WithAnimationData = {
			getAnimationData: () => { sound: string };
		};
		const [fieryTouch, bonfireSpring] = abilities['42ei5e6'].slice(1, 3) as WithAnimationData[];

		// No default swing2 hit for either ability: Fiery Touch throws a
		// fireball; Bonfire Spring's cast swing is replaced by the teleport
		// curtain whooshes at both ends of the jump.
		expect(fieryTouch.getAnimationData().sound).toBe('sounds/fireball');
		expect(bonfireSpring.getAnimationData().sound).toBe('');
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

describe('Abolished upgraded Greater Pyre firewalls', () => {
	type GreaterPyreAbilityUnderTest = {
		activate: (this: GreaterPyreAbilityUnderTest) => void;
		creature: Creature;
		damages: { burn: number };
		end: jest.Mock;
		getTargets: jest.Mock;
		isUpgraded: jest.Mock;
	};

	const makeInstance = <T extends object>(prototype: object, props: Record<string, unknown>): T => {
		const instance = Object.create(prototype) as T;
		Object.assign(instance, props);
		return instance;
	};

	const setupPyre = (upgraded: boolean) => {
		const flareGreaterPyreFirewalls = jest.fn(() => Promise.resolve());
		const boostAbolishedGreaterPyre = jest.fn();
		const game = {
			abilities: {} as Record<string, unknown[]>,
			animations: {
				boostAbolishedGreaterPyre,
				flareGreaterPyreFirewalls,
			},
			creatures: {} as Record<number, unknown>,
			effectId: 1,
			effects: [] as unknown[],
			grid: { queryHexes: jest.fn() },
			registerSnapshotEffectBehavior: jest.fn(),
			traps: [] as unknown[],
			turn: 1,
		};
		registerAbolishedAbilities(game as unknown as Game);

		const enemy = makeInstance<Creature>(Creature.prototype, {
			id: 7,
			name: 'Swampler',
			team: 1,
			type: 'G2',
			addEffect: jest.fn(),
			takeDamage: jest.fn(),
		});

		const makeHex = (x: number, y: number, creature?: Creature) => {
			const hex = makeInstance<Hex>(Hex.prototype, { x, y });
			// Hex.creature is a prototype accessor (setter is a no-op), so shadow
			// it with an own data property.
			Object.defineProperty(hex, 'creature', { value: creature, configurable: true });
			const trap = {
				type: 'bonfire-spring',
				x,
				y,
				hex,
				effects: [] as unknown[],
				destroy: jest.fn(),
			};
			// Hex.trap is likewise a getter-only prototype accessor.
			Object.defineProperty(hex, 'trap', { value: trap, configurable: true });
			(hex as unknown as { createTrap: jest.Mock }).createTrap = jest.fn(
				(_type: string, effects: unknown[]) => {
					trap.effects = effects;
					game.traps.push(trap);
					return trap;
				},
			);
			return { hex, trap };
		};

		const empty = makeHex(5, 4);
		const occupied = makeHex(6, 4, enemy);

		const crea = makeInstance<Creature>(Creature.prototype, {
			id: 42,
			name: 'Abolished',
			team: 0,
			type: 'P7',
			player: { id: 0 },
			adjacentHexes: jest.fn(() => [empty.hex, occupied.hex]),
			addEffect: jest.fn(),
			hint: jest.fn(),
		});
		game.creatures[crea.id] = crea;

		const ability = game.abilities['42ei5e6'][3] as unknown as GreaterPyreAbilityUnderTest;
		ability.creature = crea;
		ability.damages = { burn: 20 };
		ability.end = jest.fn();
		ability.isUpgraded = jest.fn(() => upgraded);
		ability.getTargets = jest.fn(() => [{ target: enemy, hexesHit: 1 }]);

		return {
			ability,
			boostAbolishedGreaterPyre,
			crea,
			empty,
			enemy,
			flareGreaterPyreFirewalls,
			game,
			occupied,
		};
	};

	test('lays transient fire on occupied hexes and lingering firewalls on empty ones', async () => {
		const { ability, boostAbolishedGreaterPyre, crea, empty, flareGreaterPyreFirewalls, occupied } =
			setupPyre(true);

		ability.activate.call(ability);
		await Promise.resolve();
		await Promise.resolve();

		expect(ability.damages.burn).toBe(20);
		expect(flareGreaterPyreFirewalls).toHaveBeenCalledWith([empty.trap, occupied.trap]);
		// Crown raises and comes down with the firewall flare: boosted in the
		// same activate tick, stretched over the flare timeline.
		expect(boostAbolishedGreaterPyre).toHaveBeenCalledWith(
			crea,
			GREATER_PYRE_FLARE_TOWER_MS + GREATER_PYRE_FLARE_HOLD_MS + GREATER_PYRE_FLARE_SETTLE_MS,
		);

		const emptyCreate = (empty.hex as unknown as { createTrap: jest.Mock }).createTrap;
		const occupiedCreate = (occupied.hex as unknown as { createTrap: jest.Mock }).createTrap;
		expect(emptyCreate).toHaveBeenCalledTimes(1);
		expect(occupiedCreate).toHaveBeenCalledTimes(1);

		const [emptyType, emptyEffects, , emptyOpts] = emptyCreate.mock.calls[0];
		const [occupiedType, occupiedEffects, , occupiedOpts] = occupiedCreate.mock.calls[0];
		expect(emptyType).toBe('bonfire-spring');
		expect(occupiedType).toBe('bonfire-spring');
		for (const opts of [emptyOpts, occupiedOpts] as Array<Record<string, unknown>>) {
			expect(opts.turnLifetime).toBe(1);
			expect(opts.fullTurnLifetime).toBe(true);
			expect(opts.destroyAnimation).toBe('shrinkDown');
			expect(opts.sourceAbility).toBe(ability);
		}

		const emptyEffect = emptyEffects[0] as {
			snapshotBehaviorId?: string;
			snapshotBehaviorData?: Record<string, unknown>;
			requireFn: (this: unknown) => boolean;
			trap?: unknown;
		};
		const occupiedEffect = occupiedEffects[0] as typeof emptyEffect;
		expect(emptyEffect.snapshotBehaviorId).toBe('abolished.greater-pyre-effect.v1');
		expect(emptyEffect.snapshotBehaviorData).toMatchObject({
			attackerId: 42,
			damages: { burn: 10 },
			transient: false,
		});
		expect(occupiedEffect.snapshotBehaviorData).toMatchObject({ transient: true });

		// Settled: occupied flame vanishes, empty firewall lingers and can fire.
		expect(occupied.trap.destroy).toHaveBeenCalledTimes(1);
		expect(empty.trap.destroy).not.toHaveBeenCalled();
		emptyEffect.trap = { hex: { creature: { type: 'G2' } } };
		expect(emptyEffect.requireFn.call(emptyEffect)).toBe(true);
	});

	test('base Greater Pyre lays transient firewalls on all adjacent hexes', async () => {
		const { ability, boostAbolishedGreaterPyre, crea, empty, flareGreaterPyreFirewalls, occupied } =
			setupPyre(false);

		ability.activate.call(ability);
		await Promise.resolve();
		await Promise.resolve();

		expect(ability.damages.burn).toBe(20);
		expect(flareGreaterPyreFirewalls).toHaveBeenCalledWith([empty.trap, occupied.trap]);
		// Crown boosted over the flare timeline since base now also flares.
		expect(boostAbolishedGreaterPyre).toHaveBeenCalledWith(
			crea,
			GREATER_PYRE_FLARE_TOWER_MS + GREATER_PYRE_FLARE_HOLD_MS + GREATER_PYRE_FLARE_SETTLE_MS,
		);

		const emptyCreate = (empty.hex as unknown as { createTrap: jest.Mock }).createTrap;
		const occupiedCreate = (occupied.hex as unknown as { createTrap: jest.Mock }).createTrap;
		expect(emptyCreate).toHaveBeenCalledTimes(1);
		expect(occupiedCreate).toHaveBeenCalledTimes(1);

		const [emptyType, emptyEffects, , emptyOpts] = emptyCreate.mock.calls[0];
		const [occupiedType, occupiedEffects, , occupiedOpts] = occupiedCreate.mock.calls[0];
		expect(emptyType).toBe('bonfire-spring');
		expect(occupiedType).toBe('bonfire-spring');
		for (const opts of [emptyOpts, occupiedOpts] as Array<Record<string, unknown>>) {
			expect(opts.turnLifetime).toBe(1);
			expect(opts.fullTurnLifetime).toBe(true);
			expect(opts.destroyAnimation).toBe('shrinkDown');
			expect(opts.sourceAbility).toBe(ability);
		}

		const emptyEffect = emptyEffects[0] as {
			snapshotBehaviorId?: string;
			snapshotBehaviorData?: Record<string, unknown>;
			requireFn: (this: unknown) => boolean;
			trap?: unknown;
		};
		const occupiedEffect = occupiedEffects[0] as typeof emptyEffect;
		expect(emptyEffect.snapshotBehaviorId).toBe('abolished.greater-pyre-effect.v1');
		expect(emptyEffect.snapshotBehaviorData).toMatchObject({
			attackerId: 42,
			damages: { burn: 10 },
			transient: true,
		});
		expect(occupiedEffect.snapshotBehaviorData).toMatchObject({ transient: true });

		// Settled: all firewalls vanish (base Greater Pyre firewalls are all transient).
		expect(occupied.trap.destroy).toHaveBeenCalledTimes(1);
		expect(empty.trap.destroy).toHaveBeenCalledTimes(1);
		expect(crea.addEffect).toHaveBeenCalled(); // Burning Spirit self-buff still applies
	});

	test('Greater Pyre query asks the grid to keep facing', () => {
		const { ability, game } = setupPyre(true);
		const query = (ability as unknown as { query?: (this: GreaterPyreAbilityUnderTest) => void })
			.query;
		expect(query).toBeDefined();
		query?.call(ability);

		const queryHexes = (game as unknown as { grid: { queryHexes: jest.Mock } }).grid.queryHexes;
		expect(queryHexes).toHaveBeenCalledTimes(1);
		expect(queryHexes.mock.calls[0][0]).toMatchObject({ keepFacing: true });
	});

	test('flare lifts empty lower-row firewalls over units, then restores them', async () => {
		const sprite = {
			active: true,
			originX: 0.5,
			originY: 0.5,
			x: 100,
			y: 200,
			height: 50,
			scaleX: 1,
			scaleY: 1,
			setOrigin: jest.fn(function (
				this: { originX: number; originY: number },
				x: number,
				y: number,
			) {
				this.originX = x;
				this.originY = y;
			}),
		};
		const ownerCreature = { y: 5, creatureSprite: { sprite: { height: 180 } } };
		const makeFlameTrap = (id: number, y: number) => ({
			id,
			y,
			typeOver: false,
			hex: { creature: undefined },
			ownerCreature,
			pauseIdleAnimation: jest.fn(),
			resumeIdleAnimation: jest.fn(),
			pauseIdleScaleAnimation: jest.fn(),
			resumeIdleScaleAnimation: jest.fn(),
			setTypeOver: jest.fn(function (this: { typeOver: boolean }, enabled: boolean) {
				this.typeOver = enabled;
			}),
			getVisualSprites: jest.fn(() => [sprite]),
		});
		const lowerTrap = makeFlameTrap(99, 7); // below Abolished (row 5): in front of him
		const higherTrap = makeFlameTrap(100, 3); // above him: must stay behind him
		const orderCreatureZ = jest.fn();
		const tweenHandle = {
			onComplete: {
				addOnce: (callback: () => void) => callback(),
			},
			onUpdateCallback: jest.fn(),
		};
		tweenHandle.onUpdateCallback.mockReturnValue(tweenHandle);
		const fakeGame = {
			traps: [lowerTrap, higherTrap],
			replayMode: undefined,
			grid: { orderCreatureZ },
			gameEngine: {
				tween: jest.fn(() => ({
					to: jest.fn(() => tweenHandle),
				})),
			},
		};
		const animations = Object.create(Animations.prototype) as Animations;
		(animations as unknown as { game: unknown }).game = fakeGame;

		const flare = animations.flareGreaterPyreFirewalls([
			lowerTrap,
			higherTrap,
		] as unknown as Trap[]);
		// Empty lower-row hex: lifted over the units for the flare
		// (creatureGroup depth couples to the trap owner) so the tower
		// engulfs Abolished. The higher-row flame stays on the ground
		// layer so it never draws over him.
		expect(lowerTrap.setTypeOver).toHaveBeenCalledWith(true, false);
		expect(higherTrap.setTypeOver).not.toHaveBeenCalled();
		expect(orderCreatureZ).toHaveBeenCalled();
		// Only the idle SCALE tweens pause for the flare (alpha/sway keep
		// running); nothing is paused-all/resumed-recreated.
		expect(lowerTrap.pauseIdleScaleAnimation).toHaveBeenCalled();
		expect(lowerTrap.pauseIdleAnimation).not.toHaveBeenCalled();
		expect(lowerTrap.resumeIdleAnimation).not.toHaveBeenCalled();

		await flare;
		expect(lowerTrap.setTypeOver).toHaveBeenCalledWith(false, false);
		expect(lowerTrap.resumeIdleScaleAnimation).toHaveBeenCalled();
		expect(lowerTrap.resumeIdleAnimation).not.toHaveBeenCalled();
		expect(higherTrap.setTypeOver).not.toHaveBeenCalled();
	});

	test('flare holds a lingering Bonfire trap under the owner in the ground layer, then restores it', async () => {
		const sprite = {
			active: true,
			originX: 0.5,
			originY: 0.5,
			x: 100,
			y: 200,
			height: 50,
			scaleX: 1,
			scaleY: 1,
			setOrigin: jest.fn(function (
				this: { originX: number; originY: number },
				x: number,
				y: number,
			) {
				this.originX = x;
				this.originY = y;
			}),
		};
		const ownerCreature = { y: 5, creatureSprite: { sprite: { height: 180 } } };
		const makeFlameTrap = (id: number, y: number) => ({
			id,
			y,
			typeOver: false,
			hex: { creature: undefined as unknown },
			ownerCreature,
			suppressOwnerOverUnits: false,
			syncTypeOverVisual: jest.fn(),
			pauseIdleScaleAnimation: jest.fn(),
			resumeIdleScaleAnimation: jest.fn(),
			setTypeOver: jest.fn(function (this: { typeOver: boolean }, enabled: boolean) {
				this.typeOver = enabled;
			}),
			getVisualSprites: jest.fn(() => [sprite]),
		});
		// The Greater Pyre firewall being flared (front-row empty hex).
		const flareTrap = makeFlameTrap(201, 7);
		// Lingering Bonfire Spring trap under Abolished from an earlier cast:
		// orderCreatureZ normally renders it over him, but during the flare it
		// must stay in the ground layer under the towering walls.
		const underOwnerTrap = {
			...makeFlameTrap(202, 5),
			type: 'bonfire-spring',
			hex: { creature: ownerCreature as unknown },
		};
		// Same trap type under somebody else, and an owner-occupied trap of
		// another type: neither is held down.
		const underEnemyTrap = {
			...makeFlameTrap(203, 5),
			type: 'bonfire-spring',
			hex: { creature: { y: 5 } as unknown },
		};
		const otherTypeTrap = {
			...makeFlameTrap(204, 5),
			type: 'infernal-smoke',
			hex: { creature: ownerCreature as unknown },
		};
		const orderCreatureZ = jest.fn();
		const tweenHandle = {
			onComplete: {
				addOnce: (callback: () => void) => callback(),
			},
			onUpdateCallback: jest.fn(),
		};
		tweenHandle.onUpdateCallback.mockReturnValue(tweenHandle);
		const fakeGame = {
			traps: [flareTrap, underOwnerTrap, underEnemyTrap, otherTypeTrap],
			replayMode: undefined,
			grid: { orderCreatureZ },
			gameEngine: {
				tween: jest.fn(() => ({
					to: jest.fn(() => tweenHandle),
				})),
			},
		};
		const animations = Object.create(Animations.prototype) as Animations;
		(animations as unknown as { game: unknown }).game = fakeGame;

		const flare = animations.flareGreaterPyreFirewalls([flareTrap] as unknown as Trap[]);

		expect(underOwnerTrap.suppressOwnerOverUnits).toBe(true);
		expect(underOwnerTrap.syncTypeOverVisual).toHaveBeenCalledWith(false);
		expect(underEnemyTrap.syncTypeOverVisual).not.toHaveBeenCalled();
		expect(otherTypeTrap.syncTypeOverVisual).not.toHaveBeenCalled();

		await flare;

		expect(underOwnerTrap.suppressOwnerOverUnits).toBe(false);
		// One pass to demote + assign ground depths, one at restore to re-lift.
		expect(orderCreatureZ.mock.calls.length).toBeGreaterThanOrEqual(2);
	});
});
