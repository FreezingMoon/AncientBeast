/* eslint-disable @typescript-eslint/no-explicit-any */
import $j from 'jquery';
import { Damage, DamageResult } from './damage';
import { Effect } from './effect';
import { Direction, Hex } from './utility/hex';
import { Creature, CreatureMasteries, Movement } from './creature';
import { CreatureType } from './data';
import { isTeam, Team } from './utility/team';
import * as arrayUtils from './utility/arrayUtils';
import Game from './game';
import { Player, ScoreEvent } from './player';
import { Point } from './utility/pointfacade';
import { getVisibilityAwareDelay } from './utility/time';

/**
 * Ability Class
 *
 * Class parsing function from creature abilities
 */

export type AbilitySlot = 0 | 1 | 2 | 3;

// Maybe convert this to an array of Triggers, so that you don't need
// a new element for each permutation?
export type Trigger =
	| 'onQuery'
	| 'onStartPhase'
	| 'onDamage'
	| 'onOtherDamage'
	| 'onEndPhase'
	| 'onStepIn'
	| 'onStepOut'
	| 'onReset'
	| 'onCreatureMove'
	| 'onCreatureDeath'
	| 'onCreatureSummon'
	| 'onAttack'
	| 'onUnderAttack'
	| 'onHeal'
	| 'onEffectAttach'
	| 'onStartOfRound'
	| 'oncePerDamageChain'
	| 'onCreatureMove onOtherCreatureMove'
	| 'onCreatureSummon onDamage onHeal'
	| 'onCreatureSummon onOtherCreatureSummon onOtherCreatureDeath'
	| 'onStartPhase onEndPhase'
	| 'onDamage onStartPhase'
	| 'onStartPhase onDamage'
	| 'onUnderAttack onAttack'
	| 'onUnderAttack'
	| 'onOtherCreatureDeath'
	| 'noTrigger';

export type PierceThroughBehavior = 'stop' | 'targetOnly' | 'pierce';

// Could get rid of the union and optionals by creating a separate (or conditional) type for Dark Priest's Cost
// This might narrow down the types in the constructor by checking `creature.name`
type Cost = {
	special?: string;
	plasma?: string | number;
	energy?: number;
	health?: number;
};

type Requirement = { plasma?: number; energy?: number } | Cost;

type Target = { hexesHit: number; target: Creature };

type AbilityEffect = {
	special?: string;
	offense?: number;
	defense?: number;
	regrowth?: number;
	frost?: number;
};

type OffensiveBuff = number;
type DefensiveBuff = number;

export class Ability {
	creature: Creature;
	game: Game;
	used: boolean;
	id: AbilitySlot;
	priority: number;
	timesUsed: number;
	timesUsedThisTurn: number;
	token: number;
	upgraded: boolean;
	title: string;
	// From UnitDataStructure ability_info
	desc?: string;
	info?: string;
	upgrade?: string;
	// TODO properly type all `unknown` types
	// These properties come from extending a specific ability from `src/abilities`
	requirements?: Requirement | undefined;
	costs?: Cost | undefined;
	trigger?: Trigger;
	triggerFunc?: () => Trigger;
	require?: (req?: Damage | Hex) => boolean;
	query?: () => unknown;
	affectedByMatSickness?: boolean;
	/** Show ability range preview on hover even if ability has no query UI (e.g., passive abilities). */
	showHoverPreviewRange?: boolean;
	/**
	 * Keep the creature's current facing when the ability activates instead of
	 * turning toward the confirmed target (e.g. all-around area abilities
	 * like Greater Pyre, which hit every adjacent hex regardless of facing).
	 */
	keepFacing?: boolean;
	activate?: (target?: any, hex?: any, path?: Hex[]) => unknown;
	getAnimationData?: (...args: unknown[]) => unknown;
	damages?: Partial<CreatureMasteries> & { pure?: number };
	effects?: AbilityEffect[];
	message?: string;
	movementType?: () => Movement; // Currently, this functon only exists in `Scavenger.ts`
	/**
	 * Maximum movement points this ability lets its creature bank at the end of a
	 * turn, spent on top of its movement the following turn. 0 stores nothing.
	 */
	stashedMovementCap?: () => number; // Currently, this functon only exists in `Scavenger.ts`
	/**
	 * Marks repositioning abilities (teleport, flying dash, leap, etc.).
	 * - `true`: movement ability, but not guaranteed trap-safe along path.
	 * - `'safe'`: movement ability that safely bypasses traps along path.
	 */
	isMovementAbility?: boolean | 'safe';
	materialize?: (creature: string | CreatureType) => void; // This functon only exists in `Dark Priest.ts`
	cycleMaterialize?: (step: 1 | -1) => boolean; // Also only in `Dark Priest.ts`, see #1128
	_placingCreature?: CreatureType | null; // Unit awaiting its placement hex, `Dark Priest.ts` only
	interceptDeath?: (killer: Creature | { player: Player }) => boolean;
	triggeredThisChain?: boolean;
	range?: { minimum?: number; regular: number; upgraded?: number };
	/** Return the current target-area hexes for icon hover and hotkey previews. */
	_getAbilityRangeHexes?: () => Hex[];

