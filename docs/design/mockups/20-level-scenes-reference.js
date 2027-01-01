// SUPERSEDED - this is the FIRST version of the level mock-up.
//
// The design of record is now
// `docs/design/mockups/2027-01-01-level-mockups.html` (the fourth art
// pass, eleven levels) and its summary is
// `docs/design/2027-01-01-level-mockups.md`. This file stays in the repo
// because it is the v1 the first six level scenes were ported from, but
// a lane building a level today must read the HTML, not this.
//
// The differences that matter: eleven levels instead of six, five new
// palettes, Hollow and Harbour Town swapped, and four art passes over the
// first six.
//
// Readable copy of the mockup script, for reference. mockup.html is the runnable one.
const T = [{
    "level": "Sunset dock",
    "shadow": "#ffd978",
    "sky": "#8d6f8f,#e8805a 55%,#ffb054 79%,#b9472f 80%,#6e2420",
    "sun": "#ffe27a",
    "hills": "#6b2a26",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }, {
    "level": "Moonlit jungle",
    "shadow": "#6ff0e0",
    "sky": "#0d1d3f,#1d4a63 55%,#3f8f8a 79%,#1f5450 80%,#0f2c30",
    "sun": "#e8fbff",
    "hills": "#123a3c",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }, {
    "level": "Glacier",
    "shadow": "#ffffff",
    "sky": "#5f8fc4,#a9d3ea 55%,#e9f8ff 79%,#9cc4dc 80%,#6b93b3",
    "sun": "#ffffff",
    "hills": "#6f9bc0",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }, {
    "level": "Lava cavern",
    "shadow": "#ff5a1f",
    "sky": "#1b0710,#4a0f16 55%,#a32a12 79%,#ff7a18 80%,#7a1d0c",
    "sun": "#ffb020",
    "hills": "#2d0a0c",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }, {
    "level": "Toxic swamp",
    "shadow": "#d4ff3d",
    "sky": "#1f2a22,#55702e 55%,#b9c94a 79%,#56702a 80%,#27361c",
    "sun": "#efff9a",
    "hills": "#2c3d20",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }, {
    "level": "Neon dusk",
    "shadow": "#ff4fd8",
    "sky": "#1a0b33,#57207a 55%,#d9468f 79%,#3b1457 80%,#1d0a30",
    "sun": "#ff9ad5",
    "hills": "#2a0f45",
    "shadowOffset": [
      2.5,
      -2.5
    ]
  }],
  S = {
    /* art omitted: repo art/pack/roster-2026-12-29/svg */ },
  c = document.getElementById('c'),
  g = c.getContext('2d'),
  W = 1280,
  H = 720,
  K = '#140806',
  TAU = 7;
