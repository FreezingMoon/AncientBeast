import type { Unit } from '../data';

export const stomper: Unit = {
	id: 'ufuqc66',
	name: 'Stomper',
	playable: true,
	level: 3,
	realm: 'E',
	size: 2,
	set: 'α',
	vitals: {
		health: 135,
		regrowth: 5,
		endurance: 100,
		energy: 96,
		meditation: 32,
		initiative: 10,
		offense: 10,
		defense: 16,
		movement: 3,
	},
	masteries: {
		pierce: 10,
		slash: 10,
		crush: 10,
		shock: 10,
		burn: 10,
		frost: 10,
		poison: 10,
		sonic: 5,
		mental: 0,
	},
	drop: {
		name: 'bread',
		health: 5,
		endurance: 5,
		energy: 5,
	},
	animation: {
		walk_speed: 400,
	},
	display: {
		width: 180,
		height: 176,
		'offset-x': -3,
		'offset-y': -140,
	},
	ability_info: [
		{
			title: 'Tankish Build',
			desc: 'This unit becomes more durable as it gains one bonus defense every round.',
			info: 'Maximum defense bonus capped at 40.',
			upgrade: 'Two when no damage taken.',
		},
		{
			title: 'Seismic Stomp',
			desc: "Deals damage to an inline or diagonal target that's distant up to 3 hexagons.",
			info: '14 crush + 14 sonic damage on strike.',
			upgrade: 'Attack can now bypass stuff.',
			damages: {
				crush: 14,
				sonic: 14,
			},
			costs: {
				energy: 31,
			},
		},
		{
			title: 'Stone Grinder',
			desc: 'Stampedes over a row of units until space is found or is brutally created.',
			info: '10 crush damage to every hexagon.',
			upgrade: 'Only stops at destination.',
			damages: {
				crush: 10,
			},
			costs: {
				energy: 32,
			},
		},
		{
			title: 'Earth Shaker',
			desc: 'Smashes front limbs into the ground, delaying all units over the area ahead.',
			info: 'Delays units over all 8 hexagons area.',
			upgrade: 'Delayed units will skip turn.',
			costs: {
				energy: 33,
			},
		},
	],
};
