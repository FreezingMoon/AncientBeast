import type { Unit } from '../data';

export const hornHead: Unit = {
	id: 'ohtnanm',
	name: 'Horn Head',
	playable: true,
	level: 5,
	realm: 'W',
	size: 2,
	set: 'α',
	vitals: {
		health: 200,
		regrowth: 11,
		endurance: 1,
		energy: 65,
		meditation: 15,
		initiative: 100,
		offense: 12,
		defense: 8,
		movement: 3,
	},
	masteries: {
		pierce: 6,
		slash: 6,
		crush: 6,
		shock: 2,
		burn: 2,
		frost: 2,
		poison: 2,
		sonic: 10,
		mental: 0,
	},
	drop: {
		name: 'hook',
		offense: 4,
		movement: 1,
	},
	animation: {
		walk_speed: 400,
	},
	display: {
		width: 179,
		height: 264,
		'offset-x': 1,
		'offset-y': -225,
	},
	ability_info: [
		{
			title: 'Life Support',
			desc: 'Gains one endurance for every two non-lethal damage taken, resisting fatigue.',
			info: 'Sado-masochistic endurance gain type.',
			upgrade: 'endurance pool avoids death.',
		},
		{
			title: 'Knuckle Nib',
			desc: 'Smashes its ringed head into an enemy, gradually lowering their defense stat.',
			info: '12 crush damage, -2 defense per hit.',
			upgrade: 'can push foe based on size.',
			effects: [
				{
					special: '-2 defense debuff on hit.',
				},
			],
			damages: {
				crush: 12,
			},
			costs: {
				energy: 14,
			},
		},
		{
			title: 'Meat Sickle',
			desc: 'Hooks an inline foe up to 5 hexagons away, reeling it nearby or dragging it.',
			info: '4 pierce damage per hexagon moved.',
			upgrade: 'restrict movement abilities.',
			damages: {
				pierce: 4,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Dual Swipe',
			desc: 'Slaps nearby units using both its claws, quickly attacking all of them two times.',
			info: '7 slash + 7 crush + 7 sonic damage / hit.',
			upgrade: '+1 offense for each hit done.',
			damages: {
				slash: 7,
				crush: 7,
				sonic: 7,
			},
			costs: {
				energy: 21,
			},
		},
	],
};
