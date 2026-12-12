import type { Unit } from '../data';

export const spikes: Unit = {
	id: 'hl7irat',
	name: 'Spikes',
	playable: false,
	level: 6,
	realm: 'E',
	size: 2,
	set: 'α',
	vitals: {
		health: 211,
		regrowth: 2,
		endurance: 80,
		energy: 70,
		meditation: 20,
		initiative: 45,
		offense: 15,
		defense: 23,
		movement: 5,
	},
	masteries: {
		pierce: 12,
		slash: 12,
		crush: 12,
		shock: 10,
		burn: 8,
		frost: 8,
		poison: 10,
		sonic: 8,
		mental: 0,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Spiked Fence',
			desc: 'Melee attackers get severly punished, receiving some of the damage as well.',
			info: '1/4 melee damage returned (piercing).',
			upgrade: '1/3 melee damage returned.',
		},
		{
			title: 'Trident Forehead',
			desc: 'Pokes a nearby foe with its forehead, +100% damage if hitting the same way.',
			info: '15 pierce damage done per attack.',
			upgrade: '+150% spot bonus damage.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Crocodile Clip',
			desc: 'Bite cripples nearby foe for one round, increasing ability energy cost by 10%.',
			info: '10% of target total health as damage.',
			upgrade: '20% increase of energy cost.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Circular Saw',
			desc: 'Travels in a straight line up to seven hexagons, cutting through all units.',
			info: '12 pierce + 12 slash damage on hit.',
			upgrade: 'Can return to initial spot.',
			costs: {
				energy: 40,
			},
		},
	],
};
