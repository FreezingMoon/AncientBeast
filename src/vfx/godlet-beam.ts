import type { Creature } from '../creature';
import type { SpriteHandle } from '../engine/types';
import { getFrameSize } from '../display/texture';

export const GODLET_BEAM_FRAGMENT_SOURCE = `
precision highp float;

uniform vec2 uSource;
uniform vec2 uLeft;
uniform vec2 uRight;
uniform vec2 uSize;
uniform vec3 uColor;
uniform float uTime;
uniform float uAlpha;

varying vec2 outTexCoord;

void main(void) {
    vec2 p = vec2(outTexCoord.x, 1.0 - outTexCoord.y);
    vec2 a = uSource;
    vec2 b = uLeft;
    vec2 c = uRight;
    float area = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (abs(area) < 0.00001) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float wa = ((b.y - c.y) * (p.x - c.x) + (c.x - b.x) * (p.y - c.y)) / area;
    float wb = ((c.y - a.y) * (p.x - c.x) + (a.x - c.x) * (p.y - c.y)) / area;
    float wc = 1.0 - wa - wb;
    float edge = min(wa, min(wb, wc));
    float mask = smoothstep(-0.006, 0.018, edge);
    if (mask <= 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float distanceFromSource = wb + wc;
    float across = wb / max(0.0001, distanceFromSource);
    float broadWave = sin(distanceFromSource * 48.0 - uTime * 11.0 + sin(across * 18.0 + uTime * 2.4) * 1.8);
    float fineWave = sin(distanceFromSource * 128.0 + across * 28.0 - uTime * 7.0);
    float filaments = smoothstep(0.12, 0.8, 0.5 + 0.34 * broadWave + 0.23 * fineWave);
    float core = pow(max(0.0, 1.0 - distanceFromSource), 1.6);
    float edgeGlow = smoothstep(0.015, 0.12, edge);
    vec2 basePixels = (c - b) * uSize;
    float baseLength = max(length(basePixels), 0.001);
    float triangleHeight = abs(area) * uSize.x * uSize.y / baseLength;
    float edgeDistance = wa * triangleHeight;
    float scanOffset = 7.0 + sin(across * 24.0 - uTime * 5.5) * 3.0 + sin(across * 51.0 + uTime * 3.4) * 1.5;
    float scanBand = 1.0 - smoothstep(5.0, 13.0, abs(edgeDistance - scanOffset));
    float scanHalo = 1.0 - smoothstep(8.0, 22.0, abs(edgeDistance - scanOffset));
    float waveAlpha =
        0.02 + filaments * 0.18 + edgeGlow * 0.02 + core * 0.05 + scanHalo * 0.05 + scanBand * 0.2;
    float alpha = mask * uAlpha * waveAlpha;
    gl_FragColor = vec4(uColor * alpha, alpha);
}
`;

export function getGodletBeamSource(caster: Creature, target: Creature): { x: number; y: number } {
	const sourceSprite = caster.sprite;
	const casterFrame = getFrameSize(sourceSprite);
	const isClone = String(sourceSprite?.key ?? '')
		.toLowerCase()
		.includes('clone');
	const emitterX = (isClone ? 99 : 106) - casterFrame.width / 2;
	const emitterY = (isClone ? 99 : 106) - casterFrame.height;
	const rowOffset =
		caster.y % 2 === 0 ? (target.y % 2 === 1 ? 0.5 : 0) : target.y % 2 === 0 ? -0.5 : 0;
	const targetColumn = target.x + rowOffset;
	const facesLeft = caster.y % 2 === 0 ? targetColumn <= caster.x : targetColumn < caster.x;
	const facing = facesLeft ? -1 : 1;
	return {
		x: caster.grp.x + sourceSprite.x + emitterX * facing,
		y: caster.grp.y + sourceSprite.y + emitterY,
	};
}

export function boostGodletBeamColor(value: number, amount = 1.25): [number, number, number] {
	const channels: [number, number, number] = [
		(value >> 16) & 0xff,
		(value >> 8) & 0xff,
		value & 0xff,
	];
	const maximum = Math.max(...channels);
	const boost = (channel: number) =>
		Math.round(Math.max(0, Math.min(255, maximum + (channel - maximum) * amount))) / 255;
	return [boost(channels[0]), boost(channels[1]), boost(channels[2])];
}

export function drawGodletBeam(
	graphics: SpriteHandle,
	source: { x: number; y: number },
	leftX: number,
	rightX: number,
	scanY: number,
	beamColor: number,
	timeSeconds: number,
	flicker: number,
): void {
	graphics.clear();
	graphics.beginFill(beamColor, 0.15 * flicker);
	graphics.moveTo(source.x, source.y);
	graphics.lineTo(leftX, scanY);
	const edgeWidth = rightX - leftX;
	const segments = 24;
	for (let segment = 0; segment <= segments; segment++) {
		const across = segment / segments;
		const wave =
			Math.sin(across * 24 - timeSeconds * 5.5) * 1.8 +
			Math.sin(across * 51 + timeSeconds * 3.4) * 0.9;
		graphics.lineTo(leftX + edgeWidth * across, scanY + wave);
	}
	graphics.lineTo(source.x, source.y);
	graphics.endFill();
	drawGodletBeamEdge(graphics, leftX, scanY, edgeWidth, 12, beamColor, 0.06 * flicker, timeSeconds);
	drawGodletBeamEdge(graphics, leftX, scanY, edgeWidth, 4, beamColor, 0.28 * flicker, timeSeconds);
	drawGodletBeamEdge(graphics, leftX, scanY, edgeWidth, 1, beamColor, 0.42 * flicker, timeSeconds);
}

function drawGodletBeamEdge(
	graphics: SpriteHandle,
	leftX: number,
	scanY: number,
	edgeWidth: number,
	lineWidth: number,
	beamColor: number,
	alpha: number,
	timeSeconds: number,
): void {
	graphics.lineStyle(lineWidth, beamColor, alpha);
	graphics.moveTo(leftX, scanY);
	const segments = 24;
	for (let segment = 0; segment <= segments; segment++) {
		const across = segment / segments;
		const wave =
			Math.sin(across * 24 - timeSeconds * 5.5) * 1.8 +
			Math.sin(across * 51 + timeSeconds * 3.4) * 0.9;
		graphics.lineTo(leftX + edgeWidth * across, scanY + wave);
	}
	graphics.strokePath();
}

export function drawGodletScanLine(
	graphics: SpriteHandle,
	leftX: number,
	rightX: number,
	scanY: number,
	beamColor: number,
	timeSeconds: number,
	flicker: number,
): void {
	graphics.clear();
	const scanLineWidth = rightX - leftX;
	const drawScanLine = () => {
		graphics.moveTo(leftX, scanY);
		for (let segment = 1; segment <= 20; segment++) {
			const across = segment / 20;
			const ripple = Math.sin(across * 18 + timeSeconds * 9) * 1.4;
			graphics.lineTo(leftX + scanLineWidth * across, scanY + ripple);
		}
		graphics.strokePath();
	};
	graphics.lineStyle(4, beamColor, 0.07 * flicker);
	drawScanLine();
	graphics.lineStyle(1, beamColor, 0.2 * flicker);
	drawScanLine();
}
