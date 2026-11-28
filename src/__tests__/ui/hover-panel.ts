import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type Game from '../../game';
import type { Creature } from '../../creature';
import { HoverPanel } from '../../ui/hover-panel';

jest.mock('../../assets', () => ({
	getUrl: (key: string) => `url:${key}`,
}));

jest.mock('../../player', () => ({
	getPlayerColor: () => 0,
}));

const ALL_STATS: Record<string, number> = {
	health: 30,
	regrowth: 0,
	endurance: 10,
	energy: 10,
	meditation: 0,
	initiative: 10,
	offense: 10,
	defense: 10,
	movement: 5,
	pierce: 0,
	slash: 0,
	crush: 0,
	shock: 0,
	burn: 0,
	frost: 0,
	poison: 0,
	sonic: 0,
	mental: 0,
};

function makeCreature(id: number, name: string) {
	return {
		id,
		name,
		player: { id: 1 },
		hexagons: [] as { x: number; y: number }[],
		stats: { ...ALL_STATS },
		health: 30,
		energy: 10,
		endurance: 10,
		remainingMove: 5,
		maxMovement: 5,
		abilities: [],
	} as unknown as Creature;
}

/**
 * A game stub with a single swamp home at (0, 0) owned by `owner`, plus the
 * board hexes the panel reads through `game.grid.hexes[y][x]`.
 */
function makeGame(owner: ReturnType<typeof makeCreature>) {
	const homeHex = { x: 0, y: 0, _swamplerHomeOwner: owner.id };
	return {
		grid: { hexes: [[homeHex]] },
		creatures: [owner],
		drops: [],
		traps: [],
		badBreathClouds: [],
	} as unknown as Game;
}

function setUp() {
	document.body.innerHTML = '<div id="unit-hover-panel"></div>';
	return document.getElementById('unit-hover-panel') as HTMLElement;
}

/** Let jQuery's opacity animations (and the debounced hide) settle. */
function flush() {
	jest.advanceTimersByTime(400);
}

describe('HoverPanel', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		// Let any in-flight jQuery animations finish so `jQuery.fx.timers`
		// empties; otherwise the next test's animations never start ticking.
		jest.advanceTimersByTime(1000);
		jest.useRealTimers();
	});

	test('renders a creature’s stats when the panel is empty', () => {
		const panel = setUp();
		const hoverPanel = new HoverPanel(makeGame(makeCreature(99, 'Swampler')));

		hoverPanel.showCreature(makeCreature(1, 'Swampler'));

		expect(panel.querySelector('.stat-value')).not.toBeNull();
		expect(hoverPanel.currentTarget).toBe('creature:1');
	});

	test('shows a swamp home’s passive when hovering the empty home hex', () => {
		const panel = setUp();
		const owner = makeCreature(7, 'Swampler');
		owner.abilities = [
			{ creature: { name: 'Swampler' }, id: 0, desc: 'Natural Habitat', info: 'Poison +22' } as any,
		];
		const hoverPanel = new HoverPanel(makeGame(owner));

		hoverPanel.showHex({ x: 0, y: 0 });
		flush();

		expect(panel.textContent).toContain('Natural Habitat');
		expect(hoverPanel.currentTarget).toBe('hex:0,0');
	});

	test('replaces the swamp home passive with the adjacent Swampler’s stats', () => {
		const panel = setUp();
		const owner = makeCreature(7, 'Swampler');
		owner.abilities = [
			{ creature: { name: 'Swampler' }, id: 0, desc: 'Natural Habitat', info: 'Poison +22' } as any,
		];
		const hoverPanel = new HoverPanel(makeGame(owner));
		const swampler = makeCreature(7, 'Swampler');

		hoverPanel.showHex({ x: 0, y: 0 });
		flush();
		expect(panel.textContent).toContain('Natural Habitat');

		hoverPanel.showCreature(swampler);
		flush();

		expect(panel.textContent).not.toContain('Natural Habitat');
		expect(panel.querySelector('.stat-value')).not.toBeNull();
		expect(hoverPanel.currentTarget).toBe('creature:7');
	});

	test('hide() clears the panel content', () => {
		const panel = setUp();
		const hoverPanel = new HoverPanel(makeGame(makeCreature(99, 'Swampler')));

		hoverPanel.showCreature(makeCreature(1, 'Swampler'));
		hoverPanel.hide();
		flush();

		expect(panel.childElementCount).toBe(0);
		expect(hoverPanel.currentTarget).toBeNull();
	});

	test('showHex on a bare hex stays hidden', () => {
		const panel = setUp();
		const hoverPanel = new HoverPanel(makeGame(makeCreature(99, 'Swampler')));

		hoverPanel.showHex({ x: 5, y: 5 });
		flush();

		expect(panel.childElementCount).toBe(0);
		expect(hoverPanel.isExpanded).toBe(false);
	});
});