let R;
const seed = n => {
  let a = n;
  R = () => (a = (a * 16807) % 2147483647) / 2147483647
};
const poly = (x, p, col) => {
  x.fillStyle = col;
  x.beginPath();
  p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b));
  x.fill()
};
const rect = (x, a, b, w, h, col) => {
  x.fillStyle = col;
  x.fillRect(a, b, w, h)
};
const dot = (x, a, b, r, col) => {
  x.fillStyle = col;
  x.beginPath();
  x.arc(a, b, r, 0, TAU);
  x.fill()
};
const line = (x, p, w, col) => {
  x.strokeStyle = col;
  x.lineWidth = w;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(p[0], p[1]);
  p.length > 6 ? x.bezierCurveTo(...p.slice(2)) : x.quadraticCurveTo(...p.slice(2));
  x.stroke()
};
const glow = (x, a, b, r, col, al = 1) => {
  const q = x.createRadialGradient(a, b, 0, a, b, r);
  q.addColorStop(0, col);
  q.addColorStop(1, col + '00');
  x.save();
  x.globalAlpha *= al;
  rect(x, a - r, b - r, 2 * r, 2 * r, q);
  x.restore()
};
const ridge = (x, y, amp, step, col) => {
  const p = [
    [-240, H]
  ];
  for (let a = -240; a <= 1520; a += step) p.push([a, y - R() * amp]);
  p.push([1520, H]);
  poly(x, p, col)
};
const leaf = (x, a, b, len, ang, col) => {
  x.save();
  x.translate(a, b);
  x.rotate(ang);
  line(x, [0, 0, len * .5, -len * .28, len, len * .1], 9, col);
  for (let i = 1; i < 18; i++) {
    const u = i / 18,
      px = u * len,
      py = -len * .56 * u * (1 - u) + len * .1 * u * u,
      z = Math.sin(u * 2.8 + .3) * len * .2;
    for (const d of [-1, 1]) poly(x, [
      [px - 14, py],
      [px + z * .5, py + d * z * .7],
      [px + z, py + d * z],
      [px + 16, py]
    ], col)
  }
  x.restore()
};
const motes = (t, n, col, vx, vy, r, al = 1) => {
  seed(99 + n);
  g.globalAlpha = al;
  for (let i = 0; i < n; i++) {
    const s = .4 + R(),
      a = ((R() * 1400 + t * vx * s) % 1400 + 1400) % 1400 - 60,
      b = ((R() * 760 + t * vy * s) % 760 + 760) % 760 - 20;
    dot(g, a + Math.sin(t + i) * 9, b, r * s, col)
  }
  g.globalAlpha = 1
};
// each level: far, mid = baked; live = animated (between far and terrain); front = baked frame; air = particles
const L = [{
  maps: 'Hollow, Hero’s Shore',
  sun: [900, 520, 75],
  far(x) {
    ridge(x, 560, 40, 90, '#8b3c3a');
    for (const a of [120, 330, 1050]) {
      rect(x, a, 330, 14, 240, '#8b3c3a');
      rect(x, a - 40, 330, 190, 12, '#8b3c3a');
      line(x, [a + 7, 270, a + 60, 300, a + 150, 336], 4, '#8b3c3a');
      line(x, [a + 7, 270, a - 20, 300, a - 40, 336], 4, '#8b3c3a')
    }
  },
  mid(x) {
    const k = '#4a1c22';
    rect(x, -240, 515, 1760, 210, '#8a3128');
    for (const a of [250, 720, 1150]) {
      poly(x, [
        [a - 95, 495],
        [a + 100, 495],
        [a + 70, 540],
        [a - 65, 540]
      ], k);
      rect(x, a - 4, 300, 8, 200, k);
      line(x, [a, 305, a + 55, 390, a + 75, 485], 3, k);
      line(x, [a, 305, a - 50, 400, a - 85, 492], 3, k);
      poly(x, [
        [a + 6, 330],
        [a + 58, 455],
        [a + 6, 470]
      ], k);
      rect(x, a - 45, 470, 55, 27, k)
    }
    rect(x, 420, 60, 18, 480, k);
    rect(x, 370, 82, 300, 14, k);
    line(x, [429, 30, 520, 50, 660, 82], 3, k);
    line(x, [429, 30, 400, 50, 372, 82], 3, k);
    rect(x, 422, 30, 12, 55, k)
  },
  live(t, p) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const a = -.2 + i * .55 + Math.sin(t * .15 + i) * .08;
      poly(g, [
        [900 + p(.1), 520],
        [900 + p(.1) + Math.cos(a + 3.14) * 1100, 520 + Math.sin(a + 3.14) * 1100],
        [900 + p(.1) + Math.cos(a + 3.24) * 1100, 520 + Math.sin(a + 3.24) * 1100]
      ], '#ffd97812')
    }
    g.restore();
    for (let i = 0; i < 34; i++) {
      const y = 522 + i * 4;
      rect(g, 900 + p(.2) - 60 - i * 3 + Math.sin(t * 2 + i * 1.7) * 22, y, 120 + i * 6 - R() * 30, 2, '#ffe27a55')
    }
    const q = p(.4),
      s = Math.sin(t * .9) * .16;
    line(g, [610 + q, 94, 610 + q, 160, 610 + q + s * 120, 270], 3, '#4a1c22');
    rect(g, 580 + q + s * 120, 270, 62, 42, '#4a1c22');
    for (let i = 0; i < 5; i++) {
      const a = (t * 35 + i * 90) % 1500 - 100 + p(.25),
        b = 170 + i * 22 + Math.sin(t + i) * 20,
        f = Math.sin(t * 5 + i) * 9;
      line(g, [a - 16, b - f, a - 6, b - 6, a, b], 3, '#4a1c22');
      line(g, [a, b, a + 6, b - 6, a + 16, b - f], 3, '#4a1c22')
    }
  },
  front(x) {
    line(x, [-200, 20, 300, 150, 700, -10], 9, K);
    line(x, [600, -10, 1000, 130, 1480, 10], 7, K);
    for (let i = 0; i < 9; i++) line(x, [-120 + i * 30, 0, -60 + i * 26, 90, -200 + i * 40, 190], 3, K);
    rect(x, 1400, 0, 60, H, K);
    for (let y = 60; y < 700; y += 38) rect(x, 1394, y, 72, 8, K)
  },
  swing: [
    [330, 150, 74],
    [960, 140, 66]
  ],
  prop(x, a, y, i) {
    if (i % 9 < 1) {
      rect(x, a, y - 26, 9, 30, K);
      dot(x, a + 4, y - 26, 7, K)
    } else if (i % 9 < 5) rect(x, a, y - 4, 9, 3, K)
  },
  air: t => motes(t, 40, '#ffe6c4', 12, -6, 1.6, .6),
  text: ['Harbor at golden hour: two depths of cranes and moored boats.', 'Sun rays turn slowly, the reflection shimmers, a cargo crate swings and gulls cross.', 'Nets, ropes and a piling frame the view; lanterns sway from the cables.', 'The warm gold drop shadow and the low sun make this the clearest read. Use it as the baseline map.']
}, {
  maps: 'Harbour Town',
  sun: [330, 190, 70],
  far(x) {
    ridge(x, 500, 130, 70, '#1a4a50');
    for (let a = -200; a < 1500; a += 85) dot(x, a, 470 + R() * 50, 40 + R() * 40, '#1a4a50')
  },
  mid(x) {
    const k = '#0e2b30';
    for (const a of [90, 540, 1140]) {
      poly(x, [
        [a - 70, 640],
        [a - 5, 520],
        [a + 5, 60],
        [a + 45, 60],
        [a + 55, 520],
        [a + 130, 640]
      ], k);
      line(x, [a + 20, 230, a + 80, 180, a + 150, 150], 14, k)
    }
    for (let a = -220; a < 1500; a += 46) dot(x, a, R() * 70, 45 + R() * 50, k);
    poly(x, [
      [760, 650],
      [775, 400],
      [800, 385],
      [800, 330],
      [835, 345],
      [860, 300],
      [885, 335],
      [910, 300],
      [935, 345],
      [970, 330],
      [970, 385],
      [995, 400],
      [1010, 650]
    ], k);
    const m = '#1f5450';
    rect(x, 795, 392, 180, 16, m);
    poly(x, [
      [872, 408],
      [898, 408],
      [912, 482],
      [858, 482]
    ], m);
    rect(x, 830, 505, 110, 13, m);
    line(x, [960, 340, 940, 370, 968, 390], 3, m);
    for (let i = 0; i < 14; i++) dot(x, 780 + R() * 220, 382 + R() * 10, 4 + R() * 7, '#2c6a58')
  },
  live(t, p) {
    const q = p(.4);
    for (const [a, b] of [
        [840, 432],
        [930, 432]
      ]) {
      glow(g, a + q, b, 40, '#6ff0e0', .45 + .3 * Math.sin(t * .7));
      rect(g, a + q - 17, b - 5, 34, 9, '#8ff8ea')
    }
    for (let i = 0; i < 11; i++) {
      const a = 60 + i * 125 + q,
        l = 140 + (i * 67) % 200,
        s = Math.sin(t * .8 + i) * 30;
      line(g, [a, 0, a + s * .3, l * .6, a + s, l], 3, '#0e2b30')
    }
    if (t % 7 < 5.5)
      for (const a of [200, 218]) dot(g, a + q, 520, 3, '#d8fff5');
    glow(g, 330 + p(.05), 190, 220, '#e8fbff', .25)
  },
  front(x) {
    leaf(x, -30, 690, 330, -1.05, K);
    leaf(x, -30, 720, 300, -.35, K);
    leaf(x, 1310, 690, 350, -2.1, K);
    leaf(x, 1310, 720, 290, -2.85, K);
    leaf(x, -20, 0, 270, .55, K);
    leaf(x, 1300, 0, 300, 2.55, K)
  },
  prop(x, a, y, i) {
    if (i % 3 == 0)
      for (let j = -2; j < 3; j++) line(x, [a, y + 3, a + j * 5, y - 12, a + j * 11, y - 10 - R() * 12], 2.5, K)
  },
  air(t) {
    for (let i = 0; i < 34; i++) {
      const a = (i * 197 + Math.sin(t * .4 + i) * 70) % 1280,
        b = 300 + (i * 83) % 320 + Math.cos(t * .6 + i) * 30,
        o = Math.max(0, Math.sin(t * 1.5 + i * 2));
      glow(g, a, b, 14, '#d4ff8a', o * .8);
      dot(g, a, b, 1.6, '#efffc0')
    }
  },
  text: ['Moonlit canopy with a half-buried stone idol.', 'The idol’s eyes wake and dim, vines sway, fireflies pulse and a pair of eyes blinks in the brush.', 'Oversized fern fronds in all four corners give the deepest sense of looking through the jungle.', 'Cyan drop shadow against deep teal. Fireflies stay above the ground line and well below shot brightness.']
}, {
  maps: 'Serenity, Practice Slope',
  sun: [1040, 170, 42],
  far(x) {
    ridge(x, 520, 250, 110, '#8fb6d4')
  },
  mid(x) {
    ridge(x, 590, 90, 90, '#5c8cb4');
    poly(x, [
      [190, 610],
      [215, 385],
      [330, 340],
      [520, 355],
      [660, 420],
      [690, 610]
    ], '#cfeaf8');
    const k = '#2f5578';
    x.fillStyle = k;
    x.beginPath();
    x.moveTo(250, 465);
    x.bezierCurveTo(250, 385, 420, 375, 520, 440);
    x.quadraticCurveTo(565, 465, 600, 440);
    x.lineTo(645, 395);
    x.quadraticCurveTo(625, 440, 655, 478);
    x.quadraticCurveTo(610, 465, 590, 478);
    x.bezierCurveTo(500, 540, 270, 545, 250, 465);
    x.fill();
    poly(x, [
      [370, 505],
      [420, 570],
      [440, 505]
    ], k);
    dot(x, 295, 458, 6, '#e9f8ff');
    line(x, [255, 485, 320, 505, 400, 495], 3, '#cfeaf8');
    poly(x, [
      [215, 385],
      [330, 340],
      [300, 600]
    ], '#ffffff44');
    poly(x, [
      [520, 355],
      [660, 420],
      [600, 600]
    ], '#ffffff33');
    for (const a of [880, 960, 1150]) {
      const y = 260 + R() * 90;
      poly(x, [
        [a, 620],
        [a + 35, y],
        [a + 80, 620]
      ], '#6f9bc0');
      poly(x, [
        [a + 35, y],
        [a + 80, 620],
        [a + 40, 620]
      ], '#5c8cb4')
    }
  },
  live(t, p) {
    const A = this.au || (this.au = document.createElement('canvas'));
    A.width = 160;
    A.height = 50;
    const x = A.getContext('2d');
    ['#2fe8a8', '#5ac8ff', '#a98bff'].forEach((col, j) => {
      for (let a = 0; a < 160; a++) {
        const y = 4 + j * 6 + Math.sin(a * .05 + t * .35 + j) * 6,
          q = x.createLinearGradient(0, y, 0, y + 24);
        q.addColorStop(0, col + '00');
        q.addColorStop(.25, col + '66');
        q.addColorStop(1, col + '00');
        rect(x, a, y, 1, 24 + 6 * Math.sin(a * .3 + t), q)
      }
    });
    g.drawImage(A, p(.05) - 80, 30, 1440, 360);
    const s = (t % 6) / 1.5;
    if (s < 1) {
      g.save();
      g.globalAlpha = Math.sin(s * 3.14) * .7;
      poly(g, [
        [260 + s * 330 + p(.4), 360],
        [290 + s * 330 + p(.4), 360],
        [240 + s * 330 + p(.4), 590],
        [210 + s * 330 + p(.4), 590]
      ], '#ffffff77');
      g.restore()
    }
  },
  front(x) {
    rect(x, -240, 0, 1760, 14, K);
    for (let a = -200; a < 1480; a += 22 + R() * 48) {
      const edge = a < 170 || a > 1110,
        w = 14 + R() * 22;
      if (R() < .75) poly(x, [
        [a, 10],
        [a + w, 10],
        [a + w * .45, (edge ? 80 + R() * 160 : 22 + R() * 55)]
      ], K)
    }
    poly(x, [
      [-200, 720],
      [-200, 450],
      [-20, 520],
      [10, 590],
      [60, 610],
      [95, 720]
    ], K);
    poly(x, [
      [1480, 720],
      [1480, 400],
      [1300, 500],
      [1265, 590],
      [1220, 610],
      [1190, 720]
    ], K)
  },
  prop(x, a, y, i) {
    if (i % 7 == 0) {
      poly(x, [
        [a - 7, y + 4],
        [a + 2, y - 28 - R() * 18],
        [a + 9, y + 4]
      ], K)
    }
  },
  air: t => {
    motes(t, 90, '#ffffff', 20, 35, 1.4, .8);
    motes(t, 25, '#ffffff', 45, 80, 3.2, .7)
  },
  text: ['Ice shelf with a whale frozen inside the middle-distance glacier.', 'Aurora ribbons roll, a glint sweeps across the ice over the whale, and snow falls at two depths.', 'Icicles hang from the top, longest at the edges.', 'White drop shadow on a pale sky is the weakest contrast of the six. Keep mobiles below the horizon line and darken the sky behind them if testing shows loss.']
}, {
  maps: 'Wyrmspire, Warmtower',
  sun: [640, 610, 90],
  far(x) {
    ridge(x, 430, 200, 60, '#4a1014');
    for (const a of [260, 990]) rect(x, a, 180, 34, 420, '#ff7a18')
  },
  mid(x) {
    const k = '#2d0a0c';
    for (let a = -200; a < 1480; a += 150) {
      const w = 50 + R() * 50;
      poly(x, [
        [a, 0],
        [a + w, 0],
        [a + w / 2, 120 + R() * 200]
      ], k)
    }
    for (const a of [100, 460, 830, 1190]) {
      rect(x, a, 330, 70, 300, k);
      rect(x, a - 15, 315, 100, 24, k)
    }
    rect(x, 100, 370, 800, 16, k);
    for (const a of [260, 990]) poly(x, [
      [a - 45, 0],
      [a + 80, 0],
      [a + 62, 150],
      [a + 45, 190],
      [a - 8, 190],
      [a - 28, 130]
    ], '#1b0710')
  },
  live(t, p) {
    const q = p(.15);
    for (const a of [260, 990]) {
      poly(g, [
        [a + q + 2, 186],
        [a + q + 34, 186],
        [a + q + 44, 590],
        [a + q - 8, 590]
      ], '#ff7a18');
      for (let i = 0; i < 14; i++) rect(g, a + q + 5 + (i * 11) % 24, 188 + (t * 140 + i * 53) % 370, 4, 32, '#ffd04a');
      glow(g, a + 17 + q, 184, 45, '#ffb020');
      glow(g, a + 17 + q, 570, 150, '#ffb020', .85)
    }
    for (let i = 0; i < 10; i++) {
      const u = (t * .35 + i * .37) % 1,
        a = (i * 211) % 1280 + p(.3);
      g.globalAlpha = 1 - u;
      dot(g, a, 620, Math.sin(u * 3.14) * 12, '#ffb020');
      g.globalAlpha = 1
    }
    const s = Math.sin(t * .7) * .12,
      b = p(.4) + 700;
    g.save();
    g.translate(b, 0);
    g.rotate(s);
    for (let y = 0; y < 220; y += 16) rect(g, y % 32 ? -3 : -6, y, y % 32 ? 6 : 12, 13, '#1b0710');
    g.strokeStyle = '#1b0710';
    g.lineWidth = 5;
    for (let a = -34; a <= 34; a += 17) {
      g.beginPath();
      g.moveTo(0, 220);
      g.quadraticCurveTo(a * 1.6, 240, a, 310);
      g.stroke()
    }
    rect(g, -40, 306, 80, 9, '#1b0710');
    g.restore();
    glow(g, 640, 720, 700, '#ff5a1f', .18 + .07 * Math.sin(t * 2))
  },
  front(x) {
    for (const [a, l] of [
        [-180, 330],
        [-70, 200],
        [60, 100],
        [1190, 130],
        [1300, 260],
        [1400, 380]
      ]) poly(x, [
      [a - 70, 0],
      [a + 80, 0],
      [a + 5, l]
    ], K);
    poly(x, [
      [-200, 720],
      [-200, 500],
      [-90, 560],
      [10, 720]
    ], K);
    poly(x, [
      [1480, 720],
      [1480, 470],
      [1360, 590],
      [1270, 720]
    ], K)
  },
  prop(x, a, y, i) {
    if (i % 5 == 0) poly(x, [
      [a - 6, y + 4],
      [a, y - 10 - R() * 16],
      [a + 10, y + 4]
    ], K)
  },
  air: t => motes(t, 70, '#ffb020', 8, -55, 2, .9),
  text: ['Ruined forge hall inside a volcano, lit from below.', 'Two lavafalls pour, bubbles swell, a hanging cage swings and embers rise.', 'Heavy stalactites and boulders make this the tightest, most enclosed frame.', 'Orange under-light and drop shadow. The cavern ceiling is scenery only, so high-angle shots must pass through it freely.']
}, {
  maps: 'Deeproot, Ironshaft',
  sun: [880, 230, 60],
  far(x) {
    ridge(x, 500, 60, 40, '#46602c');
    for (let a = -180; a < 1500; a += 110) {
      rect(x, a, 300 + R() * 100, 14, 300, '#46602c')
    }
  },
  mid(x) {
    const k = '#2c3d20';
    for (const a of [140, 640, 1100]) {
      poly(x, [
        [a - 20, 520],
        [a, 200],
        [a + 22, 200],
        [a + 50, 520]
      ], k);
      for (let i = -3; i < 4; i++) line(x, [a + 15, 470, a + i * 40, 500, a + i * 55, 660], 12, k);
      for (let i = 0; i < 5; i++) line(x, [a + 10, 230 + i * 30, a + (i % 2 ? 90 : -90), 200 + i * 20, a + (i % 2 ? 150 : -140), 110 + i * 40], 8, k)
    }
    poly(x, [
      [1150, 640],
      [1170, 330],
      [1260, 300],
      [1500, 320],
      [1500, 640]
    ], k);
    rect(x, 850, 385, 330, 46, k);
    for (const a of [850, 960, 1090]) rect(x, a, 378, 18, 60, k);
    for (const a of [965, 1095]) rect(x, a + 3, 430, 10, 220, k);
    for (let a = -220; a < 1500; a += 60) dot(x, a, R() * 30, 30 + R() * 40, k)
  },
  live(t, p) {
    const q = p(.4);
    g.globalAlpha = .7;
    poly(g, [
      [852 + q, 398],
      [864 + q, 398],
      [842 + q, 610],
      [822 + q, 610]
    ], '#b9e03a');
    g.globalAlpha = 1;
    for (let i = 0; i < 5; i++) {
      const u = (t * .8 + i * .2) % 1;
      dot(g, 852 + q - u * 24, 398 + u * 210, 4, '#efff9a')
    }
    glow(g, 832 + q, 560, 70, '#d4ff3d', .6);
    for (const [a, b, n] of [
        [330, 330, 0],
        [510, 420, 2],
        [60, 390, 4]
      ]) {
      const y = b + Math.sin(t + n) * 12;
      line(g, [a + q, 0, a + q - 30, b / 2, a + q, y], 3, '#2c3d20');
      glow(g, a + q, y + 18, 60, '#d4ff3d', .35 + .2 * Math.sin(t * 2 + n));
      poly(g, [
        [a + q - 14, y],
        [a + q + 14, y],
        [a + q + 8, y + 34],
        [a + q - 8, y + 34]
      ], '#2c3d20');
      dot(g, a + q, y + 15, 5, '#efff9a')
    }
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = .07;
        dot(g, ((i * 190 + t * (12 + j * 9)) % 1700) - 200, 540 + j * 50, 90, '#b9c94a');
        g.globalAlpha = 1
      }
  },
  front(x) {
    for (const d of [1, -1]) {
      x.save();
      x.translate(d > 0 ? 0 : 1280, 0);
      x.scale(d, 1);
      poly(x, [
        [-240, 0],
        [60, 0],
        [35, 130],
        [55, 330],
        [30, 520],
        [75, 640],
        [170, 720],
        [-240, 720]
      ], K);
      line(x, [30, 190, 110, 150, 150, 90, 240, 75], 16, K);
      line(x, [45, 420, 100, 400, 125, 350], 9, K);
      for (const a of [90, 200, 260]) line(x, [a, 75, a - 8, 130, a + 4, 150 + a * .3], 3, K);
      for (let a = 60; a < 230; a += 17) line(x, [a, 720, a + 6, 660, a + R() * 50 - 25, 590 + R() * 70], 6, K);
      x.restore()
    }
  },
  prop(x, a, y, i) {
    if (i % 4 == 0) {
      line(x, [a, y + 3, a, y - 14, a + R() * 14 - 7, y - 26 - R() * 14], 2.5, K);
      if (i % 8 == 0) rect(x, a - 3, y - 34, 6, 14, K)
    }
  },
  air(t) {
    motes(t, 30, '#d4ff3d', 5, -22, 2.6, .45)
  },
  text: ['Drowned mangroves and a rusted outflow pipe.', 'Lantern pods bob and glow, the pipe drips, fog drifts in three bands and gas bubbles rise.', 'Twisted roots and reeds frame the sides and leave the top center open.', 'Acid-green shadow. Keep fog behind the terrain so it never hides a mobile. Ironshaft could push the pipework further.']
}, {
  maps: 'Skyline, Starfall',
  sun: [640, 470, 130],
  far(x) {
    for (let a = -220; a < 1500; a += 62) {
      const y = 300 + R() * 200;
      rect(x, a, y, 54, H, '#4a1c68');
      if (R() < .4) rect(x, a + 25, y - 50, 4, 50, '#4a1c68')
    }
  },
  mid(x) {
    for (let a = -200; a < 1500; a += 130) {
      const y = 390 + R() * 160;
      rect(x, a, y, 100, H, '#2a0f45');
      rect(x, a + 20, y - 28, 60, 28, '#2a0f45')
    }
  },
  live(t, p) {
    const q = p(.4);
    for (let i = 0; i < 5; i++) rect(g, 500 + p(.05), 440 + i * 22 + (t * 4) % 22, 300, 3 + i, '#57207a');
    seed(5);
    for (let i = 0; i < 110; i++) {
      const a = R() * 1500 - 100 + q,
        b = 560 + R() * 100,
        ph = R() * 9;
      if (Math.sin(t * .4 + ph) > -.3) rect(g, a, b, 6, 9, i % 5 ? '#ffb0d8' : '#8ff3ff')
    }
    rect(g, -60, 505, 1400, 9, '#1d0a30');
    const m = (t * 190) % 2600 - 500 + q;
    for (let i = 0; i < 4; i++) {
      rect(g, m + i * 96, 478, 90, 27, '#1d0a30');
      rect(g, m + i * 96 + 10, 485, 68, 6, '#ffd9f0')
    }
    rect(g, 205 + q, 412, 10, 240, '#1d0a30');
    for (let a = 80; a < 1400; a += 260) rect(g, a + q, 510, 14, 150, '#1d0a30');
    g.strokeStyle = '#ff4fd8';
    g.lineWidth = 5;
    g.globalAlpha = t % 5 < .12 ? .2 : .75;
    g.beginPath();
    g.arc(210 + q, 360, 55, 0, TAU);
    g.stroke();
    glow(g, 210 + q, 360, 120, '#ff4fd8', .3);
    g.globalAlpha = 1;
    const s = (t % 4) / .7;
    if (s < 1) line(g, [1100 - s * 500, 40 + s * 200, 1140 - s * 500, 24 + s * 200, 1180 - s * 500, 8 + s * 200], 3, '#ffe6f6')
  },
  front(x) {
    for (let i = 0; i < 4; i++) line(x, [-200, 20 + i * 38, 500, 150 + i * 42, 1480, -10 + i * 30], 4, K);
    rect(x, -200, 0, 90, H, K);
    for (let y = 80; y < 600; y += 110) {
      rect(x, -200, y, 230, 12, K)
    }
    rect(x, 1244, 200, 16, 520, K);
    line(x, [1252, 215, 1240, 165, 1175, 180], 11, K);
    poly(x, [
      [1150, 180],
      [1200, 180],
      [1188, 205],
      [1162, 205]
    ], K);
    poly(x, [
      [1228, 720],
      [1238, 650],
      [1266, 650],
      [1280, 720]
    ], K)
  },
  swing: [
    [420, 110, 86]
  ],
  prop(x, a, y, i) {
    if (i % 6 < 1) {
      rect(x, a, y - 22, 3, 25, K);
      dot(x, a + 1, y - 22, 3, K)
    } else rect(x, a, y - 12, 10, 2, K)
  },
  air: t => motes(t, 28, '#ff9ad5', -18, 9, 1.5, .7),
  text: ['Rooftops against a striped retro sun.', 'Windows switch on and off, a monorail crosses, a neon ring stutters and a star falls.', 'Sagging cables, a fire-escape mast and a street lamp.', 'Magenta shadow. Pink and cyan scenery competes with Sable, Vesper and Zephyr, so dim the windows if playtests confuse them.']
}];
// sprites
const img = s => {
  const i = new Image();
  i.src = 'data:image/svg+xml,' + encodeURIComponent(s);
  return i
};
const M = ['bastion', 'wyrm', 'marshal', 'hoarfrost'].map(n => {
  const v = S[n],
    head = v.slice(0, v.indexOf('>') + 1),
    a = v.indexOf('<g id="barrel"'),
    b = v.indexOf('<g id="body"'),
    bar = v.slice(a, b),
    [, x, y] = bar.match(/translate\(([\d.-]+),([\d.-]+)\)/),
    body = v.slice(b);
  const part = s => img(head + s + '</svg>');
  return {
    n,
    px: +x,
    py: +y,
    parts: [part(v.slice(head.length, a)), part(bar.replace(/rotate\([^)]*\)/, 'rotate(0)')), img(head + body)],
    sh: part(body.replace('</svg>', '').replace(/<g id="accents">.*?<\/g>/, '')),
    rest: +(bar.match(/rotate\(([^)]*)\)/) || [0, 0])[1]
  }
});
const bake = (f, k, n) => {
  const s = document.createElement('canvas');
  s.width = 1760 / k;
  s.height = H / k;
  const x = s.getContext('2d');
  x.scale(1 / k, 1 / k);
  x.translate(240, 0);
  seed(n);
  f(x);
  return s
};
let cur, l, B, h, shots = [],
  boom, cam = 0,
  aim = 0,
  tint = {},
  on = {
    Sky: 1,
    Far: 1,
    Middle: 1,
    Terrain: 1,
    Front: 1,
    Particles: 1
  };
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const gy = x => {
  const u = Math.max(0, Math.min(158.9, (x + 155) / 10)),
    i = u | 0;
  return h[i] + (h[i + 1] - h[i]) * (u - i)
};
const tilt = x => Math.max(-.8, Math.min(.8, Math.atan2(gy(x + 25) - gy(x - 25), 50)));
let act = 0,
  pos = [180, 430, 850, 1100],
  elev = 45;
