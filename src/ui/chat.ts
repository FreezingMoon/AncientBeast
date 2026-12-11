import $j from 'jquery';
import * as str from '../utility/string';
import Game from '../game';

type Message = {
	message: string;
	amount: number;
	time: string;
	class: string;
	DOMObject: JQuery.Node[]; //eslint-disable-line no-undef
};

type MessageToSupress = {
	pattern: RegExp;
	times: number;
};

/**
 * Slack allowed when deciding whether the log rests at its newest message.
 * Layout is fractional, so an untouched bottom rarely lands on a whole pixel.
 */
const SCROLL_BOTTOM_SLACK = 4;

export class Chat {
	game: Game;
	$chat: JQuery<HTMLElement>; //eslint-disable-line no-undef
	$content: JQuery<HTMLElement>; //eslint-disable-line no-undef
	isOpen: boolean;
	messages: Message[];
	messagesToSuppress: MessageToSupress[];
	/**
	 * True once the player has opened or closed the log themselves. Automatic
	 * collapses defer to this so the log stays where the player put it.
	 */
	userToggled: boolean;

	/**
	 * Chat/Log Functions
	 * @constructor
	 */
	constructor(game: Game) {
		this.game = game;
		this.$chat = $j('#chat');
		this.$content = $j('#chatcontent');
		this.$chat.on('click', () => {
			if (!$j('body').hasClass('portrait-mode')) {
				this.toggle();
			}
		});

		// Auto show and close chat when game starts #1107
		setTimeout(() => {
			this.show();
		}, 2000);
		setTimeout(() => {
			this.hide();
		}, 5000);

		this.$chat.on('mouseenter', () => {
			this.peekOpen();
		});
		this.$chat.on('mouseleave', () => {
			this.peekClose();
		});

		this.messages = [];
		this.isOpen = false;
		this.messagesToSuppress = [];

		this.messagesToSuppress = [];
		this.userToggled = false;

		// Listen for meta power changes to update glow effect
		this.game.channels.metaPowers.on('toggleExecuteMonster', () => this.updateMetaPowersEffect());
		this.game.channels.metaPowers.on('toggleResetCooldowns', () => this.updateMetaPowersEffect());
		this.game.channels.metaPowers.on('toggleDisableMaterializationSickness', () =>
			this.updateMetaPowersEffect(),
		);
		this.game.channels.metaPowers.on('toggleInfiniteEnergy', () => this.updateMetaPowersEffect());
		this.updateMetaPowersEffect();

		$j('#combatwrapper, #bottompanel, #dash, #endscreen').on('click', () => {
			this.hide();
		});

		// Events
		// Chat collapses whenever any interface screen takes over the viewport.
		for (const message of [
			'toggleDash',
			'toggleScore',
			'toggleMusicPlayer',
			'toggleMetaPowers',
			'toggleRecco',
			'closeInterfaceScreens',
		] as const) {
			this.game.channels.ui.on(message, () => this.hide());
		}
	}

	/**
	 * `isOpen` drives Esc handling and the interface-view bookkeeping, so it has
	 * to agree with what is on screen. Deriving it from the classes is the only
	 * way to keep it honest: the three states (minimized, peek, focus) are
	 * reachable from each other, and flipping a boolean per transition drifts
	 * as soon as two of them meet.
	 */

	/**
	 * Check if any meta powers are currently enabled
	 */
	areMetaPowersEnabled(): boolean {
		if (!this.game || !this.game.metaPowersState) {
			return false;
		}
		const state = this.game.metaPowersState;
		return (
			state.executeMonster ||
			state.resetCooldowns ||
			state.disableMaterializationSickness ||
			state.infiniteEnergy
		);
	}

	/**
	 * Update meta powers glow effect on combat log
	 */
	updateMetaPowersEffect() {
		if (this.areMetaPowersEnabled()) {
			this.$chat.addClass('meta-powers-active');
		} else {
			this.$chat.removeClass('meta-powers-active');
		}
	}

	syncOpenState() {
		this.isOpen = this.$chat.hasClass('focus') || this.$chat.hasClass('peek');
	}

	/** Scroll the log viewport to the newest message. */
	scrollToLatest() {
		const viewport = this.getViewport();
		if (!viewport) {
			return;
		}
		viewport.scrollTop = viewport.scrollHeight;
	}

	/** The scrolling element wrapping the log rows, if it is in the document. */
	private getViewport(): HTMLElement | null {
		const viewport = this.$content.parent()[0];
		return viewport instanceof HTMLElement ? viewport : null;
	}

