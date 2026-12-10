import { Team } from '../utility/team';
import * as matrices from '../utility/matrices';
import * as arrayUtils from '../utility/arrayUtils';
import { Effect } from '../effect';
import { Creature } from '../creature';
import type Game from '../game';
import { Hex } from '../utility/hex';
import { getPointFacade } from '../utility/pointfacade';
import { Trap } from '../utility/trap';
import { shakeBoard } from '../display/camera';
import { SnapshotCompatibilityError } from '../engine/GameSnapshot';
import { SWINE_THUG_MUD_BATH_EFFECT } from '../engine/snapshotBehaviors';
import type { Ability } from '../ability';
import {
	applyEffect,
	dealDamage,
	defineAbilities,
	pushTarget,
	setAbilityCost,
	targetChoice,
	targetDirection,
	targetHex,
	upgradeValue,
} from './core';

const MUD_BATH_ENERGY_NORMAL = 30;
const MUD_BATH_ENERGY_SELF_UPGRADED = 10;

const bindMudBathEffect = (effect: Effect) => {
	if (!(effect.owner instanceof Creature) || effect.owner.name !== 'Swine Thug') {
		throw new SnapshotCompatibilityError('Cannot restore Swine Thug Mud Bath: owner is invalid.');
	}
	if (!(effect.target instanceof Hex) || effect.name !== 'Slow Down') {
		throw new SnapshotCompatibilityError('Cannot restore Swine Thug Mud Bath: effect is invalid.');
	}
	effect.snapshotBehaviorId = SWINE_THUG_MUD_BATH_EFFECT;
	effect.requireFn = function () {
		if (!this.trap) {
			throw new SnapshotCompatibilityError('Cannot activate Swine Thug Mud Bath without its trap.');
		}
		const creaturesOnHex = getPointFacade().getCreaturesAt(this.trap.x, this.trap.y);
		if (creaturesOnHex.length === 0) {
			return false;
		}
		// Swine Thugs are immune to the slow effect (they get Spa Goggles instead).
		return !creaturesOnHex.some((creature) => creature.type === 'A1');
	};
	effect.effectFn = (_activeEffect, creature: Creature) => {
		if (creature) {
			creature.remainingMove--;
		}
	};
};

function getGroundBallChoices(game: Game, swine: Creature): Hex[][] {
	const grid = game.grid;
	const rawChoices = [
		grid.getHexMap(swine.x, swine.y - 2, 0, false, matrices.bellowrow),
		grid.getHexMap(swine.x, swine.y, 0, false, matrices.straitrow),
		grid.getHexMap(swine.x, swine.y, 0, false, matrices.bellowrow),
		grid.getHexMap(swine.x, swine.y - 2, 0, true, matrices.bellowrow),
		grid.getHexMap(swine.x, swine.y, 0, true, matrices.straitrow),
		grid.getHexMap(swine.x, swine.y, 0, true, matrices.bellowrow),
	];

	return rawChoices.map((choice) => arrayUtils.filterCreature(choice, true, true, swine.id));
}

function getMudBathHexes(game: Game, ability: Ability): Hex[] {
	const grid = game?.grid;
	const swine = ability.creature;
	const selfHex = grid?.hexes?.[swine.y]?.[swine.x];
	if (!grid || !selfHex) {
		return [];
	}

	const selfOnly = ability.isUpgraded() && swine.energy < MUD_BATH_ENERGY_NORMAL;
	const hexes = selfOnly ? [] : grid.getFlyingRange(swine.x, swine.y, 50, 1, swine.id);
	hexes.push(selfHex);

	return hexes.filter((hex) => {
		if (hex.x === swine.x && hex.y === swine.y) {
			return true;
		}
		return getPointFacade().getCreaturesAt(hex.x, hex.y).length === 0;
	});
}

function findKnockbackDestination(
	game: Game,
	target: Creature,
	direction: number,
	upgraded: boolean,
): Hex | null {
	const hexes = game.grid.getHexLine(target.x, target.y, direction, false);
	hexes.splice(0, 1);

	let destination: Hex | null = null;
	for (let i = 0; i < hexes.length; i++) {
		if (!hexes[i].isWalkable(target.size, target.id, true)) {
			break;
		}

		destination = hexes[i];

		if (!upgraded) {
			break;
		}

		let mudSlide = true;
		for (let j = 0; j < target.size; j++) {
			const hexToCheck = game.grid.hexes[destination.y][destination.x - j];
			const trapsOnHex = getPointFacade().getTrapsAt(hexToCheck.x, hexToCheck.y);
			if (trapsOnHex.length === 0 || !trapsOnHex.some((trap) => trap.type === 'mud-bath')) {
				mudSlide = false;
				break;
			}
		}
		if (!mudSlide) {
			break;
		}
	}

	return destination;
}

