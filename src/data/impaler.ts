import type { Unit } from '../data';

export const impaler: Unit = {
	id: '6mmg2ty',
	name: 'Impaler',
	playable: true,
	level: 5,
	realm: 'S',
	size: 3,
	set: 'α',
	vitals: {
		health: 190,
		regrowth: 13,
		endurance: 37,
		energy: 131,
		meditation: 31,
		initiative: 60,
		offense: 13,
		defense: 7,
		movement: 4,
	},
	masteries: {
		pierce: 5,
		slash: 2,
		crush: 4,
		shock: 20,
		burn: 3,
		frost: 18,
		poison: 18,
		sonic: 6,
		mental: 10,
	},
	drop: {
		name: 'fish',
		initiative: 5,
		frost: 5,
	},
	afterimages: true,
	animation: {
		walk_speed: 200,
	},
	display: {
		width: 225,
		height: 212,
		'offset-x': 28,
		'offset-y': -181,
	},
	ability_info: [
		{
			title: 'Electrified Hair',
			desc: 'Converts up to 1/4 of incoming shock damage into missing energy points.',
			info: 'Conversion happens even if fatigued.',
			upgrade: 'Overflowing energy heals.',
			effects: [
				{
					special: 'Converts ~25%%shock% into%energy%',
				},
			],
		},
		{
			title: 'Hasted Javelin',
			desc: 'Horn attack that restores all depleted movement points if it damages target.',
			info: '30 pierce damage & resets movement.',
			upgrade: 'Hit gains 10 poison damage.',
			damages: {
				special: '30%pierce%& movement reset',
			},
			damages1: {
				pierce: 30,
				poison: 10,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Poisonous Vine',
			desc: 'Tangles a foe within 2 radius for a turn, causing it some damage if it will move.',
			info: '25 poison damage triggered if moving.',
			upgrade: 'The vine will last indefinitely.',
			effects: [
				{
					special: '25 poison damage if moving',
				},
			],
			damages: {
				poison: 25,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Chain Lightning',
			desc: 'Releases a lightning bolt that will arch, shocking multiple adjacent creatures.',
			info: '20 shock damage that can arch nearby.',
			upgrade: 'It can jump 1 empty hexagon.',
			damages: {
				shock: 20,
			},
			costs: {
				energy: 40,
			},
		},
	],
};
