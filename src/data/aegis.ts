import type { Unit } from '../data';

export const aegis: Unit = {
	id: '35rh20l',
	name: 'Aegis',
	playable: false,
	level: 5,
	realm: 'P',
	size: 3,
	set: 'α',
	vitals: {
		health: 160,
		regrowth: 6,
		endurance: 110,
		energy: 70,
		meditation: 15,
		initiative: 20,
		offense: 8,
		defense: 20,
		movement: 3,
	},
	masteries: {
		pierce: 7,
		slash: 7,
		crush: 7,
		shock: 1,
		burn: 4,
		frost: 1,
		poison: 1,
		sonic: 1,
		mental: 8,
	},
	animation: {
		walk_speed: 400,
	},
	ability_info: [
		{
			title: 'Hard Headed',
			desc: 'Frontal attacks cause way less damage.',
			info: '10 points frontal hit damage reduction',
			upgrade: '',
		},
		{
			title: 'Lash Master',
			desc: 'Slashes nearby foe using tongue, reducing its initiative for two turns.',
			info: '20 slash damage & -20 initiative stat',
		},
		{
			title: 'Double Slap',
			desc: 'Strikes up to two frontal nearby units that are positioned next to each other.',
			info: '20 crush damage to each unit being hit',
			upgrade: '',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Meteor Slam',
			desc: 'Regurgitates a sphere and throws it at any location within 8 hexagons range.',
			info: '20 crush + 10 burn damage per strike',
			upgrade: '',
			costs: {
				energy: 30,
			},
		},
	],
};
