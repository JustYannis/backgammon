# Backgammon Lodge 1.1: Update-Notes

## Für CrazyGames (Englisch, zum Einfügen)

**Update 1.1: Quick tutorial**

- New players now start with a short 5-step tutorial against Pip: roll, move, hit, come back from the bar and bear off. You can skip it at any time.
- After the tutorial you choose where to play: online, a full game vs Pip, a table with a friend, or the menu.
- Finishing the tutorial the first time gives 50 coins.
- You can replay the tutorial any time from How to play in the menu.
- Small fix: button subtitles in the pause and result screens now sit under the title.

## Kurz auf Deutsch

- **Warum:** Neue Spieler landeten bisher sofort in einer ganzen Partie gegen Pip (15 Steine, viele Hinweise auf einmal). Jetzt lernen sie die fünf Grundregeln in vier kurzen Zügen auf dem echten Brett und entscheiden danach selbst, ob sie online, gegen Pip oder mit einem Freund spielen.
- **Ablauf:** Banner oben „Tutorial · Step x of 5“ mit fünf Punkten und **Skip**. Feste Würfel (3-1, 5-3, 6-4, 6-6). Bei Pflichtzügen leuchtet genau ein Stein und genau ein Ziel, danach zieht man frei. Undo geht auch im Tutorial. Dauer etwa 1 Minute.
- **Am Ende:** Fenster „You're ready!“ (+50 Münzen, nur beim ersten Mal) mit vier Knöpfen: Play online (groß), Keep playing vs Pip, Invite a friend, Menu. Nach Skip dasselbe Fenster als „Ready to play?“ ohne Münzen.
- **Wer schon gespielt hat,** merkt nichts davon und startet wie bisher im Menü. Wer mitten im Tutorial neu lädt, fängt es von vorne an. Wer es beendet oder übersprungen hat, startet danach im Menü.
- **Statistik:** Neue Trichter-Schritte `tuts` (Tutorial gestartet), `tutx` (übersprungen), `tutd` (fertig) und die Wahl danach `c_on`, `c_ai`, `c_fr`, `c_menu`. Der Server kennt sie schon. Dazu zählen jetzt auch Online-Suche, lokales Spiel, Freundes-Tische, Leiter-Fortschritt, Shop-Kauf, Werbe-Belohnung und Tagesbonus.
- **Getestet:** komplett durchgespielt am PC und per Touch am Handy (hoch und quer), Undo, Skip, jede Wahl, Neuladen mitten drin und danach, Tutorial aus „How to play“ ohne zweite Belohnung. CrazyGames-Build mit SDK ohne Fehler und ohne Test-Schnittstelle.
- Version im Startmenü: v1.1.
