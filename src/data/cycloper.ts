import type { Unit } from '../data';

export const cycloper: Unit = {
	id: '79ar4oo',
	name: 'Cycloper',
	playable: true,
	level: 3,
	realm: 'W',
	size: 1,
	set: 'α',
	vitals: {
		health: 60,
		regrowth: 1,
		endurance: 10,
		energy: 150,
		meditation: 40,
		initiative: 30,
		offense: 3,
		defense: 2,
		movement: 3,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 2,
		shock: 2,
		burn: 2,
		frost: 2,
		poison: 2,
		sonic: 8,
		mental: 8,
	},
	drop: {
		name: 'fried chicken',
		health: 15,
		regrowth: 5,
	},
	animation: {
		walk_speed: 330,
	},
	display: {
		width: 90,
		height: 181,
		'offset-x': 0,
		'offset-y': -145,
	},
	ability_info: [
		{
			title: 'Explosive End',
			desc: 'Instantly self detonates upon death, dealing damage to all adjacent units.',
			info: '10 burn + 10 crush + 10 sonic damage.',
			upgrade: 'Remaining energy also burns.',
			damages: {
				burn: 10,
				crush: 10,
				sonic: 10,
			},
		},
		{
			title: 'Optic Burst',
			desc: 'Zaps a foe with the laser cannon eye. Does bigger damage at closer range.',
			info: '30 burn damage -1 for each hexagon.',
			upgrade: 'cauterizes wounded nearby.',
			damages: {
				burn: 30,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Riot Shield',
			desc: 'Prints a crystal wall that blocks the path and any enemy attacks as well.',
			info: '30 hit points, blocks enemy attacks.',
			upgrade: 'prolongues laser targeting.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Power Aperture',
			desc: 'Fully moves a unit around, causing it to vanish and appear at a new target spot.',
			info: 'Energy cost = maximum target health.',
			upgrade: 'cost = current target health.',
			costs: {
				energy: 1,
			},
		},
	],
};
