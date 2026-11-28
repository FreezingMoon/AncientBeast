import type { Unit } from '../data';

export const blueShrimp: Unit = {
	id: 'wfhvdy8',
	name: 'Blue Shrimp',
	playable: false,
	level: 2,
	realm: 'S',
	size: 3,
	set: 'α',
	vitals: {
		health: 95,
		regrowth: 3,
		endurance: 52,
		energy: 60,
		meditation: 8,
		initiative: 20,
		offense: 1,
		defense: 1,
		movement: 3,
	},
	masteries: {
		pierce: 1,
		slash: 1,
		crush: 1,
		shock: 1,
		burn: 1,
		frost: 1,
		poison: 1,
		sonic: 1,
		mental: 2,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Evolved Organs',
			desc: 'Recovers 30% of health lost only from the last hit taken when the turn starts.',
			info: 'This ability also works when fatigued.',
			upgrade: 'Up to 50% health recovered.',
		},
		{
			title: 'Squidish Head',
			desc: 'Chews on a nearby enemy, stealing its meditation stat points for a single turn.',
			info: '25 crush damage and meditation steal.',
			upgrade: 'Stolen points bypass fatigue.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Amazing Lasso',
			desc: 'Binds together with a nearby enemy, denying it to move apart too far away.',
			info: 'Up to 3 hexagons maximum distance.',
			upgrade: 'Works against abilities too.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Cloned Embryo',
			desc: 'Creates an exact duplicate of current self that has the initiative stat linked.',
			info: 'Can be used on a clone to switch to it.',
			upgrade: 'Switching costs no energy.',
			costs: {
				energy: 40,
			},
		},
	],
};
