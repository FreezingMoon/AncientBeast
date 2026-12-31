import $j from 'jquery';
import gargoArtwork from '../../assets/Gargo.webp';
import type { ProviderSettings, LLMProvider } from '../agents/types';
import { getUrl, loadTexture } from '../assets';
import { unitData } from '../units';

import {
	DEFAULT_PROVIDERS,
	loadProviderSettings,
	saveProviderSettings,
	validateProviderSettings,
	isProviderConfigured,
	testProviderApiKey,
	callProviderChat,
} from '../agents/provider-settings';
import type BotController from '../bot';
import { metaPowerMessage } from '../events/factory';
import { buildReccoText } from '../agents/recco';
import { INFERNAL_SCORCHED_GROUND_EFFECT } from '../engine/infernalSnapshotBehaviors';

export type CompanionPersona = 'swampler' | 'dark-priest';
export type CompanionMode = 'pre-match' | 'local' | 'sandbox' | 'online' | 'replay';
export type CompanionViewContext = 'pre-match' | 'in-game';

const PRE_MATCH_GARGO_GREETINGS = [
	'Psst! Are you new here?\nAsk me how to play!',
	'Want to help build\nAncient Beast? Ask me\nabout contributing!',
	'Curious how this game\nbegan back in ~2006?\nAsk me its story!',
	'Stuck on match setup?\nI can read your\ncurrent settings!',
	'Got an idea to test?\nTell me a sandbox\nscenario!',
] as const;

const GARGO_DEFAULT_REPLY =
	'I am Gargo, your friendly guide for the basics: match setup help, the Creature Browser, the tutorial, sandbox ideas, community links and project history. Ask me about one of those!';

export type SandboxPlacement =
	| 'surround'
	| 'adjacent-chain'
	| 'line'
	| 'cluster'
	| 'corner'
	| 'edge'
	| 'center';
export type SandboxBehavior = 'stationary' | 'bot' | 'move-toward-caster';
export type SandboxRestoration = 'none' | 'after-turn' | 'after-defeat';

export interface SandboxLootRequest {
	fillBoard: boolean;
	count?: number;
}

export interface SandboxTrapRequest {
	fillBoard: boolean;
	count?: number;
	/** Share of empty hexes to cover when only an amount word was given (0–1). */
	fraction?: number;
}

export interface SandboxUnitRef {
	name: string;
	type: string;
	size: number;
	level: number;
}

export interface ParsedSandboxScenario {
	caster?: SandboxUnitRef;
	/** Concrete target units to summon (balanced dummies are resolved to real types). */
	targets: SandboxUnitRef[];
	targetCount: number;
	/** Named target creature, when the request named one. */
	targetName?: string;
	/** Restrict balanced target dummies to this creature level, when stated. */
	targetLevel?: number;
	/** Match format parsed from the request (2 = 1v1, 4 = 2v2), when stated. */
	gameMode?: number;
	/** Creature every player starts with ("each player starts with a Gumble"). */
	starterCreature?: SandboxUnitRef;
	/** Every player starts with an independently random unit. */
	starterRandom?: boolean;
	/** How many starter units each player gets ("4 lvl 1 units"). */
	starterCount?: number;
	/** Restrict generic starter units to this creature level. */
	starterLevel?: number;
	/** Loot pickups to scatter/fill across the combat location, when requested. */
	loot?: SandboxLootRequest;
	/** Fire (scorched-ground) traps to scatter/fill across the combat location. */
	traps?: SandboxTrapRequest;
	placement: SandboxPlacement;
	/** False when the request named no placement — units then form up around their Dark Priest. */
	placementSpecified?: boolean;
	behavior: SandboxBehavior;
	restoration: SandboxRestoration;
	upgradedAbilities: string[];
	upgradeAll: boolean;
	powers: {
		infiniteEnergy: boolean;
		resetCooldowns: boolean;
		disableMaterializationSickness: boolean;
		timersOff: boolean;
	};
}

/**
 * Starts (or returns) the local game a sandbox scenario should be built in.
 * Pre-match it loads a fresh local match from the scenario config; in-game it
 * returns the running local game. Returns null when a sandbox cannot be built
 * (e.g. in an online multiplayer match).
 */
export type SandboxStarter = (
	scenario: ParsedSandboxScenario,
	options?: { fresh?: boolean },
) => Promise<any>;

interface CompanionViewOptions {
	persona: CompanionPersona;
	mode: CompanionMode;
	game?: any;
	botController?: BotController;
	onClose?: () => void;
	sandboxStarter?: SandboxStarter | null;
}

interface CompanionViewOpenOptions {
	context?: CompanionViewContext;
	persona?: CompanionPersona;
	mode?: CompanionMode;
	onClose?: (() => void) | null;
	sandboxStarter?: SandboxStarter | null;
}

interface CompanionUnitInfo {
	name: string;
	realm?: string;
	level?: number | string;
	size?: number;
	vitals?: Record<string, number>;
	masteries?: Record<string, number>;
	loot?: { name?: string; [key: string]: number | string | undefined };
	ability_info?: Array<{ title?: string; desc?: string; info?: string; upgrade?: string }>;
}

export class CompanionView {
	private $overlay: JQuery<HTMLElement> | null = null;
	private $panel: JQuery<HTMLElement> | null = null;
	private $chatMessages: JQuery<HTMLElement> | null = null;
	private $chatInput: JQuery<HTMLTextAreaElement> | null = null;
	private $settingsPanel: JQuery<HTMLElement> | null = null;
	private $quickActions: JQuery<HTMLElement> | null = null;
	private $menuBtn: JQuery<HTMLElement> | null = null;
	private $contextBtn: JQuery<HTMLElement> | null = null;
	private persona: CompanionPersona;
	private mode: CompanionMode;
	private context: CompanionViewContext | null = null;
	private game: any;
	private botController: BotController | null;
	private onClose: (() => void) | undefined;
	private sandboxStarter: SandboxStarter | null;
	private lastSandboxScenario: ParsedSandboxScenario | null = null;
	private isOpen = false;
	private pausedByCompanion = false;
	private settingsBalloonTimer: number | undefined;
	private providerSettings: ProviderSettings | null = null;
	// Each persona keeps its own chat log; inactive logs are detached from
	// the DOM and reattached when switching back.
	private detachedChatMessages: Partial<Record<CompanionPersona, HTMLElement[]>> = {};

	constructor(options: CompanionViewOptions) {
		this.persona = options.persona;
		this.mode = options.mode;
		this.game = options.game;
		this.botController = options.botController || null;
		this.onClose = options.onClose;
		this.sandboxStarter = options.sandboxStarter || null;
		this.providerSettings = loadProviderSettings();
	}

	render(): void {
		if (this.$overlay) return;

		const overlayHtml = this.buildOverlayHtml();
		this.$overlay = $j(overlayHtml).appendTo('body');
		this.cacheElements();
		this.bindEvents();
		this.renderQuickActions();
		this.renderSettingsIfNeeded();
		this.updatePersonaDisplay();
	}

	private buildOverlayHtml(): string {
		return `
			<div id="companion-overlay" class="companion-overlay" role="dialog" aria-modal="true" aria-label="Gargo">
				<div class="framed-modal__return companion-return">
					<button class="close-button companion-close" aria-label="Close companion"></button>
				</div>
				<div class="companion-panel framed-modal">
					<section class="companion-main">
						<div class="companion-tab-panels">
							<div class="companion-tab-panel active" data-panel="chat">
								<div class="companion-chat-messages">
									<div class="companion-lotus chat-lotus">
										<button class="companion-persona-switch" type="button">
											<img class="companion-lotus-img chat-lotus-img" alt="Switch companion">
										</button>
									</div>
								</div>
							</div>
							<div class="companion-tab-panel" data-panel="tables">
								<div class="companion-tables-container"></div>
							</div>
							<div class="companion-tab-panel" data-panel="settings">
								<div class="dark-priest-view">
									<div class="companion-lotus settings-lotus">
										<button class="companion-persona-switch" type="button">
											<img class="dark-priest-lotus-img settings-lotus-img" alt="Switch companion">
										</button>
									</div>
									<div class="companion-settings-container"></div>
								</div>
							</div>
						</div>
						<div class="companion-anchored-bottom">
							<div class="companion-chat-input-wrapper">
								<span class="companion-menu-anchor">
									<button
										class="quick-action-btn companion-menu-btn"
										type="button"
										aria-controls="companion-quick-actions"
										aria-expanded="false"
										aria-label="Show companion menu"
									>
										<img class="quick-action-img companion-menu-icon" src="${getUrl(
											'icons/menu',
										)}" alt="" aria-hidden="true" width="56" height="56">
										<span class="quick-action-label companion-menu-label">Menu</span>
									</button>
								</span>
								<div id="companion-quick-actions" class="companion-quick-actions"></div>
								<textarea class="companion-chat-input" placeholder="Ask Gargo..." aria-label="Chat input"></textarea>
								<button class="companion-send-button" aria-label="Send"><span class="companion-send-arrow">➤</span></button>
								<div class="companion-context-anchor">
									<button
										class="quick-action-btn companion-context-shortcut"
										type="button"
										aria-label="Open AI settings"
									>
										<img class="quick-action-img companion-context-shortcut-icon" src="${getUrl(
											'icons/settings',
										)}" alt="" aria-hidden="true" width="56" height="56">
										<span class="quick-action-label companion-context-shortcut-label">Settings</span>
									</button>
									<div
										id="companion-settings-status"
										class="settings-status dark-priest-balloon"
										role="status"
										aria-live="polite"
									></div>
								</div>
							</div>
						</div>
					</section>
				</div>
			</div>
		`;
	}

	private cacheElements(): void {
		if (!this.$overlay) return;
		this.$panel = this.$overlay.find('.companion-panel');
		this.$chatMessages = this.$overlay.find('.companion-chat-messages');
		this.$chatInput = this.$overlay.find('.companion-chat-input');
		this.$settingsPanel = this.$overlay.find('.companion-settings-container');
		this.$quickActions = this.$overlay.find('.companion-quick-actions');
		this.$menuBtn = this.$overlay.find('.companion-menu-btn');
		this.$contextBtn = this.$overlay.find('.companion-context-shortcut');
	}

	private bindEvents(): void {
		if (!this.$overlay) return;

		this.$overlay.find('.companion-close').on('click', (e) => {
			e.stopPropagation();
			this.close();
		});
		this.$overlay.on('click', (e) => {
			if (e.target === this.$overlay[0]) this.close();
		});
		this.$overlay[0]?.addEventListener(
			'keydown',
			(e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					this.close();
				}
			},
			true,
		);
		// Prevent clicks on the panel from bubbling up (hotkeys)
		this.$overlay.find('.companion-panel').on('click', (e) => e.stopPropagation());

		this.$overlay.find('.companion-tab').on('click', (e) => {
			e.stopPropagation();
			const $tab = $j(e.currentTarget);
			this.switchTab($tab.data('tab'));
		});

		this.$overlay.find('.companion-persona-switch').on('click', (e) => {
			e.stopPropagation();
			this.togglePersona();
		});

