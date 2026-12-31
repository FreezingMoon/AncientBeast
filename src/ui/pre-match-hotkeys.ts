import $j from 'jquery';

const SETTING_KEYS: Record<string, string> = {
	KeyM: 'mode',
	KeyP: 'plasmaPoints',
	KeyS: 'abilityUpgrades',
	KeyT: 'turnTime',
	KeyD: 'idleDemo',
	KeyU: 'activeUnits',
	KeyL: 'loot',
	KeyC: 'timePool',
};

export function isPreMatchEditingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return (
		(target instanceof HTMLInputElement &&
			!['button', 'submit', 'reset', 'checkbox', 'radio'].includes(target.type)) ||
		target.matches('textarea, select') ||
		target.isContentEditable ||
		Boolean(target.closest('[contenteditable="true"]'))
	);
}

export function createPreMatchHotkeys() {
	const modal = document.querySelector<HTMLElement>('#prematch-hotkeys');
	const closeButton = modal?.querySelector<HTMLButtonElement>('.close-button');
	if (!modal || !closeButton) {
		throw new Error('[PreMatchHotkeys] Missing hotkeys view or controls');
	}

	let previousFocus: HTMLElement | null = null;
	const isOpen = () => !modal.classList.contains('hide');
	const close = () => {
		modal.classList.add('hide');
		modal.setAttribute('aria-hidden', 'true');
		if (previousFocus?.isConnected) previousFocus.focus();
		previousFocus = null;
	};
	const open = () => {
		previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		modal.classList.remove('hide');
		modal.setAttribute('aria-hidden', 'false');
		closeButton.focus();
	};
	const toggle = () => (isOpen() ? close() : open());
	closeButton.addEventListener('click', close);

	const handleKeydown = (event: KeyboardEvent): boolean => {
		const helpKey =
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey &&
			(event.code === 'Slash' || event.key === '?');

		if (isOpen()) {
			if ((helpKey || event.code === 'Escape') && !event.repeat) {
				close();
				event.preventDefault();
			} else if (event.code === 'Tab') {
				event.preventDefault();
				closeButton.focus();
			} else if (
				!event.ctrlKey &&
				!event.altKey &&
				!event.metaKey &&
				!(event.target === closeButton && (event.code === 'Enter' || event.code === 'Space'))
			) {
				event.preventDefault();
			}
			return true;
		}

		if (
			isPreMatchEditingTarget(event.target) ||
			document.body.classList.contains('companion-overlay-open')
		) {
			return false;
		}
		if (helpKey) {
			event.preventDefault();
			if (!event.repeat) toggle();
			return true;
		}
		if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;

		const setting = SETTING_KEYS[event.code];
		if (!setting) return false;
		event.preventDefault();
		if (event.repeat) return true;

		const select = document.querySelector<HTMLSelectElement>(`select[name="${setting}"]`);
		if (!select || select.matches(':disabled')) return true;
		const options = Array.from(select.options).filter(
			(option) => !option.disabled && !option.closest('optgroup:disabled'),
		);
		if (options.length < 2) return true;
		const current = options.findIndex((option) => option.value === select.value);
		select.value = options[(current + 1) % options.length].value;
		$j(select).trigger('change');
		return true;
	};

	return { close, handleKeydown, isOpen };
}
