# Tetris

A Tetris clone written in plain HTML, CSS and JavaScript. It has no dependencies, no build step and no audio files: all sound is synthesized with the Web Audio API.

You can play it with a keyboard, an Xbox (or other standard) controller, or touch.

## AI Disclaimer
This project was 100% vibe coded with the help of GitHub Copilot.

## Running

Open `index.html` in a modern browser.

To play on a phone or tablet, serve the folder with any static file server, for example:

```sh
python3 -m http.server 8000
```

Then open `http://<your-computer-ip>:8000` on the device.

## Controls

| Action           | Keyboard          | Xbox controller        | Touch                      |
| ---------------- | ----------------- | ---------------------- | -------------------------- |
| Move left/right  | ← → / A D         | D-pad / left stick     | Drag sideways / ◀ ▶        |
| Soft drop        | ↓ / S             | D-pad ↓ / stick down   | Drag down / ▼              |
| Hard drop        | Space             | D-pad ↑                | Flick down / ⤓             |
| Rotate clockwise | ↑ / X / W         | A                      | Tap the board / ↻          |
| Rotate counter-clockwise | Z / Ctrl  | B / X                  | ↺                          |
| Hold             | C / Shift         | LB / RB                | Flick up / HOLD            |
| Pause / resume   | Esc / P           | Start                  | ❚❚                         |
| Start / restart  | Enter             | Start / A              | PLAY button                |
| Toggle music     | M                 | View                   | ♫ Music button             |
| Toggle sound fx  | N                 | –                      | 🔊 SFX button              |

The on-screen touch buttons appear automatically on touch devices. Holding a direction auto-repeats the move.

## Features

- Shuffled sets of all seven pieces (7-bag randomizer)
- SRS rotation with wall kicks
- Hold piece, 5-piece next preview and ghost piece
- Short delay before a landed piece locks, with a limited number of resets
- Levels every 10 lines, with gravity that speeds up each level
- Scoring: 100 / 300 / 500 / 800 × level for 1–4 lines, plus 1 point per soft-dropped cell and 2 per hard-dropped cell
- Best score saved in `localStorage`
- Synthesized sound effects and a *Korobeiniki* soundtrack (a traditional, public-domain folk song) that speeds up with the level
- Controller rumble on line clears, if the controller supports it
- Responsive layout for desktop and for phones in portrait or landscape
- Pauses automatically when the window loses focus

## Files

| File          | Purpose                                  |
| ------------- | ---------------------------------------- |
| `index.html`  | Page structure                           |
| `style.css`   | Layout and styling                       |
| `tetris.js`   | Game logic, input handling, rendering    |
| `audio.js`    | Synthesized music and sound effects      |
| `favicon.svg` | Site icon                                |

## Notes

- Browsers only allow audio to start after you press a key, click or tap.
- Chrome only detects a controller after you press one of its buttons.
- On iOS, the silent switch mutes the sound.
