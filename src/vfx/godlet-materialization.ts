import type { Creature } from '../creature';
import type { SpriteHandle, TweenHandle } from '../engine/types';
import type Game from '../game';
import { createGameCanvasSurface } from '../display/canvas-surface';
import { getDepthAtBand } from '../display/layer';
import { getFrameSize } from '../display/texture';
import { Easing } from '../utility/easing';
import { GHOST_PREVIEW_ALPHA } from '../utility/const';
import { createDesaturatedCardboard } from './cardboard-scan';
import {
	disruptorFlicker,
	disruptorScanRow,
	disruptorScanStrip,
	disruptorScanVisibility,
	drawDisruptorRipple,
} from './disruptor-look';
import {
	boostGodletBeamColor,
	drawGodletBeam,
	drawGodletScanLine,
	getGodletBeamSource,
	GODLET_BEAM_FRAGMENT_SOURCE,
} from './godlet-beam';
import { electroShockerLook } from './lightning/look';

const MATERIALIZATION_BASE_MS = 1200;
const MATERIALIZATION_PER_HEX_MS = 200;
const COLOR_RESTORE_MS = 2200;
const DESATURATED_FALLBACK_TINT = 0x929b9b;

const activeMaterializations = new WeakMap<Creature, () => void>();

export function getGodletMaterializationScanMs(size: number): number {
	return MATERIALIZATION_BASE_MS + MATERIALIZATION_PER_HEX_MS * size;
}

export function cancelGodletMaterialization(creature: Creature): void {
	activeMaterializations.get(creature)?.();
}

type MaterializePreview = SpriteHandle & {
	_previewPos?: { x: number; y: number };
};

/**
 * Print a summoned cardboard from bottom to top with the Dark Priest's Godlet.
 *
 * The original cardboard stays visible as a faint ghost while a desaturated
 * copy is cropped upward under the beam. Once the scan reaches the top, the
 * original becomes fully visible beneath the grayscale copy and that copy fades
 * away to restore the unit's saturation.
 */
