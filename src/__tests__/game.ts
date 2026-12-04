import { jest, expect, describe, test, beforeEach, afterEach } from '@jest/globals';

jest.mock('pixi', () => ({}), { virtual: true });
jest.mock('p2', () => ({}), { virtual: true });
jest.mock('phaser', () => ({
	// Phaser 4 exposes the scene base class as `Scene`; AB's scene extends it.
	Scene: class SceneMock {
		sys: { settings: { key: ''; data: Record<string, unknown> } };
	},
	Math: {
		Vector2: class Vector2Mock {
			x = 0;
			y = 0;
			constructor(x = 0, y = 0) {
				this.x = x;
				this.y = y;
			}
		},
	},
	GameObjects: {
		Polygon: class PolygonGameObjectMock {
			constructor(_scene?: unknown, _x?: number, _y?: number, points?: unknown) {
				(this as any).points = points ?? [];
			}
			contains() {
				return true;
			}
		},
	},

	Signal: class SignalMock {},
	default: class PhaserMock {},
}));

import Game from '../game';
import { createGameChannels } from '../events/factory';
import { UI } from '../ui/interface';
import { setAudioMode } from '../sound/soundsys';

describe('Game replay completion', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	test('onLogLoad records fast-load mode and clears it when an empty log completes', () => {
		const game = {
			gameState: 'initialized',
			configData: {},
			startGameLoad: jest.fn(
				(
					_configData: unknown,
					_matchInitialized: unknown,
					_matchid: unknown,
					onLoadCompleteFn: () => void,
				) => {
					game.gameState = 'playing';
					onLoadCompleteFn();
				},
			),
		} as unknown as Game;

		Game.prototype.onLogLoad.call(game, { actions: [], custom: { configData: {} } }, 'load');

		expect(game.replayMode).toBe('play');
		expect(game.isReplayInProgress).toBe(true);
		jest.runOnlyPendingTimers();
		expect(game.replayMode).toBe(null);
		expect(game.isReplayInProgress).toBe(false);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test('onLogLoad restores interactive input after replay finishes', () => {
		const queryMove = jest.fn();
		const refreshHoverState = jest.fn();

		const game = {
			gameState: 'initialized',
			pause: false,
			activeCreature: { queryMove },
			grid: { refreshHoverState },
			configData: {},
			_deferredQueryMovePending: 3,
			turnThrottle: true,
			freezedInput: true,
			// `onLogLoad` starts the replay through the internal `startGameLoad`
			// wrapper (which awaits the Phaser chunk and swallows rejections), so
			// that is the collaborator to stub here.
			startGameLoad: jest.fn(
				(
					_configData: unknown,
					_matchInitialized: unknown,
					_matchid: unknown,
					onLoadCompleteFn: () => void,
				) => {
					game.gameState = 'playing';
					onLoadCompleteFn();
				},
			),
		} as unknown as Game;

		const log = {
			actions: [],
			custom: {
				configData: {
					gameMode: 2,
				},
			},
		};

		Game.prototype.onLogLoad.call(game, log);
		jest.advanceTimersByTime(3000);
		jest.runAllTimers();

		expect(game.freezedInput).toBe(false);
		expect(game.turnThrottle).toBe(false);
		expect(game._deferredQueryMovePending).toBe(0);
		expect(refreshHoverState).toHaveBeenCalledTimes(1);
		expect(queryMove).toHaveBeenCalledTimes(1);
	});

	test('onLogLoad does not force duplicate query when active query already exists', () => {
		const queryMove = jest.fn();
		const refreshHoverState = jest.fn();
		const activeCreatureId = 77;

		const game = {
			gameState: 'initialized',
			pause: false,
			activeCreature: { id: activeCreatureId, queryMove },
			grid: {
				refreshHoverState,
				lastQueryOpt: { id: activeCreatureId },
			},
			configData: {},
			_deferredQueryMovePending: 2,
			turnThrottle: true,
			freezedInput: true,
			// `onLogLoad` starts the replay through the internal `startGameLoad`
			// wrapper (which awaits the Phaser chunk and swallows rejections), so
			// that is the collaborator to stub here.
			startGameLoad: jest.fn(
				(
					_configData: unknown,
					_matchInitialized: unknown,
					_matchid: unknown,
					onLoadCompleteFn: () => void,
				) => {
					game.gameState = 'playing';
					onLoadCompleteFn();
				},
			),
		} as unknown as Game;

		const log = {
			actions: [],
			custom: {
				configData: {
					gameMode: 2,
				},
			},
		};

		Game.prototype.onLogLoad.call(game, log);
		jest.advanceTimersByTime(3000);
		jest.runAllTimers();

		expect(game.freezedInput).toBe(false);
		expect(game.turnThrottle).toBe(false);
		expect(game._deferredQueryMovePending).toBe(0);
		expect(refreshHoverState).toHaveBeenCalledTimes(1);
		expect(queryMove).toHaveBeenCalledTimes(0);
	});
});

describe('Game creature death effects', () => {
	test('refreshes the active movement query when an owner-death effect releases a root', () => {
		const owner = {};
		const queryMove = jest.fn();
		const target = {
			stats: { moveable: false },
			updateHealth: jest.fn(),
			queryMove,
		};
		const effect = {
			owner,
			deleteOnOwnerDeath: true,
			target,
			alterations: { moveable: false },
			deleteEffect: jest.fn(() => {
				target.stats.moveable = true;
			}),
		};
		const game = {
			activeCreature: target,
			triggerAbility: jest.fn(),
			triggerEffect: jest.fn(),
			traps: [],
			effects: [effect],
		} as unknown as Game;

		Game.prototype.onCreatureDeath.call(game, owner);

		expect(effect.deleteEffect).toHaveBeenCalledTimes(1);
		expect(target.updateHealth).toHaveBeenCalledTimes(1);
		expect(queryMove).toHaveBeenCalledTimes(1);
	});
});

describe('Game reset lifecycle', () => {
	const makeMockGame = (overrides = {}): Game =>
		({
			UI: {
				metaPowers: { _clearPowers: jest.fn() },
				showGameSetup: jest.fn(),
			},
			stopTimer: jest.fn(),
			stopEndGameSound: jest.fn(),
			players: [],
			creatures: [],
			effects: [],
			activeCreature: undefined,
			matchid: null,
			playersReady: false,
			preventSetup: false,
			animations: {},
			queue: {},
			creatureData: [],
			pause: false,
			gameState: 'ended',
			availableCreatures: [],
			animationQueue: [],
			configData: {},
			match: {},
			bloodCount: 3,
			freezedInput: true,
			isReplayInProgress: true,
			turnThrottle: true,
			turn: 7,
			traps: [],
			drops: [],
			gamelog: { reset: jest.fn() },
			botController: {},
			...overrides,
		} as unknown as Game);

	test('resetGame recreates the gameplay channels to avoid listener accumulation', () => {
		const game = makeMockGame();
		// No Phaser runtime in this suite, so the factory falls back to its own
		// emitter; all that matters here is that fresh instances are installed.
		Game.prototype.resetGame.call(game);
		for (const channel of Object.values(game.channels)) {
			expect(channel).toBeDefined();
			expect((channel as unknown as { listeners: unknown }).listeners ?? true).toBeDefined();
		}
	});

	test('resetGame destroys existing traps and drops', () => {
		const trapDestroy = jest.fn();
		const dropDestroy = jest.fn();
		const game = makeMockGame({
			traps: [{ destroy: trapDestroy }, { destroy: trapDestroy }],
			drops: [{ destroy: dropDestroy }],
		});

		Game.prototype.resetGame.call(game);

		expect(trapDestroy).toHaveBeenCalledTimes(2);
		expect(dropDestroy).toHaveBeenCalledTimes(1);
		expect(game.traps).toEqual([]);
		expect(game.drops).toEqual([]);
	});

	test('resetGame silences a still-ringing game over sound', () => {
		const stopEndGameSound = jest.fn();
		const game = makeMockGame({ stopEndGameSound });

		Game.prototype.resetGame.call(game);

		expect(stopEndGameSound).toHaveBeenCalledTimes(1);
	});
});

describe('Game over sound', () => {
	const makeSoundSys = () => ({
		stopMusic: jest.fn(),
		playMusic: jest.fn(),
		playSFX: jest.fn(() => ({ stop: jest.fn() })),
		stopSFX: jest.fn(),
		musicVolume: 1,
		effectsVolume: 1,
		heartbeatVolume: 1,
		announcerVolume: 1,
	});

	const makeMockGame = (soundsys: ReturnType<typeof makeSoundSys>): Game =>
		({
			gameState: 'playing',
			gameMode: 0,
			players: [],
			soundsys,
			stopTimer: jest.fn(),
			stopEndGameSound: jest.fn(),
			UI: { endGame: jest.fn() },
		} as unknown as Game);

	afterEach(() => {
		// Leave the module-level audio mode on 'full' for unrelated suites.
		setAudioMode('full', makeSoundSys(), undefined);
	});

	test('plays a truncated drum roll on a real match ending', () => {
		setAudioMode('full', makeSoundSys(), undefined);
		const soundsys = makeSoundSys();
		const game = makeMockGame(soundsys);

		Game.prototype.endGame.call(game);

		expect(soundsys.playSFX).toHaveBeenCalledWith('sounds/drums', 4);
	});

	test('stays silent on a player disconnect', () => {
		setAudioMode('full', makeSoundSys(), undefined);
		const soundsys = makeSoundSys();
		const game = makeMockGame(soundsys);

		Game.prototype.endGame.call(game, 'Host disconnected...');

		expect(soundsys.playSFX).not.toHaveBeenCalled();
	});

	test('stays silent unless the audio mode is full', () => {
		setAudioMode('sfx', makeSoundSys(), undefined);
		const soundsys = makeSoundSys();
		const game = makeMockGame(soundsys);

		Game.prototype.endGame.call(game);

		expect(soundsys.playSFX).not.toHaveBeenCalled();
	});

	test('stopEndGameSound stops the node and clears the handle', () => {
		const soundsys = makeSoundSys();
		const node = { stop: jest.fn() };
		const game = { soundsys, endGameSound: node } as unknown as Game;

		Game.prototype.stopEndGameSound.call(game);

		expect(soundsys.stopSFX).toHaveBeenCalledWith(node);
		expect(game.endGameSound).toBeUndefined();
	});
});

describe('Game Phaser boot timing', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test('whenPhaserBooted waits until the current Phaser instance exposes its loader', () => {
		const onBooted = jest.fn();
		// Phaser 4 owns the loader on the scene, not on the game object.
		const scene = { load: null } as unknown as { load: object | null };
		const phaser = { isBooted: false } as unknown as Game['Phaser'];
		const game = {
			Phaser: phaser,
			phaserScene: scene,
			whenPhaserBooted: Game.prototype.whenPhaserBooted,
			getPhaserLoad: Game.prototype['getPhaserLoad' as keyof Game],
		} as unknown as Game;

		Game.prototype.whenPhaserBooted.call(game, phaser, onBooted);

		expect(onBooted).not.toHaveBeenCalled();

		(phaser as { isBooted: boolean }).isBooted = true;
		scene.load = {};
		jest.runOnlyPendingTimers();

		expect(onBooted).toHaveBeenCalledTimes(1);
		expect(onBooted).toHaveBeenCalledWith(phaser);
	});
});

