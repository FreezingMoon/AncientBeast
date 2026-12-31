/**
 * @jest-environment <rootDir>/test/jsdom-environment.ts
 * @jest-environment-options {"resources": "usable"}
 */
import { expect, jest, test } from '@jest/globals';

jest.setTimeout(120000);

test('a defeated creature leaves its loot for another creature to collect', async () => {
	const { createGame } = await import('./simulation/botgeria');
	const { default: loadSwamplerAbilities } = await import('../abilities/Swampler');
	const game = await createGame([loadSwamplerAbilities]);
	game.unitDrops = 1;
	game.players[0].summon('G2', { x: 4, y: 3 });
	const swampler = game.creatures[game.creatures.length - 1];
	const collector = game.creatures[1];

	swampler.die(collector);

	expect(game.loot).toHaveLength(1);
	expect(game.loot[0].name).toBe('water lily');
	expect(game.hexAt(4, 3).loot).toBe(game.loot[0]);
	game.loot[0].pickup(collector);
	expect(collector.lootCollection[0].name).toBe('water lily');
	expect(collector.player.score).toContainEqual({ type: 'pickupDrop' });
});
