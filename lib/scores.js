// The family scoreboard: every finished game, kept on this machine.
import path from 'node:path';
import { readJson, writeJson } from './util.js';

const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const big = (n) => n.toLocaleString('en-GB'), secs = (ms) => (ms / 1000).toFixed(2);
export class Scores {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'scores.json');
    const d = readJson(this.file, null); this.games = Array.isArray(d?.games) ? d.games : [];
  }
  _save() { writeJson(this.file, { v: 1, games: this.games }); }
  // Returns what's worth shouting about, best first. Characters without a name aren't anybody, so they don't count.
  add({ length, fastest = null, players }, at = Date.now()) {
    const named = players.filter((p) => p.name && p.score >= 0);
    if (!named.length) return [];
    const before = this.table();
    this.games.push({ at, length, of: players.length, fastest, players: named.map(({ name, score, place }) => ({ name, score, place })) });
    this.games = this.games.slice(-3000); this._save();
    const news = [], now = this.table();
    if (before.fastest && now.fastest.ms < before.fastest.ms) news.push(`Fastest buzz ever: ${now.fastest.name}, ${secs(now.fastest.ms)} seconds`);
    if (before.best && now.best.score > before.best.score) news.push(`New highest score: ${now.best.name}, ${big(now.best.score)}`);
    const won = named.filter((p) => p.place === 1);
    if (players.length > 1 && won.length === 1) {
      const w = now.rows.find((r) => fold(r.name) === fold(won[0].name)).wins;
      news.push(w === 1 ? `That’s ${won[0].name}’s first win` : `That’s ${w} wins for ${won[0].name}`);
    }
    return news.slice(0, 2);
  }
  table() {
    const rows = new Map(); let champion = null, fastest = null, best = null;
    for (const g of this.games) {
      for (const p of g.players) {
        const k = fold(p.name), r = rows.get(k) ?? { name: p.name, games: 0, wins: 0, best: 0 };
        r.name = p.name; r.games++; r.best = Math.max(r.best, p.score); if (g.of > 1 && p.place === 1) r.wins++;
        rows.set(k, r);
        if (p.score > (best?.score ?? 0)) best = { name: p.name, score: p.score };
      }
      if (g.of > 1) { const w = g.players.filter((p) => p.place === 1); if (w.length) champion = w.length === 1 ? w[0].name : null; }
      if (g.fastest && g.fastest.ms < (fastest?.ms ?? Infinity)) fastest = g.fastest;
    }
    return { games: this.games.length, rows: [...rows.values()].sort((a, b) => b.wins - a.wins || b.best - a.best || a.name.localeCompare(b.name)), champion, fastest, best };
  }
  remove(name) {
    const k = fold(name);
    this.games = this.games.map((g) => ({ ...g, fastest: g.fastest && fold(g.fastest.name) === k ? null : g.fastest, players: g.players.filter((p) => fold(p.name) !== k) })).filter((g) => g.players.length);
    this._save();
  }
  clear() { this.games = []; this._save(); }
}