const k = .72,
  face = i => i < 2 ? 1 : -1,
  shotAng = i => elev - tilt(pos[i]) * 57.3 * face(i);

function load(n) {
  cur = n;
  l = L[n];
  wd.st = 0;
  wd.q = null;
  const th = T[n];
  B = {
    far: bake(x => l.far(x), 3, 11 + n),
    mid: bake(x => l.mid(x), 2, 23 + n),
    front: bake(x => l.front(x), 3, 37 + n)
  };
  h = [...Array(160)].map((_, i) => 575 + Math.sin(i * .075 + n) * 45 + Math.sin(i * .19 + n * 2) * 18);
  shots = [];
  tint = {};
  [...nav.children].forEach((b, i) => b.setAttribute('aria-pressed', i == n));
  notes.innerHTML = `<h2>${th.level}</h2><p>Maps: ${l.maps}</p><ul>` + ['Setting', 'Animation', 'Front frame', 'Lighting and risk'].map((k, i) => `<li><b>${k}:</b> ${l.text[i]}</li>`).join('') + '</ul>'
}

function tinted(im, n) {
  if (!tint[n]) {
    const s = document.createElement('canvas');
    s.width = 420;
    s.height = 312;
    const x = s.getContext('2d');
    x.drawImage(im, 0, 0, 420, 312);
    x.globalCompositeOperation = 'source-in';
    rect(x, 0, 0, 420, 312, T[cur].shadow);
    tint[n] = s
  }
  return tint[n]
}