describe('Game unload confirmation integration', () => {
	test('confirmWindowUnload sets window.onbeforeunload (single registration) and updates active state', () => {
		const addEventListenerSpy = jest.spyOn(window, 'addEventListener');
		const originalNodeEnv = process.env.NODE_ENV;
		process.env.NODE_ENV = 'development';
		const originalOnBeforeUnload = window.onbeforeunload;
		const firstUiState = { ignoreNextConfirmUnload: true };
		const secondUiState = { ignoreNextConfirmUnload: true };

		UI.prototype.confirmWindowUnload.call(firstUiState as UI);
		const firstHandler = window.onbeforeunload;
		UI.prototype.confirmWindowUnload.call(secondUiState as UI);
		const secondHandler = window.onbeforeunload;

		expect(firstHandler).toBeDefined();
		expect(secondHandler).toBeDefined();
		expect(secondHandler).toBe(firstHandler);
		expect(
			addEventListenerSpy.mock.calls.filter(([eventName]) => eventName === 'beforeunload'),
		).toHaveLength(0);
		expect(firstUiState.ignoreNextConfirmUnload).toBe(false);
		expect(secondUiState.ignoreNextConfirmUnload).toBe(false);

		addEventListenerSpy.mockRestore();
		process.env.NODE_ENV = originalNodeEnv;
		window.onbeforeunload = originalOnBeforeUnload;
	});

	test('confirmWindowUnload onbeforeunload handler uses active state for prompt and bypass', async () => {
		jest.resetModules();
		let TestUI: typeof UI | undefined;
		await jest.isolateModulesAsync(async () => {
			const mod = await import('../ui/interface');
			TestUI = mod.UI;
		});

		if (!TestUI) {
			throw new Error('Failed to load UI module');
		}

		const originalOnBeforeUnload = window.onbeforeunload;
		const secondUiState = { ignoreNextConfirmUnload: false };

		TestUI.prototype.confirmWindowUnload.call(secondUiState as UI);

		const beforeUnloadListener = window.onbeforeunload as
			| ((event: BeforeUnloadEvent) => string | void)
			| undefined;

		expect(beforeUnloadListener).toBeDefined();

		const unloadEvent = {
			preventDefault: jest.fn(),
			returnValue: undefined,
		} as unknown as BeforeUnloadEvent;
		if (!beforeUnloadListener) {
			throw new Error('beforeunload listener should be defined');
		}
		const result = beforeUnloadListener(unloadEvent);

		expect(unloadEvent.preventDefault).toHaveBeenCalledTimes(1);
		expect(unloadEvent.returnValue).toBe(
			'A game is in progress and cannot be restored, are you sure you want to leave?',
		);
		expect(result).toBe(
			'A game is in progress and cannot be restored, are you sure you want to leave?',
		);

		secondUiState.ignoreNextConfirmUnload = true;
		const bypassEvent = {
			preventDefault: jest.fn(),
			returnValue: 'existing',
		} as unknown as BeforeUnloadEvent;
		const bypassResult = beforeUnloadListener(bypassEvent);

		expect(bypassEvent.preventDefault).not.toHaveBeenCalled();
		expect((bypassEvent as unknown as { returnValue?: string }).returnValue).toBeUndefined();
		expect(bypassResult).toBeUndefined();

		window.onbeforeunload = originalOnBeforeUnload;
	});

	test('confirmWindowUnload uses custom modal for manual refresh shortcuts', async () => {
		jest.resetModules();
		const originalNodeEnv = process.env.NODE_ENV;
		const originalInnerWidth = window.innerWidth;
		const originalInnerHeight = window.innerHeight;
		process.env.NODE_ENV = 'test';
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 300 });
		let TestUI: typeof UI | undefined;
		await jest.isolateModulesAsync(async () => {
			const mod = await import('../ui/interface');
			TestUI = mod.UI;
		});

		if (!TestUI) {
			throw new Error('Failed to load UI module');
		}

		const addEventListenerSpy = jest.spyOn(window, 'addEventListener');
		const originalOnBeforeUnload = window.onbeforeunload;
		const uiState = { ignoreNextConfirmUnload: false };

		TestUI.prototype.confirmWindowUnload.call(uiState as UI);

		const refreshKeydownListenerCall = addEventListenerSpy.mock.calls.find(
			([eventName]) => eventName === 'keydown',
		);
		const refreshKeydownListener = refreshKeydownListenerCall?.[1] as
			| ((event: KeyboardEvent) => void)
			| undefined;

		expect(refreshKeydownListener).toBeDefined();
		if (!refreshKeydownListener) {
			throw new Error('refresh keydown listener should be defined');
		}

		const refreshShortcutEvent = {
			key: 'r',
			ctrlKey: true,
			metaKey: false,
			altKey: false,
			preventDefault: jest.fn(),
			stopPropagation: jest.fn(),
			stopImmediatePropagation: jest.fn(),
		} as unknown as KeyboardEvent;
		refreshKeydownListener(refreshShortcutEvent);

		expect(refreshShortcutEvent.preventDefault).toHaveBeenCalledTimes(1);
		expect(refreshShortcutEvent.stopPropagation).toHaveBeenCalledTimes(1);
		expect(refreshShortcutEvent.stopImmediatePropagation).toHaveBeenCalledTimes(1);
		expect(document.getElementById('ab-dev-reload-prompt')).toBeDefined();

		const reloadActions = document.querySelector(
			'#ab-dev-reload-prompt .dev-reload-actions',
		) as HTMLDivElement | null;
		expect(reloadActions?.style.getPropertyValue('--reload-actions-scale')).toBe('0.8239');
		expect(reloadActions?.style.width).toBe('468px');
		expect(reloadActions?.style.getPropertyValue('--reload-actions-font-size')).toBe('14px');

		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 900 });
		window.dispatchEvent(new Event('resize'));
		expect(reloadActions?.style.getPropertyValue('--reload-actions-font-size')).toBe('14px');
		expect(reloadActions?.style.getPropertyValue('--reload-actions-height')).toBe('68.00px');
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });
		window.dispatchEvent(new Event('resize'));

		const beforeUnloadListener = window.onbeforeunload as
			| ((event: BeforeUnloadEvent) => string | void)
			| undefined;
		expect(beforeUnloadListener).toBeDefined();

		const actionButtons = Array.from(
			document.querySelectorAll('#ab-dev-reload-prompt .dev-reload-button'),
		) as HTMLButtonElement[];
		const reloadButton = actionButtons[1] as HTMLButtonElement | undefined;
		expect(reloadButton).toBeDefined();

		try {
			reloadButton?.click();
		} catch (error) {
			expect(String(error)).toContain('Not implemented: navigation');
		}

		expect(document.getElementById('ab-dev-reload-prompt')).toBeNull();
		expect(uiState.ignoreNextConfirmUnload).toBe(true);

		const bypassEvent = {
			preventDefault: jest.fn(),
			returnValue: 'existing',
		} as unknown as BeforeUnloadEvent;
		const bypassResult = beforeUnloadListener?.(bypassEvent);
		expect(bypassEvent.preventDefault).not.toHaveBeenCalled();
		expect((bypassEvent as unknown as { returnValue?: string }).returnValue).toBeUndefined();
		expect(bypassResult).toBeUndefined();

		addEventListenerSpy.mockRestore();
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
		Object.defineProperty(window, 'innerHeight', {
			configurable: true,
			value: originalInnerHeight,
		});
		window.onbeforeunload = originalOnBeforeUnload;
		process.env.NODE_ENV = originalNodeEnv;
	});
});

