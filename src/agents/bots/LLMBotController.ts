import Game from '../../game';
import type { Creature } from '../../creature';
import type { BotConfig, ActionDTO, BotDecisionResult } from '../types';
import { buildMatchContext, buildCreatureSnapshot } from './state-to-prompt';
import { buildPrompt } from './bot-prompt';
import { parseLLMResponse, createSkipAction } from './parse-model-output';
import { createFallbackBot, patchBotControllerForFallback } from './fallback-bot';

export interface LLMProvider {
	call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string>;
}

export class LLMBotController {
	private game: Game;
	private config: BotConfig;
	private provider: LLMProvider | null = null;
	private fallbackBot = createFallbackBot();
	private decisionTimeout: ReturnType<typeof setTimeout> | null = null;
	private activeCreatureId: number | null = null;
	private isProcessing = false;
	private stats = {
		totalDecisions: 0,
		llmSuccesses: 0,
		fallbacks: 0,
		errors: 0,
		totalLatencyMs: 0,
	};

	constructor(game: Game, config: BotConfig) {
		this.game = game;
		this.config = config;
		this.initializeProvider();
		patchBotControllerForFallback(this.fallbackBot as any);
	}

	private initializeProvider(): void {
		const { provider } = this.config;
		if (!provider.apiKey) {
			console.warn('[LLMBot] No API key provided, will use fallback only');
			return;
		}

		switch (provider.provider) {
			case 'openai':
				this.provider = new OpenAIProvider(provider);
				break;
			case 'anthropic':
				this.provider = new AnthropicProvider(provider);
				break;
			case 'google':
				this.provider = new GoogleProvider(provider);
				break;
			case 'openrouter':
				this.provider = new OpenRouterProvider(provider);
				break;
			case 'atlascloud':
				this.provider = new OpenAIProvider({
					...provider,
					baseUrl: provider.baseUrl || 'https://api.atlascloud.ai/v1',
				});
				break;
			case 'custom':
				this.provider = new CustomProvider(provider);
				break;
			default:
				console.warn(`[LLMBot] Unknown provider: ${provider.provider}`);
		}
	}

	async decideAction(): Promise<BotDecisionResult> {
		const startTime = Date.now();

		if (this.isProcessing) {
			return this.createFallbackResult('Already processing', startTime);
		}

		if (!this.provider) {
			return this.createFallbackResult('No provider configured', startTime);
		}

		const activeCreature = this.game.activeCreature;
		if (!activeCreature) {
			return this.createFallbackResult('No active creature', startTime);
		}

		this.isProcessing = true;

		try {
			const context = buildMatchContext(this.game);
			const creatureSnapshot = buildCreatureSnapshot(activeCreature, this.game);

			if (!creatureSnapshot.abilities.some((a) => a.usable)) {
				return this.createFallbackResult('No usable abilities', startTime);
			}

			const prompt = buildPrompt(context, creatureSnapshot);

			const response = await this.callLLMWithTimeout(prompt);
			const parseResult = parseLLMResponse(response, context, creatureSnapshot);

			if (!parseResult.success || !parseResult.action) {
				console.warn('[LLMBot] Parse failed, using fallback:', parseResult.error);
				return this.createFallbackResult(parseResult.error || 'Parse failed', startTime);
			}

			this.stats.totalDecisions++;
			this.stats.llmSuccesses++;
			this.stats.totalLatencyMs += Date.now() - startTime;

			return {
				action: parseResult.action,
				source: 'llm',
				latencyMs: Date.now() - startTime,
			};
		} catch (error) {
			console.error('[LLMBot] Error during decision:', error);
			this.stats.errors++;
			return this.createFallbackResult(
				error instanceof Error ? error.message : String(error),
				startTime,
			);
		} finally {
			this.isProcessing = false;
		}
	}

	private async callLLMWithTimeout(prompt: string): Promise<string> {
		if (!this.provider) throw new Error('No provider');

		const timeoutMs = this.config.provider.timeoutMs ?? 15000;
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		try {
			return await this.provider.call(prompt, {
				temperature: this.config.provider.temperature ?? 0.1,
				maxTokens: this.config.provider.maxTokens ?? 500,
				timeoutMs,
			});
		} finally {
			clearTimeout(timeoutId);
		}
	}

