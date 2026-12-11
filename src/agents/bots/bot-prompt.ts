import { z } from 'zod';
import type {
	ActionDTO,
	ActionType,
	CreatureSnapshot,
	AbilitySnapshot,
	QueueEntry,
	MatchEventSummary,
	ScoreSummary,
	MatchContext,
} from '../types';

export const ActionSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('move'),
		actorId: z.number().int().positive(),
		targetHex: z.object({ x: z.number().int(), y: z.number().int() }),
		reasoning: z.string().optional(),
	}),
	z.object({
		type: z.literal('ability'),
		actorId: z.number().int().positive(),
		abilityIndex: z.number().int().min(0).max(3),
		targetIds: z.array(z.number().int().positive()).min(1),
		reasoning: z.string().optional(),
	}),
	z.object({
		type: z.literal('summon'),
		actorId: z.number().int().positive(),
		abilityIndex: z.literal(3),
		summonType: z.string().min(1),
		targetHex: z.object({ x: z.number().int(), y: z.number().int() }),
		reasoning: z.string().optional(),
	}),
	z.object({
		type: z.literal('skip'),
		actorId: z.number().int().positive(),
		reasoning: z.string().optional(),
	}),
	z.object({
		type: z.literal('pass'),
		actorId: z.number().int().positive(),
		reasoning: z.string().optional(),
	}),
]);

export const LLMResponseSchema = z.object({
	action: ActionSchema,
	confidence: z.number().min(0).max(1).optional(),
	explanation: z.string().optional(),
});

export type ValidatedAction = z.infer<typeof ActionSchema>;
export type ValidatedLLMResponse = z.infer<typeof LLMResponseSchema>;

export const SYSTEM_PROMPT = `You are an AI playing Ancient Beast, a turn-based strategy game on a hex grid.

GAME RULES:
- Two teams (0/2 vs 1/3) take turns activating one creature each round.
- Each creature has: HP, Energy, Movement, Abilities (0-3, some upgraded).
- Abilities cost Energy, have range, triggers (onQuery = player chooses target).
- Creatures can Move (walk/fly/hover), Use Ability, Summon (Dark Priest only), or Skip/Pass.
- Goal: Eliminate enemy Dark Priest or all enemy creatures.

YOUR TASK:
Given the current game state, choose ONE legal action for the active creature.
Output MUST match the action schema exactly. Do not add extra fields.

STRATEGY TIPS:
- Low HP/Energy -> Retreat toward safety/drops.
- High HP/Energy -> Seek favorable engagements.
- Kill low-HP enemies. Damage high-HP enemies.
- Protect your Dark Priest (type "--"). Target enemy Dark Priest.
- Upgraded abilities are stronger. Use them when available.
- Consider trap penalties on movement paths.
- Adjacent enemies allow melee; ranged abilities need clear line.
- Queue order matters: acting sooner is often better.`;

function formatCreature(c: CreatureSnapshot): string {
	const abilStr = c.abilities
		.map(
			(a) =>
				`  [${a.index}] ${a.name} (cost ${a.cost}E, range ${a.range}${
					a.upgraded ? ', UPGRADED' : ''
				}${a.used ? ', USED' : ''}) ${a.usable ? '✓' : '✗'}${
					a.usableReason ? ` (${a.usableReason})` : ''
				}`,
		)
		.join('\n');

	return `  ${c.name} (id:${c.id}, ${c.type}) at (${c.x},${c.y}) Team${c.team}
  HP: ${c.health}/${c.maxHealth} | Energy: ${c.energy}/${c.maxEnergy} | Move: ${
		c.remainingMove
	} | Level: ${c.level} | Size: ${c.size} | Movement: ${c.movementType}
  Statuses: ${c.statuses.length ? c.statuses.join(', ') : 'none'}
  Abilities:
${abilStr}
  Retreating: ${c.isRetreating ? 'YES' : 'no'} | Active: ${c.isActive ? 'YES' : 'no'}`;
}

