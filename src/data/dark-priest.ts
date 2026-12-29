import type { Unit } from '../data';

export const darkPriest: Unit = {
	id: '71hfe86',
	name: 'Dark Priest',
	playable: true,
	level: '-',
	realm: '-',
	size: 1,
	set: '',
	vitals: {
		health: 100,
		regrowth: 1,
		endurance: 60,
		energy: 100,
		meditation: 25,
		initiative: 50,
		offense: 3,
		defense: 3,
		movement: 2,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 2,
		shock: 2,
		burn: 2,
		frost: 2,
		poison: 2,
		sonic: 2,
		mental: 30,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 108,
		height: 200,
		'offset-x': 0,
		'offset-y': -164,
	},
	ability_info: [
		{
			title: 'Plasma Field',
			desc: 'Protects from most harmful abilities when the unit is not currently active.',
			info: '-1 plasma for each countered attack.',
			upgrade: '9 pure damage counter hit.',
			costs: {
				plasma: 1,
				special: 'per countered attack',
			},
			requirements: {
				plasma: 1,
			},
		},
		{
			title: 'Electro Shocker',
			desc: 'Does shock damage to a nearby unit. More effective versus larger enemies.',
			info: '12 shock damage × unit hexagon size.',
			upgrade: 'The range is increased to 4.',
			damages: {
				shock: '12 × creature size',
			},
			costs: {
				energy: 20,
			},
			range: {
				regular: 3,
				upgraded: 4,
			},
		},
		{
			title: 'Disruptor Beam',
			desc: 'Does pure damage to a nearby unit, based on its missing health points.',
			info: 'Plasma cost is equal to the unit size.',
			upgrade: 'Minimum 40 pure damage.',
			requirements: {
				plasma: 2,
				energy: 20,
			},
			damages: {
				pure: '25 + missing health',
			},
			costs: {
				energy: 20,
				plasma: 'target unit size',
			},
			range: {
				regular: 3,
				upgraded: 3,
			},
		},
		{
			title: 'Godlet Printer',
			desc: 'Materializes a unit within 4 hexagons that will serve and obey given orders.',
			info: "Plasma cost equals unit's size + level.",
			upgrade: 'Range becomes 6 hexagons.',
			costs: {
				energy: 20,
				plasma: 'unit size + level',
			},
		},
	],
};