	/**
	 * True when the player has scrolled the log back from the newest message.
	 *
	 * Measured against the viewport's own scrollable range rather than
	 * `#chatcontent`'s height: the rows are absolutely positioned at the bottom of
	 * the viewport, so the offset that shows the newest one is
	 * `scrollHeight - clientHeight`.
	 */
	isScrolledAwayFromLatest(): boolean {
		const viewport = this.getViewport();
		if (!viewport) {
			return false;
		}
		const distanceFromBottom = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
		return distanceFromBottom > SCROLL_BOTTOM_SLACK;
	}

	show() {
		this.$chat.addClass('focus');
		this.syncOpenState();
		this.scrollToLatest();
	}

	hide() {
		this.$chat.removeClass('focus');
		this.syncOpenState();
	}

	/**
	 * Collapse the log on the game's behalf rather than the player's.
	 *
	 * Yields to an explicit toggle: once the player has set the log's visibility
	 * themselves, an automatic collapse must not undo their click.
	 */
	autoHide() {
		if (this.userToggled) {
			return;
		}
		this.hide();
	}

	toggle() {
		this.userToggled = true;
		this.$chat.toggleClass('focus');
		this.$chat.removeClass('peek');
		this.syncOpenState();
		this.scrollToLatest();
		if (!this.isOpen) {
			this.game.UI?.hoverPanel?.hide();
		}
	}

	peekOpen() {
		if (!this.$chat.hasClass('focus')) {
			this.$chat.addClass('peek');
			this.syncOpenState();
			this.scrollToLatest();
		}
	}

	peekClose() {
		this.$chat.removeClass('peek');
		this.syncOpenState();
		this.game.UI?.hoverPanel?.hide();
	}

	getCurrentTime() {
		const currentTime = new Date(new Date().valueOf() - this.game.startMatchTime.valueOf());
		return (
			str.zfill(currentTime.getUTCHours(), 2) +
			':' +
			str.zfill(currentTime.getMinutes(), 2) +
			':' +
			str.zfill(currentTime.getSeconds(), 2)
		);
	}

	createHTMLTemplate(msg: string, amount: number, msgTime = null, ifOuter = true, htmlClass = '') {
		const timeTemplate = msgTime ? '<i>' + msgTime + '</i> ' : '',
			amountTemplate = amount > 1 ? ' [ ' + amount + 'x ]' : '';

		if (ifOuter) {
			return "<p class='" + htmlClass + "'>" + timeTemplate + msg + amountTemplate + '</p>';
		} else {
			return timeTemplate + msg + amountTemplate;
		}
	}

	addMsg(msg: string, htmlClass: string, ifNoTimestamp = false) {
		const messagesNo = this.messages.length;
		const currentTime = ifNoTimestamp ? null : this.getCurrentTime();

		const suppressedMessageIndex = this.messagesToSuppress.findIndex((message) =>
			message.pattern.test(msg),
		);
		if (suppressedMessageIndex > -1) {
			const message = this.messagesToSuppress[suppressedMessageIndex];
			message.times = message.times - 1;

			if (message.times <= 0) {
				this.messagesToSuppress.splice(suppressedMessageIndex, 1);
			}

			return;
		}

		// Read the player's scroll position before touching the DOM. Appending a
		// row grows the content past the viewport, so a check taken afterwards
		// cannot tell the player's own scroll apart from the line that just
		// arrived, and would mistake the newest message for a scroll-away.
		const followLatest = !this.isOpen || !this.isScrolledAwayFromLatest();

		// Check if the last message was the same as the current one
		if (this.messages[messagesNo - 1] && this.messages[messagesNo - 1].message === msg) {
			const lastMessage = this.messages[messagesNo - 1];
			lastMessage.amount++;
			lastMessage.time = currentTime;
			$j(lastMessage.DOMObject).html(
				this.createHTMLTemplate(msg, lastMessage.amount, currentTime, false),
			);
		} else {
			this.messages.push({
				message: msg,
				amount: 1,
				time: currentTime,
				class: htmlClass,
				DOMObject: $j.parseHTML(this.createHTMLTemplate(msg, 1, currentTime, true, htmlClass)),
			});

			// Append the last message's DOM object
			this.$content.append(this.messages[this.messages.length - 1].DOMObject);
		}

		// Follow the log to its newest line, unless the player is reading back
		// through it: snapping forward would throw away their place. A minimized
		// log has no scrollable viewport to read, so it always pins to the bottom.
		if (followLatest) {
			this.scrollToLatest();
		}
	}

	/**
	 * Suppress a message from being output to the chat log.
	 *
	 * @param {RegExp} pattern If the chat log message matches this pattern, it will be suppressed.
	 * @param {number} times Suppress the message this many times.
	 */
	suppressMessage(pattern: RegExp, times = 1) {
		this.messagesToSuppress.push({
			pattern,
			times,
		});
	}
}
