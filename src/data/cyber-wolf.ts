import type { Unit } from '../data';

export const cyberWolf: Unit = {
	id: 'ys8rbht',
	name: 'Cyber Wolf',
	playable: true,
	level: 3,
	realm: 'A',
	size: 2,
	set: 'α',
	vitals: {
		health: 140,
		regrowth: 5,
		endurance: 75,
		energy: 60,
		meditation: 30,
		initiative: 60,
		offense: 7,
		defense: 9,
		movement: 2,
	},
	masteries: {
		pierce: 9,
		slash: 9,
		crush: 9,
		shock: 4,
		burn: 4,
		frost: 7,
		poison: 8,
		sonic: 4,
		mental: 5,
	},
	drop: {
		name: 'fang',
		offense: 10,
		defense: 5,
	},
	display: {
		width: 160,
		height: 210,
		'offset-x': 15,
		'offset-y': -165,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Bad Doggie',
			desc: "Bites an adjacent inline enemy that's unfortunate to be there at turn start.",
			info: '12 pierce damage + 10 crush damage.',
			upgrade: 'Also bites before turn ends.',
			affectedByMatSickness: true,
			damages: {
				pierce: 12,
				crush: 10,
			},
		},

		{
			title: 'Metal Hand',
			desc: 'Harms nearby foe by using one of the two fearsome prosthetic heavy limbs.',
			info: '12 crush + 8 shock damage per attack.',
			upgrade: 'Steals up to 8 energy points.',
			damages: {
				crush: 12,
				shock: 8,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Rocket Launcher',
			desc: 'Fires up to 3 missiles that travel long distances, striking individual targets.',
			info: '10 crush + 10 burn damage per rocket.',
			upgrade: 'Energy cost is reduced by 10.',
			damages: {
				crush: 10,
				burn: 10,
			},
			costs: {
				energy: 40,
			},
		},
		{
			title: 'Target Locking',
			desc: "Two of the rockets that didn't hit this round are redirected to a new target.",
			info: 'This attack counts as a single strike.',
			upgrade: 'All rockets are being used.',
			damages: {
				crush: 10,
				burn: 10,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
