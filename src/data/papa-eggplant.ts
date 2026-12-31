import type { Unit } from '../data';

export const papaEggplant: Unit = {
	id: '3pl6fcc',
	name: 'Papa Eggplant',
	playable: false,
	level: 5,
	realm: 'G',
	size: 2,
	set: 'α',
	vitals: {
		health: 193,
		regrowth: 8,
		endurance: 55,
		energy: 80,
		meditation: 8,
		initiative: 60,
		offense: 5,
		defense: 6,
		movement: 2,
	},
	masteries: {
		pierce: 5,
		slash: 4,
		crush: 5,
		shock: 3,
		burn: 2,
		frost: 2,
		poison: 14,
		sonic: 3,
		mental: 7,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Small Version',
			desc: 'Spawns a little hungry eggplant that chases nearest foe and then attacks.',
			info: 'Grows into an adult if it kills two foes.',
			upgrade: 'Needs only one kill or loot pickup.',
		},
		{
			title: 'Having Dinner',
			desc: 'Bites a nearby foe, regaining a small number of maximum health each hit.',
			info: '15 pierce damage & 5% health regain.',
			upgrade: '+10 poison damage on hit.',
			damages: {
				pierce: 15,
			},
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Oral Snake',
			desc: 'Drags nearby an inline unit up to five hexagons distance while damaging it.',
			info: '12 pierce + 8 poison damage on strike.',
			upgrade: 'Extra 4 poison per hexagon.',
			damages: {
				pierce: 12,
				poison: 8,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Flower Fury',
			desc: 'Uses pony tail to whip and poison all adjacent units that strayed too close.',
			info: '10 slash + 10 poison damage around.',
			upgrade: 'Triggers again when killing.',
			damages: {
				slash: 10,
				poison: 10,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
