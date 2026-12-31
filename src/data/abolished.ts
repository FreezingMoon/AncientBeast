import type { Unit } from '../data';

export const abolished: Unit = {
	id: '42ei5e6',
	name: 'Abolished',
	playable: true,
	level: 7,
	realm: 'P',
	size: 3,
	set: 'α',
	vitals: {
		health: 234,
		regrowth: 5,
		endurance: 26,
		energy: 156,
		meditation: 46,
		initiative: 110,
		offense: 7,
		defense: 6,
		movement: 2,
	},
	masteries: {
		pierce: 4,
		slash: 4,
		crush: 4,
		shock: 4,
		burn: 10,
		frost: 2,
		poison: 2,
		sonic: 6,
		mental: 8,
	},
	loot: {
		name: 'radish',
		health: 1,
		burn: 5,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 270,
		height: 277,
		'offset-x': 0,
		'offset-y': -235,
	},
	ability_info: [
		{
			title: 'Burning Spirit',
			desc: "Hits reduce the target's burn mastery, area attacks can be even more efficient.",
			info: '-1 burn mastery for every hexagon hit.',
			upgrade: '1 burn mastery to self on hit.',
		},
		{
			title: 'Fiery Touch',
			desc: 'Scratches and burns an enemy unit, able to reach up to 3 hexagons away.',
			info: '15 slash + 15 burn damage per attack.',
			upgrade: '6 range for the burn damage.',
			damages: {
				slash: 15,
				burn: 15,
			},
			costs: {
				energy: 30,
			},
			range: {
				regular: 3,
				upgraded: 6,
			},
		},
		{
			title: 'Bonfire Spring',
			desc: 'Relocates within 6 hexagons range, creating firewalls in both locations.',
			info: '6 x 10 burn damage per each hexagon.',
			upgrade: 'Increased range each usage.',
			effects: [
				{
					special: '10 %burn% damage per hex',
				},
			],
			damages: {
				burn: 10,
			},
			costs: {
				energy: 40,
			},
		},
		{
			title: 'Greater Pyre',
			desc: 'Meditates for a short period while causing burns to all adjacent units.',
			info: '20 burn damage nearby, hurts allies.',
			upgrade: 'Firewalls in empty spots.',
			damages: {
				burn: 20,
			},
			costs: {
				energy: 60,
			},
		},
	],
};
