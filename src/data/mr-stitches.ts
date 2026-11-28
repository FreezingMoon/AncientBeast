import type { Unit } from '../data';

export const mrStitches: Unit = {
	id: '4l1zee0',
	name: 'Mr. Stitches',
	playable: false,
	level: 1,
	realm: 'E',
	size: 1,
	set: 'α',
	vitals: {
		health: 100,
		regrowth: 0,
		endurance: 1,
		energy: 70,
		meditation: 10,
		initiative: 130,
		offense: 2,
		defense: 2,
		movement: 5,
	},
	masteries: {
		pierce: 10,
		slash: 0,
		crush: 10,
		shock: 14,
		burn: 0,
		frost: 10,
		poison: 10,
		sonic: 10,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Self Sewing',
			desc: 'Partially repairs itself if not taking any damage at all for a whole game round.',
			info: '10% of total health recovered / round',
		},
		{
			title: 'Razor Blade',
			desc: 'Slices a nearby foe, keeping a sample.',
			info: '15 slash damage on every single strike',
			damages: {
				slash: 15,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Terrifying Stance',
			desc: 'Causes a nearby foe to not be able to target Mr. Stitches directly for a turn.',
			info: '',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Voodoo Doll',
			desc: 'Stabs itself, doing mental damage to any of the previously attacked units.',
			info: '20 mental damage to sampled foes',
			damages: {
				mental: 20,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
