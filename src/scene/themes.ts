// Aussehen von Brett, Steinen und Würfeln (Shop). Alles eigene Farbwelten.

export interface BoardTheme {
  id: string;
  name: string;
  price: number;
  frame: number;
  frameDark: number;
  felt: number;
  pointA: number;
  pointB: number;
  bar: number;
}

export interface CheckerTheme {
  id: string;
  name: string;
  price: number;
  /** [eigene, gegnerische]: Grundfarbe, Ring */
  a: [number, number];
  b: [number, number];
  metal?: number;
}

export interface DiceTheme {
  id: string;
  name: string;
  price: number;
  body: number;
  pip: number;
  gem?: boolean;
}

export const BOARDS: BoardTheme[] = [
  { id: 'walnut', name: 'Walnut Lodge', price: 0, frame: 0xc47a3e, frameDark: 0x7c4522, felt: 0x2b7f58, pointA: 0xfff0d2, pointB: 0xe4483f, bar: 0x9c5a2c },
  { id: 'birch', name: 'Birch Cabin', price: 600, frame: 0xd9c49c, frameDark: 0xb39a6c, felt: 0x2f4a6b, pointA: 0xf6efe0, pointB: 0x3f6f8f, bar: 0xc8b088 },
  { id: 'ember', name: 'Ember Hearth', price: 1200, frame: 0x3a2a26, frameDark: 0x221715, felt: 0x5a2420, pointA: 0xf2b45a, pointB: 0x1f1614, bar: 0x2e201c },
  { id: 'glacier', name: 'Glacier', price: 2000, frame: 0xb8d6e6, frameDark: 0x86b2c9, felt: 0x16324d, pointA: 0xeaf6fb, pointB: 0x5fa8d3, bar: 0x9cc4d8 },
  { id: 'aurora', name: 'Northern Lights', price: 3500, frame: 0x1d2138, frameDark: 0x12152a, felt: 0x0f2a2e, pointA: 0x5ee0b0, pointB: 0x8a5cd6, bar: 0x262b48 },
];

export const CHECKERS_T: CheckerTheme[] = [
  { id: 'classic', name: 'Cream & Cinder', price: 0, a: [0xfff6e6, 0xf0b45a], b: [0x3a2a24, 0xff8f2e] },
  { id: 'pine', name: 'Pine & Snow', price: 400, a: [0xf7f9fb, 0x9fb7c9], b: [0x2f5d46, 0x1d3b2c] },
  { id: 'ruby', name: 'Ruby & Pearl', price: 900, a: [0xf4ece6, 0xd9c7bd], b: [0xa3192f, 0x6b0f1f] },
  { id: 'gold', name: 'Gold & Jade', price: 1600, a: [0xe8c25a, 0xa97f22], b: [0x2f8f74, 0x1c5a49], metal: 0.45 },
  { id: 'frost', name: 'Frost Crystal', price: 2600, a: [0xd8f1ff, 0x7cc3ea], b: [0x3b3f7a, 0x8c8ff0], metal: 0.25 },
];

export const DICE_T: DiceTheme[] = [
  { id: 'ivory', name: 'Ivory', price: 0, body: 0xf3ead8, pip: 0x2a1d16 },
  { id: 'ember', name: 'Ember', price: 500, body: 0xd9542b, pip: 0xfff1d6 },
  { id: 'night', name: 'Midnight', price: 900, body: 0x1d2440, pip: 0xf2c14e },
  { id: 'ice', name: 'Ice Gem', price: 1800, body: 0x9fd8f5, pip: 0x10324a, gem: true },
];

export function boardTheme(id: string) {
  return BOARDS.find((t) => t.id === id) ?? BOARDS[0];
}
export function checkerTheme(id: string) {
  return CHECKERS_T.find((t) => t.id === id) ?? CHECKERS_T[0];
}
export function diceTheme(id: string) {
  return DICE_T.find((t) => t.id === id) ?? DICE_T[0];
}
