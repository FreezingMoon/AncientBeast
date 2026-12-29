import skin from './skin';
import beastAudioFile from 'assets/sounds/AncientBeast.ogg';
import { playAudioOnNextGesture } from './audio-context';
import { getCurrentAudioSettings, saveAudioSettings } from './soundsys';

interface JQueryEventObject {
	preventDefault(): void;
	stopPropagation(): void;
	target: HTMLElement;
	currentTarget: HTMLElement;
}

interface JQuery<T = HTMLElement> extends ArrayLike<T> {
	addClass(className: string): this;
	removeClass(className?: string): this;
	toggleClass(className: string, state?: boolean): this;
	hasClass(className: string): boolean;
	find(selector: string): JQuery<HTMLElement>;
	parent(): JQuery<HTMLElement>;
	children(): JQuery<HTMLElement>;
	attr(name: string): string | undefined;
	text(): string;
	off(event: string): this;
	on(event: string, handler: (e: JQueryEventObject) => void): this;
	not(selector: string): JQuery<HTMLElement>;
	length: number;
	[index: number]: T;
}

import $j from 'jquery';

export function syncVolumeLabelPosition(slider: HTMLInputElement): void {
	const min = Number(slider.min);
	const max = Number(slider.max);
	const value = Number(slider.value);
	if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(value)) {
		return;
	}

	const control = slider.parentElement;
	if (!control) {
		return;
	}

	const trackLength = slider.offsetWidth || 128;
	const controlLength = control.clientHeight || 136;
	const thumbLength =
		Number.parseFloat(getComputedStyle(control).getPropertyValue('--volume-thumb-length')) || 46;
	const ratio = (value - min) / (max - min);
	const trackInset = Math.max(0, (controlLength - trackLength) / 2);
	const labelPosition = trackInset + thumbLength / 2 + ratio * (trackLength - thumbLength);

	control.style.setProperty('--volume-label-position', `${labelPosition}px`);
}

export class MusicPlayer {
	audio: HTMLAudioElement;
	playlist: JQuery<HTMLElement>;
	tracks: JQuery<HTMLElement>;
	repeat: boolean;
	beastAudio: HTMLAudioElement;
	private shuffle = true;
	private _cancelGestureRetry: (() => void) | null = null;
	currentlyPlaying?: JQuery<HTMLElement>;