	// Properties that begin with an underscore are used locally in a specific file in the `abilities` directory.
	// For example: _lastBonus is unique to Gumble.ts.
	_lastBonus?: number;

	/** Per-unit Carving Nails strike counts, by creature id. */
	_strikes: Record<number, number>;
	_disableCooldowns: boolean;
	_infiniteEnergy: boolean;

	_energyNormal?: number;
	_energySelfUpgraded: number;
	mbuff?: OffensiveBuff;
	obuff?: DefensiveBuff;
	abilityName?: string;
	// TODO: Once all abilities files are converted to TS, look into deleting the `name` param as it appears unnecessary
	getAbilityName?: (name: string) => string;
	getMovementBuff?: (buff: number) => number;
	getOffenseBuff?: (buff: number) => number;
	_getOffenseBuff?: () => number;
	_getHexes?: (invertFlipped?: boolean) => any;
	_getDamageHexes?: (hexes: Hex[]) => Hex[];
	_getMaxDistance: () => number;
	_directions?: Direction[];
	_targetTeam: Team;
	_targets: Hex[];
	_addOffenseBuff: () => void;
	_maxTransferAmount: number;
	_confirmTarget: (c: Creature) => boolean;
	_damaged: boolean;
	_executeHealthThreshold: number;
	_highlightDestination: (...args: any[]) => void;
	_getDirections: () => number[];
	_activateOnAttacker: (...arg: any[]) => boolean;
	_activateOnTarget: (t: Creature) => void;
	_pushMove: (destination: Hex, target: Creature, targetDestination: Hex) => void;
	_maxPushDistance: number;
	_damagePerHexTravelled: number;
	_damage: (target: Creature, runPath: Hex[]) => void;
	_damageTarget: (target: Creature) => {
		damages?: DamageResult;
		kill: boolean;
		damageObj?: Damage;
	};
	_pushTarget: (target: Creature, pushPath: Hex[], args: any) => void;

	// Below methods exist in Miss-Creeper.ts
	_isNearby: (creature: Creature) => boolean;
	_isAdjacent: (target: Creature, creeper: Creature) => boolean;
	_getDistance: (target: Creature, creeper: Creature) => number;
	_ringDistance: (hex: Hex, creeper: Creature) => number;
	_getPullStrength: (target: Creature, creeper: Creature) => number;
	_getStepTowards: (target: Creature, creeper: Creature) => Hex | undefined;
	_attract: (effect: Effect, target: Creature) => void;
	_disableAbilityUpgrades: (target: Creature, tendrils: Effect) => void;

	_isSecondLowJump: () => boolean;
	_getHexRange: (stopOnCreature: boolean) => Hex[];

	_defenseBuff: number;
	_maxDefenseBuff: number;
	_damageTaken: boolean;
	_getDefenseBuff: () => number;
	_getDashed: (d: Direction[]) => Hex[];
	_getTarget: (d: Direction[]) => Hex[];
	_getCreature: (h: Hex[]) => Hex[];
	_getHole: (h: Hex[]) => boolean;
	_checkEnd: () => void;
	_req: {
		team: Team;
		directions: Direction[];
		distance: number;
		sourceCreature?: Creature;
	};
	// Below methods exist in Snow-Bunny.ts
	_detectFrontHexesWithEnemy: () => { direction: number; hex: Hex; enemyPos: Point }[];
	_findEnemyHexInFront: (hexWithEnemy: Hex) => Hex | undefined;
	_getHopHex: () => Hex | undefined;
	_getUsesPerTurn: () => 1 | 2;

	_effectName: string;

	_getDamage: (path: Hex[]) => any;

	/**
	 * Current hexes used to visualise the ability's range.
	 */
	_abilityRangeHexes: Hex[];
	/** Internal flag: prevents atLeastOneTarget from overwriting _abilityRangeHexes
	 * while testDirections is aggregating per-direction hex lists. */
	_inDirectionTest: boolean;

	/** Unit ids already complained about for a missing ability module. */
	private static reportedMissingAbilityModules = new Set<string>();

	resetTimesUsed(): void {
		this.timesUsedThisTurn = 0;
	}