export default (G: Game) => {
	G.registerSnapshotEffectBehavior(SWINE_THUG_MUD_BATH_EFFECT, (effect) =>
		bindMudBathEffect(effect),
	);

	defineAbilities<object>(G, '33uwxa3', [
		// First Ability: Spa Goggles
		{
			trigger: 'onCreatureMove',

			require(hex?: Hex) {
				if (!this.testRequirements()) {
					return false;
				}

				const currentHex = hex ?? this.creature.hexagons[0];
				this.message = '';

				if (currentHex) {
					const trapsOnHex = getPointFacade().getTrapsAt(currentHex.x, currentHex.y);
					if (trapsOnHex.length > 0 && trapsOnHex.some((trap) => trap.type === 'mud-bath')) {
						G.UI.abilitiesButtons[0].changeState('noclick');
						return true;
					}
				}

				this.message = 'Not in a mud bath.';

				this.creature.effects.forEach((effect) => {
					if (effect.trigger == 'mud-bath') {
						effect.deleteEffect();
					}
				});

				return false;
			},

			activate() {
				const multiplier = upgradeValue(this, { regular: 1, upgraded: 2 });
				const baseEffect = this.effects?.[0] ?? {};
				const alterations: Record<string, number> = {};

				for (const [key, val] of Object.entries(baseEffect)) {
					if (typeof val === 'number') {
						alterations[key] = val * multiplier;
					}
				}

				applyEffect(this, this.creature, {
					name: 'Spa Goggles',
					trigger: 'mud-bath',
					options: { alterations },
				});

				let log = '%CreatureName' + this.creature.id + "%'s ";
				let first = true;
				let amount: number | undefined;
				for (const [key, val] of Object.entries(alterations)) {
					if (!first) {
						log += 'and ';
					}
					log += key + ' ';
					first = false;
					amount = val;
				}
				log += '+' + amount;
				G.log(log);
			},
		},

		// Second Ability: Baseball Baton
		{
			trigger: 'onQuery',

			targeting: targetDirection({
				team: Team.Enemy,
				distance: 1,
				stopOnCreature: false,
			}),

			require() {
				if (!this.testRequirements()) {
					return false;
				}
				return this.atLeastOneTarget(this.creature.adjacentHexes(1), { team: Team.Enemy });
			},

			activate(path: Hex[], args: { direction: number }) {
				this.end();
				shakeBoard({
					amplitude: 0.01,
					durationMs: 100,
					force: true,
					axis: 'horizontal',
				});

				const target = arrayUtils.last(path)?.creature;
				if (!target) {
					return;
				}

				const result = dealDamage(this, target);
				if (result && !result.kill) {
					const destination = findKnockbackDestination(
						this.game ?? G,
						target,
						args.direction,
						this.isUpgraded(),
					);
					pushTarget(this, target, destination);
				}
			},
		},

		// Third Ability: Ground Ball
		{
			trigger: 'onQuery',

			targeting: targetChoice({
				team: Team.Enemy,
				requireCreature: 1,
				choices: (ability) => getGroundBallChoices(ability.game ?? G, ability.creature),
			}),

			activate(path: Hex[]) {
				this.end();
				shakeBoard({
					amplitude: 0.01,
					durationMs: 60,
					force: true,
					axis: 'horizontal',
				});

				const target = arrayUtils.last(path)?.creature;
				if (!target) {
					return;
				}

				if (this.isUpgraded()) {
					applyEffect(this, target, {
						name: 'Ground Ball',
						trigger: 'onDamage',
						options: {
							alterations: {
								meditation: -1,
							},
						},
					});
					G.log('%CreatureName' + target.id + "%'s meditation is lowered by 1");
				}

				dealDamage(this, target);
			},
		},

		// Fourth Ability: Mud Bath
		{
			trigger: 'onQuery',

			costSpec: {
				base: { energy: MUD_BATH_ENERGY_NORMAL },
				upgraded: { energy: MUD_BATH_ENERGY_SELF_UPGRADED },
			},

			targeting: targetHex({
				hexes: (ability) => getMudBathHexes(ability.game ?? G, ability),
				hideNonTarget: true,
				requireNonEmpty: false,
			}),

			activate(hex: Hex) {
				const swine = this.creature;
				const isSelf = hex.x === swine.x && hex.y === swine.y;

				setAbilityCost(this, {
					energy:
						this.isUpgraded() && isSelf ? MUD_BATH_ENERGY_SELF_UPGRADED : MUD_BATH_ENERGY_NORMAL,
				});

				this.end();

				const effect = new Effect(
					'Slow Down',
					this.creature,
					hex,
					'onStepIn',
					{ snapshotBehaviorId: SWINE_THUG_MUD_BATH_EFFECT },
					G,
				);
				bindMudBathEffect(effect);
				new Trap(
					hex.x,
					hex.y,
					'mud-bath',
					[effect],
					this.creature.player,
					{ sourceAbility: this },
					G,
				);
				G.soundsys.playSFX('units/sfx/Swine Thug 3');

				if (isSelf) {
					// @ts-expect-error 2554
					G.onCreatureMove(swine, hex);
				}
			},
		},
	]);
};
