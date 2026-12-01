import type { Unit } from '../data';

export const batmadillo: Unit = {
	id: '4ydwg8m',
	name: 'Batmadillo',
	playable: false,
	level: 7,
	realm: 'E',
	size: 3,
	set: 'α',
	vitals: {
		health: 222,
		regrowth: 4,
		endurance: 66,
		energy: 90,
		meditation: 30,
		initiative: 80,
		offense: 24,
		defense: 25,
		movement: 1,
	},
	masteries: {
		pierce: 15,
		slash: 15,
		crush: 15,
		shock: 10,
		burn: 10,
		frost: 5,
		poison: 5,
		sonic: 20,
		mental: 20,
	},
	drop: {
		name: 'change',
		health: 10,
		energy: 3,
	},
	animation: {
		walk_speed: 450,
	},
	display: {
		width: 95,
		height: 135,
		'offset-x': 0,
		'offset-y': 0,
	},
	ability_info: [
		{
			title: 'Arm Shield',
			desc: 'Reduces a fixed number of damage points from incoming basic attacks.',
			info: '10 damage points attack reduction.',
			upgrade: 'Reduces from all abilities.',
		},
		{
			title: 'Mega Slicer',
			desc: 'Slashes nearby foe using the claws. Target loses 3 defense permanently.',
			info: '30 slash damage & defense debuff.',
			upgrade: 'The debuff can now stack.',
			damages: {
				slash: 30,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Screaming Bat',
			desc: 'Flying fiend attack that will damage every single hexagon of current row.',
			info: '10 sonic plus 9 mental to whole row.',
			upgrade: 'Can also target side lanes.',
			damages: {
				sonic: 10,
				mental: 9,
			},
			costs: {
				energy: 35,
			},
		},
		{
			title: 'Eclipsing Leap',
			desc: 'Catapults itself to strike any enemy that has 3 inline hexagons available.',
			info: '18 pierce + 18 crush damage on hit.',
			upgrade: '+18 slash damage added.',
			damages: {
				pierce: 18,
				crush: 18,
			},
			costs: {
				energy: 55,
			},
		},
	],
};
