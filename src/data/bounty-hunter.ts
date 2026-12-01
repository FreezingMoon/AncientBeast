import type { Unit } from '../data';

export const bountyHunter: Unit = {
	id: 'y5r215d',
	name: 'Bounty Hunter',
	playable: true,
	level: 2,
	realm: 'A',
	size: 1,
	set: 'α',
	vitals: {
		health: 100,
		regrowth: 2,
		endurance: 35,
		energy: 115,
		meditation: 14,
		initiative: 110,
		offense: 12,
		defense: 5,
		movement: 2,
	},
	masteries: {
		pierce: 5,
		slash: 2,
		crush: 3,
		shock: 5,
		burn: 2,
		frost: 6,
		poison: 4,
		sonic: 5,
		mental: 8,
	},
	drop: {
		name: 'pouch',
		meditation: 6,
		initiative: 4,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 120,
		height: 185,
		'offset-x': -5,
		'offset-y': -155,
	},
	ability_info: [
		{
			title: 'Personal Space',
			desc: 'Gains bonus stat points if there is an adjacent enemy unit when turn starts.',
			info: '50% offense and movement increase.',
			upgrade: 'Bonus is increased to 100%.',
		},
		{
			title: 'Sword Slitter',
			desc: 'Swift attack on any nearby enemy unit.',
			info: 'Hit does 15 slash and 10 piece damage.',
			upgrade: 'Performs extra hit if it can kill.',
			damages: {
				pierce: 15,
				slash: 10,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Pistol Shot',
			desc: 'Delivers a medium ranged shot that can damage target up to 6 hexagons away.',
			info: '20 pierce damage in any of 6 directions.',
			upgrade: 'Can be used twice per round.',
			damages: {
				pierce: 20,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Rifle Assassin',
			desc: 'Very powerful long range attack that can strike up to 12 hexagons distance.',
			info: '40 pierce damage in any of 6 directions.',
			upgrade: 'Half damage piercing effect.',
			damages: {
				pierce: 40,
			},
			costs: {
				energy: 35,
			},
		},
	],
};
