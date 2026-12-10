import $j from 'jquery';
import { Animations } from './animations';
import { EventQueue, isQueueEvent, type QueueEvent } from './event_queue';
import { GameLog, type LogPerformer, type ReplayMode } from './utility/gamelog';
import { SoundSys, SoundSysAudioBufferSourceNode } from './sound/soundsys';
import { Hex, stopAllCursorSpinning } from './utility/hex';
import { HexGrid } from './utility/hexgrid';
import { Easing } from './utility/easing';
import { getUrl, use as assetsUse, soundPaths, ensureCardboardReady, loadTexture } from './assets';
import {
	Player,
	PlayerColor,
	PlayerID,
	getDarkPriestAvatarUrl,
	getDarkPriestCardboardKey,
	getPlayerColor,
} from './player';
import { UI, releaseConfirmWindowUnload } from './ui/interface';
import {
	GameSnapshotSerializer,
	SNAPSHOT_VERSION,
	SnapshotCompatibilityError,
	type QueueEventSnapshot,
} from './engine/GameSnapshot';
import { Creature, CreatureHintType } from './creature';
import { refreshPlasmaRenderScales, precompilePlasmaShader } from './vfx/plasma/field';
import {
	disperseBadBreathCloudsAt,
	expireBadBreathClouds,
	ageBadBreathClouds,
} from './vfx/bad-breath';
import { unitData } from './units';
import type { GameChannels, MetaPowersState } from './events/channels.types';
import { createGameChannels } from './events/factory';
import { resetClock, setClockScene } from './timing/clock';
import type Phaser from 'phaser';
import { loadPhaser, getPhaser } from './phaser/runtime';
import { applyBoardScale, refreshScale } from './display/scale';
import { startCursorAutoHide } from './display/cursor-auto-hide';
import { createGameConfig } from './phaser/boot';
import { LobbyClient } from './multiplayer';
import { createLobbyProvider } from './multiplayer/provider';
import type {
	GameConfig as MultiplayerGameConfig,
	GameMessage,
	LobbySession,
	LobbyState,
} from './multiplayer';
import type { AuthoritativeState, Intent } from './multiplayer/authoritative';
import type { AbilityTarget } from './multiplayer/types';
import { getVisibilityAwareDelay } from './utility/time';
import { DEBUG_DISABLE_GAME_STATUS_CONSOLE_LOG, DEBUG_DISABLE_MUSIC } from './debug';
import { Point, configure as configurePointFacade } from './utility/pointfacade';
import { full as version } from './utility/version';
import { Ability } from './ability';
import { Effect } from './effect';
import { GameConfig } from './script';
import { Trap } from './utility/trap';
import { Drop } from './drop';
import { CreatureType, Realm, UnitData } from './data';
import { setAudioMode, getAudioMode, loadAudioSettings } from './sound/soundsys';
import BotController from './bot';
import { locationPaths } from '../assets/index';
import type { GameEngine, SpriteHandle } from './engine/types';
import { GameStateMachine, type GameState } from './engine/GameStateMachine';
import { funje } from '../platforms/funje/funje';
import { crazyGames } from '../platforms/crazygames/crazygames';
import {
	clearHoveredHex,
	onPointerUp,
	rejectIfTurnFrozen,
	resetPointerWithinBoard,
	trackPointerWithinBoard,
} from './input/input';

type SnapshotEffectBehavior = (effect: Effect, data: Record<string, unknown> | undefined) => void;
type SnapshotTrapBehavior = (trap: Trap, data: Record<string, unknown> | undefined) => void;
type SnapshotEventBehavior = (snapshot: QueueEventSnapshot) => QueueEvent;

export interface UndoFingerprint {
	creatures: Array<{ id: number; dead: boolean }>;
	playersHasLost: boolean[];
	badBreathCloudCount: number;
}

export interface UndoSlot {
	serializedSnapshot: string;
	playerId: number;
	creatureId: number;
	turn: number;
	gamelogLength: number;
	delayWasAvailable: boolean;
	fingerprint: UndoFingerprint;
}

/* eslint-disable prefer-rest-params */

/* NOTES/TODOS
 *
 * to fix @ts-expect-error
 * 2339: convert match.js -> match.ts
 * 2307: cannot find module
 *
 * refactor the trigger functions to get rid of the `prefer-rest-params` linter errors
 */

/* Game Class
 *
 * Game contains all Game elements and functions.
 * It's the root element and defined only one time through the G variable.
 *
 * NOTE: Constructor does nothing because the G object must be defined
 * before creating other class instances. The game setup is triggered
 * to really start the game.
 */

type AnimationID = number;

const webKitGtkUserAgent = /(X11|Linux).*AppleWebKit\/.*Version\/.*Safari\//i;

/**
 * How long the game-over drum roll plays before it is cut off.
 *
 * The asset is a 12s continuous pattern, not a short sting, so playing it in
 * full means it drums over the entire scoreboard.
 */
const END_GAME_SOUND_DURATION = 4;

/** Cross-fade length, in ms, of the secret combat-location switch. */
const LOCATION_FADE_DURATION = 400;

/**
 * Render depths of the match backdrop.
 *
 * The board draws in bands of `row * 100` (see HexGrid#getDepthAtBand), so
 * row 0 starts at depth 0: anything at or above that would cover the first row
 * of hexes. The fading-in copy therefore gets its own fixed slot just above the
 * backdrop rather than being offset from whatever it replaces — offsetting
 * from the outgoing sprite would walk the depth up by a step on every switch
 * and eventually lift the backdrop over the board.
 */
const BACKGROUND_DEPTH = -1;
const BACKGROUND_FADE_DEPTH = -0.5;

function shouldUseCanvasRenderer() {
	return webKitGtkUserAgent.test(navigator.userAgent);
}

/** Re-exported for the existing `import Game, { MetaPowersState }` call sites. */
export type { MetaPowersState } from './events/channels.types';

/**
 * Overrides for {@link Game.createPhaser}.
 *
 * The browser path needs none of this: it picks its renderer from the device's
 * capabilities and mounts into the `#combatwrapper` element the page provides.
 * The headless runners pass `Phaser.HEADLESS` because there is no display to
 * pick for, and they drive the game by stepping frames by hand rather than from
 * `requestAnimationFrame`.
 */
export interface CreatePhaserOptions {
	/** Renderer constant. Defaults to `CANVAS` or `AUTO` per device capability. */
	type?: number;
	/**
	 * DOM id or element to mount into. Defaults to `'combatwrapper'`.
	 *
	 * `null` mounts nowhere, which is what `Phaser.HEADLESS` needs: it has no
	 * canvas to parent, and Phaser throws rather than mounting at the document
	 * body when handed an element that does not exist.
	 */
	parent?: string | null;
}

export default class Game {
	/* Attributes
	 *
	 * NOTE : attributes and variables starting with $ are jQuery elements
	 * and jQuery functions can be called directly from them.
	 *
	 * // jQuery attributes
	 * $combatFrame :   Combat element containing all graphics except the UI
	 *
	 * // Game elements
	 * players :            Array : Contains Player objects ordered by player ID (0 to 3)
	 * creatures :          Array : Contains Creature objects (creatures[creature.id]) start at index 1
	 * traps :              Array : Contains Trap objects
	 *
	 * grid :               Grid :  Grid object
	 * UI :             UI :    UI object
	 *
	 * queue :              EventQueue : queue of creatures and scheduled events
	 *
	 * turn :               Integer :   Current's turn number
	 *
	 * // Normal attributes
	 * gameMode :     Integer :   Number of players in the game
	 * activeCreature : Creature :  Current active creature object reference
	 * creatureData :       Array :     Array containing all data for the creatures
	 *
	 */
	abilities: Record<string, Partial<Ability>[]>;
	players: Player[];
	creatures: Creature[];
	traps: Trap[];
	badBreathClouds: any[];
	drops: Drop[];
	effects: Effect[];
	activeCreature: Creature | undefined;
	matchid: string;
	playersReady: boolean;
	preventSetup: boolean;
	animations: Animations;
	queue: EventQueue;
	creatureData: readonly (typeof unitData)[number][] | [];
	pause: boolean;
	private readonly gameStateMachine = new GameStateMachine();
	get gameState(): GameState {
		return this.gameStateMachine.state;
	}
	set gameState(nextState: GameState) {
		if (nextState === 'initialized') {
			this.gameStateMachine.reset();
			return;
		}
		this.gameStateMachine.transition(nextState);
	}
	pauseTime: number;
	unitDrops: number;
	minimumTurnBeforeFleeing: number;
	availableCreatures: Record<string, CreatureType>;
	lastSummonedType: CreatureType | null;
	animationQueue: (Animation | AnimationID)[];
	checkTimeFrequency: number;
	gamelog: GameLog;
	configData: Partial<GameConfig>;
	match: object;
	multiplayer: boolean;
	/**
	 * Server-authoritative mode toggle. When true, the client sends `Intent`s
	 * to the server-authoritative processor and applies them via `applyIntent`
	 * when received (no optimistic local application). When false, the client
	 * uses relay `action-*` messages and relies on the transport to drop its
	 * own echoed messages. The Devvit backend currently uses relay, so we
	 * default to false to avoid applying each action twice (once locally,
	 * again when the intent echo arrives).
	 */
	authority: boolean;
	lobby: LobbyClient | null;
	lobbyCode: string;
	lobbyState: LobbyState | null;
	onLobbyUpdate: ((lobby: LobbyState) => void) | null;
	botOpponentIds: Set<number>;
	realms: Realm[];
	availableMusic = [];
	inputMethod = 'Mouse';
	/** How many kills have already been paid a `BLOOD_BONUS` tier this match. */
	bloodCount: number;
	freezedInput: boolean;
	isReplayInProgress: boolean;
	/**
	 * Dev-only hotseat takeover: when true (toggled with Shift+P in dev builds),
	 * human-controlled seats are driven by the bot until toggled back off.
	 * Only ever set in non-multiplayer (hotseat) matches.
	 */
	devAutoPlayHotseat = false;
	/** Replay playback mode; `load` fast-forwards the same recorded actions. */
	replayMode: ReplayMode | null;
	_replayInterval: ReturnType<typeof setInterval> | null = null;
	_replayStartTimeout: ReturnType<typeof setTimeout> | null = null;
	_replayResume: (() => void) | null = null;
	_replayActions: any[] = [];
	_pendingReplayFastForward = false;
	turnThrottle: boolean;
	turn: number;
	round: number;
	/** Pending snapshot for reconstruction after setup() creates creatures. */
	_pendingSnapshot: any;
	metaPowersState: MetaPowersState;
	/** Counts abilities that called end(false,true) but haven't yet invoked queryMove(). */
	_deferredQueryMovePending: number;
	/** Pre-action snapshot slot for Undo Move (single action within active creature's turn). */
	_undoSlot: UndoSlot | null = null;
	/** Tracks the match round (`game.turn`) in which each player last used Undo Move. */
	undoUsedRoundByPlayer = new Map<number, number>();
	/** True once the active creature has committed at least one move or active ability this turn. */
	turnHadCommittedAction = false;
	private readonly _snapshotEffectBehaviors = new Map<string, SnapshotEffectBehavior>();
	private readonly _snapshotTrapBehaviors = new Map<string, SnapshotTrapBehavior>();
	private readonly _snapshotEventBehaviors = new Map<string, SnapshotEventBehavior>();
	Phaser: Phaser.Game | null;
	/** The single Phaser 4 scene that replaces Phaser 2 CE's `game.state`. */
	private phaserScene: import('./phaser/scenes/GameScene').GameScene | null = null;

	/** Unsubscribes the scene's pointer-boundary listeners. See phaserSceneCreated. */
	private _stopPointerTracking: (() => void) | null = null;
	/**
	 * Releases the bot-only-match cursor auto-hider. See `setup` and
	 * `destroyPhaser`.
	 */
	private _stopCursorAutoHide: (() => void) | null = null;
	/**
	 * The concrete Phaser-backed engine adapter, captured at construction.
	 *
	 * `Phaser4Engine` is loaded through a dynamic `import()`, so it cannot be named
	 * in a static `instanceof`. Keeping a reference to the instance lets
	 * {@link phaserUpdate} reach `advanceClock`, which is specific to the Phaser
	 * clock and intentionally not part of the headless `GameEngine` interface.
	 */
	private _phaserEngine: import('./engine/Phaser4Engine').Phaser4Engine | null = null;
	/**
	 * Fires once, after the preload batch and after setup has had its Dark Priest
	 * cardboards. Detached from the loader in `destroyPhaser`.
	 */
	private _pendingLoadCompleteFn: (() => void) | undefined;
	/**
	 * Detaches the preload progress listener from the scene's loader.
	 *
	 * Released in `finishLoading` once the preload batch lands, and again in
	 * `destroyPhaser` for a game that is torn down before it does.
	 */
	private _unsubscribeLoadProgress: (() => void) | undefined;
	/**
	 * Resolves once the `GameScene` has run `create()`, which is the first point
	 * its GameObject factory (`scene.add`) exists.
	 *
	 * `new Phaser.Game()` returns long before that: the scene boots on a later
	 * tick, and under `Phaser.HEADLESS` nothing else will ever drive the tick.
	 * Callers that go on to build display objects — `setup()` and the headless
	 * server alike — must await this or they read `scene.add.sprite` off
	 * `undefined`. The browser path does not need it today because its scene is
	 * built before `setup()` runs, but it is the same ordering hazard.
	 */
	private _sceneReady: Promise<void> = Promise.resolve();
	private _resolveSceneReady: (() => void) | null = null;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	msg: any; // type this properly
	triggers: Record<string, RegExp>;
	/**
	 * Gameplay message channels.
	 *
	 * Created in `createPhaser()` rather than the constructor, because they are
	 * Phaser `EventEmitter`s and the Phaser runtime is only loaded from
	 * `createPhaser()`. Callers that need them earlier than that have a real
	 * ordering bug, so the getter throws with that explanation.
	 */
	channels!: GameChannels;
	botController: BotController;
	/** Engine adapter abstraction layer — gameplay code should use this instead of `this.Phaser` directly. */
	private _gameEngine?: GameEngine;
	get gameEngine(): GameEngine {
		if (!this._gameEngine) {
			throw new Error('gameEngine not initialized — createPhaser() must be called first');
		}
		return this._gameEngine;
	}

	// The optionals below are created by the various methods of `Game`, mainly by `setup` and `loadGame`

	musicPlayer?: { audio: { pause: () => void } };
	soundsys?: SoundSys;
	fullscreenMode?: boolean;
	background_image?: string;
	/**
	 * The location whose backdrop is on screen, e.g. `'Dark Forest'`. Kept in
	 * sync with `background_image` so the quick-info tooltips and the secret
	 * location switch agree on what is being fought over.
	 */
	combatLocation?: string;
	/**
	 * The backdrop sprite created by {@link setup}. Retained so a location
	 * change can fade the old image out instead of tearing the world down.
	 */
	backgroundSprite?: SpriteHandle;

	gameMode?: number;

	UI?: UI;

	trapId?: number;
	effectId?: number;
	dropId?: number;
	grid?: HexGrid;

	startMatchTime?: Date;
	$combatFrame?: JQuery<HTMLElement>; //eslint-disable-line no-undef
	timeInterval?: ReturnType<typeof setTimeout>; //eslint-disable-line no-undef
	windowResizeTimeout?: string | number | ReturnType<typeof setTimeout>; //eslint-disable-line no-undef

	pauseStartTime?: Date;

	/**
	 * True once `destroyPhaser()` has torn this instance down, false again once a
	 * new match is set up on it.
	 *
	 * Teardown nulls `grid` and `UI` so late callbacks notice they are dead, but
	 * gameplay schedules untracked `setTimeout`/`setInterval` work that nothing
	 * cancels, so those callbacks fire against a dead board and throw. Every
	 * deferred entry point checks this, and `defer`/`poll` below both check it and
	 * unregister on teardown, so the usual case needs no guard at all.
	 */
	tornDown = false;

	/**
	 * Handles for deferred work scheduled through `defer`/`poll`, cleared on
	 * teardown. Timers created with bare `setTimeout` cannot be reached this way.
	 */
	private _deferredTimers = new Set<ReturnType<typeof setTimeout>>();

	/**
	 * `setTimeout` that is cancelled by teardown and skipped if the board is
	 * already gone. Prefer this over a bare `setTimeout` for gameplay callbacks.
	 */
	defer(callback: () => void, ms: number): void {
		if (this.tornDown) return;
		const handle = setTimeout(() => {
			this._deferredTimers.delete(handle);
			if (this.tornDown) return;
			callback();
		}, ms);
		this._deferredTimers.add(handle);
	}

	/**
	 * `setInterval` that stops at teardown and stops early if `callback` returns
	 * true. Prefer this over a bare `setInterval` for gameplay polling.
	 */
	poll(callback: () => boolean | void, ms: number): void {
		if (this.tornDown) return;
		const handle = setInterval(() => {
			if (this.tornDown || callback() === true) {
				clearInterval(handle);
				this._deferredTimers.delete(handle);
			}
		}, ms);
		this._deferredTimers.add(handle);
	}

	/**
	 * Cancel every timer scheduled through `defer`/`poll`.
	 *
	 * Both are registered as timeouts, so one store is enough; clearing by
	 * `clearTimeout` also stops the intervals. Called from `destroyPhaser()`.
	 */
	private _cancelDeferredTimers(): void {
		for (const handle of this._deferredTimers) {
			clearTimeout(handle);
			clearInterval(handle);
		}
		this._deferredTimers.clear();
	}

	timePool?: number;
	turnTimePool?: number;

	endGameSound?: SoundSysAudioBufferSourceNode;
	disconnectReason?: string;

	/**
	 * Boot the Phaser runtime and build the scene/engine for a match.
	 *
	 * Phaser is a large, non-tree-shakeable dependency that the pre-match screen
	 * never touches, so it is loaded on demand here rather than at page load. The
	 * two engine modules are pulled in through `import()` for the same reason:
	 * `GameScene` subclasses `Scene`, which can only be evaluated once the
	 * runtime is present.
	 */
	async createPhaser(options: CreatePhaserOptions = {}) {
		// Always destroy existing Phaser first to prevent duplicate canvas elements
		if (this.Phaser) {
			this.destroyPhaser();
		}

		await loadPhaser();
		const [{ GameScene }, { Phaser4Engine }] = await Promise.all([
			import('./phaser/scenes/GameScene'),
			import('./engine/Phaser4Engine'),
		]);

		const renderer =
			options.type ?? (shouldUseCanvasRenderer() ? getPhaser().CANVAS : getPhaser().AUTO);
		// Armed before the `Game` is constructed, because the scene can run its
		// `create()` before `new Phaser.Game()` has even returned.
		this._sceneReady = new Promise<void>((resolve) => {
			this._resolveSceneReady = resolve;
		});
		// The scene is handed its host explicitly instead of reaching for a
		// global: Phaser 2 CE's `game.state` bag is gone, and so is the
		// `sys.game.GAME_INSTANCE` back-reference that used to replace it.
		this.phaserScene = new GameScene({
			onSceneReady: () => this.phaserSceneCreated(),
			onSceneUpdate: (time, delta) => this.phaserUpdate(time, delta),
		});
		// Shared with the headless runner, so the browser and simulation boots
		// cannot drift apart on viewport, scale mode or renderer selection.
		this.Phaser = new (getPhaser().Game)(
			createGameConfig({
				type: renderer,
				parent: options.parent === undefined ? 'combatwrapper' : options.parent,
				scene: [this.phaserScene],
			}),
		);
		// Wrap the raw Phaser instance in the engine adapter so gameplay code
		// talks to a stable GameEngine interface instead of raw Phaser APIs.
		this._phaserEngine = new Phaser4Engine(this.Phaser, this.phaserScene);
		this._gameEngine = this._phaserEngine;
		// Gameplay channels are Phaser `EventEmitter`s, so they cannot be built
		// before the runtime is present. `createPhaser()` is the first point where
		// that is guaranteed, and every subscriber (BotController, players,
		// abilities, UI) is constructed after it.
		this.channels = createGameChannels();
		this.botController = new BotController(this);
		// AB timing now reads the scene's clock instead of the wall clock, so a
		// headless virtual clock steps hand-driven ability animations in step with
		// Phaser's tweens instead of racing them.
		setClockScene(this.phaserScene);
		// Note: Scale manager configuration happens in setup() after Phaser is ready
	}

