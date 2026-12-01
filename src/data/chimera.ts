import type { Unit } from '../data';

export const chimera: Unit = {
	id: 'g76z9hi',
	name: 'Chimera',
	playable: true,
	level: 6,
	realm: 'P',
	size: 3,
	set: 'α',
	vitals: {
		health: 182,
		regrowth: 12,
		endurance: 38,
		energy: 96,
		meditation: 48,
		initiative: 40,
		offense: 7,
		defense: 5,
		movement: 4,
	},
	masteries: {
		pierce: 8,
		slash: 8,
		crush: 8,
		shock: 4,
		burn: 6,
		frost: 8,
		poison: 8,
		sonic: 15,
		mental: 12,
	},
	drop: {
		name: 'bat wing',
		initiative: 5,
		movement: 2,
		sonic: 4,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 300,
		height: 220,
		'offset-x': -12,
		'offset-y': -183,
	},
	ability_info: [
		{
			title: 'Cyclic Duality',
			desc: 'Even when becoming fatigued, can still recharge up to half of meditation stat.',
			info: 'This works with the existing unit stats.',
			upgrade: 'Half regrowth regeneration.',
		},
		{
			title: 'Tooth Fairy',
			desc: 'Both heads sink their teeth into a nearby enemy target, damaging it.',
			info: '16 crush damage, single hit attack.',
			upgrade: 'This attack will hit twice.',
			damages: {
				crush: 16,
			},
			costs: {
				energy: 32,
			},
		},
		{
			title: 'Disturbing Sound',
			desc: "Sings a very powerful musical note that doesn't get stopped by any dying units.",
			info: '21 sonic damage that continues on kill.',
			upgrade: '+9 sonic damage when killing.',
			damages: {
				sonic: 21,
			},
			costs: {
				energy: 31,
			},
		},
		{
			title: 'Battering Ram',
			desc: 'Knocks a nearby unit up to 3 hexagons, launching it into the next one and so on.',
			info: '15 crush damage & push that diminish.',
			upgrade: 'Consistent damage and push.',
			damages: {
				crush: 15,
			},
			costs: {
				energy: 33,
			},
		},
	],
};
