import type { Creature } from '../creature';
import type Game from '../game';
import { createGameCanvasSurface, type CanvasSurface } from '../display/canvas-surface';
import { invertedDisruptorLuminance } from './disruptor-look';

export type AlphaBounds = { left: number; right: number } | null;

/** Return the first and last visible pixel for each row of RGBA image data. */
export function findAlphaBoundsByRow(
	pixels: Uint8ClampedArray,
	width: number,
	height: number,
): AlphaBounds[] {
	const rows: AlphaBounds[] = [];
	for (let y = 0; y < height; y++) {
		let left = -1;
		let right = -1;
		for (let x = 0; x < width; x++) {
			if (pixels[(y * width + x) * 4 + 3] > 16) {
				if (left === -1) left = x;
				right = x;
			}
		}
		rows.push(left === -1 ? null : { left, right });
	}
	return rows;
}

export function createDesaturatedCardboard(
	game: Game,
	sprite: Creature['sprite'],
	width: number,
	height: number,
): {
	alphaRows: AlphaBounds[];
	surface: CanvasSurface;
	colorSurface: CanvasSurface;
	invertedSurface: CanvasSurface;
	grayscalePixels: Uint8ClampedArray;
} | null {
	if (!sprite || typeof game.Phaser?.textures?.createCanvas !== 'function') return null;
	const texture = sprite.texture as {
		getSourceImage?: () => CanvasImageSource;
		frame?: {
			x?: number;
			y?: number;
			cutX?: number;
			cutY?: number;
			width?: number;
			height?: number;
			cutWidth?: number;
			cutHeight?: number;
		};
	};
	if (typeof texture?.getSourceImage !== 'function') return null;

	const source = texture.getSourceImage();
	if (!source) return null;

	const surface = createGameCanvasSurface(game, width, height);
	const { ctx } = surface;

	const frame = texture.frame;
	ctx.drawImage(
		source,
		frame?.cutX ?? frame?.x ?? 0,
		frame?.cutY ?? frame?.y ?? 0,
		frame?.cutWidth ?? frame?.width ?? width,
		frame?.cutHeight ?? frame?.height ?? height,
		0,
		0,
		width,
		height,
	);
	const image = ctx.getImageData(0, 0, width, height);
	const alphaRows = findAlphaBoundsByRow(image.data, width, height);
	const colorSurface = createGameCanvasSurface(game, width, height);
	colorSurface.ctx.putImageData(image, 0, 0);
	colorSurface.commit();
	const invertedSurface = createGameCanvasSurface(game, width, height);
	const invertedImage = invertedSurface.ctx.createImageData(width, height);
	for (let i = 0; i < image.data.length; i += 4) {
		const luminance =
			255 - invertedDisruptorLuminance(image.data[i], image.data[i + 1], image.data[i + 2]);
		invertedImage.data[i] = 255 - luminance;
		invertedImage.data[i + 1] = 255 - luminance;
		invertedImage.data[i + 2] = 255 - luminance;
		invertedImage.data[i + 3] = image.data[i + 3];
		image.data[i] = luminance;
		image.data[i + 1] = luminance;
		image.data[i + 2] = luminance;
	}
	invertedSurface.ctx.putImageData(invertedImage, 0, 0);
	invertedSurface.commit();
	ctx.putImageData(image, 0, 0);
	surface.commit();
	return { alphaRows, surface, colorSurface, invertedSurface, grayscalePixels: image.data };
}
