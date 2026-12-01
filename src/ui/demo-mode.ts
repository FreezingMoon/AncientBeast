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

/** START buttons on screen: the desktop input and the square one on phones. */
const visibleStartButtons = () =>
	$j('#startButton, #start')
		.toArray()
		.filter((el) => {
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0 && $j(el).is(':visible');
		});

/**
 * Draws the fuse as a glowing outline around a START button that burns down
 * along the border for `fuseMs`. It is an SVG laid over the button, so it looks
 * the same on the desktop input and on the square button on phones.
 */
const drawFuse = (button: HTMLElement, fuseMs: number) => {
	const holder = button.offsetParent as HTMLElement | null;
	if (!holder) {
		return;
	}
	const PAD = 5;
	const holderRect = holder.getBoundingClientRect();
	const rect = button.getBoundingClientRect();
	const scale = holderRect.width / holder.offsetWidth || 1;
	const width = button.offsetWidth + PAD * 2;
	const height = button.offsetHeight + PAD * 2;
	const radius = Math.min(
		parseFloat(getComputedStyle(button).borderTopLeftRadius) || 0,
		button.offsetHeight / 2,
	);
	const $svg = $j(
		`<svg class="demo-fuse" aria-hidden="true" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
			<rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="${radius + PAD - 2}" pathLength="100"></rect>
		</svg>`,
	);
	$svg.css({
		left: (rect.left - holderRect.left) / scale - holder.clientLeft - PAD,
		top: (rect.top - holderRect.top) / scale - holder.clientTop - PAD,
	});
	$svg[0].style.setProperty('--demo-fuse-ms', `${fuseMs}ms`);
	$j(holder).append($svg);
};

/**
 * Back to the main menu from a demo: nothing of the demo match may linger over
 * the menu, neither its end screen nor a sound still playing from the battle.
 */
const leaveDemoMatch = (game: Game) => {
	game.resetGame();
	game.UI?.closeScoreboard();
	game.soundsys?.stopAllSFX();
	game.soundsys?.stopMusic();
};

type DemoModeOptions = {
	startDemo: () => void;
	idleMs?: number;
	fuseMs?: number;
};

export function installDemoMode(game: Game, options: DemoModeOptions) {
	const idleMs = options.idleMs ?? DEMO_IDLE_MS;
	const fuseMs = options.fuseMs ?? DEMO_FUSE_MS;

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
		game.UI?.chat?.hide();
		leaveDemoMatch(game);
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
			if (game.gameState === 'playing' && !cancelRequested) {
				if (game.turn === 1 && !tutorialShown) {
					tutorialShown = true;
					game.UI?.chat?.show();
				} else if (game.turn > 1 && tutorialShown) {
					tutorialShown = false;
					game.UI?.chat?.hide();
				}
			}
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
				if ($j(event.target).closest('#demo-confirm').length) {
					return;
				}
				if (event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey)) {
					return;
				}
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
			`<div id="demo-confirm" role="dialog" aria-modal="true" aria-label="Demo in progress">
				<div class="framed-modal framed-modal--fluid">
					<button type="button" class="demo-confirm-close" aria-label="Close" title="Close">&times;</button>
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
		$box.on('click', '.demo-confirm-close', () => answer('keep'));
		$box.on('click', (event) => {
			if (event.target === $box[0]) {
				answer('keep');
			}
		});
	};

	window.addEventListener('resize', () => {
		if ($j('.demo-fuse').length) {
			armIdleTimer();
		}
	});

	armIdleTimer();
}