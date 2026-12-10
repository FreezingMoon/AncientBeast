/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Ability } from '../../ability';
import {
	AbilityType,
	all,
	announceUpgrade,
	any,
	applyCost,
	applyDamageModifiers,
	applyEffect,
	areaDamage,
	canUseAbility,
	createDamage,
	dealDamage,
	defineAbilities,
	getTargetHexes,
	getTargets,
	hasTarget,
	hasUpgrade,
	hasValidTarget,
	heal,
	isAbilityUpgraded,
	isUpgradedPerUse,
	not,
	notDisabledBy,
	notUsedThisTurn,
	pushTarget,
	queryTarget,
	requirementsMet,
	resolveCosts,
	scaleBy,
	setAbilityCost,
	targetArea,
	targetChoice,
	targetCreature,
	targetDirection,
	targetHex,
	targetSelf,
	upgradeValue,
	usesLeftBeforeUpgrade,
	usesPerTurn,
	whenUpgraded,
} from '../../abilities/core';
import loadAbolishedAbilities from '../../abilities/Abolished';
import loadCyberWolfAbilities from '../../abilities/Cyber-Wolf';
import loadSwineThugAbilities from '../../abilities/Swine-Thug';
import { Creature } from '../../creature';
import { Damage } from '../../damage';
import { Effect } from '../../effect';
import { Hex } from '../../utility/hex';
import * as matrices from '../../utility/matrices';
import * as pointFacadeModule from '../../utility/pointfacade';
import { Team } from '../../utility/team';
import { unitData } from '../../units';

jest.mock('../../display/camera', () => ({
	shakeBoard: jest.fn(),
}));

function makeMockCreature(overrides: Record<string, any> = {}): Creature {
	const creature = Object.create(Creature.prototype);
	const team = overrides.team ?? 0;
	Object.assign(creature, {
		id: overrides.id ?? 1,
		team,
		type: overrides.type ?? 'A3',
		name: overrides.name ?? 'Test Unit',
		size: overrides.size ?? 1,
		x: overrides.x ?? 4,
		y: overrides.y ?? 4,
		health: overrides.health ?? 100,
		energy: overrides.energy ?? 100,
		endurance: overrides.endurance ?? 50,
		turnsActive: overrides.turnsActive ?? 0,
		accumulatedTeleportRange: overrides.accumulatedTeleportRange ?? 0,
		materializationSickness: false,
		dead: false,
		effects: overrides.effects ?? [],
		abilities: overrides.abilities ?? [],
		hexagons: overrides.hexagons ?? [],
		stats: {
			health: 100,
			regrowth: 5,
			endurance: 50,
			energy: 100,
			meditation: 20,
			initiative: 50,
			offense: 0,
			defense: 0,
			movement: 3,
			pierce: 0,
			slash: 0,
			crush: 0,
			shock: 0,
			burn: 0,
			frost: 0,
			poison: 0,
			sonic: 0,
			mental: 0,
			reqEnergy: 0,
			moveable: true,
			...(overrides.stats ?? {}),
		},
		player: overrides.player ?? {
			id: team,
			team,
			plasma: 20,
			flipped: false,
			score: [],
			creatures: [],
		},
		creatureSprite: overrides.creatureSprite ?? {
			sprite: overrides.sprite ?? { scale: { x: 1, y: 1 }, x: 0, y: 0 },
			showBonfireSpringHint: jest.fn(),
		},
		takeDamage:
			overrides.takeDamage ??
			jest.fn((dmg: Damage) => ({
				kill: false,
				damages: { ...dmg.damages, total: 10 },
				damageObj: dmg,
			})),
		heal: overrides.heal ?? jest.fn(),
		recharge: overrides.recharge ?? jest.fn(),
		moveTo: overrides.moveTo ?? jest.fn(),
		queryMove: overrides.queryMove ?? jest.fn(),
		hint: overrides.hint ?? jest.fn(),
		updateHealth: overrides.updateHealth ?? jest.fn(),
		updateAlteration: overrides.updateAlteration ?? jest.fn(),
		hideActivePlasmaShield: jest.fn(),
		facePlayerDefault: jest.fn(),
		faceHex: jest.fn(),
		findEffect:
			overrides.findEffect ??
			jest.fn((effectName: string) =>
				(creature.effects as Effect[]).filter((eff) => eff.name === effectName),
			),
		addEffect:
			overrides.addEffect ??
			jest.fn((eff: Effect) => {
				creature.effects.push(eff);
			}),
		replaceEffect:
			overrides.replaceEffect ??
			jest.fn((eff: Effect) => {
				creature.effects = creature.effects.filter(
					(existing: Effect) => existing.name !== eff.name,
				);
				creature.effects.push(eff);
			}),
		getHexMap: overrides.getHexMap ?? jest.fn(() => []),
		adjacentHexes: overrides.adjacentHexes ?? jest.fn(() => []),
	});

	return creature as Creature;
}

function makeHex(x: number, y: number, creature?: Creature): Hex {
	const hex = Object.create(Hex.prototype);
	Object.defineProperties(hex, {
		x: { value: x, writable: true, enumerable: true, configurable: true },
		y: { value: y, writable: true, enumerable: true, configurable: true },
		pos: { value: { x, y }, writable: true, enumerable: true, configurable: true },
		creature: { value: creature, writable: true, enumerable: true, configurable: true },
		direction: { value: 0, writable: true, enumerable: true, configurable: true },
	});
	Object.assign(hex, {
		isWalkable: jest.fn(() => true),
		createTrap: jest.fn((type: string, effects: Effect[]) => ({
			x,
			y,
			type,
			effects,
			hex,
			destroy: jest.fn(),
		})),
		cleanOverlayVisualState: jest.fn(),
		cleanDisplayVisualState: jest.fn(),
		overlayVisualState: jest.fn(),
		displayVisualState: jest.fn(),
	});
	return hex as Hex;
}