	directions: [1, 1, 1, 1, 1, 1];
	constructor(creature: Creature, abilityID: AbilitySlot, game: Game) {
		this.creature = creature;
		this.game = game;
		this.used = false;
		this.id = abilityID;
		this.priority = 0; // Priority for same trigger
		this.timesUsed = 0;
		this.timesUsedThisTurn = 0;
		this.token = 0;
		this.upgraded = false;
		this.title = '';

		const data = game.retrieveCreatureStats(creature.type);
		$j.extend(true, this, game.abilities[data.id]?.[abilityID], data.ability_info[abilityID]);
		if (this.requirements === undefined && this.costs !== undefined) {
			this.requirements = this.costs;
		}

		/**
		 * `src/script.ts` fills `game.abilities` once, at page load, from the
		 * units that were playable *then*. A page that was already open when a
		 * unit's `playable` flipped (secret → shipped, or a hot-reload mid-session)
		 * therefore leaves that unit with empty ability shells: no `require`, no
		 * `trigger`, no `activate`. Every later use then fails somewhere far from
		 * the cause — `checkAbilities` throwing "ab.require is not a function",
		 * the dash card keeping a previous unit's side B, a stuck ability panel.
		 * Say it loudly here instead, once per unit.
		 */
		const abilitiesRecord = game.abilities as any;
		if (!abilitiesRecord[data.id] && !Ability.reportedMissingAbilityModules.has(data.id)) {
			Ability.reportedMissingAbilityModules.add(data.id);
			console.error(
				`[Ability] No ability module loaded for ${creature.name} (id ${data.id}). ` +
					'Reload the page: G.abilities is built once, at load, from units that are already playable.',
			);
		}

		// If set, abilities can be used multiple times in a single round.
		this._disableCooldowns = this.game.metaPowersState.resetCooldowns;

		// If set, active unit's energy is restored to max after each ability use.
		this._infiniteEnergy = this.game.metaPowersState.infiniteEnergy;

		// Events. One subscription per meta power this ability tracks, rather than
		// a single handler filtering every message by name.
		this.game.channels.metaPowers.on('toggleResetCooldowns', (enabled: boolean) =>
			this.onResetCooldownsToggled(enabled),
		);
		this.game.channels.metaPowers.on('toggleInfiniteEnergy', (enabled: boolean) =>
			this.onInfiniteEnergyToggled(enabled),
		);
	}

	/**
	 * `toggleResetCooldowns`: keep this ability off cooldown, and retroactively
	 * reset it if it is already spent.
	 *
	 * Only the cooldown is cleared. Paying a use took its cost out of the
	 * creature's pool and that cost stays paid: restoring it would make the
	 * spent ability affordable again, which is the "Infinite Energy" power's job.
	 */
	private onResetCooldownsToggled(enabled: boolean) {
		this._disableCooldowns = enabled;

		// Reset cooldown if the ability has already been used.
		if (this.used && enabled === true) {
			this.reset();
			// Refresh UI to show ability is available.
			this.game.UI?.selectAbility(-1);
		}
	}

	/**
	 * `toggleInfiniteEnergy`: refuel the active creature as soon as it is
	 * granted.
	 *
	 * The refuel also has to repaint the ability panel: run an ability empty and
	 * its button was greyed out behind "Not enough energy", and nothing would
	 * relight it until the unit moved and the panel happened to refresh again.
	 */
	private onInfiniteEnergyToggled(enabled: boolean) {
		this._infiniteEnergy = enabled;

		// Immediately refill energy for the active creature when enabled.
		// Gate on id === 0 so only one ability instance triggers the refill.
		if (enabled && this.id === 0) {
			const active = this.game.activeCreature;
			if (active && active.id === this.creature.id && active.stats.energy > 0) {
				active.energy = active.stats.energy;
				this.game.UI?.energyBar.animSize(1);
				// Re-test every requirement so the buttons this refuel makes
				// affordable lose their disabled state right away. As with
				// `onResetCooldownsToggled`, the selection is dropped: no ability
				// can be mid-query while the meta powers panel is open.
				this.game.UI?.selectAbility(-1);
			}
		}
	}

	hasUpgrade() {
		// @ts-expect-error ts-2339
		return this.game.abilityUpgrades >= 0 && this.upgraded;
	}

	setUpgraded() {
		this.upgraded = true;
	}

	/**
	 * Whether this ability upgrades after a certain number of uses. Otherwise it
	 * upgrades after a certain number of rounds.
	 * By default, this applies to active (onQuery) abilities.
	 * @return Is upgrade per use.
	 */
	isUpgradedPerUse(): boolean {
		return this.trigger === 'onQuery';
	}

	/**
	 * Number of uses left before ability upgrades.
	 * @return Uses left before upgrade.
	 */
	usesLeftBeforeUpgrade(): number {
		const game = this.game;

		if (this.isUpgradedPerUse()) {
			// @ts-expect-error ts-2339
			return game.abilityUpgrades - this.timesUsed;
		}

		// @ts-expect-error ts-2339
		return game.abilityUpgrades - this.creature.turnsActive;
	}

	/**
	 * Is this ability upgraded.
	 * @return Is upgraded
	 */
	isUpgraded(): boolean {
		return !this.hasUpgrade() ? false : this.usesLeftBeforeUpgrade() <= 0;
	}

	/**
	 * Get the trigger method for this ablity.
	 * @return Trigger
	 */
	getTrigger(): Trigger {
		if (this.trigger !== undefined) {
			return this.trigger;
		} else if (this.triggerFunc !== undefined) {
			return this.triggerFunc();
		}

		return undefined;
	}

	/**
	 * Reset ability at start of turn.
	 */
	reset(): void {
		this.setUsed(false);
		this.token = 0;
		this.timesUsedThisTurn = 0;
	}

	/**
	 * Test and use the ability
	 */
	use() {
		const game = this.game;

		if (this.getTrigger() !== 'onQuery' || !this.require()) {
			game.activeCreature?.hint(this.message || game.msg.abilities.noTarget, 'msg_effects');
			return;
		}

		if (this.used === true) {
			game.log('Ability already used!');
			game.activeCreature?.hint(game.msg.abilities.alreadyUsed, 'msg_effects');
			return;
		}

		game.clearOncePerDamageChain();
		game.activeCreature?.hint(this.title, 'msg_effects');

		return this.query();
	}

