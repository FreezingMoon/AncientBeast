import $j from 'jquery';
import { crazyGames, isCrazyGamesTarget } from '../../platforms/crazygames/crazygames';

type OpenCollectiveMember = {
	name?: string;
	image?: string;
	profile?: string;
	role?: string;
	isActive?: boolean;
	totalAmountDonated?: number;
};

type OpenCollectiveBannerConfig = {
	bannerSelector: string;
	onCloseView: () => void;
	isViewOpen: () => boolean;
	enabled?: boolean;
	/**
	 * Hide the widget entirely. Used in embedding contexts that block
	 * third-party requests via CSP — the contributor feed, avatars AND the
	 * sponsorship link are all blocked there, so the widget is hidden
	 * rather than shown. See isThirdPartyContentBlocked().
	 */
	hidden?: boolean;
	/**
	 * Render the sponsor call-to-action alongside the contributor
	 * marquee. Defaults to true. Pass false to show only the contributors (the
	 * pill then spans the full widget width), or a predicate evaluated at render
	 * time (and re-evaluated on window resize while a view is open) for a
	 * responsive choice — e.g. `() => window.innerWidth >= 600` to drop the CTA
	 * on narrow screens where it is redundant with the rest of the page.
	 */
	showCta?: boolean | (() => boolean);
};

const OPEN_COLLECTIVE_WIDGET_ENABLED = true;

/**
 * Some embedding contexts block third-party requests (contributor feed, avatars)
 * via Content-Security-Policy. Reddit's Devvit webview is the primary one, but
 * many online arcades that forbid advertising/third-party content do the same.
 * In those cases the OpenCollective widget is hidden entirely (the contributor
 * feed, avatars AND the sponsorship link are all blocked there), so no
 * blocked requests (and therefore no console errors) occur.
 *
 * Detection:
 *  - `net=devvit` on the URL (Reddit's webview)
 *  - `restricted=1`/`restricted=true` on the URL (generic opt-in for other
 *    embedders — just append it to the game's embed/iframe URL)
 */
export function isThirdPartyContentBlocked(): boolean {
	// CrazyGames does not allow third-party advertising or cross-promotion.
	if (isCrazyGamesTarget()) {
		return true;
	}
	if (typeof window === 'undefined') {
		return false;
	}

	const url = new URLSearchParams(window.location.search);
	if (url.get('net') === 'devvit') {
		return true;
	}
	if (url.get('restricted') === '1' || url.get('restricted') === 'true') {
		return true;
	}

	return false;
}
const OPEN_COLLECTIVE_CACHE_KEY = 'ab-opencollective-members-v1';
const OPEN_COLLECTIVE_CACHE_TIME_KEY = 'ab-opencollective-members-ts-v1';
const OPEN_COLLECTIVE_REFRESH_TTL_MS = 12 * 60 * 60 * 1000;
const OPEN_COLLECTIVE_MIN_TOTAL_AMOUNT_TO_DISPLAY = 15;
const OPEN_COLLECTIVE_FEED_URL = 'https://opencollective.com/ancientbeast/members/all.json';
const OPEN_COLLECTIVE_CTA_LABEL = 'Sponsor Project';

export class OpenCollectiveBanner {
	static readonly MEMBER_SIZE_PX = 68;
	static readonly MEMBER_GAP_PX = 8;
	static readonly TRACK_PADDING_LEFT_PX = 8;
	static readonly SPEED_PX_PER_SECOND = 36;

	$banner: JQuery<HTMLElement>; //eslint-disable-line no-undef
	$tooltip: JQuery<HTMLElement> | null; //eslint-disable-line no-undef
	$members: JQuery<HTMLElement> | null; //eslint-disable-line no-undef
	$track: JQuery<HTMLElement> | null; //eslint-disable-line no-undef
	onCloseView: () => void;
	isViewOpen: () => boolean;
	enabled: boolean;
	hidden: boolean;
	showCta: boolean | (() => boolean);
	lastShowCta: boolean;
	crazyGamesBanner: boolean;
	initialized: boolean;
	isFetching: boolean;
	allMembers: OpenCollectiveMember[];
	marqueeIntervalId: number | null;
	scrollOffsetPx: number;
	lastMarqueeTickTs: number | null;
	loopWidthPx: number;
	memberPitchPx: number;

