import { Damage, type DamageStats } from '../damage';
import { Team } from '../utility/team';
import { Creature } from '../creature';
import { Effect } from '../effect';
import { Hex } from '../utility/hex';
import * as arrayUtils from '../utility/arrayUtils';
import { getPointFacade } from '../utility/pointfacade';
import type Game from '../game';
import { shakeBoard } from '../display/camera';
import { SnapshotCompatibilityError } from '../engine/GameSnapshot';
import { ABOLISHED_BONFIRE_SPRING_EFFECT } from '../engine/snapshotBehaviors';
import type { Ability } from '../ability';
import {
	applyEffect,
	createDamage,
	dealDamage,
	defineAbilities,
	getTargetHexes,
	getTargets,
	targetArea,
	targetDirection,
	targetHex,
	upgradeValue,
	whenUpgraded,
} from './core';

type BonfireSpringSnapshotData = {
	attackerId: number;
	damages: DamageStats;
};

const FIERY_TOUCH_RANGE = { regular: 3, upgraded: 6 } as const;
const BONFIRE_SPRING_BASE_RANGE = 6;
const GREATER_PYRE_TARGETING = targetArea({
	distance: 1,
	requireCreature: false,
	previewOnHover: true,
});

const bindBonfireSpringEffect = (
	G: Game,
	effect: Effect,
	data: Record<string, unknown> | undefined,
) => {
	const candidate = data as Partial<BonfireSpringSnapshotData> | undefined;
	const attackerId = candidate?.attackerId;
	const attacker = Number.isInteger(attackerId) && G.creatures?.[attackerId as number];
	const damages = candidate?.damages;
	if (
		!(attacker instanceof Creature) ||
		attacker.name !== 'Abolished' ||
		effect.owner !== attacker ||
		!(effect.target instanceof Hex) ||
		!damages ||
		typeof damages !== 'object' ||
		Array.isArray(damages) ||
		Object.values(damages).some((amount) => typeof amount !== 'number' || !Number.isFinite(amount))
	) {
		throw new SnapshotCompatibilityError(
			'Cannot restore Abolished Bonfire Spring: effect data is invalid.',
		);
	}

	const behaviorData: BonfireSpringSnapshotData = {
		attackerId: attacker.id,
		damages: { ...damages },
	};
	effect.attacker = attacker;
	effect.snapshotBehaviorId = ABOLISHED_BONFIRE_SPRING_EFFECT;
	effect.snapshotBehaviorData = behaviorData;
	effect.requireFn = function () {
		if (!this.trap) {
			throw new SnapshotCompatibilityError(
				'Cannot activate Abolished Bonfire Spring without its trap.',
			);
		}
		const creature = this.trap.hex.creature;
		const type = (creature && creature.type) || null;
		return type !== attacker.type;
	};
	effect.effectFn = (activeEffect, creatureOrHex: Creature | Hex) => {
		const creature = creatureOrHex instanceof Creature ? creatureOrHex : creatureOrHex?.creature;
		if (!(creature instanceof Creature)) {
			throw new SnapshotCompatibilityError(
				'Cannot activate Abolished Bonfire Spring without a creature target.',
			);
		}

		creature.takeDamage(new Damage(attacker, behaviorData.damages, 1, [], G), {
			isFromTrap: true,
		});
		creature.creatureSprite.showBonfireSpringHint();
		if (!activeEffect.trap) {
			throw new SnapshotCompatibilityError(
				'Cannot activate Abolished Bonfire Spring without its trap.',
			);
		}
		activeEffect.trap.destroy();
		activeEffect.deleteEffect();
	};
};

function getFieryTouchDamages(ability: Ability, path: Hex[]): DamageStats {
	const distance = arrayUtils.filterCreature([...path], false, false).length;
	const regularRange = ability.range?.regular ?? FIERY_TOUCH_RANGE.regular;
	return {
		...ability.damages,
		slash: distance >= regularRange ? 0 : ability.damages?.slash,
	};
}

function getBonfireSpringRange(ability: Ability): number {
	return (
		BONFIRE_SPRING_BASE_RANGE +
		upgradeValue(ability, {
			regular: 0,
			upgraded: ability.creature.accumulatedTeleportRange,
		})
	);
}

