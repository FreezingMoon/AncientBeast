import type Game from '../game';
import type { Creature } from '../creature';
import type { Hex } from '../utility/hex';
import type { CreatureType } from '../data';
import type { UI } from './interface';
import { getSummonCandidates } from '../utility/summon-candidates';
import { isCombatLocationHotkey } from '../input/hotkey-gate';

type TutorialStep = {
	text: string;
	target: () => HTMLElement | null;
	hexTarget?: 'furthest' | 'diagonal';
	forceHighlight?: boolean;
	kind?: 'ability' | 'unit' | 'confirm' | 'place' | 'move' | 'target' | 'skip' | 'parallel';
};

type TutorialMode = 'dark-priest' | 'general';

type TutorialRect = {
	left: number;
	top: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
};

type TutorialCanvasMetrics = {
	left: number;
	top: number;
	scaleX: number;
	scaleY: number;
};

function isFramedModalOpen() {
	const wrappers = [
		...document.querySelectorAll<HTMLElement>('.framed-modal, .framed-modal__wrapper'),
	];
	return wrappers.some((modal) => {
		if (modal.classList.contains('hide')) {
			return false;
		}
		if (modal.classList.contains('framed-modal__wrapper') && !modal.classList.contains('hide')) {
			return true;
		}

		const rect = modal.getBoundingClientRect();
		const style = window.getComputedStyle(modal);
		if (
			rect.width <= 0 ||
			rect.height <= 0 ||
			style.display === 'none' ||
			style.visibility === 'hidden'
		) {
			return false;
		}
		let parent = modal.parentElement;
		while (parent) {
			const parentStyle = window.getComputedStyle(parent);
			if (
				parent.classList.contains('hide') ||
				parentStyle.display === 'none' ||
				parentStyle.visibility === 'hidden'
			) {
				return false;
			}
			parent = parent.parentElement;
		}
		return true;
	});
}

const playerTints: Record<string, { hue: number; color: string }> = {
	red: { hue: 0, color: '#ff4455' },
	blue: { hue: 210, color: '#4298ff' },
	orange: { hue: 25, color: '#ff9d3d' },
	green: { hue: 120, color: '#42dc86' },
};

const TUTORIAL_NUDGE_FIRST_DELAY_MS = 7000;
const TUTORIAL_NUDGE_REPEAT_DELAY_MS = 7000;

export class Tutorial {
	private readonly game: Game;
	private readonly overlay: HTMLElement;
	private readonly highlight: HTMLElement;
	private readonly arrow: HTMLElement;
	private readonly label: HTMLElement;
	private active = false;
	private mode: TutorialMode = 'dark-priest';
	private stepIndex = 0;
	private playerId = -1;
	private guidanceHidden = false;
	private readonly suggestedCreatureTypes = new Set<CreatureType>();
	private suggestedUnitForStep: CreatureType | null = null;
	private resizeFrame: number | null = null;
	private dashRefreshFrame: number | null = null;
	private visibilityRetryTimer: number | null = null;
	private generalReplanTimer: number | null = null;
	private entryNudgeTimer: number | null = null;
	private activeTutorialCreatureId: number | null = null;
	private movementPending = false;
	private movementViabilityKey = '';
	private movementViable = false;
	private tutorialHexCacheKey = '';
	private tutorialHexCache: Hex | null = null;
	private generalAbilityTargetPending = false;
	private confirmationPending = false;
	private pointerBoardConfirmHex: Hex | null = null;
	private pointerBoardConfirmationHandled = false;
	private plannedSteps: TutorialStep[] | null = null;
	private activeGeneralAbilityIndex: number | null = null;
	private generalAbilityIndices: number[] = [];
	private generalAbilityCursor = 0;
	private movementHoverCandidatesKey = '';
	private movementHoverCandidates: Hex[] = [];
	private readonly movementHoverCandidateKeys = new Set<string>();
	private movementRangeResolutionDepth = 0;
	private completedGeneralAbilities = new Set<number>();
	private targetHistory: number[] = [];
	private preferredTargetByAbility = new Map<number, number>();
	private placementTimer: number | null = null;
	private tutorialDifficulty = 1;
	private readonly tutorialUsageByPlayer = new Map<number, number>();
	private readonly enabledPlayerIds = new Set<number>();
	private readonly tutorialActionPlayerIds = new Set<number>();
	private lastActivatedPlayerId = -1;
	private unitSelectionStartType: CreatureType | null = null;
	private parallelMoveDone = false;
	private parallelAbilityDone = false;
	private movementStartPosition = '';
	private combatCanvas: HTMLCanvasElement | null = null;
	private boardPointHit: {
		clientX: number;
		clientY: number;
		hex: Hex | null;
		rect: TutorialRect | null;
	} | null = null;

	public get isActive() {
		return this.active;
	}

	public markBoardPointerHandled(hex: Hex) {
		if (
			this.active &&
			(!this.pointerBoardConfirmHex ||
				(this.pointerBoardConfirmHex.x === hex.x && this.pointerBoardConfirmHex.y === hex.y))
		) {
			this.pointerBoardConfirmationHandled = true;
		}
	}

	public getSuggestedUnitType(): CreatureType | null {
		if (!this.active || this.mode !== 'dark-priest') {
			return null;
		}
		if (!this.suggestedUnitForStep) {
			this.getAvailableUnitTarget();
		}
		return this.suggestedUnitForStep;
	}

	public syncOverlayVisibility() {
		if (!this.active) {
			this.overlay.setAttribute('aria-hidden', 'true');
			this.overlay.classList.remove('tutorial-view-open');
			return;
		}
		const externalViewOpen = this.hasExternalFullscreenView();
		const stepKind = this.getCurrentSteps()[this.stepIndex]?.kind;
		const tutorialOwnedDashOpen =
			this.ui.dashopen && (stepKind === 'unit' || stepKind === 'confirm');
		const viewOpen = (this.ui.dashopen && !tutorialOwnedDashOpen) || externalViewOpen;
		this.overlay.setAttribute('aria-hidden', viewOpen ? 'true' : 'false');
		this.overlay.classList.toggle('tutorial-view-open', viewOpen);
		if (!viewOpen && tutorialOwnedDashOpen && this.dashRefreshFrame === null) {
			if (typeof window.requestAnimationFrame === 'function') {
				this.dashRefreshFrame = window.requestAnimationFrame(() => {
					if (!this.active || !this.ui.dashopen) {
						this.dashRefreshFrame = null;
						return;
					}
					this.positionOverlay();
					this.dashRefreshFrame = null;
				});
			} else {
				this.dashRefreshFrame = -1;
				queueMicrotask(() => {
					if (!this.active || !this.ui.dashopen) {
						this.dashRefreshFrame = null;
						return;
					}
					this.positionOverlay();
					this.dashRefreshFrame = null;
				});
			}
		}
	}

	private scheduleVisibilityRetry(attempts = 40) {
		if (this.visibilityRetryTimer !== null) {
			window.clearTimeout(this.visibilityRetryTimer);
		}
		let remaining = attempts;
		const retry = () => {
			this.visibilityRetryTimer = null;
			if (!this.active) {
				return;
			}
			this.syncOverlayVisibility();
			if (this.overlay.getAttribute('aria-hidden') === 'false' && !this.game.freezedInput) {
				this.positionOverlay();
				return;
			}
			remaining--;
			if (remaining > 0) {
				this.visibilityRetryTimer = window.setTimeout(retry, 50);
			}
		};
		this.visibilityRetryTimer = window.setTimeout(retry, 50);
	}

	private hasExternalFullscreenView() {
		const scoreboardOpen =
			document.querySelector('#scoreboard') &&
			!document.querySelector('#scoreboard')?.classList.contains('hide');
		const musicOpen =
			document.querySelector('#musicplayerwrapper') &&
			!document.querySelector('#musicplayerwrapper')?.classList.contains('hide');
		const hotkeysOpen =
			document.querySelector('#hotkeys') &&
			!document.querySelector('#hotkeys')?.classList.contains('hide');
		const metaPowersOpen =
			document.querySelector('#meta-powers') &&
			!document.querySelector('#meta-powers')?.classList.contains('hide');
		const secretOpen =
			document.querySelector('#ab-secret-view')?.getAttribute('style')?.includes('flex') === true;
		return (
			Boolean(scoreboardOpen) ||
			Boolean(musicOpen) ||
			Boolean(hotkeysOpen) ||
			Boolean(metaPowersOpen) ||
			secretOpen ||
			isFramedModalOpen()
		);
	}

	public get allowsEnterConfirmation() {
		if (!this.active) {
			return true;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		return (
			step?.kind === 'confirm' ||
			step?.kind === 'place' ||
			step?.kind === 'move' ||
			step?.kind === 'target' ||
			step?.kind === 'parallel'
		);
	}

	public get allowsBoardArrowNavigation() {
		if (!this.active) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		return (
			step?.kind === 'place' ||
			step?.kind === 'move' ||
			step?.kind === 'target' ||
			step?.kind === 'parallel'
		);
	}

	public get allowsDashArrowNavigation() {
		if (!this.active) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		return step?.kind === 'unit' || (step?.kind === 'confirm' && this.tutorialDifficulty >= 2);
	}

	public get currentStepKind() {
		if (!this.active) {
			return undefined;
		}
		return this.getCurrentSteps()[this.stepIndex]?.kind;
	}

	public resetForDarkPriestDashExit() {
		if (!this.active || this.mode !== 'dark-priest') {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind !== 'unit' && step?.kind !== 'confirm') {
			return false;
		}
		if (step.kind === 'confirm' && this.confirmationPending) {
			this.confirmationPending = false;
			return false;
		}
		this.stepIndex = 0;
		this.guidanceHidden = false;
		this.suggestedUnitForStep = null;
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.renderStep();
		return true;
	}

	public recheckSuggestedUnitSelection() {
		if (!this.active) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind !== 'unit') {
			return false;
		}
		if (this.tutorialDifficulty >= 2) {
			if (
				this.ui.selectedCreature &&
				this.ui.selectedCreature !== '--' &&
				(!this.unitSelectionStartType || this.ui.selectedCreature !== this.unitSelectionStartType)
			) {
				this.advance();
				return true;
			}
		}
		if (this.suggestedUnitForStep && this.ui.selectedCreature === this.suggestedUnitForStep) {
			this.advance();
			return true;
		}
		return false;
	}

