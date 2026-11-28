import type { Unit } from '../data';

export const gumble: Unit = {
	id: 'ne8wv53',
	name: 'Gumble',
	playable: true,
	level: 1,
	realm: 'P',
	size: 1,
	set: 'α',
	vitals: {
		health: 70,
		regrowth: 5,
		endurance: 50,
		energy: 70,
		meditation: 43,
		initiative: 35,
		offense: 4,
		defense: 6,
		movement: 3,
	},
	masteries: {
		pierce: 8,
		slash: 3,
		crush: 8,
		shock: 3,
		burn: 2,
		frost: 3,
		poison: 8,
		sonic: 12,
		mental: 4,
	},
	drop: {
		name: 'cherry',
		health: 1,
		energy: 1,
		mental: 4,
	},
	animation: {
		walk_speed: 500,
	},
	display: {
		width: 95,
		height: 115,
		'offset-x': -10,
		'offset-y': -75,
	},
	ability_info: [
		{
			title: 'Gooey Body',
			desc: 'When killed, it melts into a puddle that traps any unit that walks on top of it.',
			info: "Can't move current round while on goo.",
			upgrade: 'Can revive if nothing on top.',
		},
		{
			title: 'Gummy Mallet',
			desc: 'Fully transforms himself into a large hammer to strike down nearby foes.',
			info: '10 crush damage done to 7 hexagons.',
			upgrade: 'Double damage to enemies.',
			damages: {
				crush: 10,
			},
			costs: {
				energy: 25,
			},
		},
		{
			title: 'Pretty Ribbon',
			desc: 'Instantly heals a nearby allie and also buffs it for the remaining of the match.',
			info: '20 heal, +2 regrowth & +2 endurance.',
			upgrade: '-2 movement enemy debuff.',
			effects: [
				{
					special: '+20 %health%, +2 %regrowth%, +2 %endurance%',
				},
			],
			costs: {
				energy: 20,
			},
		},
		{
			title: 'Boom Box',
			desc: 'Turns belly into a speaker, blasting one distant enemy, pushing it back a notch.',
			info: '20 sonic damage + 10 crush if adjacent.',
			upgrade: "+10 sonic if it can't push foe.",
			damages: {
				special: '20%sonic%+ 10%crush%if melee',
			},
			effects: [
				{
					special: 'One hexagon knockback.',
				},
			],
			costs: {
				energy: 30,
			},
		},
	],
};
