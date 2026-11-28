import type { Unit } from '../data';

export const sarcophag: Unit = {
	id: '0gwbw6j',
	name: 'Sarcophag',
	playable: false,
	level: 7,
	realm: 'W',
	size: 3,
	set: 'α',
	vitals: {
		health: 217,
		regrowth: 0,
		endurance: 30,
		energy: 90,
		meditation: 0,
		initiative: 10,
		offense: 6,
		defense: 8,
		movement: 2,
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
			desc: 'Instead of getting fatigued, unit gains most of the energy used in the attack.',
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
			title: 'Distant Grasp',
			desc: 'Holds a unit in place for a round, only being able to escape by using abilities.',
			info: 'range = 7 hexagons - target unit level.',
			upgrade: 'Also does 16 pierce damage.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Ivory Stakes',
			desc: 'Creates a three hit obstacle within five range that can be used to attack foes.',
			info: 'Can attack nearby enemy for 10 pierce.',
			upgrade: '+5 pierce damage per combo.',
			costs: {
				energy: 30,
			},
		},
	],
};
