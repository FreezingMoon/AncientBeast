import type { SpriteHandle } from './engine/types';
import { Easing } from './utility/easing';
import { Creature } from './creature';
import Game from './game';
import { Point, getPointFacade } from './utility/pointfacade';

/**
 * Loot is a type of creature "buff" collected from a game board hex rather than
 * being applied by an ability.
 *
 * For "pool" resources such as health and energy, the buff restores those resources
 * as well as increasing their maximum values.
 *
 * A creature's loot is added to its location hex when it dies.
 *
 * Another creature entering the same hex as the loot can pick it up, altering its
 * stats (alterations) and/or restoring health/energy.
 *
 * Other rules:
 * - Multiple loot bonuses can stack on a creature, including repeated pickups.
 * - Loot currently does NOT expire and cannot be removed by other abilities.
 * - Loot bonuses are essentially permanent although this may change in the future.
 */
export type LootDefinition = {
	name: string;
	energy?: number;
	movement?: number;
	health?: number;
	poison?: number;
	initiative?: number;
	frost?: number;
	meditation?: number;
	burn?: number;
	offense?: number;
	defense?: number;
	mental?: number;
	endurance?: number;
	shock?: number;
	regrowth?: number;
	pierce?: number;
	slash?: number;
	crush?: number;
	sonic?: number;
	plasma?: number;
};

export type LootAlterations = Omit<LootDefinition, 'name'>;

export class Loot {
	id: number;
	name: string;
	game: Game;
	pos: Point;
	alterations: LootAlterations;
	pickedUp: boolean;

	display: SpriteHandle;

	constructor(name: string, alterations: LootAlterations, x: number, y: number, game: Game) {
		this.id = game.lootId++;
		this.name = name;
		this.game = game;
		this.pos = {
			x: x,
			y: y,
		};
		this.alterations = alterations;

		getPointFacade()
			.getLootAt(this)
			.forEach((loot) => loot.destroy());
		this.game.loot.push(this);

		this.display = game.gameEngine.add.sprite(
			this.hex.displayPos.x + 45,
			this.hex.displayPos.y + 15,
			this.name,
			undefined,
			game.grid.lootGroup,
		);
		this.display.alpha = 0;
		this.display.setOrigin(0.5, 0.5);
		this.display.setScale(1.5, 1.5);

		game.gameEngine
			.tween(this.display)
			.to(
				{
					alpha: 1,
				},
				500,
				Easing.Linear.None,
			)
			.start();

		game.grid.orderCreatureZ();
	}

	pickup(creature: Creature) {
		const game = this.game;
		const alterations = this.alterations;

		game.log('%CreatureName' + creature.id + '% picks up ' + this.name + ':');
		creature.hint(this.name, 'msg_effects');

		creature.lootCollection.push(this);

		if (game.unitDrops !== 2) {
			creature.updateAlteration();
		}

		if (game.unitDrops !== 2) {
			if (alterations.health) {
				creature.heal(alterations.health, false, false);
			}

			if (alterations.energy) {
				creature.recharge(alterations.energy, false);
			}

			if (alterations.endurance) {
				creature.restoreEndurance(alterations.endurance, false);
			}

			if (alterations.movement) {
				creature.restoreMovement(alterations.movement, false);
			}

			if (alterations.plasma) {
				creature.player.plasma += alterations.plasma;
			}
		}

		// NOTE: Log all the gained alterations.

		const gainedMessage = Object.keys(alterations)
			.map((key) => `${alterations[key]} ${key}`)
			.join(', ')
			// Replace last comma with "&"
			.replace(/, ([^,]*)$/, ' & $1');

		// The list itself reads as the creature's own, so mark the line with the
		// player's color rather than naming it again.
		game.log(`Gains ${gainedMessage} %CreatureColor${creature.id}%▲%EndCreatureColor%`);

		creature.player.score.push({
			type: 'pickupDrop',
		});

		this.pickupAnimAndDestroy();
	}

	pickupAnimAndDestroy() {
		const { lootGroup, creatureGroup } = this.game.grid;
		lootGroup.remove(this.display, false);
		creatureGroup.add(this.display);

		const tween = this.game.gameEngine
			.tween(this.display)
			.to({ alpha: 0, y: this.display.y - 100 }, 500, Easing.Linear.None)
			.start();

		tween.onComplete.add(() => {
			this.display.destroy();
			this.destroy();
		});
	}

	destroy() {
		this.display?.destroy();
		this.game.loot = this.game.loot.filter((loot) => loot !== this);
	}

	get x() {
		return this.pos.x;
	}

	set x(x: number) {
		this.pos.x = x;
	}

	get y() {
		return this.pos.y;
	}

	set y(y: number) {
		this.pos.y = y;
	}

	/**
	 * @deprecated Use game.hexAt(x, y);
	 */
	get hex() {
		return this.game.hexAt(this.x, this.y);
	}
}
