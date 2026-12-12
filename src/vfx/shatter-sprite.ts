import type Game from '../game';
import type { GroupHandle, SpriteHandle } from '../engine/types';
import { createGameCanvasSurface, type CanvasSurface } from '../display/canvas-surface';
import { extractTextureFrameInfo, type DrawableTexture } from '../utility/bitmapUtils';
import { Easing } from '../utility/easing';

export interface ShatterSpriteOptions {
	burst?: number;
	scatterRadius?: number;
}

type GridPoint = { x: number; y: number };
type Triangle = [GridPoint, GridPoint, GridPoint];
type RectLeaf = { minX: number; minY: number; maxX: number; maxY: number };

const finiteNumber = (value: unknown, fallback: number): number => {
	const numberValue = Number(value);
	return Number.isFinite(numberValue) ? numberValue : fallback;
};

const MIN_SEGMENT = 6;

const subdividedLeaves = (leaf: RectLeaf, depth: number): RectLeaf[] => {
	const width = leaf.maxX - leaf.minX;
	const height = leaf.maxY - leaf.minY;
	const canSplitX = width >= MIN_SEGMENT * 2;
	const canSplitY = height >= MIN_SEGMENT * 2;
	if (depth >= 4 || (depth >= 2 && Math.random() < 0.45) || (!canSplitX && !canSplitY)) {
		return [leaf];
	}
	const splitX = canSplitX && (!canSplitY || Math.random() < width / (width + height));
	if (splitX) {
		const fraction = 0.35 + Math.random() * 0.3;
		const split = Math.min(
			Math.max(Math.round(leaf.minX + width * fraction), leaf.minX + MIN_SEGMENT),
			leaf.maxX - MIN_SEGMENT,
		);
		return [
			...subdividedLeaves({ ...leaf, maxX: split }, depth + 1),
			...subdividedLeaves({ ...leaf, minX: split }, depth + 1),
		];
	}
	const fraction = 0.35 + Math.random() * 0.3;
	const split = Math.min(
		Math.max(Math.round(leaf.minY + height * fraction), leaf.minY + MIN_SEGMENT),
		leaf.maxY - MIN_SEGMENT,
	);
	return [
		...subdividedLeaves({ ...leaf, maxY: split }, depth + 1),
		...subdividedLeaves({ ...leaf, minY: split }, depth + 1),
	];
};

const leafTriangles = (texW: number, texH: number): Triangle[] => {
	const leaves = subdividedLeaves({ minX: 0, minY: 0, maxX: texW, maxY: texH }, 0);
	const triangles: Triangle[] = [];
	for (const leaf of leaves) {
		const width = leaf.maxX - leaf.minX;
		const height = leaf.maxY - leaf.minY;
		const center: GridPoint = {
			x: Math.min(
				Math.max(leaf.minX + width / 2 + (Math.random() - 0.5) * width * 0.5, leaf.minX + 3),
				leaf.maxX - 3,
			),
			y: Math.min(
				Math.max(leaf.minY + height / 2 + (Math.random() - 0.5) * height * 0.5, leaf.minY + 3),
				leaf.maxY - 3,
			),
		};
		const topLeft = { x: leaf.minX, y: leaf.minY };
		const topRight = { x: leaf.maxX, y: leaf.minY };
		const bottomRight = { x: leaf.maxX, y: leaf.maxY };
		const bottomLeft = { x: leaf.minX, y: leaf.maxY };
		triangles.push(
			[topLeft, topRight, center],
			[topRight, bottomRight, center],
			[bottomRight, bottomLeft, center],
			[bottomLeft, topLeft, center],
		);
	}
	return triangles;
};

const clampInsideHexagon = (
	relativeX: number,
	relativeY: number,
	apothem: number,
): { x: number; y: number } => {
	let scale = 1;
	const normals: Array<[number, number]> = [
		[1, 0],
		[0.5, Math.sqrt(3) / 2],
		[-0.5, Math.sqrt(3) / 2],
	];
	for (const [normalX, normalY] of normals) {
		const distance = Math.abs(relativeX * normalX + relativeY * normalY);
		if (distance > apothem) {
			scale = Math.min(scale, apothem / distance);
		}
	}
	return { x: relativeX * scale, y: relativeY * scale };
};

