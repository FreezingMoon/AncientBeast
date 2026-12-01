import type { Unit } from '../data';

export const missCreeper: Unit = {
	id: 'wc9nayx',
	name: 'Miss Creeper',
	playable: true,
	level: 4,
	realm: 'G',
	size: 1,
	set: 'α',
	vitals: {
		health: 165,
		regrowth: 22,
		endurance: 33,
		energy: 80,
		meditation: 3,
		initiative: 80,
		offense: 17,
		defense: 4,
		movement: 1,
	},
	masteries: {
		pierce: 6,
		slash: 3,
		crush: 9,
		shock: 1,
		burn: 1,
		frost: 1,
		poison: 7,
		sonic: 7,
		mental: 18,
	},
	drop: {
		name: 'tentacle',
		regrowth: 5,
		initiative: 8,
		crush: 4,
		mental: 6,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 90,
		height: 208,
		'offset-x': 0,
		'offset-y': -170,
	},
	ability_info: [
		{
			title: 'Muscous Pillar',
			desc: 'Any nearby killed units restore health based on their own total amount pool.',
			info: '20% of maximum health stat recovery.',
			upgrade: 'Doubles the recovery bonus.',
		},
		{
			title: 'Carving Nails',
			desc: 'Claw swipe gesture on a nearby foe, that cuts deeper with each new blow.',
			info: '8 pierce + 8 slash, multiplies each hit.',
			upgrade: 'Restores 8 health each poke.',
			damages: {
				pierce: 8,
				slash: 8,
			},
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Fatal Attraction',
			desc: 'Mental ability causes target foe to approach her at the start of its turn.',
			info: 'Effectiveness = mental difference.',
			upgrade: 'Debuffs mental mastery.',
			costs: {
				energy: 20,
			},
			range: {
				regular: 6,
				upgraded: 10,
			},
		},
		{
			title: 'Tendril Feet',
			desc: 'All nearby foes have their movement restrained and take a bit of damage.',
			info: '20 crush damage and no movement.',
			upgrade: 'Disables ability upgrades.',
			damages: {
				crush: 20,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