	private selectSuggestedUnitFromCardA() {
		if (!this.active || this.tutorialDifficulty < 2) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind !== 'unit') {
			return false;
		}
		const target = this.getAvailableUnitTarget();
		const type =
			target?.getAttribute('creature') ?? target?.dataset.type ?? this.suggestedUnitForStep;
		if (!type) {
			return false;
		}
		this.suggestedUnitForStep = type as CreatureType;
		this.ui.selectedCreature = type as CreatureType;
		this.ui.lastViewedCreature = type as CreatureType;
		this.ui.showCompactCardA?.();
		this.ui.showCreature?.(type as CreatureType, this.ui.selectedPlayer, 'grid');
		queueMicrotask(() => this.recheckSuggestedUnitSelection());
		return true;
	}

	public navigateUnitStep(_direction: 'up' | 'down' | 'left' | 'right') {
		if (!this.active) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind !== 'unit' && !(step?.kind === 'confirm' && this.tutorialDifficulty >= 2)) {
			return false;
		}
		if (!this.suggestedUnitForStep) {
			const target = this.getAvailableUnitTarget();
			const type = target?.getAttribute('creature') ?? target?.dataset.type;
			if (type) {
				this.suggestedUnitForStep = type as CreatureType;
			}
		}
		if (this.tutorialDifficulty >= 2) {
			if (_direction === 'left') {
				this.ui.gridSelectLeft?.();
			} else if (_direction === 'right') {
				this.ui.gridSelectRight?.();
			} else if (_direction === 'up') {
				this.ui.gridSelectUp?.();
			} else {
				this.ui.gridSelectDown?.();
			}
			queueMicrotask(() => this.recheckSuggestedUnitSelection());
			return true;
		}
		if (!this.suggestedUnitForStep) {
			return false;
		}
		const suggestedType = this.suggestedUnitForStep;
		this.ui.selectedCreature = suggestedType;
		this.ui.lastViewedCreature = suggestedType;
		this.ui.showCreature?.(suggestedType, this.ui.selectedPlayer, 'grid');
		queueMicrotask(() => {
			this.recheckSuggestedUnitSelection();
		});
		return true;
	}

	public get allowsSkipTurnHotkey() {
		if (!this.active) {
			return false;
		}
		return this.getCurrentSteps()[this.stepIndex]?.kind === 'skip';
	}

	public confirmTutorialStepByHotkey() {
		if (!this.active) {
			return false;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind === 'confirm') {
			if (!this.hasSelectedUnit()) {
				return false;
			}
			const stepIndexBeforeConfirmation = this.stepIndex;
			this.confirmationPending = true;
			this.ui.materializeButton?.triggerClick();
			if (!this.ui.dashopen && this.stepIndex === stepIndexBeforeConfirmation) {
				this.confirmationPending = false;
				this.advance();
				return true;
			}

			const cardConfirmation = this.getUnitConfirmationTarget();
			if (cardConfirmation) {
				cardConfirmation.click();
			}
			if (!this.ui.dashopen && this.stepIndex === stepIndexBeforeConfirmation) {
				this.confirmationPending = false;
				this.advance();
				return true;
			}

			this.confirmationPending = false;
			return true;
		}
		if (
			step?.kind !== 'place' &&
			step?.kind !== 'move' &&
			step?.kind !== 'target' &&
			step?.kind !== 'parallel'
		) {
			return false;
		}
		const grid = this.game.grid as unknown as {
			selectedHex?: Hex;
			confirmHex?: () => void;
		};
		if (!grid.selectedHex || !this.isTutorialBoardConfirmAllowed(grid.selectedHex)) {
			return false;
		}
		if (step.kind === 'move' || step.kind === 'target' || step.kind === 'parallel') {
			this.movementPending = true;
			this.hideGuidance();
		}
		if (typeof grid.confirmHex === 'function') {
			this.hideGuidance();
			grid.confirmHex();
		} else {
			this.hideGuidance();
			grid.selectedHex.onConfirmFn(grid.selectedHex);
		}
		return true;
	}

	private readonly onAbilityEnd = ({ creature }: { creature: Creature }) => {
		this.recordTutorialPromptAction(creature);
		if (!this.isCurrentCreature(creature)) {
			return;
		}
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step.kind === 'place') {
			this.schedulePlacementAdvance();
		} else if (step.kind === 'parallel' && this.mode === 'general') {
			this.advanceAfterGeneralAbility();
		} else if (step.kind === 'target') {
			if (
				this.mode === 'general' &&
				this.activeGeneralAbilityIndex !== null &&
				this.isMovementAbilityIndex(this.activeGeneralAbilityIndex)
			) {
				return;
			}
			this.advanceAfterGeneralAbility();
		} else if (step.kind === 'ability') {
			if (this.mode === 'dark-priest') {
				this.advance();
			} else {
				if (
					this.activeGeneralAbilityIndex !== null &&
					this.isMovementAbilityIndex(this.activeGeneralAbilityIndex)
				) {
					// A movement ability owns movementComplete for final handoff.
					return;
				} else if (this.hasViableAbilityTarget()) {
					this.generalAbilityTargetPending = true;
					this.advanceToKind('target');
				} else {
					this.advanceAfterGeneralAbility();
				}
			}
		}
	};

	private readonly onMovementComplete = ({ creature }: { creature: Creature }) => {
		this.recordTutorialPromptAction(creature);
		if (!this.isCurrentCreature(creature)) {
			return;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (
			this.mode === 'general' &&
			step.kind === 'target' &&
			this.activeGeneralAbilityIndex !== null &&
			this.isMovementAbilityIndex(this.activeGeneralAbilityIndex)
		) {
			this.movementPending = false;
			this.hideGuidance();
			if (this.tutorialDifficulty >= 2) {
				this.parallelMoveDone = true;
				this.advanceAfterGeneralAbility();
			} else {
				this.advanceAfterGeneralAbility();
			}
			return;
		}
		if (this.mode === 'general' && this.tutorialDifficulty >= 3 && step.kind === 'target') {
			this.movementPending = false;
			this.parallelMoveDone = true;
			this.hideGuidance();
			this.replanGeneralStepsAfterProgress();
			return;
		}
		if (this.movementPending || step.kind === 'move' || step.kind === 'parallel') {
			this.movementPending = false;
			this.movementViabilityKey = '';
			this.tutorialHexCacheKey = '';
			this.tutorialHexCache = null;
			this.hideGuidance();
			if (this.mode === 'general') {
				this.parallelMoveDone = true;
				this.replanGeneralStepsAfterProgress();
			} else {
				if (this.tutorialDifficulty >= 3) {
					this.parallelMoveDone = true;
					if (this.parallelAbilityDone) {
						this.complete();
						return;
					}
				}
				const nextSteps = this.getCurrentSteps();
				const nextStepIndex = nextSteps.findIndex(
					(candidate, index) =>
						index > this.stepIndex &&
						(candidate.kind === 'ability' ||
							candidate.kind === 'unit' ||
							candidate.kind === 'skip'),
				);
				if (nextStepIndex >= 0) {
					this.stepIndex = nextStepIndex;
					this.guidanceHidden = false;
					this.renderStep();
				} else {
					const skipIndex = nextSteps.findIndex((candidate) => candidate.kind === 'skip');
					if (skipIndex >= 0) {
						this.stepIndex = skipIndex;
						this.guidanceHidden = false;
						this.renderStep();
					} else {
						this.complete();
					}
				}
			}
		} else if (
			this.mode === 'general' &&
			step.kind === 'ability' &&
			this.activeGeneralAbilityIndex !== null &&
			this.isMovementAbilityIndex(this.activeGeneralAbilityIndex)
		) {
			this.advanceAfterGeneralAbility();
		}
	};

	private readonly onActivate = ({ creature }: { creature: Creature }) => {
		const nextPlayerId = creature.player.id;
		const previousPlayerId = this.active ? this.playerId : -1;
		if ((this.game.turn ?? 0) > 3) {
			this.enabledPlayerIds.clear();
		}
		if (
			this.lastActivatedPlayerId >= 0 &&
			this.lastActivatedPlayerId !== nextPlayerId &&
			!this.enabledPlayerIds.has(this.lastActivatedPlayerId)
		) {
			this.tutorialActionPlayerIds.add(this.lastActivatedPlayerId);
		}
		this.lastActivatedPlayerId = nextPlayerId;
		if (
			this.active &&
			previousPlayerId === nextPlayerId &&
			this.activeTutorialCreatureId !== null &&
			creature.id !== this.activeTutorialCreatureId &&
			creature !== this.game.activeCreature &&
			this.getCurrentSteps()[this.stepIndex]?.kind === 'place'
		) {
			return;
		}
		if (this.active) {
			this.stop();
		}
		if (this.enabledPlayerIds.has(nextPlayerId)) {
			this.start();
			return;
		}
		this.updateControlLabel();
		this.scheduleEntryNudge();
	};

	private readonly onClick = (event: MouseEvent) => {
		if (!this.active || !(event.target instanceof Element)) {
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		if (
			step.kind === 'ability' &&
			this.mode === 'dark-priest' &&
			event.target.closest('.ability[ability="3"]') &&
			this.ui.selectedAbility === 3
		) {
			this.advance();
		} else if (
			(step.kind === 'ability' || (step.kind === 'parallel' && this.tutorialDifficulty >= 3)) &&
			this.mode === 'general' &&
			event.target.closest('.ability') &&
			!event.target.closest('.ability[ability="0"]')
		) {
			const abilityElement = event.target.closest<HTMLElement>('.ability');
			const abilityIndex = Number(abilityElement?.getAttribute('ability'));
			if (this.isAbilityUsable(abilityIndex)) {
				if (
					this.tutorialDifficulty === 1 &&
					this.activeGeneralAbilityIndex !== null &&
					abilityIndex !== this.activeGeneralAbilityIndex
				) {
					return;
				}
				this.activeGeneralAbilityIndex = abilityIndex;
				const abilityIndexInPlan = this.generalAbilityIndices.indexOf(abilityIndex);
				if (abilityIndexInPlan >= 0) {
					this.generalAbilityCursor = abilityIndexInPlan;
				}
				if (this.isMovementAbilityIndex(abilityIndex)) {
					this.ensureGeneralAbilityTargetStep();
					this.generalAbilityTargetPending = true;
					this.advanceToKind('target');
					return;
				}
				if (this.hasViableAbilityTarget()) {
					this.ensureGeneralAbilityTargetStep();
					this.generalAbilityTargetPending = true;
					this.advanceToKind('target');
				} else {
					this.generalAbilityCursor =
						abilityIndexInPlan >= 0 ? abilityIndexInPlan : this.generalAbilityCursor;
				}
			}
		} else if (
			step.kind === 'confirm' &&
			event.target.closest('#materialize_button, #card .sideA') &&
			this.hasSelectedUnit()
		) {
			this.confirmationPending = false;
			this.advance();
		} else if (
			step.kind === 'skip' &&
			(event.target.closest('#skip') ||
				event.target.closest('#combatwrapper canvas') ||
				event.target.closest('#combatwrapper'))
		) {
			this.complete();
		}
	};

	private readonly onGridClick = (event: MouseEvent) => {
		if (!this.active || !(event.target instanceof Element)) {
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		if (step.kind !== 'unit' && !(step.kind === 'confirm' && this.tutorialDifficulty >= 2)) {
			return;
		}

		if (
			step.kind === 'unit' &&
			this.tutorialDifficulty >= 2 &&
			event.target.closest('#card .sideA')
		) {
			this.selectSuggestedUnitFromCardA();
			return;
		}

		const selectedAvatar = event.target.closest(
			'#creatureraster .vignette[creature], #compact-realm-dial .compact-unit',
		);
		if (!selectedAvatar) {
			return;
		}

		const suggestedTarget = this.getAvailableUnitTarget();
		const exactSuggestedClick = Boolean(
			suggestedTarget &&
				(suggestedTarget === selectedAvatar || suggestedTarget.contains(selectedAvatar)),
		);
		if (this.tutorialDifficulty === 1 && !exactSuggestedClick) {
			return;
		}
		const selectedAvatarElement = selectedAvatar as HTMLElement;
		const selectedType =
			selectedAvatarElement.getAttribute('creature') ?? selectedAvatarElement.dataset.type;
		if (selectedType) {
			this.ui.selectedCreature = selectedType;
			this.ui.lastViewedCreature = selectedType as CreatureType;
			this.ui.showCreature?.(selectedType as CreatureType, this.ui.selectedPlayer, 'grid');
		}

		queueMicrotask(() => {
			if (!this.active) {
				return;
			}
			if (this.tutorialDifficulty >= 2) {
				this.recheckSuggestedUnitSelection();
				return;
			}
			if (
				this.getCurrentSteps()[this.stepIndex]?.kind === 'unit' &&
				this.hasSelectedUnit() &&
				this.ui.selectedCreature === this.suggestedUnitForStep
			) {
				this.advance();
			}
		});
	};

	private readonly onTutorialCaptureClick = (event: MouseEvent) => {
		if (!this.active || !(event.target instanceof Element)) {
			return;
		}
		this.syncOverlayVisibility();
		if (this.overlay.getAttribute('aria-hidden') === 'true') {
			return;
		}

		if (
			event.target.closest('.tutorial-entry') ||
			event.target.closest('#fullscreen.tutorial-only') ||
			event.target.closest('#fullscreen') ||
			event.target.closest('#audio') ||
			event.target.closest('#audio.button') ||
			event.target.closest('.toggle-music-player') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('.framed-modal') ||
			event.target.closest('.close-button') ||
			event.target.closest('[data-dev-reload-hotkey]')
		) {
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		let allowed = false;
		const target = event.target as Element;
		if (
			step.kind === 'ability' ||
			(step.kind === 'parallel' && Boolean(target.closest('.ability')))
		) {
			const abilityIndex = this.mode === 'dark-priest' ? 3 : this.getUsableAbilityIndex();
			if (this.mode === 'dark-priest') {
				allowed =
					abilityIndex !== null &&
					Boolean(target.closest<HTMLElement>(`.ability[ability="${abilityIndex}"]`));
			} else {
				const clickedAbility = [1, 2, 3].find(
					(index) =>
						target.closest<HTMLElement>(`.ability[ability="${index}"]`) &&
						this.isAbilityUsable(index),
				);
				allowed =
					clickedAbility !== undefined &&
					(this.tutorialDifficulty >= 2 ||
						this.activeGeneralAbilityIndex === null ||
						clickedAbility === this.activeGeneralAbilityIndex);
				if (allowed && clickedAbility !== undefined) {
					this.activeGeneralAbilityIndex = clickedAbility;
					const abilityIndexInPlan = this.generalAbilityIndices.indexOf(clickedAbility);
					if (abilityIndexInPlan >= 0) {
						this.generalAbilityCursor = abilityIndexInPlan;
					}
					queueMicrotask(() => {
						if (
							!this.active ||
							!['ability', 'parallel'].includes(this.getCurrentSteps()[this.stepIndex]?.kind ?? '')
						) {
							return;
						}
						if (this.isMovementAbilityIndex(clickedAbility)) {
							this.ensureGeneralAbilityTargetStep();
							this.generalAbilityTargetPending = true;
							this.advanceToKind('target');
						} else if (this.hasViableAbilityTarget()) {
							this.ensureGeneralAbilityTargetStep();
							this.generalAbilityTargetPending = true;
							this.advanceToKind('target');
						}
					});
				}
			}
		} else if (step.kind === 'unit') {
			const suggestedTarget = this.getAvailableUnitTarget();
			if (this.tutorialDifficulty >= 2) {
				if (event.target.closest('#card .sideA')) {
					allowed = this.selectSuggestedUnitFromCardA();
				} else {
					allowed = Boolean(
						event.target.closest<HTMLElement>(
							'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
						),
					);
				}
			} else {
				allowed = Boolean(
					suggestedTarget &&
						(suggestedTarget === event.target || suggestedTarget.contains(event.target)),
				);
			}
			if (allowed) {
				const selectedAvatar = event.target.closest<HTMLElement>(
					'#creatureraster .vignette[creature], #compact-realm-dial .compact-unit',
				);
				const selectedType =
					selectedAvatar?.getAttribute('creature') ?? selectedAvatar?.dataset.type;
				if (selectedType) {
					this.ui.selectedCreature = selectedType;
					this.ui.lastViewedCreature = selectedType as CreatureType;
					this.ui.showCreature?.(selectedType as CreatureType, this.ui.selectedPlayer, 'grid');
					queueMicrotask(() => {
						if (!this.active) {
							return;
						}
						if (this.tutorialDifficulty >= 2) {
							this.recheckSuggestedUnitSelection();
						} else if (
							this.getCurrentSteps()[this.stepIndex]?.kind === 'unit' &&
							this.suggestedUnitForStep &&
							this.ui.selectedCreature === this.suggestedUnitForStep
						) {
							this.advance();
						}
					});
				}
			}
		} else if (step.kind === 'confirm') {
			if (event.target.closest('#materialize_button, #card .sideA')) {
				this.confirmationPending = true;
			}
			allowed = Boolean(event.target.closest('#materialize_button, #card .sideA'));
			if (this.tutorialDifficulty >= 2) {
				const selectedAvatar = event.target.closest<HTMLElement>(
					'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
				);
				if (selectedAvatar) {
					const selectedType =
						selectedAvatar.getAttribute('creature') ?? selectedAvatar.dataset.type;
					if (selectedType) {
						this.ui.selectedCreature = selectedType;
						this.ui.lastViewedCreature = selectedType as CreatureType;
						this.ui.showCreature?.(selectedType as CreatureType, this.ui.selectedPlayer, 'grid');
						allowed = true;
					}
				}
			}
		} else if (
			step.kind === 'place' ||
			step.kind === 'move' ||
			step.kind === 'target' ||
			step.kind === 'parallel'
		) {
			const pointHex = this.getHexAtClientPoint(event);
			allowed = Boolean(
				pointHex &&
					this.isTutorialBoardConfirmAllowed(pointHex) &&
					Boolean(event.target.closest('#combatwrapper') || event.target.matches('canvas')),
			);
			const matchingPointerStart =
				this.pointerBoardConfirmHex &&
				pointHex &&
				this.pointerBoardConfirmHex.x === pointHex.x &&
				this.pointerBoardConfirmHex.y === pointHex.y;
			if (
				allowed &&
				matchingPointerStart &&
				!this.pointerBoardConfirmationHandled &&
				!this.game.freezedInput
			) {
				this.confirmTutorialBoardHexFromPointer(pointHex);
			}
			if (matchingPointerStart || this.pointerBoardConfirmationHandled) {
				this.pointerBoardConfirmHex = null;
				this.pointerBoardConfirmationHandled = false;
			}
			this.boardPointHit = null;
		} else if (step.kind === 'skip') {
			allowed = Boolean(
				event.target.closest('#skip') ||
					event.target.closest('#combatwrapper canvas') ||
					event.target.closest('#combatwrapper'),
			);
		}

		if (!allowed) {
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
		}
	};

	private readonly onTutorialCaptureMouseUp = (event: MouseEvent) => {
		this.handleBoardPointerRelease(event);
	};

	private readonly onTutorialCapturePointerUp = (event: PointerEvent) => {
		this.handleBoardPointerRelease(event);
	};

	private handleBoardPointerRelease(event: MouseEvent | PointerEvent) {
		if (!this.active || !(event.target instanceof Element) || event.button !== 0) {
			return;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (
			step.kind !== 'place' &&
			step.kind !== 'move' &&
			step.kind !== 'target' &&
			step.kind !== 'parallel'
		) {
			return;
		}
		const pendingHex = this.pointerBoardConfirmHex;
		if (!pendingHex) {
			return;
		}
		const pointHex = this.getHexAtClientPoint(event);
		const isSameHex = pointHex && pendingHex.x === pointHex.x && pendingHex.y === pointHex.y;
		this.pointerBoardConfirmHex = null;
		if (
			!isSameHex ||
			!pointHex ||
			!this.isTutorialBoardConfirmAllowed(pointHex) ||
			!Boolean(event.target.closest('#combatwrapper') || event.target.matches('canvas'))
		) {
			this.pointerBoardConfirmationHandled = false;
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
			return;
		}
		const confirmed = this.confirmTutorialBoardHexFromPointer(pointHex);
		if (confirmed) {
			this.pointerBoardConfirmationHandled = true;
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
		}
	}

	private readonly onTutorialCaptureMouseDown = (event: MouseEvent) => {
		if (!this.active || !(event.target instanceof Element)) {
			return;
		}
		this.syncOverlayVisibility();
		if (this.overlay.getAttribute('aria-hidden') === 'true') {
			return;
		}

		if (
			event.target.closest('.tutorial-entry') ||
			event.target.closest('#fullscreen.tutorial-only') ||
			event.target.closest('#fullscreen') ||
			event.target.closest('#audio') ||
			event.target.closest('#audio.button') ||
			event.target.closest('.toggle-music-player') ||
			event.target.closest('.framed-modal') ||
			event.target.closest('.close-button') ||
			event.target.closest('[data-dev-reload-hotkey]')
		) {
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		let allowed = false;
		const target = event.target as Element;

		if (event.button === 1) {
			allowed = step.kind === 'skip';
		} else if (event.button === 0) {
			if (
				step.kind === 'ability' ||
				(step.kind === 'parallel' && Boolean(target.closest('.ability')))
			) {
				const abilityIndex = this.mode === 'dark-priest' ? 3 : this.getUsableAbilityIndex();
				if (this.mode === 'dark-priest') {
					allowed =
						abilityIndex !== null &&
						Boolean(target.closest<HTMLElement>(`.ability[ability="${abilityIndex}"]`));
				} else {
					allowed = Boolean(
						target.closest<HTMLElement>('.ability') &&
							[1, 2, 3].some(
								(index) =>
									target.closest<HTMLElement>(`.ability[ability="${index}"]`) &&
									this.isAbilityUsable(index) &&
									(this.tutorialDifficulty >= 2 ||
										this.activeGeneralAbilityIndex === null ||
										index === this.activeGeneralAbilityIndex),
							),
					);
				}
			} else if (step.kind === 'unit') {
				const suggestedTarget = this.getAvailableUnitTarget();
				if (this.tutorialDifficulty >= 2 && event.target.closest('#card .sideA')) {
					allowed = true;
				} else {
					allowed =
						this.tutorialDifficulty >= 2
							? Boolean(
									event.target.closest<HTMLElement>(
										'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
									),
							  )
							: Boolean(
									suggestedTarget &&
										(suggestedTarget === event.target || suggestedTarget.contains(event.target)),
							  );
				}
			} else if (step.kind === 'confirm') {
				allowed = Boolean(event.target.closest('#materialize_button, #card .sideA'));
				if (allowed) {
					this.confirmationPending = true;
				}
				if (this.tutorialDifficulty >= 2) {
					const selectedAvatar = event.target.closest<HTMLElement>(
						'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
					);
					if (selectedAvatar) {
						const selectedType =
							selectedAvatar.getAttribute('creature') ?? selectedAvatar.dataset.type;
						if (selectedType) {
							this.ui.selectedCreature = selectedType;
							this.ui.lastViewedCreature = selectedType as CreatureType;
							this.ui.showCreature?.(selectedType as CreatureType, this.ui.selectedPlayer, 'grid');
							allowed = true;
						}
					}
				}
			} else if (
				step.kind === 'place' ||
				step.kind === 'move' ||
				step.kind === 'target' ||
				step.kind === 'parallel'
			) {
				const pointHex = this.getHexAtClientPoint(event);
				if (
					pointHex &&
					this.isTutorialBoardConfirmAllowed(pointHex) &&
					Boolean(event.target.closest('#combatwrapper') || event.target.matches('canvas'))
				) {
					allowed = true;
					const grid = this.game.grid as unknown as { selectedHex?: Hex };
					grid.selectedHex = pointHex;
					this.pointerBoardConfirmHex = pointHex;
					this.pointerBoardConfirmationHandled = false;
				}
			} else if (step.kind === 'skip') {
				allowed = Boolean(
					event.target.closest('#skip') ||
						event.target.closest('#combatwrapper canvas') ||
						event.target.closest('#combatwrapper'),
				);
			}
		}

		if (!allowed) {
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
		}
	};

	private readonly onTutorialPointerCapture = (event: PointerEvent) => {
		if (!this.active || !(event.target instanceof Element)) {
			return;
		}
		this.syncOverlayVisibility();
		if (this.overlay.getAttribute('aria-hidden') === 'true') {
			return;
		}

		if (
			event.target.closest('.tutorial-entry') ||
			event.target.closest('#fullscreen.tutorial-only') ||
			event.target.closest('#fullscreen') ||
			event.target.closest('#audio') ||
			event.target.closest('.toggle-music-player') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('#playerbutton.togglescore') ||
			event.target.closest('#scoreboard') ||
			event.target.closest('.scoreboardActions') ||
			event.target.closest('.framed-modal') ||
			event.target.closest('.close-button') ||
			event.target.closest('[data-dev-reload-hotkey]')
		) {
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		let allowed = false;
		const target = event.target as Element;
		if (
			step.kind === 'ability' ||
			(step.kind === 'parallel' && Boolean(target.closest('.ability')))
		) {
			const abilityIndex = this.mode === 'dark-priest' ? 3 : this.getUsableAbilityIndex();
			if (this.mode === 'dark-priest') {
				allowed =
					abilityIndex !== null &&
					Boolean(target.closest<HTMLElement>(`.ability[ability="${abilityIndex}"]`));
			} else {
				allowed = Boolean(
					target.closest<HTMLElement>('.ability') &&
						[1, 2, 3].some(
							(index) =>
								target.closest<HTMLElement>(`.ability[ability="${index}"]`) &&
								this.isAbilityUsable(index) &&
								(this.tutorialDifficulty >= 2 ||
									this.activeGeneralAbilityIndex === null ||
									index === this.activeGeneralAbilityIndex),
						),
				);
			}
		} else if (step.kind === 'unit') {
			const suggestedTarget = this.getAvailableUnitTarget();
			if (this.tutorialDifficulty >= 2 && event.target.closest('#card .sideA')) {
				allowed = true;
			} else {
				allowed =
					this.tutorialDifficulty >= 2
						? Boolean(
								event.target.closest<HTMLElement>(
									'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
								),
						  )
						: Boolean(
								suggestedTarget &&
									(suggestedTarget === event.target || suggestedTarget.contains(event.target)),
						  );
			}
		} else if (step.kind === 'confirm') {
			allowed = Boolean(event.target.closest('#materialize_button, #card .sideA'));
			if (this.tutorialDifficulty >= 2) {
				allowed =
					allowed ||
					Boolean(
						event.target.closest<HTMLElement>(
							'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead), #compact-realm-dial .compact-unit:not(.unavailable)',
						),
					);
			}
		} else if (
			step.kind === 'place' ||
			step.kind === 'move' ||
			step.kind === 'target' ||
			step.kind === 'parallel'
		) {
			const pointHex = this.getHexAtClientPoint(event);
			if (
				pointHex &&
				this.isTutorialBoardConfirmAllowed(pointHex) &&
				Boolean(event.target.closest('#combatwrapper') || event.target.matches('canvas'))
			) {
				allowed = true;
				const grid = this.game.grid as unknown as { selectedHex?: Hex };
				grid.selectedHex = pointHex;
				this.pointerBoardConfirmHex = pointHex;
				this.pointerBoardConfirmationHandled = false;
			}
		} else if (step.kind === 'skip') {
			allowed = Boolean(
				event.target.closest('#skip') ||
					event.target.closest('#combatwrapper canvas') ||
					event.target.closest('#combatwrapper'),
			);
		}

		if (!allowed) {
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
		}
	};

	private readonly onTutorialWheelCapture = (event: WheelEvent) => {
		if (!this.active) {
			return;
		}
		this.syncOverlayVisibility();
		if (this.overlay.getAttribute('aria-hidden') === 'true') {
			return;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step?.kind === 'unit' || (step?.kind === 'confirm' && this.tutorialDifficulty >= 2)) {
			window.setTimeout(() => this.recheckSuggestedUnitSelection(), 0);
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (typeof event.stopImmediatePropagation === 'function') {
			event.stopImmediatePropagation();
		}
	};

	private readonly onTutorialKeyDown = (event: KeyboardEvent) => {
		if (!this.active) {
			return;
		}
		this.syncOverlayVisibility();
		if (this.overlay.getAttribute('aria-hidden') === 'true') {
			return;
		}
		const scoreboardOpen =
			document.querySelector('#scoreboard') &&
			!document.querySelector('#scoreboard')?.classList.contains('hide');
		if (scoreboardOpen) {
			if (
				event.code === 'Escape' ||
				event.code === 'KeyT' ||
				event.code === 'KeyR' ||
				event.code === 'KeyS' ||
				event.code === 'KeyX' ||
				event.code === 'F11' ||
				(event.code === 'KeyF' && event.shiftKey) ||
				(event.code === 'KeyD' && event.shiftKey) ||
				(event.code === 'KeyA' && event.shiftKey)
			) {
				return;
			}
		}
		if (!scoreboardOpen && isFramedModalOpen()) {
			return;
		}
		if (event.key === 'Escape' || event.code === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
			this.cancel();
			return;
		}
		if (event.code === 'KeyS') {
			if (this.allowsSkipTurnHotkey) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
			return;
		}
		// Ctrl+Space re-rolls the cosmetic combat location (see Hotkeys.pressSpace):
		// board-free, so the in-game hotkey handler gets it instead of the
		// tutorial's Space-as-confirm handling below.
		if (isCombatLocationHotkey(event)) {
			return;
		}
		if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
			const step = this.getCurrentSteps()[this.stepIndex];
			if (step?.kind === 'confirm' && this.hasSelectedUnit()) {
				event.preventDefault();
				event.stopPropagation();
				if (typeof event.stopImmediatePropagation === 'function') {
					event.stopImmediatePropagation();
				}
				this.confirmTutorialStepByHotkey();
				return;
			}
			if (
				step?.kind === 'place' ||
				step?.kind === 'move' ||
				step?.kind === 'target' ||
				step?.kind === 'parallel'
			) {
				event.preventDefault();
				event.stopPropagation();
				if (typeof event.stopImmediatePropagation === 'function') {
					event.stopImmediatePropagation();
				}
				this.confirmTutorialStepByHotkey();
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
			return;
		}
		if (
			event.code === 'ShiftRight' ||
			event.code === 'ShiftLeft' ||
			event.code === 'F11' ||
			(event.code === 'KeyF' && event.shiftKey) ||
			(event.code === 'KeyD' && event.shiftKey) ||
			event.code === 'KeyA' ||
			event.code === 'KeyT' ||
			event.code === 'Backquote' ||
			event.code === 'Backspace' ||
			event.code === 'Slash'
		) {
			return;
		}
		if (
			event.code === 'ArrowUp' ||
			event.code === 'ArrowDown' ||
			event.code === 'ArrowLeft' ||
			event.code === 'ArrowRight'
		) {
			const step = this.getCurrentSteps()[this.stepIndex];
			if (step?.kind === 'unit' || (step?.kind === 'confirm' && this.tutorialDifficulty >= 2)) {
				if (this.ui.dashopen) {
					event.preventDefault();
					event.stopPropagation();
					if (typeof event.stopImmediatePropagation === 'function') {
						event.stopImmediatePropagation();
					}
					if (event.code === 'ArrowLeft') {
						this.navigateUnitStep('left');
					} else if (event.code === 'ArrowRight') {
						this.navigateUnitStep('right');
					} else if (event.code === 'ArrowUp') {
						this.navigateUnitStep('up');
					} else {
						this.navigateUnitStep('down');
					}
					return;
				}
				event.preventDefault();
				event.stopPropagation();
				if (typeof event.stopImmediatePropagation === 'function') {
					event.stopImmediatePropagation();
				}
				return;
			}
			if (
				!this.ui.dashopen &&
				(step?.kind === 'place' ||
					step?.kind === 'move' ||
					step?.kind === 'target' ||
					step?.kind === 'parallel')
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			if (typeof event.stopImmediatePropagation === 'function') {
				event.stopImmediatePropagation();
			}
			return;
		}
		if (event.ctrlKey && event.code === 'KeyR') {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (typeof event.stopImmediatePropagation === 'function') {
			event.stopImmediatePropagation();
		}
	};

	private readonly onWindowResize = () => {
		if (!this.active) {
			return;
		}
		this.boardPointHit = null;
		if (this.resizeFrame !== null) {
			window.cancelAnimationFrame(this.resizeFrame);
		}
		this.resizeFrame = window.requestAnimationFrame(() => {
			this.resizeFrame = null;
			const step = this.getCurrentSteps()[this.stepIndex];
			if (step?.kind === 'confirm') {
				this.ui.showCompactCardA?.();
			}
			this.renderStep();
		});
	};

	private readonly steps: TutorialStep[] = [
		{
			text: 'Move the unit over here.',
			target: () => null,
			hexTarget: 'diagonal',
			kind: 'move',
		},
		{
			text: "Let's materialize a new unit.",
			target: () => document.querySelector<HTMLElement>('.ability[ability="3"]'),
			kind: 'ability',
		},
		{
			text: "Let's pick this available unit.",
			target: () => this.getAvailableUnitTarget(),
			kind: 'unit',
		},
		{
			text: 'Confirm your unit selection.',
			target: () => this.getUnitConfirmationTarget(),
			forceHighlight: true,
			kind: 'confirm',
		},
		{
			text: 'Place the new unit over here.',
			target: () => null,
			hexTarget: 'furthest',
			kind: 'place',
		},
		{
			text: 'End turn with Skip Turn button.',
			target: () => document.querySelector<HTMLElement>('#skip'),
			kind: 'skip',
		},
	];

	private readonly generalSteps: TutorialStep[] = [
		{
			text: 'Move the unit over here.',
			target: () => null,
			hexTarget: 'diagonal',
			kind: 'move',
		},
		{
			text: 'Use this available ability.',
			target: () => this.getUsableAbilityTarget(),
			kind: 'ability',
		},
		{
			text: 'Confirm ability on this target.',
			target: () => null,
			hexTarget: 'furthest',
			kind: 'target',
		},
		{
			text: 'End turn with Skip Turn button.',
			target: () => document.querySelector<HTMLElement>('#skip'),
			kind: 'skip',
		},
	];

	constructor(private readonly ui: UI) {
		this.game = ui.game;
		this.overlay = document.createElement('div');
		this.overlay.className = 'tutorial-overlay';
		this.overlay.setAttribute('aria-live', 'polite');
		this.overlay.setAttribute('aria-hidden', 'true');

		this.highlight = document.createElement('div');
		this.highlight.className = 'tutorial-highlight';
		this.arrow = document.createElement('div');
		this.arrow.className = 'tutorial-arrow';
		this.arrow.setAttribute('aria-hidden', 'true');
		this.label = document.createElement('div');
		this.label.className = 'tutorial-label';
		this.overlay.append(this.highlight, this.arrow, this.label);
		document.body.appendChild(this.overlay);

		this.game.channels.creature.on('abilityend', this.onAbilityEnd);
		this.game.channels.creature.on('movementComplete', this.onMovementComplete);
		this.game.channels.creature.on('activate', this.onActivate);
		document.addEventListener('click', this.onClick);
		document.addEventListener('click', this.onGridClick, true);
		document.addEventListener('click', this.onTutorialCaptureClick, true);
		document.addEventListener('mousedown', this.onTutorialCaptureMouseDown, true);
		document.addEventListener('mouseup', this.onTutorialCaptureMouseUp, true);
		document.addEventListener('pointerdown', this.onTutorialPointerCapture, true);
		document.addEventListener('pointerup', this.onTutorialCapturePointerUp, true);
		document.addEventListener('wheel', this.onTutorialWheelCapture, {
			capture: true,
			passive: false,
		});
		document.addEventListener('keydown', this.onTutorialKeyDown, true);
		window.addEventListener('resize', this.onWindowResize);
		window.addEventListener('orientationchange', this.onWindowResize);
		this.updateControlLabel();
	}

	toggle() {
		const playerId = this.game.activeCreature?.player.id ?? -1;
		if (this.enabledPlayerIds.has(playerId)) {
			this.cancel();
		} else {
			this.start();
		}
	}

	start() {
		this.playerId = this.game.activeCreature?.player.id ?? -1;
		if (this.playerId < 0) {
			return;
		}
		this.enabledPlayerIds.add(this.playerId);
		this.tutorialActionPlayerIds.add(this.playerId);
		this.clearEntryNudge();
		this.mode = this.game.activeCreature?.isDarkPriest() ? 'dark-priest' : 'general';
		this.tutorialDifficulty = this.getTutorialDifficulty();
		this.stepIndex = 0;
		this.guidanceHidden = false;
		this.suggestedUnitForStep = null;
		this.unitSelectionStartType =
			this.ui.selectedCreature && this.ui.selectedCreature !== '--'
				? (this.ui.selectedCreature as CreatureType)
				: null;
		this.parallelMoveDone =
			this.mode === 'general' ? !this.canMoveCreature(this.game.activeCreature) : false;
		this.parallelAbilityDone = false;
		this.movementPending = false;
		this.generalAbilityTargetPending = false;
		this.confirmationPending = false;
		this.pointerBoardConfirmHex = null;
		this.pointerBoardConfirmationHandled = false;
		this.activeGeneralAbilityIndex = null;
		this.generalAbilityCursor = 0;
		this.generalAbilityIndices = [];
		this.completedGeneralAbilities.clear();
		this.targetHistory = [];
		this.preferredTargetByAbility.clear();
		this.clearPlacementTimer();
		this.suggestedCreatureTypes.clear();
		this.activeTutorialCreatureId = this.game.activeCreature?.id ?? null;
		this.movementStartPosition = this.getCreaturePositionKey(this.game.activeCreature);
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.movementHoverCandidatesKey = '';
		this.movementHoverCandidates = [];
		this.movementRangeResolutionDepth = 0;
		this.planSteps();
		const tint = playerTints[this.game.players[this.playerId]?.color] ?? {
			hue: 0,
			color: '#ffffff',
		};
		this.overlay.style.setProperty('--tutorial-player-color', tint.color);
		this.arrow.style.filter = `hue-rotate(${tint.hue}deg) drop-shadow(0 0 8px ${tint.color}) drop-shadow(0 0 16px ${tint.color})`;
		this.active = true;
		document.body.classList.add('tutorial-active');
		this.overlay.setAttribute('aria-hidden', 'false');
		this.syncOverlayVisibility();
		this.updateControlLabel();
		this.renderStep();
		this.scheduleVisibilityRetry();
	}

	private getTutorialDifficulty(): number {
		const previousUses = this.tutorialUsageByPlayer.get(this.playerId) ?? 0;
		const roundDifficulty =
			typeof this.game.turn === 'number' && this.game.turn >= 1 ? this.game.turn : previousUses + 1;
		return Math.max(1, Math.min(3, roundDifficulty));
	}

	cancel() {
		const playerId =
			this.active && this.playerId >= 0 ? this.playerId : this.game.activeCreature?.player.id ?? -1;
		if (playerId >= 0) {
			this.enabledPlayerIds.delete(playerId);
		}
		this.stop();
		this.scheduleEntryNudge();
	}

	destroy() {
		this.stop();
		this.enabledPlayerIds.clear();
		this.tutorialActionPlayerIds.clear();
		this.lastActivatedPlayerId = -1;
		this.clearEntryNudge();
		this.game.channels.creature.off('abilityend', this.onAbilityEnd);
		this.game.channels.creature.off('movementComplete', this.onMovementComplete);
		this.game.channels.creature.off('activate', this.onActivate);
		document.removeEventListener('click', this.onClick);
		document.removeEventListener('click', this.onGridClick, true);
		document.removeEventListener('click', this.onTutorialCaptureClick, true);
		document.removeEventListener('mousedown', this.onTutorialCaptureMouseDown, true);
		document.removeEventListener('mouseup', this.onTutorialCaptureMouseUp, true);
		document.removeEventListener('pointerdown', this.onTutorialPointerCapture, true);
		document.removeEventListener('pointerup', this.onTutorialCapturePointerUp, true);
		document.removeEventListener('wheel', this.onTutorialWheelCapture, true);
		document.removeEventListener('keydown', this.onTutorialKeyDown, true);
		window.removeEventListener('resize', this.onWindowResize);
		window.removeEventListener('orientationchange', this.onWindowResize);
		if (this.resizeFrame !== null) {
			window.cancelAnimationFrame(this.resizeFrame);
			this.resizeFrame = null;
		}
		if (this.dashRefreshFrame !== null) {
			if (typeof window.cancelAnimationFrame === 'function' && this.dashRefreshFrame > 0) {
				window.cancelAnimationFrame(this.dashRefreshFrame);
			}
			this.dashRefreshFrame = null;
		}
		if (this.visibilityRetryTimer !== null) {
			window.clearTimeout(this.visibilityRetryTimer);
			this.visibilityRetryTimer = null;
		}
		if (this.generalReplanTimer !== null) {
			window.clearTimeout(this.generalReplanTimer);
			this.generalReplanTimer = null;
		}
		if (this.generalReplanTimer !== null) {
			window.clearTimeout(this.generalReplanTimer);
			this.generalReplanTimer = null;
		}
		this.combatCanvas = null;
		this.overlay.remove();
	}

	private complete() {
		const previous = this.tutorialUsageByPlayer.get(this.playerId) ?? 0;
		const completedDifficulty = Math.max(previous, Math.min(3, this.tutorialDifficulty));
		this.tutorialUsageByPlayer.set(this.playerId, completedDifficulty);
		this.stop();
	}

	private clearPlacementTimer() {
		if (this.placementTimer !== null) {
			window.clearTimeout(this.placementTimer);
			this.placementTimer = null;
		}
	}

	private schedulePlacementAdvance() {
		this.hideGuidance();
		this.clearPlacementTimer();
		let attempts = 0;
		const check = () => {
			this.placementTimer = null;
			if (!this.active || this.mode !== 'dark-priest') {
				return;
			}
			const step = this.getCurrentSteps()[this.stepIndex];
			if (step?.kind !== 'place') {
				return;
			}
			attempts++;
			const gameWithDeferredState = this.game as Game & {
				_deferredQueryMovePending?: number;
			};
			const deferredPending = gameWithDeferredState._deferredQueryMovePending ?? 0;
			if ((this.game.freezedInput || deferredPending > 0) && attempts < 30) {
				this.placementTimer = window.setTimeout(check, 50);
				return;
			}
			this.movementViabilityKey = '';
			this.tutorialHexCacheKey = '';
			this.tutorialHexCache = null;
			this.movementHoverCandidatesKey = '';
			this.movementHoverCandidates = [];
			if (this.tutorialDifficulty >= 3 && this.mode === 'dark-priest') {
				this.parallelAbilityDone = true;
				const skipIndex = this.getCurrentSteps().findIndex(
					(candidate) => candidate.kind === 'skip',
				);
				if (skipIndex >= 0) {
					this.stepIndex = skipIndex;
					this.guidanceHidden = false;
					this.renderStep();
					return;
				}
			}
			this.advance();
		};
		this.placementTimer = window.setTimeout(check, 50);
	}

	private stop() {
		this.clearEntryNudge();
		this.active = false;
		this.stepIndex = 0;
		this.guidanceHidden = false;
		this.movementPending = false;
		this.generalAbilityTargetPending = false;
		this.confirmationPending = false;
		this.pointerBoardConfirmHex = null;
		this.pointerBoardConfirmationHandled = false;
		this.boardPointHit = null;
		this.plannedSteps = null;
		this.activeGeneralAbilityIndex = null;
		this.generalAbilityCursor = 0;
		this.completedGeneralAbilities.clear();
		this.targetHistory = [];
		this.parallelMoveDone = false;
		this.parallelAbilityDone = false;
		this.movementStartPosition = '';
		this.clearPlacementTimer();
		this.activeTutorialCreatureId = null;
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.movementHoverCandidatesKey = '';
		this.movementHoverCandidates = [];
		this.movementRangeResolutionDepth = 0;
		document.body.classList.remove('tutorial-active');
		this.overlay.setAttribute('aria-hidden', 'true');
		this.overlay.classList.remove('tutorial-view-open');
		if (this.resizeFrame !== null) {
			window.cancelAnimationFrame(this.resizeFrame);
			this.resizeFrame = null;
		}
		if (this.dashRefreshFrame !== null) {
			if (typeof window.cancelAnimationFrame === 'function' && this.dashRefreshFrame > 0) {
				window.cancelAnimationFrame(this.dashRefreshFrame);
			}
			this.dashRefreshFrame = null;
		}
		if (this.visibilityRetryTimer !== null) {
			window.clearTimeout(this.visibilityRetryTimer);
			this.visibilityRetryTimer = null;
		}
		this.updateControlLabel();
	}

	private recordTutorialPromptAction(creature: Creature) {
		const playerId = creature.player?.id ?? -1;
		if (playerId < 0 || this.enabledPlayerIds.has(playerId)) {
			return;
		}
		this.tutorialActionPlayerIds.add(playerId);
		if (playerId === this.game.activeCreature?.player.id) {
			this.clearEntryNudge();
		}
	}

	private scheduleEntryNudge(delay = TUTORIAL_NUDGE_FIRST_DELAY_MS) {
		this.clearEntryNudgeTimer();
		const playerId = this.game.activeCreature?.player.id ?? -1;
		const turn = this.game.turn ?? 0;
		if (
			playerId < 0 ||
			turn < 1 ||
			turn > 3 ||
			this.enabledPlayerIds.has(playerId) ||
			this.tutorialActionPlayerIds.has(playerId)
		) {
			return;
		}
		this.entryNudgeTimer = window.setTimeout(() => {
			this.entryNudgeTimer = null;
			const activePlayerId = this.game.activeCreature?.player.id ?? -1;
			const currentTurn = this.game.turn ?? 0;
			if (
				activePlayerId !== playerId ||
				currentTurn < 1 ||
				currentTurn > 3 ||
				this.enabledPlayerIds.has(playerId) ||
				this.tutorialActionPlayerIds.has(playerId)
			) {
				return;
			}
			this.nudgeTutorialEntries();
			this.scheduleEntryNudge(TUTORIAL_NUDGE_REPEAT_DELAY_MS);
		}, delay);
	}

	private clearEntryNudge() {
		this.clearEntryNudgeTimer();
		document
			.querySelectorAll('.tutorial-nudge-vertical, .tutorial-nudge-horizontal')
			.forEach((element) => {
				element.classList.remove('tutorial-nudge-vertical', 'tutorial-nudge-horizontal');
			});
	}

	private clearEntryNudgeTimer() {
		if (this.entryNudgeTimer !== null) {
			window.clearTimeout(this.entryNudgeTimer);
			this.entryNudgeTimer = null;
		}
	}

	private nudgeTutorialEntries() {
		const marker = document.querySelector<HTMLElement>('.roundmarker.tutorial-entry');
		if (marker && this.isVisibleElement(marker)) {
			marker.classList.remove('tutorial-nudge-vertical');
			void marker.offsetWidth;
			marker.classList.add('tutorial-nudge-vertical');
		}
		const fullscreen = this.ui.fullscreen.button;
		if (fullscreen.classList.contains('tutorial-only') && this.isVisibleElement(fullscreen)) {
			fullscreen.classList.remove('tutorial-nudge-horizontal');
			void fullscreen.offsetWidth;
			fullscreen.classList.add('tutorial-nudge-horizontal');
		}
	}

	private advance() {
		this.stepIndex++;
		this.guidanceHidden = false;
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.confirmationPending = false;
		this.movementHoverCandidatesKey = '';
		this.movementHoverCandidates = [];
		if (this.stepIndex >= this.getCurrentSteps().length) {
			this.complete();
			return;
		}
		if (this.getCurrentSteps()[this.stepIndex]?.kind !== 'unit') {
			this.suggestedUnitForStep = null;
		}
		this.renderStep();
	}

	private advanceToKind(
		kind: 'ability' | 'unit' | 'confirm' | 'place' | 'move' | 'target' | 'skip',
	) {
		const steps = this.getCurrentSteps();
		const nextIndex = steps.findIndex((step) => step.kind === kind);
		if (nextIndex < 0) {
			this.complete();
			return;
		}
		this.stepIndex = nextIndex;
		this.guidanceHidden = false;
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.confirmationPending = false;
		this.movementHoverCandidatesKey = '';
		this.movementHoverCandidates = [];
		this.renderStep();
	}

	private advanceAfterGeneralAbility() {
		if (this.activeGeneralAbilityIndex !== null) {
			this.completedGeneralAbilities.add(this.activeGeneralAbilityIndex);
		}
		this.replanGeneralStepsAfterProgress();
	}

	private scheduleGeneralAbilityReplan() {
		if (!this.active || this.mode !== 'general') {
			return;
		}
		if (this.generalReplanTimer !== null) {
			window.clearTimeout(this.generalReplanTimer);
		}
		const retry = () => {
			this.generalReplanTimer = null;
			if (!this.active || this.mode !== 'general') {
				return;
			}
			const gameWithDeferredState = this.game as Game & {
				_deferredQueryMovePending?: number;
			};
			if (this.game.freezedInput || (gameWithDeferredState._deferredQueryMovePending ?? 0) > 0) {
				this.generalReplanTimer = window.setTimeout(retry, 100);
				return;
			}
			try {
				this.ui.checkAbilities?.();
			} catch {
				// Ability require() below is the fallback.
			}
			this.replanGeneralStepsAfterProgress();
		};
		this.generalReplanTimer = window.setTimeout(retry, 100);
	}

	private replanGeneralStepsAfterProgress() {
		this.movementViabilityKey = '';
		this.tutorialHexCacheKey = '';
		this.tutorialHexCache = null;
		this.confirmationPending = false;
		this.movementHoverCandidatesKey = '';
		this.movementHoverCandidates = [];
		this.generalAbilityTargetPending = false;
		if (this.tutorialDifficulty >= 3) {
			this.replanParallelGeneralSteps();
			return;
		}
		if (this.tutorialDifficulty >= 2) {
			this.replanRelaxedGeneralSteps();
			return;
		}

		const creature = this.game.activeCreature;
		const steps: TutorialStep[] = [];
		this.generalAbilityIndices = [];
		this.generalAbilityCursor = 0;
		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (this.completedGeneralAbilities.has(abilityIndex)) {
				continue;
			}
			if (!this.isAbilityUsable(abilityIndex)) {
				continue;
			}
			this.generalAbilityIndices.push(abilityIndex);
			steps.push(this.generalSteps[1]);
			const ability = creature?.abilities?.[abilityIndex];
			if (this.abilityNeedsTargetStep(ability)) {
				steps.push(
					ability?.isMovementAbility
						? {
								...this.generalSteps[2],
								text: 'Confirm ability on this target.',
						  }
						: this.generalSteps[2],
				);
			}
		}
		steps.push(this.generalSteps[3]);
		this.plannedSteps = steps;
		this.activeGeneralAbilityIndex =
			this.generalAbilityIndices.length > 0 ? this.generalAbilityIndices[0] : null;
		const nextAbilityIndex = steps.findIndex((candidate) => candidate.kind === 'ability');
		this.stepIndex = nextAbilityIndex >= 0 ? nextAbilityIndex : steps.length - 1;
		this.guidanceHidden = false;
		this.renderStep();
	}

	private replanRelaxedGeneralSteps() {
		const steps: TutorialStep[] = [];
		this.generalAbilityIndices = [];
		this.generalAbilityCursor = 0;

		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (!this.completedGeneralAbilities.has(abilityIndex) && this.isAbilityUsable(abilityIndex)) {
				this.generalAbilityIndices.push(abilityIndex);
			}
		}

		this.parallelAbilityDone = this.generalAbilityIndices.length === 0;
		if (!this.parallelMoveDone && this.canMoveCreature(this.game.activeCreature)) {
			steps.push({
				...this.generalSteps[0],
				text: 'Move unit within this area.',
			});
		} else {
			this.parallelMoveDone = true;
		}

		if (this.generalAbilityIndices.length > 0) {
			steps.push(this.generalSteps[1]);
		}
		steps.push(this.generalSteps[3]);
		this.plannedSteps = steps;
		this.activeGeneralAbilityIndex =
			this.generalAbilityIndices.length > 0 ? this.generalAbilityIndices[0] : null;
		this.stepIndex =
			steps.findIndex((candidate) => candidate.kind === 'move' || candidate.kind === 'ability') >= 0
				? steps.findIndex((candidate) => candidate.kind === 'move' || candidate.kind === 'ability')
				: steps.length - 1;
		this.guidanceHidden = false;
		this.renderStep();
	}

	private replanParallelGeneralSteps() {
		const steps: TutorialStep[] = [];
		this.generalAbilityIndices = [];
		this.generalAbilityCursor = 0;

		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (!this.completedGeneralAbilities.has(abilityIndex) && this.isAbilityUsable(abilityIndex)) {
				this.generalAbilityIndices.push(abilityIndex);
			}
			this.parallelAbilityDone = this.generalAbilityIndices.length === 0;
		}

		const canMove = this.canMoveCreature(this.game.activeCreature);
		if (!this.parallelMoveDone && canMove) {
			this.parallelMoveDone = false;
		} else if (!canMove) {
			this.parallelMoveDone = true;
		}

		if (!this.parallelMoveDone && !this.parallelAbilityDone) {
			steps.push({
				text: 'Move unit within this area.',
				target: () => null,
				hexTarget: 'diagonal',
				kind: 'parallel',
			});
		} else if (!this.parallelMoveDone) {
			steps.push({
				...this.generalSteps[0],
				text: 'Move unit within this area.',
			});
		} else if (!this.parallelAbilityDone) {
			steps.push(this.generalSteps[1]);
		}
		steps.push(this.generalSteps[3]);
		this.plannedSteps = steps;
		this.activeGeneralAbilityIndex =
			this.generalAbilityIndices.length > 0 ? this.generalAbilityIndices[0] : null;
		this.stepIndex = 0;
		this.guidanceHidden = false;
		this.renderStep();
	}

	private getCurrentSteps() {
		if (this.plannedSteps) {
			return this.plannedSteps;
		}
		if (this.mode === 'dark-priest') {
			const creature = this.game.activeCreature;
			if (this.canMoveCreature(creature)) {
				return this.steps;
			}
			return this.steps.filter((step) => step.kind !== 'move');
		}

		const creature = this.game.activeCreature;
		const steps: TutorialStep[] = [];
		if (this.canMoveCreature(creature)) {
			steps.push(this.generalSteps[0]);
		}
		if (this.getUsableAbilityIndex() !== null) {
			steps.push(this.generalSteps[1]);
		}
		if (this.generalAbilityTargetPending) {
			steps.push(this.generalSteps[2]);
		}
		steps.push(this.generalSteps[3]);
		return steps;
	}

	private planSteps() {
		if (this.mode === 'dark-priest') {
			const creature = this.game.activeCreature;
			const printerAlreadyUsed = Boolean(creature?.abilities?.[3]?.used);
			if (printerAlreadyUsed) {
				const usedPrinterSteps: TutorialStep[] = [];
				if (this.canMoveCreature(creature)) {
					usedPrinterSteps.push(this.steps[0]);
				}
				usedPrinterSteps.push(this.steps[5]);
				this.plannedSteps = usedPrinterSteps;
				return;
			}
			if (this.tutorialDifficulty >= 3) {
				this.plannedSteps = this.canMoveCreature(creature)
					? [
							this.steps[0],
							this.steps[1],
							this.steps[2],
							this.steps[3],
							this.steps[4],
							this.steps[5],
					  ]
					: this.steps.filter((step) => step.kind !== 'move');
			} else {
				this.plannedSteps = this.canMoveCreature(creature)
					? [...this.steps]
					: this.steps.filter((step) => step.kind !== 'move');
			}
			return;
		}

		const creature = this.game.activeCreature;
		const steps: TutorialStep[] = [];
		this.generalAbilityIndices = [];
		this.generalAbilityCursor = 0;
		this.completedGeneralAbilities.clear();
		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (!this.isAbilityUsable(abilityIndex)) {
				continue;
			}
			this.generalAbilityIndices.push(abilityIndex);
		}

		if (this.tutorialDifficulty >= 3) {
			this.parallelMoveDone = !this.canMoveCreature(creature);
			this.parallelAbilityDone = false;
			this.replanParallelGeneralSteps();
			return;
		}
		if (this.tutorialDifficulty >= 2) {
			this.parallelMoveDone = !this.canMoveCreature(creature);
			this.parallelAbilityDone = false;
			this.replanRelaxedGeneralSteps();
			return;
		}

		const hasUsableMovementAbility = this.generalAbilityIndices.some((abilityIndex) =>
			this.isMovementAbilityIndex(abilityIndex),
		);
		if (!hasUsableMovementAbility && this.canMoveCreature(creature)) {
			steps.push(this.generalSteps[0]);
		}

		for (const abilityIndex of this.generalAbilityIndices) {
			steps.push(this.generalSteps[1]);
			const ability = creature?.abilities?.[abilityIndex];
			if (this.abilityNeedsTargetStep(ability)) {
				steps.push(
					ability?.isMovementAbility
						? {
								...this.generalSteps[2],
								text: 'Confirm ability on this target.',
						  }
						: this.generalSteps[2],
				);
			}
		}
		steps.push(this.generalSteps[3]);
		this.plannedSteps = steps;
		this.activeGeneralAbilityIndex =
			this.generalAbilityIndices.length > 0 ? this.generalAbilityIndices[0] : null;
	}

	private abilityNeedsTargetStep(ability: Creature['abilities'][number] | undefined) {
		if (!ability) {
			return true;
		}
		if (ability.isMovementAbility) {
			return true;
		}
		if (ability.trigger === 'onQuery' || typeof ability.query === 'function') {
			return true;
		}
		if (ability.trigger !== undefined || typeof ability.triggerFunc === 'function') {
			return false;
		}
		return true;
	}

	private ensureGeneralAbilityTargetStep() {
		const step = this.getCurrentSteps()[this.stepIndex];
		if (
			(step?.kind !== 'ability' && !(step?.kind === 'parallel' && this.tutorialDifficulty >= 3)) ||
			this.mode !== 'general'
		) {
			return false;
		}
		const steps = this.getCurrentSteps();
		if (steps[this.stepIndex + 1]?.kind === 'target') {
			return true;
		}
		const ability = this.game.activeCreature?.abilities?.[this.activeGeneralAbilityIndex ?? -1];
		const targetStep = ability?.isMovementAbility
			? {
					...this.generalSteps[2],
					text: 'Confirm ability on this target.',
			  }
			: this.generalSteps[2];
		this.plannedSteps = [
			...steps.slice(0, this.stepIndex + 1),
			targetStep,
			...steps.slice(this.stepIndex + 1),
		];
		return true;
	}

	private isCurrentCreature(creature: Creature) {
		return (
			this.active && this.game.activeCreature === creature && creature.player.id === this.playerId
		);
	}

	public beginResolvingMovementRange() {
		this.movementRangeResolutionDepth++;
	}

	public endResolvingMovementRange() {
		this.movementRangeResolutionDepth = Math.max(0, this.movementRangeResolutionDepth - 1);
	}

	public isTutorialBoardHoverAllowed(hex: Hex): boolean {
		if (!this.active) {
			return true;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (this.tutorialDifficulty >= 2) {
			if (step?.kind === 'move') {
				return this.isMovementCandidate(hex);
			}
			if (step?.kind === 'place' || step?.kind === 'target') {
				const lastQuery = this.game.grid?.lastQueryOpt as
					| { hexes?: Hex[]; choices?: Hex[][] }
					| undefined;
				const candidates = Array.isArray(lastQuery?.hexes)
					? lastQuery.hexes
					: Array.isArray(lastQuery?.choices)
					? lastQuery.choices.flat()
					: [];
				return candidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y);
			}
			if (step?.kind === 'parallel') {
				return this.isMovementCandidate(hex) || this.hasViableAbilityTargetHex(hex);
			}
			return false;
		}
		if (step?.kind === 'place') {
			const candidates = this.game.grid?.lastQueryOpt?.hexes as Hex[] | undefined;
			return (
				Array.isArray(candidates) &&
				candidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y)
			);
		}
		if (step?.kind === 'move') {
			if (this.movementRangeResolutionDepth > 0) {
				return Boolean(hex.reachable);
			}
			return this.isMovementCandidate(hex);
		}
		if (step?.kind === 'target') {
			const candidates = this.game.grid?.lastQueryOpt?.hexes as Hex[] | undefined;
			return Boolean(
				Array.isArray(candidates) &&
					candidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y),
			);
		}
		return false;
	}

	public isTutorialBoardConfirmAllowed(hex: Hex): boolean {
		if (!this.active) {
			return true;
		}
		const step = this.getCurrentSteps()[this.stepIndex];
		if (
			step?.kind !== 'place' &&
			step?.kind !== 'move' &&
			step?.kind !== 'target' &&
			step?.kind !== 'parallel'
		) {
			return false;
		}
		if (this.tutorialDifficulty >= 2) {
			if (step.kind === 'move' || step.kind === 'parallel') {
				const movementAllowed = this.isMovementCandidate(hex);
				if (movementAllowed) {
					if (typeof hex.setReachable === 'function') {
						hex.setReachable();
					} else {
						hex.reachable = true;
					}
				}
				return movementAllowed || (step.kind === 'parallel' && this.hasViableAbilityTargetHex(hex));
			}
			const candidates =
				step.kind === 'place' || step.kind === 'target'
					? (this.game.grid?.lastQueryOpt?.hexes as Hex[] | undefined)
					: undefined;
			if (step.kind === 'target') {
				const choices = this.game.grid?.lastQueryOpt?.choices as Hex[][] | undefined;
				const targetCandidates = Array.isArray(candidates)
					? candidates
					: Array.isArray(choices)
					? choices.flat()
					: [];
				return targetCandidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y);
			}
			return Boolean(
				Array.isArray(candidates) &&
					candidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y),
			);
		}
		const target = this.getTutorialHex(step);
		const allowed = Boolean(target && target.x === hex.x && target.y === hex.y);
		if (allowed && step.kind === 'move') {
			if (typeof hex.setReachable === 'function') {
				hex.setReachable();
			} else {
				hex.reachable = true;
			}
		}
		return allowed;
	}

	private getHexAtClientPoint(event: MouseEvent | PointerEvent): Hex | null {
		const grid = this.game.grid as unknown as {
			allhexes?: Hex[];
			hexes?: Hex[][];
			lastMouseHex?: Hex;
			selectedHex?: Hex;
		};
		// Pointer events retain fractional CSS pixels, while compatibility mouse events
		// can expose the same location as integers. Use a stable identity for the cache
		// but keep the raw coordinates for the actual geometric hit test.
		const pointX = Math.trunc(event.clientX);
		const pointY = Math.trunc(event.clientY);
		if (
			this.boardPointHit &&
			((this.boardPointHit.clientX === pointX && this.boardPointHit.clientY === pointY) ||
				(this.boardPointHit.rect &&
					event.clientX >= this.boardPointHit.rect.left &&
					event.clientX <= this.boardPointHit.rect.right &&
					event.clientY >= this.boardPointHit.rect.top &&
					event.clientY <= this.boardPointHit.rect.bottom))
		) {
			return this.boardPointHit.hex;
		}
		const metrics = this.getCanvasMetrics();
		if (!metrics) {
			this.boardPointHit = {
				clientX: pointX,
				clientY: pointY,
				hex: null,
				rect: null,
			};
			return null;
		}
		const hexes = Array.isArray(grid.allhexes)
			? grid.allhexes
			: Array.isArray(grid.hexes)
			? grid.hexes.flat()
			: [];
		const getPointRect = (hex: Hex) => {
			const rect = this.hexRect(hex, metrics);
			return Boolean(
				rect &&
					event.clientX >= rect.left &&
					event.clientX <= rect.right &&
					event.clientY >= rect.top &&
					event.clientY <= rect.bottom,
			)
				? rect
				: null;
		};
		const step = this.getCurrentSteps()[this.stepIndex];
		const indicatedHex =
			this.tutorialDifficulty < 2 &&
			(step?.kind === 'place' ||
				step?.kind === 'move' ||
				(step?.kind === 'parallel' && this.mode === 'dark-priest'))
				? this.getTutorialHex(step)
				: null;
		const preferredHexes = [grid.lastMouseHex, grid.selectedHex, indicatedHex].filter(
			(hex, index, candidates): hex is Hex => Boolean(hex) && candidates.indexOf(hex) === index,
		);
		let hex: Hex | null = null;
		let rect: TutorialRect | null = null;
		for (const preferredHex of preferredHexes) {
			const preferredRect = getPointRect(preferredHex);
			if (preferredRect) {
				hex = preferredHex;
				rect = preferredRect;
				break;
			}
		}
		if (!hex) {
			for (const candidate of hexes) {
				if (preferredHexes.includes(candidate)) {
					continue;
				}
				const candidateRect = getPointRect(candidate);
				if (candidateRect) {
					hex = candidate;
					rect = candidateRect;
					break;
				}
			}
		}
		this.boardPointHit = { clientX: pointX, clientY: pointY, hex, rect };
		return hex;
	}

	private confirmTutorialBoardHexFromPointer(hex: Hex): boolean {
		if (!this.active || !this.isTutorialBoardConfirmAllowed(hex)) {
			return false;
		}
		const grid = this.game.grid as unknown as {
			selectedHex?: Hex;
			confirmHex?: () => void;
		};
		grid.selectedHex = hex;
		const step = this.getCurrentSteps()[this.stepIndex];
		if (step.kind === 'move' || step.kind === 'target' || step.kind === 'parallel') {
			this.movementPending = true;
		}
		this.hideGuidance();
		if (typeof grid.confirmHex === 'function') {
			grid.confirmHex();
		} else if (typeof hex.onConfirmFn === 'function') {
			hex.onConfirmFn(hex);
		}
		return true;
	}

	private getCreaturePositionKey(creature: Creature | undefined) {
		if (!creature) {
			return '';
		}
		const hexes = creature.hexagons?.length
			? creature.hexagons
					.map((hex) => `${hex.x}:${hex.y}`)
					.sort()
					.join('|')
			: `${creature.x}:${creature.y}`;
		return `${creature.id}:${creature.x}:${creature.y}:${hexes}`;
	}

	private hasCreatureMovedAtLeastOneHex(creature: Creature) {
		if (!this.movementStartPosition) {
			return false;
		}
		return this.getCreaturePositionKey(creature) !== this.movementStartPosition;
	}

	private hasAnyUsableGeneralAbility() {
		if (this.mode !== 'general') {
			return false;
		}
		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (this.isAbilityUsable(abilityIndex)) {
				return true;
			}
		}
		return false;
	}

	private canMoveCreature(creature: Creature | undefined) {
		if (!creature) {
			return false;
		}
		if (creature.dead || creature.stats?.moveable === false) {
			this.movementViable = false;
			this.movementViabilityKey = '';
			return false;
		}
		const remainingMove =
			typeof creature.remainingMove === 'number'
				? creature.remainingMove
				: creature.stats?.movement ?? 0;
		if (remainingMove <= 0) {
			this.movementViabilityKey = [
				creature.id,
				creature.x,
				creature.y,
				creature.size,
				remainingMove,
			].join(':');
			this.movementViable = false;
			return false;
		}

		const key = [creature.id, creature.x, creature.y, creature.size, remainingMove].join(':');
		if (key === this.movementViabilityKey) {
			return this.movementViable;
		}
		this.movementViabilityKey = key;

		this.movementViable = this.getMovementCandidates(false).length > 0;
		return this.movementViable;
	}

	private isAbilityUsable(abilityIndex: number) {
		if (!Number.isInteger(abilityIndex) || abilityIndex <= 0 || abilityIndex > 3) {
			return false;
		}
		const creature = this.game.activeCreature;
		const ability = creature?.abilities?.[abilityIndex];
		if (ability?.used) {
			return false;
		}
		if (!this.canAffordAbility(ability)) {
			return false;
		}

		const abilityElement = document.querySelector<HTMLElement>(
			`.ability[ability="${abilityIndex}"]`,
		);
		if (abilityElement) {
			const style = window.getComputedStyle(abilityElement);
			const visibleAndEnabled =
				style.display !== 'none' &&
				style.visibility !== 'hidden' &&
				!abilityElement.classList.contains('hidden') &&
				!abilityElement.classList.contains('noclick') &&
				!abilityElement.classList.contains('disabled');
			if (!visibleAndEnabled) {
				return false;
			}
		} else {
			if (typeof ability?.require === 'function') {
				try {
					if (!ability.require()) {
						return false;
					}
				} catch {
					return false;
				}
			} else if (typeof this.ui.isAbilityBlocked === 'function') {
				try {
					if (this.ui.isAbilityBlocked(abilityIndex)) {
						return false;
					}
				} catch {
					return false;
				}
			}
		}

		if (this.isFroggerJumpAbility(ability) && !this.canGuideFroggerJump(ability)) {
			return false;
		}
		return Boolean(ability);
	}

	private canAffordAbility(ability: Creature['abilities'][number] | undefined) {
		if (!ability || !this.game.activeCreature) {
			return false;
		}
		const resourceCosts = [ability.costs, ability.requirements] as Array<
			| {
					energy?: number;
					health?: number;
					endurance?: number;
					plasma?: number;
			  }
			| undefined
		>;
		const creature = this.game.activeCreature;
		const numericCost = (key: 'energy' | 'health' | 'endurance' | 'plasma') =>
			Math.max(
				0,
				...resourceCosts.map((cost) =>
					typeof cost?.[key] === 'number' ? (cost[key] as number) : 0,
				),
			);
		const energyCost = numericCost('energy');
		const requiredEnergy = energyCost + (creature.stats?.reqEnergy ?? 0);
		if (requiredEnergy > 0 && creature.energy < requiredEnergy) {
			return false;
		}
		const healthCost = numericCost('health');
		if (healthCost > 0 && creature.health < healthCost) {
			return false;
		}
		const enduranceCost = numericCost('endurance');
		if (enduranceCost > 0 && creature.endurance < enduranceCost) {
			return false;
		}
		const plasmaCost = numericCost('plasma');
		if (plasmaCost > 0 && creature.player?.plasma < plasmaCost) {
			return false;
		}
		return true;
	}

	private getUsableAbilityIndex() {
		for (let abilityIndex = 1; abilityIndex <= 3; abilityIndex++) {
			if (this.isAbilityUsable(abilityIndex)) {
				return abilityIndex;
			}
		}
		return null;
	}

	private isMovementAbilityIndex(abilityIndex: number) {
		const ability = this.game.activeCreature?.abilities?.[abilityIndex];
		return Boolean(ability?.isMovementAbility);
	}

	private isFroggerJumpAbility(ability: Creature['abilities'][number] | undefined) {
		if (!ability) {
			return false;
		}
		if (typeof ability.title === 'string' && ability.title === 'Frogger Jump') {
			return true;
		}
		return (
			this.game.activeCreature?.type === 'G3' &&
			this.isMovementAbilityIndex(this.game.activeCreature.abilities.indexOf(ability))
		);
	}

	private canGuideFroggerJump(ability: Creature['abilities'][number] | undefined) {
		if (!ability) {
			return false;
		}
		const getHexRange = (
			ability as
				| {
						_getHexRange?: (stopOnCreature: boolean) => Hex[];
				  }
				| undefined
		)?._getHexRange;
		if (typeof getHexRange !== 'function') {
			return true;
		}
		try {
			return getHexRange
				.call(ability, this.froggerJumpStopsOnCreature(ability))
				.some(
					(hex) =>
						hex &&
						Number.isFinite(hex.x) &&
						Number.isFinite(hex.y) &&
						Number.isFinite(hex.displayPos?.x) &&
						Number.isFinite(hex.displayPos?.y),
				);
		} catch {
			return false;
		}
	}

	private froggerJumpStopsOnCreature(ability: Creature['abilities'][number]) {
		const upgraded = typeof ability.isUpgraded === 'function' ? ability.isUpgraded() : true;
		const movementAbility = ability as Creature['abilities'][number] & {
			_isSecondLowJump?: () => boolean;
		};
		const isSecondLowJump =
			typeof movementAbility._isSecondLowJump === 'function' && movementAbility._isSecondLowJump();
		return !upgraded || isSecondLowJump;
	}

	private isFroggerJumpStep(step: TutorialStep) {
		if (!this.active || this.mode !== 'general' || step.kind !== 'ability') {
			return false;
		}
		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex() ?? -1;
		const ability =
			abilityIndex >= 0 ? this.game.activeCreature?.abilities?.[abilityIndex] : undefined;
		return this.isFroggerJumpAbility(ability);
	}

	private getFroggerJumpTargetHex(): Hex | null {
		if (!this.active || this.mode !== 'general') {
			return null;
		}
		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex() ?? -1;
		const ability =
			abilityIndex >= 0 ? this.game.activeCreature?.abilities?.[abilityIndex] : undefined;
		const getHexRange = (
			ability as
				| {
						_getHexRange?: (stopOnCreature: boolean) => Hex[];
				  }
				| undefined
		)?._getHexRange;
		if (typeof getHexRange !== 'function') {
			return null;
		}
		let candidates: Hex[] = [];
		try {
			candidates = getHexRange.call(ability, this.froggerJumpStopsOnCreature(ability));
		} catch {
			candidates = [];
		}
		const visibleCandidates = candidates.filter(
			(hex) =>
				hex &&
				Number.isFinite(hex.x) &&
				Number.isFinite(hex.y) &&
				Number.isFinite(hex.displayPos?.x) &&
				Number.isFinite(hex.displayPos?.y),
		);
		if (visibleCandidates.length === 0) {
			return null;
		}
		const origin = this.game.activeCreature?.hexagons?.[0];
		if (!origin) {
			return visibleCandidates[0];
		}
		const facingRight = !this.game.activeCreature?.player?.flipped;
		return visibleCandidates.reduce<Hex | null>((front, candidate) => {
			if (!front) {
				return candidate;
			}
			const candidateDistance = this.hexDistance(origin, candidate);
			const frontDistance = this.hexDistance(origin, front);
			const candidateFrontProgress =
				(candidate.displayPos.x - origin.displayPos.x) * (facingRight ? 1 : -1);
			const frontProgress = (front.displayPos.x - origin.displayPos.x) * (facingRight ? 1 : -1);
			return candidateDistance > frontDistance ||
				(candidateDistance === frontDistance && candidateFrontProgress > frontProgress)
				? candidate
				: front;
		}, null);
	}

	private hasViableAbilityTarget() {
		const lastQuery = this.game.grid?.lastQueryOpt as
			| { hexes?: Hex[]; choices?: Hex[][] }
			| undefined;
		const candidates = Array.isArray(lastQuery?.hexes)
			? lastQuery.hexes
			: Array.isArray(lastQuery?.choices)
			? lastQuery.choices.flat()
			: [];
		return (
			this.mode === 'general' &&
			this.ui.selectedAbility >= 1 &&
			candidates.some(
				(hex) =>
					hex &&
					Number.isFinite(hex.x) &&
					Number.isFinite(hex.y) &&
					Number.isFinite(hex.displayPos?.x) &&
					Number.isFinite(hex.displayPos?.y),
			)
		);
	}

	private hasViableAbilityTargetHex(hex: Hex) {
		const lastQuery = this.game.grid?.lastQueryOpt as
			| { hexes?: Hex[]; choices?: Hex[][] }
			| undefined;
		const candidates = Array.isArray(lastQuery?.hexes)
			? lastQuery.hexes
			: Array.isArray(lastQuery?.choices)
			? lastQuery.choices.flat()
			: [];
		return candidates.some((candidate) => candidate.x === hex.x && candidate.y === hex.y);
	}

	private hasSelectedUnit() {
		return this.ui.selectedCreature !== '' && this.ui.selectedCreature !== '--';
	}

	private getUsedCreatureTypes(): Set<CreatureType> {
		const usedTypes = new Set<CreatureType>();
		this.game.players?.forEach((player) => {
			player.creatures?.forEach((creature) => {
				if (creature?.type) {
					usedTypes.add(creature.type);
				}
			});
		});
		this.game.creatures?.forEach((creature) => {
			if (creature?.type) {
				usedTypes.add(creature.type);
			}
		});
		return usedTypes;
	}

	private getAvailableUnitTarget() {
		const findVisible = (selector: string) =>
			[...document.querySelectorAll<HTMLElement>(selector)].find((element) => {
				const rect = element.getBoundingClientRect();
				const style = window.getComputedStyle(element);
				return (
					rect.width > 0 &&
					rect.height > 0 &&
					style.display !== 'none' &&
					style.visibility !== 'hidden'
				);
			}) ?? null;

		if (this.suggestedUnitForStep) {
			const stableTarget =
				findVisible(
					`#creatureraster .vignette[creature="${this.suggestedUnitForStep}"]:not(.locked):not(.notsummonable):not(.queued):not(.dead)`,
				) ??
				findVisible(
					`#compact-realm-dial .compact-unit[data-type="${this.suggestedUnitForStep}"]:not(.unavailable)`,
				);
			if (stableTarget) {
				return stableTarget;
			}
		}

		const activeCreaturePlayer = this.game.activeCreature?.player;
		const activePlayer = activeCreaturePlayer?.availableCreatures
			? activeCreaturePlayer
			: this.game.players[this.playerId] ?? activeCreaturePlayer ?? undefined;
		if (activePlayer?.availableCreatures) {
			const excludedTypes = this.getUsedCreatureTypes();
			if (this.game.lastSummonedType) {
				excludedTypes.add(this.game.lastSummonedType);
			}
			if (this.ui.selectedCreature !== '--') {
				excludedTypes.add(this.ui.selectedCreature as CreatureType);
			}
			this.suggestedCreatureTypes.forEach((type) => excludedTypes.add(type));

			const candidates = getSummonCandidates(this.game, activePlayer.availableCreatures, {
				excludeTypes: excludedTypes,
				requireAffordable: true,
				plasma: activePlayer.plasma,
			});
			const prioritizedCandidates = candidates.includes('L2' as CreatureType)
				? ['L2' as CreatureType, ...candidates.filter((type) => type !== ('L2' as CreatureType))]
				: candidates;
			for (const type of prioritizedCandidates) {
				const target =
					findVisible(
						`#creatureraster .vignette[creature="${type}"]:not(.locked):not(.notsummonable):not(.queued):not(.dead)`,
					) ??
					findVisible(`#compact-realm-dial .compact-unit[data-type="${type}"]:not(.unavailable)`);
				if (target) {
					this.suggestedCreatureTypes.add(type);
					this.suggestedUnitForStep = type;
					return target;
				}
			}
		}

		const fallback =
			[
				...document.querySelectorAll<HTMLElement>(
					'#creatureraster .vignette[creature]:not(.locked):not(.notsummonable):not(.queued):not(.dead)',
				),
				...document.querySelectorAll<HTMLElement>(
					'#compact-realm-dial .compact-unit:not(.unavailable)',
				),
			].find((element) => {
				const rect = element.getBoundingClientRect();
				const style = window.getComputedStyle(element);
				const usedTypes = this.getUsedCreatureTypes();
				const type = element.getAttribute('creature') ?? element.dataset.type;
				return (
					rect.width > 0 &&
					rect.height > 0 &&
					style.display !== 'none' &&
					style.visibility !== 'hidden' &&
					(!type ||
						(!this.suggestedCreatureTypes.has(type as CreatureType) &&
							!usedTypes.has(type as CreatureType) &&
							type !== this.game.lastSummonedType &&
							type !== this.ui.selectedCreature))
				);
			}) ?? null;
		if (fallback) {
			const type = fallback.getAttribute('creature') ?? fallback.dataset.type;
			if (type) {
				this.suggestedCreatureTypes.add(type as CreatureType);
				this.suggestedUnitForStep = type as CreatureType;
			}
		}
		return fallback;
	}

	private isVisibleElement(element: HTMLElement | null) {
		if (!element) {
			return false;
		}
		const rect = element.getBoundingClientRect();
		const style = window.getComputedStyle(element);
		return (
			rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'
		);
	}

	private getUnitConfirmationTarget() {
		const cardA = document.querySelector<HTMLElement>('#card .sideA');
		if (this.tutorialDifficulty >= 2 && this.isVisibleElement(cardA)) {
			return cardA;
		}
		const materializeButton = document.querySelector<HTMLElement>('#materialize_button');
		if (this.isVisibleElement(materializeButton)) {
			return materializeButton;
		}
		return this.isVisibleElement(cardA) ? cardA : null;
	}

	private getUsableAbilityTarget() {
		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex();
		if (abilityIndex === null) {
			return null;
		}
		return document.querySelector<HTMLElement>(`.ability[ability="${abilityIndex}"]`);
	}

	private hexDistance(from: Hex, to: Hex) {
		const fromQ = from.x - Math.floor((from.y + 1) / 2);
		const toQ = to.x - Math.floor((to.y + 1) / 2);
		const fromS = -fromQ - from.y;
		const toS = -toQ - to.y;
		return Math.max(Math.abs(fromQ - toQ), Math.abs(from.y - to.y), Math.abs(fromS - toS));
	}

	private getMovementCandidates(diagonalOnly = false): Hex[] {
		const creature = this.game.activeCreature;
		if (!creature || creature.dead || creature.stats?.moveable === false) {
			this.movementHoverCandidatesKey = '';
			this.movementHoverCandidates = [];
			return [];
		}
		const remainingMove =
			typeof creature.remainingMove === 'number'
				? creature.remainingMove
				: creature.stats?.movement ?? 0;
		if (remainingMove <= 0) {
			this.movementHoverCandidatesKey = '';
			this.movementHoverCandidates = [];
			this.movementHoverCandidateKeys.clear();
			return [];
		}
		const candidatesKey = this.getMovementCandidatesKey(diagonalOnly);
		if (candidatesKey === this.movementHoverCandidatesKey) {
			return this.movementHoverCandidates;
		}
		const grid = (this.game.grid ?? {}) as unknown as {
			getMovementRange?: (
				x: number,
				y: number,
				distance: number,
				size: number,
				id: number,
			) => Hex[];
			getFlyingRange?: (x: number, y: number, distance: number, size: number, id: number) => Hex[];
			allhexes?: Hex[];
			hexes?: Hex[][];
		};
		const activeQuery = this.game.grid?.lastQueryOpt as
			| {
					targeting?: boolean;
					id?: number;
					hexes?: Hex[];
					args?: { creature?: Creature };
			  }
			| undefined;
		const currentMovementQueryHexes =
			activeQuery?.targeting === false &&
			activeQuery.id === creature.id &&
			activeQuery.args?.creature?.id === creature.id &&
			Array.isArray(activeQuery.hexes)
				? activeQuery.hexes
				: null;
		if (currentMovementQueryHexes) {
			const filtered = currentMovementQueryHexes.filter(
				(hex) =>
					hex &&
					Number.isFinite(hex.displayPos?.x) &&
					Number.isFinite(hex.displayPos?.y) &&
					(!diagonalOnly ||
						!creature.hexagons?.[0]?.displayPos ||
						(Math.abs(hex.displayPos.x - creature.hexagons[0].displayPos.x) > 1 &&
							Math.abs(hex.displayPos.y - creature.hexagons[0].displayPos.y) > 1)),
			);
			this.movementHoverCandidatesKey = candidatesKey;
			this.movementHoverCandidates = filtered;
			this.replaceMovementCandidateKeys(filtered);
			return filtered;
		}

		const allHexes = Array.isArray(grid.allhexes)
			? grid.allhexes
			: Array.isArray(grid.hexes)
			? grid.hexes.flat()
			: [];
		const previousReachable = new Map<Hex, boolean>();
		allHexes.forEach((hex) => previousReachable.set(hex, Boolean(hex.reachable)));
		this.beginResolvingMovementRange();
		try {
			const candidates =
				typeof creature.movementType === 'function' && creature.movementType() === 'flying'
					? grid.getFlyingRange?.(
							creature.x,
							creature.y,
							remainingMove,
							creature.size,
							creature.id,
					  ) ?? []
					: grid.getMovementRange?.(
							creature.x,
							creature.y,
							remainingMove,
							creature.size,
							creature.id,
					  ) ?? [];
			const filtered = candidates.filter(
				(hex) =>
					hex &&
					(this.tutorialDifficulty >= 2 || hex.reachable !== false) &&
					Number.isFinite(hex.displayPos?.x) &&
					Number.isFinite(hex.displayPos?.y) &&
					(!diagonalOnly ||
						!creature.hexagons?.[0]?.displayPos ||
						(Math.abs(hex.displayPos.x - creature.hexagons[0].displayPos.x) > 1 &&
							Math.abs(hex.displayPos.y - creature.hexagons[0].displayPos.y) > 1)),
			);
			this.movementHoverCandidatesKey = candidatesKey;
			this.movementHoverCandidates = filtered;
			this.replaceMovementCandidateKeys(filtered);
			allHexes.forEach((hex) => {
				if (previousReachable.get(hex)) {
					if (typeof hex.setReachable === 'function') {
						hex.setReachable();
					}
				} else {
					if (typeof hex.unsetReachable === 'function') {
						hex.unsetReachable();
					}
				}
			});
			this.endResolvingMovementRange();
			return filtered;
		} catch {
			this.movementHoverCandidatesKey = candidatesKey;
			this.movementHoverCandidates = [];
			this.movementHoverCandidateKeys.clear();
			allHexes.forEach((hex) => {
				if (previousReachable.get(hex)) {
					if (typeof hex.setReachable === 'function') {
						hex.setReachable();
					}
				} else {
					if (typeof hex.unsetReachable === 'function') {
						hex.unsetReachable();
					}
				}
			});
			this.endResolvingMovementRange();
			return [];
		}
	}

	private getMovementCandidatesKey(diagonalOnly = false) {
		const creature = this.game.activeCreature;
		if (!creature) {
			return '';
		}
		const remainingMove =
			typeof creature.remainingMove === 'number'
				? creature.remainingMove
				: creature.stats?.movement ?? 0;
		if (remainingMove <= 0) {
			return '';
		}
		return [
			creature.id,
			creature.x,
			creature.y,
			creature.size,
			remainingMove,
			diagonalOnly ? 'diagonal' : 'all',
		].join(':');
	}

	private replaceMovementCandidateKeys(candidates: Hex[]) {
		this.movementHoverCandidateKeys.clear();
		candidates.forEach((hex) => this.movementHoverCandidateKeys.add(`${hex.x}:${hex.y}`));
	}

	private isMovementCandidate(hex: Hex, diagonalOnly = false) {
		const key = this.getMovementCandidatesKey(diagonalOnly);
		if (!key) {
			return false;
		}
		if (key !== this.movementHoverCandidatesKey) {
			this.getMovementCandidates(diagonalOnly);
		}
		return (
			key === this.movementHoverCandidatesKey &&
			this.movementHoverCandidateKeys.has(`${hex.x}:${hex.y}`)
		);
	}

	private getTutorialHex(step: TutorialStep): Hex | null {
		if (step.kind === 'ability' && this.isFroggerJumpStep(step)) {
			return this.getFroggerJumpTargetHex();
		}
		const creature = this.game.activeCreature;
		const enemyKey = this.getEnemyCreatures()
			.map(
				(enemy) =>
					`${enemy.id}:${enemy.x}:${enemy.y}:${
						typeof enemy.health === 'number' ? enemy.health : 0
					}`,
			)
			.join('|');
		const candidatesKey =
			step.kind === 'move' || step.kind === 'parallel'
				? `move:${creature?.id ?? 0}:${creature?.x ?? 0}:${creature?.y ?? 0}:${
						creature?.remainingMove ?? 0
				  }:${step.text}:${enemyKey}`
				: `${step.kind}:${step.text}:${
						this.game.grid?.lastQueryOpt?.hexes?.map((hex) => `${hex.x}:${hex.y}`).join('|') ?? ''
				  }:${enemyKey}:${step.kind === 'target' ? this.targetHistory.join('|') : ''}:${
						step.kind === 'target' ? this.activeGeneralAbilityIndex ?? -1 : -1
				  }`;
		if (this.tutorialHexCacheKey === candidatesKey) {
			return this.tutorialHexCache;
		}
		this.tutorialHexCacheKey = candidatesKey;
		this.tutorialHexCache =
			step.kind === 'move' || step.kind === 'parallel'
				? this.getFurthestCandidates(this.getMovementCandidates(false))
				: this.getFurthestQueryHex(
						step.hexTarget === 'diagonal',
						step.kind === 'target',
						step.kind === 'place',
				  );
		return this.tutorialHexCache;
	}

	private getFurthestCandidates(candidates: Hex[]): Hex | null {
		const origin = this.game.activeCreature?.hexagons?.[0];
		if (!origin || candidates.length === 0) {
			return null;
		}
		const inlineEnemyHex = this.getPreferredInlineEnemyHex(candidates);
		if (inlineEnemyHex) {
			return inlineEnemyHex;
		}
		let minX = Infinity;
		let maxX = -Infinity;
		if (Array.isArray(this.game.grid?.hexes)) {
			this.game.grid.hexes.forEach((row) =>
				row.forEach((hex) => {
					if (Number.isFinite(hex?.displayPos?.x)) {
						minX = Math.min(minX, hex.displayPos.x);
						maxX = Math.max(maxX, hex.displayPos.x);
					}
				}),
			);
		}
		const centerX =
			Number.isFinite(minX) && Number.isFinite(maxX)
				? (minX + maxX) / 2
				: origin.displayPos?.x ?? 0;
		const towardCenter = centerX >= (origin.displayPos?.x ?? 0) ? 1 : -1;
		return candidates.reduce<Hex | null>((farthest, hex) => {
			if (!farthest) return hex;
			const distance = this.hexDistance(origin, hex);
			const farthestDistance = this.hexDistance(origin, farthest);
			const progress = (hex.displayPos.x - (origin.displayPos?.x ?? 0)) * towardCenter;
			const farthestProgress = (farthest.displayPos.x - (origin.displayPos?.x ?? 0)) * towardCenter;
			return distance > farthestDistance ||
				(distance === farthestDistance && progress > farthestProgress)
				? hex
				: farthest;
		}, null);
	}

	private isOnSameAxis(ax: number, ay: number, bx: number, by: number): boolean {
		const dx = Math.abs(bx - ax);
		const dy = Math.abs(by - ay);
		if (dy === 0) {
			return true;
		}
		return Math.floor(dy / 2) === dx;
	}

	private getEnemyCreatures(): Creature[] {
		const activeCreature = this.game.activeCreature;
		if (!activeCreature || !Array.isArray(this.game.creatures)) {
			return [];
		}
		return this.game.creatures.filter(
			(creature): creature is Creature =>
				Boolean(creature) &&
				!creature.dead &&
				!creature.temp &&
				!this.isCurrentCreature(creature) &&
				typeof activeCreature.team === 'number' &&
				typeof creature.team === 'number' &&
				activeCreature.team % 2 !== creature.team % 2,
		);
	}

	private getPreferredInlineEnemyHex(candidates: Hex[]): Hex | null {
		if (!Array.isArray(candidates) || candidates.length === 0) {
			return null;
		}
		const enemies = this.getEnemyCreatures();
		if (enemies.length === 0) {
			return null;
		}

		let preferred: Hex | null = null;
		let preferredAxisRank = 0;
		let preferredDistance = Number.POSITIVE_INFINITY;

		for (const candidate of candidates) {
			if (!candidate || !Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) {
				continue;
			}
			for (const enemy of enemies) {
				const enemyPositions = enemy.hexagons?.length
					? enemy.hexagons
					: [{ x: enemy.x, y: enemy.y }];
				for (const enemyPosition of enemyPositions) {
					if (
						!enemyPosition ||
						!Number.isFinite(enemyPosition.x) ||
						!Number.isFinite(enemyPosition.y) ||
						!this.isOnSameAxis(candidate.x, candidate.y, enemyPosition.x, enemyPosition.y)
					) {
						continue;
					}
					const axisRank = candidate.y === enemyPosition.y ? 2 : 1;
					const distance = this.hexDistance(candidate, enemyPosition as Hex);
					if (
						axisRank > preferredAxisRank ||
						(axisRank === preferredAxisRank && distance < preferredDistance)
					) {
						preferred = candidate;
						preferredAxisRank = axisRank;
						preferredDistance = distance;
					}
				}
			}
		}

		return preferred;
	}

	private getPreferredEnemyAdjacentHex(candidates: Hex[]): Hex | null {
		if (!Array.isArray(candidates) || candidates.length === 0) {
			return null;
		}
		const origin = this.game.activeCreature?.hexagons?.[0];
		let preferred: Hex | null = null;
		let preferredEnemyDistance = Number.POSITIVE_INFINITY;
		let preferredCandidateDistance = Number.POSITIVE_INFINITY;
		const enemies = this.getEnemyCreatures();

		for (const candidate of candidates) {
			if (!candidate || !Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) {
				continue;
			}
			for (const enemy of enemies) {
				const enemyPositions = enemy.hexagons?.length
					? enemy.hexagons
					: [{ x: enemy.x, y: enemy.y }];
				for (const enemyPosition of enemyPositions) {
					if (
						!enemyPosition ||
						!Number.isFinite(enemyPosition.x) ||
						!Number.isFinite(enemyPosition.y)
					) {
						continue;
					}
					const candidateDistance = origin
						? this.hexDistance(candidate, origin)
						: Number.POSITIVE_INFINITY;
					const candidateEnemyDistance = this.hexDistance(candidate, enemyPosition as Hex);
					if (
						candidateEnemyDistance < preferredEnemyDistance ||
						(candidateEnemyDistance === preferredEnemyDistance &&
							candidateDistance < preferredCandidateDistance)
					) {
						preferred = candidate;
						preferredEnemyDistance = candidateEnemyDistance;
						preferredCandidateDistance = candidateDistance;
					}
				}
			}
		}
		return preferred;
	}

	private getCreatureOccupyingHex(hex: Hex): Creature | null {
		const occupant = (hex as Hex & { creature?: Creature }).creature;
		if (!occupant || occupant.dead || occupant.temp) {
			return null;
		}
		const activeCreature = this.game.activeCreature;
		if (
			typeof activeCreature?.team !== 'number' ||
			typeof occupant.team !== 'number' ||
			activeCreature.team === occupant.team
		) {
			return null;
		}
		return occupant;
	}

	private getEstimatedAbilityDamage(): number {
		const creature = this.game.activeCreature;
		const selectedAbility = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex();
		const ability = selectedAbility !== null ? creature?.abilities?.[selectedAbility] : undefined;
		const damages = ability?.damages;
		if (!damages || typeof damages !== 'object') {
			return 0;
		}
		return Object.entries(damages).reduce((total, [key, value]) => {
			if (key === 'special' || typeof value !== 'number' || !Number.isFinite(value)) {
				return total;
			}
			return total + value;
		}, 0);
	}

	private getSwordSlitterFirstHex(creature: Creature, candidates: Hex[]): Hex | null {
		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex();
		const ability =
			abilityIndex !== null ? this.game.activeCreature?.abilities?.[abilityIndex] : undefined;
		const title =
			typeof ability?.title === 'string'
				? ability.title
				: typeof (ability as { title?: unknown } | undefined)?.title === 'string'
				? (ability as { title: string }).title
				: '';
		const isBountyHunterType =
			abilityIndex === 2 &&
			typeof this.game.activeCreature?.type === 'string' &&
			this.game.activeCreature.type.toUpperCase() === 'A2';
		if (!title.toLowerCase().includes('sword slitter') && !isBountyHunterType) {
			return null;
		}
		const firstHex = creature.hexagons?.[0];
		if (!firstHex) {
			return null;
		}
		return (
			candidates.find((candidate) => candidate.x === firstHex.x && candidate.y === firstHex.y) ??
			null
		);
	}

	private isBountyHunterTargetingCreature(): boolean {
		if (this.game.activeCreature?.type?.toUpperCase() === 'A2') {
			return true;
		}
		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex();
		const ability =
			abilityIndex !== null ? this.game.activeCreature?.abilities?.[abilityIndex] : undefined;
		const title = typeof ability?.title === 'string' ? ability.title.toLowerCase() : '';
		return (
			title.includes('sword slitter') ||
			title.includes('pistol shot') ||
			title.includes('rifle assassin')
		);
	}

	private getPreferredEnemyTargetHex(candidates: Hex[]): Hex | null {
		if (!Array.isArray(candidates) || candidates.length === 0) {
			return null;
		}
		const origin = this.game.activeCreature?.hexagons?.[0];
		const estimatedDamage = this.getEstimatedAbilityDamage();
		const targetCandidates: Array<{ creature: Creature; hex: Hex }> = [];
		const seen = new Set<number>();
		const enemies = this.getEnemyCreatures();

		for (const candidate of candidates) {
			if (!candidate) {
				continue;
			}
			let occupant = this.getCreatureOccupyingHex(candidate);
			if (!occupant) {
				occupant =
					enemies.find((enemy) =>
						(enemy.hexagons?.length ? enemy.hexagons : [{ x: enemy.x, y: enemy.y }]).some(
							(position) => position.x === candidate.x && position.y === candidate.y,
						),
					) ?? null;
			}
			if (!occupant || seen.has(occupant.id)) {
				continue;
			}
			seen.add(occupant.id);
			targetCandidates.push({ creature: occupant, hex: candidate });
		}

		if (targetCandidates.length === 0) {
			return null;
		}

		const abilityIndex = this.activeGeneralAbilityIndex ?? this.getUsableAbilityIndex() ?? -1;
		const isBountyHunter = this.isBountyHunterTargetingCreature();
		if (!isBountyHunter) {
			const lockedTargetId =
				abilityIndex >= 0 ? this.preferredTargetByAbility.get(abilityIndex) : undefined;
			if (lockedTargetId !== undefined) {
				const locked = targetCandidates.find(
					(targetCandidate) => targetCandidate.creature.id === lockedTargetId,
				);
				if (locked) {
					return this.getSwordSlitterFirstHex(locked.creature, candidates) ?? locked.hex;
				}
			}
		}

		const ranked = [...targetCandidates].sort((a, b) => {
			const aHealth = typeof a.creature.health === 'number' ? a.creature.health : 0;
			const bHealth = typeof b.creature.health === 'number' ? b.creature.health : 0;
			const aMaxHealth =
				typeof a.creature.stats?.health === 'number'
					? a.creature.stats.health
					: typeof a.creature.baseStats?.health === 'number'
					? a.creature.baseStats.health
					: aHealth;
			const bMaxHealth =
				typeof b.creature.stats?.health === 'number'
					? b.creature.stats.health
					: typeof b.creature.baseStats?.health === 'number'
					? b.creature.baseStats.health
					: bHealth;
			const aLethal = estimatedDamage > 0 && aHealth - estimatedDamage <= 0;
			const bLethal = estimatedDamage > 0 && bHealth - estimatedDamage <= 0;
			if (aLethal !== bLethal) {
				return aLethal ? 1 : -1;
			}
			if (!isBountyHunter) {
				const aRecent = this.targetHistory.includes(a.creature.id);
				const bRecent = this.targetHistory.includes(b.creature.id);
				if (aRecent !== bRecent) {
					return aRecent ? 1 : -1;
				}
			}
			const aRatio = aMaxHealth > 0 ? aHealth / aMaxHealth : 0;
			const bRatio = bMaxHealth > 0 ? bHealth / bMaxHealth : 0;
			if (aRatio !== bRatio) {
				return bRatio - aRatio;
			}
			if (aHealth !== bHealth) {
				return bHealth - aHealth;
			}
			if (origin) {
				const aDistance = this.hexDistance(a.hex, origin);
				const bDistance = this.hexDistance(b.hex, origin);
				if (aDistance !== bDistance) {
					return bDistance - aDistance;
				}
			}
			return a.creature.id - b.creature.id;
		});

		const chosen = ranked[0];
		if (!chosen) {
			return null;
		}
		if (!isBountyHunter && abilityIndex >= 0) {
			this.preferredTargetByAbility.set(abilityIndex, chosen.creature.id);
		}
		if (!isBountyHunter && !this.targetHistory.includes(chosen.creature.id)) {
			this.targetHistory.push(chosen.creature.id);
			if (this.targetHistory.length > 8) {
				this.targetHistory.shift();
			}
		}
		return this.getSwordSlitterFirstHex(chosen.creature, candidates) ?? chosen.hex;
	}

	private getFurthestQueryHex(
		diagonalOnly = false,
		preferEnemyTarget = false,
		preferClosePlacement = false,
	): Hex | null {
		const origin = this.game.activeCreature?.hexagons?.[0];
		const candidates = this.game.grid?.lastQueryOpt?.hexes as Hex[] | undefined;
		if (!origin || !Array.isArray(candidates) || candidates.length === 0) {
			return null;
		}

		const available = candidates.filter(
			(hex) =>
				hex &&
				hex !== origin &&
				Number.isFinite(hex.displayPos?.x) &&
				Number.isFinite(hex.displayPos?.y),
		);
		const originDisplayX = Number.isFinite(origin.displayPos?.x) ? origin.displayPos.x : 0;
		const originDisplayY = Number.isFinite(origin.displayPos?.y) ? origin.displayPos.y : 0;
		const diagonal = available.filter(
			(hex) =>
				Math.abs(hex.displayPos.x - originDisplayX) > 1 &&
				Math.abs(hex.displayPos.y - originDisplayY) > 1,
		);
		const targets = diagonalOnly && diagonal.length > 0 ? diagonal : available;
		if (targets.length === 0) {
			return null;
		}
		if (preferClosePlacement) {
			const adjacentEnemyHex = this.getPreferredEnemyAdjacentHex(targets);
			if (adjacentEnemyHex) {
				return adjacentEnemyHex;
			}
		}
		if (preferEnemyTarget) {
			const preferredEnemyTarget = this.getPreferredEnemyTargetHex(targets);
			if (preferredEnemyTarget) {
				return preferredEnemyTarget;
			}
		}
		const inlineEnemyHex = this.getPreferredInlineEnemyHex(targets);
		if (inlineEnemyHex) {
			return inlineEnemyHex;
		}

		let minX = Infinity;
		let maxX = -Infinity;
		if (Array.isArray(this.game.grid?.hexes)) {
			this.game.grid.hexes.forEach((row) =>
				row.forEach((hex) => {
					if (Number.isFinite(hex?.displayPos?.x)) {
						minX = Math.min(minX, hex.displayPos.x);
						maxX = Math.max(maxX, hex.displayPos.x);
					}
				}),
			);
		}
		const centerX =
			Number.isFinite(minX) && Number.isFinite(maxX) ? (minX + maxX) / 2 : originDisplayX;
		const towardCenter = centerX >= originDisplayX ? 1 : -1;

		return targets.reduce<Hex | null>((farthest, hex) => {
			if (!farthest) {
				return hex;
			}
			const distance = this.hexDistance(origin, hex);
			const farthestDistance = this.hexDistance(origin, farthest);
			const progress = (hex.displayPos.x - originDisplayX) * towardCenter;
			const farthestProgress = (farthest.displayPos.x - originDisplayX) * towardCenter;
			return distance > farthestDistance ||
				(distance === farthestDistance && progress > farthestProgress)
				? hex
				: farthest;
		}, null);
	}

	private getCanvasMetrics(): TutorialCanvasMetrics | null {
		if (!this.combatCanvas?.isConnected) {
			this.combatCanvas = document.querySelector<HTMLCanvasElement>('#combatwrapper canvas');
		}
		const canvas = this.combatCanvas;
		if (!canvas || canvas.width === 0 || canvas.height === 0) {
			return null;
		}
		const canvasRect = canvas.getBoundingClientRect();
		return {
			left: canvasRect.left,
			top: canvasRect.top,
			scaleX: canvasRect.width / canvas.width,
			scaleY: canvasRect.height / canvas.height,
		};
	}

	private gameBoundsToClientRect(
		bounds: {
			x: number;
			y: number;
			width: number;
			height: number;
		},
		metrics = this.getCanvasMetrics(),
	): TutorialRect | null {
		if (!metrics) {
			return null;
		}
		const left = metrics.left + bounds.x * metrics.scaleX;
		const top = metrics.top + bounds.y * metrics.scaleY;
		const width = bounds.width * metrics.scaleX;
		const height = bounds.height * metrics.scaleY;
		return {
			left,
			top,
			right: left + width,
			bottom: top + height,
			width,
			height,
		};
	}

	private hexRect(hex: Hex | null, metrics = this.getCanvasMetrics()): TutorialRect | null {
		return hex ? this.gameBoundsToClientRect(hex.hitBox.getBounds(), metrics) : null;
	}

	private getAvatarGridRect(): TutorialRect | null {
		const grid =
			document.querySelector<HTMLElement>('#creaturerasterwrapper') ??
			document.querySelector<HTMLElement>('#creatureraster') ??
			document.querySelector<HTMLElement>('#compact-realm-dial');
		if (!grid) {
			return null;
		}
		const rect = grid.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return null;
		}
		return {
			left: rect.left,
			top: rect.top,
			right: rect.right,
			bottom: rect.bottom,
			width: rect.width,
			height: rect.height,
		};
	}

	private getTutorialAreaRect(step: TutorialStep): TutorialRect | null {
		let candidates: Hex[] = [];
		if (step.kind === 'move' || step.kind === 'parallel') {
			candidates = candidates.concat(this.getMovementCandidates(false));
		}
		if (step.kind === 'place' || step.kind === 'target' || step.kind === 'parallel') {
			const lastQuery = this.game.grid?.lastQueryOpt as
				| { hexes?: Hex[]; choices?: Hex[][] }
				| undefined;
			const queryCandidates = Array.isArray(lastQuery?.hexes)
				? lastQuery.hexes
				: Array.isArray(lastQuery?.choices)
				? lastQuery.choices.flat()
				: [];
			candidates = candidates.concat(queryCandidates);
		}
		if (step.kind === 'unit') {
			return this.getAvatarGridRect();
		}
		const metrics = this.getCanvasMetrics();
		if (!metrics) {
			return null;
		}
		let left = Number.POSITIVE_INFINITY;
		let top = Number.POSITIVE_INFINITY;
		let right = Number.NEGATIVE_INFINITY;
		let bottom = Number.NEGATIVE_INFINITY;
		const seen = new Set<Hex>();
		for (const candidate of candidates) {
			if (seen.has(candidate)) {
				continue;
			}
			seen.add(candidate);
			const rect = this.hexRect(candidate, metrics);
			if (!rect) {
				continue;
			}
			left = Math.min(left, rect.left);
			top = Math.min(top, rect.top);
			right = Math.max(right, rect.right);
			bottom = Math.max(bottom, rect.bottom);
		}
		if (!Number.isFinite(left)) {
			return null;
		}
		return {
			left,
			top,
			right,
			bottom,
			width: right - left,
			height: bottom - top,
		};
	}

	private activeCreatureRect(): TutorialRect | null {
		const sprite = this.game.activeCreature?.sprite;
		return sprite ? this.gameBoundsToClientRect(sprite.getBounds()) : null;
	}

	private clearTutorialBoardHoverVisual() {
		const grid = this.game.grid as unknown as {
			lastMouseHex?: Hex;
			selectedHex?: Hex;
			allhexes?: Hex[];
		};
		grid.lastMouseHex = undefined;
		const hexes = Array.isArray(grid.allhexes) ? grid.allhexes : [];
		hexes.forEach((hex) => {
			if (hex.overlayClasses?.match(/\bhover\b/) || hex.isSpinning) {
				typeof hex.cleanOverlayVisualState === 'function' && hex.cleanOverlayVisualState('hover');
				typeof hex.stopSpinning === 'function' && hex.stopSpinning();
			}
		});
		if (grid.selectedHex) {
			typeof grid.selectedHex.cleanOverlayVisualState === 'function' &&
				grid.selectedHex.cleanOverlayVisualState('hover');
			typeof grid.selectedHex.stopSpinning === 'function' && grid.selectedHex.stopSpinning();
		}
	}

	private hideGuidance() {
		this.guidanceHidden = true;
		this.highlight.style.display = 'none';
		this.arrow.style.display = 'none';
		this.label.style.display = 'none';
		this.clearTutorialBoardHoverVisual();
	}

	private hideForAnimation() {
		this.highlight.style.display = 'none';
		this.arrow.style.display = 'none';
		this.label.style.display = 'none';
	}

	private showGuidance() {
		this.guidanceHidden = false;
		this.highlight.style.display = 'block';
		this.arrow.style.display = 'block';
		this.label.style.display = 'block';
	}

	private updateControlLabel() {
		const activePlayerId = this.game.activeCreature?.player.id ?? -1;
		const playerTutorialEnabled = this.enabledPlayerIds.has(activePlayerId);
		const label = playerTutorialEnabled ? 'Cancel tutorial' : 'Start tutorial';
		this.ui.fullscreen.button.setAttribute('aria-label', label);
		this.ui.fullscreen.button.title = label;
		document.querySelectorAll<HTMLElement>('.tutorial-entry').forEach((marker) => {
			marker.setAttribute('aria-label', label);
			marker.title = label;
			const stats = marker.querySelector<HTMLElement>('.stats');
			if (stats) {
				if (playerTutorialEnabled) {
					stats.textContent = 'Cancel';
				} else {
					const turn = Number(marker.getAttribute('turn'));
					const suffix = turn === 2 ? ' II' : turn === 3 ? ' III' : '';
					stats.textContent = `Tutorial${suffix}`;
				}
			}
		});
	}

	private getTutorialStepText(step: TutorialStep) {
		if (this.isFroggerJumpStep(step)) {
			return 'Use this ability within range.';
		}
		if (this.tutorialDifficulty < 2) {
			return step.text;
		}
		if (step.kind === 'move') {
			return this.mode === 'general'
				? 'Move unit within this area.'
				: 'Move the unit within this area.';
		}
		if (step.kind === 'place') {
			return 'Place the new unit in the area.';
		}
		if (step.kind === 'unit') {
			return 'Pick a unit from the grid or card.';
		}
		return step.text;
	}

	private renderStep() {
		if (!this.active) {
			return;
		}
		this.boardPointHit = null;
		this.syncOverlayVisibility();
		if (this.mode === 'dark-priest' && this.stepIndex === 2) {
			this.ui.showCompactCardA?.();
		}
		this.showGuidance();
		const currentSteps = this.getCurrentSteps();
		const step = currentSteps[this.stepIndex];
		this.label.textContent =
			this.mode === 'dark-priest'
				? `[${this.stepIndex + 1}/${currentSteps.length}] ${this.getTutorialStepText(step)}`
				: this.getTutorialStepText(step);
		this.positionOverlay();
	}

	private positionOverlay = () => {
		if (!this.active) {
			return;
		}
		this.syncOverlayVisibility();

		if (this.guidanceHidden) {
			this.hideGuidance();
			return;
		}

		if (this.game.freezedInput) {
			this.hideForAnimation();
			return;
		}

		const step = this.getCurrentSteps()[this.stepIndex];
		const target = step.target();
		const abilityTarget = step.kind === 'ability' ? target : step.kind === 'parallel' ? null : null;
		const tutorialHex =
			step.hexTarget || this.isFroggerJumpStep(step) ? this.getTutorialHex(step) : null;
		const relaxedArea = this.tutorialDifficulty >= 2 ? this.getTutorialAreaRect(step) : null;
		const focusRect =
			abilityTarget?.getBoundingClientRect() ??
			relaxedArea ??
			(tutorialHex ? this.hexRect(tutorialHex) : target?.getBoundingClientRect());
		const coversBoard = Boolean(
			!relaxedArea &&
				focusRect &&
				!step.hexTarget &&
				!step.forceHighlight &&
				focusRect.width >= window.innerWidth * 0.75 &&
				focusRect.height >= window.innerHeight * 0.75,
		);
		if (!focusRect) {
			this.highlight.style.display = 'none';
			this.arrow.style.display = 'none';
		} else {
			this.highlight.style.display = coversBoard ? 'none' : 'block';
			if (!coversBoard) {
				this.highlight.style.left = `${focusRect.left}px`;
				this.highlight.style.top = `${focusRect.top}px`;
				this.highlight.style.width = `${focusRect.width}px`;
				this.highlight.style.height = `${focusRect.height}px`;
			}
		}

		if (focusRect) {
			this.label.style.display = 'block';
			this.arrow.style.display = 'block';
			this.label.style.width = '';
			const labelRect = this.label.getBoundingClientRect();
			let labelWidth = labelRect.width || 280;
			let labelHeight = labelRect.height || 44;
			const arrowSize = 68;
			const clamp = (value: number, min: number, max: number) =>
				Math.max(min, Math.min(value, max));
			const insideViewport = (rect: TutorialRect) =>
				rect.left >= 8 &&
				rect.top >= 8 &&
				rect.right <= window.innerWidth - 8 &&
				rect.bottom <= window.innerHeight - 8;
			const overlaps = (a: TutorialRect, b: TutorialRect) =>
				a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

			const placeAbove = (): boolean => {
				const arrowLeft = clamp(
					focusRect.left + focusRect.width / 2 - arrowSize / 2,
					8,
					window.innerWidth - arrowSize - 8,
				);
				const arrowTop = focusRect.top - arrowSize;
				const labelLeft = clamp(
					arrowLeft + arrowSize / 2 - labelWidth / 2,
					8,
					window.innerWidth - labelWidth - 8,
				);
				const labelTop = arrowTop - labelHeight - 8;
				const labelRectCandidate: TutorialRect = {
					left: labelLeft,
					top: labelTop,
					right: labelLeft + labelWidth,
					bottom: labelTop + labelHeight,
					width: labelWidth,
					height: labelHeight,
				};
				const arrowRectCandidate: TutorialRect = {
					left: arrowLeft,
					top: arrowTop,
					right: arrowLeft + arrowSize,
					bottom: arrowTop + arrowSize,
					width: arrowSize,
					height: arrowSize,
				};
				if (
					insideViewport(labelRectCandidate) &&
					insideViewport(arrowRectCandidate) &&
					arrowRectCandidate.bottom <= focusRect.top &&
					!overlaps(labelRectCandidate, focusRect) &&
					!overlaps(arrowRectCandidate, focusRect)
				) {
					this.label.style.left = `${labelLeft}px`;
					this.label.style.top = `${labelTop}px`;
					this.arrow.style.left = `${arrowLeft}px`;
					this.arrow.style.top = `${arrowTop}px`;
					this.arrow.style.setProperty('--tutorial-arrow-angle', '0deg');
					return true;
				}
				return false;
			};

			const placeSide = (onRight: boolean): boolean => {
				const availableLane = onRight
					? window.innerWidth - focusRect.right - 16
					: focusRect.left - 16;
				if (availableLane < 196) {
					return false;
				}
				const sideLabelWidth = clamp(availableLane - arrowSize - 16, 120, 280);
				this.label.style.width = `${sideLabelWidth}px`;
				labelHeight = this.label.getBoundingClientRect().height || labelHeight;
				labelWidth = sideLabelWidth;
				const clusterHeight = Math.max(labelHeight, arrowSize);
				const labelTop = clamp(
					focusRect.top + focusRect.height / 2 - clusterHeight / 2,
					8,
					window.innerHeight - clusterHeight - 8,
				);
				const arrowTop = clamp(
					focusRect.top + focusRect.height / 2 - arrowSize / 2,
					8,
					window.innerHeight - arrowSize - 8,
				);
				let arrowLeft: number;
				let labelLeft: number;
				if (onRight) {
					arrowLeft = focusRect.right + 8;
					labelLeft = arrowLeft + arrowSize + 8;
				} else {
					labelLeft = focusRect.left - arrowSize - 8 - labelWidth - 8;
					arrowLeft = labelLeft + labelWidth + 8;
				}
				const labelRectCandidate: TutorialRect = {
					left: labelLeft,
					top: labelTop,
					right: labelLeft + labelWidth,
					bottom: labelTop + labelHeight,
					width: labelWidth,
					height: labelHeight,
				};
				const arrowRectCandidate: TutorialRect = {
					left: arrowLeft,
					top: arrowTop,
					right: arrowLeft + arrowSize,
					bottom: arrowTop + arrowSize,
					width: arrowSize,
					height: arrowSize,
				};
				if (
					insideViewport(labelRectCandidate) &&
					insideViewport(arrowRectCandidate) &&
					!overlaps(labelRectCandidate, focusRect) &&
					!overlaps(arrowRectCandidate, focusRect)
				) {
					this.label.style.left = `${labelLeft}px`;
					this.label.style.top = `${labelTop}px`;
					this.arrow.style.left = `${arrowLeft}px`;
					this.arrow.style.top = `${arrowTop}px`;
					this.arrow.style.setProperty('--tutorial-arrow-angle', onRight ? '90deg' : '-90deg');
					return true;
				}
				return false;
			};

			const placeBelow = (): boolean => {
				const arrowTop = focusRect.bottom + labelHeight + 16;
				const arrowLeft = clamp(
					focusRect.left + focusRect.width / 2 - arrowSize / 2,
					8,
					window.innerWidth - arrowSize - 8,
				);
				const labelLeft = clamp(
					arrowLeft + arrowSize / 2 - labelWidth / 2,
					8,
					window.innerWidth - labelWidth - 8,
				);
				const labelTop = arrowTop - labelHeight - 8;
				const labelRectCandidate: TutorialRect = {
					left: labelLeft,
					top: labelTop,
					right: labelLeft + labelWidth,
					bottom: labelTop + labelHeight,
					width: labelWidth,
					height: labelHeight,
				};
				const arrowRectCandidate: TutorialRect = {
					left: arrowLeft,
					top: arrowTop,
					right: arrowLeft + arrowSize,
					bottom: arrowTop + arrowSize,
					width: arrowSize,
					height: arrowSize,
				};
				if (
					insideViewport(labelRectCandidate) &&
					insideViewport(arrowRectCandidate) &&
					labelRectCandidate.bottom <= arrowTop &&
					!overlaps(labelRectCandidate, focusRect) &&
					!overlaps(arrowRectCandidate, focusRect)
				) {
					this.label.style.left = `${labelLeft}px`;
					this.label.style.top = `${labelTop}px`;
					this.arrow.style.left = `${arrowLeft}px`;
					this.arrow.style.top = `${arrowTop}px`;
					this.arrow.style.setProperty('--tutorial-arrow-angle', '180deg');
					return true;
				}
				return false;
			};

			if (!placeAbove()) {
				const rightAvailable = window.innerWidth - focusRect.right - 16;
				const leftAvailable = focusRect.left - 16;
				const placeRightFirst = rightAvailable >= leftAvailable;
				if (!placeSide(placeRightFirst) && !placeSide(!placeRightFirst) && !placeBelow()) {
					const arrowLeft = clamp(
						focusRect.left + focusRect.width / 2 - arrowSize / 2,
						8,
						window.innerWidth - arrowSize - 8,
					);
					const arrowTop = clamp(
						focusRect.top + focusRect.height / 2 - arrowSize / 2,
						8,
						window.innerHeight - arrowSize - 8,
					);
					const labelLeft = clamp(
						arrowLeft + arrowSize / 2 - labelWidth / 2,
						8,
						window.innerWidth - labelWidth - 8,
					);
					const labelTop = 8;
					this.label.style.left = `${labelLeft}px`;
					this.label.style.top = `${labelTop}px`;
					this.arrow.style.left = `${arrowLeft}px`;
					this.arrow.style.top = `${arrowTop}px`;
					this.arrow.style.setProperty('--tutorial-arrow-angle', '0deg');
				}
			}
		} else {
			this.label.style.display = 'block';
			this.label.style.left = '8px';
			this.label.style.top = '8px';
			this.arrow.style.display = 'none';
		}
	};
}
