import type { Unit } from '../data';

export const crystalis: Unit = {
	id: 'w5b44fp',
	name: 'Crystalis',
	playable: false,
	level: 4,
	realm: 'L',
	size: 2,
	set: 'α',
	vitals: {
		health: 150,
		regrowth: 5,
		endurance: 40,
		energy: 95,
		meditation: 10,
		initiative: 30,
		offense: 5,
		defense: 16,
		movement: 2,
	},
	masteries: {
		pierce: 5,
		slash: 5,
		crush: 5,
		shock: 5,
		burn: 10,
		frost: 3,
		poison: 2,
		sonic: 2,
		mental: 7,
	},
	animation: {
		walk_speed: 600,
	},
	ability_info: [
		{
			title: 'Crossed Bones',
			desc: 'Blocks one melee frontal hit per round, nicely reducing the incoming damage.',
			info: 'Blocked attacks do 40% less damage.',
			upgrade: 'Blocks 2 attacks per round.',
		},
		{
			title: 'Shark Aggression',
			desc: 'Bytes a nearby foe, lowering its total maximum health with every single hit.',
			info: '10 pierce damage, ten health debuff.',
			upgrade: 'Charges 2 hexagons at foe.',
			costs: {
				energy: 15,
			},
		},
		{
			title: 'Crystal Therapy',
			desc: 'Grows adjacent minerals that will buff regrowth & meditation of nearby units.',
			info: '1 regrowth + 1 meditation per crystal.',
			upgrade: 'Can improve existing crystal.',
			costs: {
				energy: 30,
			},
		},
		{
			title: 'Charring Flame',
			desc: '8 range attack that damages the first encountered targets over three rows.',
			info: '15 burn damage done on 3 paralel lines.',
			upgrade: 'It now improves crystals hit.',
			costs: {
				energy: 40,
			},
		},
	],
};
