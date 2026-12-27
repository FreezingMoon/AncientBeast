import { DEBUG } from '../debug';
import { UI } from './interface';

function isBlockingFramedModalOpen() {
	return [...document.querySelectorAll<HTMLElement>('.framed-modal')].some((modal) => {
		// Full-screen interface views use framed modals too, but Escape should close
		// those through `UI.closeOpenInterfaceViews`. Only standalone dialogs block it.
		if (modal.closest('.framed-modal__wrapper')) {
			return false;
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

export class Hotkeys {
	ui: UI;
	constructor(ui: UI) {
		this.ui = ui;
	}

	pressQ() {
		if (this.ui.game.botController?.isBotTurn()) {
			if (!this.ui.dashopen) {
				this.ui.showCancelIconOnButton(this.ui.abilitiesButtons[0].$button);
			}
			return;
		}
		if (this.ui.dashopen) {
			this.ui.closeDash();
		} else {
			const result = this.ui.selectNextAbility();
			// If no usable ability was found, pulse the target-range circles — but
			// only when ALL active abilities have no valid targets (passiveUnavailable).
			// If there is still a usable ability (Q just deselected/wrapped), skip it.
			if (result === -1 || result === undefined) {
				this.ui.checkAbilities();
				const passiveAb = this.ui.game.activeCreature?.abilities[0];
				if (passiveAb?.message === this.ui.game.msg.abilities.passiveUnavailable) {
					this.ui.animateNoTargetAbilityRanges();
					this.ui.flashAbilityBtn(0);
				}
			}
		}
	}

	pressS(event) {
		const tutorial = this.ui.tutorial;
		const scoreboardOpen = !this.ui.$scoreboard.hasClass('hide');
		if (
			tutorial?.isActive &&
			!scoreboardOpen &&
			!event.shiftKey &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey
		) {
			if (tutorial.allowsSkipTurnHotkey) {
				this.ui.btnSkipTurn.triggerClick();
			}
			return;
		}
		if (tutorial?.isActive && !scoreboardOpen) {
			return;
		}
		// Shift+S: save snapshot (replaces scoreboard toggle, which moved to T)
		if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
			this.ui.game.saveSnapshot?.();
			return;
		}

		// During replay, bare S toggles fast-forward
		if (
			this.ui.game.isReplayInProgress &&
			!event.shiftKey &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey
		) {
			this.ui.game.toggleReplayFastForward?.();
			return;
		}

		if (
			!this.ui.$scoreboard.hasClass('hide') &&
			!event.shiftKey &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey
		) {
			this.ui.btnSaveLog.triggerClick();
			return;
		}

		if (event.ctrlKey) {
			this.ui.game.gamelog.save();
		} else {
			if (this.ui.dashopen) {
				this.ui.gridSelectDown();
			} else {
				if (this.ui.game.botController?.isBotTurn()) {
					this.ui.showCancelIconOnButton(this.ui.btnSkipTurn.$button);
					return;
				}
				this.ui.btnSkipTurn.triggerClick();
			}
		}
	}

	pressT() {
		this.ui.toggleView('score');
	}

	pressD(event) {
		if (this.ui.tutorial?.isActive) {
			if (!event.shiftKey) {
				return;
			}
		}
		if (event.shiftKey) {
			this.ui.toggleView('dash');
		} else {
			if (this.ui.dashopen) {
				this.ui.gridSelectRight();
			} else {
				if (this.ui.game.botController?.isBotTurn()) {
					this.ui.showCancelIconOnButton(this.ui.btnDelay.$button);
					return;
				}
				this.ui.btnDelay.triggerClick();
			}
		}
	}

	pressW() {
		if (this.ui.game.botController?.isBotTurn()) {
			if (!this.ui.dashopen) {
				this.ui.showCancelIconOnButton(this.ui.abilitiesButtons[1].$button);
			}
			return;
		}
		if (!this.ui.dashopen) {
			this.ui.flashAbilityBtn(1);
			this.ui.flashAbilityCosts(1);
			if (this.ui.isAbilityBlocked(1)) {
				this.ui.animateNoTargetAbilityRanges();
			} else {
				this.ui.abilitiesButtons[1].triggerClick();
			}
		} else {
			this.ui.gridSelectUp();
		}
	}

	pressE() {
		if (this.ui.game.botController?.isBotTurn()) {
			if (!this.ui.dashopen) {
				this.ui.showCancelIconOnButton(this.ui.abilitiesButtons[2].$button);
			}
			return;
		}
		if (!this.ui.dashopen) {
			this.ui.flashAbilityBtn(2);
			this.ui.flashAbilityCosts(2);
			if (this.ui.isAbilityBlocked(2)) {
				this.ui.animateNoTargetAbilityRanges();
			} else {
				this.ui.abilitiesButtons[2].triggerClick();
			}
		}
	}

	pressP(event) {
		if (event.metaKey && event.altKey && this.ui.canToggleMetaPowers()) {
			this.ui.game.channels.ui.emit('toggleMetaPowers');
		}
	}

	pressDigit(index: number) {
		if (index === 0) {
			// Reset powers
			if (this.ui.metaPowers) {
				this.ui.metaPowers._clearPowers();
			}
		} else if (index >= 1 && index <= 9) {
			// Enable power by index
			if (this.ui.metaPowers) {
				this.ui.metaPowers.enablePowerByIndex(index);
			}
		}
	}

	pressBackspace() {
		if (this.ui.canToggleMetaPowers()) {
			this.ui.game.channels.ui.emit('toggleMetaPowers');
		}
	}

	pressR(event?: KeyboardEvent) {
		if (this.ui.tutorial?.isActive) {
			const scoreboardOpen = !this.ui.$scoreboard.hasClass('hide');
			if (!scoreboardOpen) {
				return;
			}
		}
		if (
			!this.ui.$scoreboard.hasClass('hide') &&
			!event?.shiftKey &&
			!event?.ctrlKey &&
			!event?.metaKey &&
			!event?.altKey
		) {
			this.ui.btnRestartMatch.triggerClick();
			return;
		}

		if (event?.ctrlKey || event?.metaKey || event?.altKey) {
			return;
		}

		if (this.ui.game.botController?.isBotTurn()) {
			if (!this.ui.dashopen) {
				this.ui.showCancelIconOnButton(this.ui.abilitiesButtons[3].$button);
			}
			return;
		}
		if (!this.ui.dashopen) {
			this.ui.flashAbilityBtn(3);
			this.ui.flashAbilityCosts(3);
			if (this.ui.isAbilityBlocked(3)) {
				this.ui.animateNoTargetAbilityRanges();
			} else {
				this.ui.abilitiesButtons[3].triggerClick();
			}
		} else {
			this.ui.closeDash();
		}
	}

	pressA(event) {
		if (event.shiftKey) {
			this.ui.toggleView('audio');
		} else if (this.ui.dashopen) {
			this.ui.gridSelectLeft();
		} else {
			this.ui.cycleAudioMode();
		}
	}

	pressF(event) {
		// Bare F during replay: toggle fast-forward
		if (
			this.ui.game.isReplayInProgress &&
			!event.shiftKey &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey
		) {
			this.ui.btnSkipTurn.triggerClick();
			return;
		}

		if (event.shiftKey) {
			this.ui.fullscreen.toggle();
		}
	}

	pressX(event) {
		if (event.shiftKey && event.ctrlKey) {
			this.ui.game.gamelog.save();
		} else {
			this.ui.btnExit.triggerClick();
		}
	}
	pressTab(event) {
		if (this.ui.tutorial?.isActive && !this.ui.dashopen) {
			event.preventDefault();
			return;
		}
		event.preventDefault();
		if (this.ui.dashopen) {
			if (event.shiftKey) this.ui.gridSelectPrevious();
			else this.ui.gridSelectNext();
		} else if (event.shiftKey) {
			this.ui.setBrandLogoVisible(false);
			this.ui.selectPreviousAbility();
		} else {
			this.ui.selectNextAbility();
		}
	}

	pressArrowUp() {
		if (this.ui.tutorial?.isActive) {
			if (this.ui.dashopen) {
				if (
					this.ui.tutorial.allowsDashArrowNavigation &&
					!this.ui.tutorial.allowsBoardArrowNavigation
				) {
					this.ui.tutorial.navigateUnitStep('up');
					return;
				}
				if (!this.ui.tutorial.allowsBoardArrowNavigation) {
					return;
				}
			} else if (!this.ui.tutorial.allowsBoardArrowNavigation) {
				return;
			}
		}
		if (this.ui.dashopen) {
			this.ui.gridSelectUp();
		} else {
			this.ui.game.grid.selectHexUp();
		}
	}

	pressArrowDown() {
		if (this.ui.tutorial?.isActive) {
			if (this.ui.dashopen) {
				if (
					this.ui.tutorial.allowsDashArrowNavigation &&
					!this.ui.tutorial.allowsBoardArrowNavigation
				) {
					this.ui.tutorial.navigateUnitStep('down');
					return;
				}
				if (!this.ui.tutorial.allowsBoardArrowNavigation) {
					return;
				}
			} else if (!this.ui.tutorial.allowsBoardArrowNavigation) {
				return;
			}
		}
		if (this.ui.dashopen) {
			this.ui.gridSelectDown();
		} else {
			this.ui.game.grid.selectHexDown();
		}
	}

	pressArrowLeft() {
		if (this.ui.tutorial?.isActive) {
			if (this.ui.dashopen) {
				if (
					this.ui.tutorial.allowsDashArrowNavigation &&
					!this.ui.tutorial.allowsBoardArrowNavigation
				) {
					this.ui.tutorial.navigateUnitStep('left');
					return;
				}
				if (!this.ui.tutorial.allowsBoardArrowNavigation) {
					return;
				}
			} else if (!this.ui.tutorial.allowsBoardArrowNavigation) {
				return;
			}
		}
		if (this.ui.dashopen) {
			this.ui.gridSelectLeft();
		} else {
			this.ui.game.grid.selectHexLeft();
		}
	}

	pressArrowRight() {
		if (this.ui.tutorial?.isActive) {
			if (this.ui.dashopen) {
				if (
					this.ui.tutorial.allowsDashArrowNavigation &&
					!this.ui.tutorial.allowsBoardArrowNavigation
				) {
					this.ui.tutorial.navigateUnitStep('right');
					return;
				}
				if (!this.ui.tutorial.allowsBoardArrowNavigation) {
					return;
				}
			} else if (!this.ui.tutorial.allowsBoardArrowNavigation) {
				return;
			}
		}
		if (this.ui.dashopen) {
			this.ui.gridSelectRight();
		} else {
			this.ui.game.grid.selectHexRight();
		}
	}

	pressBacktick() {
		this.ui.chat.toggle();
	}

	pressEnter() {
		if (this.ui.tutorial?.isActive) {
			this.ui.tutorial.confirmTutorialStepByHotkey();
			return;
		}
		if (this.ui.dashopen) {
			this.ui.materializeButton.triggerClick();
		} else {
			this.ui.game.grid.confirmHex();
		}
	}

	pressEscape() {
		if (this.ui.companionViewOpen) {
			this.ui.closeCompanionView();
			return;
		}
		if (this.ui.isViewOpen('recco')) {
			this.ui.closeReccoView();
			return;
		}
		const tutorial = this.ui.tutorial;
		if (isBlockingFramedModalOpen()) {
			return;
		}
		const interfaceViewOpen = this.ui.isInterfaceViewOpen();
		if (tutorial?.isActive && !interfaceViewOpen) {
			tutorial.cancel();
			return;
		}
		const isAbilityActive =
			this.ui.activeAbility && this.ui.$scoreboard.hasClass('hide') && !this.ui.chat.isOpen;

		if (isAbilityActive) {
			/* Check to see if dash view or chat are open first before
			 * canceling the active ability when using Esc hotkey
			 */
			this.ui.game.activeCreature.queryMove();
			this.ui.selectAbility(-1);
		}

		// Check if we were in fullscreen mode and update button state accordingly
		setTimeout(() => {
			if (this.ui.fullscreen) {
				this.ui.fullscreen.updateButtonState();
			}
		}, 100);

		this.ui.closeOpenInterfaceViews();
	}

	pressControlKeyDown() {
		if (!this.ui.dashopen) {
			this.ui.centerBrandLogo();
			this.ui.setBrandLogoVisible(true);
			this.ui.game.grid.showGrid(true);
			this.ui.game.grid.showCurrentCreatureMovementInOverlay(this.ui.game.activeCreature);
		}
	}

	pressControlKeyUp() {
		if (!this.ui.dashopen) {
			this.ui.setBrandLogoVisible(false);
			this.ui.game.grid.showGrid(false);
			this.ui.game.grid.allhexes.forEach((hex) => {
				hex.cleanOverlayVisualState();
			});
			this.ui.game.grid.redoLastQuery();
		}
	}

	pressF11(event: KeyboardEvent) {
		event.preventDefault();
		this.ui.fullscreen.toggle();
	}

	pressSlash() {
		this.ui.toggleHotkeysScreen();
	}

	pressC() {
		this.ui.toggleCompanionView();
	}

	pressO() {
		this.ui.toggleObserveView();
	}

	pressSpace(event: KeyboardEvent) {
		// jQuery re-wraps the native KeyboardEvent and drops most of its
		// properties (including `repeat`), so read it off the original event.
		const isRepeat = (event as unknown as { originalEvent?: { repeat?: boolean } }).originalEvent
			?.repeat;

		// Shift+Space (dev builds only): toggle hotseat auto-play, letting the
		// bot drive human seats until pressed again.
		if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
			if (DEBUG && !isRepeat) {
				this.ui.game.toggleDevAutoPlay();
			}
			return;
		}

		// Browsers repeat `keydown` while a key is held, and again after any
		// cooldown expires, so a single held Spacebar would otherwise confirm
		// (and shout) the hovered unit over and over. Skip the synthetic repeats.
		if (isRepeat) {
			return;
		}

		// Ctrl+Space (the keyboard twin of Ctrl+clicking the revealed brand
		// logo): move the fight to a different combat location instead of
		// confirming the hovered hex or materializing. The repeat guard above
		// keeps a held chord to a single switch.
		if (event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
			this.ui.game.randomizeCombatLocation();
			return;
		}

		if (this.ui.dashopen) {
			this.ui.materializeButton.triggerClick();
		} else {
			this.ui.game.grid.confirmHex();
		}
	}
}
export function getHotKeys(hk) {
	const hotkeys = {
		KeyS: {
			onkeydown(event) {
				hk.pressS(event);
			},
		},
		KeyT: {
			onkeydown() {
				hk.pressT();
			},
		},
		KeyD: {
			onkeydown(event) {
				hk.pressD(event);
			},
		},
		KeyQ: {
			onkeydown() {
				hk.pressQ();
			},
		},
		KeyW: {
			onkeydown() {
				hk.pressW();
			},
		},
		KeyE: {
			onkeydown() {
				hk.pressE();
			},
		},
		KeyP: {
			onkeydown(event) {
				hk.pressP(event);
			},
		},
		KeyR: {
			onkeydown(event) {
				hk.pressR(event);
			},
		},
		KeyA: {
			onkeydown(event) {
				hk.pressA(event);
			},
		},
		KeyF: {
			onkeydown(event) {
				hk.pressF(event);
			},
		},
		KeyC: {
			onkeydown() {
				hk.pressC();
			},
		},
		KeyO: {
			onkeydown() {
				hk.pressO();
			},
		},
		KeyX: {
			onkeydown(event) {
				hk.pressX(event);
			},
		},
		Tab: {
			onkeydown(event) {
				hk.pressTab(event);
			},
		},
		ArrowUp: {
			onkeydown() {
				hk.pressArrowUp();
			},
		},
		ArrowDown: {
			onkeydown() {
				hk.pressArrowDown();
			},
		},
		ArrowLeft: {
			onkeydown() {
				hk.pressArrowLeft();
			},
		},
		ArrowRight: {
			onkeydown() {
				hk.pressArrowRight();
			},
		},
		Backquote: {
			onkeydown() {
				hk.pressBacktick();
			},
		},
		Enter: {
			onkeydown() {
				hk.pressEnter();
			},
		},
		Escape: {
			onkeydown() {
				hk.pressEscape();
			},
		},
		ControlLeft: {
			onkeydown() {
				hk.pressControlKeyDown();
			},
			onkeyup() {
				hk.pressControlKeyUp();
			},
		},
		ControlRight: {
			onkeydown() {
				hk.pressControlKeyDown();
			},
			onkeyup() {
				hk.pressControlKeyUp();
			},
		},
		Space: {
			onkeydown(event) {
				if (
					hk.ui.tutorial?.isActive &&
					!event.shiftKey &&
					!event.ctrlKey &&
					hk.ui.tutorial.allowsEnterConfirmation
				) {
					hk.pressEnter();
					return;
				}
				hk.pressSpace(event);
			},
		},
		F11: {
			onkeydown(event) {
				event.preventDefault();
				hk.pressF11(event);
			},
		},
		Digit0: {
			onkeydown() {
				hk.pressDigit(0);
			},
		},
		Digit1: {
			onkeydown() {
				hk.pressDigit(1);
			},
		},
		Digit2: {
			onkeydown() {
				hk.pressDigit(2);
			},
		},
		Digit3: {
			onkeydown() {
				hk.pressDigit(3);
			},
		},
		Digit4: {
			onkeydown() {
				hk.pressDigit(4);
			},
		},
		Digit5: {
			onkeydown() {
				hk.pressDigit(5);
			},
		},
		Digit6: {
			onkeydown() {
				hk.pressDigit(6);
			},
		},
		Digit7: {
			onkeydown() {
				hk.pressDigit(7);
			},
		},
		Digit8: {
			onkeydown() {
				hk.pressDigit(8);
			},
		},
		Digit9: {
			onkeydown() {
				hk.pressDigit(9);
			},
		},
		Backspace: {
			onkeydown() {
				hk.pressBackspace();
			},
		},
		Slash: {
			onkeydown() {
				hk.pressSlash();
			},
		},
	};
	return hotkeys;
}