	/**
	 * End the ability. Must be called at the end of each ability function;
	 */
	//TODO: Once all files in `abilities` are converted to TS, consider defaulting both of these arguments to `false`.
	end(disableLogMsg?: boolean, deferredEnding?: boolean) {
		const game = this.game;

		// The active Dark Priest has performed an action by using an ability, so
		// stop showing its Plasma Field just for being active.
		if (this.creature === game.activeCreature) {
			this.creature.hideActivePlasmaShield();
		}

		if (!disableLogMsg) {
			game.log('%CreatureName' + this.creature.id + '% uses ' + this.title);
		}

		this.applyCost();
		if (!this._disableCooldowns) {
			this.setUsed(true); // Should always be here
		}
		game.channels.creature.emit('abilityend', { creature: this.creature });
		game.UI.btnDelay.changeState('disabled');
		game.UI.selectAbility(-1);

		if (this.getTrigger() === 'onQuery' && !deferredEnding) {
			game.activeCreature?.queryMove();
		} else if (this.getTrigger() === 'onQuery' && deferredEnding) {
			// Keep input frozen until the ability's animation calls queryMove().
			game.freezedInput = true;
			game._deferredQueryMovePending++;
		}
	}

	/**
	 * Set the value of the used attribute
	 * @param val Value to set.
	 */
	setUsed(val: boolean): void {
		const game = this.game;

		// `destroyPhaser()` nulls `UI` on teardown, and `setUsed` runs from deferred
		// ability callbacks that outlive it. Nothing cancels those, so the panel
		// lookup below would throw on a dead UI.
		if (!game.UI) return;

		if (val) {
			this.used = true;
			// Avoid dimmed passive for current creature
			if (this.creature.id == game.activeCreature?.id && !game.UI._abilityPanelAnimating) {
				game.UI.abilitiesButtons[this.id].changeState('disabled');
			}
		} else {
			this.used = false;
			if (this.creature.id == game.activeCreature?.id && !game.UI._abilityPanelAnimating) {
				// Passive
				game.UI.abilitiesButtons[this.id].changeState('normal');
			}
		}
	}

	/**
	 * Called after activate(); primarily to set times used so that isUpgraded is
	 * correct within activate().
	 */
	postActivate(): void {
		this.timesUsed++;
		this.timesUsedThisTurn++;

		// Update upgrade information
		this.game.UI.updateAbilityUpgrades();

		// Only a use-based (active) ability can cross its threshold on one of its
		// own activations: its uses are counted here. A passive upgrades with its
		// creature's active rounds and is announced from the turn-end that crossed
		// — announcing it here fired from whatever damage triggered it (logging the
		// upgrade before the very hit it was reacting to) and repeated on every
		// later trigger, since the round counter has not moved in between.
		if (this.isUpgradedPerUse() && this.isUpgraded() && this.usesLeftBeforeUpgrade() == 0) {
			this.announceUpgrade();
		}
	}

	/**
	 * Announce and score an ability that has just crossed its upgrade threshold.
	 * Reached once per ability: `postActivate` for use-based abilities, and the
	 * creature's turn-end for round-based (passive) ones.
	 */
	announceUpgrade(): void {
		const game = this.game;
		const upgradeMark = '%CreatureColor' + this.creature.id + '%▲%EndCreatureColor%';
		game.log(this.title + ' has been upgraded ' + upgradeMark);
		// Upgrade bonus uniqueness managed by preventing multiple bonuses
		// with the same ability ID (which is an index 0,1,2,3 into the creature's abilities) and the same creature ID
		const bonus: ScoreEvent = {
			type: 'upgrade',
			ability: this.id,
			creature: this.creature,
		};

		const matchingBonus = (score: ScoreEvent) =>
			score.type === bonus.type &&
			score.ability === bonus.ability &&
			score.creature.id === bonus.creature.id;

		// Only add the bonus when it has not already been awarded
		if (!this.creature.player.score.find(matchingBonus)) {
			this.creature.player.score.push(bonus);
		}
	}

