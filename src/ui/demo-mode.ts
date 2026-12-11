import $j from 'jquery';
import type Game from '../game';
import { DEMO_IDLE_MS, DEMO_FUSE_MS } from '../debug';

/** Time the end screen of a finished demo match stays up before the menu returns. */
const DEMO_END_PAUSE_MS = 5000;

/** Anything that counts as someone being at the menu, resetting the idle timer. */
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
/** Interactions that cancel a running demo (a stray mouse move does not). */
const CANCEL_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

/**
 * Match settings for a demo, so consecutive demos show different kinds of
 * battles: 1 vs 1 or 2 vs 2, and different plasma, unit limits and upgrades.
 * Values are among the ones offered on the main menu. Every seat is a bot.
 */
export function getRandomDemoSettings() {
	return {
		players: [] as number[],
		gameMode: pick([2, 2, 4]),
		plasma_amount: pick([30, 40, 50, 60]),
		creaLimitNbr: pick([3, 4, 5]),
		abilityUpgrades: pick([3, 4, 5]),
		unitDrops: 1,
	};
}

/**
 * START buttons on screen: the desktop input and the square one on phones (the
 * button inside the fixed `#start` box, so the fuse is placed inside that box).
 */
const visibleStartButtons = () =>
	$j('#startButton, #start > button')
		.toArray()
		.filter((el) => {
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0 && $j(el).is(':visible');
		});

/**
 * Draws the fuse as a glowing outline on top of a START button's own border,
 * burning down along it for `fuseMs`. It is an SVG laid over the button, so it
 * looks the same on the desktop input and on the square button on phones.
 */
const drawFuse = (button: HTMLElement, fuseMs: number) => {
	const holder = button.offsetParent as HTMLElement | null;
	if (!holder) {
		return;
	}
	// Half the stroke, so the line sits on the button's edge, not outside it
	const INSET = 2;
	// The menu is scaled as a whole, so place the outline in the button's own
	// container, in its unscaled coordinates, and it scales along with the button.
	const holderRect = holder.getBoundingClientRect();
	const rect = button.getBoundingClientRect();
	const scale = holderRect.width / holder.offsetWidth || 1;
	const width = button.offsetWidth;
	const height = button.offsetHeight;
	const radius = Math.min(
		parseFloat(getComputedStyle(button).borderTopLeftRadius) || 0,
		button.offsetHeight / 2,
	);
	const $svg = $j(
		`<svg class="demo-fuse" aria-hidden="true" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
			<rect x="${INSET}" y="${INSET}" width="${width - INSET * 2}" height="${
			height - INSET * 2
		}" rx="${Math.max(0, radius - INSET)}" pathLength="100"></rect>
		</svg>`,
	);
	$svg.css({
		left: (rect.left - holderRect.left) / scale - holder.clientLeft,
		top: (rect.top - holderRect.top) / scale - holder.clientTop,
	});
	$svg[0].style.setProperty('--demo-fuse-ms', `${fuseMs}ms`);
	// Right after the button, not at the end: the PRESS / BUTTON labels around
	// START are placed with :first-child / :last-child (and the square button's
	// "Start" label follows it too).
	$svg.insertAfter(button);
};

/**
 * Back to the main menu from a demo: nothing of the demo match may linger over
 * the menu, neither its end screen nor a sound still playing from the battle.
 */
const leaveDemoMatch = (game: Game) => {
	game.resetGame();
	// resetGame() toggles the scoreboard, which opens it when the demo is left
	// mid match (it is meant for leaving from the end screen), so close it after.
	game.UI?.closeScoreboard();
	game.soundsys?.stopAllSFX();
	game.soundsys?.stopMusic();
};

/**
 * Whether the browser lets this page play sound yet. Until the first click or
 * key on the page it does not, and the first interaction unlocks it at once.
 */
