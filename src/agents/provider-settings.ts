import type { ProviderSettings, LLMProvider, BotConfig } from './types';

const STORAGE_KEY = 'ancientbeast_llm_provider';
const SETTINGS_VERSION = 1;

export const DEFAULT_PROVIDERS: Record<
	LLMProvider,
	{ name: string; models: string[]; defaultModel: string; baseUrl?: string }
> = {
	openai: {
		name: 'OpenAI',
		models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
		defaultModel: 'gpt-4o-mini',
	},
	anthropic: {
		name: 'Anthropic',
		models: ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229'],
		defaultModel: 'claude-3-5-haiku-20241022',
	},
	google: {
		name: 'Google',
		models: ['gemini-1.5-pro', 'gemini-1.5-flash', 'gemini-1.0-pro'],
		defaultModel: 'gemini-1.5-flash',
	},
	openrouter: {
		name: 'OpenRouter',
		models: [
			'meta-llama/llama-3.1-8b-instruct:free',
			'google/gemma-2-9b-it:free',
			'mistralai/mistral-7b-instruct:free',
			'openai/gpt-4o',
			'openai/gpt-4o-mini',
			'anthropic/claude-3.5-sonnet',
			'google/gemini-1.5-pro',
			'meta-llama/llama-3.1-70b-instruct',
		],
		defaultModel: 'meta-llama/llama-3.1-8b-instruct:free',
		baseUrl: 'https://openrouter.ai/api/v1',
	},
	groq: {
		name: 'Groq',
		models: ['llama-3.3-70b-versatile', 'llama3-8b-8192', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
		defaultModel: 'llama-3.3-70b-versatile',
		baseUrl: 'https://api.groq.com/openai/v1',
	},
	otari: {
		name: 'Otari',
		models: [],
		defaultModel: '',
		baseUrl: 'https://api.otari.ai/api/v1',
	},
	atlascloud: {
		name: 'Atlas Cloud',
		models: [
			'deepseek-ai/deepseek-v4.1-flash',
			'deepseek-ai/deepseek-v4-pro',
			'moonshotai/kimi-k3',
			'zai-org/glm-5.2',
			'qwen/qwen3.8-max',
		],
		defaultModel: 'deepseek-ai/deepseek-v4.1-flash',
		baseUrl: 'https://api.atlascloud.ai/v1',
	},
	custom: {
		name: 'Custom',
		models: [],
		defaultModel: '',
	},
};

export interface StoredProviderSettings extends ProviderSettings {
	version: number;
	updatedAt: number;
}

export function loadProviderSettings(): ProviderSettings | null {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (!stored) return null;

		const parsed = JSON.parse(stored) as StoredProviderSettings & { timeout?: number };
		if (parsed.version !== undefined && parsed.version !== SETTINGS_VERSION) {
			console.warn('[ProviderSettings] Version mismatch, ignoring stored settings');
			return null;
		}

		// Settings written before versioning (or by hand) may lack version /
		// updatedAt and may use the old `timeout` name: migrate them instead
		// of discarding the user's API key.
		const { timeout, ...settings } = parsed;
		const migrated: StoredProviderSettings = {
			...settings,
			...(settings.timeoutMs === undefined && typeof timeout === 'number'
				? { timeoutMs: timeout }
				: {}),
			version: SETTINGS_VERSION,
			updatedAt: typeof settings.updatedAt === 'number' ? settings.updatedAt : Date.now(),
		};
		return migrated;
	} catch (e) {
		console.error('[ProviderSettings] Failed to load:', e);
		return null;
	}
}

export function saveProviderSettings(settings: ProviderSettings): void {
	try {
		const toStore: StoredProviderSettings = {
			...settings,
			version: SETTINGS_VERSION,
			updatedAt: Date.now(),
		};
		localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
	} catch (e) {
		console.error('[ProviderSettings] Failed to save:', e);
	}
}

export function clearProviderSettings(): void {
	localStorage.removeItem(STORAGE_KEY);
}