	/**
	 * Animate the creature
	 */
	animation(...args): false | void {
		const game = this.game;
		// Gamelog Event Registration
		if (game.triggers.onQuery.test(this.getTrigger())) {
			// The unit that owns this ability performed the action. Passing it
			// explicitly keeps replay aligned when an ability fires for a
			// creature other than the active one.
			const performer = {
				id: this.creature.id,
				name: this.creature.name,
				player: this.creature.player?.id ?? -1,
			};

			if (args[0] instanceof Hex) {
				const hex = args[0];
				const argsObj = args.slice(1);
				game.gamelog.add(
					{
						action: 'ability',
						target: {
							type: 'hex',
							x: hex.x,
							y: hex.y,
						},
						id: this.id,
						args: argsObj,
					},
					performer,
				);
				if (game.multiplayer) {
					game.sendMultiplayerAbility({
						target: {
							type: 'hex',
							x: hex.x,
							y: hex.y,
						},
						id: this.id,
						args: argsObj,
					});
				}
			}

			if (args[0] instanceof Creature) {
				const creature = args[0];
				const argsObj = args.slice(1);
				game.gamelog.add(
					{
						action: 'ability',
						target: {
							type: 'creature',
							crea: creature.id,
						},
						id: this.id,
						args: argsObj,
					},
					performer,
				);
				if (game.multiplayer) {
					game.sendMultiplayerAbility({
						target: {
							type: 'creature',
							crea: creature.id,
						},
						id: this.id,
						args: argsObj,
					});
				}
			}

			if (args[0] instanceof Array) {
				const argsObj = args.slice(1);

				const array = args[0].map((item) => ({ x: item.x, y: item.y }));

				game.gamelog.add(
					{
						action: 'ability',
						target: {
							type: 'array',
							array: array,
						},
						id: this.id,
						args: argsObj,
					},
					performer,
				);
				if (game.multiplayer) {
					game.sendMultiplayerAbility({
						target: {
							type: 'array',
							array: array,
						},
						id: this.id,
						args: argsObj,
					});
				}
			}
		} else {
			// Test for materialization sickness
			if (this.creature.materializationSickness && this.affectedByMatSickness) {
				return false;
			}
		}

		return this.animation2({
			arg: args,
		});
	}

	/**
	 * Helper to animation method.
	 * @param {object} o - Animation object to extend.
	 */
	animation2(o: object): void {
		const game = this.game;
		const opt = $j.extend(
			{
				callback: function () {
					// Default no-op function
				},
				arg: {},
			},
			o,
		);
		const args = opt.arg;
		const activateAbility = () => {
			const extra = args[2];
			this.activate(args[0], args[1], extra);
			this.postActivate();
		};

		game.freezedInput = true;

		// Animate

		// Only an acting (onQuery) ability turns its creature towards its
		// target: that re-facing is part of the windup and feeds the lunge's
		// facing below (see `facingFlipped`). A passive trigger — Horn Head's
		// Life Support firing back at the Plasma Field's counter damage, the
		// priest's own Plasma Field, … — merely reacts, so re-facing its owner
		// would snap the creature that is mid-animation back to its default
		// facing: Horn Head wheeling around while its Meat Sickle hook was still
		// flying at the shielded priest behind it. Abilities flagged
		// `keepFacing` (all-around area casts) likewise keep their current
		// facing: turning toward the confirmed hex would spin the caster
		// around for no tactical reason when the blast covers every side.
		if (this.getTrigger() === 'onQuery' && !this.keepFacing) {
			this.creature.facePlayerDefault();

			// Force creatures to face towards their target
			if (args[0]) {
				if (args[0] instanceof Creature) {
					this.creature.faceHex(args[0]);
				} else if (args[0] instanceof Hex) {
					this.creature.faceHex(args[0]);
				} else if (args[0] instanceof Array) {
					for (const argument of args[0]) {
						if (argument instanceof Creature || argument.creature) {
							this.creature.faceHex(argument);
						}
					}
				}
			}
		}

		// The lunge (windup then thrust) must go the direction the creature is
		// *actually* facing right now, i.e. after facePlayerDefault/faceHex above
		// have potentially flipped it to face a target behind its default
		// orientation (e.g. Horn Head's Meat Sickle cast backward). Using the
		// static player.flipped flag here (as before) ignores that re-facing, so
		// a backward-facing creature would lunge toward its old default facing
		// instead of the direction it's now actually turned to — a few pixels of
		// mismatch that's very visible on effects tracking an exact emission
		// point, like Meat Sickle's hook/chain.
		const facingFlipped = this.creature.sprite.scale.x < 0;

		// Play animations and sounds only for active abilities
		if (this.getTrigger() === 'onQuery') {
			const animId = Math.random();

			game.animationQueue.push(animId);

			let animationData = {
				duration: game.replayMode === 'load' ? 1 : 500,
				delay: game.replayMode === 'load' ? 0 : 350,
				activateAnimation: true,
				noTilt: false,
				sound: 'sounds/swing2',
			};

			if (this.getAnimationData) {
				// wrapped `args` in an array to fix ts-error 2488
				animationData = $j.extend(animationData, this.getAnimationData(...[args]));
			}
			if (game.replayMode === 'load') {
				animationData.duration = 1;
				animationData.delay = 0;
			}

			if (animationData.activateAnimation && !animationData.noTilt) {
				// A cardboard tilt forward into the strike, matching the lightning
				// demo's hit reaction — a lean, not the old back-and-forth slide.
				// The tilt is on the creature group's angle so the silhouette stays
				// on its hex while the body commits; effects tracking an emission
				// point read the sprite's own x/y, which the tilt does not move.
				const tiltOpts = {
					overrideSpeed: animationData.duration,
					tiltDir: facingFlipped ? -1 : 1,
				};
				this.creature.game.animations.tiltForward(this.creature, tiltOpts);
			}

			setTimeout(() => {
				if (!game.triggers.onUnderAttack.test(this.getTrigger())) {
					// Abilities may override the cast sound via getAnimationData
					// (e.g. Greater Pyre's pyre); it lands in the same tick as
					// activate(), syncing with the cast's visual flare.
					game.soundsys.playSFX(animationData.sound);
					activateAbility();
				}
			}, getVisibilityAwareDelay(animationData.delay));

			setTimeout(() => {
				const queue = game.animationQueue.filter((item) => item != animId);

				if (queue.length === 0) {
					// Only release if no deferred animation is still running.
					if (!game._deferredQueryMovePending) {
						game.freezedInput = false;
						if (game.multiplayer) {
							game.freezedInput = game.UI.active ? false : true;
						}
						game.grid?.refreshHoverState();
					}
				}

				game.animationQueue = queue;
			}, getVisibilityAwareDelay(animationData.duration));
		} else {
			activateAbility();
			// A passive firing while another unit's deferred ability animation is
			// still playing must not release the turn: the ability that called
			// end(true, true) owns the hand-back until its effect is over — e.g. a
			// dragged unit's onCreatureMove trigger firing mid-drag, which would
			// unfreeze the turn while the Meat Sickle chain is still reeling.
			if (game.animationQueue.length === 0 && !game._deferredQueryMovePending) {
				if (game.multiplayer) {
					game.freezedInput = game.UI.active ? false : true;
				} else {
					game.freezedInput = false;
				}
				game.grid?.refreshHoverState();
			}
		}

		if (game.replayMode === 'load') {
			// In fast-forward replay, do not wait on animation/freezedInput;
			// schedule the callback shortly after activation so the replay
			// loop always progresses.
			setTimeout(() => {
				try {
					opt.callback();
				} catch (e) {
					console.error('[Replay] callback THREW:', e);
				}
			}, 50);
			return;
		}

		let callbackCalled = false;
		const finish = () => {
			if (callbackCalled) return;
			callbackCalled = true;
			clearInterval(interval);
			clearTimeout(fallback);
			try {
				opt.callback();
			} catch (e) {
				console.error('[Replay] callback THREW:', e);
			}
		};

		const interval = setInterval(() => {
			if (!game.freezedInput) {
				finish();
			}
		}, 100);

		const fallback = setTimeout(() => finish(), 2000);
	}

