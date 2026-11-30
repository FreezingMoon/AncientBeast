/** Largest tilt of the card, in degrees, when the pointer is at an edge. */
const MAX_TILT_DEG = 6;
/** Device tilt, in degrees, that maps to a full tilt on mobiles. */
const DEVICE_TILT_RANGE_DEG = 60;
/** Time for the tilt to cover most (~63%) of the way to its target, so it glides. */
const EASING_MS = 90;

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/**
 * Parallax for the unit cards in the dash (#1592): the card tilts in 3D
 * towards the pointer, gently, for some depth. On mobiles, tilting the device
 * does the same. Only CSS variables are set here (`--card-tilt-x/y`); the
 * transform lives in the stylesheet, with preserve-3d so the flip still works.
 *
 * The pointer is tracked on the card's wrapper, which is never tilted, and
 * measured from the card's center, which the tilt does not move: measuring the
 * tilted card's edges made its box change on every move, so the tilt kept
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
	let lastTime = 0;

	const render = () => {
		card.style.setProperty('--card-tilt-x', `${(-current.y * MAX_TILT_DEG).toFixed(2)}deg`);
		card.style.setProperty('--card-tilt-y', `${(current.x * MAX_TILT_DEG).toFixed(2)}deg`);
	};

	const step = (time: number) => {
		// Time based, so the glide has the same speed at any frame rate
		const share = 1 - Math.exp(-(time - (lastTime || time - 16)) / EASING_MS);
		lastTime = time;
		current.x += (target.x - current.x) * share;
		current.y += (target.y - current.y) * share;
		const done = Math.abs(target.x - current.x) < 0.002 && Math.abs(target.y - current.y) < 0.002;
		if (done) {
			current.x = target.x;
			current.y = target.y;
		}
		render();
		frame = done ? 0 : requestAnimationFrame(step);
		if (done) {
			lastTime = 0;
		}
	};

	const aim = (x: number, y: number) => {
		target.x = x;
		target.y = y;
		if (!frame) {
			frame = requestAnimationFrame(step);
		}
	};

	area.addEventListener('pointermove', (event) => {
		if (event.pointerType === 'touch' || !card.offsetWidth || !card.offsetHeight) {
			return;
		}
		// The tilt turns the card around its center, so the center of its box
		// stays put; its size comes from the layout (offset*) times the dash zoom.
		const rect = card.getBoundingClientRect();
		const zoom = area.getBoundingClientRect().width / area.offsetWidth || 1;
		const halfWidth = (card.offsetWidth * zoom) / 2;
		const halfHeight = (card.offsetHeight * zoom) / 2;
		aim(
			clamp((event.clientX - (rect.left + rect.width / 2)) / halfWidth),
			clamp((event.clientY - (rect.top + rect.height / 2)) / halfHeight),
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
