import type { Unit } from '../data';

export const razorback: Unit = {
	id: 'ew1zcyq',
	name: 'Razorback',
	playable: false,
	level: 6,
	realm: 'G',
	size: 3,
	set: 'α',
	vitals: {
		health: 223,
		regrowth: 8,
		endurance: 40,
		energy: 120,
		meditation: 6,
		initiative: 100,
		offense: 14,
		defense: 5,
		movement: 5,
	},
	masteries: {
		pierce: 8,
		slash: 8,
		crush: 6,
		shock: 10,
		burn: 9,
		frost: 5,
		poison: 6,
		sonic: 3,
		mental: 3,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Back Stabs',
			desc: 'Reduces some damage from behind and also harms rear melee attackers.',
			info: '30% rear damage reduction & return.',
			upgrade: 'test',
		},
		{
			title: 'Metallic Claws',
			desc: 'Shreds nearby foe using its razor nails.',
			info: '10 pierce + 10 slash damage on strike.',
			upgrade: 'test',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Morning Star',
			desc: 'Whips out its scepter like tail to bluntly punish a foe that is within 3 hexagons.',
			info: '15 pierce + 15 crush damage on strike.',
			upgrade: 'test',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Diving Shredder',
			desc: 'Dives 6 empty hexagons or more while damaging side units from nearby rows.',
			info: 'Does 10 slash damage to each hexagon.',
			upgrade: '5 extra slash damage per hit.',
			costs: {
				energy: 30,
			},
		},
	],
};