	constructor(initialVolume = 0.25) {
		this.audio = skin as unknown as HTMLAudioElement;
		this.playlist = $j('#playlist');
		this.tracks = this.playlist.find('li.epic');

		this.repeat = true;

		this.audio.volume = initialVolume;
		(this.audio as any)._preferredVolume = initialVolume;
		this.audio.pause();

		this.beastAudio = new Audio(beastAudioFile);

		$j('#genre-epic').addClass('active-text');
		this.playlist.find('li').not('.epic').addClass('hidden');

		// Debug genre selection
		$j('.musicgenres__title')
			.off('click')
			.on('click', (e: JQuery.ClickEvent) => {
				e.preventDefault();
				e.stopPropagation();

				const clickedGenre = $j(e.target);
				clickedGenre.toggleClass('active-text');

				if (!clickedGenre.hasClass('active-text')) {
					// The inner text is capitalized but the class name is not (e.g Epic vs epic).
					// We must use toLowerCase so that it works correctly.
					const clickedGenreClass = (e.target as HTMLElement).innerText.toLowerCase();
					const unusedTracks = this.playlist.find(`li.${clickedGenreClass}`);
					unusedTracks.addClass('hidden');
				}

				const activeGenres = clickedGenre.parent().find('.active-text');
				const allGenres = clickedGenre.parent().find('.musicgenres__title'); // This will fetch all the genres

				const activeGenresSelectors = Array.prototype.map.call(
					activeGenres.length === 0 ? allGenres : activeGenres, // Here if no genre is active then all genres shall pass
					(genreNode: HTMLElement) => `li.${genreNode.innerText.toLowerCase()}`,
				);
				const allGenresSelectors = Array.prototype.map.call(
					allGenres,
					(genreNode: HTMLElement) => `li.${genreNode.innerText.toLowerCase()}`,
				);
				const activeTracks = this.playlist.find(activeGenresSelectors.join());
				const allTracks = this.playlist.find(allGenresSelectors.join()); // This will fetch all the tracks

				allTracks.addClass('hidden'); // First we will hide all the tracks and then
				activeTracks.removeClass('hidden'); // Make the active ones visible
				this.refreshPlaylistDropdown();
			});

		// Debug playlist track selection
		this.playlist
			.find('li')
			.off('click')
			.on('click', (e: JQuery.ClickEvent) => {
				e.preventDefault();
				e.stopPropagation();
				this.run($j(e.currentTarget));
				this.closePlaylist();
			});

		$j('#playlist-dropdown')
			.off('click')
			.on('click', (e: JQuery.ClickEvent) => {
				const item = (e.target as Element).closest<HTMLElement>('li[data-track-index]');
				if (!item) {
					return;
				}
				const track = this.playlist.find('li')[Number(item.dataset.trackIndex)];
				if (track) {
					e.preventDefault();
					e.stopPropagation();
					this.run($j(track));
					this.closePlaylist(true);
				}
			});

		$j('.track-display')
			.off('click')
			.on('click', () => {
				const dropdown = document.getElementById('playlist-dropdown');
				if (dropdown) {
					this.setPlaylistOpen(dropdown.hidden);
				}
			});
		$j(document)
			.off('.musicPlayerDropdown')
			.on('click.musicPlayerDropdown', (e: JQuery.ClickEvent) => {
				const controls = document.querySelector('.audio-player-controls');
				if (controls && !controls.contains(e.target as Node)) {
					this.closePlaylist();
				}
			})
			.on('keydown.musicPlayerDropdown', (e: JQuery.KeyDownEvent) => {
				const dropdown = document.getElementById('playlist-dropdown');
				if (e.key === 'Escape' && dropdown && !dropdown.hidden) {
					e.preventDefault();
					e.stopPropagation();
					this.closePlaylist(true);
				}
			});

		$j('.previous-track')
			.off('click')
			.on('click', () => this.playPrevious());
		$j('.next-track')
			.off('click')
			.on('click', () => this.playNext());
		$j('.toggle-shuffle')
			.attr('aria-pressed', String(this.shuffle))
			.off('click')
			.on('click', (e: JQuery.ClickEvent) => {
				this.shuffle = !this.shuffle;
				e.currentTarget.setAttribute('aria-pressed', String(this.shuffle));
			});
		$j('.toggle-play')
			.off('click')
			.on('click', () => {
				if (!this.audio.paused) {
					this.audio.pause();
				} else if (!this.audio.src) {
					this.playAdjacent(1);
				} else {
					this.playAudio();
				}
			});

		this.audio.addEventListener('ended', () => {
			if (this.shuffle) {
				this.playRandom();
			} else {
				this.playAdjacent(1);
			}
		});

		$j('.audio-player-beast')
			.off('click')
			.on('click', (e: JQuery.ClickEvent) => {
				e.stopPropagation();
				// Perform on beast click
				this.beastAudio.play();
			});

		// Volume sliders requested
		const volSlider = $j('#vol') as any;
		if (volSlider && volSlider.length) {
			volSlider.val(String(this.audio.volume));
		}
		$j('#vol')
			.off('change input')
			.on('change input', (e: JQuery.ChangeEvent) => {
				const input = e.target as HTMLInputElement;
				const vol = Number(input.value);
				(this.audio as any)._preferredVolume = vol;
				this.audio.volume = vol;
				syncVolumeLabelPosition(input);
				const game = (window as unknown as { G?: any }).G;
				if (game?.soundsys) {
					saveAudioSettings(getCurrentAudioSettings(game.soundsys));
				}
			});

		$j('#sfx')
			.off('change input')
			.on('change input', (e: JQuery.ChangeEvent) => {
				const input = e.target as HTMLInputElement;
				syncVolumeLabelPosition(input);
				const game = (window as unknown as { G?: any }).G;
				if (game && game.soundsys) {
					game.soundsys.allEffectsMultiplier = Number(input.value);
					saveAudioSettings(getCurrentAudioSettings(game.soundsys));
				}
			});

		const volumeSliders = document.querySelectorAll<HTMLInputElement>('#sfx, #vol');
		volumeSliders.forEach(syncVolumeLabelPosition);
	}

	getCurrentTrackIndex(): number {
		return Array.prototype.findIndex.call(this.tracks, (track: HTMLElement) =>
			track.classList.contains('active-text'),
		);
	}

	private setPlaylistOpen(open: boolean): void {
		const dropdown = document.getElementById('playlist-dropdown');
		const display = document.querySelector<HTMLButtonElement>('.track-display');
		if (dropdown && display) {
			dropdown.hidden = !open;
			display.setAttribute('aria-expanded', String(open));
			if (open) {
				this.refreshPlaylistDropdown();
			}
		}
	}

