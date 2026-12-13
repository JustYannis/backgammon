// Lern-Runde beim ersten Start: vier kurze Züge auf dem echten Brett mit festen Würfeln.
// Vorgegebene Züge leuchten einzeln (ein Stein, ein Ziel), danach spielt man den Rest frei.
// Fünf Schritte im Banner: Würfeln, Ziehen, Schlagen, Von der Bar, Abtragen.
import { type Pos, type Move, BAR, initial } from './core/rules.ts';

export interface LessonTurn {
  /** Nummer im Banner vor / nach dem Würfeln */
  step: [number, number];
  title: [string, string];
  /** frische Stellung (Spieler 0 = du, Spieler 1 = Pip) */
  pos(): Pos;
  dice: [number, number];
  /** Pflichtzüge am Anfang des Zugs, danach frei */
  guide: Move[];
  rollText: string;
  /** Hinweis je Pflichtzug */
  guideText: string[];
  freeText: string;
  doneText: string;
}

export const LESSON_STEPS = 5;

const empty = () => new Array(25).fill(0);

export const LESSON: LessonTurn[] = [
  {
    step: [1, 2],
    title: ['Roll the dice', 'Move a checker'],
    pos: () => initial(),
    dice: [3, 1],
    guide: [{ from: 7, to: 4, die: 3 }],
    rollText: 'Welcome to the lodge! Tap Roll to throw the dice.',
    guideText: ['Each die moves one checker. Tap the glowing checker, then the glowing spot.'],
    freeText: 'Now use your other die. Any glowing checker can go.',
    doneText: "Nice! That's a whole turn.",
  },
  {
    step: [3, 3],
    title: ['Hit a checker', 'Hit a checker'],
    pos: () => {
      const p = initial();
      // Pip lässt einen Stein allein auf deinem 5er-Feld stehen
      p.b[1][12] = 4;
      p.b[1][19] = 1;
      return p;
    },
    dice: [5, 3],
    guide: [{ from: 7, to: 4, die: 3 }],
    rollText: 'Pip left a checker all alone. Roll!',
    guideText: ['A lone checker is a blot. Land on it to hit it!'],
    freeText: "Hit! Pip's checker goes to the bar. Now play your other die.",
    doneText: 'Pip has to bring that checker all the way back.',
  },
  {
    step: [4, 4],
    title: ['Back from the bar', 'Back from the bar'],
    pos: () => {
      const p = initial();
      // Pip hat zurückgeschlagen: ein Stein von dir wartet auf der Bar
      p.b[0][12] = 4;
      p.b[0][BAR] = 1;
      return p;
    },
    dice: [6, 4],
    guide: [{ from: BAR, to: 20, die: 4 }],
    rollText: 'Ouch, Pip hit you back! Your checker waits on the bar. Roll to bring it in.',
    guideText: ["A checker on the bar comes in first. The 6 is blocked (Pip has 2+ checkers there), so enter with the 4."],
    freeText: "You're back in! Now play the 6.",
    doneText: '2 or more checkers make a wall nobody can land on.',
  },
  {
    step: [5, 5],
    title: ['Bear off', 'Bear off'],
    pos: () => {
      const me = empty();
      me[5] = 1;
      me[3] = 1;
      me[1] = 1;
      return { b: [me, initial().b[1]] };
    },
    dice: [6, 6],
    guide: [],
    rollText: 'All your checkers are home. Roll to take them off!',
    guideText: [],
    freeText: 'Doubles mean four moves! Move your checkers off the board to win.',
    doneText: "You win! That's backgammon.",
  },
];
