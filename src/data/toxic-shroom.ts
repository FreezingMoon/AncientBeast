import type { Unit } from '../data';

export const toxicShroom: Unit = {
	id: 'e2kph4d',
	name: 'Toxic Shroom',
	playable: false,
	level: 1,
	realm: 'G',
	size: 1,
	set: 'α',
	vitals: {
		health: 45,
		regrowth: 10,
		endurance: 20,
		energy: 70,
		meditation: 6,
		initiative: 20,
		offense: 3,
		defense: 5,
		movement: 4,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 4,
		shock: 1,
		burn: 2,
		frost: 5,
		poison: 10,
		sonic: 1,
		mental: 5,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Travel Waypoint',
			desc: 'Transfers to any location that is within movement range and also has roots on.',
			info: 'The action will take 1 movement point.',
			upgrade: 'Gains unlimited travel range.',
			details: ['Toxic Shroom can only travel between own or allied roots.'],
		},
		{
			title: 'Cap Knock',
			desc: 'Bumps its large cap into any nearby foe, damaging him and also pushing if little.',
			info: '10 crush damage + knockback if small.',
			upgrade: 'Strikes opposite side foe too.',
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Noxious Fumes',
			desc: 'Releases several toxic clouds that can be inhaled, persisting for two rounds.',
			info: '10 adjacent poison damage for 2 turns.',
			upgrade: '+1 round cloud persistency.',
			details: [
				'Toxic Shroom is immune to all fumes, but will destroy them when passing through.',
				'New fumes will completely override old ones when using this ability adjacent.',
			],
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Curling Roots',
			desc: 'Creates a small area of vines under self that alter the energy of all units on top.',
			info: '±6 energy points when own turn starts.',
			upgrade: 'Bonus for each spot affected.',
			costs: {
				energy: 20,
			},
		},
	],
};