export function validateProviderSettings(settings: ProviderSettings): {
	valid: boolean;
	errors: string[];
} {
	const errors: string[] = [];

	if (!settings.provider) {
		errors.push('Provider is required');
	}

	if (!settings.model) {
		errors.push('Model is required');
	}

	if (!settings.apiKey || settings.apiKey.trim().length === 0) {
		errors.push('API key is required');
	}

	if (settings.provider === 'custom' && !settings.baseUrl) {
		errors.push('Custom provider requires baseUrl');
	}

	if (
		settings.temperature !== undefined &&
		(settings.temperature < 0 || settings.temperature > 2)
	) {
		errors.push('Temperature must be between 0 and 2');
	}

	if (settings.maxTokens !== undefined && settings.maxTokens < 1) {
		errors.push('Max tokens must be positive');
	}

	if (settings.timeoutMs !== undefined && settings.timeoutMs < 1000) {
		errors.push('Timeout must be at least 1000ms');
	}

	return { valid: errors.length === 0, errors };
}

export function getDefaultBotConfig(overrides: Partial<BotConfig> = {}): BotConfig {
	const stored = loadProviderSettings();
	const provider = stored || {
		provider: 'groq' as LLMProvider,
		model: DEFAULT_PROVIDERS.groq.defaultModel,
		apiKey: '',
		temperature: 0.1,
		maxTokens: 500,
		timeoutMs: 15000,
	};

	return {
		provider,
		fallbackToDeterministic: true,
		...overrides,
	};
}

export function getAvailableModels(provider: LLMProvider): string[] {
	return DEFAULT_PROVIDERS[provider]?.models || [];
}

export function getProviderDisplayName(provider: LLMProvider): string {
	return DEFAULT_PROVIDERS[provider]?.name || provider;
}

export function isProviderConfigured(settings: ProviderSettings | null): boolean {
	if (!settings) return false;
	const { valid } = validateProviderSettings(settings);
	return valid;
}

export interface ApiKeyTestResult {
	ok: boolean;
	status?: number;
	message: string;
}

export interface ProviderChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

function providerBaseUrl(settings: ProviderSettings, fallback: string): string {
	return (settings.baseUrl || fallback).replace(/\/+$/, '');
}

function testSignal(settings: ProviderSettings): AbortSignal {
	return AbortSignal.timeout(Math.min(settings.timeoutMs || 15000, 15000));
}

/**
 * Actively test an API key against the provider (lightweight authenticated
 * request) instead of trusting its shape. A random string is rejected here.
 */
