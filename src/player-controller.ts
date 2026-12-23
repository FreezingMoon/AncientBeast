export type PlayerController = 'human' | 'bot';

export type PlayerSeatSetup = {
	active: boolean;
	controller: PlayerController;
};

export type PlayerStartingPosition = {
	x: number;
	y: number;
};

export function getPlayerSeatSetups(
	gameMode: number,
	humanPlayerIds: readonly number[] = [],
	closedPlayerIds: readonly number[] = [],
): PlayerSeatSetup[] {
	const humanPlayers = new Set(humanPlayerIds);
	const closedPlayers = new Set(closedPlayerIds);

	return Array.from({ length: gameMode }, (_, playerId) => ({
		active: !closedPlayers.has(playerId),
		controller: humanPlayers.has(playerId) ? 'human' : 'bot',
	}));
}

export function getPlayerControllers(
	gameMode: number,
	humanPlayerIds: readonly number[] = [],
	closedPlayerIds: readonly number[] = [],
): PlayerController[] {
	return getPlayerSeatSetups(gameMode, humanPlayerIds, closedPlayerIds).map(
		(player) => player.controller,
	);
}

export function getPlayerStartingPosition(
	playerId: number,
	activePlayerIds: readonly number[],
): PlayerStartingPosition {
	const sidePlayerCount = activePlayerIds.filter(
		(activePlayerId) => activePlayerId % 2 === playerId % 2,
	).length;
	if (sidePlayerCount === 1) {
		return {
			x: playerId % 2 === 0 ? 0 : 14,
			y: 4,
		};
	}

	const cornerPositions: Record<number, PlayerStartingPosition> = {
		0: { x: 0, y: 1 },
		1: { x: 15, y: 1 },
		2: { x: 0, y: 7 },
		3: { x: 15, y: 7 },
	};
	const position = cornerPositions[playerId];
	if (!position) {
		throw new Error(`[Game] No starting position for player ${playerId}.`);
	}
	return position;
}
