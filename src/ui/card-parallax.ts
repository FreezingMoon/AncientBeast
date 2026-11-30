/** Largest shift of the artwork behind the card's margin, in pixels. */
const MAX_ART_SHIFT_PX = 5;
/** Device tilt, in degrees, that maps to a full shift on mobiles (gentler than before). */
const DEVICE_TILT_RANGE_DEG = 60;

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/**
 * Parallax for the unit cards in the dash (#1592): the unit artwork drifts a
 * few pixels behind the card margin, opposite to the pointer, for some depth.
 * On mobiles, tilting the device does the same.
 *
 * The card itself is not tilted: a 3D tilt on the whole card flattened its
 * flip animation and looked messy on desktop (review of #3272). Only a 2D shift
 * of the artwork is set here, through `--card-art-x/y` in the stylesheet.
 */
export function installCardParallax(card: HTMLElement | undefined) {
	if (!card) {
		return;
	}

	// x and y are the pointer position on the card, from -1 to 1 on each axis
	const apply = (x: number, y: number) => {
		card.style.setProperty('--card-art-x', `${(-x * MAX_ART_SHIFT_PX).toFixed(1)}px`);
		card.style.setProperty('--card-art-y', `${(-y * MAX_ART_SHIFT_PX).toFixed(1)}px`);
	};

	card.addEventListener('pointermove', (event) => {
		if (event.pointerType === 'touch') {
			return;
		}
		const rect = card.getBoundingClientRect();
		if (!rect.width || !rect.height) {
			return;
		}
		apply(
			clamp(((event.clientX - rect.left) / rect.width) * 2 - 1),
			clamp(((event.clientY - rect.top) / rect.height) * 2 - 1),
		);
	});
	card.addEventListener('pointerleave', () => apply(0, 0));

	window.addEventListener('deviceorientation', (event) => {
		if (event.gamma === null || event.beta === null || !card.offsetParent) {
			return;
		}
		// Holding the device at about 45 degrees is the resting position
		apply(
			clamp(event.gamma / DEVICE_TILT_RANGE_DEG),
			clamp((event.beta - 45) / DEVICE_TILT_RANGE_DEG),
		);
	});

	apply(0, 0);
}
