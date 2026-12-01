/* Pixel Character Creator — sprite engine
 * Gen 4 (DS) style overworld sprites: 32x32 frames, 4 directions x 4 walk frames.
 *
 * The body is a region template ("REGIONS|TONES" rows): each pixel names a body region
 * (head, torso, sleeve, leg, shoe...) and a tone (1 base, 2 shadow, 3 light, o outline).
 * Clothing recolours regions; hair, hats and accessories are overlay masks per view.
 *
 * Overlay mask legend (rows are 20 px wide, placed at canvas column 6):
 *   . empty   # 2 3 o  main base/shadow/light/outline   a b c A  accent
 *   k K j O  skin      h H i I  hair      x ink   e eye   r blush   q l  dark lens / shine
 * Main/accent/skin/hair pixels that touch an empty pixel become that colour's outline.
 */
(function (root) {
  'use strict';
  const W = 32, H = 32, OX = 6, MW = 20;
  const VIEWS = ['down', 'left', 'right', 'up'];

  /* ---------- colour ---------- */
  function hexToRgb(h) {
    h = String(h || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hslToRgb([h, s, l]) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const t = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return t.map(v => Math.round((v + m) * 255));
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const toward = (h, t, amt) => h + clamp(((t - h + 540) % 360) - 180, -amt, amt);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  // base / shadow / light / outline with hue shifting, like hand-made sprite palettes
  const rampCache = new Map();
  function ramp(hex, kind) {
    const key = hex + (kind || '');
    if (rampCache.has(key)) return rampCache.get(key);
    const base = hexToRgb(hex);
    const [h, s, l] = rgbToHsl(base);
    const grey = s < 0.08, skin = kind === 'skin';
    const sh = hslToRgb([grey ? h : toward(h, skin ? 0 : 250, skin ? 8 : 16), grey ? s : clamp(s * 1.05 + 0.04, 0, 1), clamp(l - (l > 0.8 ? 0.17 : 0.14), 0.04, 1)]);
    const hi = hslToRgb([grey ? h : toward(h, 55, 10), grey ? s : s * 0.92, clamp(l + (l < 0.25 ? 0.16 : 0.1), 0, 0.97)]);
    const ol = hslToRgb([skin ? toward(h, 5, 20) : grey ? 240 : toward(h, 250, 22), grey ? 0.12 : clamp(s * 0.85 + 0.1, 0, 0.75), clamp(l * 0.34, 0.07, 0.28)]);
    const r = { base, sh, hi, ol };
    rampCache.set(key, r);
    return r;
  }

  /* ---------- body templates ---------- */
  // Regions: S head/skin  T torso  C torso centre  U upper arm  F forearm  P hand
  //          W waist  L thigh  N shin  B shoe  X shoe sole
  const HEAD_ROWS = [
    '......SSSSSSSS......|......oooooooo......',
    '....SSSSSSSSSSSS....|....oo11111111oo....',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o211111111112o...',
    '....SSSSSSSSSSSS....|....o2111111112o....',
    '.....SSSSSSSSSS.....|.....oo222222oo.....',
    '.......SSSSSS.......|.......oooooo.......',
  ]; // rows 8-18
  const FRONT_BODY = [
    '.....TTTTTTTTTT.....|.....oooooooooo.....',
    '....UUTTCCCCTTUU....|....o1o311111o1o....',
    '....UUTTCCCCTTUU....|....o1o111111o1o....',
    '....FFTTCCCCTTFF....|....o2o222222o2o....',
    '....PPWWWWWWWWPP....|....o1o111111o1o....',
    '.....PLLLLLLLLP.....|.....oo111111oo.....',
    '......LLLLLLLL......|......o11oo11o......',
    '......NNNNNNNN......|......o22oo22o......',
    '.....BBBBBBBBBB.....|.....o131oo131o.....',
    '.....XXXXXXXXXX.....|.....o111oo111o.....',
    '.....XXXXXXXXXX.....|.....oooooooooo.....',
  ]; // rows 19-29
  const SIDE_UPPER = [
    '......TTTTTTTT......|......oooooooo......',
    '......TTUUUTTT......|......o131o22o......',
    '......TTUUUTTT......|......o111o22o......',
    '......TTFFFTTT......|......o211o22o......',
    '......WWPPPWWW......|......o111o11o......',
    '......LLPPPLLL......|......o1ooo11o......',
  ]; // rows 19-24
  const SIDE_STAND = [
    '.......LLLLLL.......|.......o1111o.......',
    '.......NNNNNN.......|.......o2222o.......',
    '......BBBBBBB.......|......o13111o.......',
    '......XXXXXXX.......|......o11111o.......',
    '......XXXXXXX.......|......ooooooo.......',
  ]; // rows 25-29
  const SIDE_STRIDE = [
    '.....LLLL..LLLL.....|.....o11o..o11o.....',
    '....NNNN....NNNN....|....o22o....o22o....',
    '...BBBBB....BBBB....|...o131o....o13o....',
    '...XXXXX....XXXX....|...o111o....o11o....',
    '...XXXXX....XXXX....|...ooooo....oooo....',
  ];
  const T = (y, rows) => ({ y, rows });
  const BODY = {
    down: T(8, [...HEAD_ROWS, ...FRONT_BODY]),
    up: T(8, [...HEAD_ROWS, ...FRONT_BODY.map(r => r.replace(/C/g, 'T').replace('o311111o', 'o111111o'))]),
    side: T(8, [...HEAD_ROWS, ...SIDE_UPPER, ...SIDE_STAND]),
    sideStride: T(8, [...HEAD_ROWS, ...SIDE_UPPER, ...SIDE_STRIDE]),
  };

  /* ---------- overlay masks ---------- */
  const M = (y, ...rows) => ({ y, rows });
  const CROWN = [
    '......hhhhhhhh......',
    '....hhhhiihhhhhh....',
    '...hhhiihhhhhhhhh...',
    '..hhhiihhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
  ]; // rows 7-12
  const SIDE_CROWN = [
    '.......hhhhhhhh.....',
    '.....hhhhhiihhhh....',
    '...hhhhhiihhhhhhh...',
    '..hhhhhiihhhhhhhhh..',
    '..hhhhhhhhhhhhhhhhh.',
    '..hhHhhHhhhhhhhhhhh.',
  ]; // rows 7-12
  const FRINGE = [
    '..hhHhhHhhhhHhhHhh..',
    '..hhh..h....h..hhh..',
  ]; // rows 13-14
  const BACK_SHORT = [
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '..hHhhhhhhhhhhhhHh..',
    '...hHHhhhhhhhhHHh...',
    '....hHHHhHHhHHHh....',
  ]; // rows 13-17
  const SIDE_SHORT = [
    '..hh..h..hhhhhhhhh..',
    '.........hhhhhhhhh..',
    '.........h..hhhhhh..',
    '.........h..hhhhh...',
    '............hhhh....',
  ]; // rows 13-17
  const SPIKES = [
    '.........h..........',
    '....h...hh...h......',
    '....hh.hhhh.hhh.h...',
  ]; // rows 4-6
  const SIDE_SPIKES = [
    '..............hh....',
    '..........hhh.hhh...',
    '......hhhhhhhhhhhhh.',
  ]; // rows 4-6
  const BUN = [
    '.......hhhhhh.......',
    '......hhiihhhh......',
    '......hiihhhHh......',
    '.......IIIIII.......',
  ]; // rows 3-6
  const SIDE_BUN = [
    '..........hhhhh.....',
    '.........hhiihhh....',
    '.........hiihhHh....',
    '..........IIIII.....',
  ];
  const TAIL_SIDE = n => Array(n).fill('hhh..............hhh');

  const HAIR = {
    none: { name: 'Bald' },
    short: {
      name: 'Short',
      down: { over: M(7, ...CROWN, ...FRINGE, '..hh............hh..', '..h..............h..') },
      up: { over: M(7, ...CROWN, ...BACK_SHORT) },
      side: { over: M(7, ...SIDE_CROWN, ...SIDE_SHORT) },
    },
    spiky: {
      name: 'Spiky',
      down: { over: M(4, ...SPIKES, '...hhhhhhhhhhhhhhh..', '..hhhhhiihhhhhhhhhh.', '.hhhhhiihhhhhhhhhhh.', '.hhhhiihhhhhhhhhhhh.', '..hhhhhhhhhhhhhhhh..', '.hhhhhhhhhhhhhhhhhh.', ...FRINGE, '..hh............hh..', '..h..............h..') },
      up: { over: M(4, ...SPIKES, '...hhhhhhhhhhhhhhh..', '..hhhhhhhhhhhhhhhhh.', '.hhhhhhhhhhhhhhhhhh.', '.hhhhhhhhhhhhhhhhhh.', '..hhhhhhhhhhhhhhhh..', '.hhhhhhhhhhhhhhhhhh.', ...BACK_SHORT) },
      side: { over: M(4, ...SIDE_SPIKES, '.......hhhhhhhhhhhhh', '.....hhhhhiihhhhhhh.', '...hhhhhiihhhhhhhhhh', '..hhhhhiihhhhhhhhhh.', '..hhhhhhhhhhhhhhhhhh', '..hhhhhhhhhhhhhhhhh.', ...SIDE_SHORT) },
    },
    buzz: {
      name: 'Buzz',
      down: { over: M(8, '......hhhhhhhh......', '....hhhhiihhhhhh....', '...hhhiihhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hHhhhhhhhhhhHh...', '...h............h...') },
      up: { over: M(8, '......hhhhhhhh......', '....hhhhhhhhhhhh....', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hHhhhhhhhhhhHh...', '....HHHhhhhhhHHH....') },
      side: { over: M(8, '......hhhhhhhh......', '....hhhhhiihhhh.....', '...hhhhiihhhhhhh....', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...h....hhhhhhhhh...', '.........h..hhhhh...', '............hhhh....') },
    },
    bob: {
      name: 'Bob',
      down: { over: M(7, ...CROWN, ...FRINGE, '..hhh..........hhh..', '..hhh..........hhh..', '..hHh..........hHh..', '..HH............HH..') },
      up: { over: M(7, ...CROWN, '..hhhhhhhhhhhhhhhh..', '..hhhhhhhhhhhhhhhh..', '..hhhhhhhhhhhhhhhh..', '..hhhhhhhhhhhhhhhh..', '..hhHhhhhhhhhhhHhh..', '..HHHHHHHHHHHHHHHH..') },
      side: { over: M(7, ...SIDE_CROWN, '..hh..h..hhhhhhhhhh.', '.........hhhhhhhhhh.', '.........hhhhhhhhhh.', '.........hhhhhhhhhh.', '.........hHhhhhhHhh.', '.........HHHHHHHHH..') },
    },
    long: {
      name: 'Long',
      down: { over: M(7, ...CROWN, ...FRINGE, ...Array(7).fill('..hhh..........hhh..'), '..hHh..........hHh..', '..H.H..........H.H..') },
      up: { over: M(7, ...CROWN, ...Array(9).fill('..hhhhhhhhhhhhhhhh..'), '..hHhhhHhhhhHhhhHh..', '..H.HH.HH..HH.HH.H..') },
      side: { over: M(7, ...SIDE_CROWN, '..hh..h..hhhhhhhhhh.', '.........hhhhhhhhhh.', '.........hhhhhhhhhh.', '.........hhhhhhhhhh.', '..........hhhhhhhhh.', ...Array(4).fill('...........hhhhhhhh.'), '...........hhHhhhHh.', '...........H.HH.H.H.') },
    },
    ponytail: {
      name: 'Ponytail',
      down: {
        under: M(10, '................hhh.', ...Array(7).fill('................hhhh'), '................hhH.', '.................HH.'),
        over: M(7, ...CROWN, ...FRINGE, '..hh............hh..', '..h..............h..'),
      },
      up: { over: M(7, ...CROWN, '..hhhhhhhhhhhhhhhh..', '..hhhhhhhhhhhhhhhh..', '..hHhhhhhhhhhhhhHh..', '...hHHhhhhhhhhHHh...', '....hHHhhaahhHHh....', '........hhhh........', '........hhhh........', '........hihh........', '........hHHh........', '.........HH.........', '.........H..........') },
      side: { over: M(7, '.......hhhhhhhh.....', '.....hhhhhiihhhh....', '...hhhhhiihhhhhhaa..', '..hhhhhiihhhhhhhhhhh', '..hhhhhhhhhhhhhhhhhh', '..hhhhhhhhhhhhhhhhhh', '..hh..h..hhhhhhhhhhh', '.........hhhhhhh.hhh', '........hh..hhhh.hhh', '.........h..hhhh.hhH', '............hhhh..HH', '..................H.') },
    },
    twintails: {
      name: 'Twin tails',
      down: { over: M(7, ...CROWN.slice(0, 3), '.ahhhiihhhhhhhhhhha.', 'hahhhhhhhhhhhhhhhhah', 'hhhhhhhhhhhhhhhhhhhh', 'hhhhHhhHhhhhHhhHhhhh', 'hhhhh..h....h..hhhhh', 'hhhh............hhhh', ...TAIL_SIDE(5), 'hHH..............HHh', '.H................H.') },
      up: { over: M(7, ...CROWN.slice(0, 3), '.ahhhhhhhhhhhhhhhha.', 'hahhhhhhhhhhhhhhhhah', 'hhhhhhhhhhhhhhhhhhhh', 'hhhhhhhhhhhhhhhhhhhh', 'hhhhhhhhhhhhhhhhhhhh', 'hhhhHhhhhhhhhhhHhhhh', 'hhh.hHHhhhhhhHHh.hhh', 'hhh..hHHHHHHHHh..hhh', ...TAIL_SIDE(3), 'hHH..............HHh', '.H................H.') },
      side: { over: M(7, '.......hhhhhhhh.....', '.....hhhhhiihhhh....', '...hhhhhiihhhhhhh...', '..hhhhhiihhhhhhhhha.', '..hhhhhhhhhhhhhhhhhh', '..hhhhhhhhhhhhhhhhhh', '..hh..h..hhhhhhhhhhh', '.........hhhhhhh.hhh', '........hh..hhhh.hhh', '.........h..hhhh.hhh', '............hhhh.hhh', ...Array(3).fill('.................hhh'), '.................HHh', '..................H.') },
    },
    bun: {
      name: 'Bun',
      down: { over: M(3, ...BUN, ...CROWN, ...FRINGE, '..hh............hh..', '..h..............h..') },
      up: { over: M(3, ...BUN, ...CROWN, ...BACK_SHORT) },
      side: { over: M(3, ...SIDE_BUN, ...SIDE_CROWN, ...SIDE_SHORT) },
    },
  };

  const EYES = {
    down: { male: M(14, '......x......x......', '......e......e......'), female: M(13, '.....x........x.....', '......x......x......', '......e......e......') },
    side: { male: M(14, '.....x..............', '.....e..............'), female: M(13, '....x...............', '.....x..............', '.....e..............') },
  };
  const BLUSH = { down: M(16, '.....r........r.....'), side: M(16, '......r.............') };

  // ---- clothing. region map: which colour each body region takes
  const TOPS = {
    tee: { name: 'T-shirt', map: { T: 'main', C: 'main', U: 'main', F: 'skin' } },
    longsleeve: { name: 'Long sleeve', map: { T: 'main', C: 'main', U: 'main', F: 'main' } },
    tank: { name: 'Tank top', map: { T: 'main', C: 'main', U: 'skin', F: 'skin' } },
    jacket: { name: 'Jacket', accent: 'Inner shirt', map: { T: 'main', C: 'accent', U: 'main', F: 'main' } },
    hoodie: {
      name: 'Hoodie', accent: 'Strings', map: { T: 'main', C: 'main', U: 'main', F: 'main' },
      down: { under: M(17, '.....##########.....', '....############....'), over: M(20, '........a..a........', '........a..a........'), overAuto: false },
      up: { over: M(17, '.....##########.....', '....############....', '....##3#######2#....', '.....##########.....', '......########......', '........####........') },
      side: { over: M(17, '...........#####....', '..........######....', '..........#3####....', '...........####.....', '............##......') },
    },
    dress: { name: 'Dress', accent: 'Sash', dress: true, map: { T: 'main', C: 'main', U: 'main', F: 'skin', W: 'accent', L: 'main', N: 'skin' } },
  };
  const SKIRT = M(23, '......########......', '.....##########.....', '....#2##2##2##2#....');
  const BOTTOMS = {
    pants: { name: 'Pants', map: { W: 'main', L: 'main', N: 'main' } },
    shorts: { name: 'Shorts', map: { W: 'main', L: 'main', N: 'skin' } },
    skirt: { name: 'Skirt', skirt: true, map: { W: 'main', L: 'skin', N: 'skin' } },
  };
  const SHOES = {
    sneakers: { name: 'Sneakers', accent: 'Soles', map: { B: 'main', X: 'accent' } },
    boots: { name: 'Boots', map: { N: 'main', B: 'main', X: 'main' } },
    slipons: { name: 'Slip-ons', map: { B: 'main', X: 'main' } },
  };

  const SUNHAT = M(3, '......########......', '.....##3#######.....', '.....#33#######.....', '.....aaaaaaaaaa.....', '####################', '.222222222222222222.', '..################..');
  const BERET = M(4, '.........##.........', '.....##########.....', '...##3###########...', '.##33##############.', '.###3##############.', '..2222222222222222..', '...aaaaaaaaaaaaaa...');
  const BEANIE = M(2, '........aaaa........', '.......acaaaa.......', '........AAAA........', '......########......', '....##3#########....', '...##33##########...', '..##33############..', '..################..', '.aaaaaaaaaaaaaaaaaa.', '.ababababababababab.', '.aaaaaaaaaaaaaaaaaa.');
  const BOW = M(5, '...........##...##..', '..........##3#o#3##.', '..........###2o2###.', '...........##...##..');
  const HATS = {
    none: { name: 'None' },
    cap: {
      name: 'Cap', accent: 'Band',
      down: { over: M(5, '......########......', '....##3#########....', '...##33###aa#####...', '..###3####aa######..', '..################..', '.aaaaaaaaaaaaaaaaaa.', '..2222222222222222..', '...##############...') },
      up: { over: M(5, '......########......', '....############....', '...##############...', '..####3###########..', '..################..', '.aaaaaaaaaaaaaaaaaa.', '..######....######..') },
      side: { over: M(5, '.......########.....', '.....##3#########...', '....##33##aa######..', '...###3###aa#######.', '...################.', '..aaaaaaaaaaaaaaaaa.', '.222222222..........', '..#######...........') },
    },
    beanie: { name: 'Beanie', accent: 'Cuff', down: { over: BEANIE }, up: { over: BEANIE }, side: { over: BEANIE } },
    beret: { name: 'Beret', accent: 'Band', down: { over: BERET }, up: { over: BERET }, side: { over: BERET } },
    sunhat: { name: 'Sun hat', accent: 'Ribbon', down: { over: SUNHAT }, up: { over: SUNHAT }, side: { over: SUNHAT } },
    bow: { name: 'Bow', down: { over: BOW }, up: { over: BOW }, side: { over: BOW } },
  };

  const GLASSES = {
    none: { name: 'None' },
    round: {
      name: 'Round',
      down: { over: M(13, '.....####..####.....', '.....#..####..#.....', '.....#..#..#..#.....', '.....####..####.....'), overAuto: false },
      side: { over: M(13, '....####............', '....#..####.........', '....#..#............', '....####............'), overAuto: false },
    },
    shades: {
      name: 'Shades',
      down: { over: M(13, '.....####..####.....', '.....#lq####lq#.....', '.....#qq#..#qq#.....', '......##....##......'), overAuto: false },
      side: { over: M(13, '....####............', '....#lq####.........', '....#qq#............', '.....##.............'), overAuto: false },
    },
  };

  const BAGS = {
    none: { name: 'None' },
    backpack: {
      name: 'Backpack', accent: 'Straps',
      down: { under: M(19, '..aaaaaaaaaaaaaaaa..', '..aaaaaaaaaaaaaaaa..', '..aaaaaaaaaaaaaaaa..', '..aaaaaaaaaaaaaaaa..', '..bbbbbbbbbbbbbbbb..', '..bbbbbbbbbbbbbbbb..'), over: M(19, '.......2....2.......', '.......2....2.......', '.......2....2.......', '.......2....2.......'), overAuto: false },
      up: { over: M(19, '.....aaaaaaaaaa.....', '.....acaaaaaaaa.....', '.....aaaaaaaaaa.....', '.....AAAAAAAAAA.....', '.....aaaacaaaaa.....', '.....bbbbbbbbbb.....') },
      side: { over: M(19, '.......2....aaaa....', '.......2...aaaaaa...', '.......2...acaaaa...', '...........aaaaaa...', '...........bbbbbb...', '............bbbb....') },
    },
    satchel: {
      name: 'Satchel', accent: 'Flap',
      down: { over: M(19, '......oo............', '........oo..........', '..........oo........', '............o###....', '............#aa##...', '............#3###...', '............#####...') },
      up: { over: M(19, '............oo......', '..........oo........', '........oo..........', '....###o............', '...#####............', '...#####............', '...#####............') },
      side: { over: M(19, '..........o.........', '.........o..........', '........o...........', '....####o...........', '....#aa##...........', '....#3###...........', '....#####...........') },
    },
  };

  const SCARVES = {
    none: { name: 'None' },
    scarf: {
      name: 'Scarf',
      down: { over: M(18, '.....##########.....', '....##3#########....', '......##............', '......#2............', '......##............') },
      up: { over: M(18, '.....##########.....', '....############....') },
      side: { over: M(18, '......########......', '.....##3######......', '.............##.....', '.............#2.....', '.............##.....') },
    },
  };

  /* ---------- drawing ---------- */
  const GROUPS = {
    '#': ['main', 'base'], '2': ['main', 'sh'], '3': ['main', 'hi'], 'o': ['main', 'ol'],
    'a': ['accent', 'base'], 'b': ['accent', 'sh'], 'c': ['accent', 'hi'], 'A': ['accent', 'ol'],
    'k': ['skin', 'base'], 'K': ['skin', 'sh'], 'j': ['skin', 'hi'], 'O': ['skin', 'ol'],
    'h': ['hair', 'base'], 'H': ['hair', 'sh'], 'i': ['hair', 'hi'], 'I': ['hair', 'ol'],
  };
  const FIXED = { x: [28, 26, 40], w: [248, 248, 248], q: [40, 44, 64], l: [150, 170, 210] };
  const TONE = { '1': 'base', '2': 'sh', '3': 'hi', 'o': 'ol' };
  const EMPTY = c => c === '.' || c === undefined;

  function put(buf, x, y, col) {
    if (!col || x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = 255;
  }

  // overlay mask
  function drawMask(buf, mask, pal, auto = true) {
    if (!mask) return;
    const rows = mask.rows;
    const at = (c, r) => (rows[r] || '')[c];
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < MW; c++) {
      const ch = rows[r][c];
      if (EMPTY(ch)) continue;
      let col;
      if (GROUPS[ch]) {
        const [g, tone] = GROUPS[ch];
        let t = tone;
        if (auto && t !== 'ol' && (EMPTY(at(c - 1, r)) || EMPTY(at(c + 1, r)) || EMPTY(at(c, r - 1)) || EMPTY(at(c, r + 1)))) t = 'ol';
        col = pal[g][t];
      } else if (ch === 'e') col = pal.eye.base;
      else if (ch === 'r') col = pal.blush;
      else col = FIXED[ch];
      put(buf, OX + c, mask.y + r, col);
    }
  }

  // body template: regions -> ramps; footShift = [leftDy, rightDy] applied from row 25 down
  function drawBody(buf, tpl, regionPal, footShift) {
    for (let r = 0; r < tpl.rows.length; r++) {
      const [R, Tn] = tpl.rows[r].split('|');
      for (let c = 0; c < MW; c++) {
        const reg = R[c];
        if (EMPTY(reg)) continue;
        const rp = regionPal[reg];
        if (!rp) continue;
        const y = tpl.y + r;
        const dy = footShift && y >= 25 ? (c < 10 ? footShift[0] : footShift[1]) : 0;
        put(buf, OX + c, y + dy, rp[TONE[Tn[c]] || 'base']);
      }
    }
  }

  const DEFAULT = {
    gender: 'male', skin: '#f8d0a8', eye: '#3a4a8c', blush: false,
    hair: 'short', hairColor: '#3a3a4c', hairTie: '#e04050',
    top: 'tee', topColor: '#d84848', topAccent: '#f4f4f4',
    bottom: 'pants', bottomColor: '#3c5aa0',
    shoes: 'sneakers', shoesColor: '#d04040', shoesAccent: '#f4f4f4',
    hat: 'cap', hatColor: '#d84848', hatAccent: '#f4f4f4',
    glasses: 'none', glassesColor: '#383848',
    bag: 'none', bagColor: '#e8b020', bagAccent: '#9a5a20',
    scarf: 'none', scarfColor: '#40a070',
  };

  // dir: 'down' | 'left' | 'right' | 'up'; frame 0..3 (0,2 stand; 1,3 step)
  function render(state, dir = 'down', frame = 0) {
    const s = Object.assign({}, DEFAULT, state);
    const buf = new Uint8ClampedArray(W * H * 4);
    const view = dir === 'left' || dir === 'right' ? 'side' : dir === 'up' ? 'up' : 'down';
    const skin = ramp(s.skin, 'skin');
    const eye = ramp(s.eye);
    const blush = mix(skin.base, [240, 96, 112], 0.55);
    const P = (main, accent) => ({ main: ramp(main), accent: ramp(accent || main), skin, hair: ramp(s.hairColor), eye, blush });

    const top = TOPS[s.top] || TOPS.tee;
    const bottom = BOTTOMS[s.bottom] || BOTTOMS.pants;
    const shoes = SHOES[s.shoes] || SHOES.sneakers;
    const hair = HAIR[s.hair] || HAIR.short;
    const hat = HATS[s.hat] || HATS.none;
    const glasses = GLASSES[s.glasses] || GLASSES.none;
    const bag = BAGS[s.bag] || BAGS.none;
    const scarf = SCARVES[s.scarf] || SCARVES.none;

    // region colours: bottoms first, then top (dress overrides legs), then shoes (boots override shins)
    const main = { top: ramp(s.topColor), bottom: ramp(s.bottomColor), shoes: ramp(s.shoesColor) };
    const accent = { top: ramp(s.topAccent), shoes: ramp(s.shoesAccent), bottom: main.bottom };
    const pick = (slot, w) => w === 'skin' ? skin : w === 'accent' ? accent[slot] : main[slot];
    const regionPal = { S: skin, P: skin };
    if (!top.dress) for (const [r, w] of Object.entries(bottom.map)) regionPal[r] = pick('bottom', w);
    for (const [r, w] of Object.entries(top.map)) regionPal[r] = pick('top', w);
    for (const [r, w] of Object.entries(shoes.map)) regionPal[r] = pick('shoes', w);

    const stepping = frame === 1 || frame === 3;
    let tpl = BODY[view], foot = null;
    if (view === 'side') tpl = stepping ? BODY.sideStride : BODY.side;
    else if (stepping) foot = frame === 1 ? [-1, 0] : [0, -1];

    const L = item => item && item[view];
    const b = view === 'side' ? new Uint8ClampedArray(W * H * 4) : buf; // side view drawn facing left
    const hairPal = P(s.hairColor, s.hairTie);
    const draw = (m, pal, auto) => m && drawMask(b, m, pal, auto !== false);

    // behind the body
    draw(L(hair) && L(hair).under, hairPal);
    draw(L(bag) && L(bag).under, P(s.bagAccent, s.bagColor));
    draw(L(top) && L(top).under, P(s.topColor, s.topAccent));
    drawBody(b, tpl, regionPal, foot);
    if (top.dress) draw(SKIRT, P(s.topColor));
    else if (bottom.skirt) draw(SKIRT, P(s.bottomColor));
    draw(L(top) && L(top).over, P(s.topColor, s.topAccent), L(top) && L(top).overAuto);
    draw(L(bag) && L(bag).over, P(s.bagAccent, s.bagColor), L(bag) && L(bag).overAuto);
    draw(L(scarf) && L(scarf).over, P(s.scarfColor));
    draw(L(hair) && L(hair).over, hairPal);
    if (view !== 'up') {
      draw(EYES[view][s.gender === 'female' ? 'female' : 'male'], P(s.skin), false);
      if (s.blush) draw(BLUSH[view], P(s.skin), false);
      draw(L(glasses) && L(glasses).over, P(s.glassesColor), L(glasses) && L(glasses).overAuto);
    }
    draw(L(hat) && L(hat).over, P(s.hatColor, s.hatAccent));

    if (view !== 'side') return buf;
    if (dir === 'left') return b;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const si = (y * W + (W - 1 - x)) * 4, di = (y * W + x) * 4;
      buf[di] = b[si]; buf[di + 1] = b[si + 1]; buf[di + 2] = b[si + 2]; buf[di + 3] = b[si + 3];
    }
    return buf;
  }

  // Full sheet: rows down, left, right, up x 4 frames
  function renderSheet(state) {
    const SW = W * 4, SH = H * 4, data = new Uint8ClampedArray(SW * SH * 4);
    VIEWS.forEach((d, row) => {
      for (let f = 0; f < 4; f++) {
        const fb = render(state, d, f);
        for (let y = 0; y < H; y++) data.set(fb.subarray(y * W * 4, (y + 1) * W * 4), ((row * H + y) * SW + f * W) * 4);
      }
    });
    return { width: SW, height: SH, data };
  }

  function validate() {
    const errs = [];
    const walk = (o, p) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o.rows)) o.rows.forEach((r, i) => { const want = r.includes('|') ? MW * 2 + 1 : MW; if (r.length !== want) errs.push(p + ' row ' + i + ' len ' + r.length); });
      else for (const [k, v] of Object.entries(o)) walk(v, p + '.' + k);
    };
    walk({ BODY, HAIR, EYES, BLUSH, TOPS, SKIRT, HATS, GLASSES, BAGS, SCARVES }, '');
    return errs;
  }

  const api = { W, H, VIEWS, render, renderSheet, ramp, hexToRgb, validate, DEFAULT, HAIR, TOPS, BOTTOMS, SHOES, HATS, GLASSES, BAGS, SCARVES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SpriteEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