	phaserSceneCreated() {
		// Phaser scene created - boot complete, Phaser is ready for use
		//
		// Phaser 2 CE published "is the pointer over the canvas" on the pointer as
		// `withinGame`; Phaser 4 reports the same boundary as scene events. Hex
		// hover-out needs the distinction, so the scene input is the source.
		this._stopPointerTracking?.();
		this._stopPointerTracking = trackPointerWithinBoard(this.phaserScene);
		this._resolveSceneReady?.();
		this._resolveSceneReady = null;
	}

	/**
	 * Resolve once the scene's GameObject factory exists.
	 *
	 * Already resolved for a game whose Phaser instance was never created, so a
	 * caller can await this unconditionally instead of branching on whether it
	 * booted.
	 */
	whenSceneReady(): Promise<void> {
		return this._sceneReady;
	}

	/**
	 * The live `GameScene`, for callers that need to point AB's engine
	 * registries at this game before driving it.
	 *
	 * `src/timing/clock.ts` and `src/display/camera.ts` hold module-level
	 * singletons, because gameplay reaches them without a handle to the match.
	 * That is fine while one game runs at a time — the browser, the server's one
	 * game per lobby, the simulation — but a process driving two engines has to
	 * re-point them before it steps either one, or the second game's
	 * registration wins and the first reads the wrong clock.
	 */
	get scene(): import('./phaser/scenes/GameScene').GameScene | null {
		return this.phaserScene;
	}

	whenPhaserBooted(phaser: Phaser.Game, onBooted: (phaser: Phaser.Game) => void) {
		if (!phaser) {
			return;
		}

		// In Phaser 4 the loader lives on the scene, not on the game object.
		const load = this.getPhaserLoad(phaser);

		if (phaser === this.Phaser && phaser.isBooted && load) {
			console.log('[Game] Phaser booted and loader ready');
			onBooted(phaser);
			return;
		}

		// Debug: log state
		if (phaser === this.Phaser) {
			console.log('[Game] Waiting for Phaser boot:', {
				isBooted: phaser.isBooted,
				hasLoad: !!load,
			});
		}

		window.setTimeout(() => {
			if (phaser !== this.Phaser) {
				return;
			}

			this.whenPhaserBooted(phaser, onBooted);
		}, 50);
	}

	/** Get the Phaser 4 loader, which lives on the scene. */
	private getPhaserLoad(phaser: Phaser.Game): Phaser.Loader.LoaderPlugin | null {
		if (phaser !== this.Phaser) return null;
		return this.phaserScene?.load ?? null;
	}

	destroyPhaser() {
		// Raise the flag and cancel tracked deferred work first, so a `defer`/`poll`
		// callback cannot start while the rest of teardown is still running.
		this.tornDown = true;
		this._undoSlot = null;
		this.turnHadCommittedAction = false;
		this._cancelDeferredTimers();
		if (this.Phaser) {
			const phaser = this.Phaser;

			// Kill client-side timers tied to the old game/UI BEFORE nulling them,
			// otherwise they keep firing on the torn-down instance and throw
			// "grid is null" (UI glowInterval), "this.UI is null" / "updateTimer"
			// (game checkTime via timeInterval), etc. See destroyPhaser's notes on
			// the dead-Phaser rAF loop below.
			if (this.UI) {
				if (this.UI.glowInterval != null) {
					clearInterval(this.UI.glowInterval);
					this.UI.glowInterval = undefined;
				}
				this.UI = null;
			}
			if (this.timeInterval != null) {
				clearInterval(this.timeInterval);
				this.timeInterval = undefined;
			}
			if (this.windowResizeTimeout != null) {
				clearTimeout(this.windowResizeTimeout);
				this.windowResizeTimeout = undefined;
			}

			// Detach pending async callbacks before destroying.
			// Phaser 4 `Game.destroy()` tears the scene systems down, but any
			// asset decode still in flight can settle afterwards and fire
			// `finishLoading`/`loadFinish` on a dead game. Dropping the loader
			// subscriptions — this one and the scene's own `shutdown()` hook —
			// prevents a destroyed game from restarting its loop.
			this._unsubscribeLoadProgress?.();
			this._unsubscribeLoadProgress = undefined;

			// IMPORTANT: Remove the canvas element from the DOM before destroying Phaser
			// `Game.destroy(true)` removes the canvas itself; doing it first keeps
			// the DOM clean even if destroy is interrupted.
			const canvas = phaser.canvas;
			if (canvas && canvas.parentNode) {
				canvas.parentNode.removeChild(canvas);
			}

			// Phaser 4 stops the rAF loop inside destroy(). `removeCanvas` is false
			// because the canvas is detached just above.
			//
			// `noReturn` MUST stay false. Phaser treats it as "this page will never
			// run Phaser again" and responds by wiping its global core-plugin cache
			// (PluginCache.destroyCorePlugins), after which any subsequent
			// `new Phaser.Game()` aborts in Game.boot() with
			// "Aborting. Core Plugins missing." — leaving a rematch stuck on the
			// loading overlay forever. It does not affect teardown synchronicity:
			// destroy() still runs synchronously either way.
			phaser.destroy(false, false);
			this.Phaser = null;
			this.phaserScene = null;
			this._phaserEngine = null;
			// The scene is gone, so nothing should read its clock. Left registered,
			// an ability animation started before teardown would keep polling a dead
			// scene and never advance.
			resetClock();

			// Pointer state is per-match, not per-scene. Carrying it into a rematch
			// would leave the new board believing the pointer is off-screen and skip
			// the hover replay.
			//
			// The canvas cursor needs no equivalent reset: `InputPlugin.destroy()`
			// calls its own `shutdown()`, which assigns `defaultCursor` to
			// `canvas.style.cursor`. That was not obvious enough to leave to chance
			// in review, so the engine was read rather than the comment believed —
			// the earlier claim that Phaser resets the cursor only on an observed
			// pointer-out was wrong.
			this._stopPointerTracking?.();
			this._stopPointerTracking = null;
			resetPointerWithinBoard();
			clearHoveredHex();
			stopAllCursorSpinning();
			// Release the bot-only-match cursor auto-hider so its listener does not
			// outlive the canvas it was toggling (a rematch re-armed it in setup()).
			this._stopCursorAutoHide?.();
			this._stopCursorAutoHide = null;

			// Reset game state (this.UI is already nulled above when its interval
			// was cleared, kept here for clarity)
			this.grid = null;
			this.UI = null;
			this.gameState = 'initialized';
		}
	}
	isAcceptingInput: () => boolean;
	constructor() {
		this.abilities = {} as Record<string, Partial<Ability>[]>;
		this.players = [];
		this.creatures = [];
		this.traps = [];
		this.badBreathClouds = [];
		this.drops = [];
		this.effects = [];
		this.activeCreature = undefined;
		this.matchid = null;
		this.playersReady = false;
		this.preventSetup = false;
		this.animations = new Animations(this);
		this.queue = new EventQueue(
			() => this.creatures,
			() => this.turn,
		);
		this.creatureData = [];
		this.pause = false;
		this.gameState = 'initialized';
		this.pauseTime = 0;
		this.unitDrops = 0;
		this.minimumTurnBeforeFleeing = 12;
		this.availableCreatures = {};
		this.lastSummonedType = null;
		this.animationQueue = [];
		this.checkTimeFrequency = 1000;
		this._deferredQueryMovePending = 0;
		this.gamelog = new GameLog(
			(log) => this.onLogSave(log),
			(log, mode) => this.onLogLoad(log, mode),
			() => {
				const creature = this.activeCreature;
				if (!creature) return null;
				return {
					id: creature.id,
					name: creature.name,
					player: creature.player?.id ?? -1,
				};
			},
		);
		this.configData = {};
		this.match = {};
		this.multiplayer = false;
		this.authority = false;
		this.lobby = null;
		this.lobbyCode = '';
		this.lobbyState = null;
		this.onLobbyUpdate = null;
		this.botOpponentIds = new Set<number>();
		this.realms = ['-', 'A', 'E', 'G', 'L', 'P', 'S', 'W'];
		this.availableMusic = [];
		this.inputMethod = 'Mouse';
		this.isAcceptingInput = () => !this.freezedInput;
		// Gameplay properties
		this.bloodCount = 0;
		this.freezedInput = false;
		this.isReplayInProgress = false;
		this.devAutoPlayHotseat = false;
		this.replayMode = null;
		this.turnThrottle = false;
		this.turn = 0;
		this._undoSlot = null;
		this.undoUsedRoundByPlayer = new Map<number, number>();
		this.turnHadCommittedAction = false;
		this.metaPowersState = {
			executeMonster: false,
			resetCooldowns: false,
			disableMaterializationSickness: false,
			infiniteEnergy: false,
		};

		// Phaser is created lazily in loadGame() on the first match start.
		// Creating it here (at app boot) was redundant: it was always destroyed
		// and rebuilt moments later by loadGame(), which also triggered a crash
		// when a stale instance's pending async callbacks fired after destruction.

		// Messages
		// TODO: Move strings to external file in order to be able to support translations
		// https://github.com/FreezingMoon/AncientBeast/issues/923
		this.msg = {
			abilities: {
				noTarget: 'No targets available.',
				noPlasma: 'Not enough plasma.',
				noPsy: 'Psyhelm overload: too many units!',
				alreadyUsed: 'This ability has already been used.',
				tooMuch: 'Too much %stat%.',
				notEnough: 'Not enough %stat%.',
				notMoveable: 'This creature cannot be moved.',
				passiveCycle: 'Switches between any usable abilities.',
				passiveUnavailable: 'No usable abilities to switch to.',
			},
			ui: {
				dash: {
					materializeOverload: 'Overload! Maximum number of units controlled',
					selectUnit: 'Please select an available unit from the left grid',
					wrongPlayer: 'Please select an available unit from own unit grid',
					lowPlasma: 'Low Plasma! Cannot materialize the selected unit',
					// plasmaCost :    String :    plasma cost of the unit to materialize
					materializeUnit: (plasmaCost: string) => {
						return 'Materialize unit at target location for ' + plasmaCost + ' plasma';
					},
					materializeUsed: 'Materialization has already been used this round',
					heavyDev: 'This unit is currently under heavy development',
				},
			},
		};

		/* Regex Test for triggers */
		this.triggers = {
			onStepIn: /\bonStepIn\b/,
			onStepOut: /\bonStepOut\b/,
			onReset: /\bonReset\b/,
			onStartPhase: /\bonStartPhase\b/,
			onEndPhase: /\bonEndPhase\b/,
			onMovement: /\bonMovement\b/,
			onUnderAttack: /\bonUnderAttack\b/,
			onDamage: /\bonDamage\b/,
			onHeal: /\bonHeal\b/,
			onAttack: /\bonAttack\b/,
			onCreatureMove: /\bonCreatureMove\b/,
			onCreatureDeath: /\bonCreatureDeath\b/,
			onCreatureSummon: /\bonCreatureSummon\b/,

			onStepIn_other: /\bonOtherStepIn\b/,
			onStepOut_other: /\bonOtherStepOut\b/,
			onReset_other: /\bonOtherReset\b/,
			onStartPhase_other: /\bonOtherStartPhase\b/,
			onEndPhase_other: /\bonOtherEndPhase\b/,
			onMovement_other: /\bonOtherMovement\b/,
			onAttack_other: /\bonOtherAttack\b/,
			onDamage_other: /\bonOtherDamage\b/,
			onHeal_other: /\bonOtherHeal\b/,
			onUnderAttack_other: /\bonOtherUnderAttack\b/,
			onCreatureMove_other: /\bonOtherCreatureMove\b/,
			onCreatureDeath_other: /\bonOtherCreatureDeath\b/,
			onCreatureSummon_other: /\bonOtherCreatureSummon\b/,

			onEffectAttach: /\bonEffectAttach\b/,
			onEffectAttach_other: /\bonOtherEffectAttach\b/,

			onStartOfRound: /\bonStartOfRound\b/,
			onQuery: /\bonQuery\b/,
			oncePerDamageChain: /\boncePerDamageChain\b/,
		};
	}

	loadUnitData(data: UnitData) {
		const dpcolor: PlayerColor[] = ['blue', 'orange', 'green', 'red'];

		this.creatureData = data;

		data.forEach((creature) => {
			if (!creature.playable) {
				return;
			}

			const creatureId = creature.id,
				realm = creature.realm,
				level = creature.level,
				type = (realm.toUpperCase() + level) as CreatureType,
				name = creature.name;

			let count: number, i: number;

			// Create the `creature.type` property
			creature['type'] = type;

			// Load unit shouts
			this.soundsys.loadSound('units/shouts/' + name);

			// Load artwork
			this.getImage(getUrl('units/artwork/' + name));

			if (name == 'Dark Priest') {
				for (i = 0, count = dpcolor.length; i < count; i++) {
					this.getImage(getUrl('units/avatars/' + name + ' player ' + dpcolor[i]));
					this.getImage(getUrl('units/avatars/' + name + ' clone ' + dpcolor[i]));
				}
			} else {
				this.getImage(getUrl('units/avatars/' + name));
			}

			// For code compatibility
			this.availableCreatures[creatureId] = type;
		});
	}

	/**
	 * Fire-and-forget wrapper around {@link loadGame}.
	 *
	 * `loadGame` awaits the Phaser chunk, so it is async. Most call sites are event
	 * handlers (lobby messages, restart, replay) that cannot await it; without this
	 * wrapper a failed load would surface as an unhandled rejection instead of a
	 * logged error.
	 */
	private startGameLoad(
		setupOpt: Partial<GameConfig>,
		matchInitialized?: boolean,
		matchid?: string,
		onLoadCompleteFn?: () => void,
	): void {
		this.loadGame(setupOpt, matchInitialized, matchid, onLoadCompleteFn).catch((error) => {
			if (this.isReplayInProgress) {
				this.isReplayInProgress = false;
				this.replayMode = null;
			}
			console.error('[Game] loadGame failed', error);
		});
	}

	/**
	 * @param {Partial<GameConfig>} setupOpt - Setup options from matchmaking menu
	 * Load all required game files
	 */
	async loadGame(
		setupOpt: Partial<GameConfig>,
		matchInitialized?: boolean,
		matchid?: string,
		// eslint-disable-next-line @typescript-eslint/no-empty-function
		onLoadCompleteFn = () => {},
	) {
		// Guard against a re-entrant load while one is already initializing (e.g. a
		// match-start echo arriving after the host already began loading, or a stray
		// second match-start delivery). Without this, loadGame() can run twice in the
		// same match, spawning a second Phaser instance whose rAF loop outlives the
		// first and throws "this.time is null", and leaving one client's setup
		// half-initialized. We only block an *in-progress* load ('loading'); a fresh
		// match is always allowed (the previous one is torn down by createPhaser's
		// destroyPhaser), so we never block a legitimate rematch.
		if (this.gameState === 'loading') {
			return;
		}

		// Claim the loading state synchronously, before the first `await`.
		// createPhaser() now loads the Phaser chunk asynchronously, so without this
		// a second match-start delivery arriving during that fetch would still see
		// 'initialized' and start a competing load.
		this.gameState = 'loading';
		if (process.env.VITE_FUNJE_TARGET === 'true') {
			funje.loadingStart();
		}
		crazyGames.loadingStart();

		// The old match's drum roll would keep ringing over the loading screen and
		// the new music, since loadGame() below swaps in a brand new SoundSys
		// (and with it a new AudioContext) while the old node is still live.
		this.stopEndGameSound();

		try {
			// Create a fresh Phaser instance for this game session
			// (createPhaser safely destroys any existing Phaser first to prevent duplicates)
			await this.createPhaser();
		} catch (error) {
			// Release the guard so the player can retry instead of being stuck on a
			// screen that will never finish loading.
			this.gameState = 'initialized';
			console.error('[Game] Failed to start Phaser', error);
			throw error;
		}

		// createPhaser() destroys any previous instance, and destroyPhaser() resets
		// the state to 'initialized' — re-assert the loading state it just cleared.
		this.gameState = 'loading';

		// Need to remove keydown listener before new game start
		// to prevent memory leak and mixing hotkeys between start screen and game
		$j(document).off('keydown');

		if (matchid) {
			this.matchid = matchid;
		}

		this.preventSetup = false;
		if (setupOpt) {
			this.configData = setupOpt;
			const setupData = { ...setupOpt };
			delete setupData.players;
			$j.extend(this, setupData);
		}
		// console.log(this);
		this.startLoading();

		const audioSettings = loadAudioSettings();
		this.soundsys = new SoundSys({
			paths: soundPaths,
			musicVolume: audioSettings.musicVolume,
			effectsVolume: audioSettings.sfxLevel,
		});
		this.musicPlayer = this.soundsys.musicPlayer;

		this.whenPhaserBooted(this.Phaser, (phaser) => {
			// Belt-and-suspenders: Phaser sets `isBooted` slightly before the Loader
			// (`load`) is created during boot, so a stale/cached build can call this
			// with `phaser.load` still null and throw "can't access property
			// 'onFileComplete', this.Phaser.load is null". Re-wait rather than crash.
			const load = this.getPhaserLoad(phaser);
			if (!load) {
				this.whenPhaserBooted(phaser, () => this.startAssetLoad(phaser, onLoadCompleteFn));
				return;
			}
			this.startAssetLoad(phaser, onLoadCompleteFn);
		});
	}

	/** Wire up loader completion hooks and queue the game's asset downloads. */
	private startAssetLoad(phaser: Phaser.Game, onLoadCompleteFn: () => void): void {
		// `phaserScene.assets` is the scene's loader seam: the preload batch, the
		// on-demand texture path, and the progress the loader bar reads.
		const load = this.phaserScene?.assets;
		if (!load) {
			console.error('[Game] startAssetLoad: no scene loader');
			return;
		}

		console.log('[Game] Setting up loader events...');
		// The preload batch reports its own progress; the on-demand textures that
		// follow would otherwise keep driving the bar past 100%.
		this._unsubscribeLoadProgress = load.onFileComplete(() => this.loadFinish());
		// One-shot: on-demand textures keep flowing through the same Phaser
		// loader during the match, and its `complete` event fires for every one
		// of them. Re-running setup (or the replay scheduler) on those would
		// re-create the world mid-match.
		load.onceComplete(() => this.finishLoading());
		if (process.env.VITE_FUNJE_TARGET === 'true') {
			load.onceComplete(() => {
				funje.loadingStop();
				funje.gameplayStart();
			});
		}
		load.onceComplete(() => {
			crazyGames.loadingStop();
			crazyGames.gameplayStart();
		});
		load.onceComplete(onLoadCompleteFn);
		this._pendingLoadCompleteFn = onLoadCompleteFn;

		// Preload only what the board needs before it can be drawn: the hex/frame
		// chrome, the shared unit sprites, and the background. Per-unit
		// cardboards, drop pickups and the UI art are fetched on demand — see #678.
		assetsUse(phaser);

		// Background
		const backgroundImage =
			this.background_image ||
			this.configData.background_image ||
			this.configData.combatLocation ||
			locationPaths[0];
		load.image('background', getUrl('locations/' + backgroundImage));
		load.image('AncientBeastLogo', getUrl('interface/AncientBeast'));

		// Prime the browser cache for the shout, artwork and avatar of each unit
		// that can appear. These are UI sounds and art rather than Phaser
		// textures, so they are warmed rather than queued.
		this.loadUnitData(unitData);

		// Start the loader in Phaser 4
		console.log('[Game] Starting loader...');
		load.start();
		console.log('[Game] Loader started, progress:', load.progress);
	}

