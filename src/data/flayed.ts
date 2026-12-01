import type { Unit } from '../data';

export const flayed: Unit = {
	id: 'f3f55v4',
	name: 'Flayed',
	playable: false,
	level: 4,
	realm: 'W',
	size: 2,
	set: 'β',
	vitals: {
		health: 128,
		regrowth: 20,
		endurance: 38,
		energy: 60,
		meditation: 5,
		initiative: 60,
		offense: 17,
		defense: 10,
		movement: 4,
	},
	masteries: {
		pierce: 5,
		slash: 5,
		crush: 5,
		shock: 4,
		burn: 3,
		frost: 2,
		poison: 0,
		sonic: 3,
		mental: 2,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Half Full',
			desc: 'Can regenerate health up to double. Maximum health is still the initial one.',
			info: '',
		},
		{
			title: 'Limb Scythe',
			desc: 'Slashes a nearby foe, causing it to hemorrhage, losing health if moving.',
			info: '15 slash damage, -5 health / hexagon',
			damages: {
				slash: 15,
			},
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Sangvine Puke',
			desc: "Target's regrowth becomes lowered if it's a foe or increased if it's an ally.",
			info: '+/- 20 regrowth change for a round',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Symbiotic Tumor',
			desc: 'Engulfs body into a meat cocoon. Current turn is ended by this ability.',
			info: '200% bonus defense and regrowth',
			costs: {
				energy: 30,
			},
		},
	],
};