export function spawnGodletMaterialization(
	game: Game,
	caster: Creature,
	target: Creature,
	onComplete: () => void,
): void {
	cancelGodletMaterialization(target);
	const engine = game.gameEngine;
	const sourceSprite = caster.sprite;
	const targetSprite = target.sprite;
	const targetGroup = target.grp;
	const boardGroup = game.grid?.creatureGroup;
	const preview = game.grid?.materialize_overlay as MaterializePreview | null | undefined;

	const showImmediately = () => {
		if (preview) {
			if (engine && typeof engine.removeTweensFrom === 'function') {
				engine.removeTweensFrom(preview);
			}
			preview.alpha = 0;
		}
		if (targetGroup && engine && typeof engine.removeTweensFrom === 'function') {
			engine.removeTweensFrom(targetGroup);
		}
		if (targetGroup) targetGroup.alpha = 1;
		if (targetSprite) targetSprite.alpha = 1;
		onComplete();
	};

	if (
		!engine ||
		!sourceSprite ||
		!targetSprite ||
		!targetGroup ||
		!boardGroup ||
		typeof engine.add?.sprite !== 'function' ||
		typeof engine.add?.graphics !== 'function'
	) {
		showImmediately();
		return;
	}

	const { width, height } = getFrameSize(targetSprite);
	if (!(width > 0) || !(height > 0)) {
		showImmediately();
		return;
	}

	if (typeof engine.removeTweensFrom === 'function') {
		engine.removeTweensFrom(targetGroup);
		if (preview) engine.removeTweensFrom(preview);
	}
	targetGroup.alpha = 1;
	targetSprite.alpha = GHOST_PREVIEW_ALPHA;
	if (preview) preview.alpha = 0;

	const source = getGodletBeamSource(caster, target);
	const beamColor = electroShockerLook({ playerColor: caster.player.color }).blueColor;
	const targetScaleX = targetSprite.scaleX ?? 1;
	const targetScaleY = targetSprite.scaleY ?? 1;
	const displayWidth = width * Math.abs(targetScaleX);
	const displayHeight = height * Math.abs(targetScaleY);
	const targetLeft = targetGroup.x + targetSprite.x - displayWidth / 2;
	const targetTop = targetGroup.y + targetSprite.y - displayHeight;
	const targetBottom = targetTop + displayHeight;
	const shaderBounds = {
		left: Math.min(source.x, targetLeft),
		top: Math.min(source.y, targetTop),
		right: Math.max(source.x, targetLeft + displayWidth),
		bottom: Math.max(source.y, targetBottom),
	};
	const shaderWidth = Math.max(1, shaderBounds.right - shaderBounds.left);
	const shaderHeight = Math.max(1, shaderBounds.bottom - shaderBounds.top);
	const cardboardEffect = createDesaturatedCardboard(game, targetSprite, width, height);
	const rippleSurface = cardboardEffect ? createGameCanvasSurface(game, width, height) : null;
	const scanSurface = cardboardEffect ? createGameCanvasSurface(game, width, height) : null;
	const overlay = engine.add.sprite(
		targetSprite.x,
		targetSprite.y,
		cardboardEffect?.surface.key ?? targetSprite.key,
		undefined,
		targetGroup,
	);
	overlay.setOrigin(0.5, 1);
	overlay.setScale(targetScaleX, targetScaleY);
	overlay.alpha = 1;
	if (!cardboardEffect) {
		overlay.setTint(DESATURATED_FALLBACK_TINT);
	}
	overlay.setDepth?.(1);
	overlay.setCrop(0, height, width, 0);

	const rippleSprite = rippleSurface
		? engine.add.sprite(targetSprite.x, targetSprite.y, rippleSurface.key, undefined, targetGroup)
		: null;
	rippleSprite?.setOrigin(0.5, 1);
	rippleSprite?.setScale(targetScaleX, targetScaleY);
	if (rippleSprite) {
		rippleSprite.alpha = 0.9;
		rippleSprite.setDepth?.(2);
	}

	const scanSurfaceSprite = scanSurface
		? engine.add.sprite(targetSprite.x, targetSprite.y, scanSurface.key, undefined, targetGroup)
		: null;
	scanSurfaceSprite?.setOrigin(0.5, 1);
	scanSurfaceSprite?.setScale(targetScaleX, targetScaleY);
	scanSurfaceSprite?.setDepth?.(3);

	const useShader = typeof engine.add.shader === 'function' && engine.supportsShaders === true;
	const shaderBeam = useShader
		? engine.add.shader(
				{
					name: `ABGodletMaterialization-${caster.id}-${target.id}`,
					fragmentSource: GODLET_BEAM_FRAGMENT_SOURCE,
					initialUniforms: {
						uSource: [0, 0],
						uLeft: [0, 0],
						uRight: [0, 0],
						uSize: [shaderWidth, shaderHeight],
						uColor: boostGodletBeamColor(beamColor),
						uTime: 0,
						uAlpha: 1,
					},
				},
				shaderBounds.left + shaderWidth / 2,
				shaderBounds.top + shaderHeight / 2,
				shaderWidth,
				shaderHeight,
				boardGroup,
		  )
		: null;
	shaderBeam?.setOrigin(0.5, 0.5);
	const beam = shaderBeam ?? engine.add.graphics(0, 0, boardGroup);
	beam.setDepth?.(getDepthAtBand(Math.max(caster.y, target.y), 'EFFECT_OVER_UNITS'));
	const scanLine = engine.add.graphics(0, 0, targetGroup);
	scanLine.setDepth?.(4);

	const progress = { value: 0 };
	let scanTween: TweenHandle | null = null;
	let recoveryTween: TweenHandle | null = null;
	let completedScan = false;
	let completed = false;
	let cleaned = false;
	let transientRemoved = false;
	let previousRippleBounds: { top: number; bottom: number } | null = null;
	let previousScanBounds: { top: number; bottom: number } | null = null;

	const removeTransientObjects = () => {
		if (transientRemoved) return;
		transientRemoved = true;
		beam.destroy();
		scanLine.destroy();
		rippleSprite?.destroy();
		scanSurfaceSprite?.destroy();
	};

	const cleanup = () => {
		if (cleaned) return;
		cleaned = true;
		scanTween?.stop();
		recoveryTween?.stop();
		removeTransientObjects();
		overlay.destroy();
		rippleSurface?.destroy();
		scanSurface?.destroy();
		cardboardEffect?.surface.destroy();
		cardboardEffect?.colorSurface.destroy();
		cardboardEffect?.invertedSurface.destroy();
		if (activeMaterializations.get(target) === cancel) {
			activeMaterializations.delete(target);
		}
	};

	const complete = () => {
		if (completed) return;
		completed = true;
		onComplete();
	};

	const cancel = () => {
		if (cleaned) return;
		targetGroup.alpha = 1;
		targetSprite.alpha = 1;
		removeTransientObjects();
		complete();
		cleanup();
	};

	const finishScan = () => {
		if (completedScan) return;
		completedScan = true;
		overlay.setCrop();
		targetSprite.alpha = 1;
		removeTransientObjects();
		complete();

		const fade = { value: 0 };
		recoveryTween = engine.tween(fade).to({ value: 1 }, COLOR_RESTORE_MS, Easing.Linear.None);
		recoveryTween.onUpdateCallback(() => {
			overlay.x = targetSprite.x;
			overlay.y = targetSprite.y;
			overlay.angle = targetSprite.angle;
			overlay.setScale(targetSprite.scaleX ?? targetScaleX, targetSprite.scaleY ?? targetScaleY);
			overlay.alpha = 1 - fade.value;
		});
		recoveryTween.onComplete.add(cleanup);
		recoveryTween.start();
	};

	const draw = () => {
		const clampedProgress = Math.max(0, Math.min(1, progress.value));
		const scanRow = disruptorScanRow(clampedProgress, height, true);
		const revealY = Math.max(0, Math.min(height, scanRow));
		const revealHeight = height - revealY;
		overlay.setCrop(0, revealY, width, revealHeight);

		const row = Math.max(0, Math.min(height - 1, Math.floor(revealY)));
		const bounds = cardboardEffect?.alphaRows[row];
		const sourceLeft = bounds?.left ?? (cardboardEffect ? width / 2 : 0);
		const sourceRight = bounds?.right ?? (cardboardEffect ? width / 2 : width - 1);
		const leftPixel = targetScaleX < 0 ? width - 1 - sourceRight : sourceLeft;
		const rightPixel = targetScaleX < 0 ? width - 1 - sourceLeft : sourceRight;
		const scanY = targetTop + displayHeight * (scanRow / Math.max(height, 1));
		const leftX = targetLeft + leftPixel * Math.abs(targetScaleX);
		const rightX = targetLeft + (rightPixel + 1) * Math.abs(targetScaleX);

		if (cardboardEffect && rippleSurface) {
			previousRippleBounds = drawDisruptorRipple(
				rippleSurface.ctx,
				cardboardEffect.colorSurface.canvas,
				width,
				height,
				scanRow,
				engine.time.now / 1000,
				previousRippleBounds,
			);
			rippleSurface.commit();
		}

		const nowSeconds = engine.time.now / 1000;
		const visibility = disruptorScanVisibility(scanRow, height);
		const flicker = disruptorFlicker(nowSeconds) * visibility;
		if (cardboardEffect && scanSurface && scanSurfaceSprite) {
			const context = scanSurface.ctx;
			const strip = disruptorScanStrip(scanRow, height, nowSeconds);
			const clearTop = previousScanBounds ? Math.min(previousScanBounds.top, strip.top) : strip.top;
			const clearBottom = previousScanBounds
				? Math.max(previousScanBounds.bottom, strip.bottom)
				: strip.bottom;
			context.clearRect(0, clearTop, width, clearBottom - clearTop);
			previousScanBounds =
				strip.bottom > strip.top ? { top: strip.top, bottom: strip.bottom } : null;
			if (strip.bottom > strip.top) {
				context.globalAlpha = strip.alpha;
				context.drawImage(
					cardboardEffect.invertedSurface.canvas,
					0,
					strip.top,
					width,
					strip.bottom - strip.top,
					0,
					strip.top,
					width,
					strip.bottom - strip.top,
				);
				context.globalAlpha = 1;
			}
			scanSurface.commit();
			scanSurfaceSprite.alpha = 1;
		}
		if (rippleSprite) {
			rippleSprite.alpha = 0.9 * visibility;
		}

		if (shaderBeam) {
			const toShaderPoint = (x: number, y: number) => [
				(x - shaderBounds.left) / shaderWidth,
				(y - shaderBounds.top) / shaderHeight,
			];
			shaderBeam.setUniform('uSource', toShaderPoint(source.x, source.y));
			shaderBeam.setUniform('uLeft', toShaderPoint(leftX, scanY));
			shaderBeam.setUniform('uRight', toShaderPoint(rightX, scanY));
			shaderBeam.setUniform('uTime', nowSeconds);
			shaderBeam.setUniform('uAlpha', flicker);
		} else {
			drawGodletBeam(beam, source, leftX, rightX, scanY, beamColor, nowSeconds, flicker);
		}
		drawGodletScanLine(
			scanLine,
			leftX - targetGroup.x,
			rightX - targetGroup.x,
			scanY - targetGroup.y,
			beamColor,
			nowSeconds,
			flicker,
		);
	};

	activeMaterializations.set(target, cancel);
	scanTween = engine
		.tween(progress)
		.to({ value: 1 }, getGodletMaterializationScanMs(target.size), Easing.Linear.None);
	scanTween.onUpdateCallback(draw);
	scanTween.onComplete.add(finishScan);
	draw();
	scanTween.start();
}