function makeMockGame(overrides: Record<string, any> = {}): any {
	const hexes: Hex[][] = [];
	for (let y = 0; y < 9; y++) {
		hexes[y] = [];
		const cols = y % 2 === 0 ? 15 : 16;
		for (let x = 0; x < cols; x++) {
			hexes[y][x] = makeHex(x, y);
		}
	}
	const allhexes = hexes.flat();

	const game: any = {
		abilities: {},
		creatures: [],
		effects: [],
		traps: [],
		effectId: 1,
		trapId: 1,
		turn: 1,
		abilityUpgrades: 3,
		activeCreature: undefined,
		freezedInput: false,
		_deferredQueryMovePending: 0,
		animationQueue: [],
		multiplayer: false,
		metaPowersState: {
			resetCooldowns: false,
			infiniteEnergy: false,
			executeMonster: false,
			disableMaterializationSickness: false,
		},
		channels: {
			metaPowers: { on: jest.fn(), emit: jest.fn() },
			creature: { on: jest.fn(), emit: jest.fn() },
			ui: { on: jest.fn(), emit: jest.fn() },
			hex: { on: jest.fn(), emit: jest.fn() },
		},
		triggers: {
			onQuery: /onQuery/,
			onUnderAttack: /onUnderAttack/,
		},
		msg: {
			abilities: {
				notEnough: 'Not enough %stat%.',
				tooMuch: 'Too much %stat%.',
				noTarget: 'No target available.',
				alreadyUsed: 'Ability already used!',
			},
		},
		UI: {
			selectAbility: jest.fn(),
			updateAbilityUpgrades: jest.fn(),
			btnDelay: { changeState: jest.fn() },
			energyBar: { animSize: jest.fn() },
			abilitiesButtons: [
				{ changeState: jest.fn() },
				{ changeState: jest.fn() },
				{ changeState: jest.fn() },
				{ changeState: jest.fn() },
			],
			_abilityPanelAnimating: false,
		},
		soundsys: {
			playSFX: jest.fn(),
		},
		animations: {
			tiltForward: jest.fn(),
			projectile: jest.fn(() => [{ onComplete: { add: jest.fn() } }, { destroy: jest.fn() }, 1]),
		},
		gamelog: {
			add: jest.fn(),
		},
		log: jest.fn(),
		clearOncePerDamageChain: jest.fn(),
		registerSnapshotEffectBehavior: jest.fn(),
		onCreatureMove: jest.fn(),
		retrieveCreatureStats: jest.fn((typeOrId: string) => {
			const found = unitData.find(
				(u) => u.id === typeOrId || `${u.realm}${u.level}` === typeOrId || u.name === typeOrId,
			);
			if (found) {
				return found;
			}
			return {
				id: 'test-unit',
				ability_info: [
					{ title: 'Passive Slot' },
					{ title: 'Basic Slot', costs: { energy: 10 }, damages: { slash: 10 } },
					{ title: 'Special Slot', costs: { energy: 25 }, damages: { burn: 15 } },
					{ title: 'Ultimate Slot', costs: { energy: 40 }, damages: { crush: 20 } },
				],
			};
		}),
		gameEngine: {
			add: {
				sprite: jest.fn(() => ({ setOrigin: jest.fn(), destroy: jest.fn() })),
			},
		},
		grid: {
			hexes,
			allhexes,
			trapGroup: {},
			orderCreatureZ: jest.fn(),
			querySelf: jest.fn(),
			queryCreature: jest.fn(),
			queryHexes: jest.fn(),
			queryDirection: jest.fn(),
			queryChoice: jest.fn(),
			getFlyingRange: jest.fn((x: number, y: number, r: number) =>
				allhexes.filter(
					(h) => !(h.x === x && h.y === y) && Math.abs(h.x - x) + Math.abs(h.y - y) <= r,
				),
			),
			getHexMap: jest.fn((x: number, y: number) => {
				const row = hexes[y];
				return row ? row.slice(Math.max(0, x + 1), Math.min(row.length, x + 4)) : [];
			}),
			getHexLine: jest.fn((x: number, y: number, direction: number) => {
				const row = hexes[y] ?? [];
				if (direction === 1) {
					return row.slice(x);
				}
				if (direction === 4) {
					return row.slice(0, x + 1).reverse();
				}
				return row[x] ? [row[x]] : [];
			}),
			refreshHoverState: jest.fn(),
		},
		...overrides,
	};

	return game;
}

