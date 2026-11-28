import type { Unit } from '../data';

export const troglodyte: Unit = {
	id: 'tohzek3',
	name: 'Troglodyte',
	playable: false,
	level: 4,
	realm: 'P',
	size: 3,
	set: 'α',
	vitals: {
		health: 110,
		regrowth: 2,
		endurance: 60,
		energy: 90,
		meditation: 2,
		initiative: 10,
		offense: 7,
		defense: 5,
		movement: 3,
	},
	masteries: {
		pierce: 3,
		slash: 3,
		crush: 3,
		shock: 3,
		burn: 3,
		frost: 3,
		poison: 3,
		sonic: 10,
		mental: 20,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Fearsome Look',
			desc: 'Makes nearby attackers believe that they get damaged back in the process.',
			info: '10 mental damage per each melee hit.',
			upgrade: 'Does 5 pierce damage as well.',
		},
		{
			title: 'Tongue Poke',
			desc: 'Hits nearby foe, crushing it if melee or pierces it if it is one hexagon distant.',
			info: '20 pierce or crush damage on attack',
			upgrade: 'Strikes second foe if killing.',
			damages: {
				pierce: 20,
				crush: 10,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Subliminal Shout',
			desc: 'Shock waves that affect a large area, doing less damage the further away.',
			info: '10 sonic damage over 15 hexagons.',
			upgrade: '',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Psychic Blast',
			desc: 'Focuses the power of mind in order to attack foes up to 4 hexagons distance.',
			info: '18 mental damage over 7 hexagons.',
			upgrade: '',
			costs: {
				energy: 30,
			},
		},
	],
};
