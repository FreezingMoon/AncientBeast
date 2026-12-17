import type { Creature } from '../creature';
import type { TweenHandle } from '../engine/types';
import type Game from '../game';
import { createGameCanvasSurface, type CanvasSurface } from '../display/canvas-surface';
import { Easing } from '../utility/easing';
import { getFrameSize } from '../display/texture';
import { HEX_HEIGHT_PX, HEX_WIDTH_PX } from '../utility/const';
import { electroShockerLook } from './lightning/look';
import {
	drawDisruptorRipple,
	disruptorFlicker,
	disruptorScanRow,
	disruptorScanStrip,
	disruptorScanVisibility,
} from './disruptor-look';
import { createDesaturatedCardboard } from './cardboard-scan';
import {
	boostGodletBeamColor,
	drawGodletBeam,
	drawGodletScanLine,
	getGodletBeamSource,
	GODLET_BEAM_FRAGMENT_SOURCE,
} from './godlet-beam';

export { findAlphaBoundsByRow } from './cardboard-scan';

const DISRUPTOR_SCAN_MS = 1400;
const DAMAGE_HINT_DISPLAY_MS = 1100;
const COLOR_RESTORE_MS = 2400;
const COLOR_RESTORE_TOTAL_MS = DAMAGE_HINT_DISPLAY_MS + COLOR_RESTORE_MS;
const DISINTEGRATION_TILE_WIDTH = 5;
const DISINTEGRATION_TILE_HEIGHT = 6;
const DISINTEGRATION_PARTICLE_SIZE = 8;

const activeColorRecoveries = new WeakMap<Creature, () => void>();

export function cancelDisruptorColorRecovery(creature: Creature): void {
	activeColorRecoveries.get(creature)?.();
}

/**
 * Sweep the Dark Priest's beam over a target cardboard or Plasma Field, then run the impact.
 * The tinted copy is cropped from top to bottom so the original art remains
 * visible until the scan reaches it.
 */
