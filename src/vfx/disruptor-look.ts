export const DISRUPTOR_SCAN_LINE_HEIGHT = 14;

export function disruptorFlicker(timeSeconds: number): number {
	const pulse = 0.5 + 0.5 * Math.sin(timeSeconds * 24);
	return 0.35 + 0.65 * pulse * pulse;
}

export function invertedDisruptorLuminance(red: number, green: number, blue: number): number {
	return 255 - Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722);
}

export function disruptorScanRow(progress: number, height: number, reverse = false): number {
	const clampedProgress = Math.max(0, Math.min(1, progress));
	const margin = DISRUPTOR_SCAN_LINE_HEIGHT / 2;
	const distance = height + DISRUPTOR_SCAN_LINE_HEIGHT;
	return reverse
		? height + margin - clampedProgress * distance
		: -margin + clampedProgress * distance;
}

export function disruptorScanStrip(
	row: number,
	height: number,
	timeSeconds: number,
	topEdge = 0,
	bottomEdge = height,
) {
	const rawTop = row - DISRUPTOR_SCAN_LINE_HEIGHT / 2;
	const clippedTop = Math.max(topEdge, Math.min(bottomEdge, rawTop));
	const clippedBottom = Math.max(
		topEdge,
		Math.min(bottomEdge, rawTop + DISRUPTOR_SCAN_LINE_HEIGHT),
	);
	if (clippedBottom - clippedTop <= 0.000001) {
		const edge = Math.max(0, Math.min(height, Math.round(clippedTop)));
		return {
			top: edge,
			bottom: edge,
			alpha: 0.75 + disruptorFlicker(timeSeconds) * 0.25,
		};
	}
	const top = Math.max(0, Math.min(height, Math.floor(clippedTop)));
	const bottom = Math.max(
		top,
		Math.min(height, Math.min(Math.ceil(clippedBottom), top + DISRUPTOR_SCAN_LINE_HEIGHT)),
	);
	return {
		top,
		bottom,
		alpha: 0.75 + disruptorFlicker(timeSeconds) * 0.25,
	};
}

export function disruptorScanVisibility(
	row: number,
	height: number,
	topEdge = 0,
	bottomEdge = height,
): number {
	const strip = disruptorScanStrip(row, height, 0, topEdge, bottomEdge);
	return (strip.bottom - strip.top) / DISRUPTOR_SCAN_LINE_HEIGHT;
}

export function drawDisruptorRipple(
	context: CanvasRenderingContext2D,
	source: CanvasImageSource,
	width: number,
	height: number,
	scanRow: number,
	time: number,
	previousBounds: { top: number; bottom: number } | null,
): { top: number; bottom: number } {
	const firstRow = Math.max(0, Math.floor(scanRow - 30));
	const lastRow = Math.min(height, Math.ceil(scanRow + 70));
	const clearTop = previousBounds ? Math.min(previousBounds.top, firstRow) : firstRow;
	const clearBottom = previousBounds ? Math.max(previousBounds.bottom, lastRow) : lastRow;
	context.clearRect(0, clearTop, width, clearBottom - clearTop);
	for (let sourceRow = firstRow; sourceRow < lastRow; sourceRow += 2) {
		const bandHeight = Math.min(2, lastRow - sourceRow);
		const rowCenter = sourceRow + bandHeight / 2;
		const distance = rowCenter - scanRow;
		const influence =
			distance >= 0 ? Math.exp(-(((distance - 14) / 24) ** 2)) : 0.4 * Math.exp(distance / 12);
		const displacement =
			influence *
			(9 * Math.sin(rowCenter * 0.24 - time * 7) + 2 * Math.sin(rowCenter * 0.1 + time * 4));
		const verticalDisplacement = influence * 2.5 * Math.sin(rowCenter * 0.32 - time * 5);
		context.globalAlpha = 0.85 * influence;
		context.drawImage(
			source,
			0,
			sourceRow,
			width,
			bandHeight,
			displacement,
			sourceRow + verticalDisplacement,
			width,
			bandHeight,
		);
	}
	context.globalAlpha = 1;
	return { top: firstRow, bottom: lastRow };
}
