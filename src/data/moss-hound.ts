import type { Unit } from '../data';

export const mossHound: Unit = {
	id: '43e42l4',
	name: 'Moss Hound',
	playable: false,
	level: 7,
	realm: 'G',
	size: 3,
	set: 'α',
	vitals: {
		health: 256,
		regrowth: 8,
		endurance: 64,
		energy: 90,
		meditation: 10,
		initiative: 65,
		offense: 12,
		defense: 14,
		movement: 3,
	},
	masteries: {
		pierce: 10,
		slash: 10,
		crush: 10,
		shock: 10,
		burn: 3,
		frost: 2,
		poison: 5,
		sonic: 1,
		mental: 0,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Immortal Wood',
			desc: 'Resurrects itself the next round if no units are sitting on top of the corpse.',
			info: 'Each time it will have 50% less health.',
			upgrade: 'Corpse will persist 3 rounds.',
		},
		{
			title: 'Stalagmite Teeth',
			desc: 'Pierces nearby unit with its denture, striking larger targets multiple times.',
			info: '10 pierce damage, can do up to 2 hits.',
			upgrade: '+1 one more maximum hit.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Waterfall Cannon',
			desc: 'Powerful jet of water that damages & pushes back, has a 3 hexagons range.',
			info: '20 knocking crush damage, up to 2 hits.',
			upgrade: '+2 hexagons range increase.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Thorny Weed',
			desc: 'Nasty ivy grows at a free spot up to 5 hexagons away, waiting for a foe prey.',
			info: '9 pierce + 9 poison & 1 round entangle.',
			upgrade: 'Target unit for entangle only.',
			costs: {
				energy: 35,
			},
		},
	],
};