let pageInteracted = false;
const audioAllowed = () =>
	(navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
		?.hasBeenActive ?? pageInteracted;

/**
 * A demo that started while the browser still blocked sound stays silent until
 * it ends. Otherwise the click that interrupts it would unlock the audio and the
 * battle's music and sounds would burst in right at that moment. A demo started
 * after an interaction plays with the saved audio settings like any match.
 */
const keepDemoSilent = (game: Game) => {
	const soundsys = game.soundsys;
	if (!soundsys) {
		return;
	}
	if (!soundsys.effectsMuted) {
		soundsys.setEffectsMuted(true);
	}
	// The music track waits for the next interaction to start: drop that retry
	soundsys.musicPlayer?.cancelGestureRetry();
	if (soundsys.musicPlayer?.audio && !soundsys.musicPlayer.audio.paused) {
		soundsys.musicPlayer.audio.pause();
	}
};

type DemoModeOptions = {
	/** Starts the self playing match shown as the demo. */
	startDemo: () => void;
	idleMs?: number;
	fuseMs?: number;
};

/**
 * Demo mode (#2976): after a few seconds without input on the main menu, a fuse
 * lights up as a glowing outline around the START button(s) and burns down
 * along it. If nobody interrupts it, a match where every seat is a bot
 * starts by itself, with random settings, showing the game's first round
 * tutorial in the log. Any interaction cancels the demo and goes straight back
 * to the main menu, and so does the end of the demo match.
 */
/**
 * The demo installed by installDemoMode, if any. Kept module level so other
 * entry points (the Swampler sandbox starter) can end a running demo match
 * cleanly instead of trying to load a new match over it.
 */
let runningDemo: { stop: () => Promise<void>; isRunning: () => boolean } | null = null;

/** Whether a demo match is currently running. */
export const isDemoRunning = () => runningDemo?.isRunning() ?? false;

/** Ends the demo match (back to the main menu); resolves once torn down. */
export const stopRunningDemo = () => runningDemo?.stop() ?? Promise.resolve();

export function installDemoMode(game: Game, options: DemoModeOptions) {
	const idleMs = options.idleMs ?? DEMO_IDLE_MS;
	const fuseMs = options.fuseMs ?? DEMO_FUSE_MS;

	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let fuseTimer: ReturnType<typeof setTimeout> | undefined;
	let watchTimer: ReturnType<typeof setInterval> | undefined;
	let running = false;
	let cancelRequested = false;
	let silent = false;

	const isOnMenu = () =>
		!running &&
		!game.multiplayer &&
		!game.lobby &&
		!$j('body').hasClass('in-game') &&
		// Reading/typing in the Swampler companion counts as being at the menu:
		// never light the demo fuse while it is open.
		$j('.companion-overlay').filter(':visible').length === 0 &&
		$j('#gameSetupContainer').is(':visible');

	const putOutFuse = () => {
		clearTimeout(fuseTimer);
		fuseTimer = undefined;
		$j('.demo-fuse').remove();
	};

	const armIdleTimer = () => {
		clearTimeout(idleTimer);
		idleTimer = undefined;
		putOutFuse();
		if (running) {
			return;
		}
		idleTimer = setTimeout(() => (isOnMenu() ? lightFuse() : armIdleTimer()), idleMs);
	};

	const lightFuse = () => {
		putOutFuse();
		visibleStartButtons().forEach((button) => drawFuse(button, fuseMs));
		fuseTimer = setTimeout(() => (isOnMenu() ? startDemo() : armIdleTimer()), fuseMs);
	};

	const stopDemo = () => {
		if (!running) {
			return;
		}
		running = false;
		cancelRequested = false;
		clearInterval(watchTimer);
		watchTimer = undefined;
		$j('#demo-confirm').remove();
		$j('body').removeClass('demo-mode');
		if (silent) {
			keepDemoSilent(game);
		}
		silent = false;
		game.UI?.chat?.hide();
		leaveDemoMatch(game);
		armIdleTimer();
	};

	runningDemo = {
		isRunning: () => running,
		stop: async () => {
			if (!running) {
				return;
			}
			cancelRequested = true;
			if (game.gameState === 'playing' || game.gameState === 'ended') {
				stopDemo();
				return;
			}
			// During loading the watcher tears the demo down once the match is
			// up; a demo that never got that far can be dropped right away.
			await new Promise<void>((resolve) => {
				const check = setInterval(() => {
					if (!running || !['loading', 'playing', 'ended'].includes(game.gameState)) {
						clearInterval(check);
						resolve();
					}
				}, 100);
			});
			if (running) {
				stopDemo();
			}
		},
	};

	const startDemo = () => {
		putOutFuse();
		running = true;
		cancelRequested = false;
		silent = !audioAllowed();
		$j('body').addClass('demo-mode');
		options.startDemo();

		let endedAt = 0;
		let tutorialShown = false;
		watchTimer = setInterval(() => {
			if (silent && game.gameState !== 'loading') {
				keepDemoSilent(game);
			}
			// "How to play": keep the log open through the first round, where the
			// game prints its mini tutorial for each player, then let the battle show.
			if (game.gameState === 'playing' && !cancelRequested) {
				if (game.turn === 1 && !tutorialShown) {
					tutorialShown = true;
					game.UI?.chat?.show();
				} else if (game.turn > 1 && tutorialShown) {
					tutorialShown = false;
					game.UI?.chat?.hide();
				}
			}
			// A cancel during loading waits for the match to be up, as tearing it
			// down half built is not something resetGame() is meant for.
			if (cancelRequested && (game.gameState === 'playing' || game.gameState === 'ended')) {
				stopDemo();
				return;
			}
			if (game.gameState === 'ended') {
				endedAt ||= Date.now();
				if (Date.now() - endedAt >= DEMO_END_PAUSE_MS) {
					stopDemo();
				}
			}
		}, 250);
	};

	ACTIVITY_EVENTS.forEach((type) =>
		document.addEventListener(
			type,
			(event) => {
				if (event.type !== 'pointermove') {
					pageInteracted = true;
				}
				if (!running) {
					armIdleTimer();
				}
			},
			{ capture: true, passive: true },
		),
	);

	CANCEL_EVENTS.forEach((type) =>
		document.addEventListener(
			type,
			(event) => {
				if (!running) {
					return;
				}
				// Clicks on the confirmation itself belong to it, not to the demo
				if ($j(event.target).closest('#demo-confirm').length) {
					return;
				}
				// Browser shortcuts (Ctrl/Cmd + key, e.g. reload) are left alone
				if (event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey)) {
					return;
				}
				// The companion is part of the menu screen: talking to it (its
				// inputs and toggle, the pre-match Swampler, or C/O/Escape while it
				// is open) must reach it instead of raising this prompt.
				const target = event.target instanceof Element ? event.target : null;
				if (target?.closest('.companion-overlay, #contribute')) {
					return;
				}
				if (
					event instanceof KeyboardEvent &&
					(event.code === 'KeyC' ||
						event.code === 'KeyO' ||
						(event.code === 'Escape' && $j('.companion-overlay').filter(':visible').length > 0))
				) {
					return;
				}
				// The input only asks, it must not also act in the match
				event.preventDefault();
				event.stopPropagation();
				askToCancel();
			},
			{ capture: true },
		),
	);

	const askToCancel = () => {
		if (cancelRequested || $j('#demo-confirm').length) {
			return;
		}
		// Same look as the game's Ctrl+R prompt (framed modal, round buttons, hotkeys)
		const $box = $j(
			`<div id="demo-confirm" role="dialog" aria-modal="true" aria-label="Demo in progress">
				<div class="framed-modal__return" style="top:0;right:0;position:absolute;height:100px;width:100px;z-index:100000;">
					<button type="button" class="close-button" aria-label="Close demo prompt"></button>
				</div>
				<div class="framed-modal framed-modal--fluid">
					<p class="demo-confirm-title">A demo is in progress</p>
					<p class="demo-confirm-body">Go back to the main menu?</p>
					<div class="dev-reload-actions">
						<button type="button" class="opencollective_cta dev-reload-button" data-answer="menu" aria-keyshortcuts="M"><span>M</span>enu</button>
						<button type="button" class="opencollective_cta dev-reload-button dev-reload-button--secondary" data-answer="keep" aria-keyshortcuts="W"><span>W</span>atch</button>
					</div>
				</div>
			</div>`,
		);
		$j('body').append($box);
		if (silent) {
			keepDemoSilent(game);
		}

		const answer = (choice: string | undefined) => {
			$box.remove();
			document.removeEventListener('keydown', onKey, true);
			if (choice === 'menu') {
				cancelRequested = true;
				if (game.gameState === 'playing' || game.gameState === 'ended') {
					stopDemo();
				}
			}
		};
		const onKey = (event: KeyboardEvent) => {
			const key = event.key.toLowerCase();
			const choice = key === 'm' ? 'menu' : key === 'w' || key === 'escape' ? 'keep' : '';
			if (choice) {
				event.preventDefault();
				event.stopPropagation();
				answer(choice);
			}
		};
		document.addEventListener('keydown', onKey, true);
		$box.on('click', '[data-answer]', (event) =>
			answer($j(event.currentTarget).attr('data-answer')),
		);
		$box.on('click', '.close-button', () => answer('keep'));
		$box.on('click', (event) => {
			if (event.target === $box[0]) {
				answer('keep');
			}
		});
	};

	// The fuse is laid over the buttons, so a layout change relights it in place
	// Only a real resize counts: after a match, script.ts keeps dispatching
	// synthetic resize events (applyPortraitMode re-triggers itself every
	// 250ms), which would put the fuse out over and over.
	window.addEventListener('resize', (event) => {
		if (event.isTrusted && $j('.demo-fuse').length) {
			armIdleTimer();
		}
	});

	armIdleTimer();
}
