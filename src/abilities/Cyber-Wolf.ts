import { Team, isTeam } from '../utility/team';
import * as matrices from '../utility/matrices';
import * as arrayUtils from '../utility/arrayUtils';
import { Creature } from '../creature';
import type Game from '../game';
import type { Hex } from '../utility/hex';
import { shakeBoard } from '../display/camera';
import {
	applyDamageModifiers,
	dealDamage,
	defineAbilities,
	resolveCosts,
	scaleBy,
	targetChoice,
	targetCreature,
	upgradeValue,
	type Condition,
} from './core';

function getRocketLauncherRows(game: Game, crea: Creature, isFront: boolean): Hex[][] {
	const originX = isFront ? crea.x : crea.x - 1;
	const flipped = !isFront;
	const grid = game.grid;

	return [
		arrayUtils.filterCreature(
			grid.getHexMap(originX, crea.y - 2, 0, flipped, matrices.bellowrow),
			true,
			true,
			crea.id,
		),
		arrayUtils.filterCreature(
			grid.getHexMap(originX, crea.y, 0, flipped, matrices.straitrow),
			true,
			true,
			crea.id,
		),
		arrayUtils.filterCreature(
			grid.getHexMap(originX, crea.y, 0, flipped, matrices.bellowrow),
			true,
			true,
			crea.id,
		),
	];
}

function getRocketLauncherChoices(game: Game, crea: Creature): Hex[][] {
	if (!game?.grid?.getHexMap) {
		return [];
	}

	const frontRows = getRocketLauncherRows(game, crea, true);
	const backRows = getRocketLauncherRows(game, crea, false);

	return [
		frontRows[0].concat(frontRows[1], frontRows[2]),
		backRows[0].concat(backRows[1], backRows[2]),
	];
}

const hasMissedRockets: Condition = (ability) => {
	const missedRockets = ability.creature.abilities[2]?.token ?? 0;
	if (missedRockets === 0) {
		ability.message = 'No rocket launched.';
		return false;
	}
	return true;
};

export default (G: Game) => {
	defineAbilities(G, 'ys8rbht', [
		// First Ability: Bad Doggie
		{
			triggerFunc() {
				return upgradeValue(this, {
					regular: 'onStartPhase',
					upgraded: 'onStartPhase onEndPhase',
				});
			},

			activate() {
				const hexesInFront = this.creature.getHexMap(matrices.inlinefront2hex, false);
				if (hexesInFront.length < 1) {
					return;
				}
				const target = hexesInFront[0].creature;
				if (!target || !isTeam(this.creature, target, Team.Enemy)) {
					return;
				}

				this.end();
				dealDamage(this, target);
				shakeBoard({
					amplitude: 0.01,
					durationMs: 123,
					force: true,
					axis: 'horizontal',
				});

				// Keep highlighted in UI
				this.setUsed(false);
			},
		},

		// Second Ability: Metal Hand
		{
			trigger: 'onQuery',

			targeting: targetCreature({
				team: Team.Enemy,
				pattern: matrices.frontnback2hex,
			}),

			activate(target: Creature) {
				this.end();
				shakeBoard({
					amplitude: 0.01,
					durationMs: 150,
					force: true,
					axis: 'horizontal',
				});

				const damageResult = dealDamage(this, target);

				if (this.isUpgraded()) {
					const shockDamage = damageResult?.damages?.shock ?? 0;
					const energySteal = Math.min(shockDamage, target.energy);
					target.energy -= energySteal;
					this.creature.recharge(energySteal, false);
					G.log(
						'%CreatureName' +
							this.creature.id +
							'% steals ' +
							energySteal +
							' energy from %CreatureName' +
							target.id +
							'%',
					);
				}
			},
		},

		// Third Ability: Rocket Launcher
		{
			trigger: 'onQuery',

			costSpec: {
				base: { energy: 40 },
				upgraded: { energy: 30 },
			},

			targeting: targetChoice({
				team: Team.Both,
				requireCreature: false,
				choices: (ability) => getRocketLauncherChoices(ability.game ?? G, ability.creature),
			}),

			activate(choice: Hex[]) {
				this.end();
				shakeBoard({
					amplitude: 0.02,
					durationMs: 350,
					force: true,
					axis: 'horizontal',
				});

				const isFront = choice[0].x >= this.creature.x;
				const rows = getRocketLauncherRows(this.game ?? G, this.creature, isFront);

				for (let i = 0; i < rows.length; i++) {
					const row = rows[i];
					const lastHex = row[row.length - 1];
					if (row.length === 0 || !(lastHex.creature instanceof Creature)) {
						this.token += 1;
						continue;
					}

					dealDamage(this, lastHex.creature);
				}

				if (this.token > 0) {
					G.log('%CreatureName' + this.creature.id + '% missed ' + this.token + ' rocket(s)');
				}
			},
		},

		// Fourth Ability: Target Locking
		{
			trigger: 'onQuery',

			costSpec: {
				base: { energy: 30 },
			},

			require() {
				resolveCosts(this, this.costSpec);
				if (!hasMissedRockets(this)) {
					return false;
				}
				return this.canUse();
			},

			targeting: targetCreature({
				team: Team.Enemy,
			}),

			activate(target: Creature) {
				this.end();
				shakeBoard({
					amplitude: 0.03,
					durationMs: 333,
					force: true,
					axis: 'vertical',
				});

				const rocketLauncherAbility = this.creature.abilities[2];
				const maxRockets = upgradeValue(this, {
					regular: 2,
					upgraded: rocketLauncherAbility.token,
				});
				const rocketsToUse = Math.min(rocketLauncherAbility.token, maxRockets);
				rocketLauncherAbility.token -= rocketsToUse;

				const damages = applyDamageModifiers(this, rocketLauncherAbility.damages, {
					'*': scaleBy(rocketsToUse),
				});

				G.log('%CreatureName' + this.creature.id + '% redirects ' + rocketsToUse + ' rocket(s)');
				dealDamage(this, target, { damages });
			},
		},
	]);
};
