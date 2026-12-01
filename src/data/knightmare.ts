import type { Unit } from '../data';

export const knightmare: Unit = {
	id: 'dh4ayfa',
	name: 'Knightmare',
	playable: true,
	level: 4,
	realm: 'S',
	size: 2,
	set: 'α',
	vitals: {
		health: 175,
		regrowth: 2,
		endurance: 70,
		energy: 93,
		meditation: 39,
		initiative: 40,
		offense: 10,
		defense: 10,
		movement: 1,
	},
	masteries: {
		pierce: 5,
		slash: 4,
		crush: 3,
		shock: 2,
		burn: 1,
		frost: 10,
		poison: 5,
		sonic: 5,
		mental: 15,
	},
	drop: {
		name: 'milk bottle',
		health: 5,
		energy: 5,
		offense: 5,
		defense: 5,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 170,
		height: 250,
		'offset-x': 5,
		'offset-y': -215,
	},
	ability_info: [
		{
			title: 'Frigid Tower',
			desc: 'Constantly increases offense and defense for every turn not moving.',
			info: '+5 frost and defense every round.',
			upgrade: '+5 offense stat per turn.',
			effects: [
				{
					special: '(5%offense%, 5%defense%) each turn',
				},
			],
			maxCharge: 10,
		},
		{
			title: 'Icy Talons',
			desc: 'Scratches nearby foe using claws, lowering frost stat with every hit.',
			info: '6 slash + 6 frost damage, -1 frost.',
			upgrade: '6 pierce vs smaller foes.',
			effects: [
				{
					special: '-1%frost%, stackable',
				},
			],
			damages: {
				slash: 6,
				frost: 6,
				pierce: 6,
			},
			costs: {
				energy: 13,
			},
		},
		{
			title: 'Sudden Uppercut',
			desc: 'Sucker punches a nearby enemy using limb, making him delay the next turn.',
			info: '10 crush + 10 frost damage and delay.',
			upgrade: '-10 defense until it will act.',
			damages: {
				crush: 10,
				frost: 10,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Icicle Spear',
			desc: 'Launches an ice shard that can pierce through up to six hexagons distance.',
			info: '10 pierce + 6 diminishing frost per hit.',
			upgrade: 'Can penetrate until blocked.',
			damages: {
				pierce: 10,
				frost: '6 diminishing',
			},
			costs: {
				energy: 30,
			},
		},
	],
};
