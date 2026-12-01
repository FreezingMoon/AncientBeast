import type { Unit } from '../data';

export const metalist: Unit = {
	id: 'xrdycjp',
	name: 'Metalist',
	playable: false,
	level: 3,
	realm: 'L',
	size: 2,
	set: 'α',
	vitals: {
		health: 115,
		regrowth: 3,
		endurance: 65,
		energy: 60,
		meditation: 30,
		initiative: 40,
		offense: 5,
		defense: 7,
		movement: 3,
	},
	masteries: {
		pierce: 4,
		slash: 4,
		crush: 4,
		shock: 6,
		burn: 8,
		frost: 1,
		poison: 7,
		sonic: 3,
		mental: 7,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Protective Vest',
			desc: 'Removes all negative effects received from other units at beginning of turn.',
			info: 'Constantly purges any debuff effects.',
			upgrade: 'Becomes immune to debuffs.',
		},
		{
			title: 'Spiked Cudgel',
			desc: 'Transform hand into a deadly weapon, hitting a nearby foe, works all around.',
			info: '18 pierce + 7 crush damage per strike.',
			upgrade: '25% regrowth debuff, 1 turn.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Penetrating Drill',
			desc: 'Punctures nearby enemy to damage it some more or to harm foes beyond it.',
			info: '10 pierce damage done to 3 hexagons.',
			upgrade: 'Ignores 75% of defense stat.',
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Pointe Technique',
			desc: 'Leaps on top of medium or large enemy within 6 range, staying there if killing it.',
			info: 'The target unit takes 30 pierce damage.',
			upgrade: 'Range becomes 10 hexagons.',
			costs: {
				energy: 30,
			},
		},
	],
};
