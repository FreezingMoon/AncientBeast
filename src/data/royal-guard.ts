import type { Unit } from '../data';

export const royalGuard: Unit = {
	id: 'dp3ao0o',
	name: 'Royal Guard',
	playable: false,
	level: 2,
	realm: 'P',
	size: 2,
	set: 'α',
	vitals: {
		health: 125,
		regrowth: 4,
		endurance: 90,
		energy: 60,
		meditation: 10,
		initiative: 30,
		offense: 9,
		defense: 13,
		movement: 2,
	},
	masteries: {
		pierce: 10,
		slash: 10,
		crush: 10,
		shock: 10,
		burn: 10,
		frost: 10,
		poison: 10,
		sonic: 10,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Fearsome Unit',
			desc: 'Nearby foes have their offense and defense reduced for a full round.',
			info: '-25% offense and defense debuff',
		},
		{
			title: 'Wrist Scimitar',
			desc: 'Slashes a nearby foe using its blade, disturbing its energy regeneration.',
			info: '25 slash damage, 1 meditation debuff',
			damages: {
				slash: 25,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Force Display',
			desc: 'Switches the places of two nearby side units that are the same hexagonal size.',
			info: '8 crush damage to both swapped units',
			damages: {
				crush: 8,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Belt Swat',
			desc: 'Pokes all the frontal nearby units, knocking them back one hexagon.',
			info: '20 crush damage plus knockback',
			damages: {
				crush: 20,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
