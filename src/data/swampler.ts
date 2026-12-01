import type { Unit } from '../data';

export const swampler: Unit = {
	id: '8fzygrp',
	name: 'Swampler',
	playable: true,
	level: 2,
	realm: 'G',
	size: 1,
	set: 'α',
	vitals: {
		health: 75,
		regrowth: 5,
		endurance: 60,
		energy: 70,
		meditation: 20,
		initiative: 65,
		offense: 2,
		defense: 4,
		movement: 9,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 2,
		shock: 2,
		burn: 2,
		frost: 2,
		poison: 8,
		sonic: 3,
		mental: 1,
	},
	drop: {
		name: 'water lily',
		energy: 5,
		meditation: 5,
		poison: 3,
	},
	afterimages: true,
	animation: {
		walk_speed: 300,
	},
	display: {
		width: 130,
		height: 120,
		'offset-x': 0,
		'offset-y': -100,
	},
	ability_info: [
		{
			title: 'Natural Habitat',
			desc: 'Initial spot where resting after the first turn will become his own swamp home.',
			info: '+22 Poison mastery bonus while inside.',
			upgrade: '+20 regrowth bonus at home.',
		},
		{
			title: 'Rabid Nip',
			desc: 'Sink poisonous teeth into nearby foe, effect which will linger for three turns.',
			info: '10 pierce + 6 poison damage on attack.',
			upgrade: 'negative regrowth for 1 turn.',
			damages: {
				pierce: 10,
				poison: 6,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Bad Breath',
			desc: 'Stinks up to three adjacent hexagons, making clouds that remain a few turns.',
			info: '10 poison damage, toxicity for 3 turns.',
			upgrade: 'toxic clouds that last 6 turns.',
			damages: {
				poison: 10,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Goo Sneeze',
			desc: 'Expels germs on an enemy, which will become very contagious when active.',
			info: '4 crush + 6 poison damage contagion.',
			upgrade: '6 poison at turn start as well.',
			damages: {
				crush: 4,
				poison: 6,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
