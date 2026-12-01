import { Movement, CreatureVitals, CreatureMasteries } from './creature';

export type UnitSize = 1 | 2 | 3;
export type UnitDisplayInfo = {
	width: number;
	height: number;
	'offset-x': number;
	'offset-y': number;
};

type UnitPlayable = boolean | 'secret';

// The full array type (matches original UnitDataStructure)
export type UnitData = readonly {
	id: string;
	name: string;
	playable: UnitPlayable;
	level: number | string;
	realm: string;
	size: UnitSize;
	vitals: CreatureVitals;
	masteries: CreatureMasteries;
	animation: { walk_speed: number };
	type?: string;
	drop?: { name: string } & Partial<CreatureVitals & CreatureMasteries & { plasma: number }>;
	movementType?: Movement;
	display?: UnitDisplayInfo;
	set?: 'α' | 'β' | 'Ω' | '';
	afterimages?: boolean;
	ability_info: {
		title: string;
		desc: string;
		info: string;
		upgrade?: string;
		affectedByMatSickness?: boolean;
		details?: readonly string[];
		effects?: readonly {
			special?: string;
			regrowth?: number;
			offense?: number;
			defense?: number;
			frost?: number;
		}[];
		maxCharge?: number;
		requirements?: { plasma: number; energy?: number };
		damages?: {
			special?: string;
			shock?: number | string;
			pure?: number | string;
			pierce?: number;
			slash?: number;
			crush?: number;
			burn?: number;
			poison?: number;
			frost?: number | string;
			mental?: number;
			sonic?: number;
		};
		bonus_damages?: { frost: number; pierce: number };
		damages1?: { burn?: number; pierce?: number; poison?: number };
		costs?: { plasma?: number | string; special?: string; energy?: number; movement?: string };
		range?: { regular: number; upgraded: number; minimum?: number };
		animation_data?: { duration: number; delay: number };
	}[];
}[];

// Individual unit type
export type Unit = UnitData[number];

// Enables autocomplete for `key`
function getKeyValue<T extends object, K extends keyof T>(obj: T, key: K) {
	return obj[key];
}

// Generate several arrays, each containing the values corresponding to the specified key
const unitData = [] as UnitData;
const realms = unitData.map((unit) => getKeyValue(unit, 'realm'));
const unitNames = unitData.map((unit) => getKeyValue(unit, 'name'));
const unitLevels = unitData.map((unit) => getKeyValue(unit, 'level'));
// Unused-prefixed versions for lint suppression
const _realms = realms;
const _unitNames = unitNames;
const _unitLevels = unitLevels;

/*
 * A creature's `type` is defined as `creature.realm` + `creature.level`
 * Example: Dark Priest has `type` '--'
 *
 * This type helper makes it possible to exclude creature `type` combinations that don't actually exist on a creature
 * For example: The combinations '-1' and 'A-' currently are not in use by any creature
 */
type ExtractValidCreatureTypes<T extends UnitData> = {
	[key in keyof T]: `${T[key]['realm']}${T[key]['level']}`;
}[number];

// Create unions from the various arrays
export type UnitName = (typeof _unitNames)[number];
export type Realm = (typeof _realms)[number];
export type Level = (typeof _unitLevels)[number];

// Create a union of valid creature `type`s
export type CreatureType = ExtractValidCreatureTypes<UnitData>;

// Alias for backward compatibility
export type UnitDataArray = UnitData;
export type UnitDataEntry = Unit;
