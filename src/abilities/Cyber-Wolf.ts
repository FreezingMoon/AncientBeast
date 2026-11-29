import $j from 'jquery';
import { Damage } from '../damage';
import { Team, isTeam } from '../utility/team';
import * as matrices from '../utility/matrices';
import * as arrayUtils from '../utility/arrayUtils';
import { Creature } from '../creature';
import Game from '../game';
import { Hex } from '../utility/hex';
import { shakeBoard } from '../display/camera';

/** Creates the abilities
 * @param {Object} G the game object
 * @return {void}
 */
export default (G: Game) => {
	G.abilities['ys8rbht'] = [
		//	First Ability: Bad Doggie
		{
			triggerFunc: function () {
				// When upgraded, trigger both at start and end of turn
				// Otherwise just trigger at start
				if (this.isUpgraded()) {
					return 'onStartPhase onEndPhase';
				}
				return 'onStartPhase';
			},

			require: function () {
				// Check requirements in activate() so the ability is always highlighted
				return this.testRequirements();
			},

			activate: function () {
				// Check if there's an enemy creature in front
				const hexesInFront = this.creature.getHexMap(matrices.inlinefront2hex, false);
				if (hexesInFront.length < 1) {
					return;
				}
				const target = hexesInFront[0].creature;
				if (!target) {
					return;
				}
				if (!isTeam(this.creature, target, Team.Enemy)) {
					return;
				}

				this.end();

				const damage = new Damage(
					this.creature, // Attacker
					this.damages, // Damage Type
					1, // Area
					[], // Effects
					G,
				);
				target.takeDamage(damage);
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

		//	Second Ability: Metal Hand
		{
			//	Type : Can be "onQuery", "onStartPhase", "onDamage"
			trigger: 'onQuery',

			_targetTeam: Team.Enemy,

			//	require() :
			require: function () {
				if (!this.testRequirements()) {
					return false;
				}

				return this.atLeastOneTarget(this.creature.getHexMap(matrices.frontnback2hex, false), {
					team: this._targetTeam,
				});
			},

			//	query() :
			query: function () {
				const ability = this;
				const crea = this.creature;

				G.grid.queryCreature({
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					}, // fnOnConfirm
					team: this._targetTeam,
					id: crea.id,
					flipped: crea.player.flipped,
					hexes: crea.getHexMap(matrices.frontnback2hex, false),
				});
			},

			//	activate() :
			activate: function (target: Creature) {
				const ability = this;
				ability.end();
				shakeBoard({
					amplitude: 0.01,
					durationMs: 150,
					force: true,
					axis: 'horizontal',
				});

				const damage = new Damage(
					ability.creature, // Attacker
					ability.damages, // Damage Type
					1, // Area
					[], // Effects
					G,
				);
				const damageResult = target.takeDamage(damage);

				// If upgrade, steal energy equal to shock damage given, up to target's energy
				if (this.isUpgraded()) {
					const shockDamage = damageResult.damages?.shock ?? 0;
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

		// 	Third Ability: Rocket Launcher
		{
			//	Type : Can be "onQuery", "onStartPhase", "onDamage"
			trigger: 'onQuery',

			require: function () {
				// Recalculate energy requirements/costs based on whether this is ugpraded
				if (this.isUpgraded()) {
					this.requirements = {
						energy: 30,
					};
					this.costs = {
						energy: 30,
					};
				} else {
					this.requirements = {
						energy: 40,
					};
					this.costs = {
						energy: 40,
					};
				}
				return this.testRequirements();
			},

			// 	query() :
			query: function () {
				const ability = this;
				const crea = this.creature;

				const straitrow = matrices.straitrow;
				const bellowrow = matrices.bellowrow;

				const choices = [
					//Front
					arrayUtils
						.filterCreature(
							G.grid.getHexMap(crea.x, crea.y - 2, 0, false, bellowrow),
							true,
							true,
							crea.id,
						)
						.concat(
							arrayUtils.filterCreature(
								G.grid.getHexMap(crea.x, crea.y, 0, false, straitrow),
								true,
								true,
								crea.id,
							),
							arrayUtils.filterCreature(
								G.grid.getHexMap(crea.x, crea.y, 0, false, bellowrow),
								true,
								true,
								crea.id,
							),
						),
					//Behind
					arrayUtils
						.filterCreature(
							G.grid.getHexMap(crea.x - 1, crea.y - 2, 0, true, bellowrow),
							true,
							true,
							crea.id,
						)
						.concat(
							arrayUtils.filterCreature(
								G.grid.getHexMap(crea.x - 1, crea.y, 0, true, straitrow),
								true,
								true,
								crea.id,
							),
							arrayUtils.filterCreature(
								G.grid.getHexMap(crea.x - 1, crea.y, 0, true, bellowrow),
								true,
								true,
								crea.id,
							),
						),
				];

				G.grid.queryChoice({
					fnOnCancel: function () {
						G.activeCreature?.queryMove();
					},
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					},
					team: Team.Both,
					id: crea.id,
					requireCreature: false,
					choices: choices,
				});
			},

			//	activate() :
			activate: function (choice: Hex[]) {
				const ability = this;
				ability.end();
				shakeBoard({
					amplitude: 0.02,
					durationMs: 350,
					force: true,
					axis: 'horizontal',
				});

				const crea = this.creature;

				const straitrow = matrices.straitrow;
				const bellowrow = matrices.bellowrow;

				let rows: Hex[][];
				// Check to first hex to determine which direction was chosen
				if (choice[0].x >= this.creature.x) {
					// Front
					rows = [
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x, crea.y - 2, 0, false, bellowrow),
							true,
							true,
							crea.id,
						),
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x, crea.y, 0, false, straitrow),
							true,
							true,
							crea.id,
						),
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x, crea.y, 0, false, bellowrow),
							true,
							true,
							crea.id,
						),
					];
				} else {
					// Back
					rows = [
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x - 1, crea.y - 2, 0, true, bellowrow),
							true,
							true,
							crea.id,
						),
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x - 1, crea.y, 0, true, straitrow),
							true,
							true,
							crea.id,
						),
						arrayUtils.filterCreature(
							G.grid.getHexMap(crea.x - 1, crea.y, 0, true, bellowrow),
							true,
							true,
							crea.id,
						),
					];
				}

				for (let i = 0; i < rows.length; i++) {
					if (rows[i].length === 0 || !(rows[i][rows[i].length - 1].creature instanceof Creature)) {
						//Miss
						this.token += 1;
						continue;
					}

					const target = rows[i][rows[i].length - 1].creature;

					const damage = new Damage(
						ability.creature, //Attacker
						ability.damages, //Damage Type
						1, //Area
						[], //Effects
						G,
					);
					target.takeDamage(damage);
				}

				if (this.token > 0) {
					G.log('%CreatureName' + this.creature.id + '% missed ' + this.token + ' rocket(s)');
				}
			},
		},

		// 	Fourth Ability: Target Locking
		{
			//	Type : Can be "onQuery", "onStartPhase", "onDamage"
			trigger: 'onQuery',

			// 	require() :
			require: function () {
				const rocketLauncherAbility = this.creature.abilities[2];
				const missedRockets = rocketLauncherAbility?.token ?? 0;
				const targetLockingCost = 30;

				// Target Locking has a higher flat cost regardless of rockets converted.
				this.requirements = {
					energy: targetLockingCost,
				};
				this.costs = {
					energy: targetLockingCost,
				};

				if (missedRockets === 0) {
					this.message = 'No rocket launched.';
					return false;
				}

				return this.testRequirements();
			},

			// 	query() :
			query: function () {
				const ability = this;
				const crea = this.creature;

				const hexes = G.grid.allhexes;

				G.grid.queryCreature({
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					}, // fnOnConfirm
					team: Team.Enemy,
					id: crea.id,
					flipped: crea.player.flipped,
					hexes: hexes,
				});
			},

			//	activate() :
			activate: function (crea: Creature) {
				const ability = this;
				ability.end();
				shakeBoard({
					amplitude: 0.03,
					durationMs: 333,
					force: true,
					axis: 'vertical',
				});

				const target = crea;

				// Use all rockets if upgraded, or up to 2 if not
				const rocketLauncherAbility = this.creature.abilities[2];
				let rocketsToUse = rocketLauncherAbility.token;
				if (!this.isUpgraded()) {
					rocketsToUse = Math.min(rocketsToUse, 2);
				}
				rocketLauncherAbility.token -= rocketsToUse;

				// Multiply damage by number of rockets
				const damages = $j.extend({}, rocketLauncherAbility.damages);
				for (const key in damages) {
					if ({}.hasOwnProperty.call(damages, key)) {
						damages[key] *= rocketsToUse;
					}
				}

				G.log('%CreatureName' + this.creature.id + '% redirects ' + rocketsToUse + ' rocket(s)');
				const damage = new Damage(
					ability.creature, // Attacker
					damages, // Damage Type
					1, // Area
					[], // Effects
					G,
				);
				target.takeDamage(damage);
			},
		},
	];
};