describe('Modular ability core primitives', () => {
	let game: any;

	beforeEach(() => {
		game = makeMockGame();
	});

	describe('AbilityType & Ability.type getter', () => {
		test('maps slot indices 0..3 to Passive, Basic, Special, and Ultimate without adding own properties', () => {
			expect(AbilityType.Passive).toBe(0);
			expect(AbilityType.Basic).toBe(1);
			expect(AbilityType.Special).toBe(2);
			expect(AbilityType.Ultimate).toBe(3);

			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);

			const caster = makeMockCreature({ type: 'custom' });
			const slots = [0, 1, 2, 3] as const;
			const expected = [
				AbilityType.Passive,
				AbilityType.Basic,
				AbilityType.Special,
				AbilityType.Ultimate,
			];

			slots.forEach((slot, idx) => {
				const ability = new Ability(caster, slot, game);
				expect(ability.type).toBe(expected[idx]);
				expect(Object.prototype.hasOwnProperty.call(ability, 'type')).toBe(false);
			});
		});
	});

	describe('defineAbilities', () => {
		test('stores plain object definitions on G.abilities, wires default require/query safely, and supports typed local state', () => {
			type LocalState = { _comboCount?: number };
			const enemyHex = game.grid.hexes[4][5];
			const enemy = makeMockCreature({ id: 2, team: 1, hexagons: [enemyHex] });
			enemyHex.creature = enemy;

			defineAbilities<LocalState>(game, 'test-unit', [
				{
					trigger: 'onStartPhase',
					_comboCount: 2,
					activate() {
						this._comboCount = (this._comboCount ?? 0) + 1;
					},
				},
				{
					trigger: 'onQuery',
					targeting: targetCreature({
						team: Team.Enemy,
						hexes: () => [enemyHex],
					}),
					activate(target: Creature) {
						dealDamage(this, target);
					},
				},
				{
					trigger: 'onQuery',
					require() {
						return false;
					},
				},
				{
					trigger: 'onQuery',
				},
			]);

			expect(Array.isArray(game.abilities['test-unit'])).toBe(true);
			expect(game.abilities['test-unit']).toHaveLength(4);

			// Passive definitions must NOT auto-attach a query() method (preserves tutorial checks).
			expect(game.abilities['test-unit'][0].query).toBeUndefined();
			expect(typeof game.abilities['test-unit'][0].require).toBe('function');

			// Active definitions with targeting auto-wire query().
			expect(typeof game.abilities['test-unit'][1].query).toBe('function');

			// Custom require overrides are preserved.
			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom' });
			game.creatures[caster.id] = caster;
			const customRequireAbility = new Ability(caster, 2, game);
			expect(customRequireAbility.require()).toBe(false);

			// Spread-object fakeThis compatibility for existing unit test style.
			const spreadPassive = {
				...game.abilities['test-unit'][0],
				creature: caster,
				game,
				testRequirements: () => true,
			};
			expect(spreadPassive.require?.()).toBe(true);
			spreadPassive.activate?.();
			expect(spreadPassive._comboCount).toBe(3);
		});
	});

	describe('usability combinators & canUse message order', () => {
		test('all, any, not, requirementsMet, hasTarget, notUsedThisTurn, usesPerTurn, and notDisabledBy compose cleanly', () => {
			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom', energy: 50 });
			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);
			const ability = new Ability(caster, 1, game);

			const failA = (ab: Ability) => {
				ab.message = 'Failed A';
				return false;
			};
			const failB = (ab: Ability) => {
				ab.message = 'Failed B';
				return false;
			};
			const pass = () => true;

			expect(all(pass, failA, failB)(ability)).toBe(false);
			expect(ability.message).toBe('Failed A');

			ability.message = '';
			expect(any(failA, pass, failB)(ability)).toBe(true);
			expect(ability.message).toBe('');
			expect(any()(ability)).toBe(false);
			expect(any(failA, failB)(ability)).toBe(false);
			expect(ability.message).toBe('Failed B');

			ability.message = '';
			expect(not(failA)(ability)).toBe(true);
			expect(ability.message).toBe('');
			expect(not(pass, 'Must not pass')(ability)).toBe(false);
			expect(ability.message).toBe('Must not pass');

			expect(requirementsMet(ability)).toBe(true);

			ability.used = true;
			expect(notUsedThisTurn(ability)).toBe(false);
			expect(ability.message).toBe('Ability already used!');
			ability._disableCooldowns = true;
			expect(notUsedThisTurn(ability)).toBe(true);
			ability._disableCooldowns = false;
			ability.used = false;

			ability.timesUsedThisTurn = 1;
			expect(usesPerTurn(1)(ability)).toBe(false);
			expect(usesPerTurn(2)(ability)).toBe(true);
			expect(usesPerTurn((ab) => (ab.isUpgraded() ? 3 : 1))(ability)).toBe(false);
			ability._disableCooldowns = true;
			expect(usesPerTurn(1)(ability)).toBe(true);
			ability._disableCooldowns = false;

			const silenceEffect = new Effect('Silenced', caster, caster, '', {}, game);
			caster.effects.push(silenceEffect);
			expect(notDisabledBy('Silenced', 'Ability silenced.')(ability)).toBe(false);
			expect(ability.message).toBe('Ability silenced.');
			caster.effects = [];
			expect(notDisabledBy('Silenced')(ability)).toBe(true);

			const emptyHex = game.grid.hexes[2][2];
			expect(hasTarget(targetCreature({ hexes: () => [emptyHex] }))(ability)).toBe(false);
			expect(ability.message).toBe('No target available.');
		});

		test('enforces requirements -> usability -> hitsPerTurn -> targeting message precedence', () => {
			const targetHexObj = game.grid.hexes[4][5];
			let customGate = false;

			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{
					trigger: 'onQuery',
					costSpec: { base: { energy: 30 } },
					usability: [
						(ab) => {
							if (!customGate) {
								ab.message = 'Custom gate closed.';
								return false;
							}
							return true;
						},
					],
					hitsPerTurn: 1,
					targeting: targetCreature({
						team: Team.Enemy,
						hexes: () => [targetHexObj],
					}),
				},
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);

			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom', energy: 10 });
			const ability = new Ability(caster, 1, game);

			// 1. Insufficient energy fails first in testRequirements().
			expect(ability.canUse()).toBe(false);
			expect(ability.message).toBe('Not enough energy.');

			// 2. With energy met, custom usability condition runs next.
			caster.energy = 50;
			expect(ability.canUse()).toBe(false);
			expect(ability.message).toBe('Custom gate closed.');

			// 3. With usability met, hitsPerTurn is checked before targeting.
			customGate = true;
			ability.timesUsedThisTurn = 1;
			expect(ability.canUse()).toBe(false);
			expect(ability.message).toBe('Ability already used!');

			// 4. With turn uses available, targeting runs and sets noTarget.
			ability.timesUsedThisTurn = 0;
			expect(ability.canUse()).toBe(false);
			expect(ability.message).toBe('No target available.');

			// 5. With an enemy on targetHexObj, canUse() returns true.
			targetHexObj.creature = makeMockCreature({ id: 2, team: 1, hexagons: [targetHexObj] });
			expect(ability.canUse()).toBe(true);
			expect(canUseAbility(ability)).toBe(true);
		});
	});

	describe('costSpec, resolveCosts, setAbilityCost, and applyCost', () => {
		test('synchronizes costs and requirements across upgrade transitions and UI formatting', () => {
			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{ trigger: 'onQuery' },
				{
					trigger: 'onQuery',
					costSpec: {
						base: { energy: 40 },
						upgraded: { energy: 25 },
					},
				},
				{ trigger: 'onQuery' },
			]);

			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom', energy: 30 });
			game.activeCreature = caster;
			const ability = new Ability(caster, 2, game);

			expect(ability.costs).toEqual({ energy: 40 });
			expect(ability.requirements).toEqual({ energy: 40 });
			expect(ability.getFormattedCosts()).toBe('40<span class="energy"></span>');
			expect(ability.testRequirements()).toBe(false);

			// Upgrade the ability and verify UI formatting updates even before require() runs.
			ability.setUpgraded();
			ability.timesUsed = game.abilityUpgrades;
			expect(ability.getFormattedCosts()).toBe('25<span class="energy"></span>');
			expect(ability.costs).toEqual({ energy: 25 });
			expect(ability.requirements).toEqual({ energy: 25 });
			expect(ability.testRequirements()).toBe(true);

			// Runtime upgrade silence (e.g. Miss Creeper) reverts cost cleanly back to base.
			const originalIsUpgraded = ability.isUpgraded.bind(ability);
			ability.isUpgraded = () => false;
			resolveCosts(ability);
			expect(ability.costs).toEqual({ energy: 40 });
			expect(ability.requirements).toEqual({ energy: 40 });
			ability.isUpgraded = originalIsUpgraded;

			// setAbilityCost + applyCost deducts energy (+ reqEnergy) and health with log/hint.
			caster.stats.reqEnergy = 5;
			caster.energy = 50;
			caster.health = 80;
			setAbilityCost(ability, { energy: 20, health: 10 });
			applyCost(ability);

			expect(caster.energy).toBe(25);
			expect(caster.health).toBe(70);
			expect(caster.hint).toHaveBeenCalledWith('10', 'damage');
			expect(game.log).toHaveBeenCalledWith('%CreatureName1% loses 10 health');
			expect(game.UI.energyBar.animSize).toHaveBeenCalledWith(0.25);

			// Infinite Energy meta power refills energy to max after paying cost.
			ability._infiniteEnergy = true;
			applyCost(ability);
			expect(caster.energy).toBe(100);
		});
	});

	describe('upgradeValue & per-use vs per-round upgrade rules', () => {
		test('distinguishes active per-use upgrades, passive per-round upgrades, and abilityUpgrades === -1', () => {
			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{ trigger: 'onQuery', range: { regular: 3, upgraded: 6 } },
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);

			const caster = makeMockCreature({ id: 7, team: 0, type: 'custom', turnsActive: 1 });
			const passive = new Ability(caster, 0, game);
			const active = new Ability(caster, 1, game);

			expect(isUpgradedPerUse(passive)).toBe(false);
			expect(isUpgradedPerUse(active)).toBe(true);
			expect(usesLeftBeforeUpgrade(passive)).toBe(2);
			expect(usesLeftBeforeUpgrade(active)).toBe(3);
			const activeRange = active.range ?? { regular: 0 };
			expect(active.upgradeValue(activeRange)).toBe(3);

			// Upgrade active ability by reaching threshold uses.
			active.setUpgraded();
			active.timesUsed = 3;
			expect(hasUpgrade(active)).toBe(true);
			expect(isAbilityUpgraded(active)).toBe(true);
			expect(active.upgradeValue(activeRange)).toBe(6);
			expect(upgradeValue(active, { regular: 'base' })).toBe('base');

			// Upgrade passive ability by reaching threshold turnsActive.
			passive.setUpgraded();
			caster.turnsActive = 3;
			expect(passive.isUpgraded()).toBe(true);

			// Match setting abilityUpgrades = -1 disables all upgrades globally.
			game.abilityUpgrades = -1;
			expect(active.hasUpgrade()).toBe(false);
			expect(active.isUpgraded()).toBe(false);
			expect(active.upgradeValue(activeRange)).toBe(3);

			// announceUpgrade awards score bonus exactly once per (creature, slot).
			game.abilityUpgrades = 3;
			announceUpgrade(active);
			announceUpgrade(active);
			expect(caster.player.score).toHaveLength(1);
			expect(caster.player.score[0]).toEqual({
				type: 'upgrade',
				ability: 1,
				creature: caster,
			});
		});
	});

	describe('targeting specs (self, creature, hex, area, direction, choice) & mirror-match safety', () => {
		test('evaluates targets, populates _abilityRangeHexes, and forwards exact confirm args to animation()', () => {
			const selfHex = game.grid.hexes[4][4];
			const enemyHex = game.grid.hexes[4][5];
			const farHex = game.grid.hexes[4][7];

			const caster = makeMockCreature({
				id: 1,
				team: 0,
				type: 'custom',
				x: 4,
				y: 4,
				hexagons: [selfHex],
				adjacentHexes: jest.fn(() => [enemyHex]),
				getHexMap: jest.fn(() => [enemyHex]),
			});
			selfHex.creature = caster;
			const enemy = makeMockCreature({
				id: 2,
				team: 1,
				x: 5,
				y: 4,
				hexagons: [enemyHex],
			});
			enemyHex.creature = enemy;
			game.creatures[1] = caster;
			game.creatures[2] = enemy;

			const sharedCreatureSpec = targetCreature({
				team: Team.Enemy,
				pattern: matrices.front1hex,
			});

			defineAbilities(game, 'test-unit', [
				{ trigger: 'onQuery', targeting: targetSelf({ confirmText: 'Activate' }) },
				{ trigger: 'onQuery', targeting: sharedCreatureSpec },
				{
					trigger: 'onQuery',
					range: { regular: 2, upgraded: 5 },
					targeting: targetDirection({
						team: Team.Enemy,
						distanceFalloff: 2,
					}),
				},
				{
					trigger: 'onQuery',
					targeting: targetChoice({
						team: Team.Enemy,
						choices: () => [[enemyHex], [farHex]],
					}),
				},
			]);

			// 1. Self targeting
			const selfAb = new Ability(caster, 0, game);
			const animSpy0 = jest.spyOn(selfAb, 'animation').mockImplementation(() => undefined);
			expect(selfAb.targeting && hasValidTarget(selfAb, selfAb.targeting)).toBe(true);
			expect(selfAb._abilityRangeHexes).toBeUndefined();
			selfAb.query?.();
			expect(game.grid.querySelf).toHaveBeenCalledTimes(1);
			game.grid.querySelf.mock.calls[0][0].fnOnConfirm(caster, { foo: 1 }, { meta: true });
			expect(animSpy0).toHaveBeenCalledWith(caster, { foo: 1 }, { meta: true });

			// 2. Creature targeting + mirror-match statelessness check
			const mirrorEmptyCaster = makeMockCreature({
				id: 3,
				team: 1,
				type: 'custom',
				getHexMap: jest.fn(() => [farHex]),
			});
			const creatureAb1 = new Ability(caster, 1, game);
			const creatureAb2 = new Ability(mirrorEmptyCaster, 1, game);
			expect(creatureAb1.canUse()).toBe(true);
			expect(creatureAb2.canUse()).toBe(false);
			expect(creatureAb1._abilityRangeHexes).toBeUndefined();
			expect(creatureAb2._abilityRangeHexes).toEqual([farHex]);

			const animSpy1 = jest.spyOn(creatureAb1, 'animation').mockImplementation(() => undefined);
			creatureAb1.query?.();
			game.grid.queryCreature.mock.calls[0][0].fnOnConfirm(enemy, { slot: 1 });
			expect(animSpy1).toHaveBeenCalledWith(enemy, { slot: 1 });

			// 3. Direction targeting (resolving range via upgradeValue)
			const dirAb = new Ability(caster, 2, game);
			expect(dirAb.targeting && getTargetHexes(dirAb, dirAb.targeting).length).toBeGreaterThan(0);
			expect(dirAb.canUse()).toBe(true);
			dirAb.setUpgraded();
			dirAb.timesUsed = game.abilityUpgrades;
			dirAb.query?.();
			expect(game.grid.queryDirection).toHaveBeenCalledWith(
				expect.objectContaining({
					distance: 5,
					distanceFalloff: 2,
					team: Team.Enemy,
				}),
			);

			// 4. Choice targeting
			const choiceAb = new Ability(caster, 3, game);
			const animSpy3 = jest.spyOn(choiceAb, 'animation').mockImplementation(() => undefined);
			expect(choiceAb.canUse()).toBe(true);
			choiceAb.query?.();
			const choiceCall = game.grid.queryChoice.mock.calls[0][0];
			choiceCall.fnOnConfirm([enemyHex], { choiceIndex: 0 });
			expect(animSpy3).toHaveBeenCalledWith([enemyHex], { choiceIndex: 0 });

			// 5. Hex & Area targeting helpers
			const hexSpec = targetHex({ flyingRange: 3 });
			expect(hasValidTarget(selfAb, hexSpec)).toBe(true);
			queryTarget(selfAb, hexSpec);
			expect(game.grid.queryHexes).toHaveBeenCalled();

			const areaSpec = targetArea({ distance: 1, requireCreature: true, team: Team.Enemy });
			expect(hasValidTarget(selfAb, areaSpec)).toBe(true);
			queryTarget(selfAb, areaSpec);
			expect(game.grid.queryHexes).toHaveBeenCalledTimes(2);
		});
	});

	describe('actions & modifiers & hitsPerTurn', () => {
		test('dealDamage, createDamage, applyDamageModifiers, areaDamage, getTargets, heal, pushTarget, and applyEffect work together', () => {
			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{
					trigger: 'onQuery',
					hitsPerTurn: 2,
					modifiers: {
						slash: whenUpgraded(5),
						'*': scaleBy((ctx) => (ctx.target && ctx.target.health < 50 ? 2 : 1)),
					},
				},
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);

			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom' });
			const healthyEnemy = makeMockCreature({ id: 2, team: 1, health: 90 });
			const woundedEnemy = makeMockCreature({ id: 3, team: 1, health: 30 });
			const ability = new Ability(caster, 1, game);
			ability.damages = { slash: 10, special: '%slash% bonus' } as any;

			// Non-upgraded against healthy target: slash = 10, special preserved without NaN.
			const basePreview = applyDamageModifiers(ability, ability.damages, ability.modifiers, {
				target: healthyEnemy,
			});
			expect(basePreview).toEqual({ slash: 10, special: '%slash% bonus' });

			// Upgraded against wounded target: (10 + 5) * 2 = 30.
			ability.setUpgraded();
			ability.timesUsed = game.abilityUpgrades;
			const dmgObj = createDamage(ability, { counter: true }, woundedEnemy);
			expect(dmgObj.counter).toBe(true);
			expect(dmgObj.damages).toEqual({ slash: 30, special: '%slash% bonus' });
			expect((ability.damages as any).slash).toBe(10); // Original damages object not mutated!

			// dealDamage guards instanceof Creature and preserves 1-arg vs 2-arg takeDamage calls.
			expect(dealDamage(ability, null)).toBeUndefined();
			expect(dealDamage(ability, { takeDamage: jest.fn() } as unknown as Creature)).toBeUndefined();

			dealDamage(ability, woundedEnemy);
			expect((woundedEnemy.takeDamage as jest.Mock).mock.calls[0]).toHaveLength(1);
			const firstHit = (woundedEnemy.takeDamage as jest.Mock).mock.calls[0][0] as Damage;
			expect(firstHit.damages.slash).toBe(30);

			dealDamage(ability, healthyEnemy, { ignoreRetaliation: true, isFromTrap: false });
			expect((healthyEnemy.takeDamage as jest.Mock).mock.calls[0][1]).toEqual({
				ignoreRetaliation: true,
				isFromTrap: false,
			});

			// getTargets & areaDamage combo scoring
			const h1 = makeHex(5, 4, healthyEnemy);
			const h2 = makeHex(6, 4, healthyEnemy);
			const h3 = makeHex(5, 5, woundedEnemy);
			const targets = getTargets([h1, h2, h3]);
			expect(targets).toEqual([
				{ target: healthyEnemy, hexesHit: 2 },
				{ target: woundedEnemy, hexesHit: 1 },
			]);

			(healthyEnemy.takeDamage as jest.Mock).mockReturnValueOnce({ kill: true });
			(woundedEnemy.takeDamage as jest.Mock).mockReturnValueOnce({ kill: true });
			areaDamage(ability, caster, { burn: 20 }, [], targets, false);
			expect(caster.player.score).toContainEqual({ type: 'combo', kills: 2 });

			// heal, pushTarget, applyEffect
			heal(ability, healthyEnemy, 25, { isRegrowth: true, log: false });
			expect(healthyEnemy.heal).toHaveBeenCalledWith(25, true, false);
			heal(ability, null, 25);

			const dest = makeHex(8, 4);
			expect(pushTarget(ability, null, dest)).toBe(false);
			expect(pushTarget(ability, healthyEnemy, dest)).toBe(true);
			expect(healthyEnemy.moveTo).toHaveBeenCalledWith(
				dest,
				expect.objectContaining({ animation: 'push', overrideSpeed: 800 }),
			);

			const eff = applyEffect(ability, healthyEnemy, {
				name: 'Burned',
				trigger: 'onStartPhase',
				options: { alterations: { burn: -2 } },
			});
			expect(eff.name).toBe('Burned');
			expect((healthyEnemy.addEffect as jest.Mock).mock.calls[0]).toEqual([eff]);

			const replaced = applyEffect(ability, healthyEnemy, {
				name: 'Burned',
				replace: true,
				options: { stackable: false, alterations: { burn: -4 } },
			});
			expect(healthyEnemy.replaceEffect).toHaveBeenCalledWith(replaced);

			// hitsPerTurn: 2 keeps ability usable after 1st activation and marks used on 2nd.
			game.activeCreature = caster;
			ability.end();
			ability.postActivate();
			expect(ability.used).toBe(false);
			expect(ability.timesUsedThisTurn).toBe(1);
			expect(ability.canUse()).toBe(true);

			ability.end();
			ability.postActivate();
			expect(ability.used).toBe(true);
			expect(ability.timesUsedThisTurn).toBe(2);
			expect(ability.canUse()).toBe(false);
		});
	});

	describe('Migrated exemplar units (Cyber-Wolf, Swine-Thug, Abolished)', () => {
		test('Cyber-Wolf abilities handle trigger upgrade, energy steal, rocket costSpec, and rocket scaling', () => {
			loadCyberWolfAbilities(game);
			const frontHex = game.grid.hexes[4][5];
			const enemy = makeMockCreature({
				id: 2,
				team: 1,
				energy: 6,
				hexagons: [frontHex],
			});
			frontHex.creature = enemy;

			const wolf = makeMockCreature({
				id: 1,
				team: 0,
				type: 'A3',
				name: 'Cyber Wolf',
				size: 2,
				x: 4,
				y: 4,
				energy: 80,
				getHexMap: jest.fn(() => [frontHex]),
			});
			game.creatures[1] = wolf;
			game.creatures[2] = enemy;
			wolf.abilities = [0, 1, 2, 3].map((slot) => new Ability(wolf, slot as 0 | 1 | 2 | 3, game));

			// Slot 0: Bad Doggie
			expect(wolf.abilities[0].getTrigger()).toBe('onStartPhase');
			wolf.abilities[0].setUpgraded();
			wolf.turnsActive = game.abilityUpgrades;
			expect(wolf.abilities[0].getTrigger()).toBe('onStartPhase onEndPhase');
			wolf.abilities[0].activate?.();
			expect(enemy.takeDamage).toHaveBeenCalledTimes(1);
			expect(wolf.abilities[0].used).toBe(false);

			// Slot 1: Metal Hand (upgraded steals min(shockDamage, target.energy))
			wolf.abilities[1].setUpgraded();
			wolf.abilities[1].timesUsed = game.abilityUpgrades;
			expect(wolf.abilities[1].require()).toBe(true);
			(enemy.takeDamage as jest.Mock).mockReturnValueOnce({
				kill: false,
				damages: { crush: 12, shock: 8, total: 20 },
			});
			wolf.abilities[1].activate?.(enemy);
			expect(enemy.energy).toBe(0);
			expect(wolf.recharge).toHaveBeenCalledWith(6, false);

			// Slot 2: Rocket Launcher costSpec (40 base -> 30 upgraded) & missed rocket tokens
			expect(wolf.abilities[2].require()).toBe(true);
			expect(wolf.abilities[2].costs).toEqual({ energy: 40 });
			wolf.abilities[2].setUpgraded();
			wolf.abilities[2].timesUsed = game.abilityUpgrades;
			expect(wolf.abilities[2].require()).toBe(true);
			expect(wolf.abilities[2].costs).toEqual({ energy: 30 });

			// Slot 3: Target Locking fails with 'No rocket launched.' when token === 0
			expect(wolf.abilities[3].require()).toBe(false);
			expect(wolf.abilities[3].message).toBe('No rocket launched.');

			// With 3 missed rockets: un-upgraded redirects at most 2, upgraded redirects all remaining.
			wolf.abilities[2].token = 3;
			expect(wolf.abilities[3].require()).toBe(true);
			wolf.abilities[3].activate?.(enemy);
			expect(wolf.abilities[2].token).toBe(1);
			const lastCall = (enemy.takeDamage as jest.Mock).mock.calls.at(-1)?.[0] as Damage;
			expect(lastCall.damages).toEqual({ crush: 20, burn: 20 });
		});

		test('Swine-Thug Mud Bath resolves 30 base vs 10 upgraded self-cast and 30 upgraded ranged cast', () => {
			loadSwineThugAbilities(game);
			const getCreaturesAt = jest.fn(() => []);
			const getTrapsAt = jest.fn(() => [{ type: 'mud-bath', destroy: jest.fn() }]);
			jest.spyOn(pointFacadeModule, 'getPointFacade').mockReturnValue({
				getCreaturesAt,
				getTrapsAt,
			} as any);

			const selfHex = game.grid.hexes[4][4];
			const remoteHex = game.grid.hexes[4][7];
			const swine = makeMockCreature({
				id: 1,
				team: 0,
				type: 'A1',
				name: 'Swine Thug',
				x: 4,
				y: 4,
				energy: 20,
				hexagons: [selfHex],
			});
			selfHex.creature = swine;
			game.creatures[1] = swine;
			swine.abilities = [0, 1, 2, 3].map((slot) => new Ability(swine, slot as 0 | 1 | 2 | 3, game));

			// Spa Goggles doubles +5 regrowth/defense to +10 when upgraded.
			expect(swine.abilities[0].require(selfHex)).toBe(true);
			swine.abilities[0].setUpgraded();
			swine.turnsActive = game.abilityUpgrades;
			swine.abilities[0].activate?.();
			expect(swine.effects[0].alterations).toEqual({ regrowth: 10, defense: 10 });

			// Mud Bath: un-upgraded requires 30 energy (swine has 20 -> false).
			const mudBath = swine.abilities[3];
			expect(mudBath.require()).toBe(false);
			expect(mudBath.costs).toEqual({ energy: 30 });

			// Upgraded Mud Bath lowers entry requirement to 10 (self-only query when energy < 30).
			mudBath.setUpgraded();
			mudBath.timesUsed = game.abilityUpgrades;
			expect(mudBath.require()).toBe(true);
			expect(mudBath.costs).toEqual({ energy: 10 });
			mudBath.query?.();
			expect(game.grid.queryHexes).toHaveBeenCalledWith(
				expect.objectContaining({ hexes: [selfHex] }),
			);

			// Upgraded Mud Bath with 50 energy cast on remoteHex charges full 30 energy!
			swine.energy = 50;
			mudBath.activate?.(remoteHex);
			expect(mudBath.costs).toEqual({ energy: 30 });
			expect(swine.energy).toBe(20);

			// Upgraded Mud Bath cast on selfHex charges 10 energy!
			mudBath.used = false;
			mudBath.activate?.(selfHex);
			expect(mudBath.costs).toEqual({ energy: 10 });
			expect(swine.energy).toBe(10);

			jest.restoreAllMocks();
		});

		test('Abolished abilities apply Burning Spirit, Fiery Touch falloff, Bonfire Spring range, and Greater Pyre modifier', () => {
			loadAbolishedAbilities(game);
			const adjHex = game.grid.hexes[4][7];
			const enemy = makeMockCreature({
				id: 2,
				team: 1,
				size: 2,
				x: 7,
				y: 4,
				hexagons: [adjHex, game.grid.hexes[4][8]],
			});
			adjHex.creature = enemy;
			game.grid.hexes[4][8].creature = enemy;

			const abolished = makeMockCreature({
				id: 1,
				team: 0,
				type: 'P7',
				name: 'Abolished',
				size: 3,
				x: 4,
				y: 4,
				energy: 150,
				accumulatedTeleportRange: 2,
				hexagons: [game.grid.hexes[4][4], game.grid.hexes[4][5], game.grid.hexes[4][6]],
				adjacentHexes: jest.fn(() => [adjHex, game.grid.hexes[4][8]]),
			});
			game.creatures[1] = abolished;
			game.creatures[2] = enemy;
			abolished.abilities = [0, 1, 2, 3].map(
				(slot) => new Ability(abolished, slot as 0 | 1 | 2 | 3, game),
			);

			// Burning Spirit passive applies -1 burn to target and +1 burn to self when upgraded.
			const burningSpirit = abolished.abilities[0];
			burningSpirit.setUpgraded();
			abolished.turnsActive = game.abilityUpgrades;
			const sampleHit = new Damage(abolished, { burn: 15 }, 1, [], game);
			burningSpirit.activate?.(sampleHit, enemy);
			expect(
				enemy.effects.some((e) => e.name === 'Burning Spirit' && e.alterations.burn === -1),
			).toBe(true);
			expect(
				abolished.effects.some((e) => e.name === 'Burning Spirit' && e.alterations.burn === 1),
			).toBe(true);

			// Fiery Touch drops slash damage when distance >= regular range (3).
			const fieryTouch = abolished.abilities[1];
			let onProjectileComplete: (() => void) | undefined;
			game.animations.projectile = jest.fn(() => [
				{
					onComplete: {
						add: (cb: () => void) => {
							onProjectileComplete = cb.bind({ destroy: jest.fn() });
						},
					},
				},
				{ destroy: jest.fn() },
				1,
			]);
			jest.spyOn(pointFacadeModule, 'getPointFacade').mockReturnValue({
				getCreaturesAt: (pt: { x: number; y: number } | number, yArg?: number) => {
					const px = typeof pt === 'number' ? pt : pt.x;
					const py = typeof pt === 'number' ? yArg : pt.y;
					return px === 11 && py === 4 ? [enemy] : [];
				},
			} as any);

			const longPath = [
				game.grid.hexes[4][7],
				game.grid.hexes[4][8],
				game.grid.hexes[4][9],
				game.grid.hexes[4][10],
				makeHex(11, 4, enemy),
			];
			// Unoccupied intermediate hexes = 3 (7 shouldn't have enemy here; clear 7 & 8 first)
			game.grid.hexes[4][7].creature = undefined;
			game.grid.hexes[4][8].creature = undefined;
			fieryTouch.activate?.(longPath, { direction: 1 });
			onProjectileComplete?.();
			const farShot = (enemy.takeDamage as jest.Mock).mock.calls[0][0] as Damage;
			expect(farShot.damages).toEqual({ slash: 0, burn: 15 });
			(enemy.takeDamage as jest.Mock).mockClear();
			adjHex.creature = enemy;
			game.grid.hexes[4][8].creature = enemy;
			jest.restoreAllMocks();

			// Bonfire Spring range increases by accumulatedTeleportRange when upgraded.
			const bonfire = abolished.abilities[2];
			expect(bonfire.require()).toBe(true);
			expect(game.grid.getFlyingRange).toHaveBeenLastCalledWith(4, 4, 6, 3, 1);
			expect(bonfire._abilityRangeHexes).toBe(game.grid.getFlyingRange.mock.results[0].value);
			bonfire.setUpgraded();
			bonfire.timesUsed = game.abilityUpgrades;
			expect(bonfire.require()).toBe(true);
			expect(game.grid.getFlyingRange).toHaveBeenLastCalledWith(4, 4, 8, 3, 1);

			// Greater Pyre deals 20 base burn, 30 upgraded burn (via whenUpgraded(10)), without mutating ability.damages.
			const pyre = abolished.abilities[3];
			expect(pyre.require()).toBe(true);
			expect(pyre._abilityRangeHexes).toHaveLength(2);

			pyre.activate?.();
			const unupgradedHit = (enemy.takeDamage as jest.Mock).mock.calls[0][0] as Damage;
			expect(unupgradedHit.damages.burn).toBe(20);
			expect(unupgradedHit.area).toBe(2);

			pyre.setUpgraded();
			pyre.timesUsed = game.abilityUpgrades;
			pyre.activate?.();
			const upgradedHit = (enemy.takeDamage as jest.Mock).mock.calls[1][0] as Damage;
			expect(upgradedHit.damages.burn).toBe(30);
			expect(pyre.damages?.burn).toBe(20);
		});
	});

	describe('review-triage regressions', () => {
		test('hasValidTarget never sets _abilityRangeHexes on success and never falls back to grid.allhexes', () => {
			const selfHex = game.grid.hexes[4][4];
			const enemyHex = game.grid.hexes[4][5];
			const caster = makeMockCreature({
				id: 1,
				team: 0,
				type: 'custom',
				x: 4,
				y: 4,
				hexagons: [selfHex],
				getHexMap: jest.fn(() => [enemyHex]),
			});
			const enemy = makeMockCreature({ id: 2, team: 1, x: 5, y: 4 });
			enemyHex.creature = enemy;
			game.creatures[1] = caster;
			game.creatures[2] = enemy;

			defineAbilities(game, 'test-unit', [
				{
					trigger: 'onQuery',
					targeting: targetCreature({ team: Team.Enemy, pattern: matrices.front1hex }),
				},
				{
					trigger: 'onQuery',
					targeting: targetCreature({ team: Team.Enemy }),
				},
				{
					trigger: 'onQuery',
					targeting: targetArea({ pattern: matrices.front1hex, requireCreature: false }),
				},
				{
					trigger: 'onQuery',
					targeting: targetChoice({ team: Team.Enemy, choices: () => [[enemyHex]] }),
				},
			]);

			const boundedCreature = new Ability(caster, 0, game);
			expect(boundedCreature.require?.()).toBe(true);
			expect(boundedCreature._abilityRangeHexes).toBeUndefined();

			// Unbounded targetCreature (e.g. Target Locking) must never leak grid.allhexes into _abilityRangeHexes on failure.
			enemyHex.creature = undefined;
			const unboundedCreature = new Ability(caster, 1, game);
			expect(unboundedCreature.require?.()).toBe(false);
			expect(unboundedCreature._abilityRangeHexes).toBeUndefined();

			const areaAb = new Ability(caster, 2, game);
			expect(areaAb.require?.()).toBe(true);
			expect(areaAb._abilityRangeHexes).toBeUndefined();

			enemyHex.creature = enemy;
			const choiceAb = new Ability(caster, 3, game);
			expect(choiceAb.require?.()).toBe(true);
			expect(choiceAb._abilityRangeHexes).toBeUndefined();
		});

		test('targetHex with requireNonEmpty: false does not invoke hexes() during hasValidTarget / require()', () => {
			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom' });
			game.creatures[1] = caster;
			const hexesSpy = jest.fn(() => [game.grid.hexes[4][4]]);

			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{
					trigger: 'onQuery',
					targeting: targetHex({ hexes: hexesSpy, requireNonEmpty: false }),
				},
				{ trigger: 'onQuery' },
				{ trigger: 'onQuery' },
			]);

			const ab = new Ability(caster, 1, game);
			expect(ab.require?.()).toBe(true);
			expect(hexesSpy).not.toHaveBeenCalled();

			ab.query?.();
			expect(hexesSpy).toHaveBeenCalledTimes(1);
		});

		test('queryTarget for kind: hex omits id unless explicitly provided (preserving queryHexes default id: 0)', () => {
			const caster = makeMockCreature({ id: 7, team: 0, type: 'custom' });
			game.creatures[7] = caster;
			const target = game.grid.hexes[4][4];

			const ab = new Ability(caster, 1, game);
			queryTarget(ab, targetHex({ hexes: () => [target] }));
			expect(game.grid.queryHexes).toHaveBeenCalledTimes(1);
			const defaultCall = game.grid.queryHexes.mock.calls[0][0] as Record<string, unknown>;
			expect('id' in defaultCall).toBe(false);

			queryTarget(ab, targetHex({ hexes: () => [target], id: 42 }));
			const explicitCall = game.grid.queryHexes.mock.calls[1][0] as Record<string, unknown>;
			expect(explicitCall.id).toBe(42);
		});

		test('Ability without a loaded module keeps ability.require === undefined', () => {
			const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
			const caster = makeMockCreature({ id: 1, team: 0, type: 'unloaded-unit' });
			game.retrieveCreatureStats = jest.fn(() => ({
				id: 'missing-module-id',
				ability_info: [{}, {}, {}, {}],
			}));

			const ab = new Ability(caster, 1, game);
			expect(ab.require).toBeUndefined();
			expect(typeof ab.require).toBe('undefined');
			consoleErrorSpy.mockRestore();
		});

		test('Cyber-Wolf Target Locking shows "No rocket launched." even when energy is also insufficient', () => {
			loadCyberWolfAbilities(game);
			const wolf = makeMockCreature({
				id: 1,
				team: 0,
				type: 'A3',
				energy: 0,
			});
			game.creatures[1] = wolf;
			wolf.abilities = [0, 1, 2, 3].map((slot) => new Ability(wolf, slot as 0 | 1 | 2 | 3, game));

			const targetLocking = wolf.abilities[3];
			expect(targetLocking.require?.()).toBe(false);
			expect(targetLocking.message).toBe('No rocket launched.');
		});

		test('hitsPerTurn handles both synchronous and deferred end() without double-counting', () => {
			const caster = makeMockCreature({ id: 1, team: 0, type: 'custom' });
			game.creatures[1] = caster;

			// 1. Synchronous end() inside activate()
			defineAbilities(game, 'test-unit', [
				{ trigger: 'onStartPhase' },
				{
					trigger: 'onQuery',
					hitsPerTurn: 2,
					activate() {
						this.end();
					},
				},
				{
					trigger: 'onQuery',
					hitsPerTurn: 2,
					activate() {
						// Deferred: end() runs after postActivate()
					},
				},
				{ trigger: 'onQuery' },
			]);

			const syncAb = new Ability(caster, 1, game);
			const syncUsedCalls: boolean[] = [];
			jest.spyOn(syncAb, 'setUsed').mockImplementation((val: boolean) => {
				syncUsedCalls.push(val);
				syncAb.used = val;
			});
			syncAb.activate?.();
			syncAb.postActivate();
			expect(syncUsedCalls).toEqual([false]);
			expect(syncAb.timesUsedThisTurn).toBe(1);
			syncAb.activate?.();
			syncAb.postActivate();
			expect(syncUsedCalls).toEqual([false, true]);
			expect(syncAb.timesUsedThisTurn).toBe(2);

			// 2. Deferred end() after postActivate() already incremented timesUsedThisTurn
			const deferredAb = new Ability(caster, 2, game);
			const deferredUsedCalls: boolean[] = [];
			jest.spyOn(deferredAb, 'setUsed').mockImplementation((val: boolean) => {
				deferredUsedCalls.push(val);
				deferredAb.used = val;
			});

			// First activation: postActivate() increments timesUsedThisTurn to 1, then deferred end() runs
			deferredAb.activate?.();
			deferredAb.postActivate();
			expect(deferredAb.timesUsedThisTurn).toBe(1);
			deferredAb.end();
			expect(deferredUsedCalls).toEqual([false]);

			// Second activation: postActivate() increments timesUsedThisTurn to 2, then deferred end() runs
			deferredAb.activate?.();
			deferredAb.postActivate();
			expect(deferredAb.timesUsedThisTurn).toBe(2);
			deferredAb.end();
			expect(deferredUsedCalls).toEqual([false, true]);
		});

		test('Swine-Thug Baseball Baton does not populate _abilityRangeHexes when an adjacent enemy exists', () => {
			loadSwineThugAbilities(game);
			const adjHex = game.grid.hexes[4][5];
			const enemy = makeMockCreature({ id: 2, team: 1, x: 5, y: 4 });
			const swine = makeMockCreature({
				id: 1,
				team: 0,
				type: 'A1',
				name: 'Swine Thug',
				x: 4,
				y: 4,
				adjacentHexes: jest.fn(() => [adjHex]),
			});
			game.creatures[1] = swine;
			game.creatures[2] = enemy;
			swine.abilities = [0, 1, 2, 3].map((slot) => new Ability(swine, slot as 0 | 1 | 2 | 3, game));

			const baton = swine.abilities[1];
			adjHex.creature = enemy;
			expect(baton.require?.()).toBe(true);
			expect(baton._abilityRangeHexes).toBeUndefined();

			adjHex.creature = undefined;
			expect(baton.require?.()).toBe(false);
			expect(baton._abilityRangeHexes).toEqual([adjHex]);
		});
	});
});
