const audioPlayer = document.querySelector('.audio-player-skin');
const skin = new Audio();

// Show total duration when audio data is loaded
skin.addEventListener(
	'loadeddata',
	() => {
		if (audioPlayer) {
			const lengthElement = audioPlayer.querySelector('.time .length');
			if (lengthElement) {
				lengthElement.textContent = getTimeCodeFromNum(skin.duration);
			}
		}
	},
	false,
);

// Click event for scrubbing
if (audioPlayer) {
	const timeline = audioPlayer.querySelector('.timeline-control');
	if (timeline) {
		timeline.addEventListener(
			'click',
			(e: PointerEvent) => {
				const timelineWidth = window.getComputedStyle(timeline).width;
				const timeToSeek = (e.offsetX / parseInt(timelineWidth)) * skin.duration;
				skin.currentTime = timeToSeek;
			},
			false,
		);
	}

	const playBtn = audioPlayer.querySelector('.controls .toggle-play');
	if (playBtn) {
		const syncPlayButton = () => {
			playBtn.classList.toggle('play', skin.paused);
			playBtn.classList.toggle('pause', !skin.paused);
			const label = skin.paused ? 'Play music' : 'Pause music';
			playBtn.setAttribute('aria-label', label);
			playBtn.setAttribute('title', label);
		};
		skin.addEventListener('play', syncPlayButton);
		skin.addEventListener('pause', syncPlayButton);
		syncPlayButton();
	}
}

// Song progress bar
setInterval(() => {
	if (audioPlayer) {
		const progressBar = audioPlayer.querySelector('.progress-music') as HTMLElement;
		if (progressBar) {
			const duration = Number.isFinite(skin.duration) ? skin.duration : 1;
			progressBar.style.width = (skin.currentTime / duration) * 100 + '%';
		}
		const currentTime = audioPlayer.querySelector('.time .current');
		if (currentTime) {
			currentTime.textContent = getTimeCodeFromNum(skin.currentTime);
		}
		const length = audioPlayer.querySelector('.time .length');
		if (length) {
			length.textContent = getTimeCodeFromNum(skin.duration);
		}
	}
}, 500);

function getTimeCodeFromNum(num: number) {
	if (!Number.isFinite(num)) return '0:00';
	let seconds = Math.trunc(num);
	let minutes = Math.trunc(seconds / 60);
	seconds -= minutes * 60;
	const hours = Math.trunc(minutes / 60);
	minutes -= hours * 60;

	if (hours === 0) return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
	return `${String(hours).padStart(2, '0')}:${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export default skin;
