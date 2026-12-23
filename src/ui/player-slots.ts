export const PLAYER_SLOT_TYPES = ['local', 'bot', 'closed', 'remote', 'llm', 'scan'] as const;

export type PlayerSlotType = (typeof PLAYER_SLOT_TYPES)[number];

export const DEFAULT_PLAYER_SLOTS = [
	'local',
	'bot',
	'closed',
	'closed',
] as const satisfies readonly PlayerSlotType[];

export type PlayerSlotMatchConfig = {
	slots: PlayerSlotType[];
	gameMode: number;
	players: number[];
	activePlayers: number[];
	closedPlayers: number[];
	isDemo: boolean;
	isValid: boolean;
};

export function isPlayerSlotType(value: unknown): value is PlayerSlotType {
	return PLAYER_SLOT_TYPES.some((type) => type === value);
}

export function resolvePlayerSlots(values: readonly unknown[]): PlayerSlotMatchConfig {
	const slots = DEFAULT_PLAYER_SLOTS.map((fallback, index) => {
		const value = values[index];
		return isPlayerSlotType(value) ? value : fallback;
	});
	const activePlayers = slots.flatMap((slot, index) => (slot === 'closed' ? [] : [index]));
	const closedPlayers = slots.flatMap((slot, index) => (slot === 'closed' ? [index] : []));
	const gameMode =
		slots[0] === 'closed' ||
		slots[1] === 'closed' ||
		activePlayers.some((playerId) => playerId >= 2)
			? 4
			: 2;
	const players = slots.flatMap((slot, index) =>
		index < gameMode && slot === 'local' ? [index] : [],
	);
	const leftPlayers = activePlayers.filter((playerId) => playerId % 2 === 0).length;
	const rightPlayers = activePlayers.filter((playerId) => playerId % 2 === 1).length;

	return {
		slots,
		gameMode,
		players,
		activePlayers,
		closedPlayers,
		isDemo: players.length === 0,
		isValid: leftPlayers > 0 && rightPlayers > 0,
	};
}

export function restoreLegacyPlayerSlots(
	gameMode: unknown,
	playerIds: readonly unknown[],
): PlayerSlotType[] {
	const players = getValidPlayerIds(playerIds);
	const resolvedGameMode = getStoredGameMode(gameMode, players);

	return DEFAULT_PLAYER_SLOTS.map((_, index) => {
		if (index >= resolvedGameMode) {
			return 'closed';
		}
		return players.has(index) ? 'local' : 'bot';
	});
}

export function getPlayerSlotStartPrompt(config: Pick<PlayerSlotMatchConfig, 'isDemo'>) {
	return config.isDemo
		? { prefix: 'VIEW', button: 'DEMO', suffix: 'MODE' }
		: { prefix: 'PRESS', button: 'START', suffix: 'BUTTON' };
}

export function createPlayerSlotLayout(
	gameMode: number,
	humanPlayerIds: readonly number[] = [],
): PlayerSlotType[] {
	const playerCount = gameMode > 2 ? 4 : 2;
	const humanPlayers = new Set(humanPlayerIds);
	return DEFAULT_PLAYER_SLOTS.map((_, playerId) => {
		if (playerId >= playerCount) {
			return 'closed';
		}
		return humanPlayers.has(playerId) ? 'local' : 'bot';
	});
}

export function restoreActivePlayerSlots(
	gameMode: unknown,
	activePlayerIds: readonly unknown[],
): PlayerSlotType[] {
	const activePlayers = getValidPlayerIds(activePlayerIds);
	const resolvedGameMode = getStoredGameMode(gameMode, activePlayers);

	return DEFAULT_PLAYER_SLOTS.map((fallback, index) => {
		if (index >= resolvedGameMode || !activePlayers.has(index)) {
			return 'closed';
		}
		return fallback === 'local' ? 'local' : 'bot';
	});
}

function getValidPlayerIds(playerIds: readonly unknown[]): Set<number> {
	return new Set(
		playerIds.filter(
			(value): value is number =>
				typeof value === 'number' &&
				Number.isInteger(value) &&
				value >= 0 &&
				value < DEFAULT_PLAYER_SLOTS.length,
		),
	);
}

function getStoredGameMode(gameMode: unknown, playerIds: Set<number>): number {
	const parsedGameMode = typeof gameMode === 'number' ? gameMode : parseInt(String(gameMode), 10);
	const highestHumanSlot = Math.max(0, ...[...playerIds].map((playerId) => playerId + 1));
	const requestedGameMode = parsedGameMode > 2 ? 4 : 2;
	return Math.max(requestedGameMode, highestHumanSlot > 2 ? 4 : 2);
}
