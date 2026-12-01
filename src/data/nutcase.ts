import type { Unit } from '../data';

export const nutcase: Unit = {
	id: 'gdkfgp8',
	name: 'Nutcase',
	playable: true,
	level: 2,
	realm: 'E',
	size: 2,
	set: 'α',
	vitals: {
		health: 85,
		regrowth: 3,
		endurance: 30,
		energy: 80,
		meditation: 33,
		initiative: 120,
		offense: 6,
		defense: 9,
		movement: 5,
	},
	masteries: {
		pierce: 7,
		slash: 9,
		crush: 10,
		shock: 8,
		burn: 7,
		frost: 6,
		poison: 5,
		sonic: 4,
		mental: 2,
	},
	drop: {
		name: 'nut',
		defense: 6,
		pierce: 2,
		slash: 2,
		crush: 2,
	},
	display: {
		width: 155,
		height: 210,
		'offset-x': 20,
		'offset-y': -175,
	},
	animation: {
		walk_speed: 360,
	},
	ability_info: [
		{
			title: 'Tentacle Bush',
			desc: 'Grabs hold of all the melee attackers, making them unable to move that turn.',
			info: 'Becomes unmovable by most abilities.',
			upgrade: '+5 energy to foe ability cost.',
		},
		{
			title: 'Hammer Time',
			desc: 'Nails a nearby unit using its hard head, making it take extra damage if moving.',
			info: '10 crush + 10 pierce damage & pinning.',
			upgrade: 'Attacks up to 3 frontal foes.',
			damages: {
				crush: 10,
				pierce: 10,
			},
			costs: {
				energy: 24,
			},
			effects: [
				{
					special: '10 %slash% if moving',
				},
			],
		},
		{
			title: 'War Horn',
			desc: 'Charges towards an inline foe, doing a bit of extra damage based on distance.',
			info: '11 pierce damage + 1 bonus / hexagon.',
			upgrade: 'Can also push the target foe.',
			damages: {
				pierce: 11,
			},
			costs: {
				energy: 26,
			},
		},
		{
			title: 'Fishing Hook',
			desc: 'Throws over a nearby foe, swapping places if it is small or medium sized.',
			info: '12 pierce + 12 crush damage & swap.',
			upgrade: 'Can also swap large units.',
			damages: {
				pierce: 12,
				crush: 12,
			},
			costs: {
				energy: 29,
			},
		},
	],
};
