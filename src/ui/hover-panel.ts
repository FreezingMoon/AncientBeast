import $j from 'jquery';
import { VITALS, MASTERIES } from '../utility/const';
import { Creature } from '../creature';
import Game from '../game';
import type { Loot } from '../loot';
import type { Ability } from '../ability';
import { getUrl } from '../assets';
import { getPlayerColor } from '../player';

type HoverableCreature = Creature & {
	hideUnitStatsOnHover?: boolean;
	/** Ability that created this unit (e.g. an Acrylic Wall from Riot Shield). */
	sourceAbility?: Partial<Ability>;
};

/** A Bad Breath cloud, as recorded in `game.badBreathClouds` (vfx/bad-breath.ts). */
type HoverableCloud = {
	hex: { x: number; y: number };
	owner: Creature;
	sourceAbility?: Partial<Ability>;
};

function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The unit/hex hover panel (`#unit-hover-panel`).
 *
 * A single reconciler renders whatever is currently hovered — a creature, or an
 * empty hex holding loot, a trap, Bad Breath cloud or Swampler swamp home — keyed
 * on the target's identity so moving between targets always replaces the content
 * instead of leaving a previous target's widgets (e.g. a swamp home's passive)
 * stranded on screen.
 */
export class HoverPanel {
	game: Game;
	$expandedContent: JQuery<HTMLElement>; //eslint-disable-line no-undef
	isOverCreature: boolean;
	isExpanded: boolean;
	/** Token of the target currently rendered (`creature:<id>` or `hex:<x>,<y>`). */
	currentTarget: string | null;

	constructor(game: Game) {
		this.game = game;
		this.$expandedContent = $j('#unit-hover-panel');
		this.isOverCreature = false;
		this.isExpanded = false;
		this.currentTarget = null;
	}

	showCreature(creature: Creature) {
		if (!creature) {
			return;
		}

		const hoverable = creature as HoverableCreature;
		// Traps and clouds under the unit get their own row below its stats (#2206)
		const extras = this._createHexExtras(creature.hexagons ?? []);
		let rows: string[][];
		if (hoverable.hideUnitStatsOnHover) {
			// Units without stats on hover (e.g. Acrylic Walls) show the ability
			// that made them instead, when known.
			const widgets = [
				this._createAbilityContent(hoverable.sourceAbility, creature.player?.id),
				...extras,
			].filter(Boolean);
			if (widgets.length === 0) {
				this.hide();
				return;
			}
			rows = [widgets];
		} else {
			rows = [[this._createStatsContent(creature), this._createMasteriesContent(creature)]];
			if (extras.length > 0) {
				rows.push(extras);
			}
		}

		this.render(`creature:${creature.id}`, rows);
	}

	/**
	 * Hover panel for an empty hexagon holding loot, traps or Bad Breath clouds
	 * (#2206). Loot shows the stats it changes as icons with signed, green or
	 * red values; traps and clouds show the ability that made them.
	 */
	showHex(hex: { x: number; y: number }) {
		const loot = this.game.loot?.find(({ pos }) => pos.x === hex.x && pos.y === hex.y);
		const widgets = [
			loot ? this._createLootContent(loot) : '',
			...this._createHexExtras([hex]),
		].filter(Boolean);

		if (widgets.length === 0) {
			this.hide();
			return;
		}

		this.render(`hex:${hex.x},${hex.y}`, [widgets]);
	}

	hide() {
		this.isOverCreature = false;
		this.currentTarget = null;
		setTimeout(() => {
			if (!this.isExpanded || this.isOverCreature) {
				return;
			}
			this.isExpanded = false;
			this.$expandedContent.stop().animate({ opacity: 0 }, 200, () => {
				this.$expandedContent.empty();
			});
		}, 20);
	}

	/**
	 * Render `rows` for `token`, replacing any previous target's content. The
	 * token guard only skips a redundant re-render of the same target; a new
	 * target always replaces what is on screen.
	 */
	private render(token: string, rows: string[][]) {
		if (token === this.currentTarget && this.isExpanded) {
			return;
		}

		this.isOverCreature = true;
		this.currentTarget = token;
		this.isExpanded = true;

		const expandedHTML = this._createPanelHTML(rows);
		const $content = this.$expandedContent;
		const statValues = $content.find('.stat-value');

		const apply = () => {
			$content.html(expandedHTML);
			$content.find('.stat-value').animate({ opacity: 1 }, 200);
		};

		// Fade the old stat values out only when there are any to fade. A hex
		// widget (trap, cloud, swamp-home passive) has no `.stat-value`, so the
		// previous content must be swapped immediately — otherwise the animation
		// callback never fires and the old widget stays stranded on screen.
		if ($content.children().length > 0 && statValues.length > 0) {
			statValues.stop().animate({ opacity: 0 }, 200, apply);
			$content.stop().animate({ opacity: 1 }, 200);
		} else {
			apply();
			$content.css({ opacity: 0 }).animate({ opacity: 1 }, 300);
		}
	}