function muzzle(i) {
  const m = M[i],
    d = face(i),
    x = pos[i],
    r = tilt(x),
    a = elev / 57.3,
    lx = (m.px + Math.cos(a) * 48 - 105) * k * d,
    ly = (m.py - Math.sin(a) * 48 - 128) * k;
  return [x + lx * Math.cos(r) - ly * Math.sin(r), gy(x) + lx * Math.sin(r) + ly * Math.cos(r)]
}
// Warden: one chassis, dressed per level. Local +y is the firing direction.
const wd = {
  x: 640,
  y: 135,
  a: 0,
  st: 0,
  t0: 0,
  tx: 640,
  ty: 600,
  q: null
};

function call(x, y) {
  if (wd.st) {
    wd.q = [x, y];
    return
  }
  wd.st = 1;
  wd.tx = x;
  wd.ty = y;
  wd.t0 = performance.now()
}
const BEAM = ['#ffd978', '#6ff0e0', '#2f7fe0', '#ff7a18', '#d4ff3d', '#ff4fd8'];

function chassis(col, grow) {
  const P = (p) => poly(g, p, col);
  g.save();
  g.scale(grow, grow);
  P([
    [-22, -20],
    [22, -20],
    [50, -4],
    [50, 3],
    [18, 16],
    [-18, 16],
    [-50, 3],
    [-50, -4]
  ]);
  P([
    [-10, 14],
    [10, 14],
    [0, 42]
  ]);
  for (const d of [-1, 1]) {
    P([
      [d * 46, -6],
      [d * 98, -6],
      [d * 98, 5],
      [d * 46, 5]
    ]);
    if (cur == 0) {
      P([
        [d * 62, -8],
        [d * 92, -42],
        [d * 92, -8]
      ]);
      P([
        [d * 96, -18],
        [d * 102, -18],
        [d * 102, 14],
        [d * 96, 14]
      ])
    }
    if (cur == 1) {
      P([
        [d * 55, -6],
        [d * 75, -28],
        [d * 98, -32],
        [d * 82, -6]
      ]);
      P([
        [d * 20, -18],
        [d * 30, -40],
        [d * 8, -20]
      ])
    }
    if (cur == 2) {
      P([
        [d * 60, -6],
        [d * 70, -34],
        [d * 78, -6]
      ]);
      P([
        [d * 86, -6],
        [d * 104, -24],
        [d * 98, 4]
      ]);
      P([
        [d * 64, 5],
        [d * 70, 28],
        [d * 76, 5]
      ])
    }
    if (cur == 3) {
      P([
        [d * 84, -18],
        [d * 108, -14],
        [d * 108, 12],
        [d * 84, 16]
      ]);
      P([
        [d * 24, -18],
        [d * 40, -38],
        [d * 40, -10]
      ])
    }
    if (cur == 4) {
      P([
        [d * 72, -20],
        [d * 90, -20],
        [d * 96, 18],
        [d * 66, 18]
      ]);
      P([
        [d * 28, -14],
        [d * 34, -34],
        [d * 42, -34],
        [d * 40, -8]
      ])
    }
    if (cur == 5) {
      P([
        [d * 92, -40],
        [d * 96, -40],
        [d * 96, -6],
        [d * 92, -6]
      ]);
      P([
        [d * 60, 5],
        [d * 88, 5],
        [d * 80, 16],
        [d * 66, 16]
      ])
    }
  }
  g.restore()
}

