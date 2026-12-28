// Draws the strand of PageStrand.astro.
//
// Its middle is a line on the page, made of points a few pixels apart. The canvas is a little taller
// than the screen and scrolls with the page, so the strand never lags behind the cards. A part of a
// card opens when it comes up the screen, so the reader's own scrolling does all of it.

const TEAL = [45, 212, 191];
const PAGE = [10, 15, 30];
const PANEL = [16, 24, 43];
const STEP = 6; // From one point of the line to the next.
const GAP = 11; // From a card to its rails.
const REACH = 72; // How far past a card the rails come together again.
const THIN = 34; // These three are for a strand of this half width, and grow and shrink with it.
const TURN = 230;
const RUNG = 23;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join()})`;
const teal = (alpha: number) => `rgb(${TEAL.join()},${alpha.toFixed(3)})`;

type Way = 'down' | 'left' | 'right';
interface Stop {
  x: number;
  y: number;
  to: Way;
  wide: number;
}
/** A point on the middle of the strand. `along` counts in rungs, so a thin strand has more of them. */
interface Point {
  x: number;
  y: number;
  nx: number;
  ny: number;
  wide: number;
  along: number;
}
interface Row {
  el: HTMLElement;
  y: number;
  label?: string;
  /** The point of the strand at its height. */
  on: number;
}
/** A card that the strand opens into, or gives its rungs to. */
interface Fold {
  el: HTMLElement;
  x: number;
  half: number;
  top: number;
  bottom: number;
  rows: Row[];
  /** The points where the rails begin to part, and where the card starts and ends. */
  first: number;
  start: number;
  end: number;
  /** The turn of the strand where the card is flat, in half turns. */
  flat: number;
}

/** A rung of the strand, in the page of the strand. `reach` is half its length, and less than 0 when it has turned over. */
export interface Rung {
  x: number;
  y: number;
  reach: number;
  near: number;
}
/** What a section can ask of the strand beside it. */
export interface Strand {
  /** The number of the rung nearest to a height, where the strand goes straight down. */
  nearest(y: number): number;
  rung(number: number): Rung;
  /** Which rungs have left the strand, and how far: 1 is gone. */
  give(gone: Map<number, number>): void;
}
const strands = new WeakMap<Element, Strand>();
export const strandOf = (root: Element) => strands.get(root);

export function mount(root: HTMLElement) {
  root.dataset.ready = '';
  const side = root.dataset.pageStrand === 'side';
  const studio = root.dataset.pageStrand === 'studio';
  const canvas = root.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const one = (mark: string) => root.querySelector<HTMLElement>(`[data-strand-${mark}]`)!;

  let line: Point[] = [];
  let folds: Fold[] = [];
  let taken: number[] = []; // The heights of the rungs that a strand at the side gives away.
  let gone = new Map<number, number>(); // The rungs that the tour has, by their number.
  let turned = new Float32Array(0);
  let straight = 0; // Where the strand of the tour begins to go straight down.
  let swivel = 0; // Where the turning first part meets the rest. It is behind a card.
  let heroEnd = 0;
  let [width, height, tall] = [0, 0, 0];
  let origin = 0; // Where the strand's page starts in the document.
  let at = NaN; // How far the page is scrolled. It follows closely, so a wheel does not jerk the cards.
  let spin = 0;
  let before = 0;
  let frame = 0;

  function measure() {
    for (const { rows } of folds) for (const { el } of rows) el.style.cssText = '';
    const base = root.getBoundingClientRect();
    origin = base.top + scrollY;
    [width, height] = [base.width, innerHeight];
    const boxOf = (el: HTMLElement) => {
      const { left, top, width: w, height: h } = el.getBoundingClientRect();
      const [x, y] = [left - base.left, top - base.top];
      return { left: x, right: x + w, top: y, bottom: y + h, x: x + w / 2, y: y + h / 2, width: w, height: h };
    };
    const small = width < 900;
    const thin = small ? 11 : side || studio ? 28 : THIN;

    const hero = boxOf(one('hero'));
    const behind = studio ? undefined : one('behind');
    const grid = behind ? boxOf(behind.querySelector<HTMLElement>('.grid')!) : hero;
    const by = boxOf(one('by').querySelector<HTMLElement>('.rounded-2xl')!);
    const last = one('end').querySelector<HTMLElement>('.shadow-xl')!;
    const end = boxOf(last);
    heroEnd = hero.bottom;

    const cards = [...root.querySelectorAll<HTMLElement>('[data-fold]')];
    folds = (side ? cards : [...cards, last]).map((el) => {
      const { x, width: w, top, bottom } = boxOf(el);
      const rows = [...el.querySelectorAll<HTMLElement>('[data-rung], [data-row]')].map((row) => {
        const box = boxOf(row);
        if (!side) row.style.transformOrigin = `${x - box.left}px 50%`;
        return { el: row, y: box.y, label: row.dataset.rung, on: 0 };
      });
      return { el, x, half: w / 2 + GAP, top, bottom, rows, first: 0, start: 0, end: 0, flat: 0 };
    });

    // --- The way down the page ---
    const heroY = hero.top + hero.height * (small ? 0.3 : 0.36);
    const heroWide = small ? 52 : 110;
    const edge = small ? 3 : Math.max(6, (width - 1024) / 4);
    const [left, right] = [edge, width - edge];
    const column = small ? 18 : width < 1280 ? 46 : (width - 1152) / 4 + 4;
    const aside = width - column;
    const stops: Stop[] = studio
      ? [
          { x: -80, y: heroY, to: 'right', wide: heroWide },
          { x: width * (small ? 0.94 : 0.58), y: heroY, to: 'right', wide: heroWide * 0.85 },
          ...(small ? [{ x: width + 34, y: heroY + 150, to: 'down' as const, wide: thin * 2 }] : []),
          { x: aside, y: hero.bottom + (small ? 40 : 60), to: 'down', wide: thin },
          { x: aside, y: by.bottom + 10, to: 'down', wide: thin },
          { x: end.x, y: end.top - REACH * 0.8, to: 'down', wide: thin },
          { x: end.x, y: end.bottom + REACH, to: 'down', wide: thin },
        ]
      : side
        ? [
            { x: width + 80, y: heroY, to: 'left', wide: heroWide },
            { x: width * (small ? 0.08 : 0.42), y: heroY, to: 'left', wide: heroWide * 0.85 },
            ...(small ? [{ x: -34, y: heroY + 150, to: 'down' as const, wide: thin * 2 }] : []),
            { x: column, y: hero.bottom + (small ? 40 : 60), to: 'down', wide: thin },
            { x: column, y: end.bottom, to: 'down', wide: thin },
          ]
        : [
            { x: -80, y: heroY, to: 'right', wide: heroWide },
            { x: width * (small ? 0.94 : 0.58), y: heroY, to: 'right', wide: heroWide * 0.85 },
            // On a phone there is no room beside the words, so it goes off the screen and comes back under them.
            ...(small ? [{ x: width + 34, y: heroY + 150, to: 'down' as const, wide: thin * 2 }] : []),
            { x: right, y: grid.top + (small ? -40 : 40), to: 'down', wide: thin },
            { x: right, y: mix(grid.top, grid.bottom, 0.32), to: 'down', wide: thin },
            { x: left, y: mix(grid.top, grid.bottom, 0.68), to: 'down', wide: thin },
            { x: left, y: grid.bottom, to: 'down', wide: thin },
            ...folds.slice(0, -1).flatMap(({ el, x, top, bottom }, index): Stop[] => {
              const words = boxOf(el.closest('section')!.querySelector<HTMLElement>('.ps-words')!);
              // On a phone the words stand over the card, so the strand goes past them at an edge first.
              const past: Stop[] = small
                ? [
                    { x: index % 2 ? right : left, y: words.top - 10, to: 'down', wide: thin },
                    { x: index % 2 ? right : left, y: words.bottom + 6, to: 'down', wide: thin },
                  ]
                : [];
              return [
                ...past,
                { x, y: top - REACH * 0.8, to: 'down', wide: thin },
                { x, y: bottom + REACH * 0.8, to: 'down', wide: thin },
              ];
            }),
            { x: left, y: by.top - 20, to: 'down', wide: thin },
            { x: left, y: by.bottom + 10, to: 'down', wide: thin },
            { x: end.x, y: end.top - REACH * 0.8, to: 'down', wide: thin },
            { x: end.x, y: end.bottom + REACH, to: 'down', wide: thin },
          ];
    line = trace(stops);

    // The rest of the strand is held flat by its cards. The first part turns freely, and the two meet
    // where a card hides them.
    swivel = 0;
    if (studio) {
      const [fold] = folds;
      const next = (y: number, after: number) => line.findIndex((point, i) => i > after && point.y >= y);
      straight = next(hero.bottom + 60, 0);
      fold.first = next(fold.top - REACH, straight);
      fold.start = next(fold.top, fold.first);
      fold.end = next(fold.bottom, fold.start);
      fold.flat = NaN;
    } else if (behind) {
      let deepest = 0;
      const hides = [...behind.querySelectorAll<HTMLElement>('a.group')].map(boxOf);
      line.forEach(({ x, y }, i) => {
        for (const box of hides) {
          const deep = Math.min(x - box.left, box.right - x, y - box.top, box.bottom - y);
          if (deep > deepest) [deepest, swivel] = [deep, i];
        }
      });
      let from = swivel;
      let flat = 0;
      for (const fold of folds) {
        const next = (y: number, after: number) => line.findIndex((point, i) => i > after && point.y >= y);
        fold.first = line.findIndex(({ x, y }, i) => i > from && y >= fold.top - REACH && Math.abs(x - fold.x) < 60);
        fold.start = next(fold.top, fold.first);
        fold.end = next(fold.bottom, fold.start);
        // The turns from one card to the next stay as many as they are. A card that opens pushes them
        // out of itself, so the strand after it winds tighter.
        const wound = line[fold.start].along - line[from].along;
        const open = folds.find(({ start }) => start === from);
        flat += Math.max(1, Math.round((wound - (open ? line[open.end].along - line[open.start].along : 0) / 2) * 2));
        fold.flat = flat;
        from = fold.start;
      }
    }

    for (const { x, rows } of folds) for (const row of rows) row.on = nearest(row.y, x);
    taken = side ? folds.flatMap(({ rows }) => rows.filter(({ label }) => label !== undefined).map(({ y }) => y)) : [];

    // A large canvas costs more than the drawing on it, so a wide screen gets fewer pixels.
    const dpr = Math.min(devicePixelRatio || 1, small ? 2 : 1.5);
    tall = Math.min(Math.round(height * 1.3), Math.round(base.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(tall * dpr);
    canvas.style.height = `${tall}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** The points of a smooth line through the stops. */
  function trace(stops: Stop[]): Point[] {
    const points: Point[] = [];
    let along = 0;
    const ahead = { down: [0, 1], left: [-1, 0], right: [1, 0] };
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      const [[ax, ay], [bx, by]] = [ahead[a.to], ahead[b.to]];
      const pull = (x: number) => (x ? Math.abs(b.x - a.x) * 0.7 : Math.abs(b.y - a.y) * 0.62);
      const [p, q] = [pull(ax), pull(bx)];
      const xs = [a.x, a.x + ax * p, b.x - bx * q, b.x];
      const ys = [a.y, a.y + ay * p, b.y - by * q, b.y];
      const on = (v: number[], t: number) =>
        (1 - t) ** 3 * v[0] + 3 * (1 - t) ** 2 * t * v[1] + 3 * (1 - t) * t ** 2 * v[2] + t ** 3 * v[3];
      const fine = Math.ceil((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 2) + 1;
      for (let j = 0; j <= fine; j++) {
        const [x, y] = [on(xs, j / fine), on(ys, j / fine)];
        const end = points.at(-1);
        const far = end ? Math.hypot(x - end.x, y - end.y) : STEP;
        if (far < STEP) continue;
        const wide = mix(a.wide, b.wide, ease(j / fine));
        if (end) {
          along += far / (TURN * (wide / THIN) ** 0.8);
          [end.nx, end.ny] = [(y - end.y) / far, -(x - end.x) / far];
        }
        points.push({ x, y, nx: end?.nx ?? 0, ny: end?.ny ?? 1, wide, along });
      }
    }
    return points;
  }

  /** How far a height on the page has come up the screen: 0 at the bottom of it, 1 where a card is open. */
  const risen = (y: number) => (calm.matches ? 1 : ease((0.95 * height - (y - at)) / (0.4 * height)));

  function draw() {
    // The canvas goes with the page, and has some room above and below the screen.
    const from = Math.round(Math.min(Math.max(scrollY - origin - (tall - height) / 2, -80), root.offsetHeight - tall));
    canvas.style.transform = `translateY(${from}px)`;
    ctx.clearRect(0, 0, width, tall);
    ctx.save();
    ctx.translate(0, -from);
    const seen = (y: number, more = 0) => y > from - 40 - more && y < from + tall + 40 + more;

    // --- How open and how turned it is at each point ---
    const open = new Float32Array(line.length);
    const turn = new Float32Array(line.length);
    const wide = new Float32Array(line.length);
    line.forEach((point, i) => {
      turn[i] = (point.along + spin) * 2 * Math.PI;
      wide[i] = point.wide;
    });
    if (!side) {
      for (const { first, top, bottom, half } of folds) {
        for (let i = first; i < line.length && line[i].y <= bottom + REACH; i++) {
          const past = Math.max(top - line[i].y, line[i].y - bottom, 0);
          open[i] = (1 - ease(past / REACH)) * risen(line[i].y);
          wide[i] = mix(line[i].wide, half, open[i]);
        }
      }
      // A card opens from the top down, so it is flat from its top, and what is still wound is under it.
      const winds = (i: number) => (line[i].along - line[i - 1].along) * (1 - open[i]) * 2 * Math.PI;
      let [start, from] = [swivel, 0];
      if (studio) {
        // It turns freely, and is flat at its card. The few turns between the two are spread over all of its way there.
        const [fold] = folds;
        const free = turn[fold.start];
        if (Number.isNaN(fold.flat) || at < heroEnd) fold.flat = Math.round(free / Math.PI);
        const off = (fold.flat - (1 - risen(fold.top))) * Math.PI - free;
        const long = line[fold.start].along - line[straight].along;
        for (let i = straight; i <= fold.start; i++) turn[i] += (off * (line[i].along - line[straight].along)) / long;
        start = fold.start;
      } else turn[swivel] = 0;
      for (const fold of studio ? [] : folds) {
        const goal = (fold.flat - (1 - risen(fold.top))) * Math.PI;
        let sum = 0;
        for (let i = start + 1; i <= fold.start; i++) turn[i] = sum += winds(i);
        for (let i = start + 1; i <= fold.start; i++) turn[i] = mix(from, goal, turn[i] / (sum || 1));
        for (let i = fold.start + 1; i <= fold.end; i++) turn[i] = turn[i - 1] + winds(i);
        [start, from] = [fold.end, turn[fold.end]];
      }
      for (let i = start + 1; i < line.length; i++) turn[i] = turn[i - 1] + winds(i);
    }

    turned = turn;

    // --- The panels, as a ribbon between the rails ---
    if (!side)
      for (const { first, top, bottom, rows } of folds)
        for (let i = first; rows.length > 0 && i < line.length && line[i].y <= bottom + REACH; i++) {
          const past = Math.max(top - line[i].y, line[i].y - bottom);
          if (open[i] < 0.02 || past > GAP || !seen(line[i].y)) continue;
          const reach = Math.abs(Math.cos(turn[i])) * wide[i];
          ctx.fillStyle = blend(PAGE, PANEL, open[i]);
          // Whole pixels, so no seam shows between two pieces.
          const [y, next] = [Math.round(line[i].y), Math.round(line[i + 1]?.y ?? line[i].y)];
          ctx.fillRect(line[i].x - reach, y, reach * 2, next - y);
        }

    // --- The rails ---
    const last = line.length - 1;
    const fading = (i: number) => clamp((last - i) / 14);
    // Pieces of about the same strength are drawn as one, which is much faster.
    const rails = Array.from({ length: 20 }, () => new Path2D());
    for (const way of [1, -1])
      for (let i = 1; i <= last; i++) {
        const [a, b] = [line[i - 1], line[i]];
        if (!seen(b.y, b.wide)) continue;
        const [p, q] = [way * Math.cos(turn[i - 1]) * wide[i - 1], way * Math.cos(turn[i]) * wide[i]];
        const strength = mix(0.42 + 0.3 * way * Math.sin(turn[i]), 0.7, open[i]) * fading(i);
        const rail = rails[Math.round(strength * 10) + (b.wide > 60 ? 10 : 0)];
        rail.moveTo(a.x + a.nx * p, a.y + a.ny * p);
        rail.lineTo(b.x + b.nx * q, b.y + b.ny * q);
      }
    rails.forEach((rail, i) => {
      ctx.strokeStyle = teal((i % 10) / 10);
      ctx.lineWidth = i >= 10 ? 1.8 : 1.4;
      ctx.stroke(rail);
    });

    // --- The rungs ---
    const nodes: { x: number; y: number; near: number; size: number; bright: number; hollow?: boolean }[] = [];
    const each = RUNG / TURN;
    for (let i = 1; i <= last; i++) {
      const { x, y, nx, ny, wide: base, along } = line[i];
      if (Math.floor(along / each) === Math.floor(line[i - 1].along / each) || !seen(y, base)) continue;
      // The rungs that a card needs are drawn with the card.
      if (taken.some((row) => Math.abs(row - y) < 9)) continue;
      const left = gone.get(Math.floor(along / each)) ?? 0;
      const alpha = ease(1 - open[i] * 1.6) * fading(i) * (1 - ease(left * 4));
      if (left > 0)
        for (const way of [1, -1])
          nodes.push({ x: x + way * Math.cos(turn[i]) * wide[i], y, near: 0, size: 3 * left, bright: 0, hollow: true });
      if (alpha < 0.05) continue;
      const reach = Math.cos(turn[i]) * wide[i];
      const near = Math.sin(turn[i]);
      const size = 4 * (base / THIN) ** 0.85 * alpha;
      ctx.beginPath();
      ctx.moveTo(x - nx * reach, y - ny * reach);
      ctx.lineTo(x + nx * reach, y + ny * reach);
      ctx.strokeStyle = teal(alpha * (0.3 + 0.35 * Math.abs(Math.cos(turn[i]))));
      ctx.lineWidth = base > 60 ? 1.8 : 1.2;
      ctx.stroke();
      nodes.push(
        { x: x + nx * reach, y: y + ny * reach, near, size, bright: 0 },
        { x: x - nx * reach, y: y - ny * reach, near: -near, size, bright: 0 }
      );
    }

    // --- The cards ---
    ctx.font = '500 13px "Inter Variable", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const stroke = (x1: number, x2: number, y: number, alpha: number) => {
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.strokeStyle = teal(alpha);
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    const name = (label: string, x: number, y: number, alpha: number) => {
      if (alpha < 0.02) return;
      ctx.fillStyle = `rgb(160,174,196,${alpha.toFixed(3)})`;
      ctx.fillText(label, x, y);
    };
    const big = width < 900 ? 4 : 5.5;
    for (const { el, x, half, top, bottom, rows } of folds) {
      if (rows.length === 0 || top > from + tall + 200 || bottom < from - 200) continue;
      let least = 1;
      let landed = 0; // How much of the card has its rows, from the top.
      for (const { el: row, y, label, on: i } of rows) {
        if (side) {
          // The rung leaves the strand: its far end first, and then the near one.
          const t = risen(y);
          const [far, near] = [ease(t / 0.7), ease((t - 0.3) / 0.7)];
          landed = Math.max(landed, near > 0 ? mix(landed, (y - top) / (bottom - top), near) : 0);
          least = Math.min(least, near);
          row.style.opacity = t === 1 ? '' : ease((near - 0.35) / 0.55).toFixed(3);
          if (label === undefined || !seen(y)) continue;
          const reach = Math.abs(Math.cos(turn[i])) * wide[i];
          const [a, b] = [mix(line[i].x - reach, x - half, near), mix(line[i].x + reach, x + half, far)];
          const hold = GAP * near;
          const over = 1 - ease((near - 0.35) / 0.35);
          stroke(a + hold, b - hold, y, 0.85 * over);
          stroke(a, a + hold, y, 0.85);
          stroke(b - hold, b, y, 0.85);
          nodes.push({ x: a, y, near: 0.6, size: big, bright: 1 }, { x: b, y, near: 0.6, size: big, bright: 1 });
          // Its place in the strand stays empty.
          for (const way of [1, -1])
            nodes.push({ x: line[i].x + way * reach, y, near: 0, size: big * 0.7 * near, bright: 0, hollow: true });
          continue;
        }
        least = Math.min(least, open[i]);
        const reach = Math.cos(turn[i]) * wide[i];
        const part = Math.abs(reach) / half;
        const done = open[i] > 0.999;
        row.style.transform = done ? '' : `scaleX(${part.toFixed(4)})`;
        row.style.opacity = done ? '' : ease((part - 0.35) / 0.45).toFixed(3);
        if (label === undefined || !seen(y)) continue;
        const hold = Math.sign(reach) * GAP * open[i];
        stroke(x - reach + hold, x + reach - hold, y, 0.85 * (1 - ease((open[i] - 0.35) / 0.35)));
        stroke(x - reach, x - reach + hold, y, 0.85);
        stroke(x + reach - hold, x + reach, y, 0.85);
        const near = Math.sin(turn[i]);
        nodes.push(
          { x: x + reach, y, near, size: big, bright: 1 },
          { x: x - reach, y, near: -near, size: big, bright: 1 }
        );
        if (x - half > 78) name(label, x - wide[i] - 16, y, open[i]);
      }
      if (side) el.style.setProperty('--ps-cut', `${((1 - mix(landed, 1, least)) * 100).toFixed(1)}%`);
      else el.style.setProperty('--oa-panel', ease((least - 0.8) / 0.2).toFixed(3));
    }

    nodes.sort((a, b) => a.near - b.near);
    for (const { x, y, near, size, bright, hollow } of nodes) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.5, size * (1 + near * 0.4)), 0, 7);
      ctx.fillStyle = hollow
        ? blend(PAGE, TEAL, 0)
        : blend(PAGE, TEAL, bright ? 0.75 + near * 0.25 : 0.3 + 0.5 * ((near + 1) / 2) ** 2);
      ctx.fill();
      ctx.strokeStyle = teal(hollow ? 0.5 : 0.5 + 0.35 * near);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  strands.set(root, {
    nearest(y) {
      const i = line.findIndex((point, k) => k > straight && point.y >= y);
      return Math.floor(line[i < 0 ? straight : i].along / (RUNG / TURN)) + 1;
    },
    rung(number) {
      const i = Math.max(
        1,
        line.findIndex(({ along }) => along >= number * (RUNG / TURN))
      );
      const { x, y } = line[i];
      const angle = turned[i] ?? 0;
      return { x, y, reach: Math.cos(angle) * line[i].wide, near: Math.sin(angle) };
    },
    give(next) {
      if (next.size === 0 && gone.size === 0) return;
      gone = next;
      ask();
    },
  });

  /** The point of the strand at a height. A strand that weaves is at one height more than once. */
  function nearest(y: number, x: number) {
    let best = 0;
    let least = Infinity;
    for (let i = swivel; i < line.length; i++) {
      const far = Math.abs(line[i].y - y) * 4 + (side ? 0 : Math.abs(line[i].x - x));
      if (far < least) [least, best] = [far, i];
    }
    return best;
  }

  function tick(now: number) {
    frame = 0;
    const goal = scrollY - origin;
    const was = at;
    at = Number.isNaN(at) || calm.matches || Math.abs(goal - at) > height * 2 ? goal : mix(at, goal, 0.22);
    if (Math.abs(goal - at) < 0.4) at = goal;
    const free = goal < heroEnd && !calm.matches;
    // It turns by itself in the hero, as it does today, and with the page everywhere.
    if (free) spin += Math.min(now - before, 50) * 0.00003;
    if (!calm.matches && !Number.isNaN(was)) spin += (at - was) * 0.0004;
    before = now;
    draw();
    if (at !== goal || free) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  const listening = new AbortController();
  const { signal } = listening;
  const again = () => {
    measure();
    ask();
  };
  addEventListener('scroll', ask, { passive: true, signal });
  calm.addEventListener('change', again, { signal });
  const sizes = new ResizeObserver(again);
  sizes.observe(root);
  signal.addEventListener('abort', () => {
    sizes.disconnect();
    cancelAnimationFrame(frame);
  });
  void document.fonts?.ready.then(() => !signal.aborted && again());
  // ClientRouter swaps the page without a reload.
  document.addEventListener('astro:before-swap', () => listening.abort(), { once: true, signal });
}
