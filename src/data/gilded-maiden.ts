import type { Unit } from '../data';

export const gildedMaiden: Unit = {
	id: 'rmrqt36',
	name: 'Gilded Maiden',
	playable: false,
	level: 5,
	realm: 'A',
	size: 1,
	set: 'α',
	vitals: {
		health: 100,
		regrowth: 4,
		endurance: 25,
		energy: 105,
		meditation: 35,
		initiative: 40,
		offense: 11,
		defense: 17,
		movement: 4,
	},
	masteries: {
		pierce: 10,
		slash: 10,
		crush: 10,
		shock: 0,
		burn: 8,
		frost: 6,
		poison: 4,
		sonic: 3,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Midas Blessing',
			desc: 'Every 5th melee hit taken, the attacking unit is turned to gold for a whole round.',
			info: 'Units remain golden even if attacked.',
			upgrade: 'Own attacks can turn to gold.',
		},
		{
			title: 'Ruby Sceptre',
			desc: 'Pokes nearby foe using the neat staff. This attack has 1 hex extended reach.',
			info: '12 crush + 5 pure damage per attack.',
			upgrade: 'Regains up to 5 health on hit.',
			damages: {
				crush: 12,
				pure: 5,
			},
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Winged Sphere',
			desc: 'Heals an ally or damages an enemy that is at the target location after one round.',
			info: '30 heal for ally or burn damage to a foe.',
			upgrade: '5 area damage / heal on miss.',
			damages: {
				burn: 30,
			},
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Searing Light',
			desc: 'Conjures an energy beam that causes multiple burning hits to first unit met.',
			info: '2 hits x 13 burn damage every attack',
			upgrade: 'One extra burn damage hit.',
			damages: {
				burn: 15,
			},
			costs: {
				energy: 40,
			},
		},
	],
};
