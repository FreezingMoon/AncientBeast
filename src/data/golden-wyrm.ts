import type { Unit } from '../data';

export const goldenWyrm: Unit = {
	id: '05faqvu',
	name: 'Golden Wyrm',
	playable: true,
	level: 7,
	realm: 'A',
	size: 3,
	set: 'α',
	vitals: {
		health: 225,
		regrowth: 5,
		endurance: 25,
		energy: 125,
		meditation: 25,
		initiative: 100,
		offense: 25,
		defense: 24,
		movement: 2,
	},
	masteries: {
		pierce: 20,
		slash: 20,
		crush: 20,
		shock: 5,
		burn: 20,
		frost: 5,
		poison: 10,
		sonic: 15,
		mental: 15,
	},
	drop: {
		name: 'lemon',
		energy: 15,
		movement: 1,
		initiative: 10,
		shock: 5,
	},
	animation: {
		walk_speed: 450,
	},
	display: {
		width: 335,
		height: 275,
		'offset-x': -40,
		'offset-y': -240,
	},
	ability_info: [
		{
			title: 'Battle Cry',
			desc: 'Roars at the beginning of the turn if took any damage in previous round.',
			info: '30 sonic damage to adjacent units.',
			upgrade: 'Only roars if nearby foes.',
		},
		{
			title: 'Executioner Axe',
			desc: "Slashes a nearby foe, instantly killing it if it's under a certain health threshold.",
			info: '30 slash damage, 45 health threshold.',
			upgrade: 'Usable again on killing strike.',
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Dragon Flight',
			desc: 'Travels to a nearby location passing over obstacles at no movement cost.',
			info: 'Flies to location within 10 hexagons.',
			upgrade: '+25 offense if hitting next.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Visible Stigmata',
			desc: 'Rapidly transfers up to 50 health points to a nearby allied unit, this is non lethal.',
			info: 'Usage requires being at least 51 health.',
			upgrade: '+10 regrowth bonus each use.',
			costs: {
				energy: 25,
			},
		},
	],
};