	hexAt(x: number, y: number): Hex | undefined {
		return this.grid.hexAt(x, y);
	}

	get activePlayer() {
		if (this.multiplayer && this.activeCreature && this.activeCreature.player) {
			return this.activeCreature.player;
		}
		if (this.activeCreature && this.activeCreature.player) {
			return this.activeCreature.player;
		}
		return undefined;
	}

	startLoading() {
		$j('#gameSetupContainer').hide();
		$j('#loader').removeClass('hide');
		$j('body').css('cursor', 'wait');
		// Phaser 2 CE's `game.stage.disableVisibilityChange` had no Phaser 4
		// counterpart; visibility is handled through the browser's own events.
	}

	loadFinish() {
		const progress = this.phaserScene?.assets.progress ?? 0,
			progressWidth = progress + '%';

		$j('#barLoader .progress').css('width', progressWidth);
	}

	finishLoading() {
		// On-demand textures keep flowing through the loader during the match;
		// the progress bar belongs to the preload batch only.
		this._unsubscribeLoadProgress?.();
		this._unsubscribeLoadProgress = undefined;
		this.gameState = 'loaded';
		$j('#combatwrapper').show();
		$j('body').css('cursor', 'default');

		// In multiplayer, always start setup regardless of focus state
		// Headless browsers and tab-switching shouldn't block multiplayer initialization
		if (this.multiplayer || !this.preventSetup) {
			this.preventSetup = false;
			void this.setupAfterDarkPriestCards();
		}
	}

	/**
	 * Fetch the Dark Priest cardboards this match needs, then build the world.
	 *
	 * Every player starts with a Dark Priest, and setup() summons it with no
	 * placement preview in between, so nothing else would ever ask for its
	 * cardboard. Waiting here keeps that one unit out of the general preload: a
	 * 1v1 hotseat match fetches two 45 KiB cardboards rather than all eight
	 * variants, and only for the seats that are actually in play.
	 */
	private async setupAfterDarkPriestCards(): Promise<void> {
		try {
			await Promise.all(this.darkPriestCardboardKeys().map(ensureCardboardReady));
		} catch (error) {
			console.error('[Game] failed to preload Dark Priest cardboards', error);
		}
		// The match may have been torn down while the cardboards were in flight.
		if (this.gameState !== 'loaded') {
			return;
		}
		// Precompile the plasma field shader so the first Dark Priest's
		// shield appears instantly (avoids shader compilation delay on the
		// first field created, which affects the red priest in player 0).
		if (this._phaserEngine) {
			precompilePlasmaShader(this._phaserEngine);
		}
		this.setup(this.gameMode);
	}

	/**
	 * Dark Priest cardboard keys for the seats configured in this match, derived
	 * from the same id → colour and human/bot rules that `setup()` uses.
	 */
	private darkPriestCardboardKeys(): string[] {
		const gameMode = this.gameMode || 2;
		const humanSeats: number[] = this.multiplayer
			? [0, 1, 2, 3].slice(0, gameMode)
			: this.configData.players ?? [0];
		return Array.from({ length: gameMode }, (_, id) =>
			getDarkPriestCardboardKey({
				color: getPlayerColor(id as PlayerID),
				controller:
					this.multiplayer || humanSeats.includes(id) || this.botOpponentIds.has(id as PlayerID)
						? 'human'
						: 'bot',
			}),
		);
	}

	/** Called by {@link GameScene#update} once per Phaser frame. */
	phaserUpdate(_time?: number, delta?: number) {
		if (this._phaserEngine && typeof delta === 'number') {
			this._phaserEngine.advanceClock(delta);
		}
		if (this.gameState != 'playing') {
			return;
		}
		for (const creature of this.creatures) {
			if (creature instanceof Creature && !creature.creatureSprite.destroyed) {
				creature.creatureSprite.tickXray();
			}
		}
	}

	phaserRender() {
		for (let i = 1; i < this.creatures.length; i++) {
			//G.Phaser.debug.renderSpriteBounds(G.creatures[i].sprite);
		}
	}

	// Catch the browser being made inactive to prevent initial rendering bugs.
	onBlur() {
		// Only prevent setup during the loading phase to avoid getting stuck on loading screen
		// when the tab is not focused during asset loading. After loading completes,
		// the preventSetup flag can be used to handle rendering issues on focus.
		if (this.gameState !== 'loading') {
			this.preventSetup = true;
		}
	}

	// Catch the browser coming back into focus so we can render the game board.
	onFocus() {
		this.preventSetup = false;
		// If loaded, call maybeSetup with a tiny delay to prevent rendering issues.
		if (this.gameState == 'loaded') {
			setTimeout(() => {
				this.maybeSetup();
			}, 100);
		}
		// Reapply xray so obstructing units are ghosted without needing cursor movement
		if (this.grid?.lastXrayHex) {
			this.grid.xray(this.grid.lastXrayHex);
		}
	}

	// If no red flags, remove the loading bar and begin rendering the game.
	maybeSetup() {
		if (this.preventSetup || this.gameState !== 'loaded') {
			return;
		}

		$j('#loader').addClass('hide');
		$j('body').css('cursor', 'default');
		this.setup(this.gameMode);
	}

	/**
	 * @param {number} gameMode - Ideally 2 or 4, number of players to configure
	 * Launch the game with the given number of player.
	 */
	setup(gameMode: number) {
		// A rematch reuses this instance, so clear the teardown state before
		// anything schedules deferred work against the new board.
		this.tornDown = false;
		this._deferredTimers.clear();
		this._undoSlot = null;
		this.undoUsedRoundByPlayer?.clear?.();
		this.turnHadCommittedAction = false;

		// Clear existing Phaser objects if setup() was already called once
		// This prevents duplicate input handlers in multiplayer scenarios
		if (this.grid) {
			// Before the world goes away: the board's targeting cursors turn in a
			// loop shared between them, so leaving one registered would keep a
			// removed sprite rotating for the rest of the session.
			stopAllCursorSpinning();
			this.gameEngine.world.removeAll(true);
			this.grid = undefined;
		}

		applyBoardScale(this.Phaser?.scale);

		const bg = this.createBackgroundSprite('background');
		this.backgroundSprite = bg;
		// Mirror the resolution order in startAssetLoad so the secret location
		// switch knows what is currently on screen. Multiplayer lobbies send the
		// placeholder 'default', which names no real location, so fall back to
		// the first backdrop rather than treating it as switchable.
		if (!locationPaths.includes(this.combatLocation)) {
			this.combatLocation = locationPaths.includes(this.background_image)
				? this.background_image
				: locationPaths[0];
		}

		// Reset global counters
		this.trapId = 0;
		this.effectId = 0;
		this.dropId = 0;

		this.grid = new HexGrid({}, this); // Create Hexgrid
		configurePointFacade({
			getCreatures: () => this.creatures.filter(Boolean),
			getCreaturePassablePoints: (_creature) => [],
			getCreatureBlockedPoints: (creature) => {
				if (creature.dead || creature.temp || creature._brbState !== null) {
					return [];
				} else {
					const ps = [];
					for (let i = 0; i < creature.size; i++) {
						ps.push({ x: creature.x - i, y: creature.y });
					}
					return ps;
				}
			},
			getTraps: () => this.traps,
			getTrapPassablePoints: (trap: Trap) => [trap],
			getTrapBlockedPoints: (_trap) => [],
			getDrops: () => this.drops,
			getDropPassablePoints: (drop) => [drop],
			getDropBlockedPoints: (_drop) => [],
		});

		this.startMatchTime = new Date();

		this.$combatFrame = $j('#combatframe');
		this.$combatFrame.show();

		// Remove loading screen
		$j('#matchMaking').hide();
		// Marks the body so the build-version badge in the lower-right corner
		// hides during gameplay (the version is surfaced in the quickInfo
		// tooltip on round-marker hover instead — see gameFormatter in
		// ui/interface.ts).
		$j('body').addClass('in-game');

		this.players = [];
		// Drop any leftover creatures/traps/drops/effects from a previous match.
		// createPhaser() above destroyed their Phaser sprites (clearWorld), so these
		// stale objects would otherwise carry null sprite internals (`this._tweens is
		// null` in resetBounce) into this setup and crash when nextCreature fires the
		// onCloseDash signal that bounces every creature on the board.
		this.creatures = [];
		this.traps = [];
		this.badBreathClouds = [];
		this.drops = [];
		this.effects = [];
		for (let i = 0; i < gameMode; i++) {
			const player = new Player(i as PlayerID, this);
			this.players.push(player);
			// Prefer the platform-provided display name (e.g. CrazyGames username)
			// for the seat, so the scoreboard/vignette show real names.
			const lobbySeat = this.lobbyState?.players.find((seat) => seat.playerIndex === i);
			if (lobbySeat?.displayName) {
				player.displayName = lobbySeat.displayName;
			}
			if (this.multiplayer) {
				player.controller = 'human';
			} else {
				player.controller = this.configData.players?.includes(player.id) ? 'human' : 'bot';
			}
			if (this.botOpponentIds.has(player.id)) {
				player.controller = 'bot';
			}
			player.avatar = getDarkPriestAvatarUrl(player);
			// Initialize players' starting positions
			let pos: Point;

			if (gameMode > 2) {
				// If 4 players
				switch (player.id) {
					case 0:
						pos = {
							x: 0,
							y: 1,
						};
						break;
					case 1:
						pos = {
							x: 15,
							y: 1,
						};
						break;
					case 2:
						pos = {
							x: 0,
							y: 7,
						};
						break;
					case 3:
						pos = {
							x: 15,
							y: 7,
						};
						break;
				}
			} else {
				// If 2 players
				switch (player.id) {
					case 0:
						pos = {
							x: 0,
							y: 4,
						};
						break;
					case 1:
						pos = {
							x: 14,
							y: 4,
						};
						break;
				}
			}

			player.summon('--', pos); // Summon Dark Priest
		}

		if (this.players.length && this.players[0].creatures.length) {
			this.activeCreature = this.players[0].creatures[0]; // Prevent errors
			// Show plasma field for the active Dark Priest immediately at match
			// start, instead of waiting for the first activate() call which is
			// delayed by nextCreature() → nextRound() → nextCreature() chain.
			if (this.activeCreature.isDarkPriest()) {
				this.activeCreature.setPlasmaFieldActiveTurn(true);
			}
		}

		this.UI = new UI(
			{
				isAcceptingInput: this.isAcceptingInput,
			},
			this,
		); // Create UI (not before because some functions require creatures to already exist)

		// Time panic (#700): with a finite time pool, every view's close button
		// glows, as a reminder that the clock keeps running while browsing them
		$j('body').toggleClass('time-panic', this.timePool > 0);

		if (this._pendingReplayFastForward) {
			this.setReplayFastForwardUI?.(false);
			this._pendingReplayFastForward = false;
		}

		const audioSettings = loadAudioSettings();
		this.soundsys.allEffectsMultiplier = audioSettings.sfxLevel;
		setAudioMode(audioSettings.mode, this.soundsys, this.UI);
		// DO NOT CALL LOG BEFORE UI CREATION
		this.gameState = 'playing';

		this.log(`Welcome to Ancient Beast ${version}`);
		this.log('Setting up a ' + gameMode + ' player match');

		this.timeInterval = setInterval(() => {
			this.checkTime();
		}, this.checkTimeFrequency);

		for (const creature of this.creatures) {
			creature.updateHealth();
		}

		if (!this._pendingSnapshot) {
			this.nextCreature();
		}

		this.resizeCombatFrame(); // Resize while the game is starting
		this.UI.resizeDash();

		const resizeGame = () => {
			clearTimeout(this.windowResizeTimeout);
			this.windowResizeTimeout = setTimeout(() => {
				this.resizeCombatFrame();
				this.UI.resizeDash();
			}, 100);
		};

		// Handle resize events
		$j(window).resize(() => {
			// Throttle down to 1 event every 100ms of inactivity
			resizeGame();
			// Refresh Phaser scale to fit the resized window
			refreshScale(this.Phaser?.scale);
			refreshPlasmaRenderScales();
		});

		if (getAudioMode() === 'full') {
			this.soundsys.playMusic();
		}
		if (DEBUG_DISABLE_MUSIC) {
			this.musicPlayer.audio.pause();
		}

		// In a demo ("bot only") match every seat is an AI — there is no local
		// human at all — so the whole round is a spectator event and the cursor
		// blanks after a few seconds of inactivity: a "watching video" feel that
		// restores on the first mouse move. A player-vs-bot match is *not* demo
		// mode: that local human still needs the cursor on their turns, so it is
		// left alone. (See destroyPhaser for the matching teardown.)
		if (
			!this.multiplayer &&
			this.players.length > 0 &&
			this.players.every((player) => player.controller === 'bot')
		) {
			this._stopCursorAutoHide = startCursorAutoHide();
		}
		// If a snapshot was loaded, reconstruct the board now that creatures exist
		if (this._pendingSnapshot) {
			this.reconstructFromSnapshot(this._pendingSnapshot);
			this._pendingSnapshot = null;
		}
		// Prevent a duplicate setup() (e.g. a late focus event) from wiping the
		// restored state back to a fresh match.
		this.preventSetup = true;
	}

	/**
	 * Build the full-viewport backdrop and wire the right-click shortcut that
	 * opens the active creature's card.
	 *
	 * Extracted from {@link setup} so a location change can build an identical
	 * sprite (same size, depth and gestures) and fade one into the other.
	 */
	private createBackgroundSprite(textureKey: string): SpriteHandle {
		const bg = this.gameEngine.add.sprite(0, 0, textureKey);
		// Re-apply (0, 0) after anchoring: Phaser 4 keeps the rendered top-left
		// and shifts x/y by half the texture, which would leave the backdrop
		// hanging off the top-left corner of the viewport.
		bg.setOrigin(0, 0);
		bg.x = 0;
		bg.y = 0;
		bg.setDisplaySize(1920, 1080);
		bg.setDepth(BACKGROUND_DEPTH);

		bg.setInteractive();
		onPointerUp(bg, (pointer) => {
			if (rejectIfTurnFrozen(this) || !this.UI || this.UI.dashopen) {
				return;
			}

			switch (pointer.button) {
				case 0:
					// Left mouse button pressed
					break;
				case 1:
					// Middle mouse button pressed
					break;
				case 2:
					// Right mouse button pressed
					if (this.activeCreature) {
						this.UI.showCreature(this.activeCreature.type, this.activeCreature.player.id);
					}
					break;
			}
		});

		return bg;
	}

	/**
	 * Move the fight to a different combat location, chosen at random.
	 *
	 * Backs the secret Ctrl + click-on-the-logo gesture in {@link UI}. The new
	 * backdrop is cross-faded over the old one so the board never flashes, and
	 * the location is only recorded locally: it is cosmetic scenery, not
	 * gameplay state, so a peer that never switched keeps its own backdrop.
	 */
	randomizeCombatLocation(): string | undefined {
		if (!this.backgroundSprite) {
			return undefined;
		}
		// "A different one": exclude the location already on screen so repeated
		// clicks always visibly change something.
		const alternatives = locationPaths.filter((path) => path !== this.combatLocation);
		const pool = alternatives.length > 0 ? alternatives : locationPaths;
		const next = pool[Math.floor(Math.random() * pool.length)];
		this.setCombatLocation(next);
		return next;
	}

	/**
	 * Point the match at `location`, fading the backdrop across to it.
	 *
	 * The location texture is fetched on demand (locations are not part of the
	 * preload batch) and the swap only completes once it has decoded, so the
	 * fade never reveals an empty backdrop.
	 */
	private setCombatLocation(location: string): void {
		const previous = this.backgroundSprite;
		if (!previous || !location || location === this.combatLocation) {
			return;
		}

		this.combatLocation = location;
		this.background_image = location;
		if (this.configData) {
			this.configData.combatLocation = location;
			this.configData.background_image = location;
		}

		loadTexture(location, `locations/${location}`, () => {
			// A rematch or a reset may have replaced the backdrop while the
			// texture was still in flight; that world owns its own scenery now.
			if (this.backgroundSprite !== previous) {
				return;
			}
			const engine = this.gameEngine;
			// The incoming backdrop takes a fixed depth just above the outgoing
			// one so the two overlap exactly, then the old sprite is retired. It
			// stops taking input straight away: both cover the viewport, and the
			// right-click shortcut must not fire twice mid-fade.
			const incoming = this.createBackgroundSprite(location);
			incoming.alpha = 0;
			incoming.setDepth(BACKGROUND_FADE_DEPTH);
			previous.disableInteractive();
			engine.tween(incoming).to({ alpha: 1 }, LOCATION_FADE_DURATION, Easing.Linear.None).start();
			const fadeOut = engine
				.tween(previous)
				.to({ alpha: 0 }, LOCATION_FADE_DURATION, Easing.Linear.None);
			fadeOut.onComplete.addOnce(() => {
				previous.destroy();
			});
			fadeOut.start();
			this.backgroundSprite = incoming;
		});
	}

	async createLobby(config: MultiplayerGameConfig): Promise<LobbySession> {
		if (!this.lobby) {
			this.lobby = new LobbyClient(this, createLobbyProvider());
		}
		const session = await this.lobby.createMatch(config);
		this.lobbyCode = session.code;
		this.lobbyState = this.lobby.getLobbyState();
		return session;
	}

	async joinLobbyByCode(code: string): Promise<LobbySession> {
		if (!this.lobby) {
			this.lobby = new LobbyClient(this, createLobbyProvider());
		}
		const session = await this.lobby.joinMatch(code);
		this.lobbyCode = code;
		this.lobbyState = this.lobby.getLobbyState();
		return session;
	}

	startMultiplayerMatch(configOverride?: Record<string, unknown>): void {
		if (!this.lobby || !this.lobby.isHost()) {
			return;
		}
		const lobbyState = this.lobby.getLobbyState();
		const config = (configOverride ?? lobbyState.config) as GameConfig;
		if (
			(config.gameMode !== 2 && config.gameMode !== 4) ||
			lobbyState.players.length !== config.gameMode
		) {
			console.warn(
				'[Game] Cannot start multiplayer match without the configured number of players',
				lobbyState.players.length,
				config.gameMode,
			);
			return;
		}
		this.lobby.markMatchStarted();
		// The room is full once the match starts; stop advertising it as joinable.
		this.lobby.markRoomStarted();
		this.lobby.sendAction({
			type: 'match-start',
			config,
			players: lobbyState.players,
			host: lobbyState.host,
			hostPeerId: lobbyState.hostPeerId,
		});
		this.multiplayer = true;
		this.startGameLoad(config as Partial<GameConfig>, true);
	}

