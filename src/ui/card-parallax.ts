/** Largest tilt of the card, in degrees, when the pointer is at an edge. */
const MAX_TILT_DEG = 6;
/** Device tilt, in degrees, that maps to a full tilt on mobiles. */
const DEVICE_TILT_RANGE_DEG = 60;
/** Share of the remaining distance covered each frame, so the tilt glides. */
const EASING = 0.15;

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/**
 * Parallax for the unit cards in the dash (#1592): the card tilts in 3D
 * towards the pointer, gently, for some depth. On mobiles, tilting the device
 * does the same. Only CSS variables are set here (`--card-tilt-x/y`); the
 * transform lives in the stylesheet, with preserve-3d so the flip still works.
 *
 * The pointer is tracked on the card's wrapper, which is never tilted: measuring
 * the tilted card itself made its box change on every move, so the tilt kept
 * snapping back. The tilt holds while the pointer stays in the card area and
 * only eases back to flat when it leaves.
 */
export function installCardParallax(card: HTMLElement | undefined) {
	if (!card) {
		return;
	}
	const area = (card.closest('#cardwrapper') as HTMLElement | null) ?? card.parentElement ?? card;

	// x and y go from -1 to 1 on each axis; current glides towards target
	const target = { x: 0, y: 0 };
	const current = { x: 0, y: 0 };
	let frame = 0;

	const render = () => {
		card.style.setProperty('--card-tilt-x', `${(-current.y * MAX_TILT_DEG).toFixed(2)}deg`);
		card.style.setProperty('--card-tilt-y', `${(current.x * MAX_TILT_DEG).toFixed(2)}deg`);
	};

	const step = () => {
		current.x += (target.x - current.x) * EASING;
		current.y += (target.y - current.y) * EASING;
		const done = Math.abs(target.x - current.x) < 0.002 && Math.abs(target.y - current.y) < 0.002;
		if (done) {
			current.x = target.x;
			current.y = target.y;
		}
		render();
		frame = done ? 0 : requestAnimationFrame(step);
	};

	const aim = (x: number, y: number) => {
		target.x = x;
		target.y = y;
		if (!frame) {
			frame = requestAnimationFrame(step);
		}
	};

	area.addEventListener('pointermove', (event) => {
		if (event.pointerType === 'touch') {
			return;
		}
		const rect = area.getBoundingClientRect();
		if (!rect.width || !rect.height) {
			return;
		}
		aim(
			clamp(((event.clientX - rect.left) / rect.width) * 2 - 1),
			clamp(((event.clientY - rect.top) / rect.height) * 2 - 1),
		);
	});
	area.addEventListener('pointerleave', () => aim(0, 0));

	window.addEventListener('deviceorientation', (event) => {
		if (event.gamma === null || event.beta === null || !card.offsetParent) {
			return;
		}
		// Holding the device at about 45 degrees is the resting position
		aim(
			clamp(event.gamma / DEVICE_TILT_RANGE_DEG),
			clamp((event.beta - 45) / DEVICE_TILT_RANGE_DEG),
		);
	});

	render();
}