function warden(t, ms, p) {
  const col = BEAM[cur],
    u = (ms - wd.t0) / 1000;
  if (!wd.st) wd.x = 640 + (still ? 0 : Math.sin(t * .22) * 230);
  const x = wd.x + p(.8),
    y = wd.y + (still ? 0 : Math.sin(t * 1.4) * 5);
  const want = wd.st ? Math.atan2(wd.ty - y, wd.tx + p(1) - x) - Math.PI / 2 : Math.sin(t * .5) * .18;
  wd.a += (want - wd.a) * .12;
  const nx = -Math.sin(wd.a),
    ny = Math.cos(wd.a),
    ex = x + nx * 52,
    ey = y + ny * 52;
  if (wd.st == 1) {
    g.save();
    g.strokeStyle = col;
    g.globalAlpha = .7;
    g.setLineDash([4, 10]);
    g.beginPath();
    g.moveTo(ex, ey);
    g.lineTo(wd.tx + p(1), wd.ty);
    g.stroke();
    g.restore();
    for (let i = 0; i < 8; i++) {
      const a = i * .8 + t * 3,
        r = 45 * (1 - (u * 2 + i / 8) % 1);
      dot(g, ex + Math.cos(a) * r, ey + Math.sin(a) * r, 2.5, col)
    }
    glow(g, ex, ey, 20 + u * 40, col);
    if (u > .9) {
      wd.st = 2;
      wd.t0 = ms;
      let a = wd.tx,
        b = wd.ty;
      const sx = ex - p(1);
      for (let i = 1; i <= 100; i++) {
        const cx = sx + (wd.tx - sx) * i / 90,
          cy = ey + (wd.ty - ey) * i / 90;
        if (cy >= gy(cx)) {
          a = cx;
          b = cy;
          break
        }
      }
      wd.tx = a;
      wd.ty = b;
      carve(a, b, 42);
      boom = {
        x: a,
        y: b,
        t: ms
      }
    }
  } else if (wd.st == 2) {
    const f = 1 - u / .45,
      bx = wd.tx + p(1);
    if (f > 0) {
      g.save();
      g.globalAlpha = f;
      line(g, [ex, ey, (ex + bx) / 2, (ey + wd.ty) / 2, bx, wd.ty], 26 * f + 4, col);
      line(g, [ex, ey, (ex + bx) / 2, (ey + wd.ty) / 2, bx, wd.ty], 9 * f, '#ffffff');
      glow(g, bx, wd.ty, 150, col);
      g.restore()
    } else {
      wd.st = 0;
      wd.x = x - p(.8);
      if (wd.q) {
        call(...wd.q);
        wd.q = null
      }
    }
  }
  glow(g, x, y, 120, col, .28);
  // hanging dressing stays gravity-down while the body turns
  for (const d of [-1, 1]) {
    const hx = x + d * 70 * Math.cos(wd.a),
      hy = y + d * 70 * Math.sin(wd.a),
      sw = Math.sin(t * 1.6 + d) * 7;
    if (cur == 1) line(g, [hx, hy, hx + sw, hy + 28, hx + sw * 2, hy + 55], 3, K);
    if (cur == 3)
      for (let i = 1; i < 6; i++) dot(g, hx + sw * i / 5, hy + i * 9, 3.5, K);
    if (cur == 4) {
      line(g, [hx, hy, hx, hy + 18, hx + sw, hy + 30], 3, K);
      const v = (t * .8 + d * .3 + 1) % 1;
      dot(g, hx + sw, hy + 30 + v * 50, 3 * (1 - v), col)
    }
    if (cur == 0) {
      line(g, [hx, hy, hx + sw, hy + 14, hx + sw, hy + 24], 2, K);
      dot(g, hx + sw, hy + 27, 5, '#ffe27a')
    }
  }
  g.save();
  g.translate(x, y);
  g.save();
  g.translate(2.5, -2.5);
  g.rotate(wd.a);
  chassis(T[cur].shadow, 1.25);
  g.restore();
  g.rotate(wd.a);
  chassis(K, 1.25);
  poly(g, [
    [-14, -4],
    [0, -12],
    [14, -4],
    [0, 6]
  ], col);
  glow(g, 0, -3, 24, col, .5 + .3 * Math.sin(t * 3) + (wd.st == 1 ? .2 : 0));
  line(g, [-94, 0, -72, 0, -54, 0], 2, col);
  line(g, [54, 0, 72, 0, 94, 0], 2, col);
  if (cur == 5) {
    g.strokeStyle = col;
    g.lineWidth = 2.5;
    g.beginPath();
    g.ellipse(0, -2, 66, 30, 0, t * 2, t * 2 + 4.6);
    g.stroke()
  }
  g.restore()
}

