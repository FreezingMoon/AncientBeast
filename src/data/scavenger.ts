import type { Unit } from '../data';

export const scavenger: Unit = {
	id: 'jx0zj68',
	name: 'Scavenger',
	playable: true,
	level: 3,
	realm: 'P',
	size: 2,
	set: 'α',
	vitals: {
		health: 80,
		regrowth: 2,
		endurance: 30,
		energy: 106,
		meditation: 30,
		initiative: 70,
		offense: 1,
		defense: 8,
		movement: 7,
	},
	masteries: {
		pierce: 7,
		slash: 7,
		crush: 3,
		shock: 5,
		burn: 7,
		frost: 7,
		poison: 8,
		sonic: 6,
		mental: 6,
	},
	drop: {
		name: 'feather',
		initiative: 15,
		movement: 1,
		defense: 2,
	},
	movementType: 'flying',
	afterimages: true,
	animation: {
		walk_speed: 180,
	},
	display: {
		width: 195,
		height: 205,
		'offset-x': 0,
		'offset-y': -160,
	},
	ability_info: [
		{
			title: 'Wing Feathers',
			desc: 'Can fly to available locations within movement range, avoiding obstacles.',
			info: 'Safely travel towards new locations.',
			upgrade: 'Stores unused movement.',
		},
		{
			title: 'Slicing Pounce',
			desc: 'Slashes nearby foe using its claws.',
			info: '12 slash damage done every strike.',
			upgrade: '-1 offense debuff per hit.',
			damages: {
				slash: 12,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Escort Service',
			desc: 'Carries over a frontal or rear small or medium unit to a free inline location.',
			info: 'Distance based on movement points.',
			upgrade: 'Can also move large units.',
			costs: {
				energy: 0,
				movement: '1-2 points per hexagon',
			},
			animation_data: {
				duration: 500,
				delay: 500,
			},
		},
		{
			title: 'Deadly Toxin',
			desc: 'Bites a nearby enemy and poisons it, taking damage every turn until dead.',
			info: '12 pierce & 8 poison damage per turn.',
			upgrade: 'Poison damages since bite.',
			damages: {
				pierce: 12,
				poison: 8,
			},
			costs: {
				energy: 46,
			},
		},
	],
};