	private refreshPlaylistDropdown(): void {
		const dropdown = document.getElementById('playlist-dropdown');
		const list = dropdown?.querySelector('.music-playlist__items');
		if (!dropdown || dropdown.hidden || !list) {
			return;
		}
		const items = Array.from(this.playlist.find('li'), (track, index) => {
			const item = track.cloneNode(true) as HTMLElement;
			item.dataset.trackIndex = String(index);
			return item;
		});
		list.replaceChildren(...items);
	}

	closePlaylist(restoreFocus = false): void {
		this.setPlaylistOpen(false);
		if (restoreFocus) {
			document.querySelector<HTMLButtonElement>('.track-display')?.focus();
		}
	}

	playRandom(): void {
		const tracks = this.playlist.find('li').not('.hidden');
		if (!tracks.length) {
			this.stopMusic();
			return;
		}

		const currentIndex = Array.prototype.findIndex.call(tracks, (track: HTMLElement) =>
			track.classList.contains('active-text'),
		);
		if (tracks.length === 1 && currentIndex === 0 && !this.repeat) {
			return;
		}
		const excludeCurrent = currentIndex !== -1 && tracks.length > 1;
		let index = Math.floor(Math.random() * (tracks.length - (excludeCurrent ? 1 : 0)));
		if (excludeCurrent && index >= currentIndex) {
			index++;
		}
		this.run($j(tracks[index]));
	}

	playNext(): void {
		if (this.shuffle) {
			this.playRandom();
		} else {
			this.playAdjacent(1);
		}
	}

	playPrevious(): void {
		this.playAdjacent(-1);
	}

	private playAdjacent(direction: 1 | -1): void {
		const tracks = this.playlist.find('li').not('.hidden');
		if (!tracks.length) {
			return;
		}
		const currentIndex = Array.prototype.findIndex.call(tracks, (track: HTMLElement) =>
			track.classList.contains('active-text'),
		);
		let nextIndex =
			currentIndex === -1 ? (direction === 1 ? 0 : tracks.length - 1) : currentIndex + direction;
		if (nextIndex < 0 || nextIndex >= tracks.length) {
			if (!this.repeat) {
				return;
			}
			nextIndex = (nextIndex + tracks.length) % tracks.length;
		}
		this.run($j(tracks[nextIndex]));
	}

	run(track: JQuery<HTMLElement>): void {
		// Style the active track in the playlist
		const link = track.find('a');
		const nextSrc = link.attr('href');

		if (!nextSrc) {
			return;
		}

		const display = document.querySelector<HTMLButtonElement>('.track-display');
		const title = display?.querySelector('.track-display__text');
		if (display && title) {
			const trackName = link.text().trim();
			title.textContent = trackName;
			display.setAttribute('aria-label', `Choose track: ${trackName}`);
			display.title = trackName;
		}

		const resolvedNextSrc = new URL(nextSrc, window.location.href).href;
		const currentSrc = this.audio.currentSrc || this.audio.src;
		if (currentSrc === resolvedNextSrc && !this.audio.paused) {
			return;
		}

		track.addClass('active-text');
		(track as any).siblings?.().removeClass('active-text');
		this.refreshPlaylistDropdown();
		this.audio.src = nextSrc;
		this.audio.load();

		this.cancelGestureRetry();
		this.playAudio();
	}

	private playAudio(): void {
		this.audio.play().catch((error: any) => {
			if (error?.name === 'AbortError') {
				return;
			}
			if (error?.name === 'NotAllowedError') {
				// iOS/Safari refuse playback that did not start from a user
				// gesture (issue #2530): retry on the next one instead of
				// staying silent.
				this.playOnNextGesture();
				return;
			}
			console.error('Error playing audio:', error);
		});
	}

	/**
	 * Arm a one-shot retry so a track blocked by the autoplay policy starts
	 * on the next user interaction. Stays armed across refusals; cancelled
	 * when the track changes or music stops.
	 */
	playOnNextGesture() {
		if (this._cancelGestureRetry) {
			return;
		}

		this._cancelGestureRetry = playAudioOnNextGesture(() => this.audio.play());
	}

	cancelGestureRetry() {
		if (!this._cancelGestureRetry) {
			return;
		}

		this._cancelGestureRetry();
		this._cancelGestureRetry = null;
	}

	stopMusic(): void {
		this.cancelGestureRetry();
		if (this.audio && typeof this.audio.pause === 'function') {
			this.audio.pause();
		}
	}
}
