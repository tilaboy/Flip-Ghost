# Flip Ghost

A Flappy-Bird-style door game. Flip the ghost up through gaps in a graveyard
course, and press the superpower to pass through obstacles for a short time.

## How to run

Requires Node.js 18 or 20 or newer. The test runner (vitest 2) supports Node 18.0.0 and later 18.x releases, and Node 20 and later.
The server itself uses only Node built-ins, so no runtime packages are needed.

```sh
cd games/flip-ghost
npm install
npm start
```

Open http://127.0.0.1:3000 in a browser. The server listens on 127.0.0.1 only.

### Environment variables

| Variable      | Default            | Meaning                                              |
|---------------|--------------------|------------------------------------------------------|
| `PORT`        | `3000`             | TCP port the server listens on.                      |
| `SCORES_FILE` | `data/scores.json` | JSON file holding the score list. Created on first save. |

Example: `PORT=8080 SCORES_FILE=/tmp/ghost-scores.json npm start`

### Score API

- `GET /api/scores` returns the top 10 entries, highest score first.
- `POST /api/scores` takes `{ "name": string, "score": integer }` and answers 201.
  The name is 1 to 12 printable characters. The score is an integer from 0 to 9999.
  Anything else answers 400 and stores nothing.

## Controls

| Input                     | Action                                                  |
|---------------------------|---------------------------------------------------------|
| Space, or tap the canvas  | Flip the ghost up. The first flip starts the run.       |
| E, or the superpower button | Use the superpower (only when it is ready).           |
| P or Escape               | Pause or resume.                                        |
| Enter                     | Resume while paused, or restart after game over.        |
| Space (after game over)   | Restart. The restart button does the same.              |

Pausing also happens automatically when the browser tab loses visibility.

## Superpower rules

- The superpower has three states: `ready`, `active` and `cooldown`.
- **Ready:** the button is enabled and shows `ready`. It works only while the game
  is `playing`.
- **Active (phase mode):** lasts 10 seconds of simulated time. The ghost passes
  through obstacles during this time. The button shows the seconds left.
- **Cooldown:** starts when phase mode ends and lasts 20 seconds. The button is
  disabled and shows the seconds left until it is ready again.
- **Grace:** if phase mode ends while the ghost overlaps an obstacle, collisions
  stay off for 0.5 seconds so the ghost can leave the obstacle. The grace time is
  `PHASE_GRACE` in `public/src/config.js`.
- The timers use simulation time. They stop while the game is paused, in `ready`,
  or in `gameover`.
- A restart resets the superpower to `ready`.

Tuning values (phase length, cooldown, grace, gravity, gap sizes) are all in
`public/src/config.js`.

## Tests

```sh
npm test
```

The test script runs `vitest run` once and needs no network access. It covers the
page load, the game loop, the flip physics, collisions, the 10 second phase, the
20 second cooldown, and the score API.

## Layout

- `server.js`: static file server and score API. Node built-ins only.
- `public/index.html`, `public/style.css`: the page.
- `public/src/`: game engine, superpower state machine, rendering, and browser wiring.
- `test/`: vitest tests.
