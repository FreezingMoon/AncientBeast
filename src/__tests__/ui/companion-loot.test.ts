import { describe, expect, test } from '@jest/globals';
import { parseSandboxScenario } from '../../ui/companion-view';

describe('companion loot requests', () => {
	test.each(['scatter 6 loot', 'scatter 6 drops'])('understands "%s"', (request) => {
		const scenario = parseSandboxScenario(request);

		expect(scenario.loot).toEqual({ fillBoard: false, count: 6 });
		expect(scenario.targets).toEqual([]);
	});

	test('understands filling the board with loot', () => {
		expect(parseSandboxScenario('fill the board with loot').loot).toEqual({
			fillBoard: true,
			count: undefined,
		});
	});
});
