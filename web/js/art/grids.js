/* The pixel art of the characters, as text: each letter is one pixel and "." is empty, so it can be edited
   by hand and nothing is downloaded. The canvas is 24x26 pixels. */

/** @typedef {[x: number, y: number, rows: string[]]} Piece */

/* Colors every character shares. Skin (s S), hair (h H l) and shirt (c C L) come from the session. */
export const COLORS = {
  k: '#2a2348',
  e: '#2a2348',
  m: '#8c2f45',
  r: '#ff8f86',
  w: '#ffffff',
  p: '#46578c',
  P: '#33406b',
  b: '#8a5a3b',
  y: '#ffc933',
  Y: '#d69400',
  g: '#35d196',
  G: '#17996a',
  u: '#bfe6ff',
  U: '#7cc0f2',
  a: '#cfd1ea',
  A: '#8b8db5',
  n: '#dd9d55',
  o: '#f4c88e',
  N: '#a4672c',
  t: '#f8e2b6',
  v: '#e8474b',
  V: '#a82a30',
  i: '#3d9bff',
  f: '#f063a8',
};

export const SHIRTS = [
  ['#ff6f61', '#d44a40', '#ffa69d'],
  ['#ff9f2e', '#d17608', '#ffc780'],
  ['#22bfa0', '#148a73', '#7ce5d0'],
  ['#3d9bff', '#2470c9', '#96caff'],
  ['#8b6cff', '#6346d4', '#bcabff'],
  ['#f063a8', '#c03b7d', '#ffa3ce'],
  ['#72c142', '#4b8c25', '#aae283'],
  ['#f5c21b', '#bd8e00', '#ffe27f'],
];
export const HAIRS = [
  ['#5a3a34', '#3b2522', '#8c635a'],
  ['#43436a', '#2c2c49', '#6e6e9d'],
  ['#f4bf45', '#c68c1c', '#ffe394'],
  ['#e2682d', '#a9461a', '#ff9d66'],
  ['#98592f', '#6d3d1f', '#c48459'],
  ['#ec6dab', '#b9427f', '#ffaad2'],
  ['#5089e3', '#315fae', '#94bbff'],
  ['#b7b9d4', '#878aac', '#e5e6f4'],
];
export const SKINS = [
  ['#ffdcbb', '#eab08a'],
  ['#f3bd8f', '#d39264'],
  ['#c9895a', '#a4683b'],
  ['#94603f', '#72442b'],
];

/** @type {Piece} */
export const HEAD = [
  5,
  3,
  [
    '...kkkkkkkk...',
    '..kssssssssk..',
    '.kssssssssssk.',
    'kssssssssssssk',
    'kssssssssssssk',
    'kssssssssssssk',
    'kssssssssssssk',
    'kssssssssssssk',
    'kssssssssssssk',
    'kSssssssssssSk',
    '.kSSssssssSSk.',
    '..kkkkkkkkkk..',
  ],
];

