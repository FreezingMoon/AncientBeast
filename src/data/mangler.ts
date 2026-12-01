import type { Unit } from '../data';

export const mangler: Unit = {
	id: 'jtk40t6',
	name: 'Mangler',
	playable: false,
	level: 1,
	realm: 'W',
	size: 1,
	set: 'α',
	vitals: {
		health: 90,
		regrowth: 4,
		endurance: 30,
		energy: 90,
		meditation: 25,
		initiative: 12,
		offense: 4,
		defense: 3,
		movement: 3,
	},
	masteries: {
		pierce: 12,
		slash: 4,
		crush: 4,
		shock: 3,
		burn: 4,
		frost: 2,
		poison: 12,
		sonic: 9,
		mental: 20,
	},
	animation: {
		walk_speed: 450,
	},
	ability_info: [
		{
			title: 'Hypnotic Light',
			desc: 'Causes inline foe within 5 hexagons to come towards at the start of the turn.',
			info: 'Enemy will be compeled to approach.',
			upgrade: 'Frontal foes can not attack.',
		},
		{
			title: 'Sucker Punch',
			desc: 'Eyes are actually punches, taking a nearby foe by surprise the first time.',
			info: '9 crush damage, triple the first time.',
			upgrade: 'Can be used twice per round.',
		},
		{
			title: 'Hell Mouth',
			desc: 'Either bites an adjacent foe or creates a nasty spiky trap nearby on the ground.',
			info: '16 pierce damage, -5 regrowth debuff.',
			upgrade: 'Debuffs stack while fatigued.',
		},
		{
			title: 'Girly Sprint',
			desc: 'Gains 5 movement points and can run through traps without triggering them.',
			info: "+4 movement, doesn't trigger traps.",
			upgrade: '+2 more movement points.',
		},
	],
};
