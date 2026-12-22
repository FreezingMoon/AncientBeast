import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { MusicPlayer, syncVolumeLabelPosition } from '../../sound/musicplayer';

jest.mock('../../sound/skin', () => ({
	__esModule: true,
	default: {
		paused: true,
		src: '',
		pause: jest.fn(),
		load: jest.fn(),
		play: jest.fn(() => Promise.resolve()),
		addEventListener: jest.fn(),
	},
}));

describe('music player track navigation', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		document.body.innerHTML = '';
	});

	test('positions the volume label while the slider is hidden', () => {
		document.body.innerHTML = `
			<label><input type="range" min="0" max="1" value="1" step="0.02"></label>`;
		const slider = document.querySelector<HTMLInputElement>('input');
		const control = slider?.parentElement;
		if (!slider || !control) {
			throw new Error('Missing volume slider');
		}

		syncVolumeLabelPosition(slider);
		expect(control.style.getPropertyValue('--volume-label-position')).toBe('109px');
		slider.value = '0';
		syncVolumeLabelPosition(slider);
		expect(control.style.getPropertyValue('--volume-label-position')).toBe('27px');
	});

	test('buttons navigate visible tracks and wrap in both directions', () => {
		document.body.innerHTML = `
			<button class="previous-track"></button><button class="next-track"></button>
			<button class="toggle-shuffle" aria-pressed="true"></button>
			<ul id="playlist">
				<li class="epic active-text"><a href="first.ogg">First</a></li>
				<li class="epic"><a href="second.ogg">Second</a></li>
				<li class="rock hidden"><a href="third.ogg">Third</a></li>
			</ul>`;
		const player = new MusicPlayer();
		document.querySelector<HTMLButtonElement>('.toggle-shuffle')?.click();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		const tracks = document.querySelectorAll('#playlist li');

		document.querySelector<HTMLButtonElement>('.previous-track')?.click();
		expect(run.mock.calls[0][0][0]).toBe(tracks[1]);
		document.querySelector<HTMLButtonElement>('.next-track')?.click();
		expect(run.mock.calls[1][0][0]).toBe(tracks[1]);

		tracks[0].classList.remove('active-text');
		tracks[1].classList.add('active-text');
		document.querySelector<HTMLButtonElement>('.next-track')?.click();
		expect(run.mock.calls[2][0][0]).toBe(tracks[0]);

		tracks[0].classList.add('hidden');
		tracks[1].classList.add('hidden');
		tracks[2].classList.remove('hidden');
		document.querySelector<HTMLButtonElement>('.next-track')?.click();
		expect(run.mock.calls[3][0][0]).toBe(tracks[2]);
	});

	test('does not navigate an empty playlist or past an endpoint without repeat', () => {
		document.body.innerHTML = `
			<button class="toggle-shuffle" aria-pressed="true"></button>
			<ul id="playlist"><li class="epic active-text"></li></ul>`;
		const player = new MusicPlayer();
		document.querySelector<HTMLButtonElement>('.toggle-shuffle')?.click();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		player.repeat = false;
		player.playNext();
		player.playPrevious();
		document.querySelector('#playlist li')?.classList.add('hidden');
		player.playNext();
		expect(run).not.toHaveBeenCalled();
	});

	test('play starts the first visible track when none has been loaded', () => {
		document.body.innerHTML = `
			<button class="toggle-play"></button>
			<ul id="playlist"><li class="epic"><a href="first.ogg">First</a></li></ul>`;
		const player = new MusicPlayer();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		document.querySelector<HTMLButtonElement>('.toggle-play')?.click();
		expect(run.mock.calls[0][0][0]).toBe(document.querySelector('#playlist li'));
	});

	test('selecting a track updates the display and closes the dropdown', () => {
		document.body.innerHTML = `
			<div class="audio-player-controls">
				<button class="toggle-shuffle" aria-pressed="true"></button>
				<button class="track-display" aria-expanded="false">
					<span class="track-display__text">No track selected</span>
				</button>
				<div id="playlist-dropdown" hidden><ul class="music-playlist__items"></ul></div>
			</div>
			<div class="framed-modal framed-modal--fluid"><ul id="playlist">
				<li class="epic"><a href="first.ogg">First track</a></li>
				<li class="epic"><a href="second.ogg">Second track</a></li>
				<li class="rock"><a href="third.ogg">Third track</a></li>
			</ul></div>`;
		const player = new MusicPlayer();
		document.querySelector<HTMLButtonElement>('.toggle-shuffle')?.click();
		const display = document.querySelector<HTMLButtonElement>('.track-display');
		const dropdown = document.getElementById('playlist-dropdown');

		display?.click();
		expect(dropdown?.hidden).toBe(false);
		expect(display?.getAttribute('aria-expanded')).toBe('true');
		expect(document.querySelectorAll('#playlist-dropdown li.hidden')).toHaveLength(1);
		document.querySelectorAll<HTMLAnchorElement>('#playlist-dropdown a')[1].click();
		expect(dropdown?.hidden).toBe(true);
		expect(display?.getAttribute('aria-expanded')).toBe('false');
		expect(display?.getAttribute('aria-label')).toBe('Choose track: Second track');
		expect(display?.textContent?.trim()).toBe('Second track');
		expect(document.activeElement).toBe(display);
		expect(document.querySelectorAll('#playlist li')).toHaveLength(3);
		expect(document.querySelector('#playlist li.active-text')?.textContent).toBe('Second track');

		player.playPrevious();
		expect(display?.textContent?.trim()).toBe('First track');
		display?.click();
		expect(document.querySelector('#playlist-dropdown li.active-text')?.textContent).toBe(
			'First track',
		);
		player.playNext();
		expect(document.querySelector('#playlist-dropdown li.active-text')?.textContent).toBe(
			'Second track',
		);
	});

	test('shuffle chooses another visible track and can be toggled off for ordered playback', () => {
		document.body.innerHTML = `
			<button class="toggle-shuffle" aria-pressed="true"></button>
			<ul id="playlist">
				<li class="epic active-text"><a href="first.ogg">First</a></li>
				<li class="epic"><a href="second.ogg">Second</a></li>
				<li class="epic"><a href="third.ogg">Third</a></li>
				<li class="rock"><a href="hidden.ogg">Hidden</a></li>
			</ul>`;
		const player = new MusicPlayer();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		jest.spyOn(Math, 'random').mockReturnValue(0.99);
		const tracks = document.querySelectorAll('#playlist li');
		const shuffle = document.querySelector<HTMLButtonElement>('.toggle-shuffle');

		player.playNext();
		expect(run.mock.calls[0][0][0]).toBe(tracks[2]);
		shuffle?.click();
		expect(shuffle?.getAttribute('aria-pressed')).toBe('false');
		player.playNext();
		expect(run.mock.calls[1][0][0]).toBe(tracks[1]);
		shuffle?.click();
		expect(shuffle?.getAttribute('aria-pressed')).toBe('true');
	});

	test('shuffle handles one or no visible tracks without repeating when repeat is disabled', () => {
		document.body.innerHTML = `
			<ul id="playlist"><li class="epic active-text"><a href="first.ogg">First</a></li></ul>`;
		const player = new MusicPlayer();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		player.playRandom();
		expect(run).toHaveBeenCalledTimes(1);
		player.repeat = false;
		player.playRandom();
		expect(run).toHaveBeenCalledTimes(1);
		document.querySelector('#playlist li')?.classList.add('hidden');
		player.playRandom();
		expect(run).toHaveBeenCalledTimes(1);
	});

	test('track completion follows the shuffle setting', () => {
		document.body.innerHTML = `
			<button class="toggle-shuffle" aria-pressed="true"></button>
			<ul id="playlist">
				<li class="epic active-text"><a href="first.ogg">First</a></li>
				<li class="epic"><a href="second.ogg">Second</a></li>
				<li class="epic"><a href="third.ogg">Third</a></li>
			</ul>`;
		const player = new MusicPlayer();
		const run = jest.spyOn(player, 'run').mockImplementation(() => undefined);
		jest.spyOn(Math, 'random').mockReturnValue(0.99);
		const tracks = document.querySelectorAll('#playlist li');
		const calls = jest.mocked(player.audio.addEventListener).mock.calls;
		const ended = calls.filter(([event]) => event === 'ended').at(-1)?.[1];
		expect(typeof ended).toBe('function');
		if (typeof ended !== 'function') {
			throw new Error('Missing ended listener');
		}

		ended.call(player.audio, new Event('ended'));
		expect(run.mock.calls[0][0][0]).toBe(tracks[2]);
		document.querySelector<HTMLButtonElement>('.toggle-shuffle')?.click();
		ended.call(player.audio, new Event('ended'));
		expect(run.mock.calls[1][0][0]).toBe(tracks[1]);
	});

	test('dismisses the dropdown when clicking outside or pressing Escape', () => {
		document.body.innerHTML = `
			<div class="audio-player-controls">
				<button class="track-display" aria-expanded="false"></button>
				<div id="playlist-dropdown" hidden><ul class="music-playlist__items"></ul></div>
			</div>
			<ul id="playlist"></ul>`;
		new MusicPlayer();
		const display = document.querySelector<HTMLButtonElement>('.track-display');
		const dropdown = document.getElementById('playlist-dropdown');

		display?.click();
		document.body.click();
		expect(dropdown?.hidden).toBe(true);
		expect(display?.getAttribute('aria-expanded')).toBe('false');

		display?.click();
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(dropdown?.hidden).toBe(true);
		expect(document.activeElement).toBe(display);
	});
});