function formatQueue(q: QueueEntry[]): string {
	if (!q.length) return '  (empty)';
	return q
		.map((e, i) => `  ${i + 1}. ${e.name} (id:${e.creatureId}, ${e.type}) Team${e.team}`)
		.join('\n');
}

function formatEvents(events: MatchEventSummary[]): string {
	if (!events.length) return '  (none recent)';
	return events
		.slice(-8)
		.map(
			(e) =>
				`  R${e.round} T${e.turn}: ${e.actorName}(${e.actorId}) ${e.type.toUpperCase()}${
					e.abilityName ? ` [${e.abilityName}]` : ''
				}${e.targetNames.length ? ` -> ${e.targetNames.join(', ')}` : ''}${
					e.damage ? ` (${e.damage} dmg)` : ''
				}`,
		)
		.join('\n');
}

function formatScores(scores: ScoreSummary[]): string {
	return scores
		.map(
			(s) =>
				`  ${s.playerName} (Team${s.team}): Score ${s.score}, Plasma ${s.plasma}, Alive ${s.aliveCount}, HP ${s.totalHealth}/${s.totalMaxHealth}`,
		)
		.join('\n');
}

export function buildPrompt(context: MatchContext, activeCreature: CreatureSnapshot): string {
	const lines: string[] = [];

	lines.push(SYSTEM_PROMPT);
	lines.push('');
	lines.push('=== CURRENT STATE ===');
	lines.push(
		`Round: ${context.round} | Turn: ${context.turn} | Active: ${activeCreature.name} (id:${activeCreature.id})`,
	);
	lines.push(`Grid: ${context.gridWidth}x${context.gridHeight}`);
	lines.push('');
	lines.push('--- YOUR CREATURES ---');
	context.creatures
		.filter((c) => c.team % 2 === activeCreature.team % 2)
		.forEach((c) => lines.push(formatCreature(c)));
	lines.push('');
	lines.push('--- ENEMY CREATURES ---');
	context.creatures
		.filter((c) => c.team % 2 !== activeCreature.team % 2)
		.forEach((c) => lines.push(formatCreature(c)));
	lines.push('');
	lines.push('--- TURN QUEUE ---');
	lines.push(formatQueue(context.queue));
	lines.push('');
	lines.push('--- RECENT EVENTS ---');
	lines.push(formatEvents(context.recentEvents));
	lines.push('');
	lines.push('--- SCORES ---');
	lines.push(formatScores(context.scores));
	lines.push('');
	lines.push('=== LEGAL ACTIONS FOR ACTIVE CREATURE ===');

	const legalActions = getLegalActionsForCreature(context, activeCreature);
	legalActions.forEach((a, i) => {
		lines.push(`  ${i + 1}. ${formatActionForPrompt(a)}`);
	});

	lines.push('');
	lines.push('=== YOUR TURN ===');
	lines.push('Choose ONE action from the legal actions above. Output JSON matching the schema.');

	return lines.join('\n');
}

function getLegalActionsForCreature(
	context: MatchContext,
	creature: CreatureSnapshot,
): ActionDTO[] {
	const actions: ActionDTO[] = [];

	if (creature.remainingMove > 0) {
		const reachable = getReachableHexes(context, creature);
		reachable.forEach((hex) => {
			if (hex.x !== creature.x || hex.y !== creature.y) {
				actions.push({
					type: 'move',
					actorId: creature.id,
					targetHex: { x: hex.x, y: hex.y },
				});
			}
		});
	}

	creature.abilities.forEach((abil) => {
		if (!abil.usable) return;
		if (abil.trigger !== 'onQuery') return;

		const targets = getValidTargetsForAbility(context, creature, abil);
		if (targets.length > 0) {
			actions.push({
				type: 'ability',
				actorId: creature.id,
				abilityIndex: abil.index,
				targetIds: targets,
			});
		}
	});

	if (creature.type === '--' && creature.abilities[3]?.usable) {
		const summonTypes = getAvailableSummonTypes(context, creature);
		summonTypes.forEach((type) => {
			const validHexes = getValidSummonHexes(context, creature, type);
			validHexes.forEach((hex) => {
				actions.push({
					type: 'summon',
					actorId: creature.id,
					abilityIndex: 3,
					summonType: type,
					targetHex: { x: hex.x, y: hex.y },
				});
			});
		});
	}

	actions.push({ type: 'skip', actorId: creature.id });
	actions.push({ type: 'pass', actorId: creature.id });

	return actions;
}

