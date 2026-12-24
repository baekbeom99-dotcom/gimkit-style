// 3D 탑쌓기: 층별 블록 디자인(비비드 색 + 무늬·장식).
// paint(g, face, w, h): 면 좌표(월드 단위)에 그린다. face='top' 이면 w=x크기, h=z크기,
// 'left'·'right'(옆면) 이면 w=모서리 길이, h=블록 높이(v=0 이 윗모서리). 면 밖은 이미 잘려 있다.

const TAU = Math.PI * 2;

function rect(g, color, x, y, w, h) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function circle(g, color, x, y, r) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function shape(g, color, pts) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fill();
}

function star(g, color, x, y, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  shape(g, color, pts);
}

// 면을 step 간격 격자로 훑는다(가운데 정렬, 홀수 줄은 엇갈림)
function grid(w, h, step, fn) {
  const rows = Math.max(1, Math.round(h / step));
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let i = 0, x = r % 2 ? 0 : step / 2; x <= w; i++, x += step) fn(x, (r + 0.5) * rh, i, r);
  }
}

// 비슷한 색이 위아래로 붙지 않는 순서
export const DESIGNS = [
  { // 벽돌
    id: 'brick', top: '#ff4a1f', side: '#ff4a1f',
    paint(g, face, w, h) {
      const rh = face === 'top' ? 25 : h / 2;
      for (let r = 0; r * rh < h; r++) {
        rect(g, '#fff1d6', 0, r * rh, w, 2.5);
        for (let x = r % 2 ? 20 : 40; x < w; x += 40) rect(g, '#fff1d6', x, r * rh, 2.5, rh);
      }
    },
  },
  { // 물방울
    id: 'dots', top: '#00d5e8', side: '#00c2d9',
    paint(g, face, w, h) {
      grid(w, h, face === 'top' ? 34 : 17, (x, y, i, r) => circle(g, (i + r) % 2 ? '#ffffff' : '#fff200', x, y, face === 'top' ? 9 : 4.5));
    },
  },
  { // 선물 상자
    id: 'gift', top: '#8b2cff', side: '#8b2cff',
    paint(g, face, w, h) {
      const rb = Math.min(26, w * 0.22);
      rect(g, '#ffe000', w / 2 - rb / 2, 0, rb, h);
      if (face !== 'top') {
        rect(g, '#ffe000', 0, 0, w, 5);
        return;
      }
      const cy = h / 2, rr = Math.min(26, w * 0.18, h * 0.18);
      rect(g, '#ffe000', 0, cy - rb / 2, w, rb);
      circle(g, '#ff2e88', w / 2 - rr, cy - rr * 0.6, rr * 0.85);
      circle(g, '#ff2e88', w / 2 + rr, cy - rr * 0.6, rr * 0.85);
      circle(g, '#fff200', w / 2, cy, rr * 0.55);
    },
  },
  { // 치즈
    id: 'cheese', top: '#ffd500', side: '#ffc400',
    paint(g, face, w, h) {
      grid(w, h, face === 'top' ? 46 : 27, (x, y, i, r) => circle(g, '#ff9500', x, y + ((i + r) % 3 - 1) * 4, 4 + ((i * 2 + r) % 3) * 2.6));
    },
  },
  { // 수박
    id: 'melon', top: '#ff2d55', side: '#12c94a',
    paint(g, face, w, h) {
      if (face === 'top') {
        rect(g, '#12c94a', 0, 0, w, 9); rect(g, '#12c94a', 0, h - 9, w, 9);
        rect(g, '#12c94a', 0, 0, 9, h); rect(g, '#12c94a', w - 9, 0, 9, h);
        grid(w, h, 38, (x, y) => circle(g, '#24000a', x, y, 4));
        return;
      }
      for (let x = 8; x < w; x += 26) shape(g, '#006b2d', [x, 0, x + 9, 0, x + 4, h * 0.5, x + 10, h, x + 1, h, x - 4, h * 0.5]);
    },
  },
  { // 밤하늘 별
    id: 'stars', top: '#2438ff', side: '#2438ff',
    paint(g, face, w, h) {
      grid(w, h, face === 'top' ? 42 : 24, (x, y, i, r) => {
        if ((i + r) % 2) circle(g, '#7df9ff', x, y, 2.5);
        else star(g, '#fff200', x, y, face === 'top' ? 12 : 8);
      });
    },
  },
  { // 사탕 줄무늬
    id: 'candy', top: '#ff1f8f', side: '#ff1f8f',
    paint(g, face, w, h) {
      for (let x = -h; x < w; x += 34) shape(g, '#ffffff', [x, h, x + 15, h, x + 15 + h, 0, x + h, 0]);
    },
  },
  { // 장난감 블록(돌기)
    id: 'toy', top: '#8ee000', side: '#76c900',
    paint(g, face, w, h) {
      if (face !== 'top') {
        rect(g, '#b8ff2e', 0, 0, w, 4);
        rect(g, '#4f9400', 0, h - 4, w, 4);
        return;
      }
      grid(w, h, 40, (x, y) => {
        circle(g, '#4f9400', x + 2, y + 3, 12);
        circle(g, '#b8ff2e', x, y, 12);
      });
    },
  },
  { // 생크림 케이크
    id: 'cake', top: '#ff7ac6', side: '#8a3b12',
    paint(g, face, w, h) {
      if (face === 'top') {
        grid(w, h, 30, (x, y, i, r) => rect(g, ['#ffffff', '#fff200', '#00e5ff'][(i + r) % 3], x, y, 11, 4));
        circle(g, '#e60033', w / 2, h / 2, Math.min(17, w / 4, h / 4));
        return;
      }
      rect(g, '#ff7ac6', 0, 0, w, 8);
      for (let x = 10, i = 0; x < w; x += 20, i++) circle(g, '#ff7ac6', x, 8 + (i % 3) * 3, 7);
      rect(g, '#ffe9b0', 0, h - 7, w, 3);
    },
  },
  { // 빌딩 창문
    id: 'windows', top: '#0a7cff', side: '#0a66e0',
    paint(g, face, w, h) {
      if (face === 'top') {
        rect(g, '#7fd4ff', 12, 12, w - 24, h - 24);
        rect(g, '#0a7cff', 20, 20, w - 40, h - 40);
        return;
      }
      for (let x = 7, i = 0; x < w - 8; x += 22, i++) {
        rect(g, '#ffffff', x, 5, 13, h - 10);
        rect(g, i % 3 ? '#ffe600' : '#7df9ff', x + 2, 7, 9, h - 14);
      }
    },
  },
  { // 나무
    id: 'wood', top: '#ff8a00', side: '#f07800',
    paint(g, face, w, h) {
      const rh = face === 'top' ? 40 : h / 2;
      for (let r = 0; r * rh < h; r++) {
        rect(g, '#a84300', 0, r * rh, w, 2);
        for (let x = 14 + (r % 3) * 23; x < w; x += 70) {
          rect(g, '#ffb347', x, r * rh + rh * 0.35, 34, 3);
          circle(g, '#a84300', x + 46, r * rh + rh * 0.55, 3);
        }
      }
    },
  },
  { // 보석
    id: 'gem', top: '#00e6a8', side: '#00c98f',
    paint(g, face, w, h) {
      if (face === 'top') {
        const cx = w / 2, cy = h / 2;
        shape(g, '#a8ffe6', [0, 0, w, 0, cx, cy]);
        shape(g, '#00a877', [0, h, w, h, cx, cy]);
        shape(g, '#ffffff', [cx, cy - h * 0.22, cx + w * 0.22, cy, cx, cy + h * 0.22, cx - w * 0.22, cy]);
        return;
      }
      for (let x = 0; x < w; x += 32) {
        shape(g, '#a8ffe6', [x, 0, x + 32, 0, x + 16, h]);
        shape(g, '#008f66', [x + 16, h, x + 32, 0, x + 32, h]);
      }
    },
  },
  { // 무지개
    id: 'rainbow', top: '#ff0054', side: '#ff0054',
    paint(g, face, w, h) {
      const colors = ['#ff0054', '#ff8a00', '#ffe600', '#19d94b', '#00a8ff', '#9b30ff'];
      colors.forEach((c, i) => {
        if (face === 'top') rect(g, c, (i * w) / 6, 0, w / 6 + 0.5, h);
        else rect(g, c, 0, (i * h) / 6, w, h / 6 + 0.5);
      });
    },
  },
  { // 체크 무늬
    id: 'checker', top: '#d414e8', side: '#d414e8',
    paint(g, face, w, h) {
      const s = face === 'top' ? 25 : h / 2;
      for (let r = 0; r * s < h; r++) for (let x = (r % 2) * s; x < w; x += s * 2) rect(g, '#ffe600', x, r * s, s, s);
    },
  },
];

// 층마다 다음 디자인으로 넘어간다. base 는 판마다 다른 시작점.
export function designFor(base, layer) {
  const n = DESIGNS.length;
  return (((base + layer) % n) + n) % n;
}
