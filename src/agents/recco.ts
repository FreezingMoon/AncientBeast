import type Game from '../game';
import type { Creature } from '../creature';
import { buildCreatureSnapshot } from './bots/state-to-prompt';
import type { AbilitySnapshot } from './types';

/**
 * Deterministic mid-turn recco for the companion: what the active
 * creature can legally do right now, and which enemies can threaten the
 * active creature or its Dark Priest. Everything here is computed from the
 * live board (no LLM), so Dark Priest advice and the Tables tab stay grounded
 * in facts. Distances are footprint-to-footprint hex steps; "after move"
 * threats are estimates (movement + range) that ignore blocking creatures.
 *
 * The recco is deliberately plain linear text: rendered in the DOM Tables
 * view it is readable by screen readers and refreshable Braille displays,
 * which is the text backbone for non-visual play (issue #249). Raw (x, y)
 * coordinates are included for machine consumers; a full Braille mode would
 * still need relative directions and a linearized whole-board overview.
 */

export interface ReccoAbilityTarget {
	name: string;
	team: number;
	distance: number;
}

export interface ReccoAbility {
	index: number;
	name: string;
	cost: number;
	range: number;
	usable: boolean;
	usableReason?: string;
	damageTypes: string[];
	targetsInRange: ReccoAbilityTarget[];
}

export interface LegalActionRecco {
	creatureName: string;
	team: number;
	health: number;
	maxHealth: number;
	energy: number;
	maxEnergy: number;
	x: number;
	y: number;
	moveable: boolean;
	remainingMove: number;
	moveDestinationCount: number;
	moveDestinations: { x: number; y: number }[];
	bestApproach: { x: number; y: number; distanceToNearestEnemy: number } | null;
	canDelay: boolean;
	abilities: ReccoAbility[];
}

export interface ReccoThreat {
	attackerName: string;
	attackerTeam: number;
	targetName: string;
	targetKind: 'active' | 'priest';
	distance: number;
	nowAbilities: string[];
	afterMoveAbilities: string[];
}

export interface MatchRecco {
	active: LegalActionRecco | null;
	threats: ReccoThreat[];
}

type HexLike = { x: number; y: number };

function hexesOf(creature: Creature): HexLike[] {
	const hexagons = (creature as any)?.hexagons;
	if (Array.isArray(hexagons) && hexagons.length) {
		return hexagons.filter((hex: any) => hex && typeof hex.x === 'number');
	}
	return [{ x: creature.x, y: creature.y }];
}