	private async createFallbackResult(
		reason: string,
		startTime: number,
	): Promise<BotDecisionResult> {
		if (!this.config.fallbackToDeterministic) {
			return {
				action: createSkipAction(this.activeCreatureId ?? 1),
				source: 'fallback',
				latencyMs: Date.now() - startTime,
				error: `LLM failed and fallback disabled: ${reason}`,
			};
		}

		console.log(`[LLMBot] Falling back to deterministic bot: ${reason}`);

		try {
			const fallbackAction = await this.fallbackBot.takeTurn(this.game);
			this.stats.totalDecisions++;
			this.stats.fallbacks++;
			this.stats.totalLatencyMs += Date.now() - startTime;

			return {
				action: fallbackAction || createSkipAction(this.activeCreatureId ?? 1),
				source: 'fallback',
				latencyMs: Date.now() - startTime,
				error: reason,
			};
		} catch (fallbackError) {
			console.error('[LLMBot] Fallback also failed:', fallbackError);
			return {
				action: createSkipAction(this.activeCreatureId ?? 1),
				source: 'fallback',
				latencyMs: Date.now() - startTime,
				error: `Both LLM and fallback failed: ${reason}`,
			};
		}
	}

	startTurn(creature?: Creature): void {
		this.clearDecisionTimeout();
		this.activeCreatureId = creature?.id ?? null;

		if (creature && this.isBotTurn(creature)) {
			this.queueDecision(300);
		}
	}

	private isBotTurn(creature: Creature): boolean {
		return (
			this.game.isSeatBotControlled?.(creature.player) &&
			this.game.gameState === 'playing' &&
			!this.game.isReplayInProgress
		);
	}

	private queueDecision(delay: number): void {
		this.clearDecisionTimeout();
		this.decisionTimeout = setTimeout(() => {
			this.processTurn();
		}, delay);
	}

	private async processTurn(): Promise<void> {
		if (!this.canAct()) return;

		const result = await this.decideAction();
		await this.executeAction(result.action);
	}

	private canAct(): boolean {
		const activeCreature = this.game.activeCreature;
		return (
			activeCreature &&
			activeCreature.id === this.activeCreatureId &&
			this.isBotTurn(activeCreature) &&
			!this.game.freezedInput &&
			!this.game.turnThrottle &&
			!this.isProcessing
		);
	}

	private async executeAction(action: ActionDTO): Promise<void> {
		const creature = this.game.activeCreature;
		if (!creature) return;

		try {
			switch (action.type) {
				case 'move':
					this.setPendingAction({ type: 'move' });
					creature.queryMove();
					break;

				case 'ability':
					if (action.abilityIndex !== undefined) {
						const ability = creature.abilities[action.abilityIndex];
						if (ability && ability.require?.()) {
							this.setPendingAction({ type: 'ability', abilityIndex: action.abilityIndex });
							ability.use();
						}
					}
					break;

				case 'summon':
					if (action.summonType) {
						const ability = creature.abilities[3];
						if (ability && ability.materialize) {
							this.setPendingAction({
								type: 'summon',
								abilityIndex: 3,
								summonType: action.summonType,
							});
							ability.materialize(action.summonType);
						}
					}
					break;

				case 'skip':
					this.game.skipTurn({ noTooltip: true });
					break;

				case 'pass':
					this.game.skipTurn({ noTooltip: true });
					break;
			}
		} catch (error) {
			console.error('[LLMBot] Error executing action:', error);
		}
	}

	private setPendingAction(
		action:
			| { type: 'move' }
			| { type: 'ability'; abilityIndex: number }
			| { type: 'summon'; abilityIndex: number; summonType: string },
	): void {
		(this.fallbackBot as any)._setExternalPendingAction(action as any);
	}

	private clearDecisionTimeout(): void {
		if (this.decisionTimeout) {
			clearTimeout(this.decisionTimeout);
			this.decisionTimeout = null;
		}
	}

	stop(): void {
		this.clearDecisionTimeout();
		this.fallbackBot.stop();
		this.isProcessing = false;
		this.activeCreatureId = null;
	}

	getStats() {
		return { ...this.stats };
	}

	resetStats(): void {
		this.stats = {
			totalDecisions: 0,
			llmSuccesses: 0,
			fallbacks: 0,
			errors: 0,
			totalLatencyMs: 0,
		};
	}

	getFallbackRate(): number {
		if (this.stats.totalDecisions === 0) return 0;
		return this.stats.fallbacks / this.stats.totalDecisions;
	}

	getAverageLatency(): number {
		if (this.stats.totalDecisions === 0) return 0;
		return this.stats.totalLatencyMs / this.stats.totalDecisions;
	}
}

abstract class BaseProvider implements LLMProvider {
	protected config: BotConfig['provider'];

	constructor(config: BotConfig['provider']) {
		this.config = config;
	}

	abstract call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string>;