	handleLobbyMessage(message: GameMessage): void {
		if (message.type === 'intent') {
			const intent = message.intent;
			switch (intent.kind) {
				case 'skip':
					this.action({ action: 'skip' }, {});
					break;
				case 'delay':
					this.action({ action: 'delay' }, {});
					break;
				case 'move':
					this.action(
						{ action: 'move', target: intent.target, path: intent.path },
						{
							callback: () => {
								this.activeCreature?.queryMove();
							},
						},
					);
					break;
				case 'ability':
					this.action(
						{
							action: 'ability',
							id: intent.id,
							target: intent.target,
							args: intent.args,
						},
						{},
					);
					break;
			}
			return;
		}
		if (message.type === 'match-start') {
			// Idempotency guard: the host calls loadGame() directly in
			// startMultiplayerMatch() and ALSO receives its own echoed
			// match-start over the transport, so this handler can fire twice
			// for the same match. A redundant match-start can also arrive from
			// redelivery while loading is still in flight. If a match is already
			// loading or in progress, ignore the duplicate so we don't destroy
			// and recreate Phaser (which can start a dead game's loop and throw).
			// A brand-new match after a previous one ended (gameState 'ended')
			// is still allowed through.
			if (
				this.gameState === 'loading' ||
				this.gameState === 'loaded' ||
				this.gameState === 'playing'
			) {
				return;
			}
			this.multiplayer = true;
			this.botOpponentIds = new Set(
				(message.players || [])
					.filter((player) => player.isBot)
					.map((player) => player.playerIndex),
			);
			this.startGameLoad(message.config as Partial<GameConfig>, true);
			return;
		}
		if (message.type === 'match-loaded') {
			return;
		}
		if (message.type === 'sync-snapshot') {
			// Devvit snapshots currently carry only config, not full board state.
			// Reloading an active match here desynchronizes clients (different maps,
			// missing priests, repeated round logs). Only allow bootstrap-time use.
			if (this.gameState === 'initialized' || this.gameState === 'ended') {
				this.multiplayer = true;
				this.startGameLoad(message.config as Partial<GameConfig>, true);
			}
			return;
		}
		if (message.type === 'turn-update') {
			if (message.turn > this.turn) {
				this.turn = message.turn;
			}
			const creature = this.creatures[message.creatureId];
			if (creature) {
				if (this.activeCreature?.id === creature.id) {
					return;
				}
				this.activeCreature = creature;
				creature.activate();
				this.UI.updateActivebox();
				this.updateQueueDisplay();
			}
			return;
		}
		if (message.type === 'action-end') {
			const creature = this.creatures[message.creatureId];
			if (creature) {
				if (message.action === 'skip') {
					this.activeCreature = creature;
					this.skipTurn(undefined, true);
				} else if (message.action === 'delay') {
					this.activeCreature = creature;
					this.delayCreature(undefined, true);
				}
			}
			return;
		}
		if (message.type === 'action-move') {
			const creature = this.creatures[message.creatureId];
			if (creature) {
				this.activeCreature = creature;
				// Shares applyMoveRecord() with action() (the saved-log replay
				// dispatcher) instead of a second hand-rolled implementation of
				// "apply a move action" — one canonical code path for both, so fixes
				// (like replaying the exact recorded path) can't drift out of sync
				// between live multiplayer relay and file replay.
				this.applyMoveRecord({ target: message.target, path: message.path }, () => {
					creature.queryMove();
				});
			}
			return;
		}
		if (message.type === 'action-ability') {
			const creature = this.creatures[message.creatureId];
			if (creature) {
				this.activeCreature = creature;
				const ability = creature.abilities[message.id];
				if (ability) {
					const args = Array.isArray(message.args) ? [...message.args] : [];
					if (message.target.type === 'hex') {
						const hex = this.grid.hexes[message.target.y][message.target.x];
						args.unshift(hex);
						ability.animation2({ arg: args });
					} else if (message.target.type === 'creature') {
						const targetCreature = this.creatures[message.target.crea];
						if (targetCreature) {
							args.unshift(targetCreature);
							ability.animation2({ arg: args });
						}
					} else if (message.target.type === 'array') {
						const hexArray = message.target.array.map((item) => this.grid.hexes[item.y][item.x]);
						args.unshift(hexArray);
						ability.animation2({ arg: args });
					}
				}
			}
			return;
		}
		if (message.type === 'creature-died') {
			// Authoritative death confirmation broadcast by the client whose action
			// caused it (see Creature.die()). The acting client already applied the
			// death locally before sending, so the receiver only force-applies it
			// when its own state still has the creature alive — this is what
			// prevents "creature died for one player, still alive for the other".
			// `remote=true` suppresses re-broadcasting to avoid an echo loop.
			const creature = this.creatures[message.creatureId];
			if (creature && !creature.dead) {
				const killer = message.killerId != null ? this.creatures[message.killerId] : undefined;
				creature.die(killer ?? { player: creature.player }, true);
			}
			return;
		}
		if (message.type === 'player-left') {
			console.warn(
				'[Game.handleLobbyMessage] Received player-left:',
				message.player?.playerId,
				'gameState:',
				this.gameState,
				'isPlaying:',
				this.gameState === 'playing',
			);
			if (this.gameState === 'playing') {
				const leavingPlayer = message.player;
				const hostPeerId = this.lobby?.getLobbyState()?.hostPeerId;
				const leavingWasHost = leavingPlayer?.peerId === hostPeerId;
				const reason = leavingWasHost
					? 'Host disconnected. Match ended.'
					: 'Player disconnected. Match ended.';
				this.endGame(reason);
			}
			return;
		}
	}

	sendMultiplayerMove(
		target: { x: number; y: number },
		path?: Array<{ x: number; y: number }>,
	): void {
		if (!this.multiplayer || !this.lobby || !this.activeCreature) {
			return;
		}
		if (this.authority) {
			this.sendIntent({ kind: 'move', target, path } as Intent);
			return;
		}
		this.lobby.sendAction({
			type: 'action-move',
			target,
			path,
			playerId: this.lobby.getLocalPlayer()?.playerId || '',
			creatureId: this.activeCreature.id,
		});
	}

	sendMultiplayerAbility(params: { target: AbilityTarget; id: number; args: unknown[] }): void {
		if (!this.multiplayer || !this.lobby || !this.activeCreature) {
			return;
		}
		// authority mode: emit an `Intent` (input) instead of a relay action
		// message. The acting client does NOT apply locally here — the processor
		// applies it through the engine and broadcasts the resulting
		// authoritative state, which this client adopts (see
		// adoptAuthoritativeState). The relay path below stays as the safeguard
		// when authority is false.
		if (this.authority) {
			this.sendIntent({
				kind: 'ability',
				id: params.id,
				target: params.target,
				args: params.args,
			} as Intent);
			return;
		}
		this.lobby.sendAction({
			type: 'action-ability',
			id: params.id,
			target: params.target,
			args: params.args,
			playerId: this.lobby.getLocalPlayer()?.playerId || '',
			creatureId: this.activeCreature.id,
		});
	}

	/** Send a player input to the authoritative server (transport-agnostic). */
	sendIntent(intent: Intent): void {
		if (!this.lobby) {
			return;
		}
		void this.lobby.sendIntent(intent);
	}

	/**
	 * Adopt an authoritative state snapshot as the single source of truth.
	 * Reconciles creature positions/health/energy/dead/status, the queue order,
	 * the active creature, turn/round, and player scores to match the server.
	 * Used in server-authoritative mode so every client converges on identical
	 * state regardless of its own (now-irrelevant) local simulation.
	 */
	adoptAuthoritativeState(state: AuthoritativeState): void {
		// Best-effort reconciliation against the real `Game`/`Creature` shapes,
		// which are stricter than the serializable snapshot. Cast to `any` so the
		// authoritative state can drive the live game without fighting internal
		// types; the fields we set are the canonical ones `serializeState` reads.
		const g = this as any; // eslint-disable-line @typescript-eslint/no-explicit-any
		for (const snap of state.creatures) {
			const creature = g.creatures[snap.id];
			if (!creature) {
				continue;
			}
			creature.x = snap.x;
			creature.y = snap.y;
			creature.health = snap.health;
			if (creature.stats) {
				creature.stats.health = snap.maxHealth;
				creature.stats.energy = snap.maxEnergy;
			}
			creature.energy = snap.energy;
			creature.dead = snap.dead;
			if ('isVaporized' in creature) creature.isVaporized = snap.vaporized;
			creature.remainingMove = snap.remainingMove;
			if (typeof snap.movementPool === 'number') {
				creature.movementPool = snap.movementPool;
			}
			if (creature.status) {
				creature.status.frozen = snap.status.frozen;
				creature.status.dizzy = snap.status.dizzy;
				creature.status.cryostasis = snap.status.cryostasis;
			}
			if (snap.dead && !creature.dead && typeof creature.die === 'function') {
				try {
					creature.die(true);
				} catch {
					/* best-effort; state fields already set above */
				}
			}
			// Keep the cardboard, its hex occupancy and the health indicator on the
			// same hex the authoritative state says the creature is on. Writing
			// grid coordinates straight to the sprite (as the previous code did)
			// left the cardboard sitting at (x, y) pixels, far off the board.
			if (typeof creature.setPosition === 'function') {
				try {
					creature.setPosition(snap.x, snap.y);
				} catch {
					/* non-fatal */
				}
			}
		}

		g.turn = state.turn;
		g.round = state.round;
		this.gameStateMachine.synchronize(state.gameState);
		g.activeCreature =
			state.activeCreatureId != null ? g.creatures[state.activeCreatureId] : g.activeCreature;

		for (const playerSnap of state.players) {
			const player = g.players[playerSnap.playerIndex];
			const score = player && player.score;
			if (score && typeof score.setTotal === 'function') {
				score.setTotal(playerSnap.score);
			}
		}
	}
	/**
	 * Resize the combat frame
	 */
	resizeCombatFrame() {
		if ($j('#cardwrapper').width() < $j('#card').width()) {
			$j('#cardwrapper_inner').width();
		}
	}

	/**
	 * Replace the current queue with the next queue
	 */
	nextRound(remote?: boolean) {
		this.turn++;
		try {
			ageBadBreathClouds(this);
		} catch {
			// ignore
		}
		try {
			expireBadBreathClouds(this);
		} catch {
			// ignore
		}
		this.log(`Round ${this.turn}`, 'roundmarker', true);
		this.onStartOfRound();
		this.botController.maybeForceOffensive();
		this.nextCreature(remote);
	}

	/**
	 * Activate the next creature in queue
	 */
	nextCreature(remote?: boolean) {
		this._undoSlot = null;
		this.turnHadCommittedAction = false;
		// Captured before any reassignment below so the broadcast gate can tell
		// whose turn is actually ending. This matters when nextCreature() is
		// invoked indirectly (e.g. Creature.die() ending the active creature's
		// turn as a side effect of an ability) rather than via a direct local
		// skipTurn/delayCreature call carrying an explicit `remote` flag. In
		// Devvit mode, opponent actions (moves/abilities) are replayed locally
		// via the same code path that a live action takes, so without this check
		// BOTH clients would end up broadcasting their own 'turn-update' for the
		// same transition, causing races between the two players' turn state.
		const previousActiveCreature = this.activeCreature;

		// The dash belongs to the turn being handed over, so it is dismissed
		// whenever the next queued creature is a different one. Match start is
		// the exception: setup() parks activeCreature on the first queued
		// creature as a placeholder and then calls nextCreature() at turn 0,
		// which only defers to nextRound() — which calls straight back in here
		// for the real first turn. Both entries used to dismiss the dash, and
		// the second one lands a few hundred milliseconds after setup(), long
		// enough for a player who opened the dash during the match start to
		// watch it slam shut again over that very same creature.
		if (this.queue.queue[0] !== this.activeCreature) {
			this.UI.closeDash();
			this.UI.btnToggleDash.changeState('normal');
		}

		this.grid.clearAllXray(); // Clear Xray without re-triggering ghostOverlap

		if (this.gameState == 'ended') {
			return;
		}

		this.stopTimer();
		// Delay (skipped while backgrounded — see getVisibilityAwareDelay)
		setTimeout(() => {
			// This chain outlives the call that scheduled it by
			// hundreds of milliseconds, so `destroyPhaser()` can run
			// first — a rematch tearing the old match down, or a
			// headless match released the moment it settled. `UI` is
			// nulled by that teardown and `tornDown` is the designed
			// "dead board" signal every deferred entry point reads, so
			// notice it here rather than write to a torn-down game.
			if (this.tornDown) return;
			const interval = setInterval(() => {
				clearInterval(interval);
				if (this.tornDown) return;

				let differentPlayer = false;

				if (this.queue.isCurrentEmpty() || this.turn === 0) {
					this.nextRound(remote); // Switch to the next Round
					return;
				} else {
					const next = this.queue.queue[0];
					if (isQueueEvent(next)) {
						let completed = false;
						next.resolve(() => {
							if (completed) return;
							completed = true;
							this.queue.removeEvent(next);
							this.updateQueueDisplay();
							this.nextCreature(remote);
						});
						this.updateQueueDisplay();
						return;
					}

					if (this.activeCreature && this.activeCreature) {
						differentPlayer = this.activeCreature.player != next.player;
					} else {
						differentPlayer = true;
					}

					const last = this.activeCreature;
					this._undoSlot = null;
					this.turnHadCommittedAction = false;
					this.activeCreature = next; // Set new activeCreature

					if (!last.dead) {
						last.updateHealth(); // Update health display due to active creature change
					}
				}

				// Play heartbeat sound on other player's turn
				if (differentPlayer) {
					this.soundsys.playHeartBeat('sounds/heartbeat');
				}

				this.log('Active Creature: %CreatureName' + this.activeCreature.id + '%');
				// Block ability icon state changes during the turn transition (fold + unfold).
				// activate() resets abilities via setUsed() which would otherwise flash icons.
				this.UI._abilityPanelAnimating = true;
				// The new active creature's queryMove() will replay hover once its handlers
				// are installed; suppress that single replay to avoid a stale cursor preview.
				this.grid.suppressNextHoverRefresh = true;
				this.activeCreature.activate();
				// console.log(this.activeCreature);

				// Show mini tutorial in the first round for each player
				if (this.turn == 1) {
					this.log('The active unit has a bouncing indicator');
					this.log('It uses a plasma field to protect itself');
					this.log('Its portrait is displayed in the lower left');
					this.log("Above the portrait are the unit's abilities");
					this.log('The ones with brighter icons are usable');
					this.log('Use the materialize ability to summon');
					this.log('Making units drains your plasma points');
					this.log('Press the hourglass icon to skip the turn');
					this.log(
						'Press the Tutorial button for some guidance',
						`tutorial-hint ${this.activeCreature.player.color}`,
					);
				}
				// Updates UI to match new creature
				this.UI.updateActivebox();
				this.updateQueueDisplay();
				this.channels.creature.emit('activate', { creature: this.activeCreature });
				// Only the client whose own player controlled the *outgoing* creature
				// broadcasts the turn transition. Without this, a locally-replayed
				// remote action that ends in the opponent's creature dying (and thus
				// ending its own turn) would cause this client to also broadcast a
				// 'turn-update', racing with the authoritative one from the acting
				// client and desyncing whose turn each side thinks it is.
				const localPlayerIndex = this.lobby?.getLocalPlayer()?.playerIndex;
				const wasLocalPlayersTurn =
					!previousActiveCreature || previousActiveCreature.player.id === localPlayerIndex;
				if (
					this.multiplayer &&
					this.playersReady &&
					this.lobby &&
					!remote &&
					wasLocalPlayersTurn &&
					!this.authority
				) {
					this.lobby.sendAction({
						type: 'turn-update',
						playerId: this.lobby.getLocalPlayer()?.playerId || '',
						creatureId: this.activeCreature.id,
						turn: this.turn,
					});
				} else {
					this.playersReady = true;
				}
			}, getVisibilityAwareDelay(this.replayMode === 'load' ? 0 : 50));
		}, getVisibilityAwareDelay(this.replayMode === 'load' ? 0 : 300));
	}

	updateQueueDisplay(excludeActiveCreature?) {
		if (this.UI) {
			this.UI.updateQueueDisplay(excludeActiveCreature);
		}
	}

	/**
	 * @param {any} obj - Any variable to display in console and game log
	 * Display obj in the console log and in the game log
	 */
	log(obj, htmlclass?, ifNoTimestamp = false) {
		// Formating
		let stringConsole = obj,
			stringLog = obj,
			creature: Creature;

		const totalCreatures = this.creatures.length;

		for (let i = 0; i < totalCreatures; i++) {
			creature = this.creatures[i];

			if (creature) {
				stringConsole = stringConsole.replace(
					'%CreatureName' + i + '%',
					(creature.player.displayName || creature.player.name) + "'s " + creature.name,
				);
				stringLog = stringLog.replace(
					'%CreatureName' + i + '%',
					"<span class='" + creature.player.color + "'>" + creature.name + '</span>',
				);
			}
		}

		// Player-colored fragments: %CreatureColor<id>%text%EndCreatureColor%
		stringLog = stringLog.replace(
			/%CreatureColor(\d+)%([\s\S]*?)%EndCreatureColor%/g,
			(match, id, text) => {
				const colored = this.creatures[Number(id)];
				return colored ? "<span class='" + colored.player.color + "'>" + text + '</span>' : text;
			},
		);
		stringConsole = stringConsole.replace(/%CreatureColor\d+%([\s\S]*?)%EndCreatureColor%/g, '$1');

		if (!DEBUG_DISABLE_GAME_STATUS_CONSOLE_LOG) {
			console.log(stringConsole);
		}
		this.UI.chat.addMsg(stringLog, htmlclass, ifNoTimestamp);
	}

	togglePause() {
		if (this.freezedInput && this.pause) {
			this.pause = false;
			this.freezedInput = false;
			this.pauseTime += new Date().valueOf() - this.pauseStartTime.valueOf();
			$j('#pause').remove();
			this.startTimer();
		} else if (!this.pause && !this.freezedInput) {
			this.pause = true;
			this.freezedInput = true;
			this.pauseStartTime = new Date();
			this.stopTimer();
			$j('#ui').append('<div id="pause">Pause</div>');
		}
	}

	/**
	 * Only true when this client is NOT authoritative for the currently active
	 * creature's turn in a multiplayer match (i.e. it belongs to the other
	 * human player). Automatic turn-ending triggers (turn timer expiry,
	 * frozen/dizzy/dazzled/BRB status in Creature.activate()) run locally on
	 * every client, so without this check both clients could independently
	 * skip and broadcast for the same turn transition, double-advancing the
	 * queue on whichever client applies both its own and the echoed remote
	 * skip. Bot-controlled creatures are exempt since bots run locally on
	 * every client rather than being owned by a specific human player.
	 */
	private isOtherPlayersTurn(): boolean {
		return (
			this.multiplayer &&
			!!this.lobby &&
			this.activeCreature &&
			this.activeCreature.player?.controller !== 'bot' &&
			!this.lobby.isMyTurn()
		);
	}

	private isTurnActionUnavailable(): boolean {
		return this.isSeatBotControlled(this.activeCreature?.player) || this.isOtherPlayersTurn();
	}

	/**
	 * Whether the given seat should be driven by the bot.
	 *
	 * Normally this is just `controller === 'bot'`, but the dev hotseat takeover
	 * (Shift+P) temporarily treats human seats as bots so a hotseat match can be
	 * auto-played. Never applies in multiplayer, where seats are owned by
	 * separate clients.
	 */
	isSeatBotControlled(player?: Player): boolean {
		if (!player) {
			return false;
		}
		if (player.controller === 'bot') {
			return true;
		}
		return this.devAutoPlayHotseat && !this.multiplayer && player.controller === 'human';
	}