	/**
	 * Get an array of units in this collection of hexes.
	 * @param hexes The targeted hexes.
	 * @return Targets in these hexes
	 */

	getTargets(hexes: Hex[]): Target[] {
		const targets: Record<number, Target> = {};
		const targetsList: Target[] = [];

		hexes.forEach((item) => {
			if (item.creature instanceof Creature) {
				if (targets[item.creature.id] === undefined) {
					targets[item.creature.id] = { hexesHit: 0, target: item.creature };

					targetsList.push(targets[item.creature.id]);
				}

				targets[item.creature.id].hexesHit += 1; // Unit has been found
			}
		});

		return targetsList;
	}

	/**
	 * Return a formatted cost.
	 * @return cost
	 */
	getFormattedCosts(): string | false {
		if (this.costs) {
			return this.getFormattedDamages(this.costs);
		}

		return false;
	}

	/**
	 * Return formatted damages.
	 * @param obj Damage object.
	 * @return damage
	 */
	getFormattedDamages(obj?: Record<string, any>): string | false {
		obj = obj || this.damages;

		if (!obj) {
			return false;
		}

		let string = '';
		const creature = this.creature;

		$j.each(obj, (key: string, value) => {
			if (key == 'special') {
				// TODO: don't manually list all the stats and masteries when needed
				string += value.replace(
					/%(health|regrowth|endurance|energy|meditation|initiative|offense|defense|movement|pierce|slash|crush|shock|burn|frost|poison|sonic|mental)%/g,
					'<span class="$1"></span>',
				);
				return;
			}

			if (key === 'energy') {
				value += creature.stats.reqEnergy;
			}

			if (string !== '') {
				string += ', ';
			}

			string += value + '<span class="' + key + '"></span>';
		});

		return string;
	}

	/**
	 * Get formattted effects.
	 * @return effect
	 */
	getFormattedEffects(): false | string {
		let string = '';

		if (!this.effects) {
			return false;
		}

		for (let i = this.effects.length - 1; i >= 0; i--) {
			if (this.effects[i].special) {
				// TODO: don't manually list all the stats and masteries when needed
				string += this.effects[i].special.replace(
					/%(health|regrowth|endurance|energy|meditation|initiative|offense|defense|movement|pierce|slash|crush|shock|burn|frost|poison|sonic|mental)%/g,
					'<span class="$1"></span>',
				);
				continue;
			}

			$j.each(this.effects[i], (key: string, value) => {
				if (string !== '') {
					string += ', ';
				}

				string += value + '<span class="' + key + '"></span>';
			});
		}

		return string;
	}

