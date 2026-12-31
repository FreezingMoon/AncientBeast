import { afterEach, describe, expect, jest, test } from '@jest/globals';
import {
	DEFAULT_PROVIDERS,
	callProviderChat,
	testProviderApiKey,
	validateProviderSettings,
} from '../../agents/provider-settings';
import { LLMBotController } from '../../agents/bots/LLMBotController';
import type { ProviderSettings } from '../../agents/types';

jest.mock('../../agents/bots/fallback-bot', () => ({
	createFallbackBot: () => ({}),
	patchBotControllerForFallback: () => undefined,
}));

const settings: ProviderSettings = {
	provider: 'atlascloud',
	model: DEFAULT_PROVIDERS.atlascloud.defaultModel,
	apiKey: 'test-key',
};

function mockFetch(body: unknown = { choices: [{ message: { content: 'pong' } }] }) {
	const fn = jest.fn(async (_url: unknown, _init?: unknown) => ({
		ok: true,
		status: 200,
		json: async () => body,
		text: async () => JSON.stringify(body),
	}));
	(globalThis as any).fetch = fn;
	return fn;
}

describe('Atlas Cloud provider', () => {
	const realFetch = (globalThis as any).fetch;
	afterEach(() => {
		(globalThis as any).fetch = realFetch;
	});

	test('has a preset with models, a default model in the list and the gateway base URL', () => {
		const preset = DEFAULT_PROVIDERS.atlascloud;
		expect(preset.name).toBe('Atlas Cloud');
		expect(preset.baseUrl).toBe('https://api.atlascloud.ai/v1');
		expect(preset.models).toContain(preset.defaultModel);
	});

	test('validates like other keyed providers', () => {
		expect(validateProviderSettings(settings).valid).toBe(true);
		expect(validateProviderSettings({ ...settings, apiKey: '' }).errors).toContain(
			'API key is required',
		);
	});

	test('key validation calls /models with the Bearer key', async () => {
		const fetchMock = mockFetch({ data: [] });
		const result = await testProviderApiKey(settings);
		expect(result.ok).toBe(true);
		const [url, init] = fetchMock.mock.calls[0] as [string, any];
		expect(url).toBe('https://api.atlascloud.ai/v1/models');
		expect(init.headers.Authorization).toBe('Bearer test-key');
	});

	test('chat calls /chat/completions with the Bearer key', async () => {
		const fetchMock = mockFetch();
		const text = await callProviderChat(settings, [{ role: 'user', content: 'ping' }]);
		expect(text).toBe('pong');
		const [url, init] = fetchMock.mock.calls[0] as [string, any];
		expect(url).toBe('https://api.atlascloud.ai/v1/chat/completions');
		expect(init.headers.Authorization).toBe('Bearer test-key');
		expect(JSON.parse(init.body).model).toBe(settings.model);
	});

	test('bot controller routes requests to the Atlas Cloud gateway', async () => {
		const fetchMock = mockFetch();
		const controller = new LLMBotController({} as any, { provider: settings } as any);
		const provider = (controller as any).provider;
		expect(provider).toBeDefined();
		await provider.call('hi', { temperature: 0, maxTokens: 5, timeoutMs: 5000 });
		const [url] = fetchMock.mock.calls[0] as [string];
		expect(url).toBe('https://api.atlascloud.ai/v1/chat/completions');
	});
});
