# Big Red

A home quiz show for the telly. Up to eight players on phones, USB quiz buzzers, or both at once.

## Run it
1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Download this folder and start it. The first start fetches everything else, including FFmpeg for the film clips, so it needs the internet:

- **Windows:** double-click `start-windows.bat`
- **Linux:** `./start-linux.sh`
- **By hand:** `npm install`, then `npm start`

| Screen | Address |
|---|---|
| TV | `http://localhost:8420/tv` |
| Phones | scan the code on the TV |
| Setup | `http://localhost:8420/setup` (from another machine it asks for the PIN in the server window) |

Then open Setup, enter your music, film and TV folders, and press the Find buttons. It plays without any of them, using written questions.

If phones can't connect, let Node.js through the firewall on private networks (port 8420).

## Running on a server (Docker)
The game runs on the server; the mini PC by the TV shows it and has the buzzers.

1. On the server: copy this folder, `cp .env.example .env`, put your folders in it, then `docker compose up -d --build`. In Setup the folders are called `/music`, `/films` and `/tv`.
2. On the mini PC: copy `minipc/` and `lib/` (side by side) and run `minipc/start-windows.bat` or `start-linux.sh`. The first time, it asks for the server's address. It opens the TV screen and passes on the buzzers, lights included.
3. The setup PIN: `docker compose logs bigred`.

`data/` on the server holds everything worth keeping. Speech made elsewhere can be copied into `data/voice`.

## Buzzers
Plug them into the machine running the server. Red joins the game, and red again means ready.
On Linux, once only: `sudo cp deploy/70-quiz-buzzers.rules /etc/udev/rules.d/ && sudo udevadm control --reload`, then replug.
If the server is on another machine, plug them into the one showing the TV page and its browser reads them instead (no lights that way).

## TV keys
`Enter` start, `P` pause, `N` skip, `B` never show this film clip again, `F` full screen. `/tv?mute` is silent.
The first phone to join is the captain and has the same controls in its menu.

## Questions
- `packs/*.txt`: your own, one per line, `Category | Question | Right | Wrong | Wrong | Wrong`
- Open Trivia DB (Setup button): CC BY-SA 4.0, opentdb.com. Some of the recordings in `voice/` read its questions, under the same licence
- `data/charts.json`: UK chart weeks, if you have them. None come with the game.
- Film and TV clips: see below
- Music: Setup, then **Find my music**. Tags are used first, then file names like `Artist - Title`, then folders. A folder called `90s` puts its songs in that decade. In Docker, set `MUSIC_DIR` in `.env`; it is mounted read-only. With no music, the game still asks written questions from `library/songs.txt`

`data/` holds settings, chart data and the list of asked questions, and is never committed.
For home use. Keep it off the public internet.

## Categories
Every three questions somebody picks from four categories. Setup (or the captain's menu, before a game) decides who: last place, the last round's winner, or a vote.

## Film and TV clips
The game cuts its own short clips from films and shows you already have. No clips come with it: you're responsible for the films you use, and the clips are for your own home, not for sharing.

1. In Docker only: set `FILMS_DIR` and `TV_DIR` in `.env`, then use `/films` and `/tv` below.
2. In Setup, enter your folders and press **Find my films**. File names can be messy (`Grease.1978.1080p.mkv`), but the year matters: names without one are listed for you to check.
3. Press **Make clips**. It works quietly in the background and waits while a game is on.

Your films are only ever read. `library/films.txt` and `library/shows.txt` list the titles the game knows, with categories, other names, and whether they're for grown-ups. Those stay out unless Setup lets them in. Add a line to add a title, then restart the game.

If the films are on another machine, `tools/make-clips.py --host user@server --films /path --tv /path` does the same over ssh (needs Python 3; folder names must match the lists exactly).

## The host
Lines are in `host/lines.txt`, and names that need help being said right are in `host/names.txt`. The local voice (Kokoro, Apache 2.0) downloads about 92 MB the first time, then works offline.
The host's lines come with the game, in `voice/`: every built-in line and question, plus 150 common names. They were made with ElevenLabs. Anything else, such as another name, is made by the local voice.

To use an ElevenLabs voice of your own: Setup, add your key and pick a voice, list the names of people who play, then make the missing lines.
Some voices gasp at the end of every line; `python3 tools/trim-voice.py` cuts that off new clips and keeps the originals in `data/voice/untrimmed`.
Clips are kept in `data/voice`; copy the `data` folder to move them (it also holds your key, in `data/elevenlabs.json`).

## Tests
`npm test`

## Licence
The code and the question packs are [MIT](LICENSE). The recordings in `voice/` are not: see [voice/README.md](voice/README.md). FFmpeg is a separate program under the GPL, fetched from the [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) project when you install; it isn't part of this repository.

## The look

The TV draws a 3D studio with three.js (MIT). If the browser can't, or you open `/tv?flat`, it uses a simpler screen. The characters are in `public/cast.js`; after changing one, run `node tools/faces.mjs` to retake the pictures the phones use.

Each player picks a buzzer noise in the lobby. It plays on the TV and on their own phone; the phone's menu turns it off.