const BONFIRE_SPRING_TARGETING = targetHex({
	flyingRange: (ability) => getBonfireSpringRange(ability),
	requireNonEmpty: false,
	previewOnHover: true,
});

export default (G: Game) => {
	G.registerSnapshotEffectBehavior(ABOLISHED_BONFIRE_SPRING_EFFECT, (effect, data) =>
		bindBonfireSpringEffect(G, effect, data),
	);

	defineAbilities(G, '42ei5e6', [
		// First Ability: Burning Spirit
		{
			trigger: 'onOtherDamage',

			activate(damage: Damage, target: Creature) {
				if (this.creature.id !== damage.attacker.id) {
					return;
				}

				// Skip passive for Greater Pyre - it handles effects manually
				if (damage.isFromGreaterPyre) {
					return;
				}

				const caster = this.creature;

				applyEffect(this, target, {
					name: 'Burning Spirit',
					trigger: '',
					options: {
						turnLifetime: -1,
						alterations: {
							burn: -1,
						},
					},
					disableHint: true,
				});

				if (!damage.isFromBurningSpirit && !damage.isFromTrap) {
					target.hint('❤️‍🔥', 'msg_effects');
				}

				if (this.isUpgraded()) {
					applyEffect(this, caster, {
						name: 'Burning Spirit',
						trigger: '',
						options: {
							turnLifetime: -1,
							alterations: {
								burn: 1,
							},
						},
						disableHint: true,
					});

					const buffCount = damage.area || 1;
					caster.hint('❤️‍🔥'.repeat(buffCount), 'msg_effects');
				}
			},
		},

		// Second Ability: Fiery Touch
		{
			trigger: 'onQuery',

			range: { ...FIERY_TOUCH_RANGE },

			targeting: targetDirection({
				team: Team.Enemy,
				range: FIERY_TOUCH_RANGE,
				distanceFalloff: FIERY_TOUCH_RANGE.regular,
				pierceThroughBehavior: 'stop',
			}),

			activate(path: Hex[], args: { direction: number }) {
				const hexWithTarget = path.find((hex) => {
					const creature = getPointFacade().getCreaturesAt({ x: hex.x, y: hex.y })[0];
					return creature && creature != this.creature;
				});

				if (!hexWithTarget) {
					return;
				}

				const target = getPointFacade().getCreaturesAt(hexWithTarget.x, hexWithTarget.y)[0];

				this.end();
				shakeBoard({
					amplitude: 0.01,
					durationMs: 100,
					force: true,
					axis: 'horizontal',
				});

				const startX = this.creature.sprite.scale.x > 0 ? 232 : 52;
				const projectileInstance = G.animations.projectile(
					this,
					target,
					'effects_fiery-touch',
					path,
					args,
					startX,
					-20,
					true,
				);
				const tween = projectileInstance[0];
				const sprite = projectileInstance[1];
				const damage = createDamage(
					this,
					{
						damages: getFieryTouchDamages(this, path),
						isFromBurningSpirit: true,
					},
					target,
				);

				tween.onComplete.add(function () {
					// @ts-expect-error 'this' refers to the animation sprite, not the ability
					this.destroy();

					target.takeDamage(damage);
				}, sprite);
			},

			getAnimationData() {
				return {
					duration: 425,
				};
			},
		},

		// Third Ability: Bonfire Spring
		{
			trigger: 'onQuery',

			isMovementAbility: 'safe',

			targeting: BONFIRE_SPRING_TARGETING,

			getAnimationData() {
				return {
					noTilt: true,
				};
			},

			query() {
				const ability = this;
				const crea = this.creature;
				const range = getTargetHexes(this, this.targeting ?? BONFIRE_SPRING_TARGETING);

				crea.queryMove({
					noPath: true,
					isAbility: true,
					range,
					callback(hex, args) {
						if (hex.x == args.creature.x && hex.y == args.creature.y) {
							ability.query();
							return;
						}
						ability.animation(hex);
					},
				});
			},

			activate(hex: Hex) {
				const ability = this;
				this.end();

				if (this.isUpgraded()) {
					this.creature.accumulatedTeleportRange += 1;
				}

				const createBonfireSpringTraps = (ownerCreature: Creature) => {
					const createdTraps = [];
					ownerCreature.hexagons.forEach((h) => {
						const effect = new Effect(
							'Bonfire Spring',
							ownerCreature,
							h,
							'onStepIn',
							{
								attacker: ownerCreature,
								snapshotBehaviorId: ABOLISHED_BONFIRE_SPRING_EFFECT,
								snapshotBehaviorData: {
									attackerId: ownerCreature.id,
									damages: { ...ability.damages },
								},
							},
							G,
						);
						bindBonfireSpringEffect(G, effect, effect.snapshotBehaviorData);
						const trap = h.createTrap('bonfire-spring', [effect], ownerCreature.player, {
							turnLifetime: 1,
							ownerCreature,
							sourceAbility: ability,
							fullTurnLifetime: true,
							destroyAnimation: 'shrinkDown',
						});
						createdTraps.push(trap);
					});

					return createdTraps;
				};

				const crea = this.creature;
				createBonfireSpringTraps(crea);

				crea.moveTo(hex, {
					ignoreMovementPoint: true,
					ignorePath: true,
					ignoreFacing: true,
					animation: 'teleport',
					teleportEffect: 'abolishedBonfire',
					createTeleportDestinationTraps: () => createBonfireSpringTraps(crea),
					callback() {
						G.activeCreature?.queryMove();
					},
				});
			},
		},

		// Fourth Ability: Greater Pyre
		{
			trigger: 'onQuery',

			targeting: GREATER_PYRE_TARGETING,

			modifiers: {
				burn: whenUpgraded(10),
			},

			query() {
				const ability = this;
				const crea = this.creature;
				const range = getTargetHexes(this, this.targeting ?? GREATER_PYRE_TARGETING);

				const showDefaultArea = () => {
					range.forEach((hex) => {
						hex.cleanOverlayVisualState(
							'hover selected reachable weakDmg moveto ownCreatureHexShade h_player0 h_player1 h_player2 h_player3',
						);
						hex.cleanDisplayVisualState(
							'adj dashed shrunken creature player0 player1 player2 player3',
						);
						if (hex.creature instanceof Creature && hex.creature.id !== crea.id) {
							hex.overlayVisualState('hover h_player' + hex.creature.team);
						}
					});
				};

				const showOutlinedArea = () => {
					range.forEach((hex) => {
						hex.cleanOverlayVisualState(
							'hover selected reachable weakDmg moveto ownCreatureHexShade h_player0 h_player1 h_player2 h_player3',
						);
						hex.cleanDisplayVisualState(
							'adj dashed shrunken creature player0 player1 player2 player3',
						);
						if (hex.creature instanceof Creature && hex.creature.id !== crea.id) {
							hex.overlayVisualState('hover h_player' + hex.creature.team);
						} else {
							hex.displayVisualState('adj');
						}
					});
				};

				G.grid.queryHexes({
					fnOnConfirm(...args) {
						ability.animation(...args);
					},
					fnOnSelect: showOutlinedArea,
					fnOnHoverOutside: showDefaultArea,
					callbackAfterQueryHexes: showDefaultArea,
					id: crea.id,
					hexes: range,
					targeting: false,
					fillHexOnHover: false,
					hideNonTarget: true,
				});
			},

			activate() {
				this.end();

				const crea = this.creature;
				const aoe = getTargetHexes(this, this.targeting ?? GREATER_PYRE_TARGETING);
				const targets = getTargets(aoe);
				const totalHexesHit = targets.reduce((sum, item) => sum + item.hexesHit, 0);

				targets.forEach((item) => {
					const hexesHit = item.hexesHit;

					for (let i = 0; i < hexesHit; i++) {
						applyEffect(this, item.target, {
							name: 'Burning Spirit',
							trigger: '',
							options: {
								turnLifetime: -1,
								alterations: {
									burn: -1,
								},
							},
							disableHint: true,
						});
					}

					dealDamage(this, item.target, {
						area: hexesHit,
						isFromBurningSpirit: true,
						isFromGreaterPyre: true,
					});
				});

				if (totalHexesHit > 0) {
					for (let i = 0; i < totalHexesHit; i++) {
						applyEffect(this, crea, {
							name: 'Burning Spirit',
							trigger: '',
							options: {
								turnLifetime: -1,
								alterations: {
									burn: 1,
								},
							},
							disableHint: true,
						});
					}
					crea.hint(`❤️‍🔥 x${totalHexesHit}`, 'msg_effects');
				}
			},
		},
	]);
};