	/**
	 * Toggle the dev-only hotseat takeover (Shift+P in dev builds).
	 *
	 * When enabled, the active human seat is handed to the bot immediately and
	 * every subsequent human seat is auto-played until the toggle is turned off
	 * again. No-op in multiplayer.
	 */
	toggleDevAutoPlay(): void {
		this._undoSlot = null;
		if (this.multiplayer || this.gameState !== 'playing') {
			return;
		}
		this.devAutoPlayHotseat = !this.devAutoPlayHotseat;
		if (this.devAutoPlayHotseat) {
			this.log('Dev: hotseat auto-play enabled', 'roundmarker', true);
			if (this.activeCreature) {
				this.botController.startTurn(this.activeCreature);
			}
		} else {
			this.log('Dev: hotseat auto-play disabled', 'roundmarker', true);
			this.botController.stop();
		}
		// Resync the side panel: the Skip/Delay buttons and the bot-turn cursor
		// classes are only recomputed here, so without this the Skip Turn button
		// stays disabled after the bot is stopped mid-turn.
		this.UI?.updateActivebox();
	}

	/**
	 * End turn for the current unit
	 */
	skipTurn(o?, remote?: boolean) {
		if (!remote && this.isOtherPlayersTurn()) {
			return;
		}

		// NOTE: If skipping a turn and there is a temp creature, destroy it.
		this.creatures.filter((c) => c?.temp).forEach((c) => c.destroy());

		if (this.turnThrottle && !remote) {
			return;
		}

		if (!remote && this.multiplayer && this.lobby) {
			if (this.authority) {
				this.sendIntent({ kind: 'skip' } as Intent);
				return;
			}
			this.lobby.sendAction({
				type: 'action-end',
				action: 'skip',
				playerId: this.lobby.getLocalPlayer()?.playerId || '',
				creatureId: this.activeCreature?.id || 0,
			});
		}

		o = $j.extend(
			{
				// eslint-disable-next-line @typescript-eslint/no-empty-function
				callback: function () {},
				noTooltip: false,
				tooltip: 'Skipped',
			},
			o,
		);

		this.turnThrottle = true;
		this.UI.btnSkipTurn.changeState('disabled');
		this.UI.btnDelay.changeState('disabled');

		setTimeout(
			() => {
				this.turnThrottle = false;
				this.UI.btnSkipTurn.changeState(this.isTurnActionUnavailable() ? 'disabled' : 'normal');

				if (
					!this.turnHadCommittedAction &&
					this.activeCreature?.canWait &&
					this.queue.queue.length > 1
				) {
					this.UI.btnDelay.changeState(this.isTurnActionUnavailable() ? 'disabled' : 'normal');
				}
				this.UI?.updateDelayUndoButton?.();

				o.callback.apply();
			},
			this.replayMode === 'load' ? 0 : 1000,
		);

		if (this.activeCreature) {
			this.activeCreature.facePlayerDefault();

			const skipTurn = new Date();
			const p = this.activeCreature.player;
			p.totalTimePool = p.totalTimePool - (skipTurn.valueOf() - p.startTime.valueOf());
			this.pauseTime = 0;
			// Block icon state changes for the entire fold+unfold cycle.
			// Must be set before deactivate() which calls queryMove(null) → selectAbility(-1) → checkAbilities.
			this.UI._abilityPanelAnimating = true;

			// Animate out the no-action hint before deactivating
			if (this.activeCreature.noActionPossible) {
				this.activeCreature.fadeOutNoActionHints();
			}

			this.activeCreature.deactivate('turn-end');
			const activeCreature = this.activeCreature;
			this.nextCreature(remote);

			setTimeout(
				() => {
					if (!o.noTooltip) {
						activeCreature.hint(o.tooltip, 'msg_effects');
					}
				},
				this.replayMode === 'load' ? 0 : 350,
			);
		}
	}

	/**
	 * Delay the action turn of the current creature
	 * o - object containing a callback function
	 */

	delayCreature(o?, remote?: boolean) {
		if (!this.activeCreature?.canWait || this.queue.isCurrentEmpty()) {
			return;
		}

		if (!remote && this.isOtherPlayersTurn()) {
			return;
		}

		if (this.turnThrottle && !remote) {
			return;
		}

		if (!remote && this.multiplayer && this.lobby) {
			if (this.authority) {
				this.sendIntent({ kind: 'delay' } as Intent);
				return;
			}
			this.lobby.sendAction({
				type: 'action-end',
				action: 'delay',
				playerId: this.lobby.getLocalPlayer()?.playerId || '',
				creatureId: this.activeCreature?.id || 0,
			});
		}

		o = $j.extend(
			{
				// eslint-disable-next-line @typescript-eslint/no-empty-function
				callback: function () {},
			},
			o,
		);

		this.turnThrottle = true;
		this.UI.btnSkipTurn.changeState('disabled');
		this.UI.btnDelay.changeState('disabled');

		setTimeout(
			() => {
				this.turnThrottle = false;
				this.UI.btnSkipTurn.changeState(this.isTurnActionUnavailable() ? 'disabled' : 'normal');
				if (
					!this.turnHadCommittedAction &&
					this.activeCreature?.canWait &&
					!this.queue.isCurrentEmpty()
				) {
					this.UI.btnDelay.changeState(this.isTurnActionUnavailable() ? 'disabled' : 'slideIn');
				}
				this.UI?.updateDelayUndoButton?.(true);

				o.callback.apply();
			},
			this.replayMode === 'load' ? 0 : 1000,
		);

		const skipTurn = new Date(),
			p = this.activeCreature.player;

		p.totalTimePool = p.totalTimePool - (skipTurn.valueOf() - p.startTime.valueOf());
		this.activeCreature.wait();
		this.nextCreature(remote);
	}

	startTimer() {
		clearInterval(this.timeInterval);

		// The timer is restarted from async ability callbacks; the active creature
		// can already be gone by the time one lands.
		if (!this.activeCreature?.player) return;

		const totalTime = new Date().valueOf();
		this.activeCreature.player.startTime = new Date(totalTime - this.pauseTime);
		this.checkTime();

		this.timeInterval = setInterval(() => {
			this.checkTime();
		}, this.checkTimeFrequency);
	}

	stopTimer() {
		clearInterval(this.timeInterval);
	}

	checkTime() {
		if (this.gameState === 'ended') {
			return;
		}

		const date = new Date().valueOf() - this.pauseTime,
			p = this.activeCreature.player,
			alertTime = 5, // In seconds
			totalPlayers = this.gameMode;

		let msgStyle: CreatureHintType = 'msg_effects';

		p.totalTimePool = Math.max(p.totalTimePool, 0); // Clamp

		// Check all timepools
		// Check is always true for infinite time
		let playerStillHaveTime = this.timePool > 0 ? false : true;
		for (let i = 0; i < totalPlayers; i++) {
			// Each player
			playerStillHaveTime = this.players[i].totalTimePool > 0 || playerStillHaveTime;
		}

		// Check Match Time
		if (!playerStillHaveTime) {
			this.endGame();
			return;
		}

		this.UI.updateTimer();

		const startTime = p.startTime.valueOf();

		// Turn time and timepool not infinite
		if (this.timePool > 0 && this.turnTimePool > 0) {
			if (
				(date - startTime) / 1000 > this.turnTimePool ||
				p.totalTimePool - (date - startTime) < 0
			) {
				if (p.totalTimePool - (date - startTime) < 0) {
					p.deactivate(); // Only if timepool is empty
				}

				this.skipTurn();
				return;
			} else {
				if ((p.totalTimePool - (date - startTime)) / 1000 < alertTime) {
					msgStyle = 'damage';
				}

				if (this.turnTimePool - (date - startTime) / 1000 < alertTime && this.UI.dashopen) {
					// Alert
					this.UI.btnToggleDash.changeState('glowing');
					this.activeCreature.hint(
						// Math.ceil(this.turnTimePool - (date - p.startTime) / 1000),
						Math.ceil(this.turnTimePool - (date - startTime) / 1000).toString(),
						msgStyle,
					);
				}
			}
		} else if (this.turnTimePool > 0) {
			// Turn time is not infinite
			if ((date - startTime) / 1000 > this.turnTimePool) {
				this.skipTurn();
				return;
			} else {
				if (this.turnTimePool - (date - startTime) / 1000 < alertTime && this.UI.dashopen) {
					// Alert
					this.UI.btnToggleDash.changeState('glowing');
					this.activeCreature.hint(
						Math.ceil(this.turnTimePool - (date - startTime) / 1000).toString(),
						msgStyle,
					);
				}
			}
		} else if (this.timePool > 0) {
			// Timepool is not infinite
			if (p.totalTimePool - (date - startTime) < 0) {
				p.deactivate();
				this.skipTurn();
				return;
			} else {
				if (p.totalTimePool - (date - startTime) < alertTime) {
					msgStyle = 'damage';
				}

				if (this.turnTimePool - (date - startTime) / 1000 < alertTime && this.UI.dashopen) {
					// Alert
					this.UI.btnToggleDash.changeState('glowing');
					this.activeCreature.hint(
						Math.ceil(this.turnTimePool - (date - startTime) / 1000).toString(),
						msgStyle,
					);
				}
			}
		}
	}

	/**
	 * @param {CreatureType} type - Creature's type (ex: "--" for Dark Priest)
	 * Query the database for creature stats.
	 * Additonaly, ensure that a `type` property exists on each creature.
	 */
	retrieveCreatureStats(type: CreatureType) {
		const totalCreatures = this.creatureData.length;
		let fallback: (typeof unitData)[number] | undefined;

		for (let i = totalCreatures - 1; i >= 0; i--) {
			if (
				this.creatureData[i].type == type ||
				this.creatureData[i].realm + this.creatureData[i].level == type
			) {
				if (!this.creatureData[i].type) {
					// When type property is missing, create it using formula: concat(realm + level)
					this.creatureData[i].type = this.creatureData[i].realm + this.creatureData[i].level;
				}
				if (this.creatureData[i].playable) {
					return this.creatureData[i];
				}
				if (!fallback) {
					fallback = this.creatureData[i];
				}
			}
		}

		return fallback;
	}

	triggerAbility(trigger, arg, retValue?) {
		// Reached from deferred callbacks that can outlive teardown. Every ability
		// requirement below queries the board, so bailing here covers the whole fan-out
		// rather than each ability's own deref.
		if (this.tornDown || !this.grid) return retValue;

		const [triggeredCreature, required] = arg;

		// For triggered creature
		triggeredCreature.abilities.forEach((ability) => {
			// If the creature is dead and the trigger is not onCreatureDeath, return
			if (triggeredCreature.dead === true && trigger !== 'onCreatureDeath') {
				return;
			}

			if (this.triggers[trigger].test(ability.getTrigger())) {
				if (ability.require(required)) {
					retValue = ability.animation(required);
				}
			}
		});

		// For other creatures
		// Resolve the matcher once: this runs for every ability of every creature
		// on a trigger that fires several times per walk step and per damage, so
		// the `trigger + '_other'` concat and the property lookup were being redone
		// for every single one.
		const otherTrigger = this.triggers[trigger + '_other'];
		if (!otherTrigger) {
			return retValue;
		}

		this.creatures.forEach((creature) => {
			if (!creature || triggeredCreature === creature || creature.dead === true) {
				return;
			}

			creature.abilities.forEach((ability) => {
				if (otherTrigger.test(ability.getTrigger())) {
					if (ability.require(required)) {
						retValue = ability.animation(required, triggeredCreature);
					}
				}
			});
		});

		return retValue;
	}

	triggerEffect(trigger, arg, retValue?) {
		const [triggeredCreature, required] = arg;

		// For triggered creature
		triggeredCreature.effects.forEach((effect) => {
			if (triggeredCreature.dead === true) {
				return;
			}

			if (this.triggers[trigger].test(effect.trigger)) {
				retValue = effect.activate(required);
			}
		});

		// For other creatures
		// See `triggerAbility`: resolve the matcher once rather than rebuilding
		// `trigger + '_other'` for every effect of every creature.
		const otherTrigger = this.triggers[trigger + '_other'];
		if (!otherTrigger) {
			return retValue;
		}

		this.creatures.forEach((creature) => {
			if (creature) {
				if (triggeredCreature === creature || creature.dead === true) {
					return;
				}

				creature.effects.forEach((effect) => {
					if (otherTrigger.test(effect.trigger)) {
						retValue = effect.activate(required);
					}
				});
			}
		});

		return retValue;
	}

	triggerTrap(trigger, arg) {
		const [triggeredCreature] = arg;

		triggeredCreature.hexagons.forEach((hex) => {
			hex.activateTrap(this.triggers[trigger], triggeredCreature);
		});
	}

	triggerDeleteEffect(trigger, creature) {
		const effects = creature == 'all' ? this.effects : creature.effects;
		let totalEffects = effects.length;

		for (let i = 0; i < totalEffects; i++) {
			const effect = effects[i];

			if (
				effect.turnLifetime > -1 &&
				trigger === effect.deleteTrigger &&
				this.turn - effect.creationTurn >= effect.turnLifetime
			) {
				effect.deleteEffect();
				// Updates UI in case effect changes it
				if (effect.target) {
					effect.target.updateHealth(); // Has no effect if target is a hex (such as when applied to a trap)
				}

				i--;
				totalEffects--;
			}
		}
	}

	onStepIn(creature, hex, opts) {
		this.triggerAbility('onStepIn', arguments);
		this.triggerEffect('onStepIn', arguments);
		// Check traps last; this is because traps adds effects triggered by
		// this event, which gets triggered again via G.triggerEffect. Otherwise
		// the trap's effects will be triggered twice.
		if (!opts || !opts.ignoreTraps) {
			this.triggerTrap('onStepIn', arguments);
		}
		// Disperse persistent Bad Breath clouds when a non-Swampler unit steps in.
		try {
			if (creature instanceof Creature && creature.name !== 'Swampler') {
				disperseBadBreathCloudsAt(this, hex.x, hex.y, creature);
			}
		} catch {
			// ignore
		}
	}

	/**
	 * Be careful when using this trigger to apply damage as it can kill a creature
	 * before it has completed its movement, resulting in incorrect Drop placement
	 * and other bugs. Refer to Impaler Poisonous Vine ability for an example on how
	 * to delay damage until the end of movement.
	 *
	 * Removed individual args from definition because we are using the arguments variable.
	 */
	onStepOut(/* creature, hex, callback */) {
		this.triggerAbility('onStepOut', arguments);
		this.triggerEffect('onStepOut', arguments);
		// Check traps last; this is because traps add effects triggered by
		// this event, which gets triggered again via G.triggerEffect. Otherwise
		// the trap's effects will be triggered twice.
		this.triggerTrap('onStepOut', arguments);
	}

