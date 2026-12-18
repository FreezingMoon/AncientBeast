import Game from '../../game';
import type { Creature } from '../../creature';
import type { Ability } from '../../ability';
import type { Hex } from '../../utility/hex';
import type { GameConfig } from '../../multiplayer/types';
import type {
	MatchContext,
	CreatureSnapshot,
	AbilitySnapshot,
	QueueEntry,
	MatchEventSummary,
	ScoreSummary,
} from '../types';

export function buildMatchContext(game: Game): MatchContext {
	const activeCreature = game.activeCreature;
	const creatures = game.creatures.filter((c): c is Creature => !!c && !c.dead && !c.temp);
	const grid = game.grid;

	return {
		mode: getGameMode(game),
		round: getCurrentRound(game),
		turn: game.turn ?? 0,
		activeCreatureId: activeCreature?.id ?? null,
		creatures: creatures.map((c) => buildCreatureSnapshot(c, game)),
		queue: buildQueueSnapshot(game),
		recentEvents: buildRecentEvents(game),
		scores: buildScores(game),
		config: getGameConfig(game),
		gridWidth: grid?.hexes?.[0]?.length ?? 16,
		gridHeight: grid?.hexes?.length ?? 10,
	};
}

export function buildCreatureSnapshot(creature: Creature, game: Game): CreatureSnapshot {
	const abilities = creature.abilities
		.filter((a): a is Ability => !!a)
		.map((a, index) => buildAbilitySnapshot(a, creature, game));

	const statuses = getStatuses(creature);
	const isRetreating = isCreatureRetreating(creature, game);

	return {
		id: creature.id,
		type: creature.type as string,
		name: creature.name,
		owner: creature.team,
		team: creature.team,
		x: creature.x,
		y: creature.y,
		health: creature.health,
		maxHealth: creature.stats.health,
		energy: creature.energy,
		maxEnergy: creature.stats.energy,
		level: Number(creature.level) ?? 0,
		size: creature.size,
		movementType: creature._movementType,
		abilities,
		statuses,
		isActive: creature.id === game.activeCreature?.id,
		isRetreating,
		remainingMove: creature.remainingMove ?? 0,
	};
}

function buildAbilitySnapshot(ability: Ability, creature: Creature, game: Game): AbilitySnapshot {
	const range = ability.upgraded
		? ability.range?.upgraded ?? ability.range?.regular ?? 1
		: ability.range?.regular ?? ability.range?.upgraded ?? 1;
	const cost = getAbilityCost(ability);
	const usable = isAbilityUsable(ability, creature);
	const usableReason = usable ? undefined : getUnusableReason(ability, creature);

	const damageTypes = getDamageTypes(ability);

	return {
		index: ability.id,
		name: ability.title || ability.abilityName || `Ability ${ability.id}`,
		description: ability.desc || ability.info || '',
		cost,
		range,
		upgraded: ability.upgraded,
		used: ability.used,
		trigger: ability.trigger || 'unknown',
		requirements: getRequirementStrings(ability),
		damageTypes,
		usable,
		usableReason,
	};
}

function getAbilityCost(ability: Ability): number {
	if (ability.costs?.energy !== undefined) return ability.costs.energy;
	if (ability.requirements?.energy !== undefined) return ability.requirements.energy;
	return 0;
}

function isAbilityUsable(ability: Ability, creature: Creature): boolean {
	if (ability.used) return false;
	if (ability.trigger !== 'onQuery') return false;
	if (typeof ability.require !== 'function') return false;

	try {
		return ability.require();
	} catch {
		return false;
	}
}

function getUnusableReason(ability: Ability, creature: Creature): string {
	if (ability.used) return 'Used this round';
	if (ability.trigger !== 'onQuery') return `Trigger: ${ability.trigger}`;
	if (typeof ability.require !== 'function') return 'No require() check';
	if (creature.energy < getAbilityCost(ability))
		return `Insufficient energy (need ${getAbilityCost(ability)})`;
	return 'Requirements not met';
}

function getRequirementStrings(ability: Ability): string[] {
	const reqs: string[] = [];
	if (ability.requirements?.plasma) reqs.push(`Plasma: ${ability.requirements.plasma}`);
	if (ability.requirements?.energy) reqs.push(`Energy: ${ability.requirements.energy}`);
	if (ability.costs?.plasma) reqs.push(`Plasma cost: ${ability.costs.plasma}`);
	if (ability.costs?.energy) reqs.push(`Energy cost: ${ability.costs.energy}`);
	if (ability.costs?.health) reqs.push(`Health cost: ${ability.costs.health}`);
	if (ability.costs?.special) reqs.push(`Special: ${ability.costs.special}`);
	return reqs;
}

function getDamageTypes(ability: Ability): string[] {
	const types: string[] = [];
	if (!ability.damages) return types;

	const damageKeys = [
		'pierce',
		'slash',
		'crush',
		'shock',
		'burn',
		'poison',
		'frost',
		'mental',
		'sonic',
		'pure',
	] as const;

	for (const key of damageKeys) {
		const val = ability.damages[key];
		if (val === undefined) continue;

		let numVal: number;
		if (typeof val === 'string') {
			numVal = parseFloat(val);
			if (isNaN(numVal) || numVal === 0) continue;
		} else if (typeof val === 'number') {
			if (val === 0) continue;
			numVal = val;
		} else {
			continue;
		}

		types.push(key);
	}
	return types;
}