	constructor(config: OpenCollectiveBannerConfig) {
		this.$banner = $j(config.bannerSelector);
		this.onCloseView = config.onCloseView;
		this.isViewOpen = config.isViewOpen;
		this.enabled = config.enabled ?? OPEN_COLLECTIVE_WIDGET_ENABLED;
		this.hidden = config.hidden ?? false;
		this.showCta = config.showCta ?? true;
		this.crazyGamesBanner = isCrazyGamesTarget();
		this.initialized = false;
		this.isFetching = false;
		this.allMembers = [];
		this.$tooltip = null;
		this.$members = null;
		this.$track = null;
		this.marqueeIntervalId = null;
		this.scrollOffsetPx = 0;
		this.lastMarqueeTickTs = null;
		this.loopWidthPx = 0;
		this.memberPitchPx = OpenCollectiveBanner.MEMBER_SIZE_PX + OpenCollectiveBanner.MEMBER_GAP_PX;
		this.lastShowCta = this.resolveShowCta();
	}

	/** Evaluate the showCta config (boolean or predicate) to a concrete value. */
	private resolveShowCta(): boolean {
		return typeof this.showCta === 'function' ? this.showCta() : this.showCta;
	}

	private alignCtaToPixelGrid = () => {
		const cta = this.$banner.find('.opencollective_cta')[0] as HTMLElement | undefined;
		if (!cta) {
			return;
		}

		cta.style.removeProperty('translate');
		const rect = cta.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) {
			return;
		}

