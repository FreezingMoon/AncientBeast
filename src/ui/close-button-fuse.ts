import type { PlayerColor } from '../player';

const CLOSE_BUTTON_FUSE_COLORS: Record<PlayerColor, string> = {
	red: '#f55',
	blue: '#88f',
	orange: '#fa5',
	green: '#5f5',
};

export type CloseButtonFuseState = {
	color: string;
	progress: number;
};

export function getCloseButtonFuseState({
	elapsedMs,
	turnDurationMs,
	poolDurationMs,
	poolRemainingMs,
	playerColor,
}: {
	elapsedMs: number;
	turnDurationMs: number;
	poolDurationMs: number;
	poolRemainingMs: number;
	playerColor: PlayerColor;
}): CloseButtonFuseState | null {
	let durationMs: number;
	let remainingMs: number;

	if (turnDurationMs > 0) {
		durationMs = turnDurationMs;
		remainingMs = turnDurationMs - elapsedMs;
	} else if (poolDurationMs > 0) {
		durationMs = poolDurationMs;
		remainingMs = poolRemainingMs - elapsedMs;
	} else {
		return null;
	}

	return {
		color: CLOSE_BUTTON_FUSE_COLORS[playerColor],
		progress: Math.max(0, Math.min(1, remainingMs / durationMs)),
	};
}

export function updateCloseButtonFuse(state: CloseButtonFuseState | null): void {
	const body = document.body;
	body.classList.toggle('time-panic', state !== null);

	if (!state) {
		body.style.removeProperty('--close-fuse-color');
		body.style.removeProperty('--close-fuse-progress');
		return;
	}

	body.style.setProperty('--close-fuse-color', state.color);
	body.style.setProperty('--close-fuse-progress', `${(state.progress * 360).toFixed(2)}deg`);
}