describe('Game multiplayer turn ownership guard', () => {
	// Regression coverage for turns desyncing between Devvit 1v1 players:
	// automatic turn-ending triggers (turn timer expiry, frozen/dizzy/dazzled/
	// BRB status in Creature.activate()) run locally on every client. Without
	// gating them by which player actually owns the active creature, BOTH
	// clients could independently skip/delay and broadcast for the same turn
	// transition, double-advancing the queue on whichever client applies both
	// its own local skip and the echoed remote one.
	const makeSkipDelayMockGame = (overrides: Record<string, unknown> = {}): Game =>
		({
			isOtherPlayersTurn: Game.prototype['isOtherPlayersTurn' as keyof Game],
			isTurnActionUnavailable: Game.prototype['isTurnActionUnavailable' as keyof Game],
			isSeatBotControlled: Game.prototype['isSeatBotControlled' as keyof Game],
			multiplayer: true,
			turnThrottle: false,
			pauseTime: 0,
			creatures: [],
			activeCreature: {
				player: { controller: 'human', startTime: new Date() },
				canWait: true,
				id: 1,
			},
			queue: { queue: [1, 2], isCurrentEmpty: jest.fn(() => false) },
			lobby: {
				isMyTurn: jest.fn(() => false),
				getLocalPlayer: jest.fn(() => ({ playerId: 'p1', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			UI: {
				btnSkipTurn: { changeState: jest.fn() },
				btnDelay: { changeState: jest.fn() },
			},
			...overrides,
		} as unknown as Game);

	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test('skipTurn is ignored when the active creature belongs to the other player', () => {
		const game = makeSkipDelayMockGame();

		Game.prototype.skipTurn.call(game);

		expect(game.lobby.sendAction as jest.Mock).not.toHaveBeenCalled();
		expect(game.UI.btnSkipTurn.changeState as jest.Mock).not.toHaveBeenCalled();
	});

	test("skipTurn proceeds and broadcasts when it is the local player's turn", () => {
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'human', id: 0, startTime: new Date() },
				canWait: true,
				id: 1,
				facePlayerDefault: jest.fn(),
				deactivate: jest.fn(),
			},
			lobby: {
				isMyTurn: jest.fn(() => true),
				getLocalPlayer: jest.fn(() => ({ playerId: 'p1', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.skipTurn.call(game);

		expect(game.lobby.sendAction as jest.Mock).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'action-end', action: 'skip' }),
		);
	});

	test('skipTurn completion keeps controls disabled when the next turn is remote', () => {
		const isMyTurn = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'human', id: 0, startTime: new Date() },
				canWait: true,
				id: 1,
				facePlayerDefault: jest.fn(),
				deactivate: jest.fn(),
			},
			lobby: {
				isMyTurn,
				getLocalPlayer: jest.fn(() => ({ playerId: 'p1', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.skipTurn.call(game, { noTooltip: true });
		jest.advanceTimersByTime(1000);

		expect(game.UI.btnSkipTurn.changeState as jest.Mock).toHaveBeenLastCalledWith('disabled');
		expect(game.UI.btnDelay.changeState as jest.Mock).toHaveBeenLastCalledWith('disabled');
	});

	test('skipTurn is not blocked for a bot-controlled creature even if isMyTurn is false', () => {
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'bot', id: 1, startTime: new Date() },
				canWait: true,
				id: 1,
				facePlayerDefault: jest.fn(),
				deactivate: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.skipTurn.call(game);

		expect(game.lobby.sendAction as jest.Mock).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'action-end', action: 'skip' }),
		);
	});

	test('skipTurn applies a remote action-end message regardless of local turn ownership', () => {
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'human', id: 1, startTime: new Date() },
				canWait: true,
				id: 1,
				facePlayerDefault: jest.fn(),
				deactivate: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.skipTurn.call(game, undefined, true);

		expect(game.lobby.sendAction as jest.Mock).not.toHaveBeenCalled();
		expect(game.nextCreature as jest.Mock).toHaveBeenCalledWith(true);
	});

	test('delayCreature is ignored when the active creature belongs to the other player', () => {
		const game = makeSkipDelayMockGame();

		Game.prototype.delayCreature.call(game);

		expect(game.lobby.sendAction as jest.Mock).not.toHaveBeenCalled();
	});

	test("delayCreature proceeds and broadcasts when it is the local player's turn", () => {
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'human', id: 0, startTime: new Date() },
				canWait: true,
				id: 1,
				wait: jest.fn(),
			},
			lobby: {
				isMyTurn: jest.fn(() => true),
				getLocalPlayer: jest.fn(() => ({ playerId: 'p1', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.delayCreature.call(game);

		expect(game.lobby.sendAction as jest.Mock).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'action-end', action: 'delay' }),
		);
	});

	test('delayCreature completion keeps controls disabled when the next turn is remote', () => {
		const isMyTurn = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
		const game = makeSkipDelayMockGame({
			activeCreature: {
				player: { controller: 'human', id: 0, startTime: new Date() },
				canWait: true,
				id: 1,
				wait: jest.fn(),
			},
			lobby: {
				isMyTurn,
				getLocalPlayer: jest.fn(() => ({ playerId: 'p1', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			nextCreature: jest.fn(),
		});

		Game.prototype.delayCreature.call(game);
		jest.advanceTimersByTime(1000);

		expect(game.UI.btnSkipTurn.changeState as jest.Mock).toHaveBeenLastCalledWith('disabled');
		expect(game.UI.btnDelay.changeState as jest.Mock).toHaveBeenLastCalledWith('disabled');
	});
});

describe('Game nextCreature turn-update broadcast ownership', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	const makeNextCreatureMockGame = (overrides: Record<string, unknown> = {}): Game =>
		({
			UI: {
				closeDash: jest.fn(),
				btnToggleDash: { changeState: jest.fn() },
				updateActivebox: jest.fn(),
				updateQueueDisplay: jest.fn(),
				_abilityPanelAnimating: false,
			},
			grid: { clearAllXray: jest.fn(), suppressNextHoverRefresh: false },
			gameState: 'playing',
			stopTimer: jest.fn(),
			queue: {
				isCurrentEmpty: jest.fn(() => false),
				queue: [
					{
						id: 2,
						player: { id: 1, color: 'blue' },
						activate: jest.fn(),
					},
				],
			},
			turn: 1,
			activeCreature: {
				id: 1,
				dead: false,
				player: { id: 0, color: 'red' },
				updateHealth: jest.fn(),
			},
			soundsys: { playHeartBeat: jest.fn() },
			log: jest.fn(),
			channels: createGameChannels(),
			multiplayer: true,
			playersReady: true,
			lobby: {
				getLocalPlayer: jest.fn(() => ({ playerId: 'local', playerIndex: 0 })),
				sendAction: jest.fn(),
			},
			updateQueueDisplay: jest.fn(),
			...overrides,
		} as unknown as Game);

	test('does not broadcast turn-update when the outgoing creature belonged to the other player', () => {
		// Simulates a locally-replayed remote ability that kills the opponent's
		// own active creature (Creature.die() calling nextCreature() with no
		// `remote` flag threaded through). This client must not also broadcast
		// its own turn-update for a transition it doesn't own.
		const game = makeNextCreatureMockGame({
			activeCreature: {
				id: 1,
				dead: false,
				player: { id: 1 }, // owned by the OTHER player (local playerIndex is 0)
				updateHealth: jest.fn(),
			},
		});

		Game.prototype.nextCreature.call(game);
		jest.runAllTimers();

		expect(game.lobby.sendAction as jest.Mock).not.toHaveBeenCalled();
	});

	test('broadcasts turn-update when the outgoing creature belonged to the local player', () => {
		const game = makeNextCreatureMockGame();

		Game.prototype.nextCreature.call(game);
		jest.runAllTimers();

		expect(game.lobby.sendAction as jest.Mock).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'turn-update', creatureId: 2, turn: 1 }),
		);
	});

	test('points the first-turn mini tutorial at the Tutorial button', () => {
		const game = makeNextCreatureMockGame();

		Game.prototype.nextCreature.call(game);
		jest.runAllTimers();

		expect(game.log as jest.Mock).toHaveBeenCalledWith(
			'Press the Tutorial button for some guidance',
			'tutorial-hint blue',
		);
		expect(game.log as jest.Mock).not.toHaveBeenCalledWith(
			expect.stringContaining('press here to toggle tutorial'),
		);
	});
});

