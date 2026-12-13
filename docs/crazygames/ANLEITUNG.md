# Backgammon Lodge auf CrazyGames hochladen

Alles liegt im Deploy-Ordner `backgammon-lodge/`:

| Datei | Wofür |
|---|---|
| `backgammon-lodge-crazygames.zip` | Das Spiel (HTML5-Build mit CrazyGames SDK v3, `index.html` liegt direkt im ZIP) |
| `cover-landscape-1920x1080.png` | Cover quer (16:9) |
| `cover-portrait-800x1200.png` | Cover hoch (2:3) |
| `cover-square-800x800.png` | Cover quadratisch (1:1) |
| `preview-landscape-1920x1080.mp4` | Vorschau-Video quer, ohne Ton |
| `preview-portrait-1080x1620.mp4` | Vorschau-Video hoch, ohne Ton |
| `TEXTE-store-text.md` | Englische Texte fürs Formular (Beschreibung, Steuerung, Tags) |
| `UPDATE-NOTES.md` | Was in Version 1.1 neu ist (englischer Text zum Einfügen) |

Die Cover sind aus der echten Spielszene gerendert (eigenes 3D-Brett, eigene Figuren). Kein fremdes Logo, keine fremden Bilder.

## Schritt für Schritt

1. **Neues Spiel anlegen:** Im Developer Portal (<https://developer.crazygames.com>) ein neues Spiel einreichen. Name: `Backgammon Lodge`.
2. **Build hochladen:** Typ **HTML5** wählen und `backgammon-lodge-crazygames.zip` hochladen.
3. **Im Preview-Tool testen:**
   - Erster Start: Ein kurzes Tutorial gegen Pip (5 Schritte, oben **Skip**). Danach ein Fenster mit der Wahl: online, weiter gegen Pip, Freund einladen oder Menü. Beim nächsten Start kommt direkt das Menü.
   - **Play online** antippen: Ohne zweiten Spieler setzt sich nach etwa 18 Sekunden ein Bot an den Tisch (mit „BOT“ markiert).
   - **Friend**: Es erscheint ein Code und der CrazyGames-Einladungsknopf. Mit einem zweiten Browser-Fenster beitreten.
   - Der Knopf **Watch an ad: double coins** erscheint nur, wenn CrazyGames gerade Werbung erlaubt. Im Basic Launch ist er deshalb unsichtbar. Das ist so gewollt.
4. **Formular ausfüllen** (Texte aus `TEXTE-store-text.md`):
   - Beschreibung, Kurzbeschreibung und Steuerung
   - Kategorie *Board*, Tags wie vorgeschlagen
   - Ausrichtung: quer und hoch; Mobil: ja
   - **Multiplayer: ja** (online und 2 Spieler an einem Gerät)
   - **Progress Save: „Yes, using the Data Module from the CrazyGames SDK“**
5. **Cover und Videos hochladen:** die drei PNGs und die zwei MP4s.
6. **Einreichen.** CrazyGames startet es zuerst als **Basic Launch**.

## Nach dem Einreichen: Spiel-ID eintragen (sicherer gegen Betrug)

Im Developer Portal steht die **Game ID** des Spiels. Gib sie mir, dann trage ich sie im Server ein (`CG_GAME_ID` in `server/wrangler.toml`) und deploye neu. Danach akzeptiert der Server nur noch Logins, die wirklich aus Backgammon Lodge kommen. Bis dahin funktioniert alles auch ohne.

## Online-Server

- Läuft bei Cloudflare (kostenloser Tarif): <https://backgammon-lodge.shredpark.workers.dev>
- Spielräume und Warteschlange laufen über Durable Objects, Wertung und Ranglisten liegen in der D1-Datenbank `backgammon-lodge`.
- Statistik (Besuche, Partien) gibt es wie bei den anderen Spielen über `/stats` mit dem geheimen Schlüssel.

## Was danach passiert

- **Basic Launch:** Werbung ist noch aus. CrazyGames misst mindestens 7 Tage und 500 Spiele.
- **Full Launch:** Erst dann laufen die eingebauten Werbungen:
  - **Midgame-Werbung** höchstens alle 3 Minuten, nur zwischen zwei Partien (nie mitten im Spiel, nie online während eines Zugs).
  - **Belohnungs-Video**: verdoppelt freiwillig die Münzen nach einem Sieg.

## Neuen Build bauen

```bash
npm install
npm run build:crazygames
```

Das Ergebnis liegt in `dist-crazygames/`. Für das ZIP den **Inhalt** dieses Ordners zippen (nicht den Ordner selbst).