function getReachableHexes(
	context: MatchContext,
	creature: CreatureSnapshot,
): { x: number; y: number }[] {
	const reachable: { x: number; y: number }[] = [];
	const maxMove = creature.remainingMove;

	for (let dx = -maxMove; dx <= maxMove; dx++) {
		for (let dy = -maxMove; dy <= maxMove; dy++) {
			const x = creature.x + dx;
			const y = creature.y + dy;
			if (x >= 0 && x < context.gridWidth && y >= 0 && y < context.gridHeight) {
				const dist = Math.abs(dx) + Math.abs(dy);
				if (dist <= maxMove) {
					reachable.push({ x, y });
				}
			}
		}
	}
	return reachable;
}

function getValidTargetsForAbility(
	context: MatchContext,
	creature: CreatureSnapshot,
	abil: AbilitySnapshot,
): number[] {
	const targets: number[] = [];
	const range = abil.range;

	context.creatures.forEach((c) => {
		if (c.id === creature.id) return;
		const dist = Math.abs(c.x - creature.x) + Math.abs(c.y - creature.y);
		if (dist <= range) {
			const isEnemy = c.team % 2 !== creature.team % 2;
			const isAlly = c.team % 2 === creature.team % 2;
			if (isEnemy || (isAlly && abil.name.toLowerCase().includes('heal'))) {
				targets.push(c.id);
			}
		}
	});

	return targets;
}

function getAvailableSummonTypes(context: MatchContext, creature: CreatureSnapshot): string[] {
	return ['S1', 'S2', 'S3', 'S4', 'S5', 'A1', 'A2', 'W1', 'W2', 'G1', 'P1', 'L1'];
}

function getValidSummonHexes(
	context: MatchContext,
	creature: CreatureSnapshot,
	type: string,
): { x: number; y: number }[] {
	const size = getCreatureSize(type);
	const hexes: { x: number; y: number }[] = [];
	const flipped = creature.team % 2 === 1;

	for (let y = 0; y < context.gridHeight; y++) {
		for (let x = 0; x < context.gridWidth; x++) {
			let fits = true;
			for (let i = 0; i < size; i++) {
				const checkX = flipped ? x + i : x - i;
				if (checkX < 0 || checkX >= context.gridWidth) {
					fits = false;
					break;
				}
			}
			if (fits) hexes.push({ x, y });
		}
	}
	return hexes;
}

function getCreatureSize(type: string): number {
	const sizes: Record<string, number> = {
		S1: 1,
		S2: 1,
		S3: 1,
		S4: 1,
		S5: 1,
		A1: 1,
		A2: 1,
		W1: 1,
		W2: 1,
		G1: 2,
		P1: 1,
		L1: 1,
	};
	return sizes[type] ?? 1;
}

function formatActionForPrompt(action: ActionDTO): string {
	switch (action.type) {
		case 'move':
			return `MOVE to (${action.targetHex?.x},${action.targetHex?.y})`;
		case 'ability':
			return `ABILITY[${action.abilityIndex}] -> targets: ${action.targetIds?.join(', ')}`;
		case 'summon':
			return `SUMMON ${action.summonType} at (${action.targetHex?.x},${action.targetHex?.y})`;
		case 'skip':
			return 'SKIP turn';
		case 'pass':
			return 'PASS (end turn without action)';
	}
}
