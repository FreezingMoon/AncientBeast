import type { Unit } from '../data';

export const asher: Unit = {
	id: 'y88uzag',
	name: 'Asher',
	playable: true,
	level: 1,
	realm: 'L',
	size: 2,
	set: 'α',
	vitals: {
		health: 65,
		regrowth: 1,
		endurance: 15,
		energy: 90,
		meditation: 45,
		initiative: 111,
		offense: 3,
		defense: 5,
		movement: 1,
	},
	masteries: {
		pierce: 3,
		slash: 3,
		crush: 3,
		shock: 9,
		burn: 9,
		frost: 4,
		poison: 5,
		sonic: 1,
		mental: 1,
	},
	drop: {
		name: 'plasma ball',
		energy: 6,
		initiative: 10,
		shock: 5,
		burn: 5,
		plasma: 1,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 185,
		height: 124,
		'offset-x': 0,
		'offset-y': -80,
	},
	ability_info: [
		{
			title: 'Heat Haze',
			desc: 'Nearby foes have their offense stat reduced, dealing way less damage.',
			info: '-25% offensive debuff while adjacent.',
			upgrade: 'Hits on them do 3 extra burn.',
		},
		{
			title: 'Glowing Eye',
			desc: 'Fries any targeted nearby foe, can also hit the smaller ones from sides as well.',
			info: '15 burn adjacent damage, any target.',
			upgrade: "Nullifies target's meditation.",
			damages: {
				burn: 15,
			},
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Covert Strike',
			desc: 'Reaches any foe within 5 hexagons by digging with its tentacles, surprising it.',
			info: '21 pierce damage, 1/4 defense ignored.',
			upgrade: "Depletes target's movement.",
			damages: {
				pierce: 21,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Crashing Globe',
			desc: 'Catapults a delayed plasma ball to fall at any targeted combat field location.',
			info: '20 crush damage + 10 shock per strike.',
			upgrade: 'Leaves a fire trap if it misses.',
			damages: {
				crush: 20,
				shock: 10,
				burn: 10,
			},
			costs: {
				energy: 30,
			},
		},
	],
};
