import type { Unit } from '../types';

export const sarcophag: Unit = {
	id: '0gwbw6j',
	name: 'Sarcophag',
	playable: false,
	level: 7,
	realm: 'W',
	size: 3,
	set: 'α',
	vitals: {
		health: 313,
		regrowth: -3,
		endurance: 0,
		energy: 99,
		meditation: -3,
		initiative: 10,
		offense: 6,
		defense: 8,
		movement: 3,
	},
	masteries: {
		pierce: 45,
		slash: 20,
		crush: 35,
		shock: 30,
		burn: 23,
		frost: 27,
		poison: 50,
		sonic: 15,
		mental: 35,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Already Dead',
			desc: 'Always fatigued, but instead it gains most energy used when getting hits.',
			info: "Restores 80% of the attack's energy.",
			upgrade: 'Resists 1 fatal blow / round.',
		},
		{
			title: 'Sharp Forehead',
			desc: 'Punctures nearby foe using the horns, lowering its regrowth with each strike.',
			info: '33 pierce damage, -9 regrowth debuff.',
			upgrade: 'Gains those points if nearby.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Ghostly Grasp',
			desc: 'Grabs and moves a target around the battlefield a few hexagons distance.',
			info: 'power = 7 hexagons - target unit level.',
			upgrade: 'Foes take 16 mental damage.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Vladimir Stakes',
			desc: 'Launches ivory stakes at a 4 hexagons area, piercing all units that they fall on.',
			info: 'Does 12 pierce damage / hexagon hit.',
			upgrade: 'Fatigued units can not move.',
			damages: {
				pierce: 12,
			},
			costs: {
				energy: 30,
			},
		},
	],
};