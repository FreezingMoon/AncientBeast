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

type DemoModeOptions = {
	/** Starts the self playing match shown as the demo. */
	startDemo: () => void;
	idleMs?: number;
	fuseMs?: number;
};

/**
 * Demo mode (#2976): after a few seconds without input on the main menu, a fuse
 * line lights up between the match settings and the start button and burns down
 * from both ends. If nobody interrupts it, a match where every seat is a bot
 * starts by itself, with random settings, showing the game's first round
 * tutorial in the log. Any interaction cancels the demo and goes straight back
 * to the main menu, and so does the end of the demo match.
 */
export function installDemoMode(game: Game, options: DemoModeOptions) {
	const idleMs = options.idleMs ?? DEMO_IDLE_MS;
	const fuseMs = options.fuseMs ?? DEMO_FUSE_MS;
	const $fuse = $j('#demo-fuse');

	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let fuseTimer: ReturnType<typeof setTimeout> | undefined;
	let watchTimer: ReturnType<typeof setInterval> | undefined;
	let running = false;
	let cancelRequested = false;

	const isOnMenu = () =>
		!running &&
		!game.multiplayer &&
		!game.lobby &&
		!$j('body').hasClass('in-game') &&
		$j('#gameSetupContainer').is(':visible');

	// The visible START is the input itself (on phones #start-btn is wider than the screen)
	const START_BUTTONS = '#startButton';
	const putOutFuse = () => {
		clearTimeout(fuseTimer);
		$fuse.removeClass('burning');
		$j(START_BUTTONS).removeClass('demo-fire');
	};

	const armIdleTimer = () => {
		clearTimeout(idleTimer);
		putOutFuse();
		if (running) {
			return;
		}
		idleTimer = setTimeout(() => (isOnMenu() ? lightFuse() : armIdleTimer()), idleMs);
	};

	const lightFuse = () => {
		$fuse.css('--demo-fuse-ms', `${fuseMs}ms`);
		// Restart the CSS animation from a full length fuse
		$fuse.removeClass('burning');
		void $fuse[0]?.offsetWidth;
		$fuse.addClass('burning');
		$j(START_BUTTONS).addClass('demo-fire');
		fuseTimer = setTimeout(() => (isOnMenu() ? startDemo() : armIdleTimer()), fuseMs);
	};

	const stopDemo = () => {
		if (!running) {
			return;
		}
		running = false;
		cancelRequested = false;
		clearInterval(watchTimer);
		$j('body').removeClass('demo-mode');
		game.UI?.chat?.hide();
		game.resetGame();
		armIdleTimer();
	};

	const startDemo = () => {
		putOutFuse();
		running = true;
		cancelRequested = false;
		$j('body').addClass('demo-mode');
		options.startDemo();

		let endedAt = 0;
		let tutorialShown = false;
		watchTimer = setInterval(() => {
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
			() => {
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
		const $box = $j(
			`<div id="demo-confirm" role="dialog" aria-modal="true">
				<p>Demo em andamento. Quer voltar ao menu?</p>
				<div class="demo-confirm-actions">
					<button type="button" data-answer="keep">Continuar assistindo</button>
					<button type="button" data-answer="menu">Voltar ao menu</button>
				</div>
			</div>`,
		);
		$j('body').append($box);
		$box.on('click', '[data-answer]', (event) => {
			const answer = $j(event.currentTarget).attr('data-answer');
			$box.remove();
			if (answer === 'menu') {
				cancelRequested = true;
				if (game.gameState === 'playing' || game.gameState === 'ended') {
					stopDemo();
				}
			}
		});
	};

	armIdleTimer();
}
