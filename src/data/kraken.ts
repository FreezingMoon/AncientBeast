import type { Unit } from '../data';

export const kraken: Unit = {
	id: '0kv17nj',
	name: 'Kraken',
	playable: false,
	level: 6,
	realm: 'S',
	size: 3,
	set: 'α',
	vitals: {
		health: 220,
		regrowth: 5,
		endurance: 55,
		energy: 50,
		meditation: 4,
		initiative: 65,
		offense: 10,
		defense: 6,
		movement: 3,
	},
	masteries: {
		pierce: 5,
		slash: 7,
		crush: 6,
		shock: 8,
		burn: 1,
		frost: 20,
		poison: 5,
		sonic: 15,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'High Voltage',
			desc: 'Melee attackers receive damage for every hit and also lose energy points.',
			info: '5 shock damage that depletes energy.',
		},
		{
			title: 'Suction Cups',
			desc: 'Crushes a frontal foe while draining a small amount of its maximum health.',
			info: '30 crush damage, 3 health transfered.',
		},
		{
			title: 'Hunting Net',
			desc: 'Drags closer up to 3 distant units that are aligned on different parallel rows.',
			info: 'Pull = 7 hexagons range - unit number',
		},
		{
			title: 'Nitrogen Shower',
			desc: 'Sprinkles a large frontal area with liquid nitrogen, doing cold damage.',
			info: '35 frost damage over 7 hexagons.',
		},
	],
};