/** @type {Piece[]} */
export const HAIR_STYLES = [
  // Short, with a side part.
  [
    4,
    1,
    [
      '................',
      '....kkkkkkkk....',
      '..kkhhhhhhhhkk..',
      '.khhllhhhhhhhhk.',
      '.khllhhhhhhhhhk.',
      '.khhhhhhhhhhhhk.',
      '.khhhHHHHhhhHhk.',
      '.khH........Hhk.',
      '.kh..........hk.',
      '.k............k.',
    ],
  ],
  // Long.
  [
    4,
    1,
    [
      '................',
      '....kkkkkkkk....',
      '..kkhhhhhhhhkk..',
      '.khhllhhhhhhhhk.',
      'khhllhhhhhhhhhhk',
      'khhhhhhhhhhhhhhk',
      'khhhHHHHHhhhhhhk',
      'khH..........Hhk',
      'khk..........khk',
      'khk..........khk',
      'khk..........khk',
      'khk..........khk',
      'khHk........kHhk',
      '.kk..........kk.',
    ],
  ],
  // Spiky.
  [
    4,
    1,
    [
      '....k...kk...k..',
      '...khk.khhk.khk.',
      '..khhhkhhhhkhhk.',
      '.khhllhhhhhhhhk.',
      '.khllhhhhhhhhhk.',
      '.khhhhhhhhhhhhk.',
      '.khhHkhhHkhhHhk.',
      '.khk.........hk.',
      '.k............k.',
    ],
  ],
  // Bun.
  [
    4,
    1,
    [
      '......kkkk......',
      '.....khllhk.....',
      '..kkkkhhhhkkkk..',
      '.khhllhHHhhhhhk.',
      '.khllhhhhhhhhhk.',
      '.khhhhhhhhhhhhk.',
      '.khhhhhhHHHHHhk.',
      '.khH........Hhk.',
      '.kh..........hk.',
      '.kk..........kk.',
    ],
  ],
  // Curly.
  [
    4,
    1,
    [
      '....kk.kk.kk....',
      '..kkhhkhhkhhkk..',
      '.khhlhhhlhhhlhk.',
      'khlhhhHhhhhHhhhk',
      'khhhHhhhlhhhhHhk',
      'khHhhhhHhhhHhhhk',
      'khhhkHhhkkhhHkhk',
      'khhk........khhk',
      'khhk........khhk',
      '.kk..........kk.',
    ],
  ],
  // Pigtails, tied in the color of the shirt.
  [
    4,
    1,
    [
      '................',
      '....kkkkkkkk....',
      '..kkhhhhhhhhkk..',
      '.khhllhhhhhhhhk.',
      '.khllhhhhhhhhhk.',
      'kkhhhhhhhhhhhhkk',
      'kCkhHHHHhhhhHkCk',
      'khhk........khhk',
      'khhk........khhk',
      'kHk..........kHk',
      '.k............k.',
    ],
  ],
];

/** @type {Piece} */
export const TORSO = [
  7,
  15,
  [
    'kccsssscCk',
    'kccccccCCk',
    'kcLccccCCk',
    'kcLccccCCk',
    'kccccccCCk',
    'kppppppPPk',
    'kppppppPPk',
    'kppkkkkpPk',
    'kppk..kpPk',
    'kbbbkkbbbk',
    '.kkk..kkk.',
  ],
];

/** @type {Piece[]} */
const BLUSH = [
  [6, 11, ['rr']],
  [16, 11, ['rr']],
];
const EYES = ['we', 'ee', 'ee'];
const CROSS = ['e.e', '.e.', 'e.e'];
/** @type {Record<string, Piece[]>} */
export const FACES = {
  calm: [[8, 8, EYES], [14, 8, EYES], [10, 11, ['m..m', '.mm.']], ...BLUSH],
  focused: [[8, 9, ['we', 'ee']], [14, 9, ['we', 'ee']], [11, 12, ['mm']], ...BLUSH],
  worried: [[8, 8, EYES], [14, 8, EYES], [11, 11, ['mm', 'mm']], ...BLUSH],
  happy: [[7, 9, ['.ee.', 'e..e']], [13, 9, ['.ee.', 'e..e']], [10, 11, ['mmmm', '.mm.']], ...BLUSH],
  sleepy: [[7, 10, ['eee']], [14, 10, ['eee']], [11, 12, ['mm']], ...BLUSH],
  broken: [
    [7, 8, CROSS],
    [14, 8, CROSS],
    [10, 12, ['.mm.', 'm..m']],
  ],
};

/* Arms are drawn for the right side and mirrored for the left. */
/** @param {Piece} piece @returns {Piece} */
export const mirror = ([x, y, rows]) => [24 - x - rows[0].length, y, rows.map((row) => [...row].reverse().join(''))];
/** @type {Piece} */
export const ARM_DOWN = [17, 16, ['kk.', 'cck', 'cck', 'CCk', 'ssk', 'kk.']];
/** @type {Piece} */
export const ARM_HOLD = [17, 16, ['kk.', 'cck', 'Cck', 'kk.']];
/* Arm and hand for something held in front with both hands. */
/** @type {Piece} */
export const ARM_SIDE = [17, 16, ['kk.', 'cck', 'cck', 'CCk']];
/** @type {Piece} */
export const HAND_SIDE = [17, 19, ['.kk.', 'kssk', 'kssk', '.kk.']];
/** @type {Piece} */
export const HAND_HOLD = [15, 20, ['kk.', 'ssk', 'ssk', 'kk.']];
const RAISED = [
  '....kk.',
  '...kssk',
  '...kssk',
  '...kcck',
  '...kcck',
  '...kcck',
  '...kcCk',
  '..kcck.',
  '.kccCk.',
  'kccCk..',
  '.kkk...',
];
/* The two frames of a wave: the hand goes out and comes back. */
/** @type {Piece} */
export const ARM_UP = [16, 7, RAISED];
export const WAVE_A = mirror([16, 7, RAISED.map((row) => `${row}.`)]);
export const WAVE_B = mirror([16, 7, RAISED.map((row, i) => (i < 7 ? `.${row}` : `${row}.`))]);

