import type { Unit } from '../data';

export const shadowLeech: Unit = {
	id: 'z9r82jn',
	name: 'Shadow Leech',
	playable: false,
	level: 2,
	realm: 'W',
	size: 1,
	set: 'α',
	vitals: {
		health: 50,
		regrowth: 0,
		endurance: 0,
		energy: 40,
		meditation: 15,
		initiative: 25,
		offense: 5,
		defense: 5,
		movement: 6,
	},
	masteries: {
		pierce: 6,
		slash: 6,
		crush: 6,
		shock: 4,
		burn: 4,
		frost: 4,
		poison: 5,
		sonic: 0,
		mental: 10,
	},
	animation: {
		walk_speed: 600,
	},
	ability_info: [
		{
			title: 'Ethereal Shape',
			desc: 'Passes through any obstacles and also takes only half of the incoming damage.',
			info: 'Will not be able to stop over obstacles.',
			upgrade: 'Causes delay to enemy units.',
		},
		{
			title: 'Starving Palms',
			desc: 'Bites nearby foe by using its own hand, stealing the energy points cost from it.',
			info: '12 pierce damage & 10 energy transfer.',
			upgrade: 'Attack also transfers health.',
			damages: {
				pierce: 12,
			},
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Sleeping Mummy',
			desc: 'Causes a foe within 5 hexagons to skip its next turn if not taking any damage.',
			info: 'Can not target any enemy summoners.',
			upgrade: '13 mental damage if awaken.',
			damages: {
				mental: 13,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Shadow Warrior',
			desc: 'Transforms the shadow of a combatant into a self clone until one of them dies.',
			info: 'All the stats are linked with the master.',
			upgrade: 'Targets can regain shadows.',
			costs: {
				energy: 25,
			},
		},
	],
};