function carve(x, y, r) {
  h = h.map((v, i) => {
    const d = -155 + i * 10 - x;
    return Math.abs(d) < r ? Math.max(v, y + Math.sqrt(r * r - d * d) * .8) : v
  })
}
let last = 0;

function frame(ms) {
  const t = still ? 2 : ms / 1000,
    dt = Math.min(.05, ms / 1000 - last);
  last = ms / 1000;
  const th = T[cur];
  cam += ((aim || (still ? 0 : Math.sin(t * .25) * .6)) - cam) * .05;
  const p = f => -cam * 90 * f;
  const sk = g.createLinearGradient(0, 0, 0, H),
    st = th.sky.split(',');
  st.forEach((s, i) => {
    const [col, pc] = s.split(' ');
    sk.addColorStop(pc ? parseFloat(pc) / 100 : i ? 1 : 0, col)
  });
  rect(g, 0, 0, W, H, on.Sky ? sk : '#777');
  if (on.Sky) {
    const [a, b, r] = l.sun;
    glow(g, a + p(.05), b, r * 4, th.sun, .5);
    dot(g, a + p(.05), b, r, th.sun)
  }
  if (on.Far) g.drawImage(B.far, p(.15) - 240, 0, 1760, H);
  if (on.Middle) {
    g.drawImage(B.mid, p(.4) - 240, 0, 1760, H);
    seed(3);
    l.live(t, p)
  }
  const hz = g.createLinearGradient(0, 340, 0, 620);
  hz.addColorStop(0, th.sun + '00');
  hz.addColorStop(1, th.sun + (cur == 2 ? '22' : '48'));
  rect(g, 0, 340, W, 380, hz);
  if (on.Terrain) {
    const q = p(1);
    pos.forEach((a, i) => glow(g, a + q, gy(a) - 40, i == act ? 125 + Math.sin(t * 2) * 10 : 95, th.sun, i == act ? .5 : .25));
    const top = h.map((y, i) => [-155 + i * 10 + q, y]);
    poly(g, [
      [-240, H],
      [-240, h[0]], ...top, [1520, h[159]],
      [1520, H]
    ], K);
    g.save();
    g.globalAlpha = .4;
    g.strokeStyle = th.shadow;
    g.lineWidth = 2;
    g.beginPath();
    top.forEach(([a, b]) => g.lineTo(a, b));
    g.stroke();
    g.restore();
    seed(8);
    h.forEach((y, i) => {
      const base = 575 + Math.sin(i * .075 + cur) * 45 + Math.sin(i * .19 + cur * 2) * 18;
      if (y - base < 1) l.prop(g, -155 + i * 10 + q, y, i)
    });
    M.forEach((m, i) => {
      const x = pos[i],
        y = gy(x) + 2,
        d = face(i),
        ang = i == act ? -elev : m.rest;
      const draw = (dx, dy, sh) => {
        g.save();
        g.translate(x + q + dx, y + dy);
        g.rotate(tilt(x));
        g.scale(d * k, k);
        g.translate(-105, -128);
        const one = (im, j) => {
          if (!im.width) return;
          const src = sh ? tinted(im, m.n + j) : im;
          g.save();
          if (j == 1) {
            g.translate(m.px, m.py);
            g.rotate(ang / 57.3);
            g.translate(-m.px, -m.py)
          }
          g.drawImage(src, 0, 0, 210, 156);
          g.restore()
        };
        one(m.parts[0], 0);
        one(m.parts[1], 1);
        one(sh ? m.sh : m.parts[2], 2);
        g.restore()
      };
      draw(2.5 * k, -2.5 * k, 1);
      draw(0, 0)
    });
    const a = shotAng(act) / 57.3,
      m = muzzle(act),
      d = face(act);
    g.save();
    g.lineWidth = 2;
    for (const [r, col, dash] of [
        [elev / 57.3, '#ffffff66', [3, 6]],
        [a, '#ffffff', [9, 5]]
      ]) {
      g.strokeStyle = col;
      g.setLineDash(dash);
      g.beginPath();
      g.moveTo(m[0] + q, m[1]);
      g.lineTo(m[0] + q + Math.cos(r) * 90 * d, m[1] - Math.sin(r) * 90);
      g.stroke()
    }
    g.restore();
    const g0 = Math.round(shotAng(act) - elev);
    out.textContent = `Barrel ${elev}° ${g0<0?'−':'+'} ground ${Math.abs(g0)}° = shot ${elev+g0}°`
  }
  shots = shots.filter(s => {
    s.vy += 600 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.tr.push([s.x, s.y]);
    if (s.tr.length > 18) s.tr.shift();
    s.tr.forEach(([a, b], i) => dot(g, a + p(1), b, i / 4, '#fff1c9'));
    glow(g, s.x + p(1), s.y, 40, th.shadow);
    dot(g, s.x + p(1), s.y, 6, '#ffffff');
    if (s.y > gy(s.x)) {
      h = h.map((y, i) => {
        const d = -155 + i * 10 - s.x;
        return Math.abs(d) < 60 ? Math.max(y, s.y + Math.sqrt(3600 - d * d) * .8) : y
      });
      boom = {
        x: s.x,
        y: s.y,
        t: ms
      };
      if (follow.checked) call(s.x, s.y + 30);
      return false
    }
    return s.y < H && s.x > -200 && s.x < 1480
  });
  if (boom) {
    const u = (ms - boom.t) / 600;
    if (u < 1) {
      glow(g, boom.x + p(1), boom.y, 120 + u * 300, th.shadow, 1 - u);
      dot(g, boom.x + p(1), boom.y, 40 * (1 - u), '#ffffff')
    } else boom = 0
  }
  warden(t, ms, p);
  if (on.Particles) l.air(t);
  if (on.Front) {
    g.save();
    g.globalAlpha = wd.st || shots.some(s => s.y < 220 || s.x < 180 || s.x > 1100) ? .25 : 1;
    g.drawImage(B.front, p(1.45) - 240, 0, 1760, H);
    (l.swing || []).forEach(([a, len, top], i) => {
      const x = a + p(1.45),
        e = x + Math.sin(t * 1.3 + i * 2) * 18;
      line(g, [x, top, x, len, e, len + 60], 3, K);
      glow(g, e, len + 75, 70, th.sun, .55);
      rect(g, e - 10, len + 60, 20, 28, K);
      rect(g, e - 5, len + 66, 10, 16, th.sun)
    });
    g.restore()
  }
  requestAnimationFrame(frame)
}
T.forEach((th, i) => {
  const b = document.createElement('button');
  b.textContent = th.level;
  b.onclick = () => {
    history.replaceState(0, '', '#level-' + (i + 1));
    load(i)
  };
  nav.append(b)
});
Object.keys(on).forEach(k => {
  const b = document.createElement('button');
  b.textContent = k;
  b.setAttribute('aria-pressed', true);
  b.onclick = () => b.setAttribute('aria-pressed', on[k] = !on[k]);
  tools.append(b)
});
const at = e => {
  const r = c.getBoundingClientRect();
  return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]
};
c.onpointermove = e => aim = at(e)[0] / 640 - 1 || .01;
c.onpointerleave = () => aim = 0;
c.onclick = e => {
  let [x, y] = at(e);
  x += cam * 90;
  const hit = pos.findIndex(a => Math.hypot(x - a, y - gy(a) + 40) < 55);
  if (hit >= 0) {
    act = hit;
    return
  }
  const [mx, my] = muzzle(act), a = shotAng(act) / 57.3, v = Math.max(350, Math.min(850, Math.hypot(x - mx, y - my) * 1.2));
  shots.push({
    x: mx,
    y: my,
    vx: Math.cos(a) * v * face(act),
    vy: -Math.sin(a) * v,
    tr: []
  })
};
zap.onclick = () => {
  let i;
  do i = Math.random() * 4 | 0; while (i == act);
  call(pos[i], gy(pos[i]) + 10)
};
const walk = n => pos[act] = Math.max(40, Math.min(1240, pos[act] + n));
back.onclick = () => walk(-20);
fwd.onclick = () => walk(20);
aimr.oninput = () => elev = +aimr.value;
const route = () => load(Math.max(0, Math.min(5, (+location.hash.slice(7) || 1) - 1)));
onhashchange = route;
route();
requestAnimationFrame(frame);