function getStatuses(creature: Creature): string[] {
	const statuses: string[] = [];
	if (creature.status.frozen) statuses.push('frozen');
	if (creature.status.cryostasis) statuses.push('cryostasis');
	if (creature.status.dizzy) statuses.push('dizzy');
	if (creature.materializationSickness) statuses.push('materialization-sickness');
	if (creature._brbActive) statuses.push('brb');
	if (creature.protectedFromFatigue) statuses.push('fatigue-immune');
	return statuses;
}

function isCreatureRetreating(creature: Creature, game: Game): boolean {
	const botController = (game as any).botController;
	if (botController && typeof botController.isRetreating === 'function') {
		return botController.isRetreating(creature);
	}
	const healthRatio = creature.health / creature.stats.health;
	const energyRatio = creature.energy / creature.stats.energy;
	return healthRatio < 0.3 || energyRatio < 0.25;
}

function getGameMode(game: Game): MatchContext['mode'] {
	if (game.isReplayInProgress) return 'replay';
	if ((game as any).isSandbox) return 'sandbox';
	if ((game as any).isOnlineMatch) return 'online';
	return 'local';
}

function getCurrentRound(game: Game): number {
	return Math.ceil(
		(game.turn ?? 0) / Math.max(1, game.players?.filter((p) => p && !p.hasLost).length ?? 2),
	);
}

function buildQueueSnapshot(game: Game): QueueEntry[] {
	const queue = game.queue;
	if (!queue) return [];

	const entries: QueueEntry[] = [];
	const queueArray = (queue as any)._queue || (queue as any).queue || [];

	queueArray.forEach((entry: any) => {
		if (!entry || !entry.creature) return;
		const creature = entry.creature;
		if (!creature || creature.dead || creature.temp) return;

		entries.push({
			creatureId: creature.id,
			name: creature.name,
			type: creature.type as string,
			owner: creature.team,
			team: creature.team,
		});
	});

	return entries.slice(0, 20);
}

function buildRecentEvents(game: Game): MatchEventSummary[] {
	const eventLog = (game as any).eventLog || (game as any).log;
	if (!eventLog) return [];

	const events: MatchEventSummary[] = [];
	const recent = Array.isArray(eventLog) ? eventLog.slice(-20) : [];

	recent.forEach((entry: any) => {
		if (!entry || !entry.type) return;

		let type: MatchEventSummary['type'] = 'ability';
		switch (entry.type) {
			case 'damage':
				type = 'damage';
				break;
			case 'death':
			case 'creature-died':
				type = 'death';
				break;
			case 'summon':
			case 'materialize':
				type = 'summon';
				break;
			case 'move':
				type = 'move';
				break;
			case 'ability':
			case 'ability-used':
				type = 'ability';
				break;
			case 'skip':
			case 'pass':
				type = 'skip';
				break;
			case 'status':
			case 'effect':
				type = 'status';
				break;
		}

		events.push({
			round: entry.round ?? getCurrentRound(game),
			turn: entry.turn ?? game.turn ?? 0,
			type,
			actorId: entry.actorId ?? entry.creature?.id ?? 0,
			actorName: entry.actorName ?? entry.creature?.name ?? 'Unknown',
			targetIds: entry.targetIds ?? entry.targets?.map((t: any) => t.id) ?? [],
			targetNames: entry.targetNames ?? entry.targets?.map((t: any) => t.name) ?? [],
			abilityName: entry.abilityName ?? entry.ability?.title,
			damage: entry.damage,
			details: entry.details,
		});
	});

	return events;
}

function buildScores(game: Game): ScoreSummary[] {
	const scores: ScoreSummary[] = [];

	game.players?.forEach((player, index) => {
		if (!player) return;

		const aliveCreatures = game.creatures.filter(
			(c) =>
				c &&
				c.team === index &&
				!c.dead &&
				!c.temp &&
				!(c as Creature & { hideFromCreatureCount?: boolean }).hideFromCreatureCount,
		);

		const totalHealth = aliveCreatures.reduce((sum, c) => sum + c.health, 0);
		const totalMaxHealth = aliveCreatures.reduce((sum, c) => sum + c.stats.health, 0);

		scores.push({
			playerId: index,
			playerName: player.name || `Player ${index + 1}`,
			team: index,
			score: player.getScore?.().total ?? 0,
			plasma: player.plasma ?? 0,
			aliveCount: aliveCreatures.length,
			totalHealth,
			totalMaxHealth,
		});
	});

	return scores;
}

function getGameConfig(game: Game): GameConfig {
	return {
		gameMode: game.gameMode ?? 2,
		creaLimitNbr: (game as any).creaLimitNbr ?? 4,
		unitDrops: (game as any).unitDrops ?? 1,
		abilityUpgrades: (game as any).abilityUpgrades ?? 1,
		plasma_amount: (game as any).plasma_amount ?? 10,
		turnTimePool: (game as any).turnTimePool ?? 60,
		timePool: (game as any).timePool ?? 600,
		background_image: (game as any).background_image ?? 'default',
	};
}
