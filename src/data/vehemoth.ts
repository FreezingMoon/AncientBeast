import type { Unit } from '../data';

export const vehemoth: Unit = {
	id: '7o5zinc',
	name: 'Vehemoth',
	playable: true,
	level: 7,
	realm: 'S',
	size: 3,
	set: 'α',
	vitals: {
		health: 245,
		regrowth: 1,
		endurance: 90,
		energy: 80,
		meditation: 25,
		initiative: 35,
		offense: 9,
		defense: 18,
		movement: 3,
	},
	masteries: {
		pierce: 14,
		slash: 14,
		crush: 14,
		shock: 6,
		burn: 3,
		frost: 25,
		poison: 10,
		sonic: 4,
		mental: 15,
	},
	drop: {
		name: 'snow flake',
		meditation: 5,
		frost: 10,
	},
	display: {
		width: 240,
		height: 240,
		'offset-x': 15,
		'offset-y': -210,
	},
	animation: {
		walk_speed: 350,
	},
	ability_info: [
		{
			title: 'Lamellar Body',
			desc: 'Gains extra defense and frost mastery with every sloth unit on the battlefield.',
			info: '2 defense & 2 frost for every sloth unit.',
			upgrade: 'Gains 2 regrowth stat as well.',
			effects: [
				{
					defense: 2,
					frost: 2,
				},
			],
		},
		{
			title: 'Flat Frons',
			desc: 'Smashes a nearby foe with its big head. Shatters frozen target below 50 health.',
			info: '16 crush + 10 frost damage each attack.',
			upgrade: 'Can charge to knockback foe.',
			details: [
				'Targets that are 49 health points or less will be basically be dealth pure damage.',
				'The charge and knockback can be performed inline based on current movement points.',
				'If the target unit can be knocked back, the effect will occur before the unit dies.',
			],
			damages: {
				crush: 16,
				frost: 10,
				pure: 49,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Flake Convertor',
			desc: 'Fatigued inline target within 5 range will get frozen and skip turn if not hit.',
			info: 'Frost mastery difference as damage.',
			upgrade: "Hits don't break the effect.",
			details: [
				'Unable to do any frost damage to targets that have a higher frost mastery than him.',
			],
			damages: {
				frost: 0,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Falling Arrow',
			desc: 'Performs 4 hexagon range attack that does extra damage to lower level units.',
			info: '20 pierce + 3 frost per level difference.',
			upgrade: 'Adds 2 bonus pierce per level.',
			details: [
				'Up to 12 pierce and 18 frost damage will be granted if hitting a level 1 target.',
				'This ability works inline and diagonally, forward or behind, within given range.',
			],
			damages: {
				pierce: 20,
				frost: 0,
			},
			bonus_damages: {
				frost: 3,
				pierce: 2,
			},
			costs: {
				energy: 35,
			},
		},
	],
};
