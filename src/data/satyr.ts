import type { Unit } from '../data';

export const satyr: Unit = {
	id: '8gaszrz',
	name: 'Satyr',
	playable: false,
	level: 6,
	realm: 'W',
	size: 3,
	set: 'α',
	vitals: {
		health: 214,
		regrowth: 4,
		endurance: 60,
		energy: 80,
		meditation: 5,
		initiative: 40,
		offense: 9,
		defense: 8,
		movement: 3,
	},
	masteries: {
		pierce: 5,
		slash: 6,
		crush: 7,
		shock: 7,
		burn: 5,
		frost: 5,
		poison: 4,
		sonic: 3,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Hard Headed',
			desc: 'Frontal attacks cause way less damage.',
			info: '10 points frontal hit damage reduction',
			upgrade: '',
		},
		{
			title: 'Stiff Scissors',
			desc: 'Stabs up to two nearby diagonal units.',
			info: '15 pierce damage, 2 diagonal targets',
			upgrade: '',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Flying Cleaver',
			desc: 'Jumps over a nearby creature, slicing it with its large abdominal bone hatchet.',
			info: '20 slash damage to the leaped over unit',
			upgrade: '',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Demon Hoof',
			desc: 'Bashes nearby foe, pushing it back a couple hexagons, based on its size.',
			info: '25 crush damage, up to 3 hexes push',
			upgrade: '',
			costs: {
				energy: 25,
			},
		},
	],
};