	/**
	 * targets : Array : Example : target = [ { target: crea1, hexesHit: 2 }, { target: crea2, hexesHit: 1 } ]
	 */
	areaDamage(attacker: Creature, damages, effects, targets: Target[], ignoreRetaliation: boolean) {
		let multiKill = 0;
		for (let i = 0, len = targets.length; i < len; i++) {
			if (targets[i] === undefined) {
				continue;
			}

			const dmg = new Damage(attacker, damages, targets[i].hexesHit, effects, this.game);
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
	 * Return whether there is at least one creature in the hexes that satisfies
	 * various conditions, e.g. team.
	 *
	 * @param hexes Array of hexes to test.
	 * @param {Object} o
	 * @return bool
	 */
	atLeastOneTarget(hexes: Hex[], o): boolean {
		const defaultOpt = {
			team: Team.Both,
			optTest: function () {
				return true;
			},
			pierceThroughBehavior: 'pierce',
			ignoreCreatureTest: function () {
				return false;
			},
		};

		const options = { ...defaultOpt, ...o };

		// Keep the preview current even when a target exists. Only direct
		// tests aggregate here; testDirections stores its full union separately.
		if (!this._inDirectionTest) {
			this._abilityRangeHexes = hexes;
		}

		for (let i = 0, len = hexes.length; i < len; i++) {
			const creature = hexes[i].creature;

			if (creature && options.ignoreCreatureTest(creature)) {
				continue;
			}

			if (
				!creature ||
				!isTeam(this.creature, creature, options.team) ||
				!options.optTest(creature)
			) {
				if (creature) {
					switch (options.pierceThroughBehavior as PierceThroughBehavior) {
						case 'stop': // Stop search as soon as any creature is found
							i = len; // break for loop;
							break;
						case 'targetOnly': // Pierce only members of the target team who have failed optTest
							if (!isTeam(this.creature, creature, options.team)) {
								i = len; // break for loop;
								break;
							}
						case 'pierce': // Continue search until all options are checked, or valid target found
						default:
						// Pass
					}
				}
				continue;
			}

			return true;
		}

		this.message = this.game.msg.abilities.noTarget;
		return false;
	}

	/**
	 * Test the requirement for this ability. Negative values mean maximum value of the stat.
	 * For instance : energy = -5 means energy must be lower than 5.
	 * If one requirement fails it returns false.
	 * @return Return true if ability requirements are met.
	 */
	testRequirements(): boolean {
		const game = this.game;
		const def = {
				plasma: 0,
				energy: 0,
				endurance: 0,
				remainingMovement: 0,
				stats: {
					health: 0,
					regrowth: 0,
					endurance: 0,
					energy: 0,
					meditation: 0,
					initiative: 0,
					offense: 0,
					defense: 0,
					movement: 0,
					pierce: 0,
					slash: 0,
					crush: 0,
					shock: 0,
					burn: 0,
					frost: 0,
					poison: 0,
					sonic: 0,
					mental: 0,
				},
			},
			req = $j.extend(def, this.requirements),
			abilityMsgs = game.msg.abilities;

		// Plasma
		if (req.plasma > 0) {
			if (this.creature.player.plasma < req.plasma) {
				this.message = abilityMsgs.notEnough.replace('%stat%', 'plasma');
				return false;
			}
		} else if (req.plasma < 0) {
			if (this.creature.player.plasma > -req.plasma) {
				this.message = abilityMsgs.tooMuch.replace('%stat%', 'plasma');
				return false;
			}
		}

		// Energy
		const reqEnergy = req.energy + this.creature.stats.reqEnergy;
		if (reqEnergy > 0) {
			if (this.creature.energy < reqEnergy) {
				this.message = abilityMsgs.notEnough.replace('%stat%', 'energy');
				return false;
			}
		} else if (reqEnergy < 0) {
			if (this.creature.energy > -reqEnergy) {
				this.message = abilityMsgs.tooMuch.replace('%stat%', 'energy');
				return false;
			}
		}

		// Endurance
		if (req.endurance > 0) {
			if (this.creature.endurance < req.endurance) {
				this.message = abilityMsgs.notEnough.replace('%stat%', 'endurance');
				return false;
			}
		} else if (req.endurance < 0) {
			if (this.creature.endurance > -req.endurance) {
				this.message = abilityMsgs.tooMuch.replace('%stat%', 'endurance');
				return false;
			}
		}

		// Health
		if (req.stats.health > 0) {
			if (this.creature.health <= req.stats.health) {
				this.message = abilityMsgs.notEnough.replace('%stat%', 'health');
				return false;
			}
		} else if (req.stats.health < 0) {
			if (this.creature.health > -req.stats.health) {
				this.message = abilityMsgs.tooMuch.replace('%stat%', 'health');
				return false;
			}
		}

		$j.each(req.stats, (key, value) => {
			if (value > 0) {
				if (this.creature.stats[key] < value) {
					return false;
				}
			} else if (value < 0) {
				if (this.creature.stats[key] > value) {
					return false;
				}
			}
		});

		// Meat Sickle can temporarily disable movement-tagged abilities.
		if (this.isMovementAbility && this.creature.findEffect('Meat Sickle Restriction').length) {
			this.message = 'Blocked by Meat Sickle: movement abilities are disabled this turn';
			return false;
		}

		return true;
	}

	applyCost() {
		const game = this.game;
		const creature = this.creature;

		if (this.costs === undefined) {
			return;
		}

		$j.each(this.costs, (key: string, value: number) => {
			if (typeof value == 'number') {
				if (key == 'health') {
					creature.hint(value.toString(), 'damage');
					game.log('%CreatureName' + creature.id + '% loses ' + value + ' health');
				} else if (key === 'energy') {
					value += creature.stats.reqEnergy;
				}

				creature[key] = Math.max(creature[key] - value, 0); // Cap
			}
		});

		if (this._infiniteEnergy && creature.stats.energy > 0) {
			creature.energy = creature.stats.energy;
		}

		creature.updateHealth();
		if (creature.id == game.activeCreature?.id) {
			game.UI.energyBar.animSize(creature.energy / creature.stats.energy);
		}
	}

	/**
	 * Test and get directions where there are valid targets in directions, using
	 * direction queries.
	 *
	 * @param {Object} o Dict of arguments for direction query
	 * @param {function} o.optTest Callback function receiving the target creature, for final filtering.
	 * @param {function} o.minDistance Target must be at least this distance away to be valid.
	 * @return array of ints, length of total directions, 1 if direction valid else 0
	 */
	testDirections(o: Record<string, any>): number[] {
		const defaultOpt = {
			team: Team.Enemy,
			id: this.creature.id,
			flipped: this.creature.player.flipped,
			x: this.creature.x,
			y: this.creature.y,
			directions: [1, 1, 1, 1, 1, 1],
			includeCreature: true,
			stopOnCreature: true,
			pierceThroughBehavior: 'stop',
			distance: 0,
			minDistance: 0,
			sourceCreature: undefined,
			optTest: function () {
				return true;
			},
			ignoreCreatureTest: function () {
				return false;
			},
		};

		o = $j.extend(defaultOpt, o);

		const outDirections = [];
		let deadzone = [];

		// Collect all reachable direction hexes so the UI can visualise the range.
		const allDirHexes: Hex[] = [];
		this._inDirectionTest = true;

		for (let i = 0, len = o.directions.length; i < len; i++) {
			if (!o.directions[i]) {
				outDirections.push(0);
				continue;
			}

			let fx = 0;

			if (o.sourceCreature instanceof Creature) {
				const flipped = o.sourceCreature.player.flipped;

				if ((!flipped && i > 2) || (flipped && i < 3)) {
					fx = -1 * (o.sourceCreature.size - 1);
				}
			}

			let dir = this.game.grid.getHexLine(o.x + fx, o.y, i, o.flipped);

			if (o.distance > 0) {
				dir = dir.slice(0, o.distance + 1);
			}

			if (o.minDistance > 0) {
				// The untargetable area between the unit and the minimum distance.
				deadzone = dir.slice(0, o.minDistance);
				deadzone = arrayUtils.filterCreature(
					deadzone,
					o.includeCreature,
					o.stopOnCreature,
					o.id,
					o.sourceCreature,
					o.pierceNumber,
					o.pierceThroughBehavior as PierceThroughBehavior,
					o.team,
					o.ignoreCreatureTest,
				);

				dir = dir.slice(
					// 1 greater than expected to exclude current (source creature) hex.
					o.minDistance,
				);
			}

			dir = arrayUtils.filterCreature(
				dir,
				o.includeCreature,
				o.stopOnCreature,
				o.id,
				o.sourceCreature,
				o.pierceNumber,
				o.pierceThroughBehavior as PierceThroughBehavior,
				o.team,
				o.ignoreCreatureTest,
			);
			allDirHexes.push(...dir);

			/* If the ability has a minimum distance and units should block LOS, this
			direction cannot be used if there is a unit in the deadzone. */
			const blockingUnitInDeadzone =
				o.stopOnCreature && deadzone.length && this.atLeastOneTarget(deadzone, o);
			const targetInDirection = this.atLeastOneTarget(dir, o);
			const isValidDirection = targetInDirection && !blockingUnitInDeadzone;
			outDirections.push(isValidDirection ? 1 : 0);
		}

		this._inDirectionTest = false;
		// Store the union of all direction hexes for UI range preview.
		this._abilityRangeHexes = allDirHexes;

		return outDirections;
	}

	/**
	 * Test whether there are valid targets in directions, using direction queries.
	 *
	 * @param {Object} o - Dict of arguments for direction query.
	 * @return true if valid targets in at least one direction, else false
	 */
	testDirection(o: object): boolean {
		const directions = this.testDirections(o);

		for (let i = 0, len = directions.length; i < len; i++) {
			if (directions[i] === 1) {
				this.message = '';
				return true;
			}
		}

		this.message = this.game.msg.abilities.noTarget;
		return false;
	}

	/**
	 * Determine if the ability is being used in the opposite direction to the creature's
	 * natural facing direction.
	 *
	 * i.e. red player's right facing Headless is targeting a creature to its left.
	 *
	 * @param direction The direction the ability is being used.
	 * @returns is the ability being used backwards.
	 */
	isTargetingBackwards(direction: Direction): boolean {
		return (
			(this.creature.player.flipped && direction < Direction.DownLeft) ||
			(!this.creature.player.flipped && direction > Direction.DownRight)
		);
	}
}