		this.$chatInput?.on('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Enter' && !e.shiftKey) {
				e.preventDefault();
				this.sendMessage();
			}
		});
		// Prevent other input events from bubbling
		this.$chatInput?.on('click focus keyup', (e) => e.stopPropagation());

		this.$overlay.find('.companion-send-button').on('click', (e) => {
			e.stopPropagation();
			this.sendMessage();
		});

		this.$menuBtn?.on('click', (e) => {
			e.stopPropagation();
			const $wrapper = this.$overlay.find('.companion-chat-input-wrapper');
			this.setSuggestionsMode(!$wrapper.hasClass('suggestions-mode'));
		});

		this.$contextBtn?.on('click', (e) => {
			e.stopPropagation();
			const showGargo = this.persona === 'dark-priest' || this.isSettingsActive();
			this.handleQuickAction(showGargo ? 'gargo' : 'llm-settings');
		});
	}

	private setSuggestionsMode(showSuggestions: boolean): void {
		this.$overlay
			?.find('.companion-chat-input-wrapper')
			.toggleClass('suggestions-mode', showSuggestions);
		this.$menuBtn
			?.attr('aria-expanded', String(showSuggestions))
			.attr('aria-label', `${showSuggestions ? 'Hide' : 'Show'} companion menu`);
	}

	private updatePersonaDisplay(): void {
		if (!this.$panel) return;
		const resolve = (key: string, fallback: string): string => {
			try {
				return getUrl(key);
			} catch {
				return fallback;
			}
		};
		const priestLotus = resolve(
			'interface/Dark Priest lotus',
			'assets/interface/Dark%20Priest%20lotus.png',
		);
		const menuIcon = resolve('icons/menu', 'assets/icons/menu.svg');
		const isPriest = this.persona === 'dark-priest';
		this.$panel?.toggleClass('is-dark-priest', isPriest);
		this.$overlay?.find('.companion-menu-anchor').prop('hidden', isPriest);

		// Chat lotus follows the active persona; the settings lotus is always the Dark Priest lotus (Gargo owns the settings view).
		this.$panel.find('.companion-lotus-img').attr('src', isPriest ? priestLotus : gargoArtwork);
		this.$panel.find('.dark-priest-lotus-img').attr('src', priestLotus);
		this.$overlay?.attr('aria-label', isPriest ? 'Dark Priest' : 'Gargo');
		this.$panel
			.find('.companion-persona-switch')
			.attr(
				'title',
				isPriest
					? 'Dark Priest active. Click to switch to Gargo.'
					: 'Gargo active. Click to switch to Dark Priest.',
			)
			.attr(
				'aria-label',
				isPriest ? 'Switch from Dark Priest to Gargo' : 'Switch from Gargo to Dark Priest',
			);
		this.$menuBtn?.find('.companion-menu-icon').attr('src', menuIcon);
		this.$menuBtn?.find('.companion-menu-label').text('Menu');
		this.$menuBtn?.attr(
			'aria-label',
			`${this.$menuBtn.attr('aria-expanded') === 'true' ? 'Hide' : 'Show'} companion menu`,
		);
		this.updateContextShortcut();
		this.updateChatInputState();
	}

	private updateContextShortcut(): void {
		const showGargo = this.persona === 'dark-priest' || this.isSettingsActive();
		const gargoIcon = this.assetSrc('icons/gargo', gargoArtwork);
		const settingsIcon = this.assetSrc('icons/settings', 'assets/icons/settings.svg');
		this.$contextBtn
			?.attr('aria-label', showGargo ? 'Open Gargo chat' : 'Open AI settings')
			.find('.companion-context-shortcut-icon')
			.attr('src', showGargo ? gargoIcon : settingsIcon)
			.end()
			.find('.companion-context-shortcut-label')
			.text(showGargo ? 'Gargo' : 'Settings');
	}

	private setPersona(persona: CompanionPersona): void {
		this.swapChatMessages(persona);
		this.persona = persona;
		this.updatePersonaDisplay();
		this.switchTab('chat');
		this.renderQuickActions();
	}

	private togglePersona(): void {
		const nextPersona: CompanionPersona = this.persona === 'swampler' ? 'dark-priest' : 'swampler';
		this.setPersona(nextPersona);
	}

	private swapChatMessages(nextPersona: CompanionPersona): void {
		if (nextPersona === this.persona || !this.$chatMessages) return;
		const current = this.$chatMessages.children('.chat-message').detach();
		this.detachedChatMessages[this.persona] = current.toArray();
		const stored = this.detachedChatMessages[nextPersona] || [];
		if (stored.length) this.$chatMessages.append(stored);
		this.$panel?.toggleClass(
			'has-messages',
			this.$chatMessages.children('.chat-message').length > 0,
		);
		this.scrollChatToBottom();
	}

	private getActiveChatHistory(): Array<{ role: 'user' | 'assistant'; content: string }> {
		if (!this.$chatMessages) return [];
		const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
		this.$chatMessages.children('.chat-message').each((_i, el) => {
			const $el = $j(el);
			if ($el.hasClass('loading')) return;
			const content = $el.text().trim();
			if (content) history.push({ role: $el.hasClass('user') ? 'user' : 'assistant', content });
		});
		return history;
	}

	private updateChatInputState(): void {
		if (!this.$chatInput) return;
		// The composer doubles as the API-key field in Gargo's settings view.
		// Dark Priest's chat input also accepts a key until one is configured.
		const awaitingKey = this.isDarkPriestAwaitingKey() || this.isSettingsActive();
		const selectedProvider =
			(this.$overlay?.find('#companion-provider-select')?.val() as string | undefined) ||
			this.providerSettings?.provider;
		const keyPlaceholder =
			selectedProvider === 'custom'
				? 'Enter your API key — or paste a base URL (https://…) — then press Enter…'
				: 'Enter your API key to unlock the AI upgrade...';
		this.$chatInput
			.prop('disabled', false)
			.attr(
				'placeholder',
				awaitingKey
					? keyPlaceholder
					: this.persona === 'dark-priest'
					? 'Ask Dark Priest...'
					: 'Ask Gargo...',
			);
		this.$overlay?.find('.companion-send-button').prop('disabled', false);
	}

	private focusChatInput(): void {
		const el = this.$chatInput?.[0] as HTMLTextAreaElement | undefined;
		if (!el) return;
		try {
			el.focus({ preventScroll: true });
		} catch {
			el.focus();
		}
	}

	private isDarkPriestAwaitingKey(): boolean {
		return this.persona === 'dark-priest' && !isProviderConfigured(this.providerSettings);
	}

	private isSettingsActive(): boolean {
		return this.$overlay?.find('.companion-tab-panel.active').attr('data-panel') === 'settings';
	}

	private showSettingsStatus(
		message: string,
		tone: 'success' | 'error' | 'info' = 'success',
	): void {
		// A late validation result should not pull the user away from chat.
		if (this.persona !== 'swampler' || !this.isSettingsActive()) return;
		const $status = this.$overlay?.find('#companion-settings-status');
		if (!$status?.length) return;
		// Status messages speak above the Gargo shortcut without shifting the
		// settings layout around.
		$status
			.text(message)
			.removeClass('success error info is-visible')
			.addClass(tone)
			.addClass('is-visible');
		if (this.settingsBalloonTimer) window.clearTimeout(this.settingsBalloonTimer);
		this.settingsBalloonTimer = window.setTimeout(
			() => this.hideSettingsBalloon(),
			tone === 'error' ? 12000 : 6000,
		);
	}

	private hideSettingsBalloon(): void {
		if (this.settingsBalloonTimer) {
			window.clearTimeout(this.settingsBalloonTimer);
			this.settingsBalloonTimer = undefined;
		}
		this.$overlay?.find('#companion-settings-status').removeClass('is-visible');
	}

	private renderQuickActions(): void {
		if (!this.$quickActions) return;

		const actions = this.getQuickActions();
		let html = '<div class="quick-actions-grid">';

		actions.forEach((action) => {
			const iconUrl = this.quickActionIcon(action.id);
			let iconHtml = '';
			if (iconUrl) {
				iconHtml = `<img class="quick-action-img" src="${iconUrl}" alt="${action.label}" aria-hidden="true" width="56" height="56">`;
			}
			html += `<button class="quick-action-btn" data-action="${action.id}" type="button" aria-label="${action.label}">${iconHtml}<span class="quick-action-label">${action.label}</span></button>`;
		});

		html += '</div>';
		this.$quickActions.html(html);

		this.$quickActions.find('.quick-action-btn').on('click', (e) => {
			e.stopPropagation();
			const actionId = $j(e.currentTarget).data('action');
			this.handleQuickAction(actionId);
		});
	}

	private assetSrc(key: string, fallback: string): string {
		try {
			return getUrl(key);
		} catch {
			return fallback;
		}
	}

	private quickActionIcon(actionId: string): string | null {
		// Local companion suggestion icons in assets/icons/ (file name may differ
		// from the action id).
		const iconByAction: Record<string, string> = {
			gargo: 'gargo',
			match: 'match',
			creatures: 'creatures',
			tutorial: 'tutorial',
			sandbox: 'sandbox',
			community: 'community',
			contribute: 'contribute',
			about: 'about',
		};
		const name = iconByAction[actionId];
		if (!name) return null;
		try {
			return getUrl(`icons/${name}`);
		} catch {
			return null;
		}
	}

	private getQuickActions(): Array<{ id: string; label: string }> {
		if (this.persona === 'swampler' || this.isSettingsActive()) {
			return this.getSharedQuickActions();
		}

		// Match-only tables and analysis are only suggested while a match is
		// actually running; otherwise offer guidance that is useful right now.
		const matchRunning = !!this.game && this.game.gameState === 'playing';
		if (!matchRunning) {
			return [
				{ id: 'companion-help', label: 'What Can You Do?' },
				{ id: 'queue-explainer', label: 'How the Queue Works' },
				{ id: 'creature-roster', label: 'Creature Roster' },
				{ id: 'match', label: 'Game Setup Help' },
				{ id: 'tutorial', label: 'Tutorial' },
				{ id: 'community', label: 'Community' },
			];
		}

		const actions = [
			{ id: 'creature-table', label: 'Creature Table' },
			{ id: 'resource-table', label: 'Resource Table' },
			{ id: 'ability-table', label: 'Ability Table' },
			{ id: 'status-table', label: 'Status Table' },
			{ id: 'recent-events', label: 'Recent Events' },
			{ id: 'queue-table', label: 'Queue' },
		];

		if (this.mode !== 'online') {
			actions.push(
				{ id: 'legal-actions', label: 'Legal Actions' },
				{ id: 'threat-summary', label: 'Threat Summary' },
				{ id: 'recommendation', label: 'Recommendation' },
			);
		}

		return actions;
	}

	private getSharedQuickActions(): Array<{ id: string; label: string }> {
		const actions = [
			{ id: 'gargo', label: 'Gargo' },
			{ id: 'match', label: 'Match' },
			{ id: 'creatures', label: 'Creatures' },
			{ id: 'tutorial', label: 'Tutorial' },
			{ id: 'sandbox', label: 'Sandbox' },
			{ id: 'community', label: 'Community' },
			{ id: 'contribute', label: 'Contribute' },
			{ id: 'about', label: 'About' },
		];
		if (this.lastSandboxScenario) {
			actions.push({ id: 'restart-sandbox', label: 'Restart Sandbox' });
		}
		return actions;
	}

	private talk(userText: string, assistantText: string): void {
		if (!this.isDarkPriestAwaitingKey()) this.switchTab('chat');
		this.addUserMessage(userText);
		this.addAssistantMessage(assistantText);
	}

	private creatureRosterText(): string {
		const sinByRealm: Record<string, string> = {
			A: 'Avarice',
			E: 'Envy',
			G: 'Gluttony',
			L: 'Lust',
			P: 'Pride',
			S: 'Sloth',
			W: 'Wrath',
		};
		const units = (Array.isArray(unitData) ? unitData : Object.values(unitData)) as ReadonlyArray<{
			name?: string;
			realm?: string;
			level?: number | string;
		}>;
		const byRealm = new Map<string, Array<{ name: string; level: number | string }>>();
		units.forEach((u) => {
			// Only the seven sin realms: this excludes the Dark Priest (`-`) and
			// runtime summons such as Cycloper's crystal wall (`O`), which the
			// game registers into the shared creature-data array.
			if (!u?.name || !u.realm || !sinByRealm[u.realm]) return;
			const realmUnits = byRealm.get(u.realm) || [];
			realmUnits.push({ name: u.name, level: u.level ?? 0 });
			byRealm.set(u.realm, realmUnits);
		});
		const lines = [...byRealm.keys()].sort().map((realm) => {
			const realmUnits = (byRealm.get(realm) || []).sort(
				(a, b) => (Number(a.level) || 99) - (Number(b.level) || 99) || a.name.localeCompare(b.name),
			);
			const sinName = sinByRealm[realm] || `Realm ${realm}`;
			return `${sinName} (${realm})\n${realmUnits.map((u) => `${u.level}. ${u.name}`).join(' · ')}`;
		});
		const count = [...byRealm.values()].reduce((sum, realmUnits) => sum + realmUnits.length, 0);
		return `There are ${count} units to materialize. The seven realms are the seven deadly sins — Avarice, Envy, Gluttony, Lust, Pride, Sloth and Wrath — and each realm runs from level 1 to 7:\n\n${lines.join(
			'\n\n',
		)}\n\nEvery unit has its own abilities and stats, so mix ranged, melee, support and tanky units to cover each other's weaknesses.`;
	}

	private companionUnits(): CompanionUnitInfo[] {
		const raw = (Array.isArray(unitData) ? unitData : Object.values(unitData)) as Array<
			Partial<CompanionUnitInfo>
		>;
		return raw.filter((u): u is CompanionUnitInfo => !!u?.name);
	}

	private findUnitForQuestion(lowerText: string): CompanionUnitInfo | null {
		const trimmed = lowerText.replace(/[?.!]+$/u, '').trim();
		const named = this.companionUnits()
			.slice()
			.sort((a, b) => b.name.length - a.name.length || a.name.localeCompare(b.name));
		// Bare unit name ("Asher", "snow bunny", "gumbles").
		for (const u of named) {
			const forms = [u.name, ...sandboxUnitNameForms(u.name)].map((s) => s.toLowerCase());
			if (forms.includes(trimmed)) return u;
		}
		// Explicit question about a named unit ("tell me about Asher",
		// "what are Asher's abilities?", "how do I counter Asher?").
		if (
			/\b(tell|show|describe|explain|about|who is|abilities|stats?|counters?|weakness|strong against|drops?|loot)\b/.test(
				lowerText,
			)
		) {
			for (const u of named) {
				if (sandboxTextIndexOfUnitName(lowerText, u.name) >= 0) return u;
			}
		}
		return null;
	}

	private describeUnit(u: CompanionUnitInfo): string {
		const sinByRealm: Record<string, string> = {
			A: 'Avarice',
			E: 'Envy',
			G: 'Gluttony',
			L: 'Lust',
			P: 'Pride',
			S: 'Sloth',
			W: 'Wrath',
			'-': 'none (Dark Priest)',
		};
		const realmLabel = u.realm
			? `${sinByRealm[u.realm] || `Realm ${u.realm}`} (${u.realm})`
			: 'no realm';
		const header = `${u.name} — ${realmLabel} · Level ${u.level ?? '?'}${
			u.size ? ` · Size ${u.size}` : ''
		}`;
		const lines: string[] = [header];
		if (u.vitals) {
			const v = u.vitals;
			const main = [
				v.health ? `${v.health} health` : null,
				v.energy ? `${v.energy} energy` : null,
				v.movement ? `${v.movement} movement` : null,
				v.offense ? `${v.offense} offense` : null,
				v.defense ? `${v.defense} defense` : null,
				v.initiative ? `${v.initiative} initiative` : null,
			].filter(Boolean);
			if (main.length) lines.push(`\nVitals: ${main.join(' · ')}`);
		}
		if (u.masteries) {
			const entries = Object.entries(u.masteries)
				.filter(([, val]) => typeof val === 'number' && val > 0)
				.sort((a, b) => b[1] - a[1]);
			if (entries.length) {
				lines.push(`Masteries: ${entries.map(([k, val]) => `${k} ${val}`).join(' · ')}`);
			}
		}
		if (u.ability_info?.length) {
			const abilities = u.ability_info.map((a) => {
				const bits: string[] = [];
				if (a.desc) bits.push(a.desc);
				if (a.info) bits.push(`(${a.info})`);
				if (a.upgrade) bits.push(`Upgraded: ${a.upgrade}`);
				return `• ${a.title || 'Ability'}${bits.length ? ` — ${bits.join(' ')}` : ''}`;
			});
			lines.push(`\nAbilities:\n${abilities.join('\n')}`);
		}
		lines.push(
			u.loot?.name
				? `\nLoot: ${u.loot.name} — ${this.formatLootAlterations(u.loot)}. When ${
						u.name
				  } dies (with loot enabled), it leaves this behind; the creature that picks it up gains these bonuses for good.`
				: `\nLoot: ${u.name} currently leaves no loot when it dies.`,
		);
		lines.push(`\nAsk about another unit by name, or say "show me the units" for the full roster.`);
		return lines.join('\n');
	}

	private formatLootAlterations(loot: NonNullable<CompanionUnitInfo['loot']>): string {
		const parts: string[] = [];
		for (const [key, val] of Object.entries(loot)) {
			if (key !== 'name' && typeof val === 'number')
				parts.push(`${val >= 0 ? '+' : ''}${val} ${key}`);
		}
		return parts.join(', ');
	}

	private describeUnitLoot(u: CompanionUnitInfo): string {
		if (!u.loot?.name) {
			return `${u.name} currently leaves no loot when it dies. Ask me "show me the loot" to see which units do.`;
		}
		return `${u.name}'s loot: ${u.loot.name} — ${this.formatLootAlterations(u.loot)}. When ${
			u.name
		} dies (with loot enabled), it leaves this on its hex; any creature that picks it up gains these bonuses permanently — health, energy, endurance, movement and plasma are also restored/applied right away on pickup.`;
	}

	private lootListText(): string {
		const sinRealms = new Set(['A', 'E', 'G', 'L', 'P', 'S', 'W']);
		const sinUnits = this.companionUnits().filter((u) => u.realm && sinRealms.has(u.realm));
		const withLoot = sinUnits
			.filter((u) => !!u.loot?.name)
			.slice()
			.sort(
				(a, b) =>
					(a.realm || '').localeCompare(b.realm || '') ||
					(Number(a.level) || 99) - (Number(b.level) || 99) ||
					a.name.localeCompare(b.name),
			);
		const lines = withLoot.map((u) => {
			const loot = u.loot as NonNullable<CompanionUnitInfo['loot']>;
			return `• ${u.name} (${u.realm}${u.level}) — ${loot.name}: ${this.formatLootAlterations(
				loot,
			)}`;
		});
		return [
			`Loot consists of pickups left on the hex where a unit dies (with loot enabled for the match). A creature that picks one up gains the listed bonuses permanently; health, energy, endurance, movement and plasma also apply right away on pickup.`,
			'',
			`${withLoot.length} of the ${sinUnits.length} units currently leave loot:`,
			'',
			...lines,
			'',
			`The other ${
				sinUnits.length - withLoot.length
			} units currently leave no loot when they die. Ask about any unit by name — like "Asher's loot" — for its own loot.`,
		].join('\n');
	}

	private handleQuickAction(actionId: string): void {
		this.setSuggestionsMode(false);
		const isSharedAction = this.getSharedQuickActions().some((action) => action.id === actionId);
		if (isSharedAction && actionId !== 'llm-settings' && this.persona !== 'swampler') {
			this.setPersona('swampler');
		}

		switch (actionId) {
			case 'gargo':
				this.switchTab('chat');
				break;
			case 'community':
				this.talk(
					'Where can I hang out with other players?',
					'Come hang out with the Ancient Beast community! Players and contributors gather on Discord (https://discord.gg/x78rKen) and in the Telegram group (https://t.me/AncientBeast), and the project also posts updates on Facebook (https://facebook.com/AncientBeast), X/Twitter (https://twitter.com/AncientBeast), Reddit (https://reddit.com/r/AncientBeast) and YouTube (https://youtube.com/AncientBeast). Those are the best places to find opponents when nobody is online, report bugs, or just talk shop.',
				);
				break;
			case 'contribute':
				this.talk(
					'How can I contribute to the game?',
					'Ancient Beast is free and open source (CC-BY-SA 4.0 / AGPL-3.0), and contributions are welcome — code, art, music, balance work and translations all help. The source lives on GitHub at https://github.com/FreezingMoon/AncientBeast — grab the code, pick an issue that looks fun and jump in!',
				);
				break;
			case 'about':
				this.talk(
					'Tell me about the project history',
					[
						'Ancient Beast is a long-running, open-source turn-based tactics project started by Dread Knight (Freezing Moon) and built with the Phaser engine.',
						'The first website and prototype work appeared in the early 2010s, and in 2012 the repository gained its first arenas, items and creature artwork — the foundations of a game that has grown in the open, with the community, ever since.',
						'A few milestones along the way:',
						'• 2016 — the public browser build was reorganized around the stable v0.3 game. The older v0.2 files were retired, and unit artwork and music tracks started being served from the game itself instead of being duplicated on the website.',
						'• Engine years — after a long run on Phaser CE, the game has been modernized onto Phaser 4, keeping its lightweight, browser-playable spirit while the technology underneath changed.',
						'• 2025 — Ancient Beast reached Reddit through Devvit, bringing the game into the Reddit app experience alongside the web version.',
						'Today the project is free software: artwork and audio are licensed CC-BY-SA-4.0 and the code is AGPL-3.0. Code, art, music and balance help from the community are what keep the beast alive.',
						'Want to dig in yourself? The source lives at https://github.com/FreezingMoon/AncientBeast — bug reports, artwork, music and code are all welcome.',
					].join('\n\n'),
				);
				break;
			case 'match':
				this.talk('Help me set up a match', this.setupSummaryText());
				break;
			case 'creatures':
			case 'creature-roster':
				this.talk('Show me the units', this.creatureRosterText());
				break;
			case 'tutorial':
				if (this.game) {
					this.game.startTutorial();
					this.close();
				} else {
					this.talk(
						'How do I learn the game?',
						'The tutorial teaches the basics in your first match: materializing units with the Dark Priest, moving around, using abilities and skipping turns with the hourglass — during rounds 1-3 you can also click the round marker to reopen the tutorial steps. To practice against droids, keep Red set to Local, set Blue to Droid, and leave unused Green and Orange slots Closed. Properly read each unit\'s abilities before summoning it — range, cost and effects are listed with every unit. Abilities are also easier to test in a Sandbox: tell Gargo a scenario like "surround my Impaler with 6 stationary enemies" and he will set it up for real in a local match.',
					);
				}
				break;
			case 'sandbox':
				this.talk(
					'What is Sandbox mode?',
					"Sandbox is free-play practice: set up a local match with the plasma, active-unit limit and upgrades you like, then try creatures and abilities without the pressure of a real duel. Describe a scenario here — for example 'Surround my Impaler with 6 stationary enemies, upgraded Chain Lightning, infinite energy and no cooldowns' — name the creature you want to play and I'll set it up for real in a local match!",
				);
				break;
			case 'restart-sandbox':
				if (this.lastSandboxScenario) {
					this.addUserMessage('Restart the sandbox');
					void this.runSandboxScenario(this.lastSandboxScenario, true);
				} else {
					this.talk(
						'Restart the sandbox',
						'I don\'t have a sandbox scenario to restart yet — describe one first, like "surround my Impaler with 6 stationary enemies", and I\'ll set it up.',
					);
				}
				break;
			case 'llm-settings':
				if (this.persona !== 'swampler') this.setPersona('swampler');
				this.switchTab('settings');
				break;
			case 'companion-help':
				this.talk(
					'What can you do?',
					'While a match is running, I can pull up tables of the current board — creatures, resources, abilities, statuses and the turn queue — plus recent events and tactical analysis. Start a match and those suggestions will appear here.',
				);
				break;
			case 'queue-explainer':
				this.talk(
					'How does the turn queue work?',
					'Creatures act one at a time in queue order — the round marker and the Queue table show who acts next. Speed shapes that order, and in the opening rounds the Dark Priest goes first so you can materialize units with Godlet Printer. Plan your moves around who is about to act.',
				);
				break;
			case 'show-tables':
				this.switchTab('tables');
				this.renderCreatureTable();
				break;
			case 'creature-table':
				this.switchTab('tables');
				this.renderCreatureTable();
				break;
			case 'resource-table':
				this.switchTab('tables');
				this.renderResourceTable();
				break;
			case 'ability-table':
				this.switchTab('tables');
				this.renderAbilityTable();
				break;
			case 'status-table':
				this.switchTab('tables');
				this.renderStatusTable();
				break;
			case 'recent-events':
				this.switchTab('tables');
				this.renderRecentEventsTable();
				break;
			case 'queue-table':
				this.switchTab('tables');
				this.renderQueueTable();
				break;
			case 'legal-actions':
				this.addAssistantMessage(
					'Legal actions analysis requires a connected model provider. Configure one in the Dark Priest tab.',
				);
				break;
			case 'threat-summary':
				this.addAssistantMessage(
					'Threat summary requires a connected model provider. Configure one in the Dark Priest tab.',
				);
				break;
			case 'recommendation':
				this.addAssistantMessage(
					'Tactical recommendations require a connected model provider. Configure one in the Dark Priest tab.',
				);
				break;
		}
	}

	private switchTab(tabName: string): void {
		this.$overlay
			?.find('.companion-tab')
			.removeClass('active')
			.filter(`[data-tab="${tabName}"]`)
			.addClass('active');
		this.$overlay
			?.find('.companion-tab-panel')
			.removeClass('active')
			.filter(`[data-panel="${tabName}"]`)
			.addClass('active');
		this.$panel?.toggleClass('is-settings', tabName === 'settings');
		// The chat composer only serves the chat and settings tabs (in
		// settings the textarea doubles as the API-key input). In the
		// Tables/Recco view it is dead weight: replies would land in the
		// hidden chat panel anyway.
		this.$panel?.toggleClass('is-tables', tabName === 'tables');
		this.updateChatInputState();
		this.updateContextShortcut();

		if (tabName === 'tables') {
			this.renderDefaultTable();
		} else if (tabName === 'settings') {
			this.renderSettingsIfNeeded();
		}

		if (tabName === 'chat' || tabName === 'settings') {
			this.focusChatInput();
		}
	}

	private renderDefaultTable(): void {
		if (this.persona === 'swampler') {
			this.renderCreatureTable();
		} else {
			this.renderCreatureTable();
		}
	}

	private renderCreatureTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container) return;

		if (!this.game) {
			$container.html('<p class="no-data">No active game. Start a match to see creature data.</p>');
			return;
		}

		const creatures = this.game.creatures?.filter((c: any) => c && !c.dead && !c.temp) || [];
		if (!creatures.length) {
			$container.html('<p class="no-data">No creatures on the board.</p>');
			return;
		}

		let html = `
			<table class="companion-table">
				<thead>
					<tr>
						<th>Name</th>
						<th>Type</th>
						<th>Team</th>
						<th>HP</th>
						<th>Energy</th>
						<th>Pos</th>
						<th>Status</th>
					</tr>
				</thead>
				<tbody>
		`;

		creatures.forEach((c: any) => {
			const hp = `${c.health}/${c.stats?.health || '?'}`;
			const energy = `${c.energy}/${c.stats?.energy || '?'}`;
			const pos = `(${c.x}, ${c.y})`;
			const status = [];
			if (c.status?.frozen) status.push('Frozen');
			if (c.status?.cryostasis) status.push('Cryostasis');
			if (c.status?.dizzy) status.push('Dizzy');
			if (c.materializationSickness) status.push('Mat. Sickness');
			if (c._brbActive) status.push('BRB');
			if (c.protectedFromFatigue) status.push('Fatigue Immune');

			html += `
				<tr>
					<td>${c.name}</td>
					<td>${c.type}</td>
					<td>Team ${c.team}</td>
					<td>${hp}</td>
					<td>${energy}</td>
					<td>${pos}</td>
					<td>${status.join(', ') || '—'}</td>
				</tr>
			`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderResourceTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container || !this.game) return;

		const players =
			this.game.players?.filter(
				(player: any) => player && !this.game.isPlayerSlotClosed?.(player.id),
			) || [];
		let html = `
			<table class="companion-table">
				<thead>
					<tr><th>Player</th><th>Team</th><th>Score</th><th>Plasma</th><th>Alive</th><th>Total HP</th></tr>
				</thead>
				<tbody>
		`;

		players.forEach((p: any) => {
			const i = p.id;
			const aliveCreatures =
				this.game.creatures?.filter((c: any) => c && c.team === i && !c.dead && !c.temp) || [];
			const totalHp = aliveCreatures.reduce((sum: number, c: any) => sum + c.health, 0);
			const maxHp = aliveCreatures.reduce((sum: number, c: any) => sum + (c.stats?.health || 0), 0);

			html += `<tr><td>${p.name || `Player ${i + 1}`}</td><td>${i}</td><td>${
				p.getScore?.().total || 0
			}</td><td>${p.plasma || 0}</td><td>${
				aliveCreatures.length
			}</td><td>${totalHp}/${maxHp}</td></tr>`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderAbilityTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container || !this.game) return;

		const activeCreature = this.game.activeCreature;
		if (!activeCreature) {
			$container.html('<p class="no-data">No active creature.</p>');
			return;
		}

		let html = `
			<table class="companion-table">
				<thead>
					<tr><th>Slot</th><th>Ability</th><th>Cost</th><th>Range</th><th>Upgraded</th><th>Usable</th><th>Reason</th></tr>
				</thead>
				<tbody>
		`;

		activeCreature.abilities?.forEach((a: any, i: number) => {
			if (!a) return;
			const cost = a.costs?.energy || a.requirements?.energy || 0;
			const range = a.upgraded
				? a.range?.upgraded ?? a.range?.regular ?? 1
				: a.range?.regular ?? a.range?.upgraded ?? 1;
			const usable = a.trigger === 'onQuery' && !a.used && typeof a.require === 'function';
			let reason = '';
			if (a.used) reason = 'Used this round';
			else if (a.trigger !== 'onQuery') reason = `Trigger: ${a.trigger}`;
			else if (activeCreature.energy < cost) reason = `Need ${cost} energy`;
			else if (usable) {
				try {
					if (!a.require()) reason = 'Requirements not met';
				} catch {
					reason = 'Requirements not met';
				}
			}

			html += `<tr><td>${i + 1}</td><td>${
				a.title || a.abilityName || `Ability ${i}`
			}</td><td>${cost}E</td><td>${range}</td><td>${a.upgraded ? 'Yes' : 'No'}</td><td>${
				usable ? '✓' : '✗'
			}</td><td>${reason || (usable ? 'Yes' : 'No')}</td></tr>`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderStatusTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container || !this.game) return;

		const creatures = this.game.creatures?.filter((c: any) => c && !c.dead && !c.temp) || [];
		let html = `
			<table class="companion-table">
				<thead>
					<tr><th>Creature</th><th>Status Effects</th></tr>
				</thead>
				<tbody>
		`;

		creatures.forEach((c: any) => {
			const effects: string[] = [];
			if (c.status?.frozen) effects.push('Frozen');
			if (c.status?.cryostasis) effects.push('Cryostasis');
			if (c.status?.dizzy) effects.push('Dizzy');
			if (c.materializationSickness) effects.push('Materialization Sickness');
			if (c._brbActive) effects.push('BRB (Gooey Body)');
			if (c.protectedFromFatigue) effects.push('Fatigue Immune');
			c.effects?.forEach((e: any) => {
				if (e.name) effects.push(e.name);
			});

			html += `<tr><td>${c.name} (${c.type})</td><td>${effects.join(', ') || 'None'}</td></tr>`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderRecentEventsTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container || !this.game) return;

		const eventLog = this.game.eventLog || [];
		const recent = eventLog.slice(-10).reverse();

		let html = `
			<table class="companion-table">
				<thead>
					<tr><th>Round</th><th>Turn</th><th>Event</th><th>Details</th></tr>
				</thead>
				<tbody>
		`;

		recent.forEach((e: any) => {
			html += `<tr><td>${e.round || '?'}</td><td>${e.turn || '?'}</td><td>${e.type}</td><td>${
				e.details || ''
			}</td></tr>`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderQueueTable(): void {
		const $container = this.$overlay?.find('.companion-tables-container');
		if (!$container || !this.game?.queue) return;

		const queueArray = (this.game.queue as any)._queue || (this.game.queue as any).queue || [];
		let html = `
			<table class="companion-table">
				<thead>
					<tr><th>#</th><th>Creature</th><th>Type</th><th>Team</th></tr>
				</thead>
				<tbody>
		`;

		queueArray.slice(0, 15).forEach((entry: any, i: number) => {
			if (!entry?.creature) return;
			const c = entry.creature;
			if (c.dead || c.temp) return;
			html += `<tr><td>${i + 1}</td><td>${c.name}</td><td>${c.type}</td><td>${c.team}</td></tr>`;
		});

		html += '</tbody></table>';
		$container.html(html);
	}

	private renderSettingsIfNeeded(): void {
		if (!this.$settingsPanel) return;

		const currentProvider = this.providerSettings?.provider || 'openai';

		let html = `
			<div class="settings-section">
				<div class="setting-row-group">
				<div class="setting-row">
					<label>Model Provider</label>
					<select id="companion-provider-select">
		`;

		const providerOrder = Object.keys(DEFAULT_PROVIDERS)
			.filter((k) => k !== 'custom')
			.sort((a, b) =>
				(DEFAULT_PROVIDERS[a as LLMProvider]?.name || a).localeCompare(
					DEFAULT_PROVIDERS[b as LLMProvider]?.name || b,
				),
			)
			.concat('custom');

		providerOrder.forEach((key) => {
			if (key === 'custom') html += `<option disabled>──────────</option>`;
			html += `<option value="${key}" ${key === currentProvider ? 'selected' : ''}>${
				DEFAULT_PROVIDERS[key as LLMProvider]?.name || key
			}</option>`;
		});

		html += `
					</select>
				</div>
				<div class="setting-row">
					<label>Model</label>
					<div style="position:relative;">
						<input type="text" id="companion-model-select" list="companion-model-list" value="${
							this.providerSettings?.model || DEFAULT_PROVIDERS[currentProvider]?.defaultModel || ''
						}" placeholder="model id" style="padding-right:32px;width:100%;">
						<button type="button" id="companion-fetch-models" title="Fetch available models" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;padding:0;font-size:18px;color:inherit;">↻</button>
					</div>
					<datalist id="companion-model-list">
						${(DEFAULT_PROVIDERS[currentProvider]?.models || [])
							.map((m) => `<option value="${m}"></option>`)
							.join('')}
					</datalist>
				</div>
				</div>
				<div class="setting-row" id="companion-base-url-row" style="display:none;">
					<label>Base URL</label>
					<input type="text" id="companion-base-url" placeholder="https://your-endpoint.example/v1" value="${
						this.providerSettings?.baseUrl || ''
					}">
				</div>
				<div class="setting-row-group">
				<div class="setting-row">
					<label>Temperature</label>
					<div class="number-field">
						<input type="number" id="companion-temperature" min="0" max="2" step="0.1" value="${
							this.providerSettings?.temperature || 0.1
						}">
						<span class="number-arrows">
							<button type="button" class="number-arrow" data-target="#companion-temperature" data-step="0.1" data-dir="1" aria-label="Increase temperature"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 5L5 1L9 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
							<button type="button" class="number-arrow" data-target="#companion-temperature" data-step="0.1" data-dir="-1" aria-label="Decrease temperature"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1L5 5L9 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
						</span>
					</div>
				</div>
				<div class="setting-row">
					<label>Max Tokens</label>
					<div class="number-field">
						<input type="number" id="companion-max-tokens" min="100" max="4000" value="${
							this.providerSettings?.maxTokens || 500
						}">
						<span class="number-arrows">
							<button type="button" class="number-arrow" data-target="#companion-max-tokens" data-step="100" data-dir="1" aria-label="Increase max tokens"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 5L5 1L9 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
							<button type="button" class="number-arrow" data-target="#companion-max-tokens" data-step="100" data-dir="-1" aria-label="Decrease max tokens"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1L5 5L9 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
						</span>
					</div>
				</div>
				<div class="setting-row">
					<label>Timeout (ms)</label>
					<div class="number-field">
						<input type="number" id="companion-timeout" min="5000" max="60000" value="${
							this.providerSettings?.timeoutMs || 15000
						}">
						<span class="number-arrows">
							<button type="button" class="number-arrow" data-target="#companion-timeout" data-step="1000" data-dir="1" aria-label="Increase timeout"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 5L5 1L9 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
							<button type="button" class="number-arrow" data-target="#companion-timeout" data-step="1000" data-dir="-1" aria-label="Decrease timeout"><svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1L5 5L9 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
						</span>
					</div>
				</div>
				</div>
				<div class="settings-free-links" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;justify-content:center;">
					<button type="button" class="dark-priest-settings-btn" data-free-key="openrouter" title="Get a free API key">OpenRouter</button>
					<button type="button" class="dark-priest-settings-btn" data-free-key="google" title="Get a free API key">Google AI Studio</button>
					<button type="button" class="dark-priest-settings-btn" data-free-key="groq" title="Get a free API key">Groq</button>
					<button type="button" class="dark-priest-settings-btn" data-free-key="atlascloud" title="Get an API key">Atlas Cloud</button>
				</div>
			</div>
		`;

		this.$settingsPanel.html(html);

		this.bindSettingsEvents();
		this.updateBaseUrlRowVisibility();
		this.$overlay
			?.find('#companion-fetch-models')
			.toggle(
				['openai', 'anthropic', 'groq', 'openrouter', 'atlascloud', 'custom'].includes(
					currentProvider,
				),
			);
		this.applySettingsConfigState();

		// Auto-fetch available models for providers that expose /models,
		// so the user never has to click refresh manually.
		const storedKey = this.providerSettings?.apiKey;
		if (
			storedKey &&
			['openai', 'anthropic', 'groq', 'openrouter', 'atlascloud', 'custom'].includes(
				currentProvider,
			) &&
			(currentProvider !== 'custom' || this.providerSettings?.baseUrl)
		) {
			window.setTimeout(() => {
				this.$overlay?.find('#companion-fetch-models').trigger('click');
			}, 0);
		}
	}

	private updateBaseUrlRowVisibility(): void {
		const provider = this.$overlay?.find('#companion-provider-select')?.val() as string | undefined;
		this.$overlay?.find('#companion-base-url-row').toggle(provider === 'custom');
		this.updateChatInputState();
	}

	private applySettingsConfigState(): void {
		this.$overlay?.find('.companion-settings-container').show();
		this.updateChatInputState();
	}

	private bindSettingsEvents(): void {
		const $providerSelect = this.$overlay?.find('#companion-provider-select');
		const $modelSelect = this.$overlay?.find('#companion-model-select');

		$providerSelect?.on('change', (e) => {
			e.stopPropagation();
			const provider = $providerSelect.val() as LLMProvider;
			const models = DEFAULT_PROVIDERS[provider]?.models || [];
			const $datalist = this.$overlay?.find('#companion-model-list');
			$datalist?.empty();
			models.forEach((m) => $datalist?.append(`<option value="${m}"></option>`));
			const supportsFetch = [
				'openai',
				'anthropic',
				'groq',
				'openrouter',
				'atlascloud',
				'custom',
			].includes(provider);
			this.$overlay?.find('#companion-fetch-models').toggle(supportsFetch);
			this.updateBaseUrlRowVisibility();
		});
		this.$overlay?.find('#companion-fetch-models').on('click', async (e) => {
			e.stopPropagation();
			const provider = $providerSelect?.val() as LLMProvider;
			const apiKey = this.$overlay?.find('#companion-api-key').val() as string;
			const key = apiKey || this.providerSettings?.apiKey || '';
			const base =
				provider === 'openai'
					? 'https://api.openai.com/v1'
					: provider === 'anthropic'
					? 'https://api.anthropic.com/v1'
					: provider === 'groq'
					? 'https://api.groq.com/openai/v1'
					: provider === 'openrouter'
					? 'https://openrouter.ai/api/v1'
					: provider === 'atlascloud'
					? 'https://api.atlascloud.ai/v1'
					: provider === 'custom'
					? (this.$overlay?.find('#companion-base-url').val() as string)?.trim() ||
					  this.providerSettings?.baseUrl ||
					  ''
					: '';
			if (!base) {
				this.showSettingsStatus(
					provider === 'custom'
						? 'Set the Base URL above first, then fetch models.'
						: 'Model fetch not supported for this provider.',
					'error',
				);
				return;
			}
			if (!key && provider !== 'openrouter') {
				this.showSettingsStatus(
					'Paste your API key in the chat input below first, then refresh the models.',
					'error',
				);
				return;
			}
			try {
				const headers: Record<string, string> =
					provider === 'anthropic'
						? {
								'x-api-key': key,
								'anthropic-version': '2023-06-01',
								// Required for direct browser calls, otherwise
								// Anthropic CORS-blocks the request entirely.
								'anthropic-dangerous-direct-browser-access': 'true',
						  }
						: { Authorization: `Bearer ${key}` };
				const res = await fetch(`${base}/models`, { headers });
				if (!res.ok) {
					const errData: any = await res.json().catch(() => null);
					const serverMessage =
						typeof errData?.error?.message === 'string' ? errData.error.message : '';
					throw new Error(
						`HTTP ${res.status}${serverMessage ? `: ${serverMessage.slice(0, 160)}` : ''}`,
					);
				}
				const data: any = await res.json();
				const ids: string[] = (data?.data || [])
					.map((m: any) => m?.id)
					.filter((x: any) => typeof x === 'string');
				// Some compatible endpoints answer with {models:[{name}|string]}.
				(data?.models || []).forEach((m: any) => {
					const id = (typeof m === 'string' ? m : m?.name || m?.id || '').replace(/^models\//, '');
					if (id) ids.push(id);
				});
				const $datalist = this.$overlay?.find('#companion-model-list');
				$datalist?.empty();
				ids.forEach((id) => $datalist?.append(`<option value="${id}"></option>`));
				if (ids.length && !$modelSelect?.val()) $modelSelect?.val(ids[0]);
				this.showSettingsStatus(`Loaded ${ids.length} models.`, 'success');
			} catch (err) {
				this.showSettingsStatus(
					`Could not fetch models: ${err instanceof Error ? err.message : String(err)}`,
					'error',
				);
			}
		});
		this.$overlay
			?.find('#companion-temperature')
			.on('input focus click keydown keyup', (e) => e.stopPropagation());
		this.$overlay
			?.find('#companion-max-tokens')
			.on('input focus click keydown keyup', (e) => e.stopPropagation());
		this.$overlay
			?.find('#companion-timeout')
			.on('input focus click keydown keyup', (e) => e.stopPropagation());
		this.$overlay
			?.find('#companion-base-url')
			.on('input focus click keydown keyup', (e) => e.stopPropagation());
		// Custom up/down chevrons for the number fields (native spinners
		// are hidden in CSS): step the target input within its min/max.
		this.$overlay?.find('.number-arrow').on('click', (e) => {
			e.stopPropagation();
			const $btn = $j(e.currentTarget);
			const $input = this.$overlay?.find($btn.data('target') as string);
			if (!$input?.length) return;
			const step = parseFloat($btn.data('step') as string) || 1;
			const dir = parseInt($btn.data('dir') as string, 10) || 1;
			const current = parseFloat($input.val() as string);
			let next = (Number.isFinite(current) ? current : 0) + step * dir;
			const min = parseFloat($input.attr('min') ?? '');
			const max = parseFloat($input.attr('max') ?? '');
			if (Number.isFinite(min)) next = Math.max(min, next);
			if (Number.isFinite(max)) next = Math.min(max, next);
			next = Math.round(next / step) * step;
			const decimals = (String(step).split('.')[1] || '').length;
			$input.val(step < 1 ? next.toFixed(decimals) : String(Math.round(next)));
			$input.trigger('input').trigger('change');
		});
		const freeKeyUrls: Record<string, string> = {
			openrouter: 'https://openrouter.ai/keys',
			google: 'https://aistudio.google.com/apikey',
			groq: 'https://console.groq.com/keys',
			atlascloud:
				'https://console.atlascloud.ai/api-keys?utm_source=github&utm_medium=link&utm_campaign=AncientBeast',
		};
		this.$overlay?.find('[data-free-key]').on('click', (e) => {
			e.stopPropagation();
			const key = $j(e.currentTarget).data('free-key') as string;
			const url = freeKeyUrls[key];
			if (url) window.open(url, '_blank', 'noopener');
		});
	}

	private async acceptApiKeyFromChat(apiKey: string): Promise<void> {
		const $providerSelect = this.$overlay?.find('#companion-provider-select');
		const $modelSelect = this.$overlay?.find('#companion-model-select');
		const provider =
			($providerSelect?.val() as LLMProvider) || this.providerSettings?.provider || 'openai';
		// For the Custom provider the chat textarea doubles as the Base URL
		// field: pasting an https:// URL there stores it as the endpoint
		// path instead of treating it as an API key.
		const trimmedKey = apiKey.trim();
		if (provider === 'custom' && /^https?:\/\/\S+$/i.test(trimmedKey)) {
			const base: ProviderSettings = this.providerSettings ?? {
				provider,
				model: DEFAULT_PROVIDERS[provider]?.defaultModel || '',
				apiKey: '',
				temperature: 0.1,
				maxTokens: 500,
				timeoutMs: 15000,
			};
			const updated: ProviderSettings = { ...base, provider, baseUrl: trimmedKey };
			saveProviderSettings(updated);
			this.providerSettings = updated;
			this.$overlay?.find('#companion-base-url').val(trimmedKey);
			this.$chatInput?.val('');
			this.showSettingsStatus(`Base URL saved: ${trimmedKey}. Now paste your API key.`, 'success');
			return;
		}
		const readNumber = (selector: string, fallback: number): number => {
			const value = parseFloat(this.$overlay?.find(selector).val() as string);
			return Number.isFinite(value) && value > 0 ? value : fallback;
		};
		const settings: ProviderSettings = {
			provider,
			model:
				($modelSelect?.val() as string) ||
				this.providerSettings?.model ||
				DEFAULT_PROVIDERS[provider]?.defaultModel ||
				'',
			apiKey,
			temperature: readNumber('#companion-temperature', this.providerSettings?.temperature || 0.1),
			maxTokens: Math.round(
				readNumber('#companion-max-tokens', this.providerSettings?.maxTokens || 500),
			),
			timeoutMs: Math.round(
				readNumber('#companion-timeout', this.providerSettings?.timeoutMs || 15000),
			),
			baseUrl:
				provider === 'custom'
					? (this.$overlay?.find('#companion-base-url').val() as string)?.trim() || undefined
					: undefined,
		};

		const { valid, errors } = validateProviderSettings(settings);
		if (!valid) {
			const message = `I could not use that API key: ${errors.join(
				', ',
			)}. Adjust the provider and model above, then paste a valid key in the chat input and send again.`;
			this.addAssistantMessage(message);
			this.showSettingsStatus(message, 'error');
			return;
		}

		this.addAssistantMessage('Testing your API key...', true);
		this.showSettingsStatus('Testing your API key...', 'info');
		const test = await testProviderApiKey(settings);
		if (!test.ok) {
			const message = `That API key did not validate: ${test.message} Paste a valid key for the selected provider, then send it again — nothing was saved.`;
			this.addAssistantMessage(message);
			this.showSettingsStatus(
				`API key did not validate: ${test.message} Nothing was saved.`,
				'error',
			);
			return;
		}

		saveProviderSettings(settings);
		this.providerSettings = settings;
		if (this.botController && this.botController.isLLMBotEnabled?.()) {
			this.botController.enableLLMBot({ provider: settings, fallbackToDeterministic: true });
		}
		// Never echo the key into the chat log or keep it in the input.
		this.$chatInput?.val('');
		this.updateChatInputState();
		this.switchTab('chat');
		this.addAssistantMessage(
			'API key verified and saved — now we can talk. Ask me about the match, the queue, threats, or anything else!',
		);
	}

	private setupSummaryText(): string {
		const form = typeof document !== 'undefined' ? document.querySelector('#gameSetup') : null;
		if (!form) {
			return 'I can help configure your match! What would you like to adjust? Idle Demo, plasma points, active units, turn time, ability upgrades, or game mode (1v1 vs 2v2)?';
		}
		const checkedLabel = (name: string): string | null => {
			const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
			if (input) {
				return input.labels?.[0]?.textContent?.trim() || input.value;
			}

			const select = form.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
			return select?.selectedOptions[0]?.text.trim() || select?.value || null;
		};
		const playerColorNames = ['Red', 'Blue', 'Green', 'Orange'];
		const players = [...form.querySelectorAll<HTMLInputElement>('input[name="players"]:checked')]
			.map((input) => playerColorNames[Number(input.value)])
			.join(', ');
		const lines: string[] = [];
		const mode = checkedLabel('gameMode');
		if (mode) lines.push(`• Game mode: ${mode}${players ? ` (${players})` : ''}`);
		const plasma = checkedLabel('plasmaPoints');
		if (plasma) lines.push(`• Plasma points: ${plasma}`);
		const idleDemo = checkedLabel('idleDemo');
		if (idleDemo) lines.push(`• Idle Demo: ${idleDemo}`);
		const activeUnits = checkedLabel('activeUnits');
		if (activeUnits) lines.push(`• Active units (Psyhelm limit): ${activeUnits}`);
		const upgrades = checkedLabel('abilityUpgrades');
		if (upgrades) lines.push(`• Ability upgrades: ${upgrades}`);
		const turnTime = checkedLabel('turnTime');
		if (turnTime) lines.push(`• Turn time: ${turnTime}`);
		const timePool = checkedLabel('timePool');
		if (timePool) lines.push(`• Time pools: ${timePool}`);
		if (!lines.length) {
			return 'I can help configure your match! What would you like to adjust? Idle Demo, plasma points, active units, turn time, ability upgrades, or game mode (1v1 vs 2v2)?';
		}
		return [
			"Here's your current setup from the pre-match screen:",
			'',
			...lines,
			'',
			'Tell me what you\'d like to adjust — Idle Demo, plasma points, active units, turn time, ability upgrades, or game mode (1v1 vs 2v2) — and I\'ll apply it to the pre-match screen right away, like "set plasma to 60"!',
		].join('\n');
	}

	private applySetupChange(text: string): string | null {
		const form = typeof document !== 'undefined' ? document.querySelector('#gameSetup') : null;
		if (!form) return null;
		const num = SANDBOX_NUMBER_TOKEN;
		const changeVerb =
			/\b(set|make|change|switch|turn|enable|disable|put|use|give|raise|lower|increase|decrease)\b/.test(
				text,
			);
		const valueFrom = (nounSource: string): number | undefined => {
			const sep = new RegExp(
				`\\b(?:${nounSource})\\b[^.!?\\n]{0,30}?\\b(?:to|=|:)\\s*(${num})\\b`,
			).exec(text);
			const direct = new RegExp(`\\b(${num})\\s+(?:${nounSource})\\b`).exec(text);
			const verbGated = changeVerb
				? new RegExp(`\\b(?:${nounSource})\\b[^.!?\\n]{0,30}?\\b(${num})\\b`).exec(text)
				: null;
			const raw = sep?.[1] ?? direct?.[1] ?? verbGated?.[1];
			return raw ? sandboxParseNumberToken(raw) : undefined;
		};
		const labelOf = (name: string): string | null => {
			const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
			if (input) {
				return input.labels?.[0]?.textContent?.trim() || input.value || null;
			}

			const select = form.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
			return select?.selectedOptions[0]?.text.trim() || select?.value || null;
		};
		const blockedBySandbox =
			/(enemies|enemy|opponents|opponent|surround|stationary|dummies|each player|every player|all players|infinite energy|no cooldowns?|next to|beside)/.test(
				text,
			);
		const applyValue = (
			name: string,
			value: number | undefined,
			allowed: number[],
			settingLabel: string,
			pretty: string,
			allowedText: string,
		): string | null => {
			if (value === undefined) return null;
			if (blockedBySandbox) return null;
			if (!allowed.includes(value)) {
				return `I can't set ${settingLabel} to ${value} — the pre-match screen offers ${allowedText}. I left it at ${
					labelOf(name) ?? 'its current value'
				}.`;
			}
			const field =
				form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`) ??
				form.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
			if (
				!field ||
				(field instanceof HTMLSelectElement && !field.querySelector(`[value="${value}"]`))
			) {
				return `That option isn't on the pre-match screen, so I left ${settingLabel} unchanged.`;
			}
			const was = labelOf(name);
			if (field instanceof HTMLSelectElement) {
				field.value = String(value);
			} else {
				field.checked = true;
			}
			field.dispatchEvent(new Event('change', { bubbles: true }));
			field.dispatchEvent(new Event('input', { bubbles: true }));
			return `Done — ${pretty}.${
				was ? ` (was ${was})` : ''
			} Say "start" when you're happy with the setup and I'll start the match.`;
		};

		if (/\b(set|make|change|switch|use)\b/.test(text)) {
			if (/\b2\s*(?:v|vs\.?|versus|on)\s*2\b|\b(?:4|four)\s*players?\b/.test(text)) {
				const result = applyValue(
					'gameMode',
					4,
					[2, 4],
					'the game mode',
					'game mode set to 2vs2',
					'1v1 or 2vs2',
				);
				if (result) return result;
			}
			if (/\b1\s*(?:v|vs\.?|versus|on)\s*1\b|\b(?:2|two)\s*players?\b/.test(text)) {
				const result = applyValue(
					'gameMode',
					2,
					[2, 4],
					'the game mode',
					'game mode set to 1v1',
					'1v1 or 2vs2',
				);
				if (result) return result;
			}
		}

		const plasma = valueFrom('plasma(?:\\s+points?)?');
		const plasmaResult = applyValue(
			'plasmaPoints',
			plasma,
			[10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
			'plasma points',
			`plasma points set to ${plasma}`,
			'10, 20, 30, 40, 50, 60, 70, 80, 90 or 100',
		);
		if (plasmaResult) return plasmaResult;

		const activeUnits = valueFrom('active\\s*units?|psyhelm(?:\\s+limit)?');
		const activeResult = applyValue(
			'activeUnits',
			activeUnits,
			[1, 2, 3, 4, 5, 6, 7],
			'active units',
			`active units set to ${activeUnits}`,
			'1 to 7',
		);
		if (activeResult) return activeResult;

		const upgrades = valueFrom('ability\\s*upgrades?|upgrades?');
		if (upgrades !== undefined) {
			const upgradesResult = applyValue(
				'abilityUpgrades',
				upgrades,
				[-1, 5, 4, 3, 2, 1, 0],
				'ability upgrades',
				upgrades === -1
					? 'ability upgrades disabled'
					: upgrades === 0
					? 'ability upgrades enabled'
					: `ability upgrades set to ${upgrades}x`,
				'Disabled, 5x, 4x, 3x, 2x, 1x, or Enabled',
			);
			if (upgradesResult) return upgradesResult;
		} else if (/\bupgrades?\b[^.!?\n]{0,20}\b(off|on)\b/.test(text)) {
			const off = /\bupgrades?\b[^.!?\n]{0,20}\boff\b/.test(text);
			const upgradesResult = applyValue(
				'abilityUpgrades',
				off ? -1 : 0,
				[-1, 5, 4, 3, 2, 1, 0],
				'ability upgrades',
				off ? 'ability upgrades disabled' : 'ability upgrades enabled',
				'Disabled, 5x, 4x, 3x, 2x, 1x, or Enabled',
			);
			if (upgradesResult) return upgradesResult;
		}

		if (
			/\bturn\s*(?:time|timer)\b[^.!?\n]{0,30}\b(off|unlimited|none)\b/.test(text) ||
			/\bno\s+turn\s*(?:time|timer)\b/.test(text)
		) {
			const turnResult = applyValue(
				'turnTime',
				-1,
				[20, 40, 60, 80, 99, -1],
				'turn time',
				'turn time set to unlimited (∞)',
				'20, 40, 60, 80, 99 seconds, or ∞',
			);
			if (turnResult) return turnResult;
		}
		const turnTime = valueFrom('turn\\s*(?:time|timer)');
		const turnResult = applyValue(
			'turnTime',
			turnTime,
			[20, 40, 60, 80, 99, -1],
			'turn time',
			`turn time set to ${turnTime} seconds`,
			'20, 40, 60, 80, 99 seconds, or ∞',
		);
		if (turnResult) return turnResult;

		if (
			/\btime\s*pools?\b[^.!?\n]{0,30}\b(off|unlimited|none)\b/.test(text) ||
			/\bno\s+time\s*pools?\b/.test(text)
		) {
			const poolResult = applyValue(
				'timePool',
				-1,
				[15, 20, 25, 30, -1],
				'time pools',
				'time pools set to unlimited (∞)',
				'15, 20, 25, 30 minutes, or ∞',
			);
			if (poolResult) return poolResult;
		}
		const timePool = valueFrom('time\\s*pools?');
		const poolResult = applyValue(
			'timePool',
			timePool,
			[15, 20, 25, 30, -1],
			'time pools',
			`time pools set to ${timePool} minutes`,
			'15, 20, 25, 30 minutes, or ∞',
		);
		if (poolResult) return poolResult;

		if (/\bidle[-\s]*demo\b/.test(text) && /\b(on|off|enable|disable)\b/.test(text)) {
			const idleDemoOff = /\boff\b|disable/.test(text);
			const idleDemoResult = applyValue(
				'idleDemo',
				idleDemoOff ? 0 : 1,
				[0, 1],
				'Idle Demo',
				idleDemoOff ? 'Idle Demo turned off' : 'Idle Demo turned on',
				'On or Off',
			);
			if (idleDemoResult) return idleDemoResult;
		}

		return null;
	}

	private sandboxScenarioText(scenario: ParsedSandboxScenario, footer?: string): string {
		const caster = scenario.caster?.name || 'your chosen creature';
		const targetType = scenario.targetName ? `${scenario.targetName} units` : 'balanced dummies';
		const restorationLabel =
			scenario.restoration === 'after-defeat'
				? 'restore after defeat'
				: scenario.restoration === 'after-turn'
				? 'restore after turn'
				: 'no restoration';
		const upgraded = scenario.upgradeAll
			? [...scenario.upgradedAbilities, 'all abilities']
			: scenario.upgradedAbilities;
		const powers: string[] = [];
		if (scenario.powers.infiniteEnergy) powers.push('infinite energy');
		if (scenario.powers.resetCooldowns) powers.push('reset cooldowns');
		if (scenario.powers.disableMaterializationSickness) powers.push('no materialization sickness');
		if (scenario.powers.timersOff) powers.push('timers off');

		const lines = ["Here's a sandbox scenario preview:", ''];
		if (scenario.gameMode)
			lines.push(`• Format: ${scenario.gameMode === 4 ? '2vs2 (4 players)' : '1v1 (2 players)'}`);
		if (scenario.starterCreature)
			lines.push(
				`• Starters: every player starts with ${
					scenario.starterCount && scenario.starterCount > 1 ? `${scenario.starterCount} × ` : 'a '
				}${scenario.starterCreature.name}`,
			);
		if (scenario.starterRandom)
			lines.push(
				`• Starters: every player starts with ${
					scenario.starterCount && scenario.starterCount > 1 ? `${scenario.starterCount} ` : 'a '
				}random unit${scenario.starterLevel ? ` (level ${scenario.starterLevel})` : ''}`,
			);
		else if (scenario.starterCount)
			lines.push(
				`• Starters: every player starts with ${scenario.starterCount} ${
					scenario.starterLevel ? `level ${scenario.starterLevel} ` : ''
				}units`,
			);
		if (scenario.loot)
			lines.push(
				`• Loot: ${
					scenario.loot.fillBoard
						? 'fill the combat location (every empty hex)'
						: `${scenario.loot.count ?? 12} scattered across empty hexes`
				}`,
			);
		if (scenario.traps)
			lines.push(
				`• Fire traps: ${
					scenario.traps.fillBoard
						? 'all over the combat location (every empty hex)'
						: scenario.traps.count
						? `${scenario.traps.count} scorched-ground traps scattered across empty hexes`
						: scenario.traps.fraction
						? `scorched-ground traps across about ${Math.round(
								scenario.traps.fraction * 100,
						  )}% of empty hexes`
						: 'scorched-ground traps scattered across empty hexes'
				}`,
			);
		if (scenario.caster)
			lines.push(
				`• Caster: ${caster} at center${
					upgraded.length ? `, upgraded: ${upgraded.join(', ')}` : ''
				}`,
			);
		if (scenario.targetCount > 0)
			lines.push(
				`• Targets: ${scenario.targetCount} ${targetType}${
					scenario.targetLevel && !scenario.targetName ? ` (level ${scenario.targetLevel})` : ''
				}, ${scenario.placement} placement, ${scenario.behavior}, ${restorationLabel}`,
			);
		lines.push(`• Powers: ${powers.length ? powers.join(', ') : 'normal rules'}`, '');
		lines.push(
			footer ??
				"Set it up in a local match with ability upgrades on and enough plasma/active units for these units, then materialize and position everything as described. Tell me any changes — creature, count, placement, behavior or powers — and I'll revise the preview!",
		);
		return lines.join('\n');
	}

	private async handleSandboxRequest(message: string): Promise<void> {
		const scenario = parseSandboxScenario(message);
		if (
			!scenario.caster &&
			!scenario.starterCreature &&
			!scenario.starterRandom &&
			!scenario.starterCount &&
			!scenario.loot &&
			!scenario.traps
		) {
			this.addAssistantMessage(
				this.sandboxScenarioText(
					scenario,
					'Name the creature you want to play — for example "surround my Impaler with 6 stationary enemies, upgraded Chain Lightning, infinite energy and no cooldowns" — and ask again, and I can set that up for real in a local match!',
				),
			);
			return;
		}
		this.lastSandboxScenario = scenario;
		await this.runSandboxScenario(scenario, false);
	}

	private async runSandboxScenario(scenario: ParsedSandboxScenario, fresh: boolean): Promise<void> {
		const starter = this.sandboxStarter;
		if (!starter) {
			this.addAssistantMessage(this.sandboxScenarioText(scenario));
			return;
		}
		this.addAssistantMessage('Setting up your sandbox scenario…', true);
		try {
			const game = await starter(scenario, { fresh });
			if (!game) {
				this.addAssistantMessage(
					this.sandboxScenarioText(
						scenario,
						'I can only build a sandbox in a local match, not in an online multiplayer match. Set it up manually in a local match as described above.',
					),
				);
				return;
			}
			const summary = await executeSandboxScenario(scenario, game);
			this.setGame(game);
			this.addAssistantMessage(summary);
			this.close();
		} catch (e) {
			const detail = e instanceof Error ? e.message : String(e);
			this.addAssistantMessage(
				`${this.sandboxScenarioText(
					scenario,
				)}\n\nI couldn't finish setting that up (${detail}). You can still build it manually in a local match as described above.`,
			);
		}
	}

	private answerSwampler(message: string): void {
		// Swampler is the basic, deterministic companion: no LLM, no API
		// keys, no provider errors — just setup help, the Creature
		// Browser, tutorial/sandbox guidance, community and history.
		const text = message.toLowerCase();
		if (
			/\b(restart|reset|redo|re-?run)\b[^.!?\n]{0,30}\bsandbox\b|\bsandbox\b[^.!?\n]{0,20}\b(again|restart|reset)\b|\brun it again\b/.test(
				text,
			)
		) {
			if (this.lastSandboxScenario) {
				void this.runSandboxScenario(this.lastSandboxScenario, true);
			} else {
				this.addAssistantMessage(
					'I don\'t have a sandbox scenario to restart yet — describe one first, like "surround my Impaler with 6 stationary enemies", and I\'ll set it up. After that, just ask me to restart the sandbox anytime.',
				);
			}
			return;
		}
		// Bare "start" (or "start the match") on the pre-match screen starts
		// the match with whatever settings are currently on the form — handy
		// right after asking Swampler to tweak setup values.
		if (
			/^\W*(please\s+)?(start|begin|lets\s+go)\W*$/.test(text) ||
			/\b(start|begin)\s+(?:the\s+)?(?:match|game)\b/.test(text)
		) {
			const startButton = document.querySelector<HTMLInputElement>('#startButton');
			const setupForm = document.querySelector('#gameSetup');
			if (startButton && setupForm && this.game?.gameState !== 'playing') {
				if (startButton.disabled) {
					this.addAssistantMessage(
						"I can't start yet — the START button is disabled right now (for example, a multiplayer lobby may still be waiting for players). Finish the setup on the pre-match screen, then ask me to start again.",
					);
				} else {
					this.addAssistantMessage('Starting the match with your current pre-match settings!');
					this.close();
					startButton.click();
				}
			} else if (this.game?.gameState === 'playing') {
				this.addAssistantMessage(
					'A match is already running, so there is nothing to start. Ask me for a sandbox scenario if you want a fresh setup instead!',
				);
			} else {
				this.addAssistantMessage(
					'I can only start the match from the pre-match screen — head there and ask me again.',
				);
			}
			return;
		}
		const setupChange = this.applySetupChange(text);
		if (setupChange) {
			this.addAssistantMessage(setupChange);
			return;
		}
		const unitMatch = this.findUnitForQuestion(text);
		if (
			/(sandbox|scenario|surround|stationary|infinite energy|no cooldown|dummies|free[-\s]?play|each (?:player|team) starts?|every player|all players|next to|beside|in the center|at the center|enemies|enemy|opponents|opponent|\b2\s*(?:v|vs\.?|versus|on)\s*2\b|\b1\s*(?:v|vs\.?|versus|on)\s*1\b|players?\s+(?:starts?|begins?|gets?)\b[^.!?\n]*\bwith\b|(?:starts?|begins?)\s+with\b[^.!?\n]*\b(?:units?|creatures?|beasts?)\b|\b(?:each|every|all|both)\s+(?:players?|teams?)\b[^.!?\n]*\b(?:has|have|having|gets?|given|starts?|begins?)\b|\bplayers?\s+(?:has|have|having)\b)/.test(
				text,
			) ||
			/\b(?:fill|filled|cover|covered|scatter|spawn|place|put|add|full of)\b[^.\n]{0,80}\b(?:drops?|loot)\b/.test(
				text,
			) ||
			/\b(?:drops?|loot)\b[^.\n]{0,80}\b(?:everywhere|all over|board|arena|location|hex)/.test(
				text,
			) ||
			/\btraps?\b[^.!?\n]{0,80}\b(?:everywhere|all over|fill|cover|scatter|place|spawn|board|arena|location|hex|amount|medium|small|large)\b/.test(
				text,
			) ||
			/\b(?:fill|filled|cover|covered|scatter|spawn|place|put|add|start|have|has)\b[^.!?\n]{0,80}\btraps?\b/.test(
				text,
			) ||
			/\b(?:fire|flame|lava|burning|bonfire|scorched(?:-ground)?)\s+traps?\b/.test(text)
		) {
			void this.handleSandboxRequest(message);
		} else if (unitMatch && /\b(?:drops?|loot)\b/.test(text)) {
			this.addAssistantMessage(this.describeUnitLoot(unitMatch));
		} else if (/\b(?:drops?|loot)\b/.test(text)) {
			this.addAssistantMessage(this.lootListText());
		} else if (unitMatch) {
			this.addAssistantMessage(this.describeUnit(unitMatch));
		} else if (/(creature|roster|browser|units?|beasts?)/.test(text)) {
			this.addAssistantMessage(this.creatureRosterText());
		} else if (/(tutorial|learn|how do i play|first match)/.test(text)) {
			this.addAssistantMessage(
				'The tutorial teaches the basics in your first match: materializing units with the Dark Priest, moving around, using abilities and skipping turns with the hourglass — during rounds 1-3 you can also click the round marker to reopen the tutorial steps. To practice against droids, keep Red set to Local, set Blue to Droid, and leave unused Green and Orange slots Closed. Properly read each unit\'s abilities before summoning it — range, cost and effects are listed with every unit. Abilities are also easier to test in a Sandbox: tell Gargo a scenario like "surround my Impaler with 6 stationary enemies" and he will set it up for real in a local match.',
			);
		} else if (/(setup|set up|match|plasma|points|1v1|2v2|game mode|turn time)/.test(text)) {
			this.addAssistantMessage(this.setupSummaryText());
		} else if (/(community|discord|telegram|reddit|hang out|other players)/.test(text)) {
			this.addAssistantMessage(
				'Come hang out with the Ancient Beast community! Players and contributors gather on Discord (https://discord.gg/x78rKen) and in the Telegram group (https://t.me/AncientBeast), and the project also posts updates on Facebook (https://facebook.com/AncientBeast), X/Twitter (https://twitter.com/AncientBeast), Reddit (https://reddit.com/r/AncientBeast) and YouTube (https://youtube.com/AncientBeast).',
			);
		} else if (/(contribute|github|source code|help the project)/.test(text)) {
			this.addAssistantMessage(
				'Ancient Beast is free and open source (CC-BY-SA 4.0 / AGPL-3.0), and contributions are welcome — code, art, music, balance work and translations all help. The source lives on GitHub at https://github.com/FreezingMoon/AncientBeast.',
			);
		} else if (/(history|started|origin|milestone|when was)/.test(text)) {
			this.addAssistantMessage(
				'Ancient Beast is a long-running open-source tactics project started by Dread Knight in the early 2010s. In 2012 the repository gained its first arenas, items and creature artwork; in 2016 the public browser build was reorganized around stable v0.3; after Phaser CE it was modernized onto Phaser 4; and in 2025 it reached Reddit through Devvit. Artwork and audio are CC-BY-SA-4.0 and the code is AGPL-3.0 — source at https://github.com/FreezingMoon/AncientBeast.',
			);
		} else {
			this.addAssistantMessage(GARGO_DEFAULT_REPLY);
		}
	}

	private sendMessage(): void {
		const message = this.$chatInput?.val()?.toString().trim();
		if (!message) return;

		if (message.toLowerCase() === '/settings' || message.toLowerCase() === '/s') {
			if (this.persona !== 'swampler') this.setPersona('swampler');
			this.switchTab('settings');
			this.$chatInput?.val('');
			return;
		}

		if (this.isSettingsActive()) {
			void this.acceptApiKeyFromChat(message);
			return;
		}
		if (this.isDarkPriestAwaitingKey()) {
			// Fallback if the settings panel somehow is not active yet.
			void this.acceptApiKeyFromChat(message);
			return;
		}

		this.switchTab('chat');
		this.addUserMessage(message);
		this.$chatInput?.val('');

		if (this.persona === 'swampler') {
			this.answerSwampler(message);
			return;
		}

		if (!isProviderConfigured(this.providerSettings)) {
			this.addAssistantMessage(
				'Please add a model API key first (switch to the Dark Priest and type it into the chat input) if you want model replies. I can still help with deterministic features like the Creature Browser and game setup!',
			);
			return;
		}

		this.addAssistantMessage('Thinking...', true);
		void this.askProvider();
	}

	private async askProvider(): Promise<void> {
		const settings = loadProviderSettings() || this.providerSettings;
		if (!settings) return;

		const matchRunning = !!this.game && this.game.gameState === 'playing';
		const onlineMultiplayer = !!this.game?.multiplayer;
		const activeCreatureName = this.game?.activeCreature?.name || 'none';
		const matchContext = matchRunning
			? onlineMultiplayer
				? ` A match is currently running online (active creature: ${activeCreatureName}). This is an online multiplayer match, so give only factual information — rules, abilities, creature stats, setup and project help — and never tactical advice, move recommendations, threat analysis or positioning tips for the live game.`
				: ` A match is currently running (active creature: ${activeCreatureName}). Local tactical recco: ${buildReccoText(
						this.game as any,
				  )}`
			: ' No match is currently running, so do not invent live tables or board stats; if asked about tables, say they are only available in-game.';
		const system = `You are the Dark Priest, Ancient Beast's advanced tactics companion.${matchContext} Keep answers concise and useful.`;

		try {
			const reply = await callProviderChat(settings, [
				{ role: 'system', content: system },
				...this.getActiveChatHistory(),
			]);
			this.addAssistantMessage(
				reply ||
					'The provider returned an empty reply. Try rephrasing, or check the model in the model settings.',
			);
		} catch (e) {
			const detail = e instanceof Error ? e.message : String(e);
			this.addAssistantMessage(
				`Model request failed (${detail}). Check your API key and provider/model in the model settings, then try again.`,
			);
		}
	}

	private addUserMessage(content: string): void {
		this.$panel?.addClass('has-messages');
		this.$chatMessages?.append(`<div class="chat-message user">${this.escapeHtml(content)}</div>`);
		this.scrollChatToBottom();
	}

	private addAssistantMessage(content: string, isLoading = false): void {
		this.$panel?.addClass('has-messages');
		const $loading = this.$chatMessages?.find('.chat-message.assistant.loading');
		if ($loading?.length) {
			$loading.removeClass('loading').html(this.linkify(this.escapeHtml(content)));
		} else {
			this.$chatMessages?.append(
				`<div class="chat-message assistant ${isLoading ? 'loading' : ''}">${this.linkify(
					this.escapeHtml(content),
				)}</div>`,
			);
		}
		this.scrollChatToBottom();
	}

	private linkify(escapedText: string): string {
		return escapedText.replace(/https?:\/\/[^\s<]+/g, (url) => {
			const trailing = url.match(/[.,;:!?)]+$/u)?.[0] || '';
			const clean = trailing ? url.slice(0, -trailing.length) : url;
			return `<a href="${clean}" target="_blank" rel="noopener">${clean}</a>${trailing}`;
		});
	}

	private scrollChatToBottom(): void {
		const el = this.$chatMessages?.[0];
		if (el) el.scrollTop = el.scrollHeight;
	}

	private escapeHtml(text: string): string {
		const div = document.createElement('div');
		div.textContent = text;
		return div.innerHTML;
	}

	private ensureInitialGargoMessage(): void {
		if (
			this.context !== 'pre-match' ||
			this.persona !== 'swampler' ||
			!this.$chatMessages ||
			this.$chatMessages.children('.chat-message').length > 0
		) {
			return;
		}
		this.addAssistantMessage(GARGO_DEFAULT_REPLY);
	}

	/** Local matches pause while the companion is open so turn timers and bot
	 * decisions cannot run away mid-conversation. Online games never pause. */
	private pauseLocalGameForCompanion(): void {
		const game = this.game;
		if (
			!game ||
			game.gameState !== 'playing' ||
			game.multiplayer ||
			game.pause ||
			game.freezedInput
		) {
			return;
		}
		try {
			game.togglePause?.();
			if (!game.pause) return;
			this.pausedByCompanion = true;
			game.botController?.stop?.();
		} catch {
			this.pausedByCompanion = false;
		}
	}

	private resumeLocalGameFromCompanion(): void {
		if (!this.pausedByCompanion) return;
		this.pausedByCompanion = false;
		const game = this.game;
		if (!game) return;
		try {
			if (game.pause) game.togglePause?.();
			if (game.pause) {
				// togglePause() only unpauses while freezedInput is still set;
				// animation callbacks that finished during the pause clear it,
				// which would leave the game stuck paused. Force the same
				// unpause togglePause would have done.
				game.pause = false;
				game.freezedInput = false;
				const pauseStart = (game as any).pauseStartTime;
				if (pauseStart) {
					game.pauseTime = (game.pauseTime ?? 0) + (Date.now() - new Date(pauseStart).valueOf());
				}
				$j('#pause').remove();
				game.startTimer?.();
			}
			if (game.gameState === 'playing' && game.botController?.isBotTurn?.()) {
				game.botController.startTurn?.(game.activeCreature);
			}
		} catch {
			// best effort: the player can always unpause manually
		}
	}

	open(options?: CompanionViewOpenOptions): void {
		if (this.isOpen) return;
		if (options?.mode) {
			this.mode = options.mode;
		}
		if (options && 'onClose' in options) {
			this.onClose = options.onClose ?? undefined;
		}
		if (options && 'sandboxStarter' in options) {
			this.sandboxStarter = options.sandboxStarter ?? null;
		}
		this.providerSettings = loadProviderSettings();
		this.render();
		const contextChanged = !!options?.context && options.context !== this.context;
		if (options?.context) {
			this.context = options.context;
		}
		if (contextChanged && options?.persona && options.persona !== this.persona) {
			this.setPersona(options.persona);
		}
		// Refresh starter suggestions for the current state (e.g. a match
		// that has since started makes table actions available).
		this.ensureInitialGargoMessage();
		this.renderQuickActions();
		this.renderSettingsIfNeeded();
		this.$overlay?.css('display', 'flex');
		this.$panel?.addClass('open');
		$j('body').addClass('companion-overlay-open');
		this.isOpen = true;
		this.pauseLocalGameForCompanion();
		this.focusChatInput();
	}

	close(): void {
		if (!this.isOpen) return;
		this.$overlay?.hide();
		this.$panel?.removeClass('open');
		$j('body').removeClass('companion-overlay-open');
		this.isOpen = false;
		this.resumeLocalGameFromCompanion();
		this.onClose?.();
	}

	destroy(): void {
		this.hideSettingsBalloon();
		this.close();
		this.context = null;
		this.$overlay?.remove();
		this.$overlay = null;
		this.$panel = null;
		this.$chatMessages = null;
		this.$chatInput = null;
		this.$settingsPanel = null;
		this.$quickActions = null;
		this.$menuBtn = null;
		this.$contextBtn = null;
	}

	isOpenState(): boolean {
		return this.isOpen;
	}

	setGame(game: any): void {
		this.game = game;
	}

	setBotController(botController: BotController): void {
		this.botController = botController;
	}

	setSandboxStarter(starter: SandboxStarter | null): void {
		this.sandboxStarter = starter;
	}
}

const SANDBOX_SIN_REALMS = new Set(['A', 'E', 'G', 'L', 'P', 'S', 'W']);

interface SandboxUnitDataEntry {
	name?: string;
	realm?: string;
	level?: number | string;
	size?: number;
	type?: string;
	playable?: unknown;
	loot?: { name: string } & Record<string, unknown>;
	ability_info?: Array<{ title?: string }>;
}

function sandboxUnitRef(unit: SandboxUnitDataEntry): SandboxUnitRef {
	return {
		name: unit.name || '',
		type: unit.type || `${unit.realm}${unit.level}`,
		size: Number(unit.size) || 1,
		level: Number(unit.level) || 0,
	};
}

function sandboxUnitNameForms(name: string): string[] {
	const lower = name.toLowerCase();
	const forms = [lower];
	if (/(?:s|x|z|ch|sh)$/.test(lower)) forms.push(`${lower}es`);
	else if (/[^aeiou]y$/.test(lower)) forms.push(`${lower.slice(0, -1)}ies`);
	else forms.push(`${lower}s`);
	return forms;
}

function sandboxTextIndexOfUnitName(text: string, name: string): number {
	let best = -1;
	for (const form of sandboxUnitNameForms(name)) {
		const idx = text.indexOf(form);
		if (idx >= 0 && (best < 0 || idx < best)) best = idx;
	}
	return best;
}

const SANDBOX_SMALL_WORDS = 'one|two|three|four|five|six|seven|eight|nine';
const SANDBOX_TEEN_WORDS =
	'ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen';
const SANDBOX_TENS_WORDS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const SANDBOX_ORDINAL_SMALL_WORDS = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth';
const SANDBOX_ORDINAL_TEEN_WORDS =
	'tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth';
const SANDBOX_ORDINAL_TENS_WORDS =
	'twentieth|thirtieth|fortieth|fiftieth|sixtieth|seventieth|eightieth|ninetieth';
const SANDBOX_NUMBER_TOKEN = [
	'\\d+(?:st|nd|rd|th)?',
	'[ivxlcdm]+',
	`(?:${SANDBOX_TENS_WORDS})(?:[-\\s]+(?:${SANDBOX_SMALL_WORDS}|${SANDBOX_ORDINAL_SMALL_WORDS}))?`,
	`(?:${SANDBOX_SMALL_WORDS}|${SANDBOX_TEEN_WORDS})\\s+hundred(?:\\s+(?:and\\s+)?(?:${SANDBOX_TENS_WORDS}(?:[-\\s]+${SANDBOX_SMALL_WORDS})?|${SANDBOX_TEEN_WORDS}|${SANDBOX_SMALL_WORDS}))?`,
	'hundred',
	'dozen',
	SANDBOX_ORDINAL_TENS_WORDS,
	`(?:${SANDBOX_TEEN_WORDS}|${SANDBOX_SMALL_WORDS}|${SANDBOX_ORDINAL_TEEN_WORDS}|${SANDBOX_ORDINAL_SMALL_WORDS})`,
].join('|');
const SANDBOX_ORDINAL_TOKEN = [
	'\\d+(?:st|nd|rd|th)',
	`(?:${SANDBOX_TENS_WORDS})[-\\s]+(?:${SANDBOX_ORDINAL_SMALL_WORDS})`,
	SANDBOX_ORDINAL_TENS_WORDS,
	`(?:${SANDBOX_ORDINAL_TEEN_WORDS}|${SANDBOX_ORDINAL_SMALL_WORDS})`,
].join('|');
const SANDBOX_NUMBER_WORD_VALUES: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10,
	eleven: 11,
	twelve: 12,
	thirteen: 13,
	fourteen: 14,
	fifteen: 15,
	sixteen: 16,
	seventeen: 17,
	eighteen: 18,
	nineteen: 19,
	twenty: 20,
	thirty: 30,
	forty: 40,
	fifty: 50,
	sixty: 60,
	seventy: 70,
	eighty: 80,
	ninety: 90,
	first: 1,
	second: 2,
	third: 3,
	fourth: 4,
	fifth: 5,
	sixth: 6,
	seventh: 7,
	eighth: 8,
	ninth: 9,
	tenth: 10,
	eleventh: 11,
	twelfth: 12,
	thirteenth: 13,
	fourteenth: 14,
	fifteenth: 15,
	sixteenth: 16,
	seventeenth: 17,
	eighteenth: 18,
	nineteenth: 19,
	twentieth: 20,
	thirtieth: 30,
	fortieth: 40,
	fiftieth: 50,
	sixtieth: 60,
	seventieth: 70,
	eightieth: 80,
	ninetieth: 90,
};

function sandboxParseRomanNumber(token: string): number | undefined {
	if (!/^[ivxlcdm]+$/i.test(token)) return undefined;
	if (!/^m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i.test(token)) return undefined;
	const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
	const letters = token.toLowerCase();
	let total = 0;
	for (let i = 0; i < letters.length; i++) {
		const current = values[letters[i]];
		const next = i + 1 < letters.length ? values[letters[i + 1]] : 0;
		total += current < next ? -current : current;
	}
	return total > 0 ? total : undefined;
}

function sandboxParseNumberToken(raw: string): number | undefined {
	const token = raw
		.toLowerCase()
		.trim()
		.replace(/^(?:a|an)\s+/, '')
		.replace(/\bhalf\s+a\s+dozen\b/, 'half dozen')
		.replace(/[-_]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (!token) return undefined;
	if (/^\d+$/.test(token)) return parseInt(token, 10);
	const suffixed = token.match(/^(\d+)(?:st|nd|rd|th)$/);
	if (suffixed) return parseInt(suffixed[1], 10);
	if (token === 'half dozen') return 6;
	if (token === 'dozen') return 12;
	if (/^[ivxlcdm]+$/.test(token)) return sandboxParseRomanNumber(token);
	let current = 0;
	let sawValue = false;
	for (const part of token.split(' ')) {
		if (part === 'and') continue;
		if (part === 'hundred') {
			current = (current || 1) * 100;
			sawValue = true;
			continue;
		}
		if (part === 'thousand') {
			current = (current || 1) * 1000;
			sawValue = true;
			continue;
		}
		if (part === 'dozen') {
			current += 12;
			sawValue = true;
			continue;
		}
		const value = SANDBOX_NUMBER_WORD_VALUES[part];
		if (value === undefined) return undefined;
		current += value;
		sawValue = true;
	}
	return sawValue && current > 0 ? current : undefined;
}

interface SandboxLevelMatch {
	value: number;
	index: number;
	length: number;
}

function sandboxFindLevel(segment: string): SandboxLevelMatch | undefined {
	const pattern = new RegExp(
		`\\b(?:(?:lvl\\.?|lv\\.?|levels?)\\s*[:#\\-_]?\\s*(${SANDBOX_NUMBER_TOKEN})|(${SANDBOX_ORDINAL_TOKEN})\\s*[- ]\\s*(?:levels?|lvl\\.?|lv\\.?)|(${SANDBOX_NUMBER_TOKEN})\\s*-\\s*(?:levels?|lvl\\.?|lv\\.?))\\b`,
		'gi',
	);
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(segment)) !== null) {
		const token = match[1] ?? match[2] ?? match[3];
		const value = token ? sandboxParseNumberToken(token) : undefined;
		if (value === undefined || value < 1 || value > 99) continue;
		const tokenIndex = match[1] ? match.index + match[0].length - token.length : match.index;
		return { value, index: tokenIndex, length: token.length };
	}
	return undefined;
}

interface SandboxCountMatch {
	value: number;
	index: number;
	length: number;
}

function sandboxFindCounts(segment: string, nounSource: string): SandboxCountMatch[] {
	const levelPhrase = `(?:(?:lvl\\.?|lv\\.?|levels?)\\s*[:#\\-_]?\\s*(?:${SANDBOX_NUMBER_TOKEN})|(?:${SANDBOX_NUMBER_TOKEN})\\s*-\\s*(?:levels?|lvl\\.?|lv\\.?))`;
	const gap = `(?:${levelPhrase}\\s+|\\w+(?:[-_]\\w+)*\\s+){0,3}`;
	const patterns = [
		new RegExp(
			`\\b(${SANDBOX_NUMBER_TOKEN})\\b(?:\\s*x\\b)?\\s*(?:${gap})?\\b(?:${nounSource})\\b`,
			'gi',
		),
		new RegExp(`\\bx\\s*(${SANDBOX_NUMBER_TOKEN})\\b\\s*(?:${gap})?\\b(?:${nounSource})\\b`, 'gi'),
	];
	const matches: SandboxCountMatch[] = [];
	for (const pattern of patterns) {
		let match: RegExpExecArray | null;
		while ((match = pattern.exec(segment)) !== null) {
			const raw = match[1];
			const offset = match[0].indexOf(raw);
			const index = match.index + offset;
			const before = segment.slice(0, index);
			if (/(?:lvl\.?|lv\.?|levels?)\s*[:#\-_.]?\s*$/i.test(before)) continue;
			const afterToken = segment.slice(index + raw.length);
			const levelAfter = afterToken.match(
				/^(?:\s*[-_]\s*|\s+)(?:levels?|lvl\.?|lv\.?)\b\s*[:#\-_.]?\s*(\d+(?:st|nd|rd|th)?|[a-z]+(?:[- ][a-z]+)?)?/i,
			);
			if (levelAfter) {
				const nextValue = levelAfter[1] ? sandboxParseNumberToken(levelAfter[1]) : undefined;
				if (nextValue === undefined) continue;
			}
			let value = sandboxParseNumberToken(raw);
			if (value === undefined || value <= 0) continue;
			if (raw.toLowerCase() === 'dozen' && /\bhalf\s+(?:a\s+)?$/i.test(before)) value = 6;
			matches.push({ value, index, length: match[0].length - offset });
		}
	}
	matches.sort((a, b) => a.index - b.index);
	return matches.filter((entry, i, arr) => i === 0 || entry.index !== arr[i - 1].index);
}

/**
 * Deterministic (no LLM) parse of a typed sandbox request into a structured
 * scenario: caster/target creatures resolved against `unitData`, plus count,
 * placement, behavior, restoration, upgrades and meta powers.
 */
export function parseSandboxScenario(message: string): ParsedSandboxScenario {
	const text = message.toLowerCase();
	const units = (
		Array.isArray(unitData) ? unitData : Object.values(unitData)
	) as ReadonlyArray<SandboxUnitDataEntry>;
	const inSinRealms = (unit: SandboxUnitDataEntry): boolean =>
		!!unit.name && !!unit.realm && SANDBOX_SIN_REALMS.has(unit.realm);
	const mentions = units
		.filter(inSinRealms)
		.map((unit) => ({ unit, idx: sandboxTextIndexOfUnitName(text, unit.name || '') }))
		.filter((mention) => mention.idx >= 0);
	const starterWithClause =
		text.match(
			/\b(?:(?:each|every|all|both)\s+)?(?:players?|teams?|everyone|everybody)\b[^.!?\n]*?\b(?:starts?|begins?|gets?|started|began)\b[^.!?\n]*?\bwith\b/,
		) ??
		text.match(/\b(?:each|every|all)\b[^.!?\n]*?\b(?:starts?|begins?|gets?)\b[^.!?\n]*?\bwith\b/);
	const starterHaveClause = text.match(
		/\b(?:(?:each|every|all|both)\s+)?(?:players?|teams?|everyone|everybody)\b[^.!?\n]*?\b(?:has|have|having|gets?|given)\b/,
	);
	const starterSubjectWithClause = text.match(
		/\b(?:each|every|all|both)\s+(?:players?|teams?)\s+with\b/,
	);
	const starterClause = starterWithClause ?? starterHaveClause ?? starterSubjectWithClause;
	const eachPlayerWith = !!starterClause;
	const starterSegmentStart = !starterClause
		? -1
		: starterClause === starterWithClause || starterClause === starterSubjectWithClause
		? starterClause.index + starterClause[0].lastIndexOf('with')
		: starterClause.index +
		  starterClause[0].length -
		  (starterClause[0].match(/\b(?:has|have|having|gets?|given)$/)?.[0].length ?? 0);
	const starterSegment = starterSegmentStart >= 0 ? text.slice(starterSegmentStart) : '';
	const starterUnit = eachPlayerWith
		? units
				.filter(
					(unit) =>
						inSinRealms(unit) && sandboxTextIndexOfUnitName(starterSegment, unit.name || '') >= 0,
				)
				.sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0))[0]
		: undefined;
	const starterRandom =
		eachPlayerWith &&
		!starterUnit &&
		/\brandom\s+(?:units?|creatures?|beasts?)\b/.test(starterSegment);
	// The caster is the possessed creature ("my Impaler ...") when one is
	// named, otherwise the first creature mentioned.
	const casterUnit =
		mentions
			.filter((mention) => text.slice(Math.max(0, mention.idx - 3), mention.idx) === 'my ')
			.sort((a, b) => (b.unit.name?.length || 0) - (a.unit.name?.length || 0))[0]?.unit ??
		[...mentions].sort((a, b) => a.idx - b.idx)[0]?.unit;
	const targetUnit = mentions
		.filter(
			(mention) =>
				mention.unit.name !== casterUnit?.name && mention.unit.name !== starterUnit?.name,
		)
		.sort((a, b) => a.idx - b.idx)[0]?.unit;
	const versusMatch = text.match(
		new RegExp(
			`\\b(${SANDBOX_NUMBER_TOKEN})\\s*(?:v|vs\\.?|versus|on)\\s*(${SANDBOX_NUMBER_TOKEN})\\b`,
			'i',
		),
	);
	const versusA = versusMatch ? sandboxParseNumberToken(versusMatch[1]) : undefined;
	const versusB = versusMatch ? sandboxParseNumberToken(versusMatch[2]) : undefined;
	const playersMatch = text.match(
		new RegExp(`\\b(${SANDBOX_NUMBER_TOKEN})\\b\\s*[- ]?\\s*players?\\b`, 'i'),
	);
	const playersValue = playersMatch ? sandboxParseNumberToken(playersMatch[1]) : undefined;
	const gameMode =
		versusA !== undefined && versusA === versusB && (versusA === 1 || versusA === 2)
			? versusA * 2
			: playersValue === 4
			? 4
			: playersValue === 2
			? 2
			: undefined;

	const starterLevel = starterSegment ? sandboxFindLevel(starterSegment)?.value : undefined;
	const starterNameFormsPattern = starterUnit?.name
		? [...sandboxUnitNameForms(starterUnit.name)]
				.sort((a, b) => b.length - a.length)
				.map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
				.join('|')
		: null;
	const starterNounSource = starterNameFormsPattern
		? `(?:${starterNameFormsPattern})|units?|creatures?|beasts?|dummies`
		: 'units?|creatures?|beasts?|dummies';
	const starterCounts = starterSegment ? sandboxFindCounts(starterSegment, starterNounSource) : [];
	const starterCountMatch = starterCounts[0];
	const starterArticleCount = new RegExp(
		`\\b(?:a|an)\\s+(?:(?:(?:lvl\\.?|lv\\.?|levels?)\\s*[:#\\-_]?\\s*(?:${SANDBOX_NUMBER_TOKEN})|(?:${SANDBOX_NUMBER_TOKEN})\\s*-\\s*(?:levels?|lvl\\.?|lv\\.?))\\s+)?(?:${starterNounSource})\\b`,
	).test(starterSegment);
	const starterCount = starterCountMatch
		? Math.min(20, Math.max(1, starterCountMatch.value))
		: starterArticleCount
		? 1
		: undefined;
	const targetCounts = sandboxFindCounts(
		text,
		'enemies|enemy|targets|target|dummies|dummy|creatures|creature|foes|foe|units|unit|opponents|opponent|beasts|beast',
	);
	const starterGlobalIndex =
		starterCountMatch && starterSegmentStart >= 0
			? starterSegmentStart + starterCountMatch.index
			: -1;
	const targetCountMatch = targetCounts.find((entry) => entry.index !== starterGlobalIndex);
	const targetArticleCount =
		/\b(?:a|an)\s+(?:\w+\s+){0,2}?(?:enemies|enemy|targets|target|dummies|dummy|foes|foe|opponents|opponent)\b/.test(
			text,
		);
	let targetCount = 3;
	if (targetCountMatch) {
		targetCount = Math.min(12, Math.max(1, targetCountMatch.value));
	} else if (targetArticleCount) {
		targetCount = 1;
	}
	const hasExplicitTargetCount = !!targetCountMatch || targetArticleCount;
	const hasExplicitTargets =
		!!targetUnit ||
		hasExplicitTargetCount ||
		/\b(enemies|enemy|targets|target|dummies|dummy|foes|foe|opponents|opponent)\b/.test(text);
	let targetLevelText = text;
	if (starterCountMatch && starterSegmentStart >= 0) {
		const starterEnd = starterSegmentStart + starterCountMatch.index + starterCountMatch.length;
		targetLevelText = `${text.slice(0, starterSegmentStart)} ${text.slice(starterEnd)}`;
	}
	const targetLevel = sandboxFindLevel(targetLevelText)?.value;

	const placementSpecified =
		/surround|around|next to|beside|chain|adjacent|linked|line|row|cluster|group|together|corner|edge|center|centre|middle/.test(
			text,
		);
	const placement: SandboxPlacement = /surround|around|next to|beside/.test(text)
		? 'surround'
		: /chain|adjacent|linked/.test(text)
		? 'adjacent-chain'
		: /line|row/.test(text)
		? 'line'
		: /cluster|group|together/.test(text)
		? 'cluster'
		: /corner/.test(text)
		? 'corner'
		: /edge/.test(text)
		? 'edge'
		: 'center';
	const behavior: SandboxBehavior =
		/stationary|static|stand still|don'?t move|do not move|passive|idle|do nothing|not fight back|never fight|won'?t fight back|don'?t fight back/.test(
			text,
		)
			? 'stationary'
			: /chase|move toward|move towards|advance|come at/.test(text)
			? 'move-toward-caster'
			: /bot|\bai\b|fight back/.test(text)
			? 'bot'
			: 'stationary';
	const restoration: SandboxRestoration = /after defeat|when defeated|respawn/.test(text)
		? 'after-defeat'
		: /after (?:each )?turn|restore|heal/.test(text)
		? 'after-turn'
		: 'none';

	const upgradedAbilities: string[] = [];
	(casterUnit?.ability_info || []).forEach((ability) => {
		if (ability.title && text.includes(ability.title.toLowerCase())) {
			upgradedAbilities.push(ability.title);
		}
	});
	const abilitySlotAfter = text.match(
		new RegExp(`\\b(?:ability|slot)\\s*[-#:]?\\s*(${SANDBOX_NUMBER_TOKEN})\\b`, 'i'),
	);
	const abilitySlotBefore = text.match(
		new RegExp(`\\b(${SANDBOX_ORDINAL_TOKEN})\\s*[- ]\\s*(?:ability|slot)\\b`, 'i'),
	);
	const abilitySlotValueRaw = abilitySlotAfter?.[1] ?? abilitySlotBefore?.[1];
	const abilitySlotValue = abilitySlotValueRaw
		? sandboxParseNumberToken(abilitySlotValueRaw)
		: undefined;
	if (abilitySlotValue && abilitySlotValue >= 1 && abilitySlotValue <= 9)
		upgradedAbilities.push(`ability ${abilitySlotValue}`);
	const upgradeAll =
		/upgraded/.test(text) &&
		!upgradedAbilities.length &&
		/(all|everything|fully|abilities|them|my|your|the)/.test(text);

	const pool = units
		.filter(
			(unit) =>
				inSinRealms(unit) && !!unit.playable && Number(unit.level) >= 1 && Number(unit.level) <= 3,
		)
		.sort(
			(a, b) =>
				String(a.realm).localeCompare(String(b.realm)) ||
				Number(a.level) - Number(b.level) ||
				String(a.name).localeCompare(String(b.name)),
		);
	const firstSin = units.find(inSinRealms);
	const levelTargetPool =
		targetLevel && !targetUnit ? pool.filter((unit) => Number(unit.level) === targetLevel) : pool;
	const targetPool = levelTargetPool.length ? levelTargetPool : pool;
	const targets: SandboxUnitRef[] = [];
	for (let i = 0; i < targetCount; i++) {
		const unit =
			targetUnit ?? (targetPool.length ? targetPool[(i * 3) % targetPool.length] : firstSin);
		if (unit) targets.push(sandboxUnitRef(unit));
	}

	const starterCreature = starterUnit ? sandboxUnitRef(starterUnit) : undefined;
	const lootIntent =
		/\b(?:fill|filled|cover|covered|scatter|spawn|place|put|add|full of)\b[^.\n]*\b(?:drops?|loot|pickups?)\b/.test(
			text,
		) ||
		/\b(?:drops?|loot|pickups?)\b[^.\n]*(?:everywhere|all over|board|arena|location|hex)/.test(
			text,
		);
	const lootFill =
		/\b(?:fill|filled|cover|covered|everywhere|all over|whole board|entire board|whole arena|entire arena|combat location|every hex|all hex(?:es)?|each hex)\b/.test(
			text,
		);
	const lootCounts = sandboxFindCounts(text, 'drops?|loot|pickups?');
	const lootCount = lootCounts[0] ? Math.min(200, Math.max(1, lootCounts[0].value)) : undefined;
	const loot: SandboxLootRequest | undefined = lootIntent
		? { fillBoard: lootFill, count: lootCount }
		: undefined;
	const pureLoot =
		!!loot && !casterUnit && !starterCreature && !starterRandom && !hasExplicitTargets;
	const trapIntent =
		/\btraps?\b/.test(text) &&
		(/\b(?:fill|filled|cover|covered|scatter|spawn|place|put|add|start|have|has|with)\b[^.\n]*\btraps?\b/.test(
			text,
		) ||
			/\btraps?\b[^.\n]*(?:everywhere|all over|board|arena|location|hex|amount|over)/.test(text) ||
			/\b(?:small|little|few|medium|moderate|large|many|huge|lots)\b[^.\n]*\btraps?\b/.test(text) ||
			/\b(?:fire|flame|lava|burning|bonfire)\s+traps?\b/.test(text) ||
			/\bscorched(?:-ground)?\s+traps?\b/.test(text) ||
			/\btraps?\s+(?:all over|everywhere)\b/.test(text));
	const trapFill =
		/\b(?:fill|filled|cover|covered|everywhere|all over|whole board|entire board|whole arena|entire arena|combat location|every hex|all hex(?:es)?|each hex)\b/.test(
			text,
		);
	const trapAmountMatch = text.match(
		/\b(small|little|few|medium|moderate|large|many|huge)\b[^.\n]*\btraps?\b/,
	);
	const trapFractionValues: Record<string, number> = {
		small: 0.15,
		little: 0.15,
		few: 0.15,
		medium: 0.35,
		moderate: 0.35,
		large: 0.6,
		many: 0.6,
		huge: 0.75,
	};
	const trapFraction = trapAmountMatch ? trapFractionValues[trapAmountMatch[1]] : undefined;
	const trapCounts = sandboxFindCounts(text, 'traps?');
	const trapCount = trapCounts[0] ? Math.min(200, Math.max(1, trapCounts[0].value)) : undefined;
	const traps: SandboxTrapRequest | undefined = trapIntent
		? { fillBoard: trapFill, count: trapCount, fraction: trapFill ? undefined : trapFraction }
		: undefined;
	const pureTraps =
		!!traps && !casterUnit && !starterCreature && !starterRandom && !hasExplicitTargets;

	const pureStarter = (!!starterCreature || starterRandom || !!starterCount) && !hasExplicitTargets;
	return {
		caster:
			pureStarter || pureLoot || pureTraps
				? undefined
				: casterUnit
				? sandboxUnitRef(casterUnit)
				: undefined,
		targets: pureStarter || pureLoot || pureTraps ? [] : targets,
		targetCount: pureStarter || pureLoot || pureTraps ? 0 : targetCount,
		targetName: pureStarter || pureLoot || pureTraps ? undefined : targetUnit?.name,
		targetLevel: pureStarter || pureLoot || pureTraps ? undefined : targetLevel,
		gameMode,
		starterCreature,
		starterRandom: starterRandom || undefined,
		starterCount,
		starterLevel,
		loot,
		traps,
		placement,
		placementSpecified,
		behavior,
		restoration,
		upgradedAbilities,
		upgradeAll,
		powers: {
			infiniteEnergy: /infinite energy|unlimited energy|never run out of energy/.test(text),
			resetCooldowns: /no cooldown|without cooldown|reset cooldown|cooldowns off/.test(text),
			disableMaterializationSickness:
				/no sickness|without sickness|no materialization sickness/.test(text),
			timersOff: /timers off|no timers|without timers|untimed/.test(text),
		},
	};
}

async function waitForSandboxGame(game: any, timeoutMs = 30000): Promise<void> {
	const startedAt = Date.now();
	while (Date.now() - startedAt < timeoutMs) {
		const players = game?.players ?? [];
		const priestsReady =
			players.length >= 2 &&
			players.every((player: any) =>
				player?.creatures?.some((creature: any) => creature?.type === '--' && !creature?.dead),
			);
		if (game?.gameState === 'playing' && priestsReady && game?.grid) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error('the match did not start in time');
}

/**
 * Builds a parsed sandbox scenario in a local game: waits for the match,
 * materializes the caster next to the priest, summons the targets by
 * placement, applies upgrades/meta powers, marches move-toward-caster
 * targets on their turns (or auto-skips stationary ones) and installs
 * restoration snapshots when requested. Returns a chat summary for Swampler.
 */
export async function executeSandboxScenario(
	scenario: ParsedSandboxScenario,
	game: any,
): Promise<string> {
	if (
		!scenario.caster &&
		!scenario.starterCreature &&
		!scenario.starterRandom &&
		!scenario.starterCount &&
		!scenario.loot &&
		!scenario.traps
	)
		throw new Error('no caster, starter creature, loot or traps were named');
	if (game?.multiplayer) throw new Error('sandbox scenarios can only be built in a local match');
	await waitForSandboxGame(game);

	const players = game.players.filter((player: any) => !game.isPlayerSlotClosed?.(player.id));
	const casterPlayer = players.find((player: any) => player?.controller !== 'bot') ?? players[0];
	const targetPlayer =
		players.find((player: any) => player !== casterPlayer && player?.controller === 'bot') ??
		players.find((player: any) => player !== casterPlayer) ??
		players[1];
	if (!casterPlayer || !targetPlayer) throw new Error('the match needs two players for a sandbox');

	const setMetaPower = (
		key: 'infiniteEnergy' | 'resetCooldowns' | 'disableMaterializationSickness',
		enabled: boolean,
	) => {
		if (game.metaPowersState) game.metaPowersState[key] = enabled;
		game.channels?.metaPowers?.emit(metaPowerMessage(key), enabled);
	};

	const rows: any[][] = game.grid.hexes;
	const allHexes: any[] = rows.flat().filter(Boolean);
	const maxY = rows.length - 1;
	const maxX = Math.max(...rows.map((row: any[]) => row.length)) - 1;
	const center = { x: Math.floor(maxX / 2), y: Math.floor(maxY / 2) };
	const dist = (a: any, b: any) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
	const dedupe = (hexes: any[]) => [
		...new Map(hexes.filter(Boolean).map((hex: any) => [`${hex.x},${hex.y}`, hex])).values(),
	];
	const priestHexOf = (player: any) =>
		player?.creatures?.find((creature: any) => creature?.type === '--' && !creature?.dead)
			?.hexagons?.[0];
	const priestFormationCandidates = (priestHex: any): any[] => {
		if (!priestHex) return [...allHexes].sort((a, b) => dist(a, center) - dist(b, center));
		const forwardSign = priestHex.x <= center.x ? 1 : -1;
		const forwardScore = (hex: any) => (hex.x - priestHex.x) * forwardSign;
		const byForwardThenNear = (a: any, b: any) =>
			forwardScore(b) - forwardScore(a) ||
			Math.abs(a.y - priestHex.y) - Math.abs(b.y - priestHex.y) ||
			dist(a, priestHex) - dist(b, priestHex);
		const ring1 = dedupe(priestHex.adjacentHex(1)).sort(byForwardThenNear);
		const ring1AndPriest = new Set([
			`${priestHex.x},${priestHex.y}`,
			...ring1.map((hex: any) => `${hex.x},${hex.y}`),
		]);
		const forwardColumn = allHexes
			.filter((hex: any) => forwardScore(hex) >= 1 && Math.abs(hex.y - priestHex.y) <= 2)
			.sort(
				(a, b) =>
					forwardScore(a) - forwardScore(b) ||
					Math.abs(a.y - priestHex.y) - Math.abs(b.y - priestHex.y),
			);
		const ring2 = dedupe(priestHex.adjacentHex(2))
			.filter((hex: any) => !ring1AndPriest.has(`${hex.x},${hex.y}`))
			.sort(byForwardThenNear);
		const rest = [...allHexes].sort(
			(a, b) => dist(a, priestHex) - dist(b, priestHex) || forwardScore(b) - forwardScore(a),
		);
		return dedupe([...ring1, ...forwardColumn, ...ring2, ...rest]);
	};
	const usedOrigins = new Set<string>();
	const findWalkable = (candidates: any[], size: number) => {
		for (const hex of candidates) {
			const key = `${hex.x},${hex.y}`;
			if (usedOrigins.has(key)) continue;
			if (hex.isWalkable(size, -1, true)) {
				usedOrigins.add(key);
				return hex;
			}
		}
		return undefined;
	};

	let sandboxCasterCreature: any;

	// move-toward-caster targets march on their own turns: walk the shortest
	// reachable route toward the caster (spending real movement points, so
	// traps and loot along the way apply) and end the turn once done.
	const sandboxMarchTowardCaster = (creature: any) => {
		const skipTurn = () => {
			try {
				game.skipTurn?.({ noTooltip: true });
			} catch {
				// best effort: nothing else sensible to do with the turn
			}
		};
		const caster = sandboxCasterCreature;
		if (!caster || caster.dead || !creature || creature.dead || creature.type === '--') {
			skipTurn();
			return;
		}
		if (!creature.stats?.moveable || (creature.remainingMove ?? 0) <= 0) {
			skipTurn();
			return;
		}
		const casterHexes = (caster.hexagons ?? []).filter(Boolean);
		const creatureHexes = (creature.hexagons ?? []).filter(Boolean);
		if (!casterHexes.length || !creatureHexes.length) {
			skipTurn();
			return;
		}
		const touchesCaster = creatureHexes.some((hex: any) =>
			casterHexes.some((casterHex: any) => dist(hex, casterHex) <= 1),
		);
		if (touchesCaster) {
			skipTurn();
			return;
		}
		const casterOrigin = casterHexes[0];
		const currentOrigin = creatureHexes[0];
		const isFlying =
			typeof creature.movementType === 'function' && creature.movementType() === 'flying';
		let destHex: any;
		let path: any[] = [];
		if (isFlying) {
			const range =
				game.grid?.getFlyingRange?.(
					creature.x,
					creature.y,
					creature.remainingMove,
					creature.size,
					creature.id,
				) ?? [];
			destHex = [...range]
				.filter(Boolean)
				.sort((a: any, b: any) => dist(a, casterOrigin) - dist(b, casterOrigin))[0];
			if (destHex && dist(destHex, casterOrigin) >= dist(currentOrigin, casterOrigin)) {
				destHex = undefined;
			}
			path = destHex ? [destHex] : [];
		} else if (typeof creature.calculatePath === 'function') {
			// calculatePath's search only traverses hexes marked reachable, and
			// getMovementRange is what marks them (within the remaining budget)
			// — the same priming queryMove does for human/bot turns.
			let range: any[] = [];
			try {
				range =
					typeof game.grid?.getMovementRange === 'function'
						? game.grid.getMovementRange(
								creature.x,
								creature.y,
								creature.remainingMove,
								creature.size,
								creature.id,
						  ) ?? []
						: [];
			} catch {
				range = [];
			}
			const candidates = [...range]
				.filter((hex: any) => hex && !(hex.x === creature.x && hex.y === creature.y))
				.sort((a: any, b: any) => dist(a, casterOrigin) - dist(b, casterOrigin));
			for (const candidate of candidates) {
				if (dist(candidate, casterOrigin) >= dist(currentOrigin, casterOrigin)) continue;
				let candidatePath: any[] = [];
				try {
					candidatePath = creature.calculatePath({ x: candidate.x, y: candidate.y }) ?? [];
				} catch {
					candidatePath = [];
				}
				if (!candidatePath.length) continue;
				// The range marking can be one step generous versus the walk
				// cost, so never hand moveTo more steps than the budget (the
				// walk animation stops early on an over-budget path).
				const budget = Math.max(0, Math.floor(creature.remainingMove ?? 0));
				const truncatedPath = candidatePath.slice(0, budget);
				const truncatedDest = truncatedPath[truncatedPath.length - 1];
				if (
					!truncatedDest ||
					dist(truncatedDest, casterOrigin) >= dist(currentOrigin, casterOrigin)
				) {
					continue;
				}
				destHex = truncatedDest;
				path = truncatedPath;
				break;
			}
			if (!destHex) {
				try {
					game.grid.updateDisplay?.();
				} catch {
					// best effort highlight cleanup
				}
			}
		}
		if (!destHex || !path.length) {
			skipTurn();
			return;
		}
		try {
			game.gamelog?.add(
				{
					action: 'move',
					target: { x: destHex.x, y: destHex.y },
					path: path.map((pathHex: any) => ({ x: pathHex.x, y: pathHex.y })),
				},
				{ id: creature.id, name: creature.name, player: creature.player?.id ?? -1 },
			);
		} catch {
			// best effort: the move itself is what matters
		}
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			clearTimeout(guardTimer);
			try {
				game.grid.updateDisplay?.();
			} catch {
				// best effort highlight cleanup, like the bot movement path
			}
			skipTurn();
		};
		const guardTimer = setTimeout(finish, 10000);
		try {
			creature.moveTo(destHex, {
				animation: isFlying ? 'fly' : 'walk',
				path,
				callback: finish,
			});
		} catch {
			finish();
		}
	};

	// Materialization sickness must be toggled before summoning: players and
	// creatures read the flag/event at summon time.
	setMetaPower('disableMaterializationSickness', scenario.powers.disableMaterializationSickness);

	if (scenario.behavior === 'bot' && scenario.targets.length && targetPlayer.controller !== 'bot') {
		targetPlayer.controller = 'bot';
	}
	if (scenario.behavior !== 'bot' && scenario.targets.length) {
		const botController = game.botController;
		if (botController && typeof botController.startTurn === 'function') {
			const tagged = botController as any;
			tagged.__sandboxOrigStartTurn ??= botController.startTurn.bind(botController);
			const originalStartTurn = tagged.__sandboxOrigStartTurn;
			const targetId = targetPlayer.id;
			botController.startTurn = (creature?: any) => {
				if (creature && (creature.player === targetPlayer || creature.team === targetId)) {
					if (scenario.behavior === 'move-toward-caster') {
						try {
							sandboxMarchTowardCaster(creature);
						} catch {
							// a failed march must never wedge the turn order
							try {
								game.skipTurn?.({ noTooltip: true });
							} catch {
								// nothing sensible left to do
							}
						}
					} else {
						game.skipTurn?.({ noTooltip: true });
					}
					return;
				}
				return originalStartTurn(creature);
			};
			const activeIsTarget =
				game.activeCreature?.player === targetPlayer || game.activeCreature?.team === targetId;
			if (activeIsTarget) {
				try {
					botController.stop?.();
				} catch {
					// best effort: the patched startTurn covers later turns
				}
				try {
					game.skipTurn?.({ noTooltip: true });
				} catch {
					// best effort
				}
			}
		}
	}

	// Every-player starters ("each player starts with a Gumble", "...with 4
	// lvl 1 units", "...with a random unit") go down next to each player's
	// own Dark Priest before anything else.
	const starterCreatures: any[] = [];
	if (scenario.starterCreature || scenario.starterRandom || scenario.starterCount) {
		const fixedStarterRef = scenario.starterCreature;
		const starterPool = (game.creatureData ?? []).filter(
			(unit: any) =>
				unit?.name &&
				unit?.type &&
				unit?.playable &&
				unit?.name !== 'Dark Priest' &&
				SANDBOX_SIN_REALMS.has(unit.realm),
		);
		const levelStarterPool = scenario.starterLevel
			? starterPool.filter((unit: any) => Number(unit.level) === scenario.starterLevel)
			: starterPool;
		if (scenario.starterLevel && !fixedStarterRef && !levelStarterPool.length)
			throw new Error(`no level ${scenario.starterLevel} units are available`);
		const usableStarterPool = fixedStarterRef ? starterPool : levelStarterPool;
		const startersPerPlayer = scenario.starterCount ?? 1;
		let starterSequence = 0;
		for (const player of players) {
			for (let i = 0; i < startersPerPlayer; i++) {
				const starterRef =
					fixedStarterRef ??
					(usableStarterPool.length
						? sandboxUnitRef(
								usableStarterPool[
									scenario.starterRandom
										? Math.floor(Math.random() * usableStarterPool.length)
										: (starterSequence * 3) % usableStarterPool.length
								],
						  )
						: undefined);
				starterSequence++;
				if (!starterRef) continue;
				const playerPriestHex = priestHexOf(player);
				const starterCandidates = priestFormationCandidates(playerPriestHex);
				const starterHex = findWalkable(starterCandidates, starterRef.size);
				if (!starterHex) continue;
				try {
					player.summon(starterRef.type, { x: starterHex.x, y: starterHex.y });
					const starterCreature = [...(player.creatures ?? [])]
						.reverse()
						.find((creature: any) => creature?.type === starterRef.type && !creature?.dead);
					if (starterCreature) starterCreatures.push(starterCreature);
				} catch {
					// keep going: one unit without room should not sink the sandbox
				}
			}
		}
	}

	const casterRef = scenario.caster;
	const priestHex = priestHexOf(casterPlayer);
	const casterCandidates =
		scenario.placement === 'center' && scenario.placementSpecified
			? [...allHexes].sort((a, b) => dist(a, center) - dist(b, center))
			: priestFormationCandidates(priestHex);
	let casterHex: any;
	let casterCreature: any;
	if (casterRef) {
		casterHex = findWalkable(casterCandidates, casterRef.size);
		if (!casterHex) throw new Error(`no room to materialize your ${casterRef.name}`);
		casterPlayer.summon(casterRef.type, { x: casterHex.x, y: casterHex.y });
		casterCreature = [...(casterPlayer.creatures ?? [])]
			.reverse()
			.find((creature: any) => creature?.type === casterRef.type && !creature?.dead);
		if (!casterCreature) throw new Error(`could not materialize your ${casterRef.name}`);
		sandboxCasterCreature = casterCreature;
	}

	if (scenario.upgradeAll || scenario.upgradedAbilities.length) {
		if (typeof game.abilityUpgrades === 'number' && game.abilityUpgrades < 0)
			game.abilityUpgrades = 0;
		if (
			game.configData &&
			typeof game.configData.abilityUpgrades === 'number' &&
			game.configData.abilityUpgrades < 0
		) {
			game.configData.abilityUpgrades = 0;
		}
		const slotIndexes = scenario.upgradedAbilities
			.map((title) => {
				const match = title.match(/ability\s*(\d)/i);
				return match ? parseInt(match[1], 10) - 1 : -1;
			})
			.filter((index) => index >= 0);
		(casterCreature ?? starterCreatures[0])?.abilities?.forEach((ability: any, index: number) => {
			const byTitle =
				ability.title &&
				scenario.upgradedAbilities.some(
					(title) => title.toLowerCase() === String(ability.title).toLowerCase(),
				);
			if (
				(scenario.upgradeAll || byTitle || slotIndexes.includes(index)) &&
				typeof ability.setUpgraded === 'function'
			) {
				ability.setUpgraded();
			}
		});
	}

	setMetaPower('infiniteEnergy', scenario.powers.infiniteEnergy);
	setMetaPower('resetCooldowns', scenario.powers.resetCooldowns);
	if (scenario.powers.timersOff) {
		game.turnTimePool = -1;
		game.timePool = -1;
		if (game.configData) {
			game.configData.turnTimePool = -1;
			game.configData.timePool = -1;
		}
	}

	const casterHexOrigin =
		casterCreature?.hexagons?.[0] ?? casterHex ?? game.hexAt?.(center.x, center.y) ?? allHexes[0];
	const targetPriestHex = priestHexOf(targetPlayer);
	const sortedByDistTo = (anchor: any) =>
		[...allHexes].sort((a, b) => dist(a, anchor) - dist(b, anchor));
	let targetCandidates: any[];
	switch (scenario.placement) {
		case 'surround':
			targetCandidates = dedupe([
				...casterHexOrigin.adjacentHex(1),
				...casterHexOrigin.adjacentHex(2),
			]).sort((a, b) => dist(a, casterHexOrigin) - dist(b, casterHexOrigin));
			break;
		case 'adjacent-chain':
		case 'cluster':
			targetCandidates = dedupe(casterHexOrigin.adjacentHex(3)).sort(
				(a, b) => dist(a, casterHexOrigin) - dist(b, casterHexOrigin),
			);
			break;
		case 'line': {
			const step = casterHexOrigin.x <= center.x ? 1 : -1;
			const lineHexes: any[] = [];
			for (let i = 1; i <= maxX; i++) {
				const hex = game.hexAt?.(casterHexOrigin.x + step * i, casterHexOrigin.y);
				if (hex) lineHexes.push(hex);
			}
			targetCandidates = dedupe([...lineHexes, ...sortedByDistTo(casterHexOrigin)]);
			break;
		}
		case 'corner': {
			const corners = [
				{ x: 0, y: 0 },
				{ x: maxX, y: 0 },
				{ x: 0, y: maxY },
				{ x: maxX, y: maxY },
			];
			const anchor = [...corners].sort(
				(a, b) =>
					dist(a, targetPriestHex ?? casterHexOrigin) - dist(b, targetPriestHex ?? casterHexOrigin),
			)[0];
			targetCandidates = sortedByDistTo(anchor);
			break;
		}
		case 'edge':
			targetCandidates = allHexes
				.filter(
					(hex) => hex.x === 0 || hex.y === 0 || hex.y === maxY || hex.x >= rows[hex.y].length - 2,
				)
				.sort((a, b) => dist(a, targetPriestHex ?? center) - dist(b, targetPriestHex ?? center));
			break;
		case 'center':
		default:
			targetCandidates = scenario.placementSpecified
				? sortedByDistTo(center)
				: priestFormationCandidates(targetPriestHex);
			break;
	}

	const placedNames: string[] = [];
	const placedTargetCreatures: any[] = [];
	for (const targetRef of scenario.targets) {
		let hex = findWalkable(targetCandidates, targetRef.size);
		if (!hex) hex = findWalkable(sortedByDistTo(casterHexOrigin), targetRef.size);
		if (!hex) continue;
		try {
			targetPlayer.summon(targetRef.type, { x: hex.x, y: hex.y });
			placedNames.push(targetRef.name);
			const placedCreature = [...(targetPlayer.creatures ?? [])]
				.reverse()
				.find((creature: any) => creature?.type === targetRef.type && !creature?.dead);
			if (placedCreature) placedTargetCreatures.push(placedCreature);
		} catch {
			// keep going: one failed summon should not sink the whole sandbox
		}
	}
	let placedLootCount = 0;
	let availableDropHexes = 0;
	if (scenario.loot) {
		const { Loot } = await import('../loot');
		const definitions: Array<{ name: string } & Record<string, unknown>> = [
			...new Map<string, { name: string } & Record<string, unknown>>(
				(game.creatureData ?? [])
					.filter(
						(unit: any) => unit?.loot?.name && unit?.playable && SANDBOX_SIN_REALMS.has(unit.realm),
					)
					.map((unit: any) => [unit.loot.name, unit.loot] as const),
			).values(),
		];
		if (!definitions.length) throw new Error('no loot definitions are available in this match');
		await Promise.race([
			Promise.all(
				definitions.map(
					(definition) =>
						new Promise<void>((resolve) =>
							loadTexture(definition.name, `drops/${definition.name}`, () => resolve()),
						),
				),
			),
			new Promise((resolve) => setTimeout(resolve, 15000)),
		]);

		const occupiedHexes = new Set<string>();
		(game.creatures ?? []).filter(Boolean).forEach((creature: any) => {
			if (creature.dead) return;
			(creature.hexagons ?? []).forEach((hex: any) => occupiedHexes.add(`${hex.x},${hex.y}`));
		});
		const existingDropHexes = new Set(
			(game.loot ?? []).map((loot: any) => `${loot.pos.x},${loot.pos.y}`),
		);
		const emptyHexes = allHexes.filter((hex: any) => {
			const key = `${hex.x},${hex.y}`;
			if (occupiedHexes.has(key) || existingDropHexes.has(key)) return false;
			try {
				return !hex.trap;
			} catch {
				return true;
			}
		});
		availableDropHexes = emptyHexes.length;
		let chosenHexes = emptyHexes;
		if (!scenario.loot.fillBoard) {
			chosenHexes = [...emptyHexes];
			for (let i = chosenHexes.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				const temp = chosenHexes[i];
				chosenHexes[i] = chosenHexes[j];
				chosenHexes[j] = temp;
			}
			chosenHexes = chosenHexes.slice(0, scenario.loot.count ?? 12);
		}
		chosenHexes.forEach((hex: any, index: number) => {
			const definition = definitions[index % definitions.length];
			const { name, ...alterations } = definition;
			try {
				new Loot(name, { ...alterations }, hex.x, hex.y, game);
				placedLootCount++;
			} catch {
				// keep going: one failed pickup should not sink the whole sandbox
			}
		});
		if (!placedLootCount) throw new Error('no empty hexes were available for the requested loot');
		game.unitDrops = 1;
	}

	let placedTrapCount = 0;
	let availableTrapHexes = 0;
	if (scenario.traps) {
		const [{ Trap }, { Effect }, { Damage }] = await Promise.all([
			import('../utility/trap'),
			import('../effect'),
			import('../damage'),
		]);
		const infernalCreature = (game.creatures ?? []).find(
			(creature: any) => creature?.name === 'Infernal' && !creature?.dead,
		);
		const casterPriest = (casterPlayer.creatures ?? []).find(
			(creature: any) => creature?.type === '--' && !creature?.dead,
		);
		const attackerCreature = infernalCreature ?? casterCreature ?? casterPriest;
		if (!attackerCreature) throw new Error('no creature is available to own the fire traps');
		const occupiedHexes = new Set<string>();
		(game.creatures ?? []).filter(Boolean).forEach((creature: any) => {
			if (creature.dead) return;
			(creature.hexagons ?? []).forEach((hex: any) => occupiedHexes.add(`${hex.x},${hex.y}`));
		});
		const existingTrapHexes = new Set((game.traps ?? []).map((trap: any) => `${trap.x},${trap.y}`));
		const existingDropHexes = new Set(
			(game.loot ?? []).map((loot: any) => `${loot.pos.x},${loot.pos.y}`),
		);
		const emptyHexes = allHexes.filter((hex: any) => {
			const key = `${hex.x},${hex.y}`;
			return !occupiedHexes.has(key) && !existingTrapHexes.has(key) && !existingDropHexes.has(key);
		});
		availableTrapHexes = emptyHexes.length;
		const requestedTrapCount = scenario.traps.fillBoard
			? emptyHexes.length
			: scenario.traps.count ??
			  (scenario.traps.fraction
					? Math.max(1, Math.round(scenario.traps.fraction * emptyHexes.length))
					: 12);
		const chosenTrapHexes = ((): any[] => {
			if (!emptyHexes.length || requestedTrapCount <= 0) return [];
			if (requestedTrapCount >= emptyHexes.length) return [...emptyHexes];
			const pickedIndexes = new Set<number>();
			for (let i = 0; i < requestedTrapCount; i++) {
				pickedIndexes.add(
					Math.min(emptyHexes.length - 1, Math.floor((i * emptyHexes.length) / requestedTrapCount)),
				);
			}
			return [...pickedIndexes].sort((a, b) => a - b).map((index) => emptyHexes[index]);
		})();
		for (const hex of chosenTrapHexes) {
			try {
				const trapRef: { current?: any } = {};
				const effect = new Effect(
					'Scorched Ground',
					attackerCreature,
					hex,
					'onStepIn',
					{
						attacker: attackerCreature,
						snapshotBehaviorId: INFERNAL_SCORCHED_GROUND_EFFECT,
						snapshotBehaviorData: {
							attackerId: attackerCreature.id,
							damages: { burn: 10 },
						},
					},
					game,
				);
				effect.requireFn = () => {
					const creature = hex.creature;
					return !!creature && creature.id !== attackerCreature.id;
				};
				effect.effectFn = (activeEffect: any, targetArg: any) => {
					const target =
						targetArg?.hexagons || typeof targetArg?.takeDamage === 'function'
							? targetArg
							: targetArg?.creature ?? hex.creature;
					if (!target || target.id === attackerCreature.id) return;
					target.takeDamage(new Damage(attackerCreature, { burn: 10 }, 1, [], game), {
						isFromTrap: true,
					});
					trapRef.current?.destroy();
					activeEffect.deleteEffect?.();
				};
				trapRef.current = new Trap(
					hex.x,
					hex.y,
					'scorched-ground',
					[effect],
					attackerCreature.player,
					{
						turnLifetime: -1,
						ownerCreature: attackerCreature,
						fullTurnLifetime: false,
						destroyAnimation: 'shrinkDown',
					},
					game,
				);
				placedTrapCount++;
			} catch {
				// keep going: one failed trap should not sink the whole sandbox
			}
		}
		if (!placedTrapCount) throw new Error('no empty hexes were available for the requested traps');
	}

	if (!placedNames.length && scenario.targets.length)
		throw new Error('no room could be found for the target units');
	if (
		!casterCreature &&
		!starterCreatures.length &&
		!placedNames.length &&
		!placedLootCount &&
		!placedTrapCount
	)
		throw new Error('no room could be found for the requested units');

	// Restoration: snapshot the sandbox units at setup so they can be put
	// back — after-turn returns everyone at the caster's next activation,
	// after-defeat re-materializes a unit the moment it falls.
	const sandboxRestoreGame = game as any;
	if (!sandboxRestoreGame.__sandboxRestoreState) {
		sandboxRestoreGame.__sandboxRestoreState = { entries: [], mode: 'none', channelRef: null };
	}
	const sandboxRestoreState: any = sandboxRestoreGame.__sandboxRestoreState;
	const applyRestoreEntry = (entry: any, fresh = false) => {
		const creature = entry.creature;
		if (!creature || creature.dead) {
			if (!fresh) respawnRestoreEntry(entry);
			return;
		}
		try {
			creature.setPosition?.(entry.x, entry.y);
		} catch {
			// best effort: healing below still applies
		}
		creature.health = Math.min(entry.health, creature.stats?.health ?? entry.health);
		creature.energy = Math.min(entry.energy, creature.stats?.energy ?? entry.energy);
		(creature.abilities ?? []).forEach((ability: any) => {
			try {
				ability.reset?.();
			} catch {
				// keep restoring the rest
			}
		});
		[...(creature.effects ?? [])].forEach((effect: any) => {
			if (!entry.effects.has(effect)) {
				try {
					effect.deleteEffect?.();
				} catch {
					// keep restoring the rest
				}
			}
		});
		try {
			creature.updateHealth?.();
		} catch {
			// cosmetic only
		}
	};
	const respawnRestoreEntry = (entry: any) => {
		const deadCreature = entry.creature;
		const player = entry.player ?? deadCreature?.player;
		if (!player || !entry.type || game.gameState !== 'playing') return;
		const homeHex = game.grid?.hexes?.[entry.y]?.[entry.x];
		let hex: any =
			homeHex && homeHex.isWalkable(deadCreature?.size ?? 1, -1, true) ? homeHex : undefined;
		if (!hex) {
			hex = findWalkable(priestFormationCandidates(priestHexOf(player)), deadCreature?.size ?? 1);
		}
		if (!hex) return;
		try {
			player.summon(entry.type, { x: hex.x, y: hex.y });
		} catch {
			return;
		}
		const revived = [...(player.creatures ?? [])]
			.reverse()
			.find(
				(creature: any) =>
					creature?.type === entry.type && !creature?.dead && creature !== deadCreature,
			);
		if (!revived) return;
		entry.creature = revived;
		entry.x = revived.x;
		entry.y = revived.y;
		if (entry.isCaster) sandboxCasterCreature = revived;
		applyRestoreEntry(entry, true);
		wrapRestoreDie(entry);
		try {
			game.log?.(`Gargo restored ${revived.name}`, 'roundmarker', true);
		} catch {
			// the unit is back either way
		}
	};
	const wrapRestoreDie = (entry: any) => {
		const creature = entry.creature;
		if (!creature || typeof creature.die !== 'function' || creature.__sandboxOrigDie) return;
		const originalDie = creature.die.bind(creature);
		creature.__sandboxOrigDie = originalDie;
		creature.die = (...args: any[]) => {
			const result = originalDie(...args);
			if (sandboxRestoreState.mode === 'after-defeat') {
				const currentEntry = sandboxRestoreState.entries.find(
					(candidate: any) => candidate.creature === creature,
				);
				if (currentEntry) {
					setTimeout(() => respawnRestoreEntry(currentEntry), 900);
				}
			}
			return result;
		};
	};
	if (scenario.restoration !== 'none') {
		const trackedCreatures = [
			...new Set(
				[sandboxCasterCreature, ...starterCreatures, ...placedTargetCreatures].filter(
					(creature: any) => creature && !creature.dead,
				),
			),
		];
		sandboxRestoreState.entries = trackedCreatures.map((creature: any) => ({
			creature,
			isCaster: creature === sandboxCasterCreature,
			type: creature.type,
			player: creature.player,
			x: creature.x,
			y: creature.y,
			health: creature.health,
			energy: creature.energy,
			effects: new Set(creature.effects ?? []),
		}));
		sandboxRestoreState.mode = scenario.restoration;
		sandboxRestoreState.entries.forEach(wrapRestoreDie);
		if (game.channels?.creature && sandboxRestoreState.channelRef !== game.channels.creature) {
			sandboxRestoreState.channelRef = game.channels.creature;
			game.channels.creature.on('activate', (payload: any) => {
				if (sandboxRestoreState.mode !== 'after-turn') return;
				const activeCreature = payload?.creature;
				if (!activeCreature) return;
				const casterEntry = sandboxRestoreState.entries.find((entry: any) => entry.isCaster);
				if (casterEntry && activeCreature === casterEntry.creature) {
					sandboxRestoreState.entries.forEach((entry: any) => applyRestoreEntry(entry));
				}
			});
		}
	} else {
		sandboxRestoreState.mode = 'none';
		sandboxRestoreState.entries = [];
	}

	try {
		game.log?.('Gargo sandbox set up', 'roundmarker', true);
	} catch {
		// the chat summary below is the user-visible record either way
	}

	const powersApplied: string[] = [];
	if (scenario.powers.infiniteEnergy) powersApplied.push('infinite energy');
	if (scenario.powers.resetCooldowns) powersApplied.push('reset cooldowns');
	if (scenario.powers.disableMaterializationSickness)
		powersApplied.push('no materialization sickness');
	if (scenario.powers.timersOff) powersApplied.push('timers off');

	const lines = ['Sandbox set up!'];
	if (scenario.starterCreature || scenario.starterRandom || scenario.starterCount) {
		const starterPlayerCount = new Set(
			starterCreatures.map((creature: any) => creature.player?.id ?? creature.team),
		).size;
		const starterNames = starterCreatures.map((creature: any) => creature.name).join(', ');
		const starterLabel = scenario.starterCreature
			? `${
					scenario.starterCount && scenario.starterCount > 1 ? `${scenario.starterCount} × ` : 'a '
			  }${scenario.starterCreature.name}`
			: scenario.starterRandom
			? scenario.starterCount && scenario.starterCount > 1
				? `${starterCreatures.length} random units${starterNames ? ` (${starterNames})` : ''}`
				: `a random unit${starterNames ? ` (${starterNames})` : ''}`
			: `${starterCreatures.length} unit${starterCreatures.length === 1 ? '' : 's'}${
					starterNames ? ` (${starterNames})` : ''
			  }`;
		lines.push(
			`• Starters: ${starterPlayerCount} of ${players.length} players materialized with ${starterLabel} next to their Dark Priest.`,
		);
	}

	if (casterRef && casterHex) {
		lines.push(
			`• Caster: your ${casterRef.name} is materialized next to your Dark Priest (${casterHex.x}, ${
				casterHex.y
			})${
				scenario.upgradeAll || scenario.upgradedAbilities.length
					? ' with the requested abilities upgraded'
					: ''
			}.`,
		);
	}
	if (scenario.targets.length) {
		lines.push(
			`• Targets: ${placedNames.length} of ${scenario.targets.length} placed (${
				scenario.placement
			} placement): ${placedNames.join(', ')}.`,
		);
	}
	if (scenario.loot) {
		lines.push(
			`• Loot: ${placedLootCount} pickups placed ${
				scenario.loot.fillBoard
					? `on every empty hex of the combat location (${availableDropHexes} available)`
					: `across the combat location (${availableDropHexes} empty hexes available)`
			}, cycling through creature loot.`,
		);
	}
	if (scenario.traps) {
		lines.push(
			`• Fire traps: ${placedTrapCount} scorched-ground trap${
				placedTrapCount === 1 ? '' : 's'
			} placed ${
				scenario.traps.fillBoard
					? `on every empty hex of the combat location (${availableTrapHexes} available)`
					: `across the combat location (${availableTrapHexes} empty hexes available)`
			}; stepping on one deals 10 burn damage.`,
		);
	}
	lines.push(`• Powers: ${powersApplied.length ? powersApplied.join(', ') : 'normal rules'}.`);
	if (scenario.targets.length && scenario.behavior === 'stationary') {
		lines.push('• The targets will stay put — their turns are auto-skipped.');
	} else if (scenario.targets.length && scenario.behavior === 'move-toward-caster') {
		lines.push(
			'• The targets march toward your caster on their turns, spending their movement points, and stop once they are next to it.',
		);
	} else if (scenario.targets.length) {
		lines.push('• The targets are droid-controlled and will fight back.');
	}
	if (scenario.restoration !== 'none') {
		lines.push(
			scenario.restoration === 'after-defeat'
				? '• Restoration (after defeat): defeated sandbox units are re-materialized at their start hex at setup health and energy; survivors keep their wounds.'
				: "• Restoration (after turn): at the start of your caster's turn, every sandbox unit returns to its setup health, energy and hex, cooldowns reset and effects gained since setup are cleared (defeated units are re-materialized).",
		);
	}
	return lines.join('\n');
}

let sharedCompanionView: CompanionView | null = null;

export function getCompanionView(options?: CompanionViewOptions): CompanionView {
	sharedCompanionView ??= new CompanionView(options ?? { persona: 'swampler', mode: 'pre-match' });
	return sharedCompanionView;
}

let balloonEl: HTMLElement | null = null;
let balloonTextEl: HTMLElement | null = null;
let balloonErrorUntil = 0;
let balloonReadyAt = 0;

function setBalloonVisible(visible: boolean): void {
	if (!balloonEl) return;
	balloonEl.style.visibility = visible ? 'visible' : 'hidden';
	balloonEl.classList.toggle('is-visible', visible);
}

export function showSwamplerBalloonError(message: string, durationMs = 5000): void {
	if (!balloonEl || !balloonTextEl) return;
	if (Date.now() < balloonReadyAt) return;
	balloonTextEl.textContent = message;
	setBalloonVisible(true);
	balloonErrorUntil = Date.now() + durationMs;
}

let preMatchCompanionHotkeysBound = false;

export function bindPreMatchCompanionEntry(): void {
	$j('#contribute a').on('click', (event) => {
		event.preventDefault();
		getCompanionView({ persona: 'swampler', mode: 'pre-match' }).open({
			context: 'pre-match',
			persona: 'swampler',
			mode: 'pre-match',
			onClose: null,
		});
		return false;
	});

	if (!preMatchCompanionHotkeysBound) {
		preMatchCompanionHotkeysBound = true;
		window.addEventListener('keydown', (event) => {
			if (event.defaultPrevented) return;
			const gameState = (window as unknown as { G?: { gameState?: string } }).G?.gameState;
			if (gameState === 'playing') return;
			const view = getCompanionView({ persona: 'swampler', mode: 'pre-match' });
			if (event.code === 'Escape') {
				if (view.isOpenState()) view.close();
				return;
			}
			if (
				event.code !== 'KeyG' ||
				event.repeat ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				event.shiftKey
			)
				return;
			const target = event.target as HTMLElement | null;
			const typing =
				!!target &&
				(target.tagName === 'INPUT' ||
					target.tagName === 'TEXTAREA' ||
					target.tagName === 'SELECT' ||
					target.isContentEditable);
			if (typing) return;
			event.preventDefault();
			if (view.isOpenState()) {
				view.close();
			} else {
				view.open({
					context: 'pre-match',
					persona: 'swampler',
					mode: 'pre-match',
					onClose: null,
				});
			}
		});
	}

	balloonEl = document.querySelector<HTMLElement>('.swampler-balloon');
	balloonTextEl = document.querySelector<HTMLElement>('.swampler-balloon-text');
	if (balloonEl && balloonTextEl && PRE_MATCH_GARGO_GREETINGS.length > 0) {
		const balloonText = balloonTextEl;
		const SHOW_MS = 6000;
		const BREAK_MS = 6000;
		let greetingIndex = -1;
		let showing = false;
		let nextChangeAt = Date.now() + BREAK_MS;
		balloonReadyAt = nextChangeAt;
		window.setInterval(() => {
			const now = Date.now();
			if (balloonErrorUntil > now) return;
			if (balloonErrorUntil > 0) {
				balloonErrorUntil = 0;
				if (greetingIndex < 0) greetingIndex = 0;
				if (showing) {
					balloonText.textContent = PRE_MATCH_GARGO_GREETINGS[greetingIndex];
					setBalloonVisible(true);
					nextChangeAt = now + SHOW_MS;
				} else {
					setBalloonVisible(false);
				}
				return;
			}
			if (now < nextChangeAt) return;
			if (showing) {
				setBalloonVisible(false);
				showing = false;
				nextChangeAt = now + BREAK_MS;
			} else {
				greetingIndex = (greetingIndex + 1) % PRE_MATCH_GARGO_GREETINGS.length;
				balloonText.textContent = PRE_MATCH_GARGO_GREETINGS[greetingIndex];
				setBalloonVisible(true);
				showing = true;
				nextChangeAt = now + SHOW_MS;
			}
		}, 500);
	}
}