	protected getHeaders(): Record<string, string> {
		return {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${this.config.apiKey}`,
		};
	}
}

class OpenAIProvider extends BaseProvider {
	async call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string> {
		const baseUrl = this.config.baseUrl || 'https://api.openai.com/v1';
		const response = await fetch(`${baseUrl}/chat/completions`, {
			method: 'POST',
			headers: this.getHeaders(),
			body: JSON.stringify({
				model: this.config.model,
				messages: [
					{
						role: 'system',
						content: 'You are an AI playing Ancient Beast. Output only valid JSON.',
					},
					{ role: 'user', content: prompt },
				],
				temperature: options.temperature,
				max_tokens: options.maxTokens,
				response_format: { type: 'json_object' },
			}),
			signal: AbortSignal.timeout(options.timeoutMs),
		});

		if (!response.ok) {
			throw new Error(`OpenAI API error: ${response.status} ${await response.text()}`);
		}

		const data = await response.json();
		return data.choices[0]?.message?.content || '{}';
	}
}

class AnthropicProvider extends BaseProvider {
	async call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string> {
		const baseUrl = this.config.baseUrl || 'https://api.anthropic.com/v1';
		const response = await fetch(`${baseUrl}/messages`, {
			method: 'POST',
			headers: {
				...this.getHeaders(),
				'anthropic-version': '2023-06-01',
			},
			body: JSON.stringify({
				model: this.config.model,
				max_tokens: options.maxTokens,
				temperature: options.temperature,
				system: 'You are an AI playing Ancient Beast. Output only valid JSON.',
				messages: [{ role: 'user', content: prompt }],
			}),
			signal: AbortSignal.timeout(options.timeoutMs),
		});

		if (!response.ok) {
			throw new Error(`Anthropic API error: ${response.status} ${await response.text()}`);
		}

		const data = await response.json();
		return data.content[0]?.text || '{}';
	}
}

class GoogleProvider extends BaseProvider {
	async call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string> {
		const baseUrl = this.config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
		const response = await fetch(
			`${baseUrl}/models/${this.config.model}:generateContent?key=${this.config.apiKey}`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					contents: [{ role: 'user', parts: [{ text: prompt }] }],
					generationConfig: {
						temperature: options.temperature,
						maxOutputTokens: options.maxTokens,
						responseMimeType: 'application/json',
					},
				}),
				signal: AbortSignal.timeout(options.timeoutMs),
			},
		);

		if (!response.ok) {
			throw new Error(`Google API error: ${response.status} ${await response.text()}`);
		}

		const data = await response.json();
		return data.candidates[0]?.content?.parts[0]?.text || '{}';
	}
}

class OpenRouterProvider extends BaseProvider {
	async call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string> {
		const baseUrl = this.config.baseUrl || 'https://openrouter.ai/api/v1';
		const response = await fetch(`${baseUrl}/chat/completions`, {
			method: 'POST',
			headers: {
				...this.getHeaders(),
				'HTTP-Referer': 'https://ancientbeast.com',
				'X-Title': 'Ancient Beast',
			},
			body: JSON.stringify({
				model: this.config.model,
				messages: [
					{
						role: 'system',
						content: 'You are an AI playing Ancient Beast. Output only valid JSON.',
					},
					{ role: 'user', content: prompt },
				],
				temperature: options.temperature,
				max_tokens: options.maxTokens,
				response_format: { type: 'json_object' },
			}),
			signal: AbortSignal.timeout(options.timeoutMs),
		});

		if (!response.ok) {
			throw new Error(`OpenRouter API error: ${response.status} ${await response.text()}`);
		}

		const data = await response.json();
		return data.choices[0]?.message?.content || '{}';
	}
}

class CustomProvider extends BaseProvider {
	async call(
		prompt: string,
		options: { temperature: number; maxTokens: number; timeoutMs: number },
	): Promise<string> {
		if (!this.config.baseUrl) {
			throw new Error('Custom provider requires baseUrl');
		}

		const response = await fetch(this.config.baseUrl, {
			method: 'POST',
			headers: this.getHeaders(),
			body: JSON.stringify({
				model: this.config.model,
				prompt,
				temperature: options.temperature,
				max_tokens: options.maxTokens,
			}),
			signal: AbortSignal.timeout(options.timeoutMs),
		});

		if (!response.ok) {
			throw new Error(`Custom API error: ${response.status} ${await response.text()}`);
		}

		const data = await response.json();
		return data.text || data.content || data.response || JSON.stringify(data);
	}
}

export function createLLMBotController(game: Game, config: BotConfig): LLMBotController {
	return new LLMBotController(game, config);
}
