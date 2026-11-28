import type { Unit } from '../data';

export const greedyKnight: Unit = {
	id: 'gtirzv9',
	name: 'Greedy Knight',
	playable: false,
	level: 4,
	realm: 'A',
	size: 1,
	set: 'α',
	vitals: {
		health: 100,
		regrowth: 3,
		endurance: 40,
		energy: 70,
		meditation: 3,
		initiative: 70,
		offense: 14,
		defense: 19,
		movement: 3,
	},
	masteries: {
		pierce: 9,
		slash: 9,
		crush: 9,
		shock: 0,
		burn: 5,
		frost: 5,
		poison: 2,
		sonic: 1,
		mental: 7,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Bronze Armor',
			desc: 'All incoming pierce, slash and crush types of damage are greatly reduced.',
			info: '+15% physical resistance to damage.',
			upgrade: 'Double physical resistance.',
		},
		{
			title: 'Brass Mace',
			desc: 'Does versatile damage to nearby foe.',
			info: '11 pierce + 10 crush + 9 slash damage.',
			upgrade: '+3 damage for each source.',
			damages: {
				pierce: 11,
				crush: 10,
				slash: 9,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Lion Thrust',
			desc: 'Runs very fast towards an inline foe for up to 5 hexagons, greatly terrorizing it.',
			info: '20 mental damage when reaching foe.',
			upgrade: '20% extra offense / hexagon.',
			damages: {
				mental: 20,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Defensive Stance',
			desc: 'Will be extra vigilant, better protecting himself from attacks until the next turn.',
			info: 'Reduces 9 damage from incoming hits.',
			upgrade: 'Will stop penetrating attacks.',
			costs: {
				energy: 30,
			},
		},
	],
};
