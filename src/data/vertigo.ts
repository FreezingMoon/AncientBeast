import type { Unit } from '../data';

export const vertigo: Unit = {
	id: 'cid3y3k',
	name: 'Vertigo',
	playable: false,
	level: 4,
	realm: 'E',
	size: 2,
	set: 'α',
	vitals: {
		health: 170,
		regrowth: 6,
		endurance: 60,
		energy: 145,
		meditation: 10,
		initiative: 50,
		offense: 1,
		defense: 11,
		movement: 3,
	},
	masteries: {
		pierce: 3,
		slash: 3,
		crush: 3,
		shock: 2,
		burn: 2,
		frost: 2,
		poison: 6,
		sonic: 8,
		mental: 10,
	},
	animation: {
		walk_speed: 500,
	},
	ability_info: [
		{
			title: 'Pestilence Bug',
			desc: 'All drops within 4 hexagons range are being picked at the beginning of turn.',
			info: '',
		},
		{
			title: 'Gnarled Staff',
			desc: 'Pokes nearby foe using wooden staff.',
			info: '15 crush damage, -5 crush stat debuff.',
			damages: {
				crush: 15,
			},
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Rock Shard',
			desc: 'Causes an obstable to erupt at an empty location within 6 hexagons.',
			info: 'It can be destroyed with only 2 hits.',
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Furious Twister',
			desc: 'Summons tornado that travels inline every round, bashing first creature.',
			info: '20 crush damage, 4 hexagons push.',
			damages: {
				crush: 20,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
