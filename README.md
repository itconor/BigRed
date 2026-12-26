# Big Red

A home quiz show for the telly. The TV shows the studio, everyone's phone is their buzzer, and a host reads out the questions. For one to eight players, with phones, USB quiz buzzers, or both at once.

![Four players in the studio, waiting for one more to be ready](docs/join.jpg)

- A 3D studio with characters, podiums and a different buzzer noise for each player
- 2,034 written questions, 194 of them on UK chart history, plus over 1,000 songs and 1,300 films and shows it knows how to ask about
- Plays your own music: who is it, what is it, speeded up, slowed down or backwards
- Cuts its own short clips from films and shows you already have
- Works with Plex: connect your own server at home and use the music, films and TV on it
- Works with none of that added, and without the internet. The one exception: the first time someone has a name the host hasn't recorded, it fetches a spare voice (92 MB, once) to say it
- No accounts and no adverts. Your names and files stay on your computer, unless you choose to add your own ElevenLabs key

## Get the app
Download it from the [releases page](https://github.com/itconor/BigRed/releases/latest).

| | Download | Then |
|---|---|---|
| **Windows** 10 or 11 | `Big-Red-…-Windows-Setup.exe` | Open it and follow the steps. Windows may say "Windows protected your PC", because the installer isn't signed: press **More info**, then **Run anyway**. |
| **Mac** (macOS 13 or newer, Apple or Intel) | `Big-Red-…-Mac.dmg` | Open it and drag Big Red to Applications. |

### Play
1. Open Big Red and move the window to your TV. Press **Full screen** (move the mouse to see the buttons). `Esc` comes back out.
2. Everyone scans the code with their phone's camera. Phones need to be on the **same Wi-Fi** as the computer. There's nothing to install on them.
3. Pick a character and a noise, then hit the big red button. When everybody is lit up, it starts.

If your Mac asks whether Big Red can find devices on your network or accept connections, say **Allow**. That's how phones join. Still stuck? Press **Phones can't join?** in the app.

The first time it opens, Big Red walks you through choosing your music, film and TV folders, checking the sound and getting phones to join. Skip any of it. To change something later, press **Setup**. Your files are only ever read.

## How it plays
![Conor picks from four categories, on the TV and on the phone](docs/category.jpg)

Every few questions somebody picks from four categories: whoever is last, the last round's winner, or a vote.

| Round | |
|---|---|
| **Everyone In** | Everybody answers. Every right answer is worth 250. |
| **Quick Draw** | Everybody answers, and the fastest right answers score the most. |
| **Beat the Intro** | Every song is worth 500, and dropping. Answer before the points run out. |
| **Daylight Robbery** | Hit the red button first, get it right, then pick someone to rob. |
| **Hot Potato** | Answer right to pass the bomb on. Don’t be holding it when it goes off. |
| **Pie in the Face** | First right answer throws a pie. Two pies and you’re out. Last one clean gets 1,000. |
| **High Rollers** | See the category, place your bet. Right wins it, wrong loses it. |
| **Beat the Clock** | Your points are now time, and it’s running out. Answer to stop your clock. Last one standing wins. |

| | |
|---|---|
| ![A song question with a spinning record](docs/song.jpg) | ![Granny has the bomb](docs/bomb.jpg) |
| ![Bang! Granny loses 300](docs/bang.jpg) | ![Podiums rise to show the scores](docs/scores.jpg) |

![The winner's celebration](docs/winner.jpg)

## Run it without the app
This is the way for Linux, or to change how it works.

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

The first time you open the TV address on the machine running the game, it walks you through choosing your folders. After that, use Setup. It plays without any folders, using written questions.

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

## Children
Tap **Playing as a child?** on the phone while everyone's joining. The captain can set it for anybody from the menu, and keys 1 to 4 on the TV's keyboard set it for the wired buzzers. With a child in the game:
- more of the questions are easy ones, and the bomb always gives a child an easy one
- children get a few extra seconds after everyone else's time is up
- Quick Draw counts half their time, and they get longer with the bomb, after buzzing, and on the countdown

## Family photos and videos
Setup, then **Add photos and videos**, or scan the code there to add them from a phone. Type a question and four answers. Videos are cut to 12 seconds. With three or more, "Our Family" becomes a category. The game keeps its own copies in `data/family`, without the date and place, and never sends them anywhere.

## Scoreboard
Every finished game counts: wins, best score, the reigning champion and the fastest buzz. It shows on the TV while people join and in the phone menu. Only players who've typed a name count. Remove somebody or start again in Setup.

## Questions
- Your own: text files in `data/packs`, one question per line, `Category | Question | Right | Wrong | Wrong | Wrong`, with `| easy` on the end if a child could get it. In the app, press **Open it** in Setup. A category needs six questions before it's offered
- `packs/*.txt`: the ones that come with the game
- Open Trivia DB (Setup button): CC BY-SA 4.0, opentdb.com. Some of the recordings in `voice/` read its questions, under the same licence
- `data/charts.json`: UK chart weeks, if you have them. None come with the game; the Chart Hits category uses its own written questions, and mixes in the chart weeks when there are some.
- Film and TV clips: see below
- Music: Setup, then **Find my music**. Tags are used first, then file names like `Artist - Title`, then folders. A folder called `90s` puts its songs in that decade. In Docker, set `MUSIC_DIR` in `.env`; it is mounted read-only. With no music, the game still asks written questions from `library/songs.txt`

`data/` holds settings, chart data and the list of asked questions, and is never committed.
Once a day it asks GitHub whether there's a newer version. Nothing about you is sent, and you can turn it off in Setup.

For home use. Keep it off the public internet.

## Categories
Every three questions somebody picks from four categories. Setup (or the captain's menu, before a game) decides who: last place, the last round's winner, or a vote.

## Plex
Got a Plex server at home? In Setup, press **Connect Plex** and type the code it shows at [plex.tv/link](https://plex.tv/link). Then choose which libraries to use. You can use folders as well.

- The game only reads from Plex. It works with a server on the same home network, and doesn't use anything Plex streams itself.
- Songs play straight from your server. Film and TV clips are cut once and kept on the game machine, so they carry on working without it.
- The game never sees your password. The sign-in is kept in `data/plex.json`; **Sign out of Plex** removes it, or remove "Big Red quiz" from your Plex account's authorised devices.

Works with Plex. Plex is a trademark of Plex, Inc., which hasn't made or endorsed this game.

## Film and TV clips
The game cuts its own short clips from films and shows you already have. No clips come with it: you're responsible for the films you use, and the clips are for your own home, not for sharing.

1. In Docker only: set `FILMS_DIR` and `TV_DIR` in `.env`, then use `/films` and `/tv` below.
2. In Setup, enter your folders and press **Find my films**. File names can be messy (`Grease.1978.1080p.mkv`), but the year matters: names without one are listed for you to check.
3. Press **Make clips**. It works quietly in the background and waits while a game is on.

Your films are only ever read. `library/films.txt` and `library/shows.txt` list the titles the game knows, with categories, other names, and whether they're for grown-ups. Those stay out unless Setup lets them in. Add a line to add a title, then restart the game.

If the films are on another machine, `tools/make-clips.py --host user@server --films /path --tv /path` does the same over ssh (needs Python 3; folder names must match the lists exactly).

## The host
Lines are in `host/lines.txt`, and names that need help being said right are in `host/names.txt`. The local voice (Kokoro, Apache 2.0) downloads about 92 MB the first time, then works offline.
The host's lines come with the game, in `voice/`: every built-in line and question, plus about 1100 names, listed in `host/recorded.txt`. They were made with ElevenLabs. Anything else, such as another name, is made by the local voice.

To use an ElevenLabs voice of your own: Setup, add your key and pick a voice, list the names of people who play, then make the missing lines.
Some voices gasp at the end of every line; `python3 tools/trim-voice.py` cuts that off new clips and keeps the originals in `data/voice/untrimmed`.
Clips are kept in `data/voice`; copy the `data` folder to move them (it also holds your key, in `data/elevenlabs.json`).

## Building the app
In `app/`, after `npm install`. Build somewhere that isn't synced to a cloud drive.

```
node stage.mjs win32 x64 /tmp/bigred
STAGE=/tmp/bigred/win32-x64 OUT=/tmp/bigred/out npx electron-builder --win --x64 -c electron-builder.mjs
```
For a Mac: `./make-mac.sh /tmp/bigred <output folder>`. Notarising uses the Apple account signed in to Xcode.

## Tests
`npm test`

## Licence
The code and the question packs are [MIT](LICENSE). The recordings in `voice/` are not: see [voice/README.md](voice/README.md). FFmpeg is a separate program under the GPL, from the [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) project. It isn't part of this repository, but it is inside the Mac and Windows apps, with its licence (Help, then Licences). [Source code](https://ffmpeg.org/download.html).

## The look

The TV draws a 3D studio with three.js (MIT). If the browser can't, or you open `/tv?flat`, it uses a simpler screen. The characters are in `public/cast.js`; after changing one, run `node tools/faces.mjs` to retake the pictures the phones use.

Each player picks a buzzer noise in the lobby. It plays on the TV and on their own phone; the phone's menu turns it off.
