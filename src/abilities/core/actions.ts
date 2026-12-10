import type { Ability } from '../../ability';
import { Creature } from '../../creature';
import { Damage, type DamageResult, type DamageStats } from '../../damage';
import { Effect } from '../../effect';
import type { Hex } from '../../utility/hex';
import { applyDamageModifiers } from './modifiers';
import type { AbilityDeclarativeSpecs, Target } from './types';

export interface DealDamageOptions {
	attacker?: Creature;
	damages?: DamageStats;
	area?: number;
	effects?: Effect[];
	applyModifiers?: boolean;
	isFromTrap?: boolean;
	ignoreRetaliation?: boolean;
	counter?: boolean;
	noLog?: boolean;
	isFromBurningSpirit?: boolean;
	isFromGreaterPyre?: boolean;
	isFromHazeBurn?: boolean;
}

export interface HealOptions {
	isRegrowth?: boolean;
	log?: boolean;
}

export interface PushTargetOptions {
	callback?: () => void;
	ignoreMovementPoint?: boolean;
	ignorePath?: boolean;
	afterimages?: boolean;
	overrideSpeed?: number;
	animation?: string;
}

export interface ApplyEffectSpec {
	name: string;
	owner?: Creature | Hex;
	trigger?: string;
	options?: Partial<Effect>;
	replace?: boolean;
	specialString?: string;
	specialHint?: string;
	disableLog?: boolean;
	disableHint?: boolean;
}

type ActionAbility = Ability & AbilityDeclarativeSpecs;

/**
 * Construct a `Damage` instance from an ability's damages (applying declarative
 * `ability.modifiers` when present unless `opts.damages` overrides them or
 * `opts.applyModifiers === false`).
 */
export function createDamage(
	ability: ActionAbility,
	opts: DealDamageOptions = {},
	target?: Creature,
): Damage {
	const attacker = opts.attacker ?? ability.creature;
	const game = ability.game ?? attacker?.game;
	const shouldModify = opts.applyModifiers !== false && opts.damages === undefined;
	const rawDamages = opts.damages ?? ability.damages ?? {};
	const resolvedDamages =
		shouldModify && ability.modifiers
			? applyDamageModifiers(ability, rawDamages, ability.modifiers, { target })
			: rawDamages;

	const damage = new Damage(attacker, resolvedDamages, opts.area ?? 1, opts.effects ?? [], game);

	if (opts.counter !== undefined) damage.counter = opts.counter;
	if (opts.noLog !== undefined) damage.noLog = opts.noLog;
	if (opts.isFromBurningSpirit !== undefined) {
		damage.isFromBurningSpirit = opts.isFromBurningSpirit;
	}
	if (opts.isFromGreaterPyre !== undefined) {
		damage.isFromGreaterPyre = opts.isFromGreaterPyre;
	}
	if (opts.isFromHazeBurn !== undefined) {
		damage.isFromHazeBurn = opts.isFromHazeBurn;
	}

	return damage;
}

/**
 * Deal damage from `ability` to `target` when `target` is a `Creature` instance.
 */
export function dealDamage(
	ability: ActionAbility,
	target: Creature | null | undefined,
	opts: DealDamageOptions = {},
): { damages?: DamageResult; kill: boolean; damageObj?: Damage } | undefined {
	if (!(target instanceof Creature)) {
		return undefined;
	}

	const damage = createDamage(ability, opts, target);

	if (opts.isFromTrap !== undefined || opts.ignoreRetaliation !== undefined) {
		return target.takeDamage(damage, {
			...(opts.isFromTrap !== undefined ? { isFromTrap: opts.isFromTrap } : {}),
			...(opts.ignoreRetaliation !== undefined
				? { ignoreRetaliation: opts.ignoreRetaliation }
				: {}),
		});
	}

	return target.takeDamage(damage);
}

/**
 * Collect unique `Creature` targets and how many of their hexes appear in `hexes`.
 */
export function getTargets(hexes: Hex[]): Target[] {
	const targets: Record<number, Target> = {};
	const targetsList: Target[] = [];

	hexes.forEach((item) => {
		if (item.creature instanceof Creature) {
			if (targets[item.creature.id] === undefined) {
				targets[item.creature.id] = { hexesHit: 0, target: item.creature };
				targetsList.push(targets[item.creature.id]);
			}
			targets[item.creature.id].hexesHit += 1;
		}
	});

	return targetsList;
}

/**
 * Apply area damage across `targets` and record multi-kill combo score events.
 */
export function areaDamage(
	ability: Pick<Ability, 'game'>,
	attacker: Creature,
	damages: DamageStats,
	effects: Effect[],
	targets: Target[],
	ignoreRetaliation: boolean,
): void {
	const game = ability.game ?? attacker?.game;
	let multiKill = 0;

	for (let i = 0, len = targets.length; i < len; i++) {
		if (targets[i] === undefined) {
			continue;
		}

		const dmg = new Damage(attacker, damages, targets[i].hexesHit, effects, game);
		const damageResult = targets[i].target.takeDamage(dmg, {
			ignoreRetaliation,
		});
		multiKill += damageResult.kill ? 1 : 0;
	}

	if (multiKill > 1) {
		attacker.player.score.push({ type: 'combo', kills: multiKill });
	}
}

/**
 * Heal a `Creature` target for `amount` HP.
 */
export function heal(
	_ability: Pick<Ability, 'creature' | 'game'>,
	target: Creature | null | undefined,
	amount: number,
	opts: HealOptions = {},
): void {
	if (!(target instanceof Creature)) {
		return;
	}
	target.heal(amount, opts.isRegrowth ?? false, opts.log ?? true);
}

/**
 * Reposition / knock back a `Creature` target to `destination` using push movement options.
 */
export function pushTarget(
	ability: Pick<Ability, 'game'>,
	target: Creature | null | undefined,
	destination: Hex | null | undefined,
	opts: PushTargetOptions = {},
): boolean {
	if (!(target instanceof Creature) || !destination) {
		return false;
	}

	const game = ability.game ?? target.game;
	target.moveTo(destination, {
		callback:
			opts.callback ??
			function () {
				game?.activeCreature?.queryMove();
			},
		ignoreMovementPoint: opts.ignoreMovementPoint ?? true,
		ignorePath: opts.ignorePath ?? true,
		afterimages: opts.afterimages ?? true,
		overrideSpeed: opts.overrideSpeed ?? 800,
		animation: opts.animation ?? 'push',
	});

	return true;
}

/**
 * Instantiate an `Effect` owned by `spec.owner ?? ability.creature` and attach it
 * when `target` is a `Creature`.
 */
export function applyEffect(
	ability: Pick<Ability, 'creature' | 'game'>,
	target: Creature | Hex,
	spec: ApplyEffectSpec,
): Effect {
	const owner = spec.owner ?? ability.creature;
	const game = ability.game ?? ability.creature?.game;
	const effect = new Effect(spec.name, owner, target, spec.trigger ?? '', spec.options ?? {}, game);

	if (target instanceof Creature) {
		if (spec.replace) {
			target.replaceEffect(effect);
		} else if (
			spec.specialString !== undefined ||
			spec.specialHint !== undefined ||
			spec.disableLog !== undefined ||
			spec.disableHint !== undefined
		) {
			target.addEffect(
				effect,
				spec.specialString,
				spec.specialHint,
				spec.disableLog ?? false,
				spec.disableHint ?? false,
			);
		} else {
			target.addEffect(effect);
		}
	}

	return effect;
}
