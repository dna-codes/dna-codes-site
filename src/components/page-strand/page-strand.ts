// Draws the strand of PageStrand.astro.
//
// Its middle is a line on the page, made of points a few pixels apart. The canvas is a little taller
// than the screen and scrolls with the page, so the strand never lags behind the content.

const TEAL = [45, 212, 191];
const PAGE = [10, 15, 30];
const STEP = 6; // From one point of the line to the next.
const GAP = 11; // From the last card to its rails.
const REACH = 72; // How far past that card the rails come together again.
const THIN = 34; // These three are for a strand of this half width, and grow and shrink with it.
const TURN = 230;
const RUNG = 23;
const EACH = RUNG / TURN;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join()})`;
const teal = (alpha: number) => `rgb(${TEAL.join()},${alpha.toFixed(3)})`;

interface Stop {
  x: number;
  y: number;
  to: 'down' | 'right';
  wide: number;
}
/** A point on the middle of the strand. `along` counts in turns, so a thin strand has more of them. */
interface Point {
  x: number;
  y: number;
  nx: number;
  ny: number;
  wide: number;
  along: number;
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
  const canvas = root.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const one = (mark: string) => root.querySelector<HTMLElement>(`[data-strand-${mark}]`)!;

  let line: Point[] = [];
  /** The card that it opens around, as points of the line, and the turn at which it lies flat there, in half turns. */
  const card = { half: 0, top: 0, bottom: 0, first: 0, start: 0, end: 0, flat: NaN };
  let gone = new Map<number, number>(); // The rungs that a section has, by their number.
  let turned = new Float32Array(0);
  let straight = 0; // Where the strand begins to go straight down.
  let heroEnd = 0;
  let [width, height, tall] = [0, 0, 0];
  let whole = 0; // How tall the strand's page is.
  let origin = 0; // Where the strand's page starts in the document.
  let at = NaN; // How far the page is scrolled. It follows closely, so a wheel does not jerk the strand.
  let spin = 0;
  let before = 0;
  let frame = 0;

  function measure() {
    const base = root.getBoundingClientRect();
    origin = base.top + scrollY;
    [width, height, whole] = [base.width, innerHeight, base.height];
    const boxOf = (el: HTMLElement) => {
      const { left, top, width: w, height: h } = el.getBoundingClientRect();
      return { x: left - base.left + w / 2, top: top - base.top, bottom: top - base.top + h, width: w, height: h };
    };
    const small = width < 900;
    const thin = small ? 11 : 28;
    const hero = boxOf(one('hero'));
    const by = boxOf(one('by').querySelector<HTMLElement>('.rounded-2xl')!);
    const end = boxOf(one('end').querySelector<HTMLElement>('.shadow-xl')!);
    heroEnd = hero.bottom;

    const heroY = hero.top + hero.height * (small ? 0.3 : 0.36);
    const heroWide = small ? 52 : 110;
    const aside = width - (small ? 18 : width < 1280 ? 46 : (width - 1152) / 4 + 4);
    line = trace([
      { x: -80, y: heroY, to: 'right', wide: heroWide },
      { x: width * (small ? 0.94 : 0.58), y: heroY, to: 'right', wide: heroWide * 0.85 },
      // On a phone there is no room beside the words, so it goes off the screen and comes back under them.
      ...(small ? [{ x: width + 34, y: heroY + 150, to: 'down' as const, wide: thin * 2 }] : []),
      { x: aside, y: hero.bottom + (small ? 40 : 60), to: 'down', wide: thin },
      { x: aside, y: by.bottom + 10, to: 'down', wide: thin },
      { x: end.x, y: end.top - REACH * 0.8, to: 'down', wide: thin },
      { x: end.x, y: end.bottom + REACH, to: 'down', wide: thin },
    ]);
    const next = (y: number, after: number) => line.findIndex((point, i) => i > after && point.y >= y);
    straight = next(hero.bottom + 60, 0);
    Object.assign(card, { half: end.width / 2 + GAP, top: end.top, bottom: end.bottom, flat: NaN });
    card.first = next(end.top - REACH, straight);
    card.start = next(end.top, card.first);
    card.end = next(end.bottom, card.start);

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
    const ahead = { down: [0, 1], right: [1, 0] };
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

  /** How far a height on the page has come up the screen: 0 at the bottom of it, 1 where the card is open. */
  const risen = (y: number) => (calm.matches ? 1 : ease((0.95 * height - (y - at)) / (0.4 * height)));

  function draw() {
    // The canvas goes with the page, and has some room above and below the screen.
    const from = Math.round(Math.min(Math.max(scrollY - origin - (tall - height) / 2, -80), whole - tall));
    canvas.style.transform = `translateY(${from}px)`;
    ctx.clearRect(0, 0, width, tall);
    ctx.save();
    ctx.translate(0, -from);
    const seen = (y: number, more = 0) => y > from - 40 - more && y < from + tall + 40 + more;

    // --- How open and how turned it is at each point ---
    const open = new Float32Array(line.length);
    const turn = Float32Array.from(line, ({ along }) => (along + spin) * 2 * Math.PI);
    const wide = Float32Array.from(line, (point) => point.wide);
    for (let i = card.first; i < line.length && line[i].y <= card.bottom + REACH; i++) {
      const past = Math.max(card.top - line[i].y, line[i].y - card.bottom, 0);
      open[i] = (1 - ease(past / REACH)) * risen(line[i].y);
      wide[i] = mix(line[i].wide, card.half, open[i]);
    }
    // It turns freely, and is flat at the card. The few turns between the two are spread over all of its way there.
    const free = turn[card.start];
    if (Number.isNaN(card.flat) || at < heroEnd) card.flat = Math.round(free / Math.PI);
    const off = (card.flat - (1 - risen(card.top))) * Math.PI - free;
    const long = line[card.start].along - line[straight].along;
    for (let i = straight; i <= card.start; i++) turn[i] += (off * (line[i].along - line[straight].along)) / long;
    for (let i = card.start + 1; i < line.length; i++)
      turn[i] = turn[i - 1] + (line[i].along - line[i - 1].along) * (1 - open[i]) * 2 * Math.PI;
    turned = turn;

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
    const nodes: { x: number; y: number; near: number; size: number; hollow?: boolean }[] = [];
    for (let i = 1; i <= last; i++) {
      const { x, y, nx, ny, wide: base, along } = line[i];
      if (Math.floor(along / EACH) === Math.floor(line[i - 1].along / EACH) || !seen(y, base)) continue;
      const left = gone.get(Math.floor(along / EACH)) ?? 0;
      const alpha = ease(1 - open[i] * 1.6) * fading(i) * (1 - ease(left * 4));
      // The place of a rung that is away stays empty.
      if (left > 0)
        for (const way of [1, -1])
          nodes.push({ x: x + way * Math.cos(turn[i]) * wide[i], y, near: 0, size: 3 * left, hollow: true });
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
        { x: x + nx * reach, y: y + ny * reach, near, size },
        { x: x - nx * reach, y: y - ny * reach, near: -near, size }
      );
    }
    nodes.sort((a, b) => a.near - b.near);
    for (const { x, y, near, size, hollow } of nodes) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.5, size * (1 + near * 0.4)), 0, 7);
      ctx.fillStyle = blend(PAGE, TEAL, hollow ? 0 : 0.3 + 0.5 * ((near + 1) / 2) ** 2);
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
      return Math.floor(line[i < 0 ? straight : i].along / EACH) + 1;
    },
    rung(number) {
      const i = Math.max(
        1,
        line.findIndex(({ along }) => along >= number * EACH)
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
