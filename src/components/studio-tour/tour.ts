import { strandOf, type Rung } from '../page-strand/page-strand';
import { demo, RATE, SHELF } from './demo';

// The motion of StudioTour.astro. The window is open from the start, and the strand beside it fills it
// in: a rung leaves the strand, gets as long as the thing it becomes, and opens into its outline. Then
// the real thing stands there, and the drawing goes away.
//
// The window stays in place, and it is one picture from the first layer to the last, on every screen. The steps
// keep their columns: they get small and go up, to make room for the places, and then come down again into
// their cells. The places get small under them, where the films arrive. Only what is new comes from the strand:
// the steps, the places, and the cells around the steps. All of it follows the scroll, forwards and backwards.
//
// Only a very low window, such as a phone on its side, has no room for that. There the stops stand under each
// other, and a part opens when it comes up the screen.

const TEAL = '45,212,191';
const WARN = '251,191,36';
/** The covers on the shelf, as in studio-tour.css. */
const COVERS = ['#f2784b', '#b2386e', '#d98a2b', '#2f86ac', '#35895b', '#7a5cc2'];
/** The same as in studio-tour.css. */
const MOVES = '(prefers-reduced-motion: no-preference)';
const STAGE = `${MOVES} and (min-height: 620px), ${MOVES} and (max-width: 719px) and (min-height: 480px)`;
const CALM = '(prefers-reduced-motion: reduce)';

// The timetable, in screens scrolled since the window stuck.
const FILLS = -0.42;
const SPLIT = 0.98; // From Operational to Application.
const SHRINK = 2.85; // From Application to Technical.
const PLACES = SPLIT + 0.22;
const CELLS = SHRINK + 0.2;
const FLIGHT = 0.36;
/** Where each stop is whole. The menu goes there. */
const RESTS = [0.4, 2.05, 4.03];
/** How long the steps are on their way from one layer to the next. */
const MOVE = 0.34;
/** When each beat of the tour comes. The first refusal stays until somebody scrolls on. */
const BEAT_AT = [0.5, 1.8, 1.8, 1.8, 2.3, 2.3, 2.3, 3.59];

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Dot = [number, number];
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface Part {
  el: HTMLElement;
  form: HTMLElement;
  stop: number;
  order: number;
  hex: boolean;
  round: number;
  /** Its rung in the strand, and the one it goes back to. */
  rung: number;
  back: number;
  was: string;
}
/** What stands in two layers, and moves from the one to the other. */
interface Pair {
  from: HTMLElement;
  to: HTMLElement;
  /** How it gets there, or 0 if one of the two layers does not show it. It is measured when it starts. */
  way?: { x: number; y: number; w: number; h: number } | 0;
}
interface Move {
  large: Part;
  small: Part;
  pairs: Pair[];
}
/** A place that is large in one layer and small in the next. */
interface Place extends Move {
  button: HTMLElement;
}
/** A step, which goes from the desk to the row above the places, and from there into its cell. */
interface Step {
  up: Move;
  down: Move;
  cell: Part;
}

/** How far the corner of a cell is from its side, for each pixel of its height. */
const SLANT = 0.2887;
/** The upper half of an outline, from its left end to its right end, and how far along it each corner is. */
function upper(w: number, h: number, hex: boolean, round: number) {
  const [x, y] = [w / 2, h / 2];
  const r = Math.min(round, x, y);
  const turn = (cx: number, from: number): Dot[] =>
    [0, 1, 2, 3, 4].map((i) => {
      const angle = from + (i * Math.PI) / 8;
      return [cx + r * Math.cos(angle), -y + r + r * Math.sin(angle)];
    });
  const dots: Dot[] = hex
    ? [
        [-x, 0],
        [-x + SLANT * h, -y],
        [x - SLANT * h, -y],
        [x, 0],
      ]
    : [[-x, 0], ...turn(-x + r, Math.PI), ...turn(x - r, -Math.PI / 2), [x, 0]];
  let sum = 0;
  const far = dots.map((dot, i) => (sum += i ? Math.hypot(dot[0] - dots[i - 1][0], dot[1] - dots[i - 1][1]) : 0));
  return dots.map(([dx, dy], i) => ({ x: dx, y: dy, along: far[i] / sum }));
}

