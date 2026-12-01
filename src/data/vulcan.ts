import type { Unit } from '../data';

export const vulcan: Unit = {
	id: 'txgz07y',
	name: 'Vulcan',
	playable: false,
	level: 5,
	realm: 'L',
	size: 2,
	set: 'α',
	vitals: {
		health: 155,
		regrowth: 2,
		endurance: 65,
		energy: 84,
		meditation: 4,
		initiative: 35,
		offense: 7,
		defense: 11,
		movement: 2,
	},
	masteries: {
		pierce: 8,
		slash: 8,
		crush: 8,
		shock: 8,
		burn: 10,
		frost: 0,
		poison: 5,
		sonic: 3,
		mental: 0,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Ragnarok Day',
			desc: 'Before dying, will bombard the whole battlefield after one complete round.',
			info: '5 crush + 15 burn damage to all units.',
			upgrade: 'Does double damage now.',
		},
		{
			title: 'Frying Stare',
			desc: "Stares and splashes a nearby foe unit. Reduces the target's burn stat by two.",
			info: '20 burn damage & -2 burn stat debuff.',
			upgrade: '-2 burn stat to inline enemy.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Volcanic Artillery',
			desc: 'Fires 3 rocks that will hit target spots with delay, damaging units or ground.',
			info: '10 crush + 5 burn damage or fissures.',
			upgrade: 'Ignores 1/3 target defense.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Violent Fissures',
			desc: 'Stomps the hexagons under, creating fissures and also erupts existing ones.',
			info: '10 burn damage to all units on fissures.',
			upgrade: 'Surrounded spots also crack.',
			costs: {
				energy: 25,
			},
		},
	],
};