	/** One `.hover-panel-rows` line per row of widgets. */
	_createPanelHTML(rows: string[][]) {
		this.$expandedContent.toggleClass('multi-row', rows.length > 1);
		return rows
			.map(
				(row) => `
				<div class="hover-panel-rows">
					${row.map((widget) => `<div class="hover-panel-row">${widget}</div>`).join('')}
				</div>
			`,
			)
			.join('');
	}

	/**
	 * Widgets for the traps and Bad Breath clouds on the given hexagons, one per
	 * ability (a multi-hex trap or a unit standing on several of them is shown once).
	 */
	_createHexExtras(points: { x: number; y: number }[]): string[] {
		const isAt = ({ x, y }: { x: number; y: number }) =>
			points.some((point) => point.x === x && point.y === y);
		const clouds =
			(this.game as unknown as { badBreathClouds?: HoverableCloud[] }).badBreathClouds ?? [];

		const swampHomes = points
			.map((point) => {
				const hex = this.game.grid?.hexes?.[point.y]?.[point.x];
				const ownerId = hex?._swamplerHomeOwner;
				if (typeof ownerId !== 'number') return undefined;
				const owner = (this.game.creatures ?? []).find((creature: any) => creature?.id === ownerId);
				const ability = owner?.abilities?.[0];
				return ability ? this._createAbilityContent(ability, owner?.player?.id) : undefined;
			})
			.filter(Boolean) as string[];

		const widgets = [
			...swampHomes,
			...(this.game.traps ?? [])
				.filter((trap) => isAt(trap))
				.map((trap) => this._createAbilityContent(trap.sourceAbility, trap.owner?.id)),
			...clouds
				.filter((cloud) => isAt(cloud.hex))
				.map((cloud) => this._createAbilityContent(cloud.sourceAbility, cloud.owner?.player?.id)),
		];
		return [...new Set(widgets.filter(Boolean))];
	}

	_createLootContent(loot: Loot) {
		if ((this.game as unknown as { unitDrops?: number }).unitDrops === 2) {
			return '';
		}
		return Object.entries(loot.alterations)
			.filter(([, value]) => typeof value === 'number' && value !== 0)
			.map(([stat, value]: [string, number]) => {
				const sign = value > 0 ? '+' : '-';
				const change = value > 0 ? 'gain' : 'loss';
				return `
					<div class="stat-item">
						<div class="icon ${stat}"></div>
						<div class="stat-value ${change}">${sign}${Math.abs(value)}</div>
					</div>
				`;
			})
			.join('');
	}

	/**
	 * The icon of `ability`, framed in the player's color, next to its description
	 * and info as worded on card B. Empty when the ability or its art is unknown.
	 */
	_createAbilityContent(ability: Partial<Ability> | undefined, playerId: number | undefined) {
		if (!ability?.creature || playerId === undefined) {
			return '';
		}

		let iconUrl: string;
		let frameUrl: string;
		try {
			iconUrl = getUrl(`units/abilities/${ability.creature.name} ${ability.id}`);
			frameUrl = getUrl(`interface/frame/frame_${getPlayerColor(playerId as 0 | 1 | 2 | 3)}`);
		} catch {
			return '';
		}

		const lines = [ability.desc, ability.info]
			.filter(Boolean)
			.map((line) => `<div>${escapeHtml(line)}</div>`)
			.join('');

		return `
			<div class="trap-item">
				<div class="trap-icon" style="background-image: url('${frameUrl}'), url('${iconUrl}')"></div>
				<div class="trap-desc">${lines}</div>
			</div>
		`;
	}

	_createStatsContent(creature: Creature) {
		const stats = VITALS;
		return stats
			.map((stat) => {
				const value =
					stat === 'health'
						? `${creature.health}/${creature.stats[stat]}`
						: stat === 'energy'
						? `${creature.energy}/${creature.stats[stat]}`
						: stat === 'endurance'
						? `${creature.endurance}/${creature.stats[stat]}`
						: stat === 'movement'
						? `${creature.remainingMove}/${creature.maxMovement}`
						: creature.stats[stat];

				return `
					<div class="stat-item">
						<div class="icon ${stat}"></div>
						<div class="stat-value">${value}</div>
					</div>
				`;
			})
			.join('');
	}

	_createMasteriesContent(creature: Creature) {
		const masteries = MASTERIES;
		return masteries
			.map((mastery) => {
				const value = creature.stats[mastery];
				return `
					<div class="stat-item">
						<div class="icon ${mastery}"></div>
						<div class="stat-value">${value}</div>
					</div>
				`;
			})
			.join('');
	}
}