	onReset(creature) {
		this.triggerDeleteEffect('onReset', creature);
		this.triggerAbility('onReset', arguments);
		this.triggerEffect('onReset', [creature, creature]);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onStartPhase(/* creature, callback */) {
		const creature = arguments[0],
			totalTraps = this.traps.length;

		let trap: Trap;

		for (let i = 0; i < totalTraps; i++) {
			trap = this.traps[i];

			if (trap === undefined) {
				continue;
			}

			if (trap.turnLifetime > 0) {
				if (this.turn - trap.creationTurn >= trap.turnLifetime) {
					if (trap.fullTurnLifetime) {
						if (trap.ownerCreature == this.activeCreature) {
							trap.destroy();
							i--;
						}
					} else {
						trap.destroy();
						i--;
					}
				}
			}
		}

		this.triggerDeleteEffect('onStartPhase', creature);
		this.triggerAbility('onStartPhase', arguments);
		this.triggerEffect('onStartPhase', [creature, creature]);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onEndPhase(/* creature, callback */) {
		const creature = arguments[0];

		this.triggerDeleteEffect('onEndPhase', creature);
		this.triggerAbility('onEndPhase', arguments);
		this.triggerEffect('onEndPhase', [creature, creature]);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onStartOfRound(/* creature, callback */) {
		this.triggerDeleteEffect('onStartOfRound', 'all');
	}

	// Removed individual args from definition because we are using the arguments variable.
	onCreatureMove(/* creature, hex, callback */) {
		this.triggerAbility('onCreatureMove', arguments);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onCreatureDeath(/* creature, callback */) {
		const creature = arguments[0];

		this.triggerAbility('onCreatureDeath', [creature, creature]);
		this.triggerEffect('onCreatureDeath', arguments);

		// Looks for traps owned by this creature and destroy them
		this.traps
			.filter(
				(trap) => trap.turnLifetime > 0 && trap.fullTurnLifetime && trap.ownerCreature == creature,
			)
			.forEach((trap) => trap.destroy());

		// Look for effects owned by this creature and destroy them if necessary
		this.effects
			.filter((effect) => effect.owner === creature && effect.deleteOnOwnerDeath)
			.forEach((effect) => {
				effect.deleteEffect();
				// Update UI in case effect changes it
				if (effect.target) {
					// `this.effects` might be the wrong type or need to look at `EffectTarget` type definition
					effect.target.updateHealth();
				}

				const activeCreature = this.activeCreature;
				if (
					effect.target === activeCreature &&
					effect.alterations.moveable === false &&
					activeCreature?.stats.moveable
				) {
					activeCreature.queryMove();
				}
			});
	}

	onCreatureSummon(creature, callback) {
		this.triggerAbility('onCreatureSummon', [creature, creature, callback]);
		this.triggerEffect('onCreatureSummon', [creature, creature]);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onEffectAttach(creature, effect /*, callback */) {
		this.triggerEffect('onEffectAttach', [creature, effect]);
	}

	onUnderAttack(creature, damage) {
		this.triggerAbility('onUnderAttack', arguments, damage);
		this.triggerEffect('onUnderAttack', arguments, damage);
		return damage;
	}

	// Removed individual args from definition because we are using the arguments variable.
	onDamage(/* creature, damage */) {
		this.triggerAbility('onDamage', arguments);
		this.triggerEffect('onDamage', arguments);
		const _creature = arguments[0];
		const damage = arguments[1];
		const damageAmount = damage?.amount ?? 0;
		const attacker = damage?.attacker;
		this.botController.notifyDamage(damageAmount, attacker);
	}

	// Removed individual args from definition because we are using the arguments variable.
	onHeal(/* creature, amount */) {
		this.triggerAbility('onHeal', arguments);
		this.triggerEffect('onHeal', arguments);
	}

	onAttack(creature, damage) {
		this.triggerAbility('onAttack', arguments, damage);
		this.triggerEffect('onAttack', arguments, damage);
	}

	findCreature(o) {
		const ret: Creature[] = [],
			o2 = $j.extend(
				{
					team: -1, // No team
					type: '--', // Dark Priest
				},
				o,
			),
			creatures = this.creatures,
			totalCreatures = creatures.length;

		let creature: Creature, match: boolean, wrongTeam: boolean;

		for (let i = 0; i < totalCreatures; i++) {
			creature = creatures[i];

			if (creature) {
				match = true;

				$j.each(o2, function (key, val) {
					if (key == 'team') {
						if (val == -1) {
							return;
						}

						if (val instanceof Array) {
							wrongTeam = true;
							if (val.indexOf(creature[key]) != -1) {
								wrongTeam = false;
							}

							if (wrongTeam) {
								match = false;
							}

							return;
						}
					}

					if (creature[key] != val) {
						match = false;
					}
				});

				if (match) {
					ret.push(creature);
				}
			}
		}

		return ret;
	}

	clearOncePerDamageChain() {
		const creatures = this.creatures,
			totalCreatures = creatures.length,
			totalEffects = this.effects.length;

		let creature: Creature, totalAbilities;

		for (let i = totalCreatures - 1; i >= 0; i--) {
			creature = this.creatures[i];

			if (creature) {
				totalAbilities = creature.abilities.length;

				for (let j = totalAbilities - 1; j >= 0; j--) {
					creature.abilities[j].triggeredThisChain = false;
				}
			}
		}

		for (let i = 0; i < totalEffects; i++) {
			this.effects[i].triggeredThisChain = false;
		}
	}

	/* endGame()
	 *
	 * End the game and print stats
	 * reason - optional disconnect reason (e.g. "Host disconnected...")
	 */
	endGame(reason?: string) {
		this._undoSlot = null;
		this.turnHadCommittedAction = false;
		if (this.gameState === 'ended') {
			return;
		}

		this.soundsys.stopMusic();
		// A disconnect is not a match result, so it gets no victory drum roll.
		// Full audio only, since the sting is long enough to grate on repeated matches.
		if (!reason && getAudioMode() === 'full') {
			this.endGameSound = this.soundsys.playSFX('sounds/drums', END_GAME_SOUND_DURATION);
		}

		this.stopTimer();
		this.activeCreature = undefined;
		this.gameState = 'ended';
		if (process.env.VITE_FUNJE_TARGET === 'true') {
			funje.gameplayStop();
		}
		crazyGames.gameplayStop();
		// A completed match (not a disconnect) is worth a celebration.
		if (!reason) {
			crazyGames.happytime();
		}
		this.disconnectReason = reason;

		// On disconnect, skip score calculation and go straight to UI
		if (reason) {
			this.UI.endGame(reason);
			return;
		}

		//-------End bonuses--------//
		for (let i = 0; i < this.gameMode; i++) {
			// Surviving Creature Bonus
			let immortal = true;
			for (let j = 0; j < this.players[i].creatures.length; j++) {
				if (!this.players[i].creatures[j].dead) {
					if (this.players[i].creatures[j].type != '--') {
						this.players[i].score.push({
							type: 'creaturebonus',
							creature: this.players[i].creatures[j],
						});
					} else {
						// Dark Priest Bonus
						this.players[i].score.push({
							type: 'darkpriestbonus',
						});
					}
				} else {
					immortal = false;
				}
			}

			// Immortal
			if (immortal && this.players[i].creatures.length > 1) {
				// At least 1 creature summoned
				this.players[i].score.push({
					type: 'immortal',
				});
			}
		}
		this.UI.endGame();
	}

	/**
	 * Apply a recorded/relayed "move" action to the current activeCreature.
	 * Shared by action() (saved-log replay) and handleLobbyMessage()'s
	 * 'action-move' case (live multiplayer relay) so there's exactly one place
	 * that knows how to turn a move record into a real move — see
	 * Creature.moveTo()'s `opts.path` handling for why replaying the exact
	 * recorded path (rather than recalculating pathfinding) matters for
	 * multiplayer sync.
	 */
	private applyMoveRecord(
		record: { target: { x: number; y: number }; path?: Array<{ x: number; y: number }> },
		callback?: () => void,
	) {
		const hex = this.grid.hexes[record.target.y][record.target.x];
		const path = record.path
			?.map((p) => this.grid.hexes[p.y]?.[p.x])
			.filter((pathHex): pathHex is Hex => Boolean(pathHex));
		this.activeCreature.moveTo(hex, {
			path: path && path.length ? path : undefined,
			// eslint-disable-next-line @typescript-eslint/no-empty-function
			callback: callback ?? function () {},
		});
	}

	action(o, opt) {
		const defaultOpt = {
			// eslint-disable-next-line @typescript-eslint/no-empty-function
			callback: function () {},
		};

		opt = $j.extend(defaultOpt, opt);

		this.clearOncePerDamageChain();
		switch (o.action) {
			case 'move':
				this.applyMoveRecord(o, opt.callback);
				break;
			case 'skip':
				this.skipTurn(
					{
						callback: opt.callback,
					},
					true,
				);
				break;
			case 'delay':
				this.delayCreature(
					{
						callback: opt.callback,
					},
					true,
				);
				break;
			case 'flee':
				this.activeCreature.player.flee({
					callback: opt.callback,
				});
				break;
			case 'ability': {
				const ability = this.activeCreature.abilities[o.id];
				if (!ability) {
					opt.callback();
					break;
				}

				const args = Array.isArray(o.args) ? [...o.args] : [];

				if (o.target.type == 'hex') {
					const hex = this.grid.hexes[o.target.y]?.[o.target.x];
					if (hex && Number.isFinite(hex.x) && Number.isFinite(hex.y)) {
						args.unshift(hex);
						ability.animation2({
							callback: opt.callback,
							arg: args,
						});
					} else {
						console.warn(
							'[Replay] Invalid or missing target hex for ability',
							o.id,
							'target:',
							o.target.y,
							o.target.x,
						);
						opt.callback();
					}
				} else if (o.target.type == 'creature') {
					const targetCreature = this.creatures[o.target.crea];
					if (
						targetCreature instanceof Creature &&
						typeof targetCreature.takeDamage === 'function'
					) {
						args.unshift(targetCreature);
						ability.animation2({
							callback: opt.callback,
							arg: args,
						});
					} else {
						console.warn(
							'[Replay] Invalid or missing target creature for ability',
							o.id,
							'target ID:',
							o.target.crea,
						);
						opt.callback();
					}
				} else if (o.target.type == 'array') {
					const array = o.target.array
						.map((item) => this.grid.hexes[item.y]?.[item.x])
						.filter(Boolean);
					if (array.length > 0) {
						args.unshift(array);
						ability.animation2({
							callback: opt.callback,
							arg: args,
						});
					} else {
						console.warn('[Replay] No valid target hexes for array-target ability', o.id);
						opt.callback();
					}
				} else {
					console.warn('[Replay] Unknown target type for ability', o.id, 'type:', o.target.type);
					opt.callback();
				}
				break;
			}
			default: {
				// 'restart' and 'exit' are recorded when a match is thrown away, so a
				// stored log can end in one. They have no replayable effect, but
				// without a case here the switch falls through and never calls back,
				// which stalls the replay loop on that entry forever.
				console.warn('[Replay] Ignoring action that cannot be replayed:', o.action);
				opt.callback();
				break;
			}
		}
	}

	getImage(url) {
		const img = new Image();
		img.src = url;
		img.onload = function () {
			// No-op
		};
	}

	/**
	 * Silence a still-ringing game-over drum roll.
	 *
	 * Called whenever the match is torn down (new game, restart, main menu,
	 * replay) so the sting does not follow the player onto the next screen.
	 */
	stopEndGameSound() {
		this.soundsys?.stopSFX(this.endGameSound);
		this.endGameSound = undefined;
	}

	resetGame() {
		this._undoSlot = null;
		this.undoUsedRoundByPlayer?.clear?.();
		this.turnHadCommittedAction = false;
		// Back on the menu, no match is in progress anymore (Ctrl+R, leaving the page)
		releaseConfirmWindowUnload();
		$j('body').removeClass('time-panic');
		this.stopEndGameSound();
		this.UI?.tutorial?.destroy();
		this.UI?.metaPowers?._clearPowers();
		this.UI.showGameSetup();
		this.stopTimer();
		this.players = [];
		this.creatures = [];
		this.effects = [];
		this.activeCreature = undefined;
		this.matchid = null;
		this.playersReady = false;
		this.preventSetup = false;
		this.animations = new Animations(this);
		this.queue = new EventQueue(
			() => this.creatures,
			() => this.turn,
		);
		this.creatureData = [];
		this.pause = false;
		this.gameState = 'initialized';
		this.availableCreatures = {};
		this.lastSummonedType = null;
		this.animationQueue = [];
		this.configData = {};
		// The backdrop belongs to the Phaser instance that resetGame is about to
		// tear down, and the location comes back with the next match's config.
		this.backgroundSprite = undefined;
		this.combatLocation = undefined;
		this.background_image = undefined;
		this.match = {};
		this.lobby = null;
		this.lobbyCode = '';
		this.lobbyState = null;
		this.bloodCount = 0;
		this.freezedInput = false;
		this.isReplayInProgress = false;
		this.devAutoPlayHotseat = false;
		this.replayMode = null;
		if (this._replayInterval) {
			clearInterval(this._replayInterval);
			this._replayInterval = null;
		}
		if (this._replayStartTimeout) {
			clearTimeout(this._replayStartTimeout);
			this._replayStartTimeout = null;
		}
		this._replayResume = null;
		this._replayActions = [];
		this._pendingReplayFastForward = false;
		this.turnThrottle = false;
		this.turn = 0;

		// Destroy existing traps and drops to avoid invisible remnants after restart.
		this.traps.forEach((trap) => trap.destroy());
		this.drops.forEach((drop) => drop.destroy());
		this.traps = [];
		this.badBreathClouds = [];
		this.drops = [];

		// Rebuild the channels so UI listeners registered for the previous match do
		// not accumulate. `BotController` re-subscribes to the fresh `creature`
		// channel as part of being reconstructed.
		this.channels = createGameChannels();
		this.botController = new BotController(this);

		const skipButton = this.UI?.btnSkipTurn;
		if (skipButton) {
			skipButton.$button.removeClass('iconInvertFlash');
		}
		this.soundsys?.setEffectsMuted(false);
		this.setReplayFastForwardUI?.(false);

		this.gamelog.reset();
	}

	restartMatch() {
		if (this.multiplayer) {
			this.resetGame();
			return;
		}

		const restartConfig = {
			...this.configData,
			players: Array.isArray(this.configData.players)
				? [...this.configData.players]
				: this.configData.players,
		};

		this.resetGame();
		this.startGameLoad(restartConfig);
	}

	onLogSave(log) {
		log.custom.configData = this.configData;
	}

	onLogLoad(log, mode: ReplayMode = 'play') {
		if (this.gameState !== 'initialized') {
			alert('Can only load game from configuration menu.');
			return;
		}

		this.isReplayInProgress = true;
		this.replayMode = 'play';
		this._replayInterval = null;
		this._replayStartTimeout = null;
		this._replayResume = null;
		this._pendingReplayFastForward = true;
		this.soundsys?.setEffectsMuted(false);
		this._replayActions = [...(log?.actions ?? [])];
		const actions = this._replayActions;
		const numTotalActions = actions.length;
		const configData = log?.custom?.configData;
		this.configData = log?.custom?.configData ?? this.configData;

		const restoreInteractiveState = (pollAttempt = 0) => {
			if (this.gameState !== 'playing' || this.pause || !this.activeCreature) {
				return;
			}

			this._deferredQueryMovePending = 0;
			this.turnThrottle = false;
			this.freezedInput = false;

			const activeCreatureId = this.activeCreature.id;
			const activeQueryInstalled =
				activeCreatureId !== undefined && this.grid?.lastQueryOpt?.id === activeCreatureId;
			if (activeQueryInstalled) {
				this.grid?.refreshHoverState();
				return;
			}

			// Turn handoffs (skip/delay) install the next unit query asynchronously.
			// Wait briefly to avoid issuing a duplicate queryMove() that can lock input.
			if (pollAttempt < 20) {
				setTimeout(() => restoreInteractiveState(pollAttempt + 1), 100);
				return;
			}

			this.UI?.updateActivebox?.();
			this.activeCreature?.queryMove();
			this.grid?.refreshHoverState();
		};

		const performerMatches = (performer: LogPerformer, creature: Creature | undefined) => {
			if (!creature) return false;

			if (typeof performer?.name === 'string' && performer.name) {
				return creature.name === performer.name && creature.player?.id === performer.player;
			}

			return typeof performer?.id === 'number' && performer.id === creature.id;
		};

		const nextAction = () => {
			if (actions.length === 0 || this.gameState === 'ended') {
				actions.length = 0;
				this.isReplayInProgress = false;
				this.replayMode = null;
				if (this._replayInterval) {
					clearInterval(this._replayInterval);
					this._replayInterval = null;
				}
				if (this._replayStartTimeout) {
					clearTimeout(this._replayStartTimeout);
					this._replayStartTimeout = null;
				}
				this._replayResume = null;
				setTimeout(() => restoreInteractiveState(), 0);
				this.soundsys?.setEffectsMuted(false);
				const button = this.UI?.btnSkipTurn;
				if (button) {
					const desc = button.$button.next('.desc');
					if (desc?.length) {
						desc.removeClass('tooltip-visible');
					}
				}
				this.setReplayFastForwardUI?.(false);
				this.UI?.updateActivebox?.();
				return;
			}

			if (!DEBUG_DISABLE_GAME_STATUS_CONSOLE_LOG) {
				console.log(`${1 + numTotalActions - actions.length} / ${numTotalActions}`);
			}

			const performer = actions[0]?.performer as LogPerformer | undefined;
			const performerWaitLimitMs = () => (this.replayMode === 'load' ? 30000 : 5000);
			let performerWaitedMs = 0;
			let turnHandOffPending = false;
			let lastSeenCreature: Creature | undefined = this.activeCreature;

			const runInterval = () => {
				this._replayInterval = setInterval(
					() => {
						if (this.freezedInput || this.turnThrottle) {
							return;
						}

						const activeCreature = this.activeCreature;
						if (activeCreature !== lastSeenCreature) {
							lastSeenCreature = activeCreature;
							turnHandOffPending = false;
						}

						if (performer && !performerMatches(performer, this.activeCreature)) {
							performerWaitedMs += this.replayMode === 'load' ? 1 : 100;
							if (performerWaitedMs > performerWaitLimitMs()) {
								if (this._replayInterval) {
									clearInterval(this._replayInterval);
									this._replayInterval = null;
								}
								this._replayResume = null;
								console.warn(
									'[Replay] Dropping action whose creature never became active.',
									actions[0],
								);
								actions.shift();
								nextAction();
								return;
							}

							if (!turnHandOffPending && this.activeCreature) {
								turnHandOffPending = true;
								this.activeCreature.deactivate('turn-end');
								this.nextCreature();
								setTimeout(() => {
									turnHandOffPending = false;
								}, 100);
							}
							return;
						}

						if (this._replayInterval) {
							clearInterval(this._replayInterval);
							this._replayInterval = null;
						}
						this._replayResume = null;
						this.activeCreature?.queryMove();
						this.action(actions.shift(), {
							callback: () => {
								this.activeCreature?.queryMove();
								nextAction();
							},
						});
					},
					this.replayMode === 'load' ? 1 : 100,
				);
			};

			this._replayResume = runInterval;
			runInterval();
		};

		this.startGameLoad(configData, undefined, undefined, () => {
			const startReplay = () => {
				this._replayStartTimeout = setTimeout(
					() => {
						this._replayStartTimeout = null;
						this._replayResume = null;
						nextAction();
					},
					mode === 'load' ? 0 : 3000,
				);
			};
			this._replayResume = startReplay;
			startReplay();
		});
	}

	toggleReplayFastForward() {
		if (!this.isReplayInProgress || this.replayMode === null) {
			return;
		}
		const wasFast = this.replayMode === 'load';
		this.replayMode = wasFast ? 'play' : 'load';
		this.soundsys?.setEffectsMuted(!wasFast);
		this.setReplayFastForwardUI(!wasFast);
		if (this._replayInterval) {
			clearInterval(this._replayInterval);
			this._replayInterval = null;
			this._replayResume?.();
		} else if (this._replayStartTimeout) {
			clearTimeout(this._replayStartTimeout);
			this._replayStartTimeout = null;
			this._replayResume?.();
		}
		const button = this.UI?.btnSkipTurn;
		if (button) {
			const desc = button.$button.next('.desc');
			if (desc?.length) {
				desc.removeClass('tooltip-visible');
			}
			button.$button[0]?.blur();
		}
	}

	setReplayFastForwardUI(fastForward: boolean) {
		const button = this.UI?.btnSkipTurn;
		if (button) {
			const isReplay = this.isReplayInProgress;
			button.$button.toggleClass('replayControl', isReplay);
			button.$button.toggleClass('replayFastForward', isReplay && fastForward);
			const desc = button.$button.next('.desc');
			if (desc?.length) {
				desc.find('span').text(isReplay ? 'Fast Forward' : 'Skip turn');
				desc.find('.shortcut').text(isReplay ? 'hotkey F' : 'hotkey S');
				desc
					.find('p')
					.text(
						isReplay
							? fastForward
								? 'Click to return to normal replay speed.'
								: 'Click to fast-forward replay.'
							: 'End the turn of the current creature and proceed with the next in queue.',
					);
				if (!fastForward) {
					desc.removeClass('tooltip-visible');
				}
			}
			button.overridefreeze = isReplay;
			button.clickable = true;
			button.$button.removeClass('disabled');
			console.log('[Game] setReplayFastForwardUI:', fastForward, 'button found:', true);
		} else {
			console.warn('[Game] setReplayFastForwardUI: skip button NOT FOUND', fastForward);
		}
	}

	/**
	 * Serialize the current game state to a snapshot object.
	 */
	registerSnapshotEffectBehavior(id: string, bind: SnapshotEffectBehavior): void {
		this._snapshotEffectBehaviors.set(id, bind);
	}

	registerSnapshotTrapBehavior(id: string, bind: SnapshotTrapBehavior): void {
		this._snapshotTrapBehaviors.set(id, bind);
	}

	registerSnapshotEventBehavior(id: string, restore: SnapshotEventBehavior): void {
		this._snapshotEventBehaviors.set(id, restore);
	}

	private restoreSnapshotEffectBehavior(
		effect: Effect,
		id?: string,
		data?: Record<string, unknown>,
	) {
		if (!id) return;
		const bind = this._snapshotEffectBehaviors.get(id);
		if (!bind) {
			throw new SnapshotCompatibilityError(`Snapshot effect behavior "${id}" is not registered.`);
		}
		effect.snapshotBehaviorId = id;
		effect.snapshotBehaviorData = data;
		bind(effect, data);
	}

	private restoreSnapshotTrapBehavior(trap: Trap, id?: string, data?: Record<string, unknown>) {
		if (!id) return;
		const bind = this._snapshotTrapBehaviors.get(id);
		if (!bind) {
			throw new SnapshotCompatibilityError(`Snapshot trap behavior "${id}" is not registered.`);
		}
		trap.snapshotBehaviorId = id;
		trap.snapshotBehaviorData = data;
		bind(trap, data);
	}

	serializeSnapshot(): any {
		const unsupportedState: string[] = [];
		const callbackEffects = this.effects.filter(
			(effect) =>
				effect.hasCustomCallbacks &&
				(!effect.snapshotBehaviorId ||
					!this._snapshotEffectBehaviors.has(effect.snapshotBehaviorId)),
		);
		if (callbackEffects.length) {
			unsupportedState.push(
				`unregistered effect callback(s): ${callbackEffects
					.map((effect) => effect.name)
					.join(', ')}`,
			);
		}
		const callbackTraps = this.traps.filter(
			(trap) =>
				typeof trap.onDestroyFn === 'function' &&
				(!trap.snapshotBehaviorId || !this._snapshotTrapBehaviors.has(trap.snapshotBehaviorId)),
		);
		if (callbackTraps.length) {
			unsupportedState.push(
				`unregistered trap destruction callback(s): ${callbackTraps
					.map((trap) => trap.name)
					.join(', ')}`,
			);
		}
		const unsupportedEvents = this.queue.pendingEvents.filter(
			(event) =>
				!event.snapshotBehaviorId ||
				!this._snapshotEventBehaviors.has(event.snapshotBehaviorId) ||
				!event.snapshotBehaviorData,
		);
		if (unsupportedEvents.length) {
			unsupportedState.push(
				`unregistered queued event(s): ${unsupportedEvents.map((event) => event.title).join(', ')}`,
			);
		}
		if (this.animationQueue.length) {
			unsupportedState.push(`${this.animationQueue.length} in-progress animation(s)`);
		}
		if (this._deferredQueryMovePending) {
			unsupportedState.push(`${this._deferredQueryMovePending} deferred move query(s)`);
		}
		if (this.creatures.some((creature) => creature?._lastBurningSpiritDamage)) {
			unsupportedState.push('transient Burning Spirit damage state');
		}
		if (unsupportedState.length) {
			throw new SnapshotCompatibilityError(
				`Cannot save a match-faithful snapshot while the game has ${unsupportedState.join(
					', ',
				)}. ` + 'Wait for the action to finish or resolve the pending effect/event first.',
			);
		}

		const players = this.players.map((p: any) => ({
			id: p.id,
			controller: p.controller,
			color: p.color,
			plasma: p.plasma,
			flipped: p.flipped,
			hasLost: p.hasLost,
			hasFled: p.hasFled,
			bonusTimePool: p.bonusTimePool,
			totalTimePool: p.totalTimePool,
			startTime: p.startTime.toISOString(),
			summonCreaturesWithMaterializationSickness: p._summonCreaturesWithMaterializationSickness,
			score: p.score.map((score: any) => ({
				type: score.type,
				creatureId: score.creature?.id ?? null,
				player: score.player,
				kills: score.kills,
				ability: score.ability,
				points: score.points,
			})),
		}));

		const creatures = (this.creatures || []).filter(Boolean).map((c: any) => ({
			id: c.id,
			type: c.type,
			name: c.name,
			x: c.x,
			y: c.y,
			team: c.team,
			temp: c.temp,
			dead: c.dead,
			hasWait: c.hasWait,
			travelDist: c.travelDist,
			protectedFromFatigue: c.protectedFromFatigue,
			_waitedTurn: (c as any)._waitedTurn ?? 0,
			_hinderedTurn: (c as any)._hinderedTurn ?? 0,
			_nextGameTurnActive: (c as any)._nextGameTurnActive ?? this.turn,
			turnsActive: c.turnsActive,
			materializationSickness: c.materializationSickness,
			noActionPossible: c.noActionPossible,
			health: c.health,
			oldHealth: c.oldHealth,
			plasmaFieldActiveTurn: (c as any)._plasmaFieldActiveTurn ?? false,
			endurance: c.endurance,
			energy: c.energy,
			oldEnergy: c.oldEnergy,
			remainingMove: c.remainingMove,
			movementPool: c.movementPool,
			accumulatedTeleportRange: c.accumulatedTeleportRange,
			_brbActive: c._brbActive,
			_brbState: c._brbState
				? {
						killer: c._brbState.killer
							? c._brbState.killer instanceof Creature
								? { type: 'creature', id: c._brbState.killer.id }
								: { type: 'player', id: c._brbState.killer.player.id }
							: null,
						gooTrapId: c._brbState.gooTrap.id,
				  }
				: null,
			_brbSpent: c._brbSpent,
			_lastBurningSpiritDamage: c._lastBurningSpiritDamage,
			_bonfireSpringCount: c._bonfireSpringCount,
			_afterimages: c._afterimages,
			killer: c.killer?.id ?? null,
			status: { ...c.status },
			baseStats: { ...c.baseStats },
			stats: { ...c.stats },
			abilities: c.abilities.map((a: any) => ({
				id: a.id,
				used: a.used,
				priority: a.priority,
				timesUsed: a.timesUsed,
				timesUsedThisTurn: a.timesUsedThisTurn,
				token: a.token,
				upgraded: a.upgraded,
				trigger: a.trigger,
				triggeredThisChain: a.triggeredThisChain ?? false,
				...(a._strikes ? { _strikes: { ...a._strikes } } : {}),
				...(Number.isInteger(a._lastTargetId) ? { _lastTargetId: a._lastTargetId } : {}),
			})),
			effects: c.effects.map((e: any) => e.id),
			dropCollection: c.dropCollection.map((drop: any) => ({
				name: drop.name,
				alterations: { ...drop.alterations },
			})),
		}));

		const traps = this.traps.map((t: any) => ({
			id: t.id,
			x: t.x,
			y: t.y,
			type: t.type,
			name: t.name,
			creationTurn: t.creationTurn,
			turnLifetime: t.turnLifetime,
			fullTurnLifetime: t.fullTurnLifetime,
			ownerCreature: t.ownerCreature?.id,
			destroyOnActivate: t.destroyOnActivate,
			typeOver: t.typeOver,
			destroyAnimation: t.destroyAnimation,
			owner: t.owner.id,
			effects: t.effects.map((e: any) => e.id),
			onDestroyCallback: typeof t.onDestroyFn === 'function',
			snapshotBehaviorId: t.snapshotBehaviorId,
			snapshotBehaviorData: t.snapshotBehaviorData,
			sourceAbility: t.sourceAbility
				? { creature: t.sourceAbility.creature.id, ability: t.sourceAbility.id }
				: undefined,
		}));

		const drops = this.drops.map((d: any) => ({
			id: d.id,
			name: d.name,
			x: d.pos.x,
			y: d.pos.y,
			alterations: d.alterations,
			pickedUp: d.pickedUp,
		}));

		const effects = this.effects.map((e: any) => ({
			id: e.id,
			name: e.name,
			trigger: e.trigger,
			creationTurn: e.creationTurn,
			turnLifetime: e.turnLifetime,
			deleteTrigger: e.deleteTrigger,
			stackable: e.stackable,
			deleteOnOwnerDeath: e.deleteOnOwnerDeath,
			isDeleted: e.isDeleted,
			attacker: e.attacker?.id ?? null,
			triggeredThisChain: e.triggeredThisChain ?? false,
			alterations: e.alterations,
			specialHint: e.specialHint,
			ownerType:
				e.owner instanceof Creature ? 'creature' : e.owner instanceof Trap ? 'trap' : 'hex',
			ownerId:
				e.owner instanceof Creature ? e.owner.id : e.owner instanceof Trap ? e.owner.id : null,
			ownerX: e.owner instanceof Hex ? e.owner.x : undefined,
			ownerY: e.owner instanceof Hex ? e.owner.y : undefined,
			targetType:
				e.target instanceof Creature ? 'creature' : e.target instanceof Trap ? 'trap' : 'hex',
			targetId:
				e.target instanceof Creature ? e.target.id : e.target instanceof Trap ? e.target.id : null,
			targetX: e.target instanceof Hex ? e.target.x : undefined,
			targetY: e.target instanceof Hex ? e.target.y : undefined,
			runtimeCallbacks: e.hasCustomCallbacks,
			snapshotBehaviorId: e.snapshotBehaviorId,
			snapshotBehaviorData: e.snapshotBehaviorData,
		}));
		const queuedEvents = this.queue.pendingEvents.map((event) => {
			if (!event.snapshotBehaviorId || !event.snapshotBehaviorData) {
				throw new SnapshotCompatibilityError(
					`Queued event "${event.title}" has no registered snapshot behavior data.`,
				);
			}
			return {
				id: event.id,
				snapshotBehaviorId: event.snapshotBehaviorId,
				turn: event.turn,
				initiative: event.initiative,
				delayed: event.delayed,
				title: event.title,
				data: event.snapshotBehaviorData,
			};
		});

		return {
			version: SNAPSHOT_VERSION,
			runtimeSafety: {
				version: 1,
				pendingQueueEvents: queuedEvents.length,
				activeAnimations: false,
				deferredQueryMoves: 0,
			},
			date: new Date().toISOString(),
			turn: this.turn,
			round: this.round,
			fastForward: this.replayMode === 'load',
			gameState: this.gameState,
			activeCreatureId: this.activeCreature?.id ?? null,
			playersReady: this.playersReady,
			turnThrottle: this.turnThrottle,
			bloodCount: this.bloodCount,
			trapId: this.trapId,
			effectId: this.effectId,
			dropId: this.dropId,
			metaPowersState: { ...this.metaPowersState },
			configData: this.configData,
			availableCreatures: this.availableCreatures,
			lastSummonedType: this.lastSummonedType,
			plasmaAmount: (this as any).plasma_amount ?? this.configData.plasma_amount,
			players,
			creatures,
			traps,
			drops,
			effects,
			queue: (this.queue?.queue.filter((entry) => !isQueueEvent(entry)).map((c) => c.id) ??
				[]) as number[],
			queuedEvents,
		};
	}

	/**
	 * Save a state snapshot to an .abs file.
	 */
	saveSnapshot(): void {
		let snapshot: any;
		try {
			snapshot = this.serializeSnapshot();
		} catch (error) {
			if (error instanceof SnapshotCompatibilityError) {
				window.alert(error.message);
				return;
			}
			throw error;
		}
		const blob = new Blob([GameSnapshotSerializer.stringify(snapshot)], { type: 'text/plain' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `ancientbeast-snapshot-${new Date()
			.toISOString()
			.slice(0, 19)
			.replace(/:/g, '-')}.abs`;
		a.click();
		URL.revokeObjectURL(url);
	}

	/**
	 * Load a state snapshot from an .abs file string.
	 */
	loadSnapshot(str: string): void {
		if (this.gameState !== 'initialized') {
			window.alert('Can only load snapshot from configuration menu.');
			return;
		}
		let snapshot: any;
		try {
			snapshot = GameSnapshotSerializer.from(str);
			for (const effect of snapshot.effects) {
				if (
					effect.runtimeCallbacks &&
					!this._snapshotEffectBehaviors.has(effect.snapshotBehaviorId)
				) {
					throw new SnapshotCompatibilityError(
						`Snapshot effect behavior "${effect.snapshotBehaviorId}" is not available in this build.`,
					);
				}
			}
			for (const trap of snapshot.traps) {
				if (trap.onDestroyCallback && !this._snapshotTrapBehaviors.has(trap.snapshotBehaviorId)) {
					throw new SnapshotCompatibilityError(
						`Snapshot trap behavior "${trap.snapshotBehaviorId}" is not available in this build.`,
					);
				}
			}
			for (const event of snapshot.queuedEvents) {
				if (!this._snapshotEventBehaviors.has(event.snapshotBehaviorId)) {
					throw new SnapshotCompatibilityError(
						`Snapshot event behavior "${event.snapshotBehaviorId}" is not available in this build.`,
					);
				}
			}
		} catch (error) {
			if (error instanceof Error) {
				window.alert(`Unable to load snapshot: ${error.message}`);
				return;
			}
			throw error;
		}
		const plasmaAmount =
			snapshot.plasmaAmount ?? snapshot.configData?.plasma_amount ?? (this as any).plasma_amount;
		const configData = {
			...snapshot.configData,
			...(plasmaAmount === undefined ? {} : { plasma_amount: plasmaAmount }),
		};
		this.configData = configData;
		this.metaPowersState = snapshot.metaPowersState;
		this.bloodCount = snapshot.bloodCount;
		this.trapId = snapshot.trapId;
		this.effectId = snapshot.effectId;
		this.dropId = snapshot.dropId;
		this.availableCreatures = snapshot.availableCreatures;
		this.lastSummonedType = snapshot.lastSummonedType;
		(this as any).plasma_amount = plasmaAmount;
		this.turn = snapshot.turn;
		this.round = snapshot.round;
		this.playersReady = snapshot.playersReady;
		this.turnThrottle = snapshot.turnThrottle;
		this._pendingSnapshot = snapshot;
		this._undoSlot = null;
		this.undoUsedRoundByPlayer?.clear?.();
		this.turnHadCommittedAction = false;
		this.replayMode = 'load';

		this.startGameLoad(configData, undefined, undefined, () => {
			// Reconstruction happens in setup() via _pendingSnapshot
		});
	}

	private computeUndoFingerprint(): UndoFingerprint {
		const creatures: Array<{ id: number; dead: boolean }> = [];
		for (const creature of this.creatures || []) {
			if (creature && !creature.temp) {
				creatures.push({ id: creature.id, dead: Boolean(creature.dead) });
			}
		}
		creatures.sort((a, b) => a.id - b.id);
		const playersHasLost = (this.players || []).map((p) => Boolean(p?.hasLost));
		const badBreathCloudCount = this.badBreathClouds?.length ?? 0;
		return {
			creatures,
			playersHasLost,
			badBreathCloudCount,
		};
	}

	private matchesUndoFingerprint(expected: UndoFingerprint): boolean {
		const current = this.computeUndoFingerprint();
		if (current.badBreathCloudCount !== expected.badBreathCloudCount) {
			return false;
		}
		if (current.playersHasLost.length !== expected.playersHasLost.length) {
			return false;
		}
		for (let i = 0; i < current.playersHasLost.length; i++) {
			if (current.playersHasLost[i] !== expected.playersHasLost[i]) {
				return false;
			}
		}
		if (current.creatures.length !== expected.creatures.length) {
			return false;
		}
		for (let i = 0; i < current.creatures.length; i++) {
			if (
				current.creatures[i].id !== expected.creatures[i].id ||
				current.creatures[i].dead !== expected.creatures[i].dead
			) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Capture a deep-serialized pre-action snapshot before a move or active `onQuery`
	 * ability executes, so the player can revert that single action once per round.
	 */
	captureUndoSnapshot(actingCreature: Creature | undefined = this.activeCreature): void {
		const creature = this.activeCreature;
		const player = creature?.player;
		// Always drop any older undo slot first so a failed or ineligible capture
		// never leaves an earlier action's snapshot behind.
		this._undoSlot = null;

		if (
			!creature ||
			actingCreature !== creature ||
			creature.dead ||
			!player ||
			this.gameState !== 'playing' ||
			this.multiplayer ||
			this.isReplayInProgress ||
			Boolean(this.UI?.tutorial?.isActive) ||
			this.isSeatBotControlled(player)
		) {
			return;
		}

		if (!this.undoUsedRoundByPlayer) {
			this.undoUsedRoundByPlayer = new Map<number, number>();
		}
		if (this.undoUsedRoundByPlayer.get(player.id) === this.turn) {
			return;
		}

		try {
			const serializedSnapshot = GameSnapshotSerializer.stringify(this.serializeSnapshot());
			this._undoSlot = {
				serializedSnapshot,
				playerId: player.id,
				creatureId: creature.id,
				turn: this.turn,
				gamelogLength: this.gamelog?.actions?.length ?? 0,
				delayWasAvailable: !this.turnHadCommittedAction,
				fingerprint: this.computeUndoFingerprint(),
			};
		} catch (error) {
			this._undoSlot = null;
			console.debug?.('[Undo] Snapshot capture skipped:', error);
		}
	}

	/**
	 * Record that the active creature committed a move or active ability on this turn,
	 * and refresh the Delay / Undo button once animations and deferred queries settle.
	 */
	onTurnActionCommitted(): void {
		this.turnHadCommittedAction = true;
		const refreshButton = () => {
			this.UI?.updateDelayUndoButton?.();
		};
		if (
			!this.freezedInput &&
			!this.turnThrottle &&
			(this.animationQueue?.length ?? 0) === 0 &&
			!this._deferredQueryMovePending
		) {
			refreshButton();
			return;
		}
		this.poll?.(() => {
			if (
				this.freezedInput ||
				this.turnThrottle ||
				(this.animationQueue?.length ?? 0) > 0 ||
				this._deferredQueryMovePending
			) {
				return false;
			}
			refreshButton();
			return true;
		}, 50);
	}

	/**
	 * Whether Undo Move is currently available for the active human creature.
	 */
	canUndo(): boolean {
		const slot = this._undoSlot;
		if (!slot) {
			return false;
		}
		if (
			this.gameState !== 'playing' ||
			this.multiplayer ||
			this.isReplayInProgress ||
			Boolean(this.UI?.tutorial?.isActive) ||
			!this.turnHadCommittedAction ||
			this.freezedInput ||
			this.turnThrottle ||
			(this.animationQueue?.length ?? 0) > 0 ||
			Boolean(this._deferredQueryMovePending)
		) {
			return false;
		}
		const creature = this.activeCreature;
		const player = creature?.player;
		if (
			!creature ||
			creature.dead ||
			creature.id !== slot.creatureId ||
			!player ||
			player.id !== slot.playerId ||
			this.isSeatBotControlled(player) ||
			this.turn !== slot.turn
		) {
			return false;
		}
		if (this.undoUsedRoundByPlayer?.get(player.id) === this.turn) {
			return false;
		}
		return this.matchesUndoFingerprint(slot.fingerprint);
	}

	/**
	 * Revert the last committed action of the active creature in-place.
	 * Usable once per match round (`game.turn`) per player.
	 */
	undoLastAction(): boolean {
		if (
			!this.canUndo() ||
			this.freezedInput ||
			this.turnThrottle ||
			(this.animationQueue?.length ?? 0) > 0 ||
			Boolean(this._deferredQueryMovePending)
		) {
			return false;
		}
		const undoSlot = this._undoSlot;
		const activeBefore = this.activeCreature;
		const player = activeBefore?.player;
		if (
			!undoSlot ||
			!activeBefore ||
			activeBefore.dead ||
			activeBefore.id !== undoSlot.creatureId ||
			!player ||
			player.id !== undoSlot.playerId ||
			this.turn !== undoSlot.turn
		) {
			return false;
		}

		let snapshot: any;
		try {
			snapshot = GameSnapshotSerializer.from(undoSlot.serializedSnapshot);
			for (const effect of snapshot.effects ?? []) {
				if (
					effect.runtimeCallbacks &&
					!this._snapshotEffectBehaviors.has(effect.snapshotBehaviorId)
				) {
					throw new SnapshotCompatibilityError(
						`Snapshot effect behavior "${effect.snapshotBehaviorId}" is not available.`,
					);
				}
			}
			for (const trap of snapshot.traps ?? []) {
				if (trap.onDestroyCallback && !this._snapshotTrapBehaviors.has(trap.snapshotBehaviorId)) {
					throw new SnapshotCompatibilityError(
						`Snapshot trap behavior "${trap.snapshotBehaviorId}" is not available.`,
					);
				}
			}
			for (const event of snapshot.queuedEvents ?? []) {
				if (!this._snapshotEventBehaviors.has(event.snapshotBehaviorId)) {
					throw new SnapshotCompatibilityError(
						`Snapshot event behavior "${event.snapshotBehaviorId}" is not available.`,
					);
				}
			}
		} catch (error) {
			this._undoSlot = null;
			console.debug?.('[Undo] Snapshot restore skipped:', error);
			this.UI?.updateDelayUndoButton?.();
			return false;
		}

		// Preserve live turn/pool clocks so undo never refunds elapsed turn time.
		const savedTimers = this.players.map((p) => ({
			id: p.id,
			startTime: p.startTime,
			totalTimePool: p.totalTimePool,
			bonusTimePool: p.bonusTimePool,
		}));

		// Clear transient UI & temporary placement creatures.
		this.UI?.selectAbility?.(-1);
		this.creatures?.filter((c) => c?.temp).forEach((c) => c.destroy());
		this.UI?.cancelUpgradeAnimation?.();
		this.UI?.clearAbilityCostFlash?.();
		this.UI?.queue?.clearDelayPreview?.();

		// Remove entities created by the undone action that were not in the snapshot.
		const snapTrapIds = new Set<number>((snapshot.traps ?? []).map((t: any) => t.id));
		for (const trap of [...this.traps]) {
			if (!snapTrapIds.has(trap.id)) {
				trap.destroySilent();
			}
		}

		const snapEffectIds = new Set<number>((snapshot.effects ?? []).map((e: any) => e.id));
		for (const effect of [...this.effects]) {
			if (!effect.isDeleted && !snapEffectIds.has(effect.id)) {
				effect.deleteEffect();
			}
		}

		const snapDropIds = new Set<number>((snapshot.drops ?? []).map((d: any) => d.id));
		for (const drop of [...this.drops]) {
			if (!snapDropIds.has(drop.id)) {
				drop.destroy();
			}
		}
		// Also destroy any Drop instance still running its 500ms pickup tween inside
		// a creature's dropCollection (or flagged pickedUp during the undone action)
		// so its completion callback cannot destroy or shadow the restored board drop.
		for (const creature of this.creatures || []) {
			if (!creature?.dropCollection) continue;
			for (const collected of [...creature.dropCollection]) {
				if (collected instanceof Drop) {
					collected.destroy();
				}
			}
		}
		for (const dSnap of snapshot.drops ?? []) {
			if (!dSnap.pickedUp) {
				const pickedLiveDrop = this.drops.find((d) => d.id === dSnap.id && d.pickedUp);
				pickedLiveDrop?.destroy();
			}
		}

		for (const event of this.queue.pendingEvents) {
			this.queue.removeEvent(event);
		}

		// Apply snapshot state in-place without playing turn-start activation animations.
		this.reconstructFromSnapshot(snapshot, { inPlace: true });

		// Restore live clocks saved prior to snapshot application.
		for (const saved of savedTimers) {
			const livePlayer = this.players[saved.id];
			if (livePlayer) {
				livePlayer.startTime = saved.startTime;
				livePlayer.totalTimePool = saved.totalTimePool;
				livePlayer.bonusTimePool = saved.bonusTimePool;
			}
		}

		// Synchronously refresh board query, ability panel, bars, queue, and readouts.
		const active = this.activeCreature;
		if (active && !active.dead) {
			active.queryMove();
			if (this.UI) {
				this.UI.checkAbilities?.();
				this.UI.updateAbilityUpgrades?.();
				if (active.stats.energy > 0) {
					this.UI.energyBar?.setSize?.(active.energy / active.stats.energy);
				}
				if (active.stats.health > 0) {
					this.UI.healthBar?.setSize?.(active.health / active.stats.health);
				}
			}
		}
		this.grid?.refreshActiveCreatureXray?.();
		active?.xray?.(false);
		this.updateQueueDisplay?.();
		this.UI?.refreshScoreboard?.();
		this.UI?.renderScoreboard?.(false);
		for (let i = 0; i < this.players.length; i++) {
			$j('#dash .playertabs.p' + i + ' .plasma').text('Plasma ' + this.players[i].plasma);
		}
		this.UI?.updateTimer?.();
		this.grid?.refreshHoverState?.();

		if (this.gamelog?.actions && undoSlot.gamelogLength <= this.gamelog.actions.length) {
			this.gamelog.actions.length = undoSlot.gamelogLength;
		}

		if (!this.undoUsedRoundByPlayer) {
			this.undoUsedRoundByPlayer = new Map<number, number>();
		}
		this.undoUsedRoundByPlayer.set(player.id, this.turn);
		this._undoSlot = null;
		this.turnHadCommittedAction = !undoSlot.delayWasAvailable;
		this.UI?.updateDelayUndoButton?.();

		if (active) {
			this.log(`%CreatureName${active.id}% undoes the last action`);
			active.hint?.('Undone', 'msg_effects');
		}
		return true;
	}

	/**
	 * Reconstruct the game board from a snapshot.
	 */
	private reconstructFromSnapshot(snapshot: any, options?: { inPlace?: boolean }): void {
		const inPlace = Boolean(options?.inPlace);
		if (!inPlace) {
			this._undoSlot = null;
			this.undoUsedRoundByPlayer?.clear?.();
			this.turnHadCommittedAction = false;
		}
		const findMatchingCreature = (cSnap: any): Creature | null => {
			const c = this.creatures[cSnap.id];
			if (c && c.type === cSnap.type && c.team === cSnap.team) return c;
			for (const candidate of this.creatures) {
				if (
					candidate &&
					candidate.type === cSnap.type &&
					candidate.team === cSnap.team &&
					candidate.name === cSnap.name &&
					candidate.x === cSnap.x &&
					candidate.y === cSnap.y
				) {
					return candidate;
				}
			}
			for (const candidate of this.creatures) {
				if (
					candidate &&
					candidate.type === cSnap.type &&
					candidate.team === cSnap.team &&
					candidate.name === cSnap.name
				) {
					return candidate;
				}
			}
			return null;
		};

		if (inPlace) {
			for (const existing of this.creatures || []) {
				if (existing && !existing.dead && !existing.temp) {
					existing.cleanHex?.();
				}
			}
		}

		snapshot.creatures.forEach((cSnap: any) => {
			if (inPlace && cSnap.temp) {
				return;
			}
			let c = findMatchingCreature(cSnap);
			if (!c) {
				const player = this.players[cSnap.team];
				if (player) {
					const baseCreatureData = this.retrieveCreatureStats(cSnap.type);
					const creatureData = $j.extend({}, baseCreatureData, {
						x: cSnap.x,
						y: cSnap.y,
						team: cSnap.team,
						temp: cSnap.temp,
					});
					const CreatureClass = this.creatures[0]?.constructor;
					if (!CreatureClass) return;
					c = new (CreatureClass as any)(creatureData, this);
					const createdId = c.id;
					if (createdId !== cSnap.id) {
						if (this.creatures[createdId] === c) this.creatures[createdId] = undefined;
						c.id = cSnap.id;
						this.creatures[cSnap.id] = c;
					}
					player.creatures.push(c);
					c.materializationSickness = false;
					c._restoringFromSnapshot = false;
				}
			}
			if (c) {
				c.id = cSnap.id;
				c.player = this.players[cSnap.team];
				c.team = cSnap.team;
				c._restoringFromSnapshot = false;
				if (!inPlace || !cSnap.dead) {
					c.setPosition(cSnap.x, cSnap.y);
					c.facePlayerDefault();
				} else {
					c.x = cSnap.x;
					c.y = cSnap.y;
					c.pos = { x: cSnap.x, y: cSnap.y };
				}
				c.temp = cSnap.temp;
				c.dead = cSnap.dead;
				c.hasWait = cSnap.hasWait;
				c.travelDist = cSnap.travelDist;
				c.protectedFromFatigue = cSnap.protectedFromFatigue;
				c.turnsActive = cSnap.turnsActive;
				c.materializationSickness = cSnap.materializationSickness;
				c.noActionPossible = cSnap.noActionPossible;
				c.baseStats = cSnap.baseStats;
				c.stats = cSnap.stats;
				c.abilities.forEach((a: any, i: number) => {
					const aSnap = cSnap.abilities[i];
					if (aSnap) {
						if (a.id !== aSnap.id) {
							throw new SnapshotCompatibilityError(
								`Ability slot ${i} changed for ${c.name}; refusing an unsafe snapshot restore.`,
							);
						}
						a.used = aSnap.used;
						a.priority = aSnap.priority;
						a.timesUsed = aSnap.timesUsed;
						a.timesUsedThisTurn = aSnap.timesUsedThisTurn;
						a.token = aSnap.token;
						a.upgraded = aSnap.upgraded;
						a.trigger = aSnap.trigger;
						a.triggeredThisChain = aSnap.triggeredThisChain ?? false;
						if (aSnap._strikes !== undefined) a._strikes = { ...aSnap._strikes };
						if (aSnap._lastTargetId !== undefined) a._lastTargetId = aSnap._lastTargetId;
					}
				});
				c.effects = cSnap.effects
					.map((id: number) => this.effects.find((e: any) => e.id === id))
					.filter(Boolean);
				c.dropCollection = (cSnap.dropCollection || []).map((drop: any) =>
					typeof drop === 'string'
						? { name: drop, alterations: {} }
						: { name: drop.name, alterations: drop.alterations ?? {} },
				);
				c.status = cSnap.status;
				c.health = cSnap.health;
				c.oldHealth = cSnap.oldHealth ?? c.oldHealth;
				c.endurance = cSnap.endurance;
				c.energy = cSnap.energy;
				c.oldEnergy = cSnap.oldEnergy ?? c.oldEnergy;
				c.setPlasmaFieldActiveTurn(cSnap.plasmaFieldActiveTurn ?? false);
				c.updateHealth();
				c.remainingMove = cSnap.remainingMove;
				c.movementPool = cSnap.movementPool;
				c.accumulatedTeleportRange = cSnap.accumulatedTeleportRange;
				(c as any)._waitedTurn = cSnap._waitedTurn ?? -1;
				(c as any)._hinderedTurn = cSnap._hinderedTurn ?? -1;
				(c as any)._nextGameTurnActive = cSnap._nextGameTurnActive ?? this.turn;
				c._brbActive = cSnap._brbActive;
				c._brbState = null;
				c._brbSpent = cSnap._brbSpent;
				c._lastBurningSpiritDamage = cSnap._lastBurningSpiritDamage;
				c._bonfireSpringCount = cSnap._bonfireSpringCount;
				(c as any)._afterimages = cSnap._afterimages ?? (c as any)._afterimages;
				c.killer = cSnap.killer == null ? undefined : this.players[cSnap.killer];
			}
		});

		// Reconstruct traps
		snapshot.traps.forEach((tSnap: any) => this.reconstructTrap(tSnap));

		// Reconstruct drops
		snapshot.drops.forEach((dSnap: any) => this.reconstructDrop(dSnap));

		// Reconstruct effects
		snapshot.effects.forEach((eSnap: any) => this.reconstructEffect(eSnap));

		snapshot.creatures.forEach((cSnap: any) => {
			if (inPlace && cSnap.temp) {
				return;
			}
			const creature = this.creatures[cSnap.id];
			if (creature) {
				creature.effects = cSnap.effects
					.map((id: number) => this.effects.find((effect: any) => effect.id === id))
					.filter(Boolean);
				if (!inPlace || !cSnap.dead) {
					creature.healthShow();
				}
			}
		});

		snapshot.traps.forEach((tSnap: any) => {
			const trap = this.traps.find((candidate) => candidate.id === tSnap.id);
			if (!trap) return;
			trap.effects = tSnap.effects
				.map((id: number) => this.effects.find((effect: any) => effect.id === id))
				.filter(Boolean);
			trap.effects.forEach((effect: any) => {
				effect.trap = trap;
			});
		});

		snapshot.creatures.forEach((cSnap: any) => {
			const creature = this.creatures[cSnap.id];
			const brbState = cSnap._brbState;
			if (!creature || !brbState || typeof brbState !== 'object') return;
			const killer =
				brbState.killer?.type === 'creature'
					? this.creatures[brbState.killer.id]
					: brbState.killer?.type === 'player'
					? { player: this.players[brbState.killer.id] }
					: null;
			const gooTrap = this.traps.find((trap) => trap.id === brbState.gooTrapId);
			creature._brbState = gooTrap ? { killer, gooTrap } : null;
		});

		this.players.forEach((player) => {
			player.creatures = snapshot.creatures
				.map((creatureSnap: any) => this.creatures[creatureSnap.id])
				.filter((creature: Creature | undefined) => creature?.team === player.id);
		});

		// Restore player data (plasma, time pools, score)
		snapshot.players.forEach((pSnap: any) => {
			const p = this.players[pSnap.id];
			if (p) {
				p.plasma = pSnap.plasma;
				p.flipped = pSnap.flipped;
				p.hasLost = pSnap.hasLost;
				p.hasFled = pSnap.hasFled;
				p.bonusTimePool = pSnap.bonusTimePool;
				p.totalTimePool = pSnap.totalTimePool;
				p.startTime = new Date(pSnap.startTime);
				if (pSnap.controller === 'human' || pSnap.controller === 'bot') {
					p.controller = pSnap.controller;
				}
				p.color = pSnap.color ?? p.color;
				p.avatar = getDarkPriestAvatarUrl(p);
				p._summonCreaturesWithMaterializationSickness =
					pSnap.summonCreaturesWithMaterializationSickness;
				p.score = (pSnap.score ?? []).map((score: any) => {
					const { creatureId, ...event } = score;
					return {
						...event,
						...(creatureId == null ? {} : { creature: this.creatures[creatureId] }),
					};
				});
			}
		});

		// Restore counters (setup() resets them to 0)
		this.trapId = snapshot.trapId;
		this.effectId = snapshot.effectId;
		this.dropId = snapshot.dropId;
		this.bloodCount = snapshot.bloodCount;
		this.turn = snapshot.turn;
		this.round = snapshot.round;
		this.playersReady = snapshot.playersReady;
		this.turnThrottle = snapshot.turnThrottle;

		for (const eventSnapshot of snapshot.queuedEvents as QueueEventSnapshot[]) {
			const restore = this._snapshotEventBehaviors.get(eventSnapshot.snapshotBehaviorId);
			if (!restore) {
				throw new SnapshotCompatibilityError(
					`Snapshot event behavior "${eventSnapshot.snapshotBehaviorId}" is not registered.`,
				);
			}
			this.queue.addEvent(restore(eventSnapshot));
		}

		// Set active creature - match by snapshot data
		this.activeCreature =
			snapshot.activeCreatureId == null ? null : this.creatures[snapshot.activeCreatureId] ?? null;
		if (inPlace) {
			return;
		}
		if (this.activeCreature) {
			this.activeCreature._restoringFromSnapshot = true;
			this.activeCreature.activate();
		}

		// Update UI
		this.UI?.updateActivebox?.();
		this.UI?.refreshScoreboard?.();
		this.UI?.renderScoreboard?.(false);
		// Refresh per-player plasma readouts (player tabs + dash) for all players,
		// not just the active one, so restored plasma shows correctly.
		for (let i = 0; i < this.players.length; i++) {
			$j('#dash .playertabs.p' + i + ' .plasma').text('Plasma ' + this.players[i].plasma);
		}
		this.updateQueueDisplay?.();
		this.grid?.refreshHoverState?.();
		// Clear replay mode so SFX unmutes
		this.replayMode = null;
		this.soundsys?.setEffectsMuted(false);
	}

	// --- Helper methods ---

	private findMatchingCreature(cSnap: any): Creature | null {
		const c = this.creatures[cSnap.id];
		if (c) return c;
		for (const candidate of this.creatures) {
			if (
				candidate &&
				candidate.type === cSnap.type &&
				candidate.name === cSnap.name &&
				candidate.x === cSnap.x &&
				candidate.y === cSnap.y
			) {
				return candidate;
			}
		}
		for (const candidate of this.creatures) {
			if (candidate && candidate.type === cSnap.type && candidate.name === cSnap.name) {
				return candidate;
			}
		}
		return null;
	}

	/**
	 * Reconstruct a trap from snapshot data. Creates missing traps.
	 */
	private reconstructTrap(tSnap: any): void {
		let t = this.traps.find((t: any) => t.id === tSnap.id);
		if (!t) {
			t = new Trap(
				tSnap.x,
				tSnap.y,
				tSnap.type,
				tSnap.effects
					.map((id: number) => this.effects.find((e: any) => e.id === id))
					.filter(Boolean),
				this.players[tSnap.owner] ??
					this.players[this.creatures[tSnap.ownerCreature]?.player?.id ?? 0],
				{
					id: tSnap.id,
					name: tSnap.name,
					creationTurn: tSnap.creationTurn,
					turnLifetime: tSnap.turnLifetime,
					fullTurnLifetime: tSnap.fullTurnLifetime,
					destroyOnActivate: tSnap.destroyOnActivate,
					typeOver: tSnap.typeOver,
					destroyAnimation: tSnap.destroyAnimation,
					owner: this.players[tSnap.owner],
					ownerCreature: this.creatures[tSnap.ownerCreature],
					sourceAbility: tSnap.sourceAbility
						? this.creatures[tSnap.sourceAbility.creature]?.abilities?.[tSnap.sourceAbility.ability]
						: undefined,
				},
				this,
				tSnap.name,
			);
		} else {
			t.owner = this.players[tSnap.owner] ?? t.owner;
			t.x = tSnap.x;
			t.y = tSnap.y;
			t.creationTurn = tSnap.creationTurn;
			t.turnLifetime = tSnap.turnLifetime;
			t.fullTurnLifetime = tSnap.fullTurnLifetime;
			t.destroyOnActivate = tSnap.destroyOnActivate;
			t.typeOver = tSnap.typeOver;
			t.destroyAnimation = tSnap.destroyAnimation;
			t.ownerCreature = this.creatures[tSnap.ownerCreature];
		}
		t.effects = tSnap.effects
			.map((id: number) => this.effects.find((e: any) => e.id === id))
			.filter(Boolean);
		this.restoreSnapshotTrapBehavior(t, tSnap.snapshotBehaviorId, tSnap.snapshotBehaviorData);
	}

	/**
	 * Reconstruct a drop from snapshot data. Creates missing drops.
	 */
	private reconstructDrop(dSnap: any): void {
		let d = this.drops.find((d: any) => d.id === dSnap.id);
		if (!d) {
			d = new Drop(dSnap.name, dSnap.alterations, dSnap.x, dSnap.y, this);
			d.id = dSnap.id;
			d.pickedUp = dSnap.pickedUp;
		} else {
			d.id = dSnap.id;
			d.pos = { x: dSnap.x, y: dSnap.y };
			d.alterations = dSnap.alterations;
			d.pickedUp = dSnap.pickedUp;
		}
	}

	private resolveSnapshotEffectReference(
		type: string,
		id: number | null,
		x: number | undefined,
		y: number | undefined,
	): Creature | Trap | Hex {
		if (type === 'creature') {
			const creature = this.creatures[id as number];
			if (creature) return creature;
		} else if (type === 'trap') {
			const trap = this.traps.find((candidate) => candidate.id === id);
			if (trap) return trap;
		} else if (type === 'hex' && Number.isInteger(x) && Number.isInteger(y)) {
			const hex = this.hexAt(x as number, y as number);
			if (hex) return hex;
		}
		throw new SnapshotCompatibilityError(
			`Snapshot effect ${type} reference could not be resolved (id: ${id}, hex: ${x},${y}).`,
		);
	}

	/**
	 * Reconstruct an effect from snapshot data. Creates missing effects.
	 */
	private reconstructEffect(eSnap: any): void {
		let e = this.effects.find((e: any) => e.id === eSnap.id);
		if (!e) {
			e = new Effect(
				eSnap.name,
				this.resolveSnapshotEffectReference(
					eSnap.ownerType,
					eSnap.ownerId,
					eSnap.ownerX,
					eSnap.ownerY,
				) as any,
				this.resolveSnapshotEffectReference(
					eSnap.targetType,
					eSnap.targetId,
					eSnap.targetX,
					eSnap.targetY,
				) as any,
				eSnap.trigger || 'onStartOfRound',
				{
					id: eSnap.id,
					creationTurn: eSnap.creationTurn,
					turnLifetime: eSnap.turnLifetime,
					deleteTrigger: eSnap.deleteTrigger || 'onStartOfRound',
					stackable: eSnap.stackable,
					deleteOnOwnerDeath: eSnap.deleteOnOwnerDeath,
					isDeleted: eSnap.isDeleted,
					attacker: this.creatures[eSnap.attacker],
					alterations: eSnap.alterations,
					specialHint: eSnap.specialHint,
				},
				this,
			);
		} else {
			e.name = eSnap.name;
			e.trigger = eSnap.trigger || e.trigger;
			e.creationTurn = eSnap.creationTurn;
			e.turnLifetime = eSnap.turnLifetime;
			e.deleteTrigger = eSnap.deleteTrigger || e.deleteTrigger;
			e.stackable = eSnap.stackable;
			e.deleteOnOwnerDeath = eSnap.deleteOnOwnerDeath;
			e.isDeleted = eSnap.isDeleted;
			e.attacker = this.creatures[eSnap.attacker];
			e.alterations = eSnap.alterations;
			e.specialHint = eSnap.specialHint;
		}
		e.triggeredThisChain = eSnap.triggeredThisChain ?? false;
		(e as { contagionVisual?: { remove?: () => void } }).contagionVisual?.remove?.();
		this.restoreSnapshotEffectBehavior(e, eSnap.snapshotBehaviorId, eSnap.snapshotBehaviorData);
		e.owner = this.resolveSnapshotEffectReference(
			eSnap.ownerType,
			eSnap.ownerId,
			eSnap.ownerX,
			eSnap.ownerY,
		) as any;
		e.target = this.resolveSnapshotEffectReference(
			eSnap.targetType,
			eSnap.targetId,
			eSnap.targetX,
			eSnap.targetY,
		) as any;
	}
}
