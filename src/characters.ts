// Gegner der Leiter ("Vs computer"): eigene Tier-Figuren der Hütte, jede mit eigener Spielstärke.

export type Animal = 'penguin' | 'hare' | 'fox' | 'owl' | 'bear' | 'moose' | 'wolf' | 'yeti' | 'guest' | 'guest2';

export interface Character {
  id: string;
  name: string;
  title: string;
  animal: Animal;
  /** KI-Stufe 0..7 */
  level: number;
  /** Münzen für einen Sieg */
  reward: number;
  bg: string;
  lines: { hello: string[]; hit: string[]; hurt: string[]; win: string[]; lose: string[]; doubles: string[] };
}

export const LADDER: Character[] = [
  {
    id: 'pip', name: 'Pip', title: 'The Rookie', animal: 'penguin', level: 0, reward: 30, bg: '#3b6ea8',
    lines: {
      hello: ['Hi! Go easy on me?', 'I just learned this game!'],
      hit: ['Oops, sorry!', 'Did I do that?'],
      hurt: ['Eep!', 'My little checker!'],
      win: ['I won?! Wow!'],
      lose: ['Good game! You are good at this.'],
      doubles: ['Double!', 'Lucky me!'],
    },
  },
  {
    id: 'hazel', name: 'Hazel', title: 'Quick Hopper', animal: 'hare', level: 1, reward: 45, bg: '#7a5c9e',
    lines: {
      hello: ['Ready, set, roll!', 'I play fast!'],
      hit: ['Hop, hop, hit!', 'Back you go!'],
      hurt: ['Hey!', 'Not fair!'],
      win: ['Too quick for you!'],
      lose: ['Rematch? Rematch!'],
      doubles: ['Zoom!', 'Double hop!'],
    },
  },
  {
    id: 'rusty', name: 'Rusty', title: 'Sly Fox', animal: 'fox', level: 2, reward: 60, bg: '#c4622d',
    lines: {
      hello: ['Let us see what you have got.', 'I never leave a blot.'],
      hit: ['Gotcha.', 'Too easy.'],
      hurt: ['Clever...', 'Hmph.'],
      win: ['Outfoxed!'],
      lose: ['You got lucky. This time.'],
      doubles: ['Heh.', 'Just as planned.'],
    },
  },
  {
    id: 'olive', name: 'Olive', title: 'Night Owl', animal: 'owl', level: 3, reward: 80, bg: '#5a6b3a',
    lines: {
      hello: ['Whooo is ready?', 'I studied the openings.'],
      hit: ['Calculated.', 'A wise move.'],
      hurt: ['Interesting.', 'Hoo!'],
      win: ['Wisdom wins.'],
      lose: ['Well played, young one.'],
      doubles: ['Splendid.', 'Hoo hoo!'],
    },
  },
  {
    id: 'bruno', name: 'Bruno', title: 'Lodge Keeper', animal: 'bear', level: 4, reward: 100, bg: '#7b4a2a',
    lines: {
      hello: ['Welcome to my lodge.', 'Grab a cocoa and sit down.'],
      hit: ['Big paw, big hit.', 'Sorry, friend.'],
      hurt: ['Grrr.', 'Ouch, that stings.'],
      win: ['House rules: I win.'],
      lose: ['You have earned your cocoa.'],
      doubles: ['Hah!', 'Bear-y nice.'],
    },
  },
  {
    id: 'magnus', name: 'Magnus', title: 'The Wall', animal: 'moose', level: 5, reward: 130, bg: '#4a3a5e',
    lines: {
      hello: ['None shall pass.', 'I build walls.'],
      hit: ['Blocked and bounced.', 'Back to start.'],
      hurt: ['Hmm.', 'A crack in the wall.'],
      win: ['The wall stands.'],
      lose: ['You broke through. Respect.'],
      doubles: ['More bricks.', 'Strong roll.'],
    },
  },
  {
    id: 'sable', name: 'Sable', title: 'Midnight Wolf', animal: 'wolf', level: 6, reward: 170, bg: '#2f3d55',
    lines: {
      hello: ['The pack hunts tonight.', 'I smell a blot.'],
      hit: ['Hunted.', 'Mine.'],
      hurt: ['Growl.', 'Bold.'],
      win: ['Awooo!'],
      lose: ['You are a worthy hunter.'],
      doubles: ['Moonlight luck.', 'Perfect.'],
    },
  },
  {
    id: 'yuki', name: 'Yuki', title: 'Yeti Grandmaster', animal: 'yeti', level: 7, reward: 250, bg: '#2a6f8f',
    lines: {
      hello: ['You climbed the whole mountain?', 'Few reach my table.'],
      hit: ['Avalanche!', 'Snowed under.'],
      hurt: ['Brrr!', 'Bold climber.'],
      win: ['The mountain keeps its crown.'],
      lose: ['A new grandmaster of the lodge!'],
      doubles: ['Blizzard!', 'Deep powder.'],
    },
  },
];

export function pick<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)];
}
