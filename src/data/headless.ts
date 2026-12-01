import type { Unit } from '../data';

export const headless: Unit = {
	id: '7f25qxk',
	name: 'Headless',
	playable: true,
	level: 4,
	realm: 'W',
	size: 2,
	set: 'α',
	vitals: {
		health: 145,
		regrowth: 7,
		endurance: 34,
		energy: 78,
		meditation: 26,
		initiative: 18,
		offense: 11,
		defense: 6,
		movement: 5,
	},
	masteries: {
		pierce: 4,
		slash: 4,
		crush: 4,
		shock: 5,
		burn: 0,
		frost: 0,
		poison: 0,
		sonic: 8,
		mental: 0,
	},
	drop: {
		name: 'yellow pepper',
		health: 3,
		regrowth: 2,
		energy: 4,
	},
	display: {
		width: 175,
		height: 215,
		'offset-x': 4,
		'offset-y': -180,
	},
	animation: {
		walk_speed: 300,
	},
	ability_info: [
		{
			title: 'Larva Infest',
			desc: 'Strikes any rear foe at start & end of turn, infesting it with a big parasite.',
			info: '-5 endurance stat debuff, stackable.',
			upgrade: 'Instantly fatigues enemy.',
			effects: [
				{
					special: '-5 %endurance% debuff, stackable.',
				},
			],
		},
		{
			title: 'Cartilage Dagger',
			desc: 'Hits nearby unit using frontal blade. Double damage if the foe is fatigued.',
			info: '11 pierce damage × 2 vs fatigued foe.',
			upgrade: 'Extra endurance is damage.',
			damages: {
				special: '11%pierce% × 2 if target is fatigued.',
			},
			costs: {
				energy: 16,
			},
		},
		{
			title: 'Whip Move',
			desc: 'Grasps a distant unit, pulling close to each other based on their relative size.',
			info: 'Between 2 and 6 hexagons pull range.',
			upgrade: '+2 maximum range increase.',
			effects: [
				{
					special: '2 to 6 hexagons pull range.',
				},
			],
			costs: {
				energy: 20,
			},
			range: {
				minimum: 3,
				regular: 6,
				upgraded: 8,
			},
		},
		{
			title: 'Boomerang Tool',
			desc: 'Forms a new weapon out of blades and throws it away 6 hexagons, returning.',
			info: '9 slash damage done over 9 hexagons.',
			upgrade: 'Damage is done per hexagon.',
			damages: {
				special: '9%slash% over 9 hexagons.',
			},
			costs: {
				energy: 24,
			},
		},
	],
};
