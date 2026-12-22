// The little dinosaur game on the home page. It plays itself: the dinosaur jumps the cactuses,
// then jumps too high, bumps its head on the button above, falls over dizzy, and starts again.
// Visitors can pause it, and it stays still for anyone whose device is set to reduce motion.

const SPEED = 150;              // how fast the ground moves, in pixels per second
const CACTUSES = [2, 4.2, 6.4]; // when the dinosaur meets each cactus, in seconds
const RUN = 9;                  // when it bumps its head, in seconds
const DIZZY = 2.8;              // how long it stays dizzy, in seconds

const CELL = 3;                 // size of one "pixel" of the drawings
const DINO_X = 40;
const JUMP = { time: 0.8, height: 46 };
const RISE = 0.32, FALL = 0.4, GET_UP = 0.4;
const LAP = RUN + FALL + DIZZY + GET_UP;

const BODY = [
  ".........#####..",
  "........#######.",
  "........#######.",
  "........#######.",
  "........####....",
  "#.......######..",
  "#......#####....",
  "##....######....",
  "###..########...",
  "############.#..",
  ".###########....",
  "..#########.....",
  "...#######......",
  "....#####.......",
];
const LEGS = {
  stand: ["....##.##.......", "....#...#.......", "....##..##......"],
  left: ["....##.##.......", "....#...##......", "....##.........."],
  right: ["....##.##.......", "....##..#.......", "........##......"],
};
const OPEN_EYE = [[10, 2]];
const DIZZY_EYE = [[10, 0], [12, 0], [11, 1], [10, 2], [12, 2]];
const PLANTS = [
  ["..##...", "..##...", "#.##..#", "#.##..#", "####..#", "..#####", "..##...", "..##..."],
  ["..#.......", "..#.#..#..", "#.#.#..#.#", "#.###..#.#", "###..#.###", "..#..###..", "..#....#..", "..#....#.."],
  [".#...", ".#..#", "##..#", "#####", ".##..", ".#...", ".#..."],
];
const STAR = [".#.", "###", ".#."];
const W = 16 * CELL, H = 17 * CELL;

const game = document.querySelector(".game");
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d");
const color = getComputedStyle(document.documentElement).getPropertyValue("--accent");
const paper = getComputedStyle(document.documentElement).getPropertyValue("--background");
let width, height, ground, ceiling, target;
let time = 0, last = null, frame = 0, paused = false, onScreen = true;

// Finds the button above the dinosaur, and makes the canvas reach it.
function measure() {
  const box = game.getBoundingClientRect();
  const middle = box.left + DINO_X + W / 2;
  const above = [...document.querySelectorAll(".actions .button")]
    .map((b) => ({ b, r: b.getBoundingClientRect() }))
    .filter(({ r }) => r.left <= middle && r.right >= middle)
    .sort((a, b) => b.r.bottom - a.r.bottom)[0];
  target = above?.b;
  const gap = above ? Math.round(box.bottom - above.r.bottom) : 124;
  ceiling = Math.max(0, gap - H);
  width = game.clientWidth;
  height = ground = gap + 12;
  const sharp = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * sharp);
  canvas.height = Math.round(height * sharp);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  draw();
}

function sprite(rows, x, y) {
  rows.forEach((row, r) => [...row].forEach((c, i) => c === "#" && ctx.fillRect(x + i * CELL, y + r * CELL, CELL, CELL)));
}

// The dinosaur is drawn once at one dot per pixel, then enlarged, so that no gaps show when it tips over.
const small = document.createElement("canvas");
small.width = 16;
small.height = 17;
function dinosaur(legs, eye) {
  const c = small.getContext("2d");
  c.clearRect(0, 0, 16, 17);
  c.fillStyle = color;
  [...BODY, ...LEGS[legs]].forEach((row, y) => [...row].forEach((dot, x) => dot === "#" && c.fillRect(x, y, 1, 1)));
  c.fillStyle = paper;
  for (const [x, y] of eye) c.fillRect(x, y, 1, 1);
  return small;
}

