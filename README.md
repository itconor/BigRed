# Big Red

A home quiz show for the telly. Up to eight players on phones, USB quiz buzzers, or both at once.

## Run it
Needs [Node.js](https://nodejs.org) 20 or newer.

- **Windows:** double-click `start-windows.bat`
- **Linux:** `./start-linux.sh`
- **By hand:** `npm install`, then `npm start`

| Screen | Address |
|---|---|
| TV | `http://localhost:8420/tv` |
| Phones | scan the code on the TV |
| Setup | `http://localhost:8420/setup` (from another machine it asks for the PIN in the server window) |

If phones can't connect, let Node.js through the firewall on private networks (port 8420).

## Running on a server (Docker)
The game runs on the server; the mini PC by the TV shows it and has the buzzers.

1. On the server: copy this folder, `cp .env.example .env`, edit it, then `docker compose up -d --build`.
2. On the mini PC: copy `minipc/` and `lib/` (side by side), set the server address at the top of `minipc/start-windows.bat` or `start-linux.sh`, and run it. It opens the TV screen and passes on the buzzers, lights included.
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
- Open Trivia DB (Setup button): CC BY-SA 4.0, opentdb.com
- `data/charts.json`: UK chart weeks exported from The Dial. Private: don't publish it.
- Film and TV clips: see below
- Music: Setup, then scan a folder of tagged songs

`data/` holds settings, chart data and the list of asked questions, and is never committed.
For home use. Keep it off the public internet.

## Categories
Every three questions somebody picks from four categories. Setup (or the captain's menu, before a game) decides who: last place, the last round's winner, or a vote.

## Film and TV clips
`library/films.txt` and `library/shows.txt` list what clips can come from, with categories and whether it's for grown-ups. Those stay out of the game unless Setup lets them in. Folder names must match yours.

To cut the clips (needs Python 3 and ffmpeg here, and ffmpeg on the server):

    python3 tools/make-clips.py --host user@server --films /path/to/movies --tv /path/to/tv

It only reads from the server, at low priority, and saves to `data/clips`. Run it again after adding titles: it makes only what's missing. Leave out `--host` if the films are on this machine.

## The host
Lines are in `host/lines.txt`, and names that need help being said right are in `host/names.txt`. The local voice (Kokoro, Apache 2.0) downloads about 92 MB the first time, then works offline.
For ElevenLabs: Setup, add your key and pick a voice, list the names of people who play, then make the missing lines.
Some voices gasp at the end of every line; `python3 tools/trim-voice.py` cuts that off new clips and keeps the originals in `data/voice/untrimmed`.
Clips are kept in `data/voice`; copy the `data` folder to move them (it also holds your key, in `data/elevenlabs.json`).

## Tests
`npm test`
