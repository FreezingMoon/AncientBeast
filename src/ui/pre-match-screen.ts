export const DEFAULT_PRE_MATCH_SCREEN = 'Reaper';
export const PRE_MATCH_SCREEN_STORAGE_KEY = 'ab:pre-match-screen';

type PreMatchScreenSwitcherOptions = {
	background: HTMLElement;
	logos: readonly HTMLElement[];
	screens: readonly string[];
	additionalTargets?: readonly HTMLElement[];
	keyboardShortcutActive?: () => boolean;
	onLogoRightClick?: () => void;
	resolveUrl: (screen: string) => string;
	storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
};

export type PreMatchScreenSwitcher = {
	currentScreen: string;
	destroy: () => void;
	next: () => string;
};

const PREVIEW_FADE_CLASS = 'pre-match-preview-fade';
const PREVIEW_HIDDEN_CLASS = 'pre-match-preview-hidden';

function normalizeScreens(screens: readonly string[]): string[] {
	const uniqueScreens = [...new Set(screens)];
	if (!uniqueScreens.includes(DEFAULT_PRE_MATCH_SCREEN)) {
		throw new Error(`[PreMatchScreen] Missing default background "${DEFAULT_PRE_MATCH_SCREEN}"`);
	}

	return [
		DEFAULT_PRE_MATCH_SCREEN,
		...uniqueScreens.filter((screen) => screen !== DEFAULT_PRE_MATCH_SCREEN),
	];
}

function getPreviewTargets(logo: HTMLElement, background: HTMLElement): HTMLElement[] {
	const targets = new Set<HTMLElement>();
	let branch: HTMLElement | null = logo;

	while (branch && branch !== background) {
		const parent = branch.parentElement;
		if (!parent) {
			throw new Error('[PreMatchScreen] Logo must be inside the screen background');
		}
		for (const sibling of parent.children) {
			if (sibling !== branch && sibling instanceof HTMLElement) {
				targets.add(sibling);
			}
		}
		branch = parent;
	}

	if (branch !== background) {
		throw new Error('[PreMatchScreen] Logo must be inside the screen background');
	}

	return [...targets];
}

function getBrowserStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
	if (typeof window === 'undefined') {
		return null;
	}
	try {
		return window.localStorage;
	} catch (error) {
		console.warn('[PreMatchScreen] Could not access local storage', error);
		return null;
	}
}

function restoreScreen(
	storage: Pick<Storage, 'getItem' | 'setItem'> | null,
	screens: readonly string[],
): string {
	try {
		const storedScreen = storage?.getItem(PRE_MATCH_SCREEN_STORAGE_KEY);
		return storedScreen && screens.includes(storedScreen) ? storedScreen : DEFAULT_PRE_MATCH_SCREEN;
	} catch (error) {
		console.warn('[PreMatchScreen] Could not restore the selected screen', error);
		return DEFAULT_PRE_MATCH_SCREEN;
	}
}

function rememberScreen(
	storage: Pick<Storage, 'getItem' | 'setItem'> | null,
	screen: string,
): void {
	try {
		storage?.setItem(PRE_MATCH_SCREEN_STORAGE_KEY, screen);
	} catch (error) {
		console.warn('[PreMatchScreen] Could not save the selected screen', error);
	}
}

export function installPreMatchScreenSwitcher({
	background,
	logos,
	screens,
	additionalTargets = [],
	keyboardShortcutActive,
	onLogoRightClick,
	resolveUrl,
	storage: providedStorage,
}: PreMatchScreenSwitcherOptions): PreMatchScreenSwitcher {
	const orderedScreens = normalizeScreens(screens);
	const storage = providedStorage === undefined ? getBrowserStorage() : providedStorage;
	let currentScreen = restoreScreen(storage, orderedScreens);

	const show = (screen: string): string => {
		const url = resolveUrl(screen);
		background.style.backgroundImage = `url(${JSON.stringify(url)})`;
		background.style.backgroundPosition = 'center';
		background.style.backgroundRepeat = 'no-repeat';
		background.style.backgroundSize = 'cover';
		background.dataset.preMatchScreen = screen;
		currentScreen = screen;
		return screen;
	};

	const next = (): string => {
		const currentIndex = orderedScreens.indexOf(currentScreen);
		const nextIndex = (currentIndex + 1) % orderedScreens.length;
		const nextScreen = show(orderedScreens[nextIndex]);
		rememberScreen(storage, nextScreen);
		return nextScreen;
	};
	const onClick = () => next();
	const onMouseDown = (event: MouseEvent) => {
		if (event.button !== 2 || !onLogoRightClick) {
			return;
		}
		event.preventDefault();
		onLogoRightClick();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (
			!event.ctrlKey ||
			event.shiftKey ||
			event.altKey ||
			event.metaKey ||
			!keyboardShortcutActive?.()
		) {
			return;
		}
		if (event.code === 'Space') {
			event.preventDefault();
			if (!event.repeat) {
				next();
			}
			return;
		}
		if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && !event.repeat) {
			showCtrlPreview();
		}
	};

	const onKeyUp = (event: KeyboardEvent) => {
		if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
			hideCtrlPreview();
		}
	};
	let previewTargets: HTMLElement[] = [];
	let ctrlPreviewTargets: HTMLElement[] = [];

	const targetsByLogo = new Map(
		logos.map((logo) => {
			const targets = [...new Set([...getPreviewTargets(logo, background), ...additionalTargets])];
			for (const target of targets) {
				target.classList.add(PREVIEW_FADE_CLASS);
			}
			return [logo, targets] as const;
		}),
	);
	const allPreviewTargets = [
		...new Set([...logos.flatMap((logo) => targetsByLogo.get(logo) ?? []), ...additionalTargets]),
	];
	const applyPreview = () => {
		for (const target of allPreviewTargets) {
			if (previewTargets.includes(target) || ctrlPreviewTargets.includes(target)) {
				target.classList.add(PREVIEW_HIDDEN_CLASS);
			} else {
				target.classList.remove(PREVIEW_HIDDEN_CLASS);
			}
		}
	};
	const hidePreview = () => {
		previewTargets = [];
		applyPreview();
	};
	const showPreview = (logo: HTMLElement) => {
		previewTargets = targetsByLogo.get(logo) ?? [];
		applyPreview();
	};
	const showCtrlPreview = () => {
		ctrlPreviewTargets = allPreviewTargets;
		applyPreview();
	};
	const hideCtrlPreview = () => {
		ctrlPreviewTargets = [];
		applyPreview();
	};
	const onMouseEnter = (event: Event) => showPreview(event.currentTarget as HTMLElement);

	show(currentScreen);
	for (const logo of logos) {
		logo.addEventListener('click', onClick);
		logo.addEventListener('mousedown', onMouseDown);
		logo.addEventListener('mouseenter', onMouseEnter);
		logo.addEventListener('mouseleave', hidePreview);
	}
	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('keyup', onKeyUp);

	return {
		get currentScreen() {
			return currentScreen;
		},
		destroy: () => {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			ctrlPreviewTargets = [];
			hidePreview();
			for (const logo of logos) {
				logo.removeEventListener('click', onClick);
				logo.removeEventListener('mousedown', onMouseDown);
				logo.removeEventListener('mouseenter', onMouseEnter);
				logo.removeEventListener('mouseleave', hidePreview);
				for (const target of targetsByLogo.get(logo) ?? []) {
					target.classList.remove(PREVIEW_FADE_CLASS);
				}
			}
		},
		next,
	};
}
