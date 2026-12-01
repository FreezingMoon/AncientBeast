import type { Unit } from '../data';

export const swineThug: Unit = {
	id: '33uwxa3',
	name: 'Swine Thug',
	playable: true,
	level: 1,
	realm: 'A',
	size: 1,
	set: 'α',
	vitals: {
		health: 90,
		regrowth: 3,
		endurance: 45,
		energy: 75,
		meditation: 25,
		initiative: 45,
		offense: 6,
		defense: 8,
		movement: 3,
	},
	masteries: {
		pierce: 7,
		slash: 7,
		crush: 7,
		shock: 6,
		burn: 3,
		frost: 3,
		poison: 2,
		sonic: 2,
		mental: 2,
	},
	drop: {
		name: 'meat',
		health: 15,
		endurance: 3,
		energy: 5,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		height: 190,
		width: 140,
		'offset-y': -150,
		'offset-x': -21,
	},
	ability_info: [
		{
			title: 'Spa Goggles',
			desc: 'Gains temporary bonus regrowth and defense when staying in a mud bath.',
			info: '+5 regrowth & defense while in mud.',
			upgrade: 'Doubles both stat bonuses.',
			effects: [
				{
					regrowth: 5,
					defense: 5,
				},
			],
		},
		{
			title: 'Baseball Baton',
			desc: 'Bashes baseball bat into a nearby foe, crushing it and pushing it 1 hexagon.',
			info: '25 crush damage on hit & knockback.',
			upgrade: 'Causes target to mud slide.',
			damages: {
				crush: 25,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Ground Ball',
			desc: 'Strikes a mud boulder towards a foe. Usable within one of the 3 inline rows.',
			info: '15 crush + 5 burn damage on each hit.',
			upgrade: '-1 meditation stat debuffed.',
			damages: {
				crush: 15,
				burn: 5,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Mud Bath',
			desc: 'Orders a pile of mud over any hexagon, slowing any other units that walk over.',
			info: '-1 movement point, on free spot or self.',
			upgrade: '10 energy cost if used on self.',
			effects: [
				{
					special: '-1 %movement%',
				},
			],
			costs: {
				energy: 30,
			},
		},
	],
};