		const pixelRatio = window.devicePixelRatio || 1;
		const offsetX = Math.round(rect.left * pixelRatio) / pixelRatio - rect.left;
		const offsetY = Math.round(rect.top * pixelRatio) / pixelRatio - rect.top;
		cta.style.setProperty('translate', `${offsetX}px ${offsetY}px`);
	};

	/** Re-render contributors if the responsive showCta value flipped while open. */
	private handleCtaResize = () => {
		const show = this.resolveShowCta();
		if (show === this.lastShowCta) {
			return;
		}
		this.lastShowCta = show;
		if (this.initialized && this.isViewOpen()) {
			this.renderContributors();
		}
	};

	/** Re-evaluate the responsive CTA on every resize (re-render + visibility). */
	private handleResize = () => {
		this.handleCtaResize();
		this.updateCtaVisibility();
		this.alignCtaToPixelGrid();
		window.requestAnimationFrame(this.alignCtaToPixelGrid);
	};

	/**
	 * General rule for the contributors view: hide the CTA button when the
	 * avatars pill is narrower than 1.5x the button's width. A thin sliver of
	 * avatars beside a full-width button looks unbalanced, so drop the button
	 * and let the avatars fill the widget. Re-evaluated on render and resize.
	 */
	private updateCtaVisibility = () => {
		if (!this.initialized || !this.$banner.length) {
			return;
		}

		if (this.$banner.attr('data-oc-view') !== 'contributors') {
			this.$banner.removeClass('oc-cta-hidden');
			return;
		}

		const $pill = this.$banner.find('.opencollective_pill');
		const $cta = this.$banner.find('.opencollective_cta');
		if (!$pill.length || !$cta.length) {
			return;
		}

		// Measure with the CTA present so the pill reflects its natural width.
		this.$banner.removeClass('oc-cta-hidden');
		const buttonWidth = $cta.outerWidth(true) || 0;
		const pillWidth = $pill.width() || 0;

		if (buttonWidth > 0 && pillWidth < buttonWidth * 1.5) {
			this.$banner.addClass('oc-cta-hidden');
		}
	};

	init() {
		if (this.initialized) {
			return;
		}

		this.initialized = true;

		if (!this.enabled || !this.$banner.length) {
			this.$banner.hide();
			return;
		}

		if (this.crazyGamesBanner) {
			this.$banner.show();
			return;
		}

		// Restricted embedding contexts block all third-party content (contributor
		// feed, avatars, and even the sponsorship link which can't open),
		// so hide the widget entirely rather than rendering a non-functional CTA.
		if (this.hidden) {
			this.$banner.hide();
			return;
		}

		this.bindInteractions();

		// The responsive CTA visibility depends on layout, so re-evaluate on
		// resize regardless of whether showCta is a predicate.
		$j(window).on('resize.opencollective', this.handleResize);

		// Show the CTA placeholder only — all host views (dash, scoreboard,
		// music player) start hidden, so eagerly rendering contributor <img>
		// elements here wastes bandwidth competing with game-asset downloads.
		// Full contributor rendering is deferred to onViewOpen().
		this.renderCtaOnly();

		if (this.shouldRefreshMembers()) {
			this.fetchMembers();
		}
	}

	onViewOpen() {
		if (!this.enabled || !this.initialized) {
			return;
		}

		if (this.crazyGamesBanner) {
			const containerId = this.$banner.attr('id');
			if (containerId && this.isViewOpen()) {
				crazyGames.requestBanner(containerId);
			}
			return;
		}

		if (this.hidden) {
			return;
		}

		// Always re-render contributors on open so this banner instance reflects
		// the current cached state (e.g. populated by another view at a larger
		// window) instead of staying stuck on CTA-only from when init() ran with
		// an empty cache.
		this.allMembers = this.getCachedMembers();
		this.renderContributors();

		this.refreshMarqueeMetrics();
		this.startMarquee();

		if (this.shouldRefreshMembers()) {
			this.fetchMembers();
		}
	}

	onViewClose() {
		if (this.crazyGamesBanner) {
			const containerId = this.$banner.attr('id');
			if (containerId) {
				crazyGames.clearBanner(containerId);
			}
			return;
		}

		this.hideContributorTooltip();
		this.stopMarquee();
	}

	shouldRefreshMembers() {
		const lastRefreshRaw = localStorage.getItem(OPEN_COLLECTIVE_CACHE_TIME_KEY);
		if (!lastRefreshRaw) {
			return true;
		}

		const lastRefreshTs = Number(lastRefreshRaw);
		if (Number.isNaN(lastRefreshTs)) {
			return true;
		}

		return Date.now() - lastRefreshTs > OPEN_COLLECTIVE_REFRESH_TTL_MS;
	}

	bindInteractions() {
		this.$banner.on('mousedown contextmenu', (e) => {
			const mouseButton = (e as unknown as { which?: number }).which;
			if (mouseButton === 3 || e.type === 'contextmenu') {
				e.preventDefault();
				e.stopPropagation();
				if (this.isViewOpen()) {
					this.onCloseView();
				}
			}
		});
	}

	getTooltipElement() {
		if (this.$tooltip && this.$tooltip.length) {
			return this.$tooltip;
		}

		const $existing = $j('#opencollective_banner_tooltip');
		if ($existing.length) {
			this.$tooltip = $existing;
			return $existing;
		}

		const $tooltip = $j('<div>').attr('id', 'opencollective_banner_tooltip');
		$j('body').append($tooltip);
		this.$tooltip = $tooltip;
		return $tooltip;
	}

	showContributorTooltip(text: string, anchorEl: HTMLElement) {
		const $tooltip = this.getTooltipElement();
		$tooltip.text(text).addClass('active');

		const tooltipEl = $tooltip.get(0);
		if (!tooltipEl) {
			return;
		}

		window.requestAnimationFrame(() => {
			const rect = anchorEl.getBoundingClientRect();
			const tooltipWidth = tooltipEl.offsetWidth;
			const centeredLeft = rect.left + rect.width / 2;
			const leftMin = tooltipWidth / 2 + 8;
			const leftMax = window.innerWidth - tooltipWidth / 2 - 8;
			const left = Math.max(leftMin, Math.min(leftMax, centeredLeft));
			const top = rect.bottom + 8;

			$tooltip.css({
				left: `${left}px`,
				top: `${top}px`,
			});
		});
	}

	hideContributorTooltip() {
		if (!this.$tooltip || !this.$tooltip.length) {
			return;
		}

		this.$tooltip.removeClass('active');
	}

	startMarquee() {
		if (!this.$members || !this.$members.length || this.loopWidthPx <= 0) {
			return;
		}

		if (this.marqueeIntervalId !== null) {
			return;
		}

		this.lastMarqueeTickTs = window.performance.now();

		const tick = () => {
			if (!this.isViewOpen()) {
				this.stopMarquee();
				return;
			}

			const now = window.performance.now();
			const previousTickTs = this.lastMarqueeTickTs ?? now;
			const deltaMs = Math.min(now - previousTickTs, 100);
			this.lastMarqueeTickTs = now;

			if (this.loopWidthPx <= 0) {
				return;
			}

			this.scrollOffsetPx =
				(this.scrollOffsetPx + (deltaMs / 1000) * OpenCollectiveBanner.SPEED_PX_PER_SECOND) %
				this.loopWidthPx;
			this.applyMarqueeOffset();

			this.marqueeIntervalId = window.requestAnimationFrame(tick);
		};

		this.marqueeIntervalId = window.requestAnimationFrame(tick);
	}

	stopMarquee() {
		if (this.marqueeIntervalId !== null) {
			window.cancelAnimationFrame(this.marqueeIntervalId);
			this.marqueeIntervalId = null;
		}

		this.lastMarqueeTickTs = null;
	}

	applyMarqueeOffset() {
		if (!this.$members || !this.$members.length) {
			return;
		}

		const minWrapX = -OpenCollectiveBanner.MEMBER_SIZE_PX;

		this.$members.each((index, element) => {
			let memberX =
				OpenCollectiveBanner.TRACK_PADDING_LEFT_PX +
				index * this.memberPitchPx -
				this.scrollOffsetPx;

			if (this.loopWidthPx > 0) {
				while (memberX <= minWrapX) {
					memberX += this.loopWidthPx;
				}
			}

			(element as HTMLElement).style.transform = `translate3d(${Math.round(memberX)}px, -50%, 0)`;
		});
	}

	refreshMarqueeMetrics() {
		if (!this.$members || !this.$members.length || !this.$track || !this.$track.length) {
			this.loopWidthPx = 0;
			return;
		}

		const trackEl = this.$track.get(0);
		if (!trackEl) {
			this.loopWidthPx = 0;
			return;
		}

		const memberCount = this.$members.length;
		const contentWidth = memberCount * this.memberPitchPx;
		const visibleWidth = Math.max(
			0,
			trackEl.clientWidth - OpenCollectiveBanner.TRACK_PADDING_LEFT_PX,
		);

		if (contentWidth <= visibleWidth) {
			this.loopWidthPx = 0;
			this.scrollOffsetPx = 0;
			this.applyMarqueeOffset();
			return;
		}

		this.loopWidthPx = contentWidth;
		this.scrollOffsetPx = this.scrollOffsetPx % this.loopWidthPx;
		this.applyMarqueeOffset();
	}

	fetchMembers() {
		if (this.hidden) {
			return;
		}

		if (this.isFetching) {
			return;
		}

		this.isFetching = true;

		fetch(OPEN_COLLECTIVE_FEED_URL)
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Failed to load OpenCollective members (${response.status})`);
				}
				return response.json() as Promise<OpenCollectiveMember[]>;
			})
			.then((members) => {
				const normalizedMembers = this.normalizeMembers(members);
				if (!normalizedMembers.length) {
					// No active donors yet - fall back to CTA-only view (already
					// rendered in init() / onViewOpen()). Not an error, just no
					// sponsors to display.
					return;
				}

				this.allMembers = normalizedMembers;
				localStorage.setItem(OPEN_COLLECTIVE_CACHE_KEY, JSON.stringify(normalizedMembers));
				localStorage.setItem(OPEN_COLLECTIVE_CACHE_TIME_KEY, Date.now().toString());

				// Re-render only when the host view is visible — otherwise the
				// next onViewOpen() will pick up the fresh cache automatically.
				if (this.isViewOpen()) {
					this.renderContributors();
				}
			})
			.catch(() => {
				// Fetch/normalization failed (network, CSP, etc.). Fail silently;
				// the widget already falls back to CTA-only.
			})
			.finally(() => {
				this.isFetching = false;
			});
	}

	normalizeMembers(members: OpenCollectiveMember[]) {
		return members
			.filter((member) => member.isActive !== false)
			.filter((member) => Boolean(member.profile) && Boolean(member.name))
			.filter(
				(member) => (member.totalAmountDonated || 0) >= OPEN_COLLECTIVE_MIN_TOTAL_AMOUNT_TO_DISPLAY,
			)
			.filter(
				(member, index, arr) =>
					arr.findIndex((entry) => entry.profile === member.profile) === index,
			);
	}

	getCachedMembers() {
		const cachedMembers = localStorage.getItem(OPEN_COLLECTIVE_CACHE_KEY);
		if (!cachedMembers) {
			return [];
		}

		try {
			const parsedMembers = JSON.parse(cachedMembers) as OpenCollectiveMember[];
			if (Array.isArray(parsedMembers) && parsedMembers.length) {
				return this.normalizeMembers(parsedMembers);
			}
		} catch {
			// Ignore corrupted cache.
		}

		return [];
	}

	getOrderedContributors() {
		return [...this.allMembers].sort(
			(a, b) => (b.totalAmountDonated || 0) - (a.totalAmountDonated || 0),
		);
	}

	renderCtaOnly() {
		this.hideContributorTooltip();
		this.stopMarquee();
		this.$members = null;
		this.$track = null;
		this.loopWidthPx = 0;

		// With the CTA disabled and no contributors to show, there is nothing
		// to render — hide the widget rather than leaving an empty pill.
		if (!this.resolveShowCta()) {
			this.$banner.empty().attr('data-oc-view', 'none').hide();
			return;
		}

		const $inner = $j('<div>').addClass('opencollective_inner');
		const $ctaWrapper = $j('<div>').addClass('opencollective_cta_wrapper');
		const $cta = $j('<a>')
			.addClass('opencollective_cta')
			.attr({
				href: 'https://opencollective.com/ancientbeast/contribute',
				target: '_blank',
				rel: 'noopener noreferrer',
				'aria-label': 'Support Ancient Beast on OpenCollective',
			})
			.on('mousedown', (e) => {
				e.stopPropagation();
			})
			.on('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				window.open(
					'https://opencollective.com/ancientbeast/contribute',
					'_blank',
					'noopener,noreferrer',
				);
			})
			.text(OPEN_COLLECTIVE_CTA_LABEL);

		$ctaWrapper.append($cta);
		$inner.append($ctaWrapper);
		this.$banner.empty().append($inner).attr('data-oc-view', 'cta-only');
		this.alignCtaToPixelGrid();
	}

	renderContributors() {
		const contributors = this.getOrderedContributors();
		if (!contributors.length) {
			this.renderCtaOnly();
			return;
		}

		this.hideContributorTooltip();
		this.stopMarquee();

		const $inner = $j('<div>').addClass('opencollective_inner');
		const $pill = $j('<div>').addClass('opencollective_pill');
		const $track = $j('<div>').addClass('opencollective_track');
		const $ctaWrapper = $j('<div>').addClass('opencollective_cta_wrapper');

		contributors.forEach((member) => {
			const href = member.profile || 'https://opencollective.com/ancientbeast';
			const $link = $j('<a>')
				.addClass('opencollective_member')
				.attr({
					href,
					target: '_blank',
					rel: 'noopener noreferrer',
					'aria-label': member.name || 'OpenCollective Supporter',
				})
				.on('mousedown', (e) => {
					e.stopPropagation();
				})
				.on('click', (e) => {
					e.preventDefault();
					e.stopPropagation();
					window.open(href, '_blank', 'noopener,noreferrer');
				})
				.on('mouseenter', (e) => {
					this.showContributorTooltip(
						member.name || 'OpenCollective Supporter',
						e.currentTarget as HTMLElement,
					);
				})
				.on('mouseleave', () => {
					this.hideContributorTooltip();
				});

			if (!member.image) {
				return;
			}

			$link.append(
				$j('<img>')
					.attr({
						src: member.image,
						alt: `${member.name || 'Supporter'} avatar`,
						loading: 'lazy',
						decoding: 'async',
					})
					.on('load', () => {
						if (this.isViewOpen()) {
							this.refreshMarqueeMetrics();
							this.startMarquee();
						}
					})
					.on('error', (e) => {
						// Remove broken avatars so they don't leave empty holes
						// in the marquee track.
						$j(e.currentTarget).closest('.opencollective_member').remove();
						if (this.$track) {
							this.$members = this.$track.children('.opencollective_member');
						}
						if (!this.$members || !this.$members.length) {
							this.renderCtaOnly();
							return;
						}
						if (this.isViewOpen()) {
							this.refreshMarqueeMetrics();
						}
					}),
			);

			$track.append($link);
		});

		const $cta = $j('<a>')
			.addClass('opencollective_cta')
			.attr({
				href: 'https://opencollective.com/ancientbeast/contribute',
				target: '_blank',
				rel: 'noopener noreferrer',
				'aria-label': 'Support Ancient Beast on OpenCollective',
			})
			.on('mousedown', (e) => {
				e.stopPropagation();
			})
			.on('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				window.open(
					'https://opencollective.com/ancientbeast/contribute',
					'_blank',
					'noopener,noreferrer',
				);
			})
			.text(OPEN_COLLECTIVE_CTA_LABEL);

		$pill.append($track);
		$inner.append($pill);
		if (this.resolveShowCta()) {
			$ctaWrapper.append($cta);
			$inner.append($ctaWrapper);
		}
		this.$banner.empty().append($inner).attr('data-oc-view', 'contributors').show();
		this.$track = $track;
		this.$members = $track.children('.opencollective_member');
		this.applyMarqueeOffset();
		this.updateCtaVisibility();
		this.alignCtaToPixelGrid();

		if (this.isViewOpen()) {
			this.refreshMarqueeMetrics();
			this.startMarquee();
		}
	}
}
