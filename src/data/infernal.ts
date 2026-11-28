import type { Unit } from '../data';

export const infernal: Unit = {
	id: 'h9dl65o',
	name: 'Infernal',
	playable: true,
	level: 2,
	realm: 'L',
	size: 3,
	set: 'α',
	vitals: {
		health: 124,
		regrowth: 4,
		endurance: 70,
		energy: 90,
		meditation: 25,
		initiative: 46,
		offense: 7,
		defense: 12,
		movement: 2,
	},
	masteries: {
		pierce: 9,
		slash: 9,
		crush: 9,
		shock: 9,
		burn: 10,
		frost: 0,
		poison: 10,
		sonic: 4,
		mental: 0,
	},
	drop: {
		name: 'apple',
		health: 10,
		energy: 5,
		poison: 3,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		height: 158,
		width: 206,
		'offset-y': -121,
		'offset-x': 28,
	},
	ability_info: [
		{
			title: 'Boiling Point',
			desc: 'Leaves 2 puddles of hot lava under, lasting 1 round or until stepped on.',
			info: '10 burn damage for each hexagon.',
			upgrade: 'Will last until stepped on.',
			damages: {
				burn: 10,
			},
		},
		{
			title: 'Pulverizing Hit',
			desc: 'Smacks a foe with its very heavy hand, gaining bonus damage with every hit.',
			info: '6 crush damage + 4 burn each strike.',
			upgrade: '2 stacks if hitting same foe.',
			damages: {
				crush: 6,
				burn: 4,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Intense Prayer',
			desc: 'Causes the ground to really heat up, wreaking fierce havoc in area ahead.',
			info: '10 burn damage over all 8 hexagons.',
			upgrade: 'It can spawn hot lava traps.',
			damages: {
				special: '10%burn%over 8 hexagons',
			},
			damages1: {
				burn: 10,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Molten Hurl',
			desc: 'Bowls itself into first inline foe, while destroying all the traps along the way.',
			info: '10 crush + 5 burn damage & movement.',
			upgrade: 'Can mow down multiple foes.',
			damages: {
				crush: 10,
				burn: 5,
			},
			effects: [
				{
					special: 'travels toward inline unit',
				},
			],
			costs: {
				energy: 30,
			},
		},
	],
};
