# How to Play Ancient Beast

## Table of Contents
- [Getting Started](#getting-started)
- [Basic Concepts](#basic-concepts)
- [Game Flow](#game-flow)
- [Companion Help](#companion-help)
- [Advanced Tactics](#advanced-tactics)

## Getting Started

### Web Play
1. Visit [AncientBeast.com](https://AncientBeast.com)
2. Choose your preferred game mode (1v1 or 2v2)
3. Click "Play Game" to start

### Playing Locally
1. Clone the repository
2. Install dependencies: `bun install`
3. Start the game: `bun run start:dev`

## Basic Concepts

### The Battlefield
- The game takes place on a hexagonal grid
- Units can span up to 3 hexagons long
- Some traps may alter unit movement

### Units
- Each unit belongs to one of seven factions (based on the seven deadly sins)
- Units have unique stats:
  - Health Points (HP)
  - Energy Points
  - Movement Range
  - Special Abilities

## Game Flow

### Turn Structure
1. **Start Phase**
   - Gain energy
   - Reset action points
   - Activate any start-of-turn effects

2. **Action Phase**
   - Move units
   - Use abilities
   - Attack enemies
   - Each unit can act once per turn

3. **End Phase**
   - Resolve any end-of-turn effects
   - Pass turn to opponent

### Movement
- Units can move within their movement range
- Usually you can't move through occupied hexes
- Some abilities may allow special type of movement

### Combat
- Units can attack enemies within their attack range
- Different attacks may have different areas of effect
- Consider careful positioning for maximum effectiveness

## Companion Help

Ancient Beast has two built-in companions that can help you learn the game and more. Click the large companion portrait to switch to the other one. While using Gargo, Menu stays in the website's upper-left corner. Settings sits to the left of Gargo's chat box; in Settings, Gargo occupies that same position to return to chat.

### Gargo
- Available before a match by clicking Gargo on the pre-match screen, and in-game by flipping to him.
- Friendly basic help with no LLM or API key needed: match setup, the Creature Browser (all 50 units across the seven sin realms), the tutorial, sandbox ideas (describe a scenario and he'll draft a preview), community links and project history.

### Dark Priest
- The advanced companion for training matches: creature/resource/ability tables, queue and threat help, and move recommendations.
- Selecting Dark Priest shows his LLM settings straight up. Choose a provider and model (OpenAI, Anthropic, Google, OpenRouter, Atlas Cloud or Custom), paste your own API key into the focused text area below the settings and press Send to validate and save it. Keys are BYOK (bring your own key) and stay only in your browser's local storage.
- Once a key is saved you can chat with Dark Priest using your own provider/model. The full game remains playable without any key.

### Opening and closing the companion in a match
- Press **C**, or middle/right-click the round marker in the queue.
- Press **O** to observe: toggle the Recco view (this turn's legal moves and threats); press **O** again to close it.
- Left-clicking the round marker opens the tutorial during rounds 1–3 and the companion from round 4 onward.
- Press **ESC** (or the view's close button) to close.

## Advanced Tactics

### Squad Building
- Create balanced squads with complementary abilities
- Consider unit synergies when building your squad
- Adapt your strategy based on opponent's units

### Unit Positioning
- Protect vulnerable units by shielding them
- Set up combos with area-of-effect abilities

### Resource Management
- Manage your energy efficiently
- Plan ahead for powerful abilities
- Consider the action point cost of moves

## Basic Tips
1. Learn your units' abilities thoroughly
2. Plan several turns ahead
3. Watch your positioning
4. Don't waste energy on weak attacks
5. Protect your valuable units
6. Learn to predict opponent moves

## Controls

### Mouse/Touch Controls
- Click/tap unit to select
- Click/tap valid hex to move
- Click/tap ability then target to use
- Right-click/long press to view detailed info
- Round marker: left-click opens tutorial (rounds 1–3) or companion view (round 4+); middle/right-click opens companion view

### Keyboard Controls
- Arrow keys: Navigate
- Space: Confirm selection
- ESC: Cancel action
- QWER: Select abilities
- C: Companion view
- O: Observe (Recco view)

## Game Modes

### 1v1 Mode
- Classic duel between two players
- Full army control
- Strategic army building

### 2v2 Mode
- Team-based battles
- Coordinate with ally
- Shared victory conditions

---

For more detailed information about specific units, abilities, and advanced strategies, visit our [Wiki](https://github.com/FreezingMoon/AncientBeast/wiki) or join our [Discord](https://discord.gg/CtqBsnF85z) community. 