function draw() {
  const t = time % LAP;
  const world = Math.floor(time / LAP) * RUN + Math.min(t, RUN); // the ground stops while the dinosaur is down
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;

  // Specks on the ground, so that it can be seen moving
  ctx.globalAlpha = 0.35;
  for (let i = 0; i * 90 < width + 180; i++) {
    const n = i + Math.floor((world * SPEED) / 90);
    ctx.fillRect(Math.round(n * 90 + ((n * 37) % 50) - world * SPEED), ground - 5 + ((n * 7) % 3), n % 3 ? 3 : 7, 1);
  }
  ctx.globalAlpha = 1;

  // Cactuses, including those of the laps before and after this one
  const lap = Math.floor(world / RUN);
  for (let k = Math.max(0, lap - 1); (k * RUN - world) * SPEED < width; k++) {
    CACTUSES.forEach((at, i) => {
      const plant = PLANTS[i % PLANTS.length];
      const x = DINO_X + W / 2 + (k * RUN + at - world) * SPEED - (plant[0].length * CELL) / 2;
      if (x > -40 && x < width) sprite(plant, Math.round(x), ground - plant.length * CELL);
    });
  }

  // The dinosaur: how high it is, how far it has tipped over, and what it looks like
  let up = 0, tip = 0, legs = Math.floor(t * 8) % 2 ? "left" : "right", dizzy = false;
  if (t < RUN) {
    const at = CACTUSES.find((c) => Math.abs(t - c) < JUMP.time / 2);
    if (at !== undefined) up = Math.min(JUMP.height, ceiling) * (1 - ((t - at) / (JUMP.time / 2)) ** 2);
    const p = (t - (RUN - RISE)) / RISE;
    if (p > 0) up = ceiling * (1.4 * p - 0.4 * p * p);
    if (up > 0) legs = "stand";
  } else {
    legs = "stand";
    dizzy = true;
    const s = t - RUN;
    if (s < FALL) {
      const p = s / FALL;
      up = ceiling * (1 - p * p);
      tip = p;
    } else if (s < FALL + DIZZY) {
      const d = s - FALL;
      tip = 1 + 0.05 * Math.sin(d * 7) * Math.min(1, d * 3);
      if (d < 0.24) up = 7 * Math.sin((d / 0.24) * Math.PI);
    } else {
      const p = (s - FALL - DIZZY) / GET_UP;
      tip = (1 - p) ** 2;
      up = 9 * Math.sin(p * Math.PI);
      dizzy = p < 0.5;
    }
  }
  const lift = Math.min(1, Math.max(0, tip)) * ((H - W) / 2); // lying down, it is a little shorter
  ctx.save();
  ctx.translate(DINO_X + W / 2, Math.round(ground - up + lift) - H / 2);
  ctx.rotate((-Math.PI / 2) * tip);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(dinosaur(legs, dizzy ? DIZZY_EYE : OPEN_EYE), -W / 2, -H / 2, W, H);
  ctx.restore();

  // Stars going around its head
  const since = t - RUN - FALL;
  if (since > 0.1 && since < DIZZY) {
    ctx.fillStyle = color;
    for (let i = 0; i < 4; i++) {
      const a = since * 4.5 + (i * Math.PI) / 2;
      ctx.globalAlpha = Math.sin(a) < 0 ? 0.45 : 1; // the far side is fainter
      sprite(STAR, Math.round(DINO_X + 12 + Math.cos(a) * 26) - 4, Math.round(ground - W - 14 + Math.sin(a) * 6) - 4);
    }
    ctx.globalAlpha = 1;
  }
}

function tick(now) {
  const step = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  const before = time % LAP;
  time += step;
  if (before < RUN && time % LAP >= RUN)
    target?.animate([{ transform: "none" }, { transform: "translateY(-6px)" }, { transform: "none" }], { duration: 260, easing: "ease-out" });
  draw();
  frame = requestAnimationFrame(tick);
}
function update() {
  cancelAnimationFrame(frame);
  last = null;
  if (!paused && onScreen) frame = requestAnimationFrame(tick);
}

canvas.setAttribute("aria-hidden", "true");
game.replaceChildren(canvas);
measure();
document.fonts.ready.then(measure);
new ResizeObserver(measure).observe(document.querySelector(".hero"));

const still = matchMedia("(prefers-reduced-motion: reduce)");
const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Pause" });
button.setAttribute("aria-label", "Pause the dinosaur");
button.onclick = () => {
  paused = !paused;
  button.textContent = paused ? "Play" : "Pause";
  button.setAttribute("aria-label", button.textContent + " the dinosaur");
  update();
};
game.append(button);
if (still.matches) button.click();
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; update(); }).observe(game);