export function mount(root: HTMLElement) {
  const one = <T extends HTMLElement>(query: string, from: HTMLElement = root) => from.querySelector<T>(query)!;
  const track = one('[data-track]');
  const canvas = one<HTMLCanvasElement>('[data-forms]');
  const ctx = canvas.getContext('2d')!;
  const page = root.closest<HTMLElement>('[data-page-strand]')!;
  const strand = strandOf(page);
  const stops = [...root.querySelectorAll<HTMLElement>('[data-stop]')];
  const views = stops.map((stop) => one('[data-view]', stop));
  const words = stops.map((stop) => one('[data-words]', stop));
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.st-side a')];
  const wide = matchMedia(STAGE);
  const calm = matchMedia(CALM);

  const parts: Part[] = stops.flatMap((stop, at) =>
    [...stop.querySelectorAll<HTMLElement>('[data-part]')].map((el, order) => {
      const form = el.dataset.form === undefined ? one('[data-form], [data-object]', el) : el;
      return {
        el,
        form,
        stop: at,
        order,
        hex: form.dataset.form === 'hex',
        round: 11,
        rung: 0,
        back: 0,
        was: '',
      };
    })
  );
  const works = parts.filter(({ stop }) => stop === 0);
  const strip = one('[data-strip]');
  const pill = one('[data-step="play"] .st-pic b', strip);
  /** The same step in the next layer. It is no part of its own, and comes and goes with the others. */
  const copy = (el: HTMLElement): Part => ({ ...parts[0], el, form: el, was: '' });
  const pairs = (from: HTMLElement, to: HTMLElement): Pair[] =>
    ['.st-pic', 'strong'].map((query) => ({ from: one(query, from), to: one(query, to) }));
  const steps: Step[] = works
    .filter(({ el }) => el.dataset.step)
    .map((large) => {
      const chip = copy(one(`[data-step="${large.el.dataset.step}"]`, strip));
      const last = copy(one(`[data-inner][data-step="${large.el.dataset.step}"]`));
      return {
        up: { large, small: chip, pairs: pairs(large.el, chip.el) },
        down: { large: chip, small: last, pairs: pairs(chip.el, last.el) },
        cell: parts.find(({ hex, el }) => hex && el.parentElement!.contains(last.el))!,
      };
    });
  /** The DNA in words goes back when the places come. */
  const code = works.find(({ el }) => !el.dataset.step)!;
  const cells = parts.filter(({ stop, el }) => stop === 2 && el.dataset.end === undefined);
  const places: Place[] = parts
    .filter(({ stop }) => stop === 1)
    .map((large) => {
      const small = parts.find(({ el }) => el.dataset.end === large.el.dataset.place)!;
      return {
        large,
        small,
        pairs: [{ from: one('[data-object]', large.el), to: one('[data-object]', small.el) }],
        button: one('[data-do]', large.el),
      };
    });

  const moves: Move[] = [...places, ...steps.flatMap(({ up, down }) => [up, down])];

  let staged = false;
  let [width, height, tall] = [0, 0, 0];
  let fills = FILLS; // When the first step comes. It is later on a page that starts with the window in sight.
  let p = NaN; // How far the tour is, in screens. It follows the scroll closely.
  let active = 0;
  let before = 0;
  let frame = 0;
  let inked = false;
  let runs = false; // With the stops under each other: if the cells have started.
  let said: number[] = []; // How much of each stop's words can be seen.
  const gone = new Map<number, number>();
  const give = (rung: number, away: number) => gone.set(rung, Math.max(gone.get(rung) ?? 0, clamp(away)));

  /** Where things are in this frame. All of it is read before anything is written, so that the browser lays the
      page out once, and not once for each part. */
  const seen = new Map<Element, DOMRect>();
  const boxOf = (el: Element) => {
    let box = seen.get(el);
    if (!box) seen.set(el, (box = el.getBoundingClientRect()));
    return box;
  };
  function look() {
    seen.clear();
    for (const el of [track, page, canvas, pill, ...views]) boxOf(el);
    for (const { form } of parts) boxOf(form);
    for (const { button } of places) boxOf(button);
    if (!staged) return;
    for (const { up } of steps) boxOf(up.small.el);
    for (const { pairs } of moves)
      for (const { from, to, way } of pairs) if (way === undefined) [from, to].forEach(boxOf);
  }

  const show = demo(root, () => ask());

  function measure() {
    staged = wide.matches;
    root.classList.toggle('is-staged', staged);
    canvas.style.height = '';
    // The height that CSS gives the scene does not change when the address bar of a phone goes away.
    [width, height] = [track.clientWidth, staged ? canvas.offsetHeight : innerHeight];
    tall = staged ? height : Math.min(Math.round(height * 1.25), track.offsetHeight);
    const dpr = Math.min(devicePixelRatio || 1, width < 900 ? 2 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(tall * dpr);
    if (!staged) canvas.style.height = `${tall}px`;
    canvas.style.transform = '';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inked = false;
    // Which rung becomes which part.
    const above = page.getBoundingClientRect().top;
    const top = track.getBoundingClientRect().top - above;
    fills = Math.max(FILLS, -(top + above + scrollY) / height + 0.1);
    const nearest = (y: number) => strand?.nearest(y) ?? 0;
    for (const part of parts) {
      const box = part.form.getBoundingClientRect();
      part.round = parseFloat(getComputedStyle(part.form.querySelector('.dv-screen') ?? part.form).borderTopLeftRadius);
      const beside = (when: number) => nearest(top + (when + 0.28 + part.order * 0.055) * height);
      const from = [fills + part.order * 0.055, PLACES + part.order * 0.04, CELLS + part.order * 0.035][part.stop];
      part.rung = staged ? beside(from) : nearest(box.top - above + Math.min(box.height / 2, 90));
      part.back = beside(SPLIT + 0.2);
    }
    p = NaN;
  }

  const fade = (part: Part, value: number) => {
    const next = value >= 1 ? '' : value.toFixed(3);
    if (next === part.was) return;
    part.el.style.opacity = part.was = next;
  };

  /** Draws a rung on its way to being a part: `open` is 0 for a rung, and 1 for the whole outline. */
  function ink(at: Rung, box: Box, part: Part, open: number, alpha: number) {
    if (alpha <= 0.01) return;
    const dots = upper(box.width, box.height, part.hex, part.round);
    // Each corner starts on the rung, as far along it as it is along the outline.
    const xs = dots.map(({ x, along }) => at.x + mix((2 * along - 1) * at.reach, x, open));
    ctx.beginPath();
    dots.forEach(({ y }, i) => ctx.lineTo(xs[i], at.y + y * open));
    for (let i = dots.length - 1; i >= 0; i--) ctx.lineTo(xs[i], at.y - dots[i].y * open);
    ctx.closePath();
    // A cell opens around steps that are there already.
    if (!part.hex) {
      ctx.fillStyle = `rgba(10,16,20,${(0.92 * open * alpha).toFixed(3)})`;
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(${TEAL},${(mix(0.95, 0.75, open) * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    const end = mix(Math.abs(at.reach), box.width / 2, open);
    for (const way of [1, -1]) {
      ctx.beginPath();
      ctx.arc(at.x + way * end, at.y, Math.max(0, 4.6 * (1 + 0.3 * way * at.near) * alpha), 0, 7);
      ctx.fillStyle = `rgba(${TEAL},${alpha.toFixed(3)})`;
      ctx.fill();
    }
    inked = true;
  }

  const blend = (a: Rung, b: Rung, t: number): Rung => ({
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    reach: mix(a.reach, b.reach, t),
    near: mix(a.near, b.near, t),
  });
  /** A thing that is as flat as a rung can be. */
  const flat = (box: Box): Rung => ({
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    reach: box.width / 2,
    near: 0,
  });

  /** A rung of the strand, on the screen. */
  function source(rung: number, left: number, above: number): Rung {
    const at = strand?.rung(rung) ?? { x: width + 40, y: 0, reach: 20, near: 0 };
    return { ...at, x: at.x - left, y: at.y + above };
  }

  /** Draws a part between where it comes from and where it stands. */
  function fly(part: Part, from: Rung, t: number, alpha = 1) {
    const box = boxOf(part.form);
    if (box.width === 0) return;
    const over = ease((t - 0.74) / 0.26);
    fade(part, over);
    ink(blend(from, flat(box), ease(t / 0.62)), box, part, ease((t - 0.34) / 0.46), alpha * (1 - over));
  }

  /** The button of the step goes to every place, and the step keeps its own. */
  function press(to: DOMRect, t: number) {
    if (t <= 0 || t >= 1) return;
    const [from, far] = [boxOf(pill), ease(t / 0.8)];
    const [w, h] = [mix(from.width, to.width, far), mix(from.height, to.height, far)];
    const [x, y] = [from, to].map(({ left, width }) => left + width / 2);
    const [above, under] = [from, to].map(({ top, height }) => top + height / 2);
    button('Play', mix(x, y, far), mix(above, under, far), w, h, Math.min(1, t * 9) * (1 - ease((t - 0.8) / 0.2)));
  }
  /** The frame of a step on its way to being the frame of a smaller one. */
  function edge(a: Box, b: Box, t: number) {
    if (t <= 0 || t >= 1) return;
    const m = ease(t);
    ctx.beginPath();
    ctx.roundRect(
      mix(a.left, b.left, m),
      mix(a.top, b.top, m),
      mix(a.width, b.width, m),
      mix(a.height, b.height, m),
      11
    );
    ctx.strokeStyle = `rgba(${TEAL},${(0.6 * Math.min(1, t * 7, (1 - t) * 7)).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    inked = true;
  }
  function button(text: string, x: number, y: number, w: number, h: number, alpha = 1, color = TEAL) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fillStyle = `rgb(${color})`;
    ctx.fill();
    ctx.font = `700 ${(h * 0.52).toFixed(1)}px "Inter Variable", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#042f2a';
    ctx.fillText(text, x, y + 1);
    ctx.globalAlpha = 1;
    inked = true;
  }

  /** Moves something from where it is large to where it is small. */
  function carry({ large, small, pairs }: Move, t: number) {
    if (t <= 0 || t >= 1) {
      for (const pair of pairs) {
        if (pair.way === undefined) continue;
        pair.from.style.transform = pair.from.style.opacity = '';
        pair.to.style.opacity = '';
        large.el.style.removeProperty('--st-fore');
        pair.way = undefined;
        seen.delete(pair.from);
      }
      if (t <= 0) return fade(small, 0);
      fade(large, 0);
      return fade(small, 1);
    }
    const m = ease(t);
    for (const pair of pairs) {
      if (pair.way === undefined) {
        const [a, b] = [boxOf(pair.from), boxOf(pair.to)];
        // What only a screen reader gets is one pixel wide.
        pair.way =
          Math.min(a.width, b.width) > 1
            ? { x: b.left - a.left, y: b.top - a.top, w: b.width / a.width, h: b.height / a.height }
            : 0;
      }
      if (!pair.way) {
        pair.from.style.opacity = (1 - ease(t / 0.35)).toFixed(3);
        continue;
      }
      const { x, y, w, h } = pair.way;
      pair.from.style.transform = `translate(${(x * m).toFixed(2)}px,${(y * m).toFixed(2)}px) scale(${mix(1, w, m).toFixed(4)},${mix(1, h, m).toFixed(4)})`;
      pair.to.style.opacity = ease((t - 0.82) / 0.1).toFixed(3);
    }
    large.el.style.setProperty('--st-fore', (1 - ease(t / 0.35)).toFixed(3));
    fade(large, 1 - ease((t - 0.9) / 0.1));
    fade(small, ease((t - 0.55) / 0.35));
  }

  function stage(above: number, left: number) {
    const lit = (from: number) => ease((p - from) / 0.13);
    const shown = [1 - lit(SPLIT + 0.1), lit(SPLIT + 0.25) - lit(SHRINK + 0.1), lit(SHRINK + 0.25)];
    words.forEach((el, i) => {
      if (said[i] === shown[i]) return;
      said[i] = shown[i];
      el.style.opacity = shown[i].toFixed(3);
      el.style.transform = shown[i] === 1 ? '' : `translateY(${((1 - shown[i]) * 14).toFixed(1)}px)`;
    });
    at(p < SPLIT + 0.24 ? 0 : p < SHRINK + 0.24 ? 1 : 2);
    const open = [p < SPLIT + 0.46, p > SPLIT + 0.1 && p < SHRINK + 0.8, p > SHRINK];
    views.forEach((view, i) => {
      if (view.hasAttribute('data-on') !== open[i]) view.toggleAttribute('data-on', open[i]);
      if (view.inert !== (i !== active)) view.inert = i !== active;
    });

    // Everything new comes out of the strand.
    const comes = (part: Part, from: number) => {
      const t = clamp((p - from) / FLIGHT);
      if (t > 0) give(part.rung, t * 3);
      if (t <= 0) fade(part, 0);
      else if (t < 1) fly(part, source(part.rung, left, above), t);
      else fade(part, 1);
    };
    // The steps make room for the places, and come down again to their cells.
    if (strip.hasAttribute('data-on') !== (p > SPLIT && p < SHRINK + 0.8)) strip.toggleAttribute('data-on');
    steps.forEach(({ up, down }, order) => {
      const [first, then] = [SPLIT, SHRINK].map((from) => clamp((p - from - order * 0.02) / MOVE));
      if (first <= 0) comes(up.large, fills + up.large.order * 0.055);
      else give(up.large.rung, 1);
      if (then <= 0 || up.pairs[0].way !== undefined) carry(up, first);
      carry(down, then);
      edge(boxOf(up.large.form), boxOf(up.small.el), first);
    });
    // The DNA in words goes back into the strand, and its place there is free until then.
    const goes = clamp((p - SPLIT) / 0.3);
    if (goes <= 0) comes(code, fills + code.order * 0.055);
    else {
      give(code.rung, 1);
      if (open[0]) fly(code, source(code.back, left, above), 1 - goes);
    }
    if (open[0]) give(code.back, 1 - ease((goes - 0.75) / 0.25));

    // The places come, and each gets its button from the step. Later they get small, where the films arrive.
    places.forEach((place, order) => {
      const small = clamp((p - SHRINK - order * 0.03) / 0.5);
      if (small <= 0) comes(place.large, PLACES + order * 0.04);
      else give(place.large.rung, 1);
      carry(place, small);
      press(boxOf(place.button), clamp((p - SPLIT - 0.35 - order * 0.04) / 0.3));
    });
    // The cells open around the steps.
    for (const part of cells) comes(part, CELLS + part.order * 0.04);
  }

  /** Which stop the menu shows. */
  function at(stop: number) {
    if (stop === active) return;
    active = stop;
    root.dataset.at = String(stop);
    links.forEach((link, i) =>
      i === stop ? link.setAttribute('aria-current', 'step') : link.removeAttribute('aria-current')
    );
  }

  /** The stops under each other: a part opens when it comes up the screen. */
  function flow(above: number, left: number) {
    // The players open together, so that somebody sees the cells above them and all that goes between the two.
    const { top: row, height: high } = boxOf(places[0].small.form);
    for (const part of parts) {
      const box = boxOf(part.form);
      const last = part.stop === 2 && part.order >= places[0].small.order;
      const y = last ? row + high / 2 : box.top + Math.min(box.height / 2, 90) + (part.order % 3) * 14;
      const t = clamp((0.98 * height - y) / (0.21 * height));
      if (t > 0 && t < 1) fly(part, source(part.rung, left, above), t);
      else fade(part, t);
      if (t > 0 && y > -height) give(part.rung, t * 3);
    }
    // The steps are in their cells, and come with them.
    for (const { down, cell } of steps) fade(down.small, Number(cell.was || 1));
  }

  /** Which beats are over, from how far each stop has come up. */
  function beats() {
    if (staged) return BEAT_AT.filter((when) => p >= when).length;
    const up = (view: HTMLElement) => {
      const box = boxOf(view);
      return (0.72 * height - box.top) / box.height;
    };
    const [first, second] = views.map(up);
    // The cells start when the players stand under them, and go on until those are far down again.
    const { top: row, height: high } = boxOf(places[0].small.form);
    runs = row + high / 2 <= 0.76 * height || (runs && row < 0.9 * height);
    if (runs) return 8;
    return second > 0.8 ? 7 : second > 0.42 ? 4 : Number(first > 0.8);
  }

  /** What goes between the cells and the players: the films to pick from, each press, and each film. */
  function run({ shelf, trips, films }: ReturnType<typeof show.work>, now: number) {
    const box = (mark: string, id: string) => boxOf(one(`[data-${mark}="${id}"] [data-form]`));
    const [titles, checks, video] = ['titles', 'play', 'video'].map((id) => box('cell', id));
    const ends = [...places].map(({ small }) => small.el.dataset.end!);
    const calmly = calm.matches;
    /** The way for the presses: under the cells, and over the players. */
    const bus = mix(checks.bottom, box('end', ends[0]).top, 0.3);
    /** In the cell for Play the first of the two steps is the PIN. */
    const door = checks.left + checks.width * (show.pin() ? 0.25 : 0.75);

    /** The way from a player to a cell. */
    const line = (place: string, cell: DOMRect): Dot[] => {
      const end = box('end', place);
      const [x, to] = [end.left + end.width * 0.28, cell === checks ? door : cell.left + cell.width / 2];
      return [
        [x, end.top],
        [x, bus],
        [to, bus],
        [to, cell.bottom],
      ];
    };
    const trace = (dots: Dot[]) => {
      ctx.moveTo(...dots[0]);
      for (let i = 1; i < dots.length - 1; i++) {
        const [a, b, c] = [dots[i - 1], dots[i], dots[i + 1]];
        const short = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]));
        ctx.arcTo(...b, ...c, Math.min(9, short / 2));
      }
      ctx.lineTo(...dots.at(-1)!);
    };
    const along = (dots: Dot[], t: number): Dot => {
      const far = dots.slice(1).map((dot, i) => Math.hypot(dot[0] - dots[i][0], dot[1] - dots[i][1]));
      let left = clamp(t) * far.reduce((sum, length) => sum + length, 0);
      const i = far.findIndex((length, at) => left <= length || at === far.length - 1 || ((left -= length), false));
      const part = far[i] ? left / far[i] : 0;
      return [mix(dots[i][0], dots[i + 1][0], part), mix(dots[i][1], dots[i + 1][1], part)];
    };
    const stroke = (color: string, size: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.stroke();
    };
    const dot = ([x, y]: Dot, size: number, color: string) => {
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 7);
      ctx.fillStyle = color;
      ctx.fill();
    };
    inked = true;

    // Everything goes behind the players and the cells that stand in its way.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, -height, width, height * 3);
    for (const { el, form, hex } of parts) {
      if (el.dataset.end === undefined && !hex) continue;
      const { left, top, width: w, height: h } = boxOf(form);
      if (!hex) ctx.rect(left, top, w, h);
      else {
        const [right, bottom, slant] = [left + w, top + h, SLANT * h];
        ctx.moveTo(left, top + h / 2);
        ctx.lineTo(left + slant, top);
        ctx.lineTo(right - slant, top);
        ctx.lineTo(right, top + h / 2);
        ctx.lineTo(right - slant, bottom);
        ctx.lineTo(left + slant, bottom);
        ctx.closePath();
      }
    }
    ctx.clip('evenodd');

    ctx.beginPath();
    trace(line(ends[0], titles));
    for (const place of ends) trace(line(place, checks));
    stroke(`rgba(${TEAL},0.2)`, 1.2);

    for (const [place, since] of films) {
      const end = box('end', place);
      const grown = calmly ? 1 : clamp((now - since) / 700);
      const a: Dot = [video.left + video.width / 2, video.bottom - 4];
      const b: Dot = [end.left + end.width * 0.62, end.top];
      const far = (b[1] - a[1]) * 0.6;
      const c: Dot = [a[0], a[1] + far];
      const d: Dot = [b[0], b[1] - far];
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.bezierCurveTo(...c, ...d, ...b);
      stroke(`rgba(${TEAL},${(0.36 * grown).toFixed(3)})`, 2 + RATE[place] / 10);
      const many = 3 + Math.round(RATE[place] / 5);
      const run = (now - since) / 1900;
      for (let k = 0; k < many; k++) {
        // The first ones set out from the cell when the film starts.
        if (!calmly && run < k / many) continue;
        const t = calmly ? (k + 0.5) / many : (run - k / many) % 1;
        dot(
          [0, 1].map(
            (i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * c[i] + 3 * (1 - t) * t ** 2 * d[i] + t ** 3 * b[i]
          ) as Dot,
          2.4,
          'rgb(190,255,244)'
        );
      }
    }
    if (shelf) {
      ends.forEach((place, i) => {
        const way = line(place, titles).reverse();
        for (const k of [0, 1, 2]) {
          const t = ((now - shelf) / SHELF - i * 0.05 - k * 0.07) / 0.66;
          if (t <= 0 || t >= 1) continue;
          const [x, y] = along(way, ease(t));
          ctx.fillStyle = COVERS[(i * 2 + k) % COVERS.length];
          ctx.beginPath();
          ctx.roundRect(x - 6, y - 8.5, 12, 17, 2.5);
          ctx.fill();
        }
      });
    }
    ctx.restore();

    for (const { place, leg, since, lasts } of trips) {
      const t = clamp((now - since) / lasts);
      const way = line(place, checks);
      if (leg === 'send') {
        // Play says yes to Video.
        const at: Dot = [mix(checks.right, video.left, ease(t)), video.top + video.height / 2];
        dot(at, 9, `rgba(${TEAL},0.25)`);
        dot(at, 5, `rgb(${TEAL})`);
        continue;
      }
      if (leg !== 'check') {
        ctx.beginPath();
        trace(way);
        stroke(`rgba(${leg === 'back' ? WARN : TEAL},${(0.75 * Math.min(1, (1 - t) * 4)).toFixed(3)})`, 2);
      }
      const at = along(way, leg === 'ask' ? ease(t) : leg === 'back' ? 1 - ease(t) : 1);
      const alpha = leg === 'check' ? 1 - ease(t / 0.3) : Math.min(1, t * 8);
      if (leg === 'back') button('No', ...at, 34, 20, alpha, WARN);
      else button('Play', ...at, 44, 20, alpha);
    }
  }

  function tick(now: number) {
    frame = 0;
    const passed = Math.min(now - before, 50);
    before = now;
    look();
    const [box, base] = [boxOf(track), boxOf(page)];
    const goal = -box.top / height;
    p = Number.isNaN(p) || Math.abs(goal - p) > 1.5 ? goal : mix(p, goal, 1 - 0.8 ** (passed / 16.7));
    if (Math.abs(goal - p) < 0.0006) p = goal;
    const near = box.top < height * 1.3 && box.bottom > -height * 0.3;

    if (inked) ctx.clearRect(0, 0, width, tall);
    inked = false;
    gone.clear();
    let top = 0;
    if (!staged) {
      top = Math.round(Math.min(Math.max(-box.top - (tall - height) / 2, 0), track.offsetHeight - tall));
      canvas.style.transform = `translateY(${top}px)`;
    }
    ctx.save();
    ctx.translate(-box.left, -(staged ? boxOf(canvas).top : box.top + top));

    const moves = p !== goal;
    // The menu says which stop is under the settings.
    if (!staged) at(Math.max(0, views.filter((view) => boxOf(view).top < height * 0.5).length - 1));
    if (!calm.matches) {
      if (near) show.play(beats());
      if (staged) stage(base.top, base.left);
      else flow(base.top, base.left);
      strand?.give(new Map(gone));
      if (near && works.every(({ was }) => was === '')) show.walk();
    }
    // It all runs when the cells and the players stand.
    const there =
      near &&
      (!staged || active === 2) &&
      parts.every(({ stop, form, el, was }) => stop !== 2 || !(form.dataset.form === 'hex' || el.dataset.end) || !was);
    const work = there ? show.work() : undefined;
    if (work) run(work, now);
    const busy = work && (work.films.length > 0 || work.trips.length > 0 || work.shelf > 0);
    ctx.restore();
    if (moves || (busy && !calm.matches)) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  const listening = new AbortController();
  const { signal } = listening;
  const again = () => {
    for (const move of moves) carry(move, 0);
    for (const part of [...parts, ...moves.map(({ small }) => small)]) fade(part, 1);
    for (const el of words) el.style.cssText = '';
    said = [];
    for (const view of views) {
      view.inert = false;
      view.toggleAttribute('data-on', true);
    }
    if (calm.matches) show.still();
    measure();
    ask();
  };

  // A link of the menu goes to where its stop is whole.
  root.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('.st-side a');
      if (!link || !staged) return;
      event.preventDefault();
      const y = track.getBoundingClientRect().top + scrollY + RESTS[links.indexOf(link)] * height;
      scrollTo({ top: y, behavior: 'smooth' });
    },
    { signal }
  );
  addEventListener('scroll', ask, { passive: true, signal });
  wide.addEventListener('change', again, { signal });
  calm.addEventListener('change', again, { signal });
  let size = '';
  const sizes = new ResizeObserver(() => {
    // The address bar of a phone comes and goes, and that is no new size.
    const now = `${track.clientWidth} ${track.offsetHeight}`;
    if (now === size) return;
    size = now;
    again();
  });
  sizes.observe(track);
  signal.addEventListener('abort', () => {
    sizes.disconnect();
    cancelAnimationFrame(frame);
    show.stop();
  });
  // ClientRouter swaps the page without a reload.
  document.addEventListener('astro:before-swap', () => listening.abort(), { once: true, signal });
  root.dataset.on = '';
  show.play(0, true);
  again();
}
