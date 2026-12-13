import { Easing } from '../utility/easing';
import { Damage } from '../damage';
import { Team } from '../utility/team';
import * as matrices from '../utility/matrices';
import * as arrayUtils from '../utility/arrayUtils';
import Game from '../game';
import { shakeBoard } from '../display/camera';
import { getFrameSize } from '../display/texture';

/** Creates the abilities
 * @param {Object} G the game object
 * @return {void}
 */
export default (G: Game) => {
	G.abilities['g76z9hi'] = [
		// 	First Ability: Cyclic Duality
		{
			trigger: 'onReset',

			//	require() :
			require: function () {
				return this.testRequirements();
			},

			activate: function () {
				// Only activate when fatigued
				if (!this.creature.isFatigued()) {
					return;
				}

				if (this.isUpgraded()) {
					this.creature.heal(Math.floor(this.creature.stats.regrowth / 2), true);
				}
				if (this.creature.stats.meditation > 0) {
					this.creature.recharge(Math.floor(this.creature.stats.meditation / 2));
				}
			},
		},

		//	Second Ability: Tooth Fairy
		{
			//	Type : Can be "onQuery","onStartPhase","onDamage"
			trigger: 'onQuery',

			_targetTeam: Team.Enemy,

			//	require() :
			require: function () {
				if (!this.testRequirements()) {
					return false;
				}

				if (
					!this.atLeastOneTarget(
						G.grid.getHexMap(
							this.creature.x - 3,
							this.creature.y - 2,
							0,
							false,
							matrices.frontnback3hex,
						),
						{
							team: this._targetTeam,
						},
					)
				) {
					return false;
				}

				return true;
			},

			//	query() :
			query: function () {
				const ability = this;
				const chimera = this.creature;

				G.grid.queryCreature({
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					},
					team: this._targetTeam,
					id: chimera.id,
					flipped: chimera.player.flipped,
					hexes: G.grid.getHexMap(chimera.x - 3, chimera.y - 2, 0, false, matrices.frontnback3hex),
				});
			},

			//	activate() :
			activate: function (target) {
				const ability = this;
				const game = this.game;

				ability.end();

				const damage = new Damage(
					ability.creature, // Attacker
					ability.damages, // Damage Type
					1, // Area
					[], // Effects
					G,
				);
				target.takeDamage(damage);
				if (this.isUpgraded()) {
					// Second attack with sound effect
					setTimeout(() => {
						game.soundsys.playSFX('sounds/swing2');
						target.takeDamage(damage);
					}, 500);
				}
			},
		},

		//	Third Ability: Disturbing Sound
		{
			//	Type : Can be "onQuery", "onStartPhase", "onDamage"
			trigger: 'onQuery',

			_targetTeam: Team.Both,

			//	require() :
			require: function () {
				if (!this.testRequirements()) {
					return false;
				}

				if (
					!this.testDirection({
						team: this._targetTeam,
						sourceCreature: this.creature,
					})
				) {
					return false;
				}
				return true;
			},

			//	query() :
			query: function () {
				const ability = this;
				const chimera = this.creature;

				G.grid.queryDirection({
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					},
					flipped: chimera.player.flipped,
					team: this._targetTeam,
					id: chimera.id,
					requireCreature: true,
					x: chimera.x,
					y: chimera.y,
					sourceCreature: chimera,
				});
			},

			//	activate() :
			activate: function (path, args) {
				const ability = this;

				// Defer turn handoff until the projectile lands so the damage and
				// kill-chain are applied before any next decision is evaluated.
				ability.end(false, true);

				let target = arrayUtils.last(path).creature;

				{
					// TODO:
					// target is undefined when Player 2 Chimera uses this ability.
					// arrayUtils.last(path).creature is undefined.
					// This block fixes the error, but it's an ugly fix.
					if (!target) {
						const attackingCreature = ability.creature;
						const creatures = path
							.map((hex) => hex.creature)
							.filter((c) => c && c != attackingCreature);
						if (creatures.length === 0) {
							G.activeCreature?.queryMove();
							return;
						} else {
							target = creatures[0];
						}
					}
				}

				// Fire the Disturbing Sound missile: a spinning circle with the
				// musical note layered inside it. Only the circle rotates; the
				// note keeps its angle but faces the travel direction.
				//
				// The missile leaves from the lower (goat) head's mouth. The
				// mouth sits at this texture pixel when the artwork faces
				// right; reading it through the live sprite transform (like
				// Knightmare's tongue anchor) keeps it on the mouth for both
				// players and both facings instead of a hand-measured offset.
				const mouthTexX = 285;
				const mouthTexY = 160;
				const cardboard = this.creature.creatureSprite.sprite;
				const cardboardSize = getFrameSize(cardboard);
				const mouthLocalX =
					(mouthTexX - cardboard.originX * cardboardSize.width) * cardboard.scaleX;
				const mouthLocalY =
					(mouthTexY - cardboard.originY * cardboardSize.height) * cardboard.scaleY;
				const projectileInstance = G.animations.projectile(
					// @ts-expect-error `this.creature` exists once this file is extended into `ability.ts`
					this,
					target,
					'Chimera - Disturbing Sound - circle',
					path,
					args,
					cardboard.x + mouthLocalX,
					cardboard.y + mouthLocalY,
					true,
				);
				const tween = projectileInstance[0];
				const circle = projectileInstance[1];

				const note = G.gameEngine.add.sprite(
					circle.x,
					circle.y,
					'Chimera - Disturbing Sound - note',
					undefined,
					G.grid.creatureGroup,
				);
				note.setOrigin(0.5, 0.5);

				// Match the circle's travel rotation so the swirl reads as
				// clockwise when moving right, like other directional sprites.
				// Directions 3-5 (DownLeft, Left, UpLeft) travel left, so the
				// swirl mirrors: one full counter-clockwise turn instead.
				const travellingLeft = args.direction >= 3;
				const travelRotation = -Math.PI / 3 + (args.direction * Math.PI) / 3;
				const spinTurns = travellingLeft ? -Math.PI * 2 : Math.PI * 2;
				circle.rotation = travelRotation;

				// Face the note along the travel direction without rotating it.
				if (travellingLeft) {
					note.setScale(-1, 1);
				}

				// Spin the circle one full turn over the flight.
				const spinTween = G.gameEngine
					.tween(circle)
					.to({ rotation: travelRotation + spinTurns }, tween.duration, Easing.Linear.None, true);

				// Keep the note glued to the circle's center without rotating.
				tween.onUpdateCallback(() => {
					note.x = circle.x;
					note.y = circle.y;
				});

				tween.onComplete.add(function () {
					spinTween.stop();

					// Impact bloom: instead of vanishing on the hit, the missile
					// expands from its centre (the hit location, both sprites are
					// centred on it) while fading out, then is destroyed. Scaling
					// each sprite's current scale preserves the note's leftward
					// flip (scale.x = -1), so it just grows to -2 on that axis.
					const IMPACT_EXPANSION_MS = 250;
					const IMPACT_EXPANSION_SCALE = 2;
					for (const sprite of [circle, note]) {
						G.gameEngine.tween(sprite.scale).to(
							{
								x: sprite.scale.x * IMPACT_EXPANSION_SCALE,
								y: sprite.scale.y * IMPACT_EXPANSION_SCALE,
							},
							IMPACT_EXPANSION_MS,
							Easing.Quadratic.Out,
							true,
						);
						G.gameEngine
							.tween(sprite)
							.to({ alpha: 0 }, IMPACT_EXPANSION_MS, Easing.Quadratic.Out, true)
							.onComplete.add(() => {
								sprite.destroy();
							});
					}

					const hexes = G.grid.getHexLine(target.x, target.y, args.direction, target.flipped);

					let damage = new Damage(
						ability.creature, // Attacker
						ability.damages, // Damage Type
						1, // Area
						[], // Effects
						G,
					);
					let result = target.takeDamage(damage);

					let i = 0;
					while (result.kill) {
						i++;
						if (i >= hexes.length) {
							break;
						}
						const hex = hexes[i];
						if (!hex.creature) {
							continue;
						}
						target = hex.creature;

						// extra sonic damage if upgraded
						const sonic = ability.damages.sonic + (ability.isUpgraded() ? 9 : 0);
						if (sonic <= 0) {
							break;
						}
						damage = new Damage(
							ability.creature, // Attacker
							{
								sonic: sonic,
							}, // Damage Type
							1, // Area
							[], // Effects
							G,
						);
						result = target.takeDamage(damage);
					}

					// Deferred end() requires explicit handoff when impact resolves.
					G.activeCreature?.queryMove();
				}, circle); // End tween.onComplete
			},
		},

		// Fourth Ability: Battering Ram
		{
			//	Type : Can be "onQuery", "onStartPhase", "onDamage"
			trigger: 'onQuery',

			_targetTeam: Team.Both,

			_getDirections: function () {
				return this.testDirections({
					flipped: this.creature.player.flipped,
					team: this._targetTeam,
					id: this.creature.id,
					requireCreature: true,
					x: this.creature.x,
					y: this.creature.y,
					distance: 1,
					sourceCreature: this.creature,
					directions: [1, 1, 1, 1, 1, 1],
					includeCreature: true,
					stopOnCreature: true,
				});
			},

			require: function () {
				if (!this.testRequirements()) {
					return false;
				}

				const directions = this._getDirections();
				for (let i = 0; i < directions.length; i++) {
					if (directions[i] === 1) {
						this.message = '';
						return true;
					}
				}
				this.message = G.msg.abilities.noTarget;
				return false;
			},

			//	query() :
			query: function () {
				const ability = this;
				const chimera = this.creature;

				G.grid.queryDirection({
					fnOnConfirm: function () {
						// eslint-disable-next-line
						ability.animation(...arguments);
					},
					flipped: chimera.player.flipped,
					team: this._targetTeam,
					id: chimera.id,
					directions: this._getDirections(),
					requireCreature: true,
					x: chimera.x,
					y: chimera.y,
					sourceCreature: chimera,
				});
			},

			activate: function (path, args) {
				const ability = this;
				this.end();
				shakeBoard({
					amplitude: 0.02,
					durationMs: 300,
					force: true,
					axis: 'horizontal',
				});

				const knockback = (_target, _crush, _range) => {
					if (!_target) {
						G.activeCreature?.queryMove();
						return;
					}
					const damage = new Damage(
						ability.creature, // Attacker
						{
							crush: _crush,
						}, // Damage Type
						1, // Area
						[], // Effects
						G,
					);
					const result = _target.takeDamage(damage);
					// Knock the target back if they are still alive and there is enough range
					if (result.kill || _range <= 0) {
						return;
					}
					// See how far we can knock the target back
					let hexes = G.grid.getHexLine(_target.x, _target.y, args.direction, false);
					// Skip the first hex as it is the same hex as the target
					hexes = hexes.splice(1, _range + 1);
					let hex = null;
					let nextHex = null;
					// See how far the target can be knocked back
					for (let i = 0; i < hexes.length; i++) {
						nextHex = hexes[i];
						// Check that the next knockback hex is valid
						if (i === hexes.length - 1) {
							break;
						}
						if (!hexes[i].isWalkable(_target.size, _target.id, true)) {
							break;
						}
						hex = hexes[i];
					}

					const knockbackEnd = () => {
						// Special case when hitting left: the next hex is still the same
						// creature, so continue in this direction until we reach the next
						// creature
						if (nextHex !== null && nextHex.creature === _target && args.direction === 4) {
							let nextHexes = G.grid.getHexLine(_target.x, _target.y, args.direction, false);
							nextHexes = nextHexes.splice(_target.size);
							if (nextHexes.length > 0 && nextHexes[0].creature !== _target) {
								nextHex = nextHexes[0];
							} else {
								nextHex = null;
							}
						}
						if (nextHex !== null && nextHex !== hex && nextHex.creature) {
							// Diminishing crush damage if unupgraded
							const crush = ability.isUpgraded() ? _crush : _crush - 5;
							// Diminishing range if unupgraded
							const range = ability.isUpgraded() ? _range : _range - 1;
							knockback(nextHex.creature, crush, range);
						} else {
							G.activeCreature?.queryMove();
						}
					};

					if (hex !== null) {
						_target.moveTo(hex, {
							callback: knockbackEnd,
							ignoreMovementPoint: true,
							ignorePath: true,
							overrideSpeed: 400, // Custom speed for knockback
							animation: 'push',
						});
					} else {
						// No knockback distance, but there may be a creature behind the target
						knockbackEnd();
					}
				};

				const target = arrayUtils.last(path).creature;
				const crush = this.damages.crush;
				const range = 3;
				knockback(target, crush, range);
			},
		},
	];
};
