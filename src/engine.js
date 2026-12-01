/* Pixel Character Creator — sprite engine
 * HGSS / Gen 4 style overworld sprites: 32x32 frames, 4 directions x 4 walk frames.
 * Proportions: big textured hair, small low face, short foreshortened body with hands out at the hips.
 *
 * The body is a region template ("REGIONS|TONES" rows): each pixel names a body region and a tone
 * (1 base, 2 shadow, 3 light, 4 deep, o outline). Clothing recolours regions; hair, hats and
 * accessories are overlay masks per view (down / up / side; right = mirrored left).
 *
 * Overlay mask legend (placed at canvas column 6 + mask.x):
 *   . empty   # 2 3 4 o  main base/shadow/light/deep/outline   a b c d A  accent
 *   k K j O  skin   h H i J I  hair base/shadow/light/deep/outline   x ink   e eye   r blush   q l lens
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

  // base / shadow / light / deep / outline, hue-shifted like hand-made sprite palettes
  const rampCache = new Map();
  function ramp(hex, kind) {
    const key = hex + (kind || '');
    if (rampCache.has(key)) return rampCache.get(key);
    const base = hexToRgb(hex);
    const [h, s, l] = rgbToHsl(base);
    const grey = s < 0.08, skin = kind === 'skin';
    const cool = amt => grey ? h : toward(h, skin ? 0 : 250, amt);
    const sh = hslToRgb([cool(skin ? 8 : 14), grey ? s : clamp(s * 1.05 + 0.04, 0, 1), clamp(l - (l > 0.8 ? 0.16 : 0.13), 0.05, 1)]);
    const dk = hslToRgb([cool(skin ? 14 : 24), grey ? s : clamp(s * 1.05 + 0.06, 0, 1), clamp(l - (l > 0.8 ? 0.32 : 0.25), 0.04, 1)]);
    const hi = hslToRgb([grey ? h : toward(h, 55, 10), grey ? s : s * 0.92, clamp(l + (l < 0.25 ? 0.15 : 0.1), 0, 0.96)]);
    const ol = hslToRgb([skin ? toward(h, 5, 20) : cool(30), grey ? 0.1 : clamp(s * 0.6, 0, 0.55), clamp(l * 0.2, 0.04, skin ? 0.14 : 0.11)]);
    const ln = hslToRgb([skin ? toward(h, 10, 12) : cool(26), grey ? s : clamp(s * 0.95 + 0.05, 0, 0.9), clamp(l * (skin ? 0.5 : 0.42), 0.07, skin ? 0.4 : 0.3)]);
    const r = { base, sh, hi, dk, ol, ln };
    rampCache.set(key, r);
    return r;
  }

  /* ---------- body templates ---------- */
  // Regions: S skin (head/neck)  T torso  C torso centre  U shoulder/sleeve  F forearm  P hand
  //          W hips  N legs  B shoe  X shoe trim
  const HEAD = [
    '.....SSSSSSSSSS.....|.....oooooooooo.....',
    '....SSSSSSSSSSSS....|....o3311111111o....',
    '...SSSSSSSSSSSSSS...|...o331111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o111111111111o...',
    '...SSSSSSSSSSSSSS...|...o211111111112o...',
    '...SSSSSSSSSSSSSS...|...o211111111112o...',
    '...SSSSSSSSSSSSSS...|...o221111111122o...',
    '....SSSSSSSSSSSS....|....o2111111112o....',
    '....SSSSSSSSSSSS....|....o2211111122o....',
    '.....SSSSSSSSSS.....|.....o22111122o.....',
    '......SSSSSSSS......|......oo2222oo......',
  ]; // rows 8-20
  const FRONT = [
    '...UUUTTSSSSTTUUU...|...o31oo2222oo13o...',
    '..UUUUTTCCCCTTUUUU..|..o113111oo111311o..',
    '.PPPFTTTCCCCTTTFPPP.|.o121o11122111o121o.',
    '.PPPFTTTCCCCTTTFPPP.|.o112o21111112o211o.',
    '..PPFTTTCCCCTTTFPP..|..oooo22222222oooo..',
    '....WWWWWWWWWWWW....|....o3311111133o....',
    '....NNNNNNNNNNNN....|....oo312oo213oo....',
    '....BXBB....BBXB....|....o31o....o13o....',
    '.....XX......XX.....|.....oo......oo.....',
  ]; // rows 21-29
  const SIDE_UP = [
    '.......TSSTTT.......|.......o2211o.......',
    '......TTTTUUUT......|......o112o13o......',
    '......TTTTFFFT......|......o112o12o......',
    '......WWWWPPPW......|......o112o12o......',
    '.......NNNPPPN......|.......o11oooo......',
  ]; // rows 21-25
  const SIDE_STAND = [
    '.......NNNNNN.......|.......o2112o.......',
    '......BXBBBB........|......o3111o........',
    '.......XXXX.........|.......oooo.........',
  ]; // rows 26-28
  const SIDE_STRIDE = [
    '......NNN..NNN......|......o2o..o2o......',
    '.....BXBB...BBBB....|.....o31o...o11o....',
    '......XX.....XX.....|......oo.....oo.....',
  ];
  const T = (y, rows) => ({ y, rows });
  const BODY = {
    down: T(8, [...HEAD, ...FRONT]),
    up: T(8, [...HEAD, ...FRONT.map(r => r.replace(/C/g, 'T'))]),
    side: T(8, [...HEAD, ...SIDE_UP, ...SIDE_STAND]),
    sideStride: T(8, [...HEAD, ...SIDE_UP, ...SIDE_STRIDE]),
  };

  /* ---------- overlay masks ---------- */
  const M = (y, rows, x = 0) => ({ y, x, rows });
  const CROWN = [
    '.......hhhhhh.......',
    '.....hhhhhhhhhh.....',
    '....hhhiiihhhhhh....',
    '...hhhiiiihhhhhhh...',
    '..hhhhiiihhhhhhhHh..',
    '..hhhhhhhhhhhhhhHh..',
    '.hhhhhhhhhhhhhhhhHh.',
    '.hhHhhhhHhhhhHhhHHh.',
  ]; // rows 5-12
  const SCROWN = [
    '........hhhhhh......',
    '......hhhhhhhhhh....',
    '....hhhiiihhhhhhh...',
    '...hhhiiiihhhhhhhh..',
    '..hhhhiiihhhhhhhhHh.',
    '..hhhhhhhhhhhhhhhHh.',
    '..hhhhhhhhhHhhhhhHh.',
    '..hHhhhHhhhhhhHhHHh.',
  ]; // rows 5-12
  const BANGS = [
    '.hHhhHhhhHhhhHhhHHh.',
    '.hhhH.Hh.hh.hH.Hhhh.',
    '.hhh..h....h....hhh.',
    '.hhh............hhh.',
    '.hh..............hh.',
    '..h..............h..',
  ]; // rows 13-18
  const BACK = [
    '.hhhhhhhhhhhhhhhhHh.',
    '.hhHhhhhhHhhhhhHHHh.',
    '.hhhhhhhhhhhhhhhhHh.',
    '..hHhhhHhhhhHhhhHh..',
    '..hHHhhhhhhhhhhHHh..',
    '...hHHHhhhhhhHHHh...',
    '.....HHH.HH.HHH.....',
  ]; // rows 13-19
  const SBACK = [
    '..hhHhHhhhhhhhhhhHh.',
    '..hh.h..h..hhhhhhhh.',
    '...........hhhhhhhh.',
    '...........hhhHhhh..',
    '...........hhhhhhh..',
    '...........hhhhhh...',
    '............hhhh....',
  ]; // rows 13-19
  const SPIKES = [
    '.....h....hh........',
    '....hhh..hhhh..h....',
    '...hhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhhh.',
    '.hhhhhhhhhhhhhhhhhhh',
    '..hhhhhhhhhhhhhhhhh.',
    'hhhhhhhhhhhhhhhhhhh.',
    '.hhhhhhhhhhhhhhhhhhh',
    '.hhhhhhhhhhhhhhhhhh.',
    '.hhHhhhhHhhhhHhhHHh.',
  ]; // rows 3-12
  const SSPIKES = [
    '..........h....h....',
    '.......hhhh..hhh....',
    '......hhhhhhhhhhhh..',
    '....hhhhhhhhhhhhhhhh',
    '...hhhhhhhhhhhhhhhh.',
    '..hhhhhhhhhhhhhhhhhh',
    '..hhhhhhhhhhhhhhhhh.',
    '..hhhhhhhhhhhhhhhhhh',
    '..hhhhhhhhhhhhhhhhh.',
    '..hHhhhHhhhhhhHhHHh.',
  ]; // rows 3-12
  const CURLY = [
    '......hhhhhhhh......',
    '....hhhhiihhhhhh....',
    '..hhhhiiiihhhhhhhh..',
    '.hhhhiiiiihhhhhhhhh.',
    '.hhhhiiihhhhHhhhhhh.',
    'hhhhhhhhhhhhhhhhhhHh',
    'hhhHhhhhHhhhhHhhhhHh',
    'hhhhhhhhhhhhhhhhhhHh',
    'hhhhhHhhhhhhHhhhhHHh',
    'hhHhhhhhhhhhhhhHhHHh',
  ]; // rows 3-12
  const SCURLY = [
    '........hhhhhhh.....',
    '......hhhiihhhhhh...',
    '....hhhiiiihhhhhhhh.',
    '...hhhiiiihhhhhhhhhh',
    '..hhhhiiihhhhHhhhhhh',
    '..hhhhhhhhhhhhhhhhHh',
    '.hhhHhhhhHhhhhHhhhHh',
    '.hhhhhhhhhhhhhhhhhHh',
    '.hhhhhHhhhhhhHhhhHHh',
    '.hhHhhhhhhhhhhhHhHHh',
  ]; // rows 3-12
  const BUN = M(1, ['........hhhh........', '.......hhiihh.......', '......hhiihhhh......', '......hhhhhhHh......', '.......hhHHHh.......']);
  const FBANGS = [BANGS[0], BANGS[1], BANGS[2], '.hhh............hhh.', '.hh..............hh.'];
  const fill = (n, r) => Array(n).fill(r);

  const HAIR = {
    none: { name: 'Bald' },
    short: {
      name: 'Short',
      down: { over: M(5, [...CROWN, ...BANGS]) },
      up: { over: M(5, [...CROWN, ...BACK]) },
      side: { over: M(5, [...SCROWN, ...SBACK]) },
    },
    spiky: {
      name: 'Spiky',
      down: { over: M(3, [...SPIKES, ...BANGS]) },
      up: { over: M(3, [...SPIKES, ...BACK]) },
      side: { over: M(3, [...SSPIKES, ...SBACK]) },
    },
    curly: {
      name: 'Curly',
      down: { over: M(3, [...CURLY, '.hhhHhhHhhHhhHhhHHh.', 'hhhh.h.hh.hh.h.hhhhh', 'hhhh............hhhh', 'hhhh............hhhh', '.hhh............hhh.', '..hh............hh..']) },
      up: { over: M(3, [...CURLY, '.hhhhhhHhhhhhHhhHHh.', 'hhHhhhhhhhhHhhhhhHhh', 'hhhhhHhhhhhhhhHhhHHh', 'hhhhhhhhhhhhhhhhhHHh', '.hhHhhhhHhhhhHhhHHh.', '..hHHhhHHhhHHhhHH...', '....HHH..HH..HHH....']) },
      side: { over: M(3, [...SCURLY, '.hhhHhhhhhHhhhhhHHh.', '.hh..h..h..hhhhhhhhh', '...........hhhhhhhhh', '...........hhhHhhhhh', '...........hhhhhhhh.', '...........hhhHhhh..', '............HHHH....']) },
    },
    buzz: {
      name: 'Buzz',
      down: { over: M(8, ['......hhhhhhhh......', '....hhhhiihhhhhh....', '...hhhiiihhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhHhhhhhhhhHhh...', '...hHhhhhhhhhhhHh...', '...hh..........hh...', '...h............h...']) },
      up: { over: M(8, ['......hhhhhhhh......', '....hhhhhhhhhhhh....', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhHhhhhhhhhHhh...', '...hhhhhhhhhhhhhh...', '...hhhhhHhhhhhhhh...', '...hhhhhhhhhhhhhh...', '....hhhhhhhhhhhh....', '....hHhhhhhhhhHh....', '......HHHHHHHH......']) },
      side: { over: M(8, ['......hhhhhhhh......', '....hhhhiihhhhhh....', '...hhhiiihhhhhhhh...', '...hhhhhhhhhhhhhh...', '...hhhhhhhhhHhhhh...', '...hh...h..hhhhhh...', '...........hhhhhh...', '...........hhhhhh...', '...........hhhhhh...', '............hhhh....', '............hhh.....']) },
    },
    bob: {
      name: 'Bob',
      down: { over: M(5, [...CROWN, BANGS[0], '.hhhHhHhhhhhhHhHhhh.', '.hhhh.h.h..h.h.hhhh.', '.hhh............hhh.', '.hhh............hhh.', '.hhH............Hhh.', '.hHH............HHh.', '.JJ..............JJ.']) },
      up: { over: M(5, [...CROWN, '.hhhhhhhhhhhhhhhhHh.', '.hhHhhhhhHhhhhhHHHh.', '.hhhhhhhhhhhhhhhhHh.', '.hhhhhHhhhhhhHhhhHh.', '.hhhhhhhhhhhhhhhhHh.', '.hhHhhhhhHhhhhhHHHh.', '.hHHhHHhhHHhhHHhHHh.', '..JJJJJJJJJJJJJJJJ..']) },
      side: { over: M(5, [...SCROWN, SBACK[0], SBACK[1], '..........hhhhhhhhh.', '..........hhhhhHhhh.', '..........hhhhhhhhh.', '..........hHhhhhhHh.', '..........HHhHHhHHh.', '...........JJJJJJJ..']) },
    },
    long: {
      name: 'Long',
      down: {
        under: M(12, ['....................', ...fill(12, 'hhhhhhhhhhhhhhhhhhhh'), 'hHhhhhhhhhhhhhhhhhHh', 'H.H..............H.H']),
        over: M(5, [...CROWN, BANGS[0], BANGS[1], BANGS[2], ...fill(4, '.hhh............hhh.'), '.hhH............Hhh.', '..H..............H..']),
      },
      up: { over: M(5, [...CROWN, ...fill(2, '.hhhhhhhhhhhhhhhhhh.'), ...fill(9, '.hhhhhHhhhhhhHhhhhh.'), '..hhhhHhhhhhhHhhhh..', '..hhhhhh....hhhhhh..', '...hhhh......hhhh...', '....hh........hh....']) },
      side: { over: M(5, [...SCROWN, SBACK[0], SBACK[1], ...fill(3, '..........hhhhhhhhh.'), ...fill(7, '...........hhhhhhhh.'), '...........hhHhhhHh.', '...........H.HH.H.H.']) },
    },
    ponytail: {
      name: 'Ponytail',
      down: {
        under: M(2, ['..........hhh...........', '.........hhhhh..........', '.........aaaa...........', '........................', '........................', '........................', '.................hhh....', '.................hhhh...', '.................hhhhh..', ...fill(5, '.................hhhhh..'), '..................hhhh..', '..................hhhh..', '..................hhH...', '...................hH...', '...................H....']),
        over: M(5, [...CROWN, ...FBANGS]),
      },
      up: {
        over: [M(5, [...CROWN, ...BACK]), M(8, ['........aaaa........', '.......hhhhhh.......', '.......hhhhhh.......', '.......hhhhhh.......', ...fill(8, '.......hhhhhh.......'), '........hhhh........', '........hhHh........', '........hHHh........', '.........HH.........', '.........H..........'])],
      },
      side: {
        over: [M(5, [...SCROWN, ...SBACK]), M(7, ['..............ahhh..', '..............ahhhh.', '................hhhh', '................hhhh', '................hHhh', '................hhhh', '................hhhh', '................hhHh', '................hhhH', '.................hHH', '..................H.'])],
      },
    },
    twintails: {
      name: 'Twin tails',
      down: {
        under: M(7, ['....aa..............aa....', '..hhhh..............hhhh..', '.hhhh................hhhh.', ...fill(11, 'hhhh..................hhhh'), 'hhhH..................Hhhh', '.hHH..................HHh.', '.hH....................Hh.', '..H....................H..'], -3),
        over: M(5, [...CROWN, ...FBANGS]),
      },
      up: {
        over: [M(5, [...CROWN, ...BACK]), M(7, ['....aa..............aa....', '..hhhh..............hhhh..', '.hhhh................hhhh.', ...fill(11, 'hhhh..................hhhh'), 'hhhH..................Hhhh', '.hHH..................HHh.', '.hH....................Hh.', '..H....................H..'], -3)],
      },
      side: {
        over: [M(5, [...SCROWN, ...SBACK]), M(8, ['................aa..', '...............hhhh.', '...............hhhhh', ...fill(10, '................hhhh'), '................hHhh', '................hhhH', '.................hHH', '.................HH.', '..................H.'])],
      },
    },
    bun: {
      name: 'Bun',
      down: { over: [M(5, [...CROWN, ...FBANGS]), BUN] },
      up: { over: [M(5, [...CROWN, ...BACK]), BUN] },
      side: { over: [M(5, [...SCROWN, ...SBACK]), M(1, BUN.rows, 2)] },
    },
  };

  const EYES = {
    down: { male: M(16, ['......xx....xx......', '......we....ew......']), female: M(16, ['.....xxx....xxx.....', '......we....ew......']) },
    side: { male: M(16, ['.....xx.............', '.....ew.............']), female: M(16, ['....xxx.............', '.....ew.............']) },
  };
  const BLUSH = { down: M(18, ['.....rr......rr.....']), side: M(18, ['......rr............']) };

  // ---- clothing: region -> colour slot
  const TOPS = {
    tee: { name: 'T-shirt', map: { T: 'main', C: 'main', U: 'main', F: 'skin' } },
    longsleeve: { name: 'Long sleeve', map: { T: 'main', C: 'main', U: 'main', F: 'main' } },
    tank: { name: 'Tank top', map: { T: 'main', C: 'main', U: 'skin', F: 'skin' } },
    jacket: { name: 'Jacket', accent: 'Inner shirt', map: { T: 'main', C: 'accent', U: 'main', F: 'main' } },
    vest: { name: 'Vest', accent: 'Shirt', map: { T: 'main', C: 'main', U: 'accent', F: 'skin' } },
    hoodie: {
      name: 'Hoodie', accent: 'Strings', map: { T: 'main', C: 'main', U: 'main', F: 'main' },
      down: { under: M(19, ['....############....', '...##############...']), over: M(22, ['........a..a........', '........a..a........']), overAuto: false },
      up: { over: M(20, ['.....##########.....', '....############....', '....##3#######2#....', '.....##########.....', '.......######.......']) },
      side: { over: M(19, ['...........####.....', '..........######....', '..........#3####....', '...........####.....', '............##......']) },
    },
    dress: { name: 'Dress', accent: 'Sash', dress: true, map: { T: 'main', C: 'main', U: 'main', F: 'skin', W: 'accent', N: 'skin' } },
  };
  const SKIRT = { down: M(25, ['.....##########.....', '....############....', '...##2##2##2##2##...']), side: M(24, ['......########......', '.....##########.....', '.....#2##2##2##.....']) };
  SKIRT.up = SKIRT.down;
  const BOTTOMS = {
    pants: { name: 'Pants', map: { W: 'main', N: 'main' } },
    shorts: { name: 'Shorts', map: { W: 'main', N: 'skin' } },
    skirt: { name: 'Skirt', skirt: true, map: { W: 'main', N: 'skin' } },
  };
  const SHOES = {
    sneakers: { name: 'Sneakers', accent: 'Trim', map: { B: 'main', X: 'accent' } },
    boots: { name: 'Boots', map: { N: 'main', B: 'main', X: 'main' } },
    slipons: { name: 'Slip-ons', map: { B: 'main', X: 'main' } },
  };

  const same = (m, clip) => ({ down: { over: m, clip }, up: { over: m, clip }, side: { over: m, clip } });
  const HATS = {
    none: { name: 'None' },
    cap: {
      name: 'Cap', accent: 'Logo',
      down: { clip: 10, over: M(4, ['......########......', '....##3#########....', '...##33###aa#####...', '..##33####aa######..', '..##3#############..', '.##################.', '.222222222222222222.', '..2222222222222222..']) },
      up: { clip: 10, over: M(4, ['......########......', '....############....', '...##############...', '..##3#############..', '..################..', '.##################.', '.#####aaaaaaaa#####.', '..####........####..']) },
      side: { clip: 10, over: M(4, ['........#######.....', '......##3#######....', '.....##33###aa###...', '....##3####aa#####..', '....##############..', '...###############..', '2222222222########..', '.22222222...........']) },
    },
    beanie: {
      name: 'Beanie', accent: 'Cuff',
      down: { clip: 10, over: M(4, ['......########......', '....##3#########....', '...##33##########...', '..##33############..', '..#3##############..', '.aaaaaaaaaaaaaaaaaa.', '.ababababababababab.']) },
      up: { clip: 10, over: M(4, ['......########......', '....############....', '...##############...', '..##3#############..', '..################..', '.aaaaaaaaaaaaaaaaaa.', '.ababababababababab.']) },
      side: { clip: 10, over: M(4, ['.......########.....', '.....##3########....', '....##33#########...', '...##33##########...', '...#3#############..', '..aaaaaaaaaaaaaaaaa.', '..babababababababab.']) },
    },
    beret: {
      name: 'Beret',
      ...same(M(3, ['.........##.........', '.....##########.....', '..##3###########2#..', '.###3############22.', '.22222222222222222..']), 7),
      side: { clip: 7, over: M(3, ['..........##........', '......##########....', '...##3###########2..', '..##3#############2.', '..22222222222222222.']) },
    },
    sunhat: { name: 'Sun hat', accent: 'Ribbon', ...same(M(2, ['........########........', '.......##3#######.......', '.......#33#######.......', '......#3#########.......', '.....aaaaaaaaaaaaa......', '########################', '.2222222222222222222222.', '...##################...'], -2), 8) },
    bow: {
      name: 'Bow',
      down: { over: M(5, ['............##...##.', '...........##3#o#3##', '...........###2o2###', '............##...##.']) },
      up: { over: M(5, ['.##...##............', '##3#o#3##...........', '###2o2###...........', '.##...##............']) },
      side: { over: M(4, ['..........##...##...', '.........##3#o#3##..', '.........###2o2###..', '..........##...##...']) },
    },
  };

  const GLASSES = {
    none: { name: 'None' },
    round: {
      name: 'Round',
      down: { over: M(16, ['.....####..####.....', '.....#..####..#.....', '.....####..####.....']), overAuto: false },
      side: { over: M(16, ['....####............', '....#..#####........', '....####............']), overAuto: false },
    },
    shades: {
      name: 'Shades',
      down: { over: M(16, ['.....####..####.....', '.....#lq####lq#.....', '......##....##......']), overAuto: false },
      side: { over: M(16, ['....####............', '....#lq#####........', '.....##.............']), overAuto: false },
    },
  };

  const BAGS = {
    none: { name: 'None' },
    backpack: {
      name: 'Backpack', accent: 'Straps',
      down: { under: M(19, ['....aaaaaaaaaaaa....', '...aaaaaaaaaaaaaa...', '..aaaaaaaaaaaaaaaa..', '..aaaaaaaaaaaaaaaa..', '..bbbbbbbbbbbbbbbb..', '..bbbbbbbbbbbbbbbb..']), over: M(21, ['......2......2......', '......2......2......', '......2......2......', '......2......2......']), overAuto: false },
      up: { over: M(21, ['....aaaaaaaaaaaa....', '....acaaaaaaaaaa....', '....aaaaaaaaaaaa....', '....AAAAAAAAAAAA....', '....aaaacaaaaaaa....', '....bbbbbbbbbbbb....']) },
      side: { over: M(20, ['............aaaa....', '.......2...aaaaaa...', '.......2...acaaaa...', '.......2...aaaaaa...', '...........bbbbbb...', '............bbbb....']) },
    },
    satchel: {
      name: 'Satchel', accent: 'Flap',
      down: { over: M(21, ['.....oo.............', '.......oo...........', '.........oo.........', '...........o#####...', '...........#aa###...', '...........#3####...', '...........######...']) },
      up: { over: M(21, ['.............oo.....', '...........oo.......', '.........oo.........', '...#####o...........', '...######...........', '...######...........', '...######...........']) },
      side: { over: M(20, ['..........o.........', '.........o..........', '........o...........', '....####o...........', '....#aa##...........', '....#3###...........', '....#####...........']) },
    },
  };

  const SCARVES = {
    none: { name: 'None' },
    scarf: {
      name: 'Scarf',
      down: { over: M(20, ['.....##########.....', '....##3#########....', '......##............', '......#2............', '......##............']) },
      up: { over: M(20, ['.....##########.....', '....############....']) },
      side: { over: M(20, ['......#######.......', '.....##3#####.......', '............##......', '............#2......', '............##......']) },
    },
  };

  /* ---------- drawing ---------- */
  const GROUPS = {
    '#': ['main', 'base'], '2': ['main', 'sh'], '3': ['main', 'hi'], '4': ['main', 'dk'], 'o': ['main', 'ol'],
    'a': ['accent', 'base'], 'b': ['accent', 'sh'], 'c': ['accent', 'hi'], 'd': ['accent', 'dk'], 'A': ['accent', 'ol'],
    'k': ['skin', 'base'], 'K': ['skin', 'sh'], 'j': ['skin', 'hi'], 'O': ['skin', 'ol'],
    'h': ['hair', 'base'], 'H': ['hair', 'sh'], 'i': ['hair', 'hi'], 'J': ['hair', 'dk'], 'I': ['hair', 'ol'],
  };
  const FIXED = { x: [20, 16, 24], w: [248, 248, 248], q: [40, 44, 64], l: [150, 170, 210] };
  const TONE = { '1': 'base', '2': 'sh', '3': 'hi', '4': 'dk', 'o': 'ol' };
  const EMPTY = c => c === '.' || c === undefined;

  function put(buf, x, y, col) {
    if (!col || x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = 255;
  }

  // Procedural hair shading: light from the upper left, clumpy strands, darker underside
  function hairTone(c, r, rows, y0) {
    const y = y0 + r, w = rows[r].length;
    let first = 0; while (first < rows.length && !/[hHiJ]/.test(rows[first])) first++;
    const depth = r - first, side = c / w;
    if (depth >= 1 && depth <= 3 && side > 0.22 && side < 0.58 && (c + r) % 5 !== 0) return 'hi';
    if (side > 0.8) return 'sh';
    if (y >= 15 && c % 5 === 2) return 'sh';
    if (y >= 21 && c % 5 === 3) return 'sh';
    return 'base';
  }

  // Outer silhouette gets a near-black outline (selective outlining, like hand-made DS sprites)
  function silhouette(buf) {
    const a = i => buf[i * 4 + 3];
    const edge = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!a(i)) continue;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !a(i - 1) || !a(i + 1) || !a(i - W) || !a(i + W)) edge[i] = 1;
    }
    for (let i = 0; i < W * H; i++) if (edge[i]) { buf[i * 4] = Math.round(buf[i * 4] * 0.3); buf[i * 4 + 1] = Math.round(buf[i * 4 + 1] * 0.28); buf[i * 4 + 2] = Math.round(buf[i * 4 + 2] * 0.32); }
  }

  function drawMask(buf, mask, pal, auto = true, minY = -1) {
    if (!mask) return;
    if (Array.isArray(mask)) return mask.forEach(m => drawMask(buf, m, pal, auto, minY));
    const rows = mask.rows, x0 = OX + (mask.x || 0);
    const at = (c, r) => (rows[r] || '')[c];
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (EMPTY(ch)) continue;
      let col;
      if (GROUPS[ch]) {
        const [g, tone] = GROUPS[ch];
        let t = tone;
        if (auto && t !== 'ol' && (EMPTY(at(c - 1, r)) || EMPTY(at(c + 1, r)) || EMPTY(at(c, r - 1)) || EMPTY(at(c, r + 1)))) t = 'ol';
        else if (g === 'hair' && t === 'base') t = hairTone(c, r, rows, mask.y);
        col = pal[g][t === 'ol' ? 'ln' : t];
      } else if (ch === 'e') col = pal.eye.base;
      else if (ch === 'r') col = pal.blush;
      else col = FIXED[ch];
      if (mask.y + r >= minY) put(buf, x0 + c, mask.y + r, col);
    }
  }

  // body template; foot = [leftDy, rightDy] for rows >= 27 (positive stretches the leg down)
  function drawBody(buf, tpl, regionPal, foot) {
    for (let r = 0; r < tpl.rows.length; r++) {
      const [R, Tn] = tpl.rows[r].split('|');
      for (let c = 0; c < MW; c++) {
        const reg = R[c];
        if (EMPTY(reg)) continue;
        const rp = regionPal[reg];
        if (!rp) continue;
        const tn = TONE[Tn[c]] || 'base';
        const y = tpl.y + r, col = rp[tn === 'ol' ? 'ln' : tn];
        const dy = foot && y >= 27 ? (c < 10 ? foot[0] : foot[1]) : 0;
        if (dy > 0 && y === 27) put(buf, OX + c, y, col);
        put(buf, OX + c, y + dy, col);
      }
    }
  }

  const DEFAULT = {
    gender: 'male', skin: '#f8d4b0', eye: '#2a3a7a', blush: false,
    hair: 'short', hairColor: '#3a3444', hairTie: '#e04050',
    top: 'jacket', topColor: '#d84848', topAccent: '#f4f4f4',
    bottom: 'pants', bottomColor: '#33333d',
    shoes: 'sneakers', shoesColor: '#d84848', shoesAccent: '#f4f4f4',
    hat: 'none', hatColor: '#d84848', hatAccent: '#f4f4f4',
    glasses: 'none', glassesColor: '#33333d',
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
    else if (stepping) foot = frame === 1 ? [1, -1] : [-1, 1];

    const L = item => item && item[view];
    const b = view === 'side' ? new Uint8ClampedArray(W * H * 4) : buf; // side view drawn facing left
    const hairPal = P(s.hairColor, s.hairTie);
    const draw = (m, pal, auto, minY) => m && drawMask(b, m, pal, auto !== false, minY);
    const clip = (L(hat) && L(hat).clip) || -1;

    draw(L(hair) && L(hair).under, hairPal, true, clip);
    draw(L(bag) && L(bag).under, P(s.bagAccent, s.bagColor));
    draw(L(top) && L(top).under, P(s.topColor, s.topAccent));
    drawBody(b, tpl, regionPal, foot);
    if (top.dress) draw(SKIRT[view], P(s.topColor));
    else if (bottom.skirt) draw(SKIRT[view], P(s.bottomColor));
    draw(L(top) && L(top).over, P(s.topColor, s.topAccent), L(top) && L(top).overAuto);
    draw(L(bag) && L(bag).over, P(s.bagAccent, s.bagColor), L(bag) && L(bag).overAuto);
    draw(L(scarf) && L(scarf).over, P(s.scarfColor));
    draw(L(hair) && L(hair).over, hairPal, true, clip);
    // hair casts a soft shadow onto the face just under the bangs
    if (view !== 'up') {
      const sk = skin.base, isSkin = i => b[i + 3] && b[i] === sk[0] && b[i + 1] === sk[1] && b[i + 2] === sk[2];
      const hairMasks = [].concat((L(hair) && L(hair).over) || []);
      for (const m of hairMasks) for (let r = 0; r < m.rows.length; r++) for (let c = 0; c < m.rows[r].length; c++) {
        if (EMPTY(m.rows[r][c]) || !EMPTY((m.rows[r + 1] || '')[c])) continue;
        const x = OX + (m.x || 0) + c, y = m.y + r + 1;
        if (y > clip && x >= 0 && x < W && y < H && isSkin((y * W + x) * 4)) put(b, x, y, skin.sh);
      }
    }
    if (view !== 'up') {
      draw(EYES[view][s.gender === 'female' ? 'female' : 'male'], P(s.skin), false);
      if (s.blush) draw(BLUSH[view], P(s.skin), false);
      draw(L(glasses) && L(glasses).over, P(s.glassesColor), L(glasses) && L(glasses).overAuto);
    }
    draw(L(hat) && L(hat).over, P(s.hatColor, s.hatAccent));

    silhouette(b);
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
      if (Array.isArray(o.rows)) {
        const isBody = o.rows[0].includes('|'), want = isBody ? MW * 2 + 1 : o.rows[0].length;
        o.rows.forEach((r, i) => { if (r.length !== want) errs.push(p + ' row ' + i + ' len ' + r.length + ' want ' + want); });
      } else for (const [k, v] of Object.entries(o)) walk(v, p + '.' + k);
    };
    walk({ BODY, HAIR, EYES, BLUSH, TOPS, SKIRT, HATS, GLASSES, BAGS, SCARVES }, '');
    return errs;
  }

  const api = { W, H, VIEWS, render, renderSheet, ramp, hexToRgb, validate, DEFAULT, HAIR, TOPS, BOTTOMS, SHOES, HATS, GLASSES, BAGS, SCARVES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SpriteEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
