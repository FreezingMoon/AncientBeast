import type { Unit } from '../data';

export const uncleFungus: Unit = {
	id: 'esh0arl',
	name: 'Uncle Fungus',
	playable: true,
	level: 3,
	realm: 'G',
	size: 2,
	set: 'α',
	vitals: {
		health: 113,
		regrowth: 4,
		endurance: 36,
		energy: 55,
		meditation: 45,
		initiative: 90,
		offense: 12,
		defense: 4,
		movement: 2,
	},
	masteries: {
		pierce: 5,
		slash: 5,
		crush: 5,
		shock: 3,
		burn: 4,
		frost: 6,
		poison: 12,
		sonic: 5,
		mental: 3,
	},
	drop: {
		name: 'frog leg',
		energy: 10,
		movement: 1,
	},
	display: {
		width: 165,
		height: 195,
		'offset-x': 2,
		'offset-y': -142,
	},
	animation: {
		walk_speed: 360,
	},
	ability_info: [
		{
			title: 'Toxic Spores',
			desc: 'Any melee range enemy attackers will have their regrowth stat reduced a bit.',
			info: '-1 regrowth stat debuff that can stack.',
			upgrade: 'Hitting a foe will debuff too.',
			effects: [
				{
					regrowth: -1,
				},
			],
		},
		{
			title: 'Supper Chomp',
			desc: 'Takes a huge bite out of nearby foe, restoring the same amount of health.',
			info: '20 pierce damage, as regrowth too.',
			upgrade: 'Instant healing until full.',
			effects: [
				{
					special: '100% of damage as %regrowth%',
				},
			],
			damages: {
				pierce: 20,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Frogger Jump',
			desc: 'Leaps in straight line over any traps, gaining bonus offense after jumping.',
			info: '+25 offense for next hit after landing.',
			upgrade: 'Leaps units or jumps twice.',
			effects: [
				{
					offense: 25,
				},
			],
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Sabre Kick',
			desc: 'Strikes a nearby foe using feet claws, doing nice versatile physical damage.',
			info: '18 pierce + 12 slash + 6 crush damage.',
			upgrade: 'Adds 1 hexagon knockback.',
			damages: {
				pierce: 18,
				slash: 12,
				crush: 6,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