export function spawnDisruptorBeam(
	game: Game,
	caster: Creature,
	target: Creature,
	disintegrate: boolean,
	onComplete: () => void,
): void {
	cancelDisruptorColorRecovery(target);
	const engine = game.gameEngine;
	const sourceSprite = caster.sprite;
	const shielded = target.isDarkPriest?.() && target.hasCreaturePlayerGotPlasma?.();
	if (shielded) target.displayPlasmaShield();
	const plasmaField = shielded ? target.plasmaField : null;
	const scanningPlasmaField = plasmaField !== null;
	const targetSprite = plasmaField?.sprite ?? target.sprite;
	const targetGroup = target.grp;
	const boardGroup = game.grid?.creatureGroup;

	if (
		!engine ||
		!sourceSprite ||
		!targetSprite ||
		!targetGroup ||
		!boardGroup ||
		(!scanningPlasmaField && typeof targetSprite.setCrop !== 'function') ||
		!engine.add.graphics
	) {
		onComplete();
		return;
	}
	const releasePlasmaField = plasmaField?.retainVisibility();
	const useShader = typeof engine.add.shader === 'function' && engine.supportsShaders === true;

	const source = getGodletBeamSource(caster, target);
	const beamColor = electroShockerLook({ playerColor: caster.player.color }).blueColor;

	const { width, height } = getFrameSize(targetSprite);
	const targetScaleX = targetSprite.scaleX ?? 1;
	const targetScaleY = targetSprite.scaleY ?? 1;
	const displayWidth = width * Math.abs(targetScaleX);
	const displayHeight = height * Math.abs(targetScaleY);
	const targetLeft = targetGroup.x + targetSprite.x - displayWidth / 2;
	const targetTop =
		targetGroup.y + targetSprite.y - displayHeight * (scanningPlasmaField ? 0.5 : 1);
	const shaderBounds = {
		left: Math.min(source.x, targetLeft),
		top: Math.min(source.y, targetTop),
		right: Math.max(source.x, targetLeft + displayWidth),
		bottom: Math.max(source.y, targetTop + displayHeight),
	};
	const shaderWidth = Math.max(1, shaderBounds.right - shaderBounds.left);
	const shaderHeight = Math.max(1, shaderBounds.bottom - shaderBounds.top);
	const color = (value: number) => boostGodletBeamColor(value);
	const animateDisintegration = disintegrate && !scanningPlasmaField;
	if (animateDisintegration && target.name === 'Infernal') {
		game.animations?.disposeInfernalCardboardEffect(target);
	}
	const cardboardEffect = scanningPlasmaField
		? null
		: createDesaturatedCardboard(game, targetSprite, width, height);
	const rippleSurface = cardboardEffect ? createGameCanvasSurface(game, width, height) : null;
	const scanSurface = cardboardEffect ? createGameCanvasSurface(game, width, height) : null;
	let particleSurface: CanvasSurface | null = null;
	let activeParticleCount = 0;
	let particleSpawningFinished = false;
	let previousRippleBounds: { top: number; bottom: number } | null = null;
	let previousScanBounds: { top: number; bottom: number } | null = null;
	let disintegratedToRow = 0;
	const colorCardboard =
		animateDisintegration && cardboardEffect
			? engine.add.sprite(
					targetSprite.x,
					targetSprite.y,
					cardboardEffect.colorSurface.key,
					undefined,
					targetGroup,
			  )
			: null;
	colorCardboard?.setOrigin(0.5, 1);
	colorCardboard?.setScale(targetScaleX, targetScaleY);
	if (colorCardboard) targetSprite.alpha = 0;
	const overlay = scanningPlasmaField
		? null
		: engine.add.sprite(
				targetSprite.x,
				targetSprite.y,
				cardboardEffect?.surface.key ?? targetSprite.key,
				undefined,
				targetGroup,
		  );
	overlay?.setOrigin(0.5, 1);
	overlay?.setScale(targetScaleX, targetScaleY);
	if (!cardboardEffect && overlay) {
		overlay.setTint(0x929b9b);
	}
	if (overlay) {
		overlay.alpha = animateDisintegration ? 1 : 0.88;
		overlay.setCrop(0, 0, width, 1);
	}
	const rippleSprite = rippleSurface
		? engine.add.sprite(targetSprite.x, targetSprite.y, rippleSurface.key, undefined, targetGroup)
		: null;
	rippleSprite?.setOrigin(0.5, 1);
	rippleSprite?.setScale(targetScaleX, targetScaleY);
	if (rippleSprite) rippleSprite.alpha = 0.9;
	const scanSurfaceSprite = scanSurface
		? engine.add.sprite(targetSprite.x, targetSprite.y, scanSurface.key, undefined, targetGroup)
		: null;
	scanSurfaceSprite?.setOrigin(0.5, 1);
	scanSurfaceSprite?.setScale(targetScaleX, targetScaleY);

	const shaderBeam = useShader
		? engine.add.shader(
				{
					name: `ABDisruptorBeam-${caster.id}-${target.id}`,
					fragmentSource: GODLET_BEAM_FRAGMENT_SOURCE,
					initialUniforms: {
						uSource: [0, 0],
						uLeft: [0, 0],
						uRight: [0, 0],
						uSize: [shaderWidth, shaderHeight],
						uColor: color(beamColor),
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
	const scanLine = engine.add.graphics(0, 0, targetGroup);
	const progress = { value: 0 };
	let finished = false;
	let beamRemoved = false;
	let scanLineRemoved = false;
	let cleaned = false;
	let recoveryTween: TweenHandle | null = null;

	const removeBeam = () => {
		if (beamRemoved) return;
		beamRemoved = true;
		beam.destroy();
	};

	const removeScanLine = () => {
		if (scanLineRemoved) return;
		scanLineRemoved = true;
		scanLine.destroy();
	};

	const cleanup = () => {
		if (cleaned) return;
		cleaned = true;
		removeBeam();
		removeScanLine();
		recoveryTween?.stop();
		overlay?.destroy();
		plasmaField?.setScanProgress(null);
		releasePlasmaField?.();
		rippleSprite?.destroy();
		scanSurfaceSprite?.destroy();
		colorCardboard?.destroy();
		rippleSurface?.destroy();
		scanSurface?.destroy();
		cardboardEffect?.surface.destroy();
		cardboardEffect?.colorSurface.destroy();
		cardboardEffect?.invertedSurface.destroy();
		if (activeColorRecoveries.get(target) === cleanup) {
			activeColorRecoveries.delete(target);
		}
	};

	const releaseParticleSurface = () => {
		if (particleSpawningFinished && activeParticleCount === 0) {
			particleSurface?.destroy();
			particleSurface = null;
		}
	};

	const getParticleSurface = () => {
		if (particleSurface) return particleSurface;
		particleSurface = createGameCanvasSurface(
			game,
			DISINTEGRATION_PARTICLE_SIZE,
			DISINTEGRATION_PARTICLE_SIZE,
		);
		const center = DISINTEGRATION_PARTICLE_SIZE / 2;
		particleSurface.ctx.beginPath();
		particleSurface.ctx.arc(center, center, center, 0, Math.PI * 2);
		particleSurface.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
		particleSurface.ctx.fill();
		particleSurface.commit();
		return particleSurface;
	};

	const spawnDisintegrationTiles = (throughRow: number) => {
		if (!cardboardEffect) return;

		while (
			disintegratedToRow < throughRow &&
			(throughRow - disintegratedToRow >= DISINTEGRATION_TILE_HEIGHT || throughRow === height)
		) {
			const tileY = disintegratedToRow;
			const tileHeight = Math.min(DISINTEGRATION_TILE_HEIGHT, throughRow - tileY);
			disintegratedToRow += tileHeight;

			for (let tileX = 0; tileX < width; tileX += DISINTEGRATION_TILE_WIDTH) {
				const tileWidth = Math.min(DISINTEGRATION_TILE_WIDTH, width - tileX);
				const pixels = cardboardEffect.grayscalePixels;
				const radius = 2 + Math.random() * 1.6;
				let luminance = 0;
				let visiblePixels = 0;
				for (let y = tileY; y < tileY + tileHeight; y++) {
					for (let x = tileX; x < tileX + tileWidth; x++) {
						const pixel = (y * width + x) * 4;
						if (pixels[pixel + 3] <= 16) continue;
						luminance += pixels[pixel];
						visiblePixels++;
					}
				}
				if (visiblePixels === 0) continue;
				const shade = Math.max(
					60,
					Math.min(
						220,
						Math.round(luminance / visiblePixels) + Math.round((Math.random() - 0.5) * 48),
					),
				);
				const sharedParticleSurface = getParticleSurface();
				cardboardEffect.surface.ctx.clearRect(tileX, tileY, tileWidth, tileHeight);
				cardboardEffect.colorSurface.ctx.clearRect(tileX, tileY, tileWidth, tileHeight);

				const displayedX = targetScaleX < 0 ? width - tileX - tileWidth / 2 : tileX + tileWidth / 2;
				const x = targetLeft + displayedX * Math.abs(targetScaleX);
				const y = targetTop + (tileY + tileHeight / 2) * Math.abs(targetScaleY);
				const particle = engine.add.sprite(x, y, sharedParticleSurface.key, undefined, boardGroup);
				particle.setOrigin(0.5, 0.5);
				const particleScale = 0.7 + Math.random() * 0.7;
				const particleRadiusScale = (radius / (DISINTEGRATION_PARTICLE_SIZE / 2)) * particleScale;
				particle.setScale(particleRadiusScale, particleRadiusScale);
				particle.alpha = 0.85 + Math.random() * 0.15;
				particle.tint = shade * 0x010101;
				particle.angle = -12 + Math.random() * 24;
				activeParticleCount++;

				const baseX = targetGroup.x + targetSprite.x;
				const baseY = targetGroup.y + targetSprite.y;
				const landingAngle = Math.random() * Math.PI * 2;
				const landingRadius = Math.sqrt(Math.random());
				const horizontalRadius = target.size * HEX_WIDTH_PX * 0.48;
				const verticalRadius = HEX_HEIGHT_PX * 0.4;
				const groundX = baseX + Math.cos(landingAngle) * landingRadius * horizontalRadius;
				const groundY = Math.max(
					y,
					baseY - verticalRadius + Math.sin(landingAngle) * landingRadius * verticalRadius,
				);
				const fallDistance = Math.max(0, groundY - y);
				const duration = 420 + fallDistance * 1.8 + Math.random() * 180;
				engine
					.tween(particle)
					.to(
						{
							x: groundX,
							y: groundY,
							angle: particle.angle + (Math.random() - 0.5) * 90,
						},
						duration,
						Easing.Cubic.In,
						true,
					)
					.onComplete.add(() => {
						engine
							.tween(particle)
							.to({ alpha: 0 }, 700, Easing.Linear.None, true, 350)
							.onComplete.add(() => {
								particle.destroy();
								activeParticleCount--;
								releaseParticleSurface();
							});
					});
			}
		}
		cardboardEffect.surface.commit();
		cardboardEffect.colorSurface.commit();
	};

	const finish = () => {
		if (finished) return;
		finished = true;
		particleSpawningFinished = true;
		releaseParticleSurface();
		cleanup();
		onComplete();
	};

	const finishScan = () => {
		if (animateDisintegration) {
			spawnDisintegrationTiles(height);
			finish();
			return;
		}
		removeBeam();
		removeScanLine();
		if (rippleSprite) rippleSprite.alpha = 0;
		if (finished) return;
		finished = true;
		if (!overlay) {
			cleanup();
			onComplete();
			return;
		}
		onComplete();
		const fade = { value: 0 };
		recoveryTween = engine.tween(fade).to({ value: 1 }, COLOR_RESTORE_TOTAL_MS, Easing.Linear.None);
		activeColorRecoveries.set(target, cleanup);
		recoveryTween.onUpdateCallback(() => {
			overlay.x = targetSprite.x;
			overlay.y = targetSprite.y;
			overlay.angle = targetSprite.angle;
			overlay.setScale(targetSprite.scaleX ?? targetScaleX, targetSprite.scaleY ?? targetScaleY);
			const restoreProgress = Math.max(
				0,
				Math.min(
					1,
					(fade.value * COLOR_RESTORE_TOTAL_MS - DAMAGE_HINT_DISPLAY_MS) / COLOR_RESTORE_MS,
				),
			);
			overlay.alpha = 0.88 * (1 - restoreProgress);
		});
		recoveryTween.onComplete.add(cleanup);
		recoveryTween.start();
	};

	const draw = () => {
		const scanRow = disruptorScanRow(progress.value, height);
		const clippedScanRow = Math.max(0, Math.min(height, scanRow));
		const row = Math.max(0, Math.min(height - 1, Math.floor(clippedScanRow)));
		const bounds = cardboardEffect?.alphaRows[row];
		const sourceLeft = bounds?.left ?? (cardboardEffect ? width / 2 : 0);
		const sourceRight = bounds?.right ?? (cardboardEffect ? width / 2 : width - 1);
		const leftPixel = targetScaleX < 0 ? width - 1 - sourceRight : sourceLeft;
		const rightPixel = targetScaleX < 0 ? width - 1 - sourceLeft : sourceRight;
		const fieldScan = plasmaField?.getScanLine(progress.value);
		plasmaField?.setScanProgress(progress.value, engine.time.now / 1000);
		const scanY = fieldScan
			? targetGroup.y + fieldScan.y
			: targetTop + displayHeight * (scanRow / Math.max(height, 1));
		const leftX = fieldScan
			? targetGroup.x + fieldScan.left
			: targetLeft + leftPixel * Math.abs(targetScaleX);
		const rightX = fieldScan
			? targetGroup.x + fieldScan.right
			: targetLeft + (rightPixel + 1) * Math.abs(targetScaleX);
		overlay?.setCrop(0, 0, width, clippedScanRow);
		if (animateDisintegration) {
			spawnDisintegrationTiles(Math.min(height, Math.floor(clippedScanRow)));
		}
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
		const now = engine.time.now / 1000;
		const visibility = disruptorScanVisibility(scanRow, height);
		const flicker = disruptorFlicker(now) * visibility;
		if (cardboardEffect && scanSurface && scanSurfaceSprite) {
			const context = scanSurface.ctx;
			const strip = disruptorScanStrip(scanRow, height, now);
			const sourceTop = strip.top;
			const sourceBottom = strip.bottom;
			const stripHeight = sourceBottom - sourceTop;
			const clearTop = previousScanBounds ? Math.min(previousScanBounds.top, sourceTop) : sourceTop;
			const clearBottom = previousScanBounds
				? Math.max(previousScanBounds.bottom, sourceBottom)
				: sourceBottom;
			context.clearRect(0, clearTop, width, clearBottom - clearTop);
			previousScanBounds = stripHeight > 0 ? { top: sourceTop, bottom: sourceBottom } : null;
			if (stripHeight > 0) {
				context.globalAlpha = strip.alpha;
				context.drawImage(
					cardboardEffect.invertedSurface.canvas,
					0,
					sourceTop,
					width,
					stripHeight,
					0,
					sourceTop,
					width,
					stripHeight,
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
			const now = engine.time.now;
			shaderBeam.setUniform('uSource', toShaderPoint(source.x, source.y));
			shaderBeam.setUniform('uLeft', toShaderPoint(leftX, scanY));
			shaderBeam.setUniform('uRight', toShaderPoint(rightX, scanY));
			shaderBeam.setUniform('uTime', now / 1000);
			shaderBeam.setUniform('uAlpha', flicker);
		} else {
			drawGodletBeam(beam, source, leftX, rightX, scanY, beamColor, now, flicker);
		}

		const scanLineY = scanY - targetGroup.y;
		const scanLineLeft = leftX - targetGroup.x;
		const scanLineRight = rightX - targetGroup.x;
		drawGodletScanLine(scanLine, scanLineLeft, scanLineRight, scanLineY, beamColor, now, flicker);
	};

	const tween = engine.tween(progress).to({ value: 1 }, DISRUPTOR_SCAN_MS, Easing.Linear.None);
	tween.onUpdateCallback(draw);
	tween.onComplete.add(finishScan);
	draw();
	tween.start();
}
