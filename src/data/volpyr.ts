import type { Unit } from '../data';

export const volpyr: Unit = {
	id: '4fniasy',
	name: 'Volpyr',
	playable: false,
	level: 7,
	realm: 'L',
	size: 3,
	set: 'α',
	vitals: {
		health: 210,
		regrowth: 10,
		endurance: 10,
		energy: 160,
		meditation: 30,
		initiative: 140,
		offense: 16,
		defense: 15,
		movement: 5,
	},
	masteries: {
		pierce: 5,
		slash: 5,
		crush: 5,
		shock: 8,
		burn: 15,
		frost: 3,
		poison: 6,
		sonic: 3,
		mental: 4,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Hot Ashes',
			desc: 'If killed, leaves ashes behind that will reiginite it back to life if not stomped.',
			info: '1/3 hitpoints & energy for each stack.',
			upgrade: 'Full energy when it revives.',
		},
		{
			title: 'Little Kindle',
			desc: 'Releases a bonfire that will chase the closest foe at a low movement speed.',
			info: '25 burn damage and 3 hexagons move.',
			upgrade: '+2 more Kindle movement.',
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Blazing Waves',
			desc: 'Launches two burning streams which will scorch all the units they encounter.',
			info: '30 burn damage over 8 hexagons area.',
			upgrade: 'The attack becomes multi-hit.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Extra Motion',
			desc: 'The lust drives it to do double effort, acting again at the end of the round.',
			info: "This is usable if unit wasn't delayed.",
			upgrade: 'If killed it will die after turn.',
			costs: {
				energy: 50,
			},
		},
	],
};