function hexDistance(a: HexLike, b: HexLike): number {
	return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Footprint-to-footprint distance in hex steps (0 = overlapping/adjacent rings touch at <=1). */
function creatureDistance(a: Creature, b: Creature): number {
	let best = Number.POSITIVE_INFINITY;
	for (const hexA of hexesOf(a)) {
		for (const hexB of hexesOf(b)) {
			best = Math.min(best, hexDistance(hexA, hexB));
		}
	}
	return Number.isFinite(best) ? best : 99;
}

function aliveCreatures(game: Game): Creature[] {
	return (game.creatures ?? []).filter(
		(creature): creature is Creature => !!creature && !creature.dead && !creature.temp,
	);
}

function reachableDestinations(
	game: Game,
	creature: Creature,
): { count: number; destinations: HexLike[] } {
	const moveable = !!creature.stats?.moveable && (creature.remainingMove ?? 0) > 0;
	if (!moveable || !game.grid) {
		return { count: 0, destinations: [] };
	}
	try {
		const isFlying =
			typeof (creature as any).movementType === 'function' &&
			(creature as any).movementType() === 'flying';
		const range = isFlying
			? game.grid.getFlyingRange?.(
					creature.x,
					creature.y,
					creature.remainingMove,
					creature.size,
					creature.id,
			  ) ?? []
			: game.grid.getMovementRange?.(
					creature.x,
					creature.y,
					creature.remainingMove,
					creature.size,
					creature.id,
			  ) ?? [];
		// getMovementRange marks hexes reachable as a side effect; clean the
		// highlights back up like the bot movement path does.
		try {
			game.grid.updateDisplay?.();
		} catch {
			// cosmetic cleanup only
		}
		const destinations = [...range]
			.filter((hex: any) => hex && !(hex.x === creature.x && hex.y === creature.y))
			.map((hex: any) => ({ x: hex.x, y: hex.y }));
		return { count: destinations.length, destinations };
	} catch {
		return { count: 0, destinations: [] };
	}
}

function reccoAbilities(
	game: Game,
	creature: Creature,
	snapshotAbilities: AbilitySnapshot[],
	allCreatures: Creature[],
): ReccoAbility[] {
	return snapshotAbilities.map((ability) => ({
		index: ability.index,
		name: ability.name,
		cost: ability.cost,
		range: ability.range,
		usable: ability.usable,
		usableReason: ability.usableReason,
		damageTypes: ability.damageTypes,
		targetsInRange: allCreatures
			.filter((other) => other !== creature)
			.map((other) => ({
				name: other.name,
				team: other.team,
				distance: creatureDistance(creature, other),
			}))
			.filter((target) => target.distance <= ability.range)
			.sort((a, b) => a.distance - b.distance),
	}));
}

function buildActiveRecco(game: Game, allCreatures: Creature[]): LegalActionRecco | null {
	const active = game.activeCreature;
	if (!active || active.dead) return null;

	const snapshot = buildCreatureSnapshot(active, game);
	const { count, destinations } = reachableDestinations(game, active);
	const enemies = allCreatures.filter((creature) => creature.team !== active.team);

	let bestApproach: LegalActionRecco['bestApproach'] = null;
	for (const destination of destinations) {
		if (!enemies.length) break;
		const distanceToNearestEnemy = Math.min(
			...enemies.map((enemy) =>
				Math.min(...hexesOf(enemy).map((hex) => hexDistance(destination, hex))),
			),
		);
		if (!bestApproach || distanceToNearestEnemy < bestApproach.distanceToNearestEnemy) {
			bestApproach = { ...destination, distanceToNearestEnemy };
		}
	}

	let canDelay = false;
	try {
		canDelay =
			!!(active as any).canWait && ((game.queue as any)?.getCurrentQueueLength?.() ?? 0) > 1;
	} catch {
		canDelay = false;
	}

	return {
		creatureName: active.name,
		team: active.team,
		health: active.health,
		maxHealth: active.stats?.health ?? active.health,
		energy: active.energy,
		maxEnergy: active.stats?.energy ?? active.energy,
		x: active.x,
		y: active.y,
		moveable: !!active.stats?.moveable,
		remainingMove: active.remainingMove ?? 0,
		moveDestinationCount: count,
		moveDestinations: destinations.slice(0, 16),
		bestApproach,
		canDelay,
		abilities: reccoAbilities(game, active, snapshot.abilities, allCreatures),
	};
}

function buildReccoThreats(game: Game, allCreatures: Creature[]): ReccoThreat[] {
	const active = game.activeCreature;
	if (!active || active.dead) return [];

	const targets: { creature: Creature; kind: ReccoThreat['targetKind'] }[] = [
		{ creature: active, kind: 'active' },
		...allCreatures
			.filter(
				(creature) =>
					creature.type === '--' && creature.team === active.team && creature !== active,
			)
			.map((creature) => ({ creature, kind: 'priest' as const })),
	];

	const threats: ReccoThreat[] = [];
	for (const enemy of allCreatures) {
		if (enemy.team === active.team) continue;
		const snapshot = buildCreatureSnapshot(enemy, game);
		const moveAllowance =
			enemy === active
				? enemy.remainingMove ?? 0
				: Math.max(
						enemy.remainingMove ?? 0,
						(enemy as any).maxMovement ?? enemy.stats?.movement ?? 0,
				  );
		for (const { creature: target, kind } of targets) {
			const distance = creatureDistance(enemy, target);
			const nowAbilities: string[] = [];
			const afterMoveAbilities: string[] = [];
			for (const ability of snapshot.abilities) {
				if (distance <= ability.range) {
					nowAbilities.push(ability.name);
				} else if (distance <= ability.range + moveAllowance) {
					afterMoveAbilities.push(ability.name);
				}
			}
			if (nowAbilities.length || afterMoveAbilities.length) {
				threats.push({
					attackerName: enemy.name,
					attackerTeam: enemy.team,
					targetName: target.name,
					targetKind: kind,
					distance,
					nowAbilities,
					afterMoveAbilities,
				});
			}
		}
	}
	return threats.sort((a, b) => a.distance - b.distance);
}

export function buildRecco(game: Game): MatchRecco {
	const allCreatures = aliveCreatures(game);
	return {
		active: buildActiveRecco(game, allCreatures),
		threats: buildReccoThreats(game, allCreatures),
	};
}

/**
 * Compact deterministic text block for LLM context (local matches only —
 * callers must not include this in online multiplayer prompts).
 */
export function buildReccoText(game: Game): string {
	try {
		const recco = buildRecco(game);
		const active = recco.active;
		if (!active) return '';

		const lines: string[] = [
			`Live recco (computed just now, deterministic): Active creature ${active.creatureName} (team ${active.team}, HP ${active.health}/${active.maxHealth}, energy ${active.energy}/${active.maxEnergy}) at (${active.x}, ${active.y}).`,
		];
		if (active.moveable) {
			const destText = active.moveDestinations.length
				? ` e.g. ${active.moveDestinations.map((d) => `(${d.x},${d.y})`).join(' ')}`
				: '';
			const approachText = active.bestApproach
				? ` Best approach: (${active.bestApproach.x},${active.bestApproach.y}), ${active.bestApproach.distanceToNearestEnemy} hex(es) from the nearest enemy.`
				: '';
			lines.push(
				`Movement: ${active.remainingMove} point(s) left, ${active.moveDestinationCount} reachable hex(es).${destText}${approachText}`,
			);
		} else {
			lines.push('Movement: this creature cannot move.');
		}
		lines.push(`Delay available: ${active.canDelay ? 'yes' : 'no'}.`);
		if (active.abilities.length) {
			const abilityText = active.abilities
				.map((ability) => {
					const targets = ability.targetsInRange.length
						? ` In range: ${ability.targetsInRange
								.map((t) => `${t.name} (team ${t.team}, dist ${t.distance})`)
								.join(', ')}.`
						: ' Nothing in range.';
					return `${ability.name} (cost ${ability.cost}, range ${ability.range}, ${
						ability.usable ? 'usable' : `not usable — ${ability.usableReason ?? 'unknown reason'}`
					}).${targets}`;
				})
				.join(' ');
			lines.push(`Abilities: ${abilityText}`);
		}
		if (recco.threats.length) {
			const threatText = recco.threats
				.map((threat) => {
					const when = threat.nowAbilities.length
						? `can hit now with ${threat.nowAbilities.join(', ')}`
						: `can reach after moving (${threat.afterMoveAbilities.join(', ')})`;
					return `${threat.attackerName} (team ${threat.attackerTeam}, dist ${threat.distance} from ${threat.targetName}) ${when}`;
				})
				.join('; ');
			lines.push(
				`Threats (distances are hex steps; move+range estimates ignore blocking): ${threatText}.`,
			);
		} else {
			lines.push('Threats: no enemy can reach the active creature or its Dark Priest this turn.');
		}
		return lines.join(' ');
	} catch {
		return '';
	}
}

function escapeReccoHtml(text: unknown): string {
	return String(text ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/**
 * HTML rendering of the recco for the standard Recco view: active creature,
 * movement, Delay, per-ability usability with in-range targets, and threats.
 * Returns '' when no match creature is active.
 */
export function buildReccoHtml(game: Game): string {
	if (!game || game.gameState !== 'playing') return '';
	let recco: MatchRecco;
	try {
		recco = buildRecco(game);
	} catch {
		return '';
	}
	const active = recco.active;
	if (!active) return '';

	const esc = escapeReccoHtml;
	const rows: string[] = [];
	rows.push(
		`<tr><th>Active creature</th><td>${esc(active.creatureName)} (team ${active.team}) — HP ${
			active.health
		}/${active.maxHealth}, energy ${active.energy}/${active.maxEnergy} at (${active.x}, ${
			active.y
		})</td></tr>`,
	);
	rows.push(
		`<tr><th>Movement</th><td>${
			active.moveable
				? `${active.remainingMove} point(s) left, ${active.moveDestinationCount} reachable hex(es)${
						active.bestApproach
							? `; best approach (${active.bestApproach.x}, ${active.bestApproach.y}) is ${active.bestApproach.distanceToNearestEnemy} hex(es) from the nearest enemy`
							: ''
				  }`
				: 'Cannot move'
		}</td></tr>`,
	);
	rows.push(`<tr><th>Delay</th><td>${active.canDelay ? 'Available' : 'Not available'}</td></tr>`);
	active.abilities.forEach((ability) => {
		const targets = ability.targetsInRange.length
			? ability.targetsInRange.map((t) => `${esc(t.name)} (dist ${t.distance})`).join(', ')
			: 'nothing in range';
		rows.push(
			`<tr><th>${esc(ability.name)}</th><td>Cost ${ability.cost}, range ${ability.range} — ${
				ability.usable ? 'usable' : `not usable (${esc(ability.usableReason ?? 'unknown reason')})`
			}; ${targets}</td></tr>`,
		);
	});
	if (recco.threats.length) {
		const threatText = recco.threats
			.map(
				(threat) =>
					`${esc(threat.attackerName)} → ${esc(threat.targetName)} at dist ${threat.distance}: ${
						threat.nowAbilities.length
							? `can hit now (${threat.nowAbilities.map(esc).join(', ')})`
							: `after moving (${threat.afterMoveAbilities.map(esc).join(', ')})`
					}`,
			)
			.join('<br>');
		rows.push(`<tr><th>Threats</th><td>${threatText}</td></tr>`);
	} else {
		rows.push(
			'<tr><th>Threats</th><td>No enemy can reach the active creature or its Dark Priest this turn.</td></tr>',
		);
	}

	return `<h3 class="companion-section-title">This turn (recco)</h3><table class="companion-table"><tbody>${rows.join(
		'',
	)}</tbody></table>`;
}