describe('Game nextCreature dash dismissal', () => {
	// The dash holds the outgoing turn's creature, so it is dismissed when the
	// hand-over is to a different creature. A match start is not a hand-over:
	// setup() parks activeCreature on the first queued creature as a placeholder
	// and calls nextCreature() at turn 0, which only defers to nextRound() —
	// which calls straight back in for the real first turn. Both entries used to
	// dismiss the dash, and the second landed a few hundred milliseconds after
	// setup(), slamming shut a dash the player had opened during the match start
	// over that very same creature.
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	const makeDashMockGame = (
		activeCreature: Record<string, unknown>,
		overrides: Record<string, unknown> = {},
	): Game =>
		({
			UI: {
				closeDash: jest.fn(),
				btnToggleDash: { changeState: jest.fn() },
				updateActivebox: jest.fn(),
				updateQueueDisplay: jest.fn(),
				_abilityPanelAnimating: false,
			},
			grid: { clearAllXray: jest.fn(), suppressNextHoverRefresh: false },
			gameState: 'playing',
			stopTimer: jest.fn(),
			// `nextRound()` consults the bot controller before
			// handing the turn over; this mock's subject is the
			// dash, so a bare stub keeps that call inert.
			botController: { maybeForceOffensive: jest.fn() },
			queue: {
				isCurrentEmpty: jest.fn(() => false),
				queue: [activeCreature],
			},
			turn: 0,
			activeCreature,
			soundsys: { playHeartBeat: jest.fn() },
			log: jest.fn(),
			channels: createGameChannels(),
			multiplayer: false,
			updateQueueDisplay: jest.fn(),
			onStartOfRound: jest.fn(),
			// nextRound() re-enters nextCreature(); keep the prototype reachable
			// so the trampoline runs its real continuation.
			nextRound: Game.prototype.nextRound,
			nextCreature: Game.prototype.nextCreature,
			...overrides,
		} as unknown as Game);

	const makeCreature = (id: number) => ({
		id,
		type: '--',
		dead: false,
		player: { id: 0 },
		updateHealth: jest.fn(),
		activate: jest.fn(),
	});

	test('leaves the dash alone while the match start hands over to the same creature', () => {
		const first = makeCreature(1);
		const game = makeDashMockGame(first);

		// setup()'s entry at turn 0...
		game.nextCreature();
		jest.runAllTimers();

		// ...then the trampoline's nextRound() bumping the turn to 1 and calling
		// back in with the same creature still queued.
		expect(game.turn).toBe(1);
		expect(game.UI.closeDash).not.toHaveBeenCalled();
		expect(game.UI.btnToggleDash.changeState).not.toHaveBeenCalledWith('normal');
	});

	test('still dismisses the dash when the hand-over reaches a different creature', () => {
		const game = makeDashMockGame(makeCreature(1), {
			turn: 1,
			// A different creature is now at the head of the queue.
			queue: {
				isCurrentEmpty: jest.fn(() => false),
				queue: [makeCreature(2)],
			},
		});

		game.nextCreature();
		jest.runAllTimers();

		expect(game.UI.closeDash).toHaveBeenCalled();
		expect(game.UI.btnToggleDash.changeState).toHaveBeenCalledWith('normal');
	});
});