/* What the character holds says which stage it is in. */
/** @type {Record<string, Piece[]>} */
export const PROPS = {
  planning: [
    [
      15,
      15,
      ['..kkkk..', 'kkaaaakk', 'kwwwwwwk', 'kwAAAAwk', 'kwwwwwwk', 'kwAAAwwk', 'kwwwwwwk', 'kwAAwwwk', 'kkkkkkkk'],
    ],
  ],
  investigation: [
    [17, 11, ['..kkk..', '.kAAAk.', 'kAuwuAk', 'kAwuuAk', 'kAuuUAk', '.kAAAk.', '..kkk..']],
    [16, 17, ['...kNk', '..kNk.', '.kNk..', 'kNk...']],
  ],
  development: [
    [
      6,
      18,
      ['.kkkkkkkkkk.', '.kaaaaaaaak.', '.kaaawwaaak.', '.kaaawwaaak.', '.kaaaaaaaak.', 'kkkkkkkkkkkk', 'kAAAAAAAAAAk'],
    ],
  ],
  testing: [
    [16, 15, ['..kkk..', '..kuk..', '..kuk..', '.kuuuk.', '.kuwuk.', 'kggggGk', 'kgwggGk', 'kggggGk', 'kkkkkkk']],
    [18, 13, ['g']],
    [20, 11, ['g']],
  ],
  delivery: [
    [
      6,
      17,
      [
        '..kkkkkkkk..',
        '.koookkoook.',
        'kkkkkkkkkkkk',
        'knnnnttnnnNk',
        'knnnnttnnnNk',
        'knnnnnnnnnNk',
        'kNNNNNNNNNNk',
        'kkkkkkkkkkkk',
      ],
    ],
  ],
  done: [[0, 1, ['kkkkkkk', 'kywyyYk', '.kyyYk.', '..kyk..', '..kYk..', '.kYYYk.', '.kkkkk.']]],
};
/** @type {Piece[]} */
export const CONFETTI = [
  [8, 0, ['v']],
  [15, 1, ['i']],
  [1, 13, ['i']],
  [2, 20, ['f', 'f']],
  [22, 13, ['g']],
  [21, 18, ['f']],
  [22, 21, ['y', 'y']],
];
/* These are held in front of the body with both hands. */
export const IN_FRONT = new Set(['development', 'delivery']);

/* A mark beside the head that reads from far away. */
/** @type {Record<string, Piece[]>} */
export const BADGES = {
  needs_you: [[17, 0, ['..YYY..', '.YyeyY.', 'YyyeyyY', 'YyyeyyY', 'YyyyyyY', '.YyeyY.', '..YYY..']]],
  error: [[16, 0, ['.VVVVVV.', 'VwwvvwwV', 'VvwwwwvV', 'VvvwwvvV', 'VvwwwwvV', 'VwwvvwwV', 'VvvvvvvV', '.VVVVVV.']]],
  unseen: [[17, 0, ['..GGG..', '.GgggG.', 'GggggwG', 'GwggwgG', 'GgwwggG', '.GgggG.', '..GGG..']]],
  working: [[17, 0, ['.kkkkk.', 'kwwwwwk', 'kwwwwwk', 'kwwwwwk', '.kkkkk.', 'kk.....']]],
  idle: [[17, 0, ['...zzzz', '.....z.', '....z..', '...zzzz', 'zzz....', '.z.....', 'zzz....']]],
};
/* The three dots of the "typing" balloon, lit one after the other. */
/** @type {Piece[]} */
export const DOTS = [18, 20, 22].map((x) => [x, 2, ['i']]);
