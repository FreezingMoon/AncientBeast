import type { Unit } from '../data';

export const deepBeauty: Unit = {
	id: 'f4sz63y',
	name: 'Deep Beauty',
	playable: false,
	level: 3,
	realm: 'S',
	size: 2,
	set: 'α',
	vitals: {
		health: 120,
		regrowth: 21,
		endurance: 40,
		energy: 60,
		meditation: 10,
		initiative: 30,
		offense: 5,
		defense: 5,
		movement: 2,
	},
	masteries: {
		pierce: 4,
		slash: 1,
		crush: 2,
		shock: 2,
		burn: 0,
		frost: 10,
		poison: 8,
		sonic: 4,
		mental: 12,
	},
	animation: {
		walk_speed: 300,
	},
	ability_info: [
		{
			title: 'Sea Horse',
			desc: 'Meditation stat will be highly increased if being at full health, restoring energy.',
			info: '15 extra meditation points if full health.',
			upgrade: 'Can now fully restore energy.',
		},
		{
			title: 'Sea Serpent',
			desc: 'Hits a nearby area using its large tail, doing area damage over 2 hexagons.',
			info: '8 pierce + 8 frost damage, has 2 range.',
			upgrade: 'Increased area & range by 1.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Tsunami Surge',
			desc: 'Unleashes a very powerful water wave that will travel inline to hit first target.',
			info: '16 crush + 16 frost damage done inline.',
			upgrade: 'Will continue if it kills target.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Mirror Image',
			desc: 'Creates a duplicate of an unit that will only have 1 health and die after a turn.',
			info: "Usable within target's adjacent space.",
			upgrade: 'Lasts until original unit dies.',
			costs: {
				energy: 40,
			},
		},
	],
};
