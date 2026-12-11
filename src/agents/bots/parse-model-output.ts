import {
	LLMResponseSchema,
	ActionSchema,
	type ValidatedAction,
	type ValidatedLLMResponse,
} from './bot-prompt';
import type { ActionDTO, MatchContext, CreatureSnapshot, AbilitySnapshot } from '../types';
import { z } from 'zod';

export interface ParseResult {
	success: boolean;
	action?: ActionDTO;
	error?: string;
	rawResponse?: string;
}

export function parseLLMResponse(
	response: string | object,
	context: MatchContext,
	activeCreature: CreatureSnapshot,
): ParseResult {
	let parsed: unknown;

	try {
		if (typeof response === 'string') {
			parsed = extractJSON(response);
		} else {
			parsed = response;
		}
	} catch (e) {
		return {
			success: false,
			error: `Failed to parse JSON: ${e instanceof Error ? e.message : String(e)}`,
			rawResponse: typeof response === 'string' ? response : JSON.stringify(response),
		};
	}

	const validation = LLMResponseSchema.safeParse(parsed);
	if (!validation.success) {
		const issues = validation.error.issues
			.map((i) => `${i.path.join('.')}: ${i.message}`)
			.join('; ');
		return {
			success: false,
			error: `Schema validation failed: ${issues}`,
			rawResponse: typeof response === 'string' ? response : JSON.stringify(response),
		};
	}

	const validated = validation.data;
	const action = validated.action;

	const legalityCheck = validateActionLegality(action, context, activeCreature);
	if (!legalityCheck.legal) {
		return {
			success: false,
			error: `Illegal action: ${legalityCheck.reason}`,
			rawResponse: typeof response === 'string' ? response : JSON.stringify(response),
		};
	}

	return {
		success: true,
		action: action as ActionDTO,
		rawResponse: typeof response === 'string' ? response : JSON.stringify(response),
	};
}

function extractJSON(text: string): unknown {
	const trimmed = text.trim();

	if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
		return JSON.parse(trimmed);
	}

	const codeBlockMatch = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
	if (codeBlockMatch) {
		return JSON.parse(codeBlockMatch[1]);
	}

	const braceMatch = text.match(/\{[\s\S]*\}/);
	if (braceMatch) {
		return JSON.parse(braceMatch[0]);
	}

	throw new Error('No valid JSON object found in response');
}

function validateActionLegality(
	action: ValidatedAction,
	context: MatchContext,
	activeCreature: CreatureSnapshot,
): { legal: boolean; reason?: string } {
	if (action.actorId !== activeCreature.id) {
		return {
			legal: false,
			reason: `Actor ID ${action.actorId} does not match active creature ${activeCreature.id}`,
		};
	}

	const legalActions = getLegalActionsForValidation(context, activeCreature);
	const isLegal = legalActions.some((legal) => actionsEqual(legal, action));

	if (!isLegal) {
		return {
			legal: false,
			reason: `Action not in legal action list for ${activeCreature.name}`,
		};
	}

	return { legal: true };
}

function getLegalActionsForValidation(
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
	const usedTypes = new Set(
		context.creatures.filter((c) => c.team === creature.team).map((c) => c.type),
	);

	const allTypes = [
		'S1',
		'S2',
		'S3',
		'S4',
		'S5',
		'A1',
		'A2',
		'W1',
		'W2',
		'G1',
		'P1',
		'L1',
		'E1',
		'E2',
		'E3',
	];
	return allTypes.filter((t) => !usedTypes.has(t));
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
		E1: 1,
		E2: 1,
		E3: 1,
	};
	return sizes[type] ?? 1;
}

function actionsEqual(a: ActionDTO, b: ActionDTO): boolean {
	if (a.type !== b.type) return false;
	if (a.actorId !== b.actorId) return false;

	switch (a.type) {
		case 'move':
			return a.targetHex?.x === b.targetHex?.x && a.targetHex?.y === b.targetHex?.y;
		case 'ability':
			return a.abilityIndex === b.abilityIndex && arraysEqual(a.targetIds ?? [], b.targetIds ?? []);
		case 'summon':
			return (
				a.summonType === b.summonType &&
				a.targetHex?.x === b.targetHex?.x &&
				a.targetHex?.y === b.targetHex?.y
			);
		case 'skip':
		case 'pass':
			return true;
	}
	return false;
}

function arraysEqual<T>(a: T[], b: T[]): boolean {
	if (a.length !== b.length) return false;
	return a.every((val, i) => val === b[i]);
}

export function createEmptyAction(actorId: number): ActionDTO {
	return { type: 'pass', actorId };
}

export function createSkipAction(actorId: number): ActionDTO {
	return { type: 'skip', actorId };
}