export async function testProviderApiKey(settings: ProviderSettings): Promise<ApiKeyTestResult> {
	try {
		let response: Response;
		const signal = testSignal(settings);
		switch (settings.provider) {
			case 'anthropic':
				response = await fetch(
					`${providerBaseUrl(settings, 'https://api.anthropic.com/v1')}/models`,
					{
						headers: {
							'x-api-key': settings.apiKey,
							'anthropic-version': '2023-06-01',
							'anthropic-dangerous-direct-browser-access': 'true',
						},
						signal,
					},
				);
				break;
			case 'google':
				response = await fetch(
					`${providerBaseUrl(settings, 'https://generativelanguage.googleapis.com/v1beta')}/models`,
					{ headers: { 'x-goog-api-key': settings.apiKey }, signal },
				);
				break;
			case 'openrouter':
				response = await fetch(
					`${providerBaseUrl(settings, 'https://openrouter.ai/api/v1')}/auth/key`,
					{
						headers: {
							Authorization: `Bearer ${settings.apiKey}`,
							'HTTP-Referer': 'https://ancientbeast.com',
							'X-Title': 'Ancient Beast',
						},
						signal,
					},
				);
				break;
			case 'custom': {
				if (!settings.baseUrl) {
					return { ok: false, message: 'Custom provider requires a base URL.' };
				}
				response = await fetch(providerBaseUrl(settings, settings.baseUrl), {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${settings.apiKey}`,
					},
					body: JSON.stringify({ model: settings.model, prompt: 'ping', max_tokens: 1 }),
					signal,
				});
				break;
			}
			case 'groq':
			case 'openai':
			default:
				response = await fetch(
					`${providerBaseUrl(
						settings,
						settings.provider === 'groq'
							? 'https://api.groq.com/openai/v1'
							: settings.provider === 'otari'
							? 'https://api.otari.ai/api/v1'
							: settings.provider === 'atlascloud'
							? 'https://api.atlascloud.ai/v1'
							: 'https://api.openai.com/v1',
					)}/models`,
					{
						headers: { Authorization: `Bearer ${settings.apiKey}` },
						signal,
					},
				);
				break;
		}

		if (response.ok) {
			return { ok: true, status: response.status, message: 'API key validated.' };
		}
		return {
			ok: false,
			status: response.status,
			message: `Provider rejected the API key (HTTP ${response.status}).`,
		};
	} catch (e) {
		return {
			ok: false,
			message: `Could not reach the provider: ${e instanceof Error ? e.message : String(e)}`,
		};
	}
}

/** One chat completion against the configured provider. Throws on HTTP errors. */
export async function callProviderChat(
	settings: ProviderSettings,
	messages: ProviderChatMessage[],
): Promise<string> {
	const signal = testSignal(settings);
	const temperature = settings.temperature ?? 0.1;
	const maxTokens = settings.maxTokens ?? 500;
	const system = messages
		.filter((m) => m.role === 'system')
		.map((m) => m.content)
		.join('\n');
	const conversational = messages.filter((m) => m.role !== 'system');

	let response: Response;
	switch (settings.provider) {
		case 'anthropic':
			response = await fetch(
				`${providerBaseUrl(settings, 'https://api.anthropic.com/v1')}/messages`,
				{
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'x-api-key': settings.apiKey,
						'anthropic-version': '2023-06-01',
						'anthropic-dangerous-direct-browser-access': 'true',
					},
					body: JSON.stringify({
						model: settings.model,
						max_tokens: maxTokens,
						temperature,
						...(system ? { system } : {}),
						messages: conversational.length
							? conversational.map((m) => ({ role: m.role, content: m.content }))
							: [{ role: 'user', content: '' }],
					}),
					signal,
				},
			);
			break;
		case 'google':
			response = await fetch(
				`${providerBaseUrl(settings, 'https://generativelanguage.googleapis.com/v1beta')}/models/${
					settings.model
				}:generateContent?key=${encodeURIComponent(settings.apiKey)}`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
						contents: conversational.map((m) => ({
							role: m.role === 'assistant' ? 'model' : 'user',
							parts: [{ text: m.content }],
						})),
						generationConfig: { temperature, maxOutputTokens: maxTokens },
					}),
					signal,
				},
			);
			break;
		case 'custom': {
			if (!settings.baseUrl) throw new Error('Custom provider requires a base URL.');
			response = await fetch(providerBaseUrl(settings, settings.baseUrl), {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${settings.apiKey}`,
				},
				body: JSON.stringify({
					model: settings.model,
					messages,
					temperature,
					max_tokens: maxTokens,
				}),
				signal,
			});
			break;
		}
		case 'groq':
		case 'openrouter':
		case 'openai':
		default: {
			const fallback =
				settings.provider === 'openrouter'
					? 'https://openrouter.ai/api/v1'
					: settings.provider === 'groq'
					? 'https://api.groq.com/openai/v1'
					: settings.provider === 'otari'
					? 'https://api.otari.ai/api/v1'
					: settings.provider === 'atlascloud'
					? 'https://api.atlascloud.ai/v1'
					: 'https://api.openai.com/v1';
			response = await fetch(`${providerBaseUrl(settings, fallback)}/chat/completions`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${settings.apiKey}`,
					...(settings.provider === 'openrouter'
						? { 'HTTP-Referer': 'https://ancientbeast.com', 'X-Title': 'Ancient Beast' }
						: {}),
				},
				body: JSON.stringify({
					model: settings.model,
					messages,
					temperature,
					max_tokens: maxTokens,
				}),
				signal,
			});
			break;
		}
	}

	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}

	const data: any = await response.json().catch(() => ({}));
	const text =
		data.choices?.[0]?.message?.content ||
		(Array.isArray(data.content)
			? data.content.map((part: any) => part?.text || '').join('')
			: '') ||
		data.candidates?.[0]?.content?.parts?.map((part: any) => part?.text || '').join('') ||
		data.text ||
		data.response ||
		'';
	return typeof text === 'string' ? text.trim() : '';
}

export function createBotConfigFromSettings(
	settings: ProviderSettings,
	overrides: Partial<BotConfig> = {},
): BotConfig {
	return {
		provider: settings,
		fallbackToDeterministic: true,
		...overrides,
	};
}
