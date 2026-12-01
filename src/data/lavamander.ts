import type { Unit } from '../data';

export const lavamander: Unit = {
	id: '0749y2n',
	name: 'Lavamander',
	playable: false,
	level: 6,
	realm: 'L',
	size: 3,
	set: 'α',
	vitals: {
		health: 180,
		regrowth: 2,
		endurance: 25,
		energy: 90,
		meditation: 6,
		initiative: 30,
		offense: 4,
		defense: 4,
		movement: 3,
	},
	masteries: {
		pierce: 2,
		slash: 2,
		crush: 2,
		shock: 3,
		burn: 7,
		frost: 1,
		poison: 2,
		sonic: 1,
		mental: 5,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Gore Lusting',
			desc: 'Each successful hit increases both the offense and burn stats a single point.',
			info: '1 offense stat & 1 burn mastery on hit.',
			upgrade: 'The bonus is tripled on kills.',
		},
		{
			title: 'Crimson Kiss',
			desc: 'Bites a nearby foe, greatly weakening its defence capability for a single turn.',
			info: '10 pierce damage & -10 defense debuff.',
			upgrade: '-1 more defense debuff / hit.',
			costs: {
				energy: 10,
			},
		},
		{
			title: 'Unfriendly Fire',
			desc: 'Spits a projectile three hexagons away that can further bounce along the path.',
			info: '15 burn damage + 5 bonus / leaped unit.',
			upgrade: 'Double damage for direct hit.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Flaming Paw',
			desc: 'Strikes up to three frontal enemy units, attacking multiple times if less targets.',
			info: '9 slash + 9 burn damage, up to 3 strikes.',
			upgrade: 'Extra strike done to split foes.',
			costs: {
				energy: 20,
			},
		},
	],
};