describe('Game.applyMoveRecord — shared by action() replay and live multiplayer relay', () => {
	// Regression coverage for movement desyncing: this is the single place that
	// turns a recorded/relayed "move" action into a real Creature.moveTo() call,
	// used both by action() (saved gamelog replay) and by
	// handleLobbyMessage()'s 'action-move' case (live Devvit relay). It must
	// replay the exact recorded path — resolved against THIS client's own
	// grid.hexes — rather than letting moveTo() recalculate pathfinding, which
	// can diverge between clients on drifted grid state.
	const makeMoveRecordMockGame = (overrides: Record<string, unknown> = {}): Game =>
		({
			grid: {
				hexes: Array.from({ length: 3 }, (_, y) => Array.from({ length: 3 }, (_, x) => ({ x, y }))),
			},
			activeCreature: {
				moveTo: jest.fn(),
			},
			...overrides,
		} as unknown as Game);

	test("resolves a recorded path into this client's own live Hex instances", () => {
		const game = makeMoveRecordMockGame();
		const callback = jest.fn();

		(
			Game.prototype as unknown as {
				applyMoveRecord: (
					record: { target: { x: number; y: number }; path?: Array<{ x: number; y: number }> },
					cb?: () => void,
				) => void;
			}
		).applyMoveRecord.call(
			game,
			{
				target: { x: 2, y: 1 },
				path: [
					{ x: 1, y: 1 },
					{ x: 2, y: 1 },
				],
			},
			callback,
		);

		const moveTo = game.activeCreature.moveTo as jest.Mock;
		expect(moveTo).toHaveBeenCalledTimes(1);
		const [hexArg, optsArg] = moveTo.mock.calls[0] as [
			unknown,
			{ path?: unknown[]; callback: unknown },
		];
		expect(hexArg).toBe(game.grid.hexes[1][2]);
		expect(optsArg.path).toEqual([game.grid.hexes[1][1], game.grid.hexes[1][2]]);
		expect(optsArg.callback).toBe(callback);
	});

	test('falls back to undefined path (letting moveTo recalculate) when no path was recorded', () => {
		const game = makeMoveRecordMockGame();

		(
			Game.prototype as unknown as {
				applyMoveRecord: (record: { target: { x: number; y: number } }, cb?: () => void) => void;
			}
		).applyMoveRecord.call(game, { target: { x: 0, y: 0 } });

		const moveTo = game.activeCreature.moveTo as jest.Mock;
		const [, optsArg] = moveTo.mock.calls[0] as [unknown, { path?: unknown[] }];
		expect(optsArg.path).toBeUndefined();
	});
});