export function shatterSprite(
	game: Game,
	sprite: SpriteHandle,
	options: ShatterSpriteOptions = {},
): boolean {
	const engine = (game as unknown as { gameEngine?: Game['gameEngine'] }).gameEngine;
	if (!engine?.add?.sprite || !engine?.tween || !sprite) {
		return false;
	}

	const textureInfo = extractTextureFrameInfo(sprite.texture as DrawableTexture);
	if (!textureInfo) {
		return false;
	}
	const { frame, source, width: texW, height: texH } = textureInfo;
	if (texW < 8 || texH < 8 || frame.width <= 0 || frame.height <= 0) {
		return false;
	}

	const triangles = leafTriangles(texW, texH);

	const centerX = finiteNumber(sprite.x, 0);
	const centerY = finiteNumber(sprite.y, 0);
	const rotation = finiteNumber(sprite.rotation, 0);
	const scaleX = finiteNumber(sprite.scaleX ?? sprite.scale?.x, 1) || 1;
	const scaleY = finiteNumber(sprite.scaleY ?? sprite.scale?.y, 1) || 1;
	const alpha = finiteNumber(sprite.alpha, 1);
	const cos = Math.cos(rotation);
	const sin = Math.sin(rotation);
	const burstScale = Math.max(0, finiteNumber(options.burst, 1));
	const largestSide = Math.max(texW, texH);
	const apothem = Math.max(8, finiteNumber(options.scatterRadius, largestSide * 0.85));

	const group = ((game as unknown as { grid?: { creatureGroup?: GroupHandle } }).grid
		?.creatureGroup ?? sprite.parent) as GroupHandle | undefined;

	const shards: Array<{ shard: SpriteHandle; surface: CanvasSurface }> = [];
	const surfaces: CanvasSurface[] = [];

	try {
		for (let triangleIndex = 0; triangleIndex < triangles.length; triangleIndex++) {
			const triangle = triangles[triangleIndex];
			const signedArea =
				((triangle[1].x - triangle[0].x) * (triangle[2].y - triangle[0].y) -
					(triangle[2].x - triangle[0].x) * (triangle[1].y - triangle[0].y)) /
				2;
			if (Math.abs(signedArea) < 6) {
				continue;
			}

			const minX = Math.max(0, Math.floor(Math.min(...triangle.map((point) => point.x))));
			const minY = Math.max(0, Math.floor(Math.min(...triangle.map((point) => point.y))));
			const maxX = Math.min(texW, Math.ceil(Math.max(...triangle.map((point) => point.x))));
			const maxY = Math.min(texH, Math.ceil(Math.max(...triangle.map((point) => point.y))));
			const sw = maxX - minX;
			const sh = maxY - minY;
			if (sw < 2 || sh < 2) {
				continue;
			}

			const surface = createGameCanvasSurface(game, sw, sh);
			surfaces.push(surface);
			const ctx = surface.ctx;
			ctx.clearRect(0, 0, sw, sh);
			const canClip =
				typeof ctx.beginPath === 'function' &&
				typeof ctx.moveTo === 'function' &&
				typeof ctx.lineTo === 'function' &&
				typeof ctx.closePath === 'function' &&
				typeof ctx.clip === 'function';
			if (typeof ctx.save === 'function') {
				ctx.save();
			}
			if (canClip) {
				const [first, second, third] = triangle;
				ctx.beginPath();
				ctx.moveTo(first.x - minX, first.y - minY);
				ctx.lineTo(second.x - minX, second.y - minY);
				ctx.lineTo(third.x - minX, third.y - minY);
				ctx.closePath();
				ctx.clip();
			}
			ctx.drawImage(source, frame.x + minX, frame.y + minY, sw, sh, 0, 0, sw, sh);
			if (typeof ctx.restore === 'function') {
				ctx.restore();
			}
			surface.commit();

			const offsetX = (minX + sw / 2 - texW / 2) * scaleX;
			const offsetY = (minY + sh / 2 - texH / 2) * scaleY;
			const startX = centerX + offsetX * cos - offsetY * sin;
			const startY = centerY + offsetX * sin + offsetY * cos;

			const shard = engine.add.sprite(startX, startY, surface.key, undefined, group);
			shards.push({ shard, surface });
			shard.setOrigin(0.5, 0.5);
			shard.rotation = rotation;
			shard.alpha = alpha;
			if (typeof shard.setScale === 'function') {
				shard.setScale(scaleX, scaleY);
			}
			if (typeof sprite.depth === 'number' && typeof shard.setDepth === 'function') {
				shard.setDepth(sprite.depth);
			}

			const centroidX = triangle.reduce((sum, point) => sum + point.x, 0) / 3;
			const centroidY = triangle.reduce((sum, point) => sum + point.y, 0) / 3;
			const centroidOffsetX = (centroidX - texW / 2) * scaleX;
			const centroidOffsetY = (centroidY - texH / 2) * scaleY;
			const centroidScreenX = centroidOffsetX * cos - centroidOffsetY * sin;
			const centroidScreenY = centroidOffsetX * sin + centroidOffsetY * cos;
			const offsetLength = Math.hypot(centroidScreenX, centroidScreenY);
			const directionX =
				offsetLength > 0.001 ? centroidScreenX / offsetLength : Math.cos(triangleIndex * 2.399963);
			const directionY =
				offsetLength > 0.001 ? centroidScreenY / offsetLength : Math.sin(triangleIndex * 2.399963);
			const radialOut =
				burstScale * offsetLength * (0.5 + Math.random() * 0.8) +
				(offsetLength > 0.001 ? 0 : Math.random() * largestSide * 0.12);
			const desiredX =
				centroidScreenX + directionX * radialOut + (Math.random() - 0.5) * largestSide * 0.14;
			const desiredY =
				centroidScreenY +
				directionY * radialOut * 0.6 +
				4 +
				Math.random() * largestSide * 0.14 +
				(Math.random() - 0.5) * largestSide * 0.1;
			const clamped = clampInsideHexagon(desiredX, desiredY, apothem * 0.98);
			const endX = centerX + clamped.x;
			const endY = centerY + clamped.y;
			const fadeClamped = clampInsideHexagon(
				clamped.x + (Math.random() - 0.5) * largestSide * 0.14,
				clamped.y + 6 + Math.random() * largestSide * 0.16,
				apothem * 0.98,
			);
			const fadeEndX = centerX + fadeClamped.x;
			const fadeEndY = centerY + fadeClamped.y;
			const spin = (Math.random() > 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.22) * Math.PI;
			const endRotation = rotation + spin;

			const travelTween = engine
				.tween(shard)
				.to(
					{ x: endX, y: endY, rotation: endRotation },
					200 + Math.random() * 120,
					Easing.Cubic.Out,
				);
			travelTween.onComplete.add(() => {
				const fadeTween = engine.tween(shard).to(
					{
						x: fadeEndX,
						y: fadeEndY,
						alpha: 0,
						rotation: endRotation + spin * 0.15,
					},
					110 + Math.random() * 90,
					Easing.Quadratic.In,
				);
				fadeTween.onComplete.add(() => {
					shard.destroy();
					surface.destroy();
				});
				fadeTween.start();
			});
			travelTween.start();
		}
	} catch {
		const destroyQuietly = (destroy: () => void) => {
			try {
				destroy();
			} catch {
				return;
			}
		};
		for (const { shard } of shards) {
			destroyQuietly(() => engine.removeTweensFrom?.(shard));
			destroyQuietly(() => shard.destroy());
		}
		for (const surface of surfaces) {
			destroyQuietly(() => surface.destroy());
		}
		return false;
	}

	return shards.length > 0;
}
