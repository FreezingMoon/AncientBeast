import type { Creature } from '../creature';
import type { Hex } from '../utility/hex';
import type { GameConfig } from '../multiplayer/types';

export type CompanionMode = 'site' | 'local' | 'sandbox' | 'online' | 'post-match';

export type Capability =
	| 'read_project'
	| 'read_rules'
	| 'read_creatures'
	| 'read_match_state'
	| 'read_match_tables'
	| 'analyze_tactics'
	| 'recommend_action'
	| 'write_match_config'
	| 'write_sandbox'
	| 'write_queue';

export type ModeCapabilities = Partial<Record<CompanionMode, Capability[]>>;

export type LLMProvider = 'openai' | 'anthropic' | 'google' | 'openrouter' | 'groq' | 'custom';

export interface ProviderSettings {
	provider: LLMProvider;
	model: string;
	apiKey: string;
	baseUrl?: string;
	temperature?: number;
	maxTokens?: number;
	timeoutMs?: number;
}

export interface BotConfig {
	provider: ProviderSettings;
	systemPrompt?: string;
	fallbackToDeterministic: boolean;
}

export interface MatchContext {
	mode: 'online' | 'local' | 'sandbox' | 'replay';
	round: number;
	turn: number;
	activeCreatureId: number | null;
	creatures: CreatureSnapshot[];
	queue: QueueEntry[];
	recentEvents: MatchEventSummary[];
	scores: ScoreSummary[];
	config: GameConfig;
	gridWidth: number;
	gridHeight: number;
}

export interface CreatureSnapshot {
	id: number;
	type: string;
	name: string;
	owner: number;
	team: number;
	x: number;
	y: number;
	health: number;
	maxHealth: number;
	energy: number;
	maxEnergy: number;
	level: number;
	size: number;
	movementType: string;
	abilities: AbilitySnapshot[];
	statuses: string[];
	isActive: boolean;
	isRetreating: boolean;
	remainingMove: number;
}

export interface AbilitySnapshot {
	index: number;
	name: string;
	description: string;
	cost: number;
	range: number;
	upgraded: boolean;
	used: boolean;
	trigger: string;
	requirements: string[];
	damageTypes: string[];
	usable: boolean;
	usableReason?: string;
}

export interface QueueEntry {
	creatureId: number;
	name: string;
	type: string;
	owner: number;
	team: number;
}

export interface MatchEventSummary {
	round: number;
	turn: number;
	type: 'damage' | 'death' | 'summon' | 'move' | 'ability' | 'skip' | 'status';
	actorId: number;
	actorName: string;
	targetIds: number[];
	targetNames: string[];
	abilityName?: string;
	damage?: number;
	details?: string;
}

export interface ScoreSummary {
	playerId: number;
	playerName: string;
	team: number;
	score: number;
	plasma: number;
	aliveCount: number;
	totalHealth: number;
	totalMaxHealth: number;
}

export type ActionType = 'move' | 'ability' | 'summon' | 'skip' | 'pass';

export interface ActionDTO {
	type: ActionType;
	actorId: number;
	targetIds?: number[];
	targetHex?: { x: number; y: number };
	abilityIndex?: number;
	summonType?: string;
	reasoning?: string;
}

export interface LLMResponse {
	action: ActionDTO;
	confidence?: number;
	explanation?: string;
}

export interface BotDecisionResult {
	action: ActionDTO;
	source: 'llm' | 'fallback';
	latencyMs: number;
	error?: string;
}

export interface SandboxScenario {
	version: 1;
	caster: {
		creature: string;
		upgradedAbilities: number[];
		position: string;
	};
	targets: {
		count: number;
		creatures: string[];
		placement: string;
		behavior: 'stationary' | 'bot' | 'move-toward-caster';
		restoration: 'none' | 'after-turn' | 'after-defeat';
	};
	powers: {
		infiniteEnergy: boolean;
		resetCooldowns: boolean;
		disableMaterializationSickness: boolean;
	};
	timers: 'normal' | 'off';
}

export type KnownPlacement =
	| 'center'
	| 'corner'
	| 'edge'
	| 'adjacent-chain'
	| 'surround'
	| 'line'
	| 'cluster';

export type KnownBehavior = 'stationary' | 'bot' | 'move-toward-caster';
export type KnownRestoration = 'none' | 'after-turn' | 'after-defeat';
export type KnownCreatureType = string;
