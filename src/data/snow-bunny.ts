import type { Unit } from '../data';

export const snowBunny: Unit = {
	id: 'kdvpt9g',
	name: 'Snow Bunny',
	playable: true,
	level: 1,
	realm: 'S',
	size: 1,
	set: 'α',
	vitals: {
		health: 55,
		regrowth: 4,
		endurance: 20,
		energy: 75,
		meditation: 25,
		initiative: 35,
		offense: 2,
		defense: 1,
		movement: 2,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 3,
		shock: 3,
		burn: 1,
		frost: 8,
		poison: 0,
		sonic: 0,
		mental: 0,
	},
	drop: {
		name: 'carrot',
		health: 4,
		energy: 2,
		initiative: 10,
		poison: 3,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 95,
		height: 135,
		'offset-x': -5,
		'offset-y': -100,
	},
	ability_info: [
		{
			title: 'Bunny Hop',
			desc: 'Moves away one hexagon from first enemy that comes nearby frontally.',
			info: 'Works only once every game round.',
			upgrade: 'Can leap twice each round.',
			affectedByMatSickness: true,
		},
		{
			title: 'Big Pliers',
			desc: 'Dents nearby foe using his big teeth, doing a small mixture of damage to it.',
			info: '4 pierce + 6 slash + 8 crush hit damage.',
			upgrade: 'Pure damage vs frozen foes.',
			damages: {
				pierce: 4,
				slash: 6,
				crush: 8,
			},
			costs: {
				energy: 18,
			},
		},
		{
			title: 'Blowing Wind',
			desc: 'Pushes away any unit for several hexagons, depending on its size.',
			info: 'Range = 6 hexagons - creature size.',
			upgrade: 'No penalty vs frozen foes.',
			effects: [
				{
					special: 'Size based unit push.',
				},
			],
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Freezing Spit',
			desc: 'Spits distant target with cold saliva. Bonus damage is based on distance.',
			info: '10 frost + 3 crush damage / hexagon.',
			upgrade: 'Freezes foe at melee range.',
			damages: {
				crush: 3,
				frost: 10,
			}, // frost is flat; crush scales with empty-hex distance (0 at melee)
			costs: {
				energy: 25,
			},
		},
	],
};