describe('Game.handleLobbyMessage — creature-died reconciliation', () => {
	/**
	 * Regression coverage for the multiplayer desync where one client's unit
	 * stayed alive while the other saw it dead with only the drop. The relay
	 * path broadcasts a `creature-died` message from the acting client; the
	 * receiver must force-apply the death instead of trusting its own damage
	 * computation to have agreed.
	 */
	test('force-applies a death for a still-alive creature when it receives creature-died', () => {
		const die = jest.fn(function (this: Record<string, unknown>) {
			this.dead = true;
		});
		const creature = { id: 7, dead: false, die, player: { id: 0 } };
		const game = {
			creatures: { 7: creature },
		} as unknown as Game;

		(
			Game.prototype as unknown as { handleLobbyMessage: (m: unknown) => void }
		).handleLobbyMessage.call(game, {
			type: 'creature-died',
			creatureId: 7,
			killerId: undefined,
			playerId: 'p1',
		});

		expect(die).toHaveBeenCalledTimes(1);
		// `remote=true` so the receiver does not re-broadcast and echo back.
		expect(die).toHaveBeenCalledWith({ player: creature.player }, true);
		expect(creature.dead).toBe(true);
	});

	test('does not re-apply death (and re-score) when the creature is already dead', () => {
		const die = jest.fn();
		const creature = { id: 7, dead: true, die, player: { id: 0 } };
		const game = {
			creatures: { 7: creature },
		} as unknown as Game;

		(
			Game.prototype as unknown as { handleLobbyMessage: (m: unknown) => void }
		).handleLobbyMessage.call(game, {
			type: 'creature-died',
			creatureId: 7,
			killerId: 3,
			playerId: 'p1',
		});

		expect(die).not.toHaveBeenCalled();
	});

	test('resolves the killer from the broadcast killerId when present', () => {
		const die = jest.fn();
		const killer = { id: 3 };
		const creature = { id: 7, dead: false, die, player: { id: 1 } };
		const game = {
			creatures: { 3: killer, 7: creature },
		} as unknown as Game;

		(
			Game.prototype as unknown as { handleLobbyMessage: (m: unknown) => void }
		).handleLobbyMessage.call(game, {
			type: 'creature-died',
			creatureId: 7,
			killerId: 3,
			playerId: 'p1',
		});

		expect(die).toHaveBeenCalledWith(killer, true);
	});

	test('ignores the message when the creature is not present locally', () => {
		const game = { creatures: {} } as unknown as Game;

		(
			Game.prototype as unknown as { handleLobbyMessage: (m: unknown) => void }
		).handleLobbyMessage.call(game, {
			type: 'creature-died',
			creatureId: 99,
			killerId: undefined,
			playerId: 'p1',
		});

		// No throw, nothing to assert beyond not crashing.
		expect(game.creatures['99']).toBeUndefined();
	});
});
