import BotController from '../../bot';
import type Game from '../../game';
import type { Creature } from '../../creature';
import type { ActionDTO } from '../types';

export interface FallbackBot {
	takeTurn(game: Game): Promise<ActionDTO | null>;
	stop(): void;
}

export function createFallbackBot(): FallbackBot {
	let botController: BotController | null = null;
	let currentGame: Game | null = null;
	let resolveTurn: ((action: ActionDTO | null) => void) | null = null;
	let pendingAction: ActionDTO | null = null;

	return {
		takeTurn(game: Game): Promise<ActionDTO | null> {
			return new Promise((resolve) => {
				resolveTurn = resolve;
				currentGame = game;

				if (!botController) {
					botController = new BotController(game);
				} else {
					botController.game = game;
				}

				const activeCreature = game.activeCreature;
				if (!activeCreature) {
					resolve(null);
					return;
				}

				botController.startTurn(activeCreature);

				const checkForAction = () => {
					if (pendingAction) {
						const action = pendingAction;
						pendingAction = null;
						if (resolveTurn) {
							resolveTurn(action);
							resolveTurn = null;
						}
						return;
					}

					const canAct = botController && (botController as any).canActThisTurn?.();
					if (canAct) {
						setTimeout(checkForAction, 50);
					} else {
						if (resolveTurn) {
							resolveTurn(null);
							resolveTurn = null;
						}
					}
				};

				setTimeout(checkForAction, 100);
			});
		},

		stop() {
			if (botController) {
				botController.stop();
			}
			pendingAction = null;
			if (resolveTurn) {
				resolveTurn(null);
				resolveTurn = null;
			}
		},
	};
}

export function patchBotControllerForFallback(botController: BotController): void {
	const originalResolveQuery = botController.resolveQuery.bind(botController);

	let externalPendingAction: ActionDTO | null = null;

	(botController as any)._setExternalPendingAction = (action: ActionDTO | null) => {
		externalPendingAction = action;
	};

	(botController as any)._getExternalPendingAction = () => externalPendingAction;

	botController.resolveQuery = function (queryOptions: { hexes: any[] }, handlers: any) {
		if (externalPendingAction) {
			const action = externalPendingAction;
			externalPendingAction = null;

			if (action.type === 'move' && action.targetHex) {
				const hex = queryOptions.hexes.find(
					(h: any) => h.x === action.targetHex!.x && h.y === action.targetHex!.y,
				);
				if (hex) {
					setTimeout(() => {
						try {
							handlers.onSelect(hex);
							handlers.onConfirm(hex);
						} catch (e) {
							console.error('Fallback bot resolveQuery error:', e);
						}
					}, 50);
					return;
				}
			}

			if (action.type === 'ability' && action.targetIds && action.targetIds.length > 0) {
				const targetId = action.targetIds[0];
				const hex = queryOptions.hexes.find((h: any) => h.creature && h.creature.id === targetId);
				if (hex) {
					setTimeout(() => {
						try {
							handlers.onSelect(hex);
							handlers.onConfirm(hex);
						} catch (e) {
							console.error('Fallback bot resolveQuery error:', e);
						}
					}, 50);
					return;
				}
			}

			if (action.type === 'summon' && action.targetHex) {
				const hex = queryOptions.hexes.find(
					(h: any) => h.x === action.targetHex!.x && h.y === action.targetHex!.y,
				);
				if (hex) {
					setTimeout(() => {
						try {
							handlers.onSelect(hex);
							handlers.onConfirm(hex);
						} catch (e) {
							console.error('Fallback bot resolveQuery error:', e);
						}
					}, 50);
					return;
				}
			}
		}

		originalResolveQuery(queryOptions, handlers);
	};
}

export function convertDeterministicActionToDTO(
	creature: Creature,
	actionType: 'move' | 'ability' | 'summon' | 'skip',
	details: {
		hex?: { x: number; y: number };
		abilityIndex?: number;
		targetIds?: number[];
		summonType?: string;
	},
): ActionDTO {
	switch (actionType) {
		case 'move':
			return {
				type: 'move',
				actorId: creature.id,
				targetHex: details.hex || { x: creature.x, y: creature.y },
			};
		case 'ability':
			return {
				type: 'ability',
				actorId: creature.id,
				abilityIndex: details.abilityIndex ?? 0,
				targetIds: details.targetIds || [],
			};
		case 'summon':
			return {
				type: 'summon',
				actorId: creature.id,
				abilityIndex: 3,
				summonType: details.summonType || 'S1',
				targetHex: details.hex || { x: creature.x, y: creature.y },
			};
		case 'skip':
			return { type: 'skip', actorId: creature.id };
		default:
			return { type: 'pass', actorId: creature.id };
	}
}
