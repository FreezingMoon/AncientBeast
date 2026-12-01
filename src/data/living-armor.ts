import type { Unit } from '../data';

export const livingArmor: Unit = {
	id: 'nsxs7fe',
	name: 'Living Armor',
	playable: false,
	level: 6,
	realm: 'A',
	size: 2,
	set: 'α',
	vitals: {
		health: 199,
		regrowth: 10,
		endurance: 100,
		energy: 150,
		meditation: 10,
		initiative: 10,
		offense: 15,
		defense: 22,
		movement: 2,
	},
	masteries: {
		pierce: 15,
		slash: 14,
		crush: 12,
		shock: 1,
		burn: 3,
		frost: 4,
		poison: 10,
		sonic: 1,
		mental: 20,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'First Aid',
			desc: '1/5 regrowth works even if fatigued. Works with the current modified stat.',
			info: 'Applies to nearby allied units as well.',
			upgrade: '4 health recovery is assured.',
		},
		{
			title: 'Iron Fist',
			desc: "Punches a nearby foe with it's heavy armored hand, leaving quite a mark.",
			info: '20 crush damage, -5 defense debuff.',
			upgrade: '-5 meditation debuff too.',
			damages: {
				crush: 20,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Bloody Greed',
			desc: 'Powerful sword penetrating attack, affecting multiple inline hexagons.',
			info: '20 pierce damage over 2 hexagons.',
			upgrade: '3 hexagons area damage.',
			damages: {
				pierce: 20,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Foot Tromp',
			desc: 'Stomps the ground, causing nearby units to have their next turn delayed.',
			info: 'This offers a huge tactical advantage.',
			upgrade: 'It will not affect allied units.',
			costs: {
				energy: 33,
			},
		},
	],
};
