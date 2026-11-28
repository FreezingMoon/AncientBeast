import type { Unit } from '../data';

export const scorpius: Unit = {
	id: 'dldgwvg',
	name: 'Scorpius',
	playable: false,
	level: 5,
	realm: 'E',
	size: 2,
	set: 'α',
	vitals: {
		health: 186,
		regrowth: 4,
		endurance: 80,
		energy: 70,
		meditation: 20,
		initiative: 30,
		offense: 8,
		defense: 21,
		movement: 4,
	},
	masteries: {
		pierce: 10,
		slash: 10,
		crush: 8,
		shock: 9,
		burn: 2,
		frost: 2,
		poison: 9,
		sonic: 2,
		mental: 1,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Palm Tree',
			desc: 'This unit prefers to hide underground, revealing only the tail most of the time.',
			info: 'Becomes immovable by enemy abilities.',
			upgrade: 'Clears 1 debuff stack per turn.',
		},
		{
			title: 'Crab Pincer',
			desc: 'Powerful attack done on a nearby foe.',
			info: '10 pierce + 10 crush damage on strike.',
			upgrade: '-1 offense stackable debuff.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Stinger Venom',
			desc: 'Pokes any foe within 2 hexagons range, piercing and poisoning it for two turns.',
			info: '10 pierce + 20 poison damage 2 rounds.',
			upgrade: 'Ignores half of defense stat.',
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Imbricated Scales',
			desc: 'Launches a projectile that can split on impact, dealing 1/2 damage each side.',
			info: '30 pierce damage, 10 pierce sideways.',
			upgrade: 'Both split shards penetrate.',
			costs: {
				energy: 30,
			},
		},
	],
};
