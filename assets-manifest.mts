import { promises as fs } from 'fs';
import { resolve, relative } from 'path';

// Vite plugin to generate a static asset manifest for Phaser autoload
let isDev = false;

export default function phaserAssetManifestPlugin({
	// Assets handed to Phaser before a match starts. Keep this list to the art the
	// board cannot be drawn without: the shared unit sprites (traps, objects, effect
	// puffs) and the hex/frame chrome named below. Everything else — per-unit
	// cardboards, drop pickups, backgrounds, artwork, avatars and the rest of the
	// interface art — is fetched on demand. See issue #678.
	assetDirs = ['assets/units/sprites'],
	// Board chrome lives in `assets/interface` alongside a lot of UI-only art, so
	// it is named file by file rather than swept up by directory. Add a path here
	// only when the board genuinely cannot render without it.
	assetFiles = [
		'assets/icons/forward.svg',
		'assets/icons/skip.svg',
		'assets/interface/hexes/ability_range.png',
		'assets/interface/frames/frame.png',
		'assets/interface/hexes/hex.png',
		'assets/interface/hexes/hex_dashed.png',
		'assets/interface/hexes/hex_dashed_red.png',
		'assets/interface/hexes/hex_dashed_blue.png',
		'assets/interface/hexes/hex_dashed_orange.png',
		'assets/interface/hexes/hex_dashed_green.png',
		'assets/interface/hexes/hex_deadzone.png',
		'assets/interface/hexes/hex_hover_red.png',
		'assets/interface/hexes/hex_hover_blue.png',
		'assets/interface/hexes/hex_hover_orange.png',
		'assets/interface/hexes/hex_hover_green.png',
		'assets/interface/hexes/hex_red.png',
		'assets/interface/hexes/hex_blue.png',
		'assets/interface/hexes/hex_orange.png',
		'assets/interface/hexes/hex_green.png',
		'assets/interface/hexes/hex_path.png',
		'assets/interface/hexes/input.png',
		'assets/interface/hexes/target.png',
		'assets/interface/loading/loadingEmpty.png',
		'assets/interface/loading/loadingFull.png',
		'assets/interface/indicators/red_frozen.png',
		'assets/interface/indicators/red_health.png',
		'assets/interface/indicators/red_plasma.png',
		'assets/interface/indicators/blue_frozen.png',
		'assets/interface/indicators/blue_health.png',
		'assets/interface/indicators/blue_plasma.png',
		'assets/interface/indicators/orange_frozen.png',
		'assets/interface/indicators/orange_health.png',
		'assets/interface/indicators/orange_plasma.png',
		'assets/interface/indicators/green_frozen.png',
		'assets/interface/indicators/green_health.png',
		'assets/interface/indicators/green_plasma.png',
	],
	soundDirs = [
		'assets/sounds',
		'assets/units/sfx',
		'assets/units/shouts',
		'assets/music/epic',
		'assets/music/rock',
	],
	screenDirs = ['assets/interface/screens'],
	locationDirs = ['assets/locations'],
	// Directories published for `assets.getUrl()` lookups. These are NOT part of
	// the Phaser preload manifest: `getUrl` is used for cards, ability icons and
	// other UI art that is fetched on demand, and by the on-demand Phaser loaders
	// (cardboards, backgrounds) that resolve a texture key to its URL.
	urlDirs = [
		'assets/cards',
		'assets/drops',
		'assets/icons',
		'assets/interface',
		'assets/locations',
		'assets/sounds',
		'assets/stats',
		'assets/units/abilities',
		'assets/units/artwork',
		'assets/units/avatars',
		'assets/units/cardboards',
		'assets/units/sprites',
	],
	output = 'assets/index.ts',
} = {}) {
	async function generateManifest() {
		const manifest: Record<string, string> = {};
		const assetPaths: Record<string, string> = {};
		const preload: string[] = [];
		for (const dir of assetDirs) {
			preload.push(...(await listFiles(dir)));
		}
		preload.push(...assetFiles);
		for (const relPath of preload) {
			if (!(await exists(relPath))) {
				console.warn(`[assets-manifest] preloading missing asset: ${relPath}`);
				continue;
			}
			manifest[relPath] = relPath;
			assetPaths[relPath] = relPath;
		}
		// Gather all sound files and add short keys
		const soundPaths: string[] = [];
		for (const dir of soundDirs) {
			for (const relPath of await listFiles(dir)) {
				if (/\.(ogg|mp3|wav)$/i.test(relPath)) {
					soundPaths.push(relPath.replace(/^assets\//, '').replace(/\.(ogg|mp3|wav)$/i, ''));
					assetPaths[relPath] = relPath;
				}
			}
		}
		// Register the remaining published assets so `assets.getUrl()` can resolve
		// the on-demand UI art (cards, ability icons, stat icons) and the on-demand
		// Phaser textures (cardboards, backgrounds). These are kept out of
		// `manifest` so they are not force-preloaded into Phaser.
		for (const dir of urlDirs) {
			for (const relPath of await listFiles(dir)) {
				assetPaths[relPath] = relPath;
			}
		}
		// Gather location paths (assets/locations/*.jpg|png -> basename without
		// extension; the extension is resolved later via assets.getUrl()).
		const locationPaths: string[] = [];
		const pngPaths: string[] = [];
		const jpgPaths: string[] = [];
		for (const dir of locationDirs) {
			for (const relPath of await listFiles(dir)) {
				const isPng = /\.png$/i.test(relPath);
				const isJpg = /\.jpe?g$/i.test(relPath);
				if (!isPng && !isJpg) continue;
				const shortKey = relPath.replace(/^assets\/locations\//, '').replace(/\.(jpe?g|png)$/i, '');
				if (isPng) pngPaths.push(shortKey);
				else jpgPaths.push(shortKey);
			}
		}
		const chosen = isDev ? (pngPaths.length ? pngPaths : jpgPaths) : jpgPaths;
		locationPaths.push(...chosen);

		const screenPaths: string[] = [];
		for (const dir of screenDirs) {
			const prefix = `${dir.replace(/\/$/, '')}/`;
			for (const relPath of await listFiles(dir)) {
				if (!/\.(jpe?g|png)$/i.test(relPath)) continue;
				screenPaths.push(relPath.slice(prefix.length).replace(/\.(jpe?g|png)$/i, ''));
			}
		}
		screenPaths.sort((a, b) => {
			if (a === 'Reaper') return -1;
			if (b === 'Reaper') return 1;
			return a.localeCompare(b);
		});

		const js = `// Auto-generated by phaserAssetManifestPlugin\nexport const phaserAutoloadAssetPaths = ${JSON.stringify(
			manifest,
			null,
			2,
		)};\nexport const assetPaths = ${JSON.stringify(
			assetPaths,
			null,
			2,
		)};\nexport const soundPaths = ${JSON.stringify(
			soundPaths,
			null,
			2,
		)};\nexport const locationPaths = ${JSON.stringify(
			locationPaths,
			null,
			2,
		)};\nexport const screenPaths = ${JSON.stringify(screenPaths, null, 2)};\n`;
		await fs.writeFile(resolve(process.cwd(), output), js, 'utf8');
	}

	return {
		name: 'phaser-asset-manifest',
		configResolved(config) {
			isDev = config.command === 'serve';
		},
		// apply: undefined, // Run in both serve and build modes
		async buildStart() {
			await generateManifest();
		},
		configureServer(server) {
			const manifestDirs = [...locationDirs, ...screenDirs];
			const watchDirs = manifestDirs.map((dir) => resolve(process.cwd(), dir));
			for (const dir of watchDirs) {
				server.watcher.add(dir);
			}
			server.watcher.on('add', async (file) => {
				const relPath = relative(process.cwd(), file).replace(/\\/g, '/');
				if (manifestDirs.some((d) => relPath.startsWith(d)) && /\.(jpe?g|png)$/i.test(relPath)) {
					console.log(`[assets-manifest] Background added: ${relPath}`);
					await generateManifest();
				}
			});
			server.watcher.on('unlink', async (file) => {
				const relPath = relative(process.cwd(), file).replace(/\\/g, '/');
				if (manifestDirs.some((d) => relPath.startsWith(d)) && /\.(jpe?g|png)$/i.test(relPath)) {
					console.log(`[assets-manifest] Background removed: ${relPath}`);
					await generateManifest();
				}
			});
		},
	};
}

async function exists(relPath: string): Promise<boolean> {
	try {
		await fs.stat(resolve(process.cwd(), relPath));
		return true;
	} catch (e) {
		return false;
	}
}

// Recursively list the files under `dir` as cwd-relative, slash-separated paths.
// A missing directory yields an empty list so a stale config entry never breaks
// the build.
async function listFiles(dir: string): Promise<string[]> {
	let files: string[] = [];
	let entries;
	try {
		entries = await fs.readdir(resolve(process.cwd(), dir), { withFileTypes: true });
	} catch (e) {
		return files;
	}
	for (const entry of entries) {
		const res = resolve(dir, entry.name);
		if (entry.isDirectory()) {
			files = files.concat(await listFiles(res));
		} else {
			files.push(relative(process.cwd(), res).replace(/\\/g, '/'));
		}
	}
	return files;
}
