import { strandOf, type Rung } from '../page-strand/page-strand';
import { demo, RATE } from './demo';

// The motion of StudioTour.astro. A rung leaves the strand, gets as long as the thing it becomes, and
// opens into its outline. Then the real thing stands there, and the drawing goes away. Between two stops
// everything folds into rungs again, winds up as a strand in the middle, and opens as something else.
//
// With room, the three windows share one sticky stage and the scroll moves the tour. On a phone, or on a
// low screen, the windows stand under each other, and a part opens when it comes up the screen.

const TEAL = '45,212,191';
/** The same as in studio-tour.css. */
const STAGE = '(prefers-reduced-motion: no-preference) and (min-width: 900px) and (min-height: 620px)';
const CALM = '(prefers-reduced-motion: reduce)';

// The timetable of the stage, in screens scrolled since it stuck.
const COMES = [-0.34, 1.3, 2.96];
const APART = [0.055, 0.035, 0.024]; // From one part to the next.
const GOES = [1.0, 2.64];
const SWAP = [1.29, 2.94];
const FLIGHT = 0.36;
const BEAT_AT = [0.55, 1.88, 1.88, 1.88, 1.88, 1.88, 3.6];

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Dot = [number, number];
interface Part {
  el: HTMLElement;
  form: HTMLElement;
  stop: number;
  order: number;
  hex: boolean;
  /** Its rung in the strand. */
  rung: number;
  /** A step that comes and goes with a switch, and not with the scroll. */
  late: boolean;
  was: string;
}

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
        [-x / 2, -y],
        [x / 2, -y],
        [x, 0],
      ]
    : [[-x, 0], ...turn(-x + r, Math.PI), ...turn(x - r, -Math.PI / 2), [x, 0]];
  let sum = 0;
  const far = dots.map((dot, i) => (sum += i ? Math.hypot(dot[0] - dots[i - 1][0], dot[1] - dots[i - 1][1]) : 0));
  return dots.map(([dx, dy], i) => ({ x: dx, y: dy, along: far[i] / sum }));
}

export function mount(root: HTMLElement) {
  const track = root.querySelector<HTMLElement>('[data-track]')!;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-forms]')!;
  const ctx = canvas.getContext('2d')!;
  const page = root.closest<HTMLElement>('[data-page-strand]')!;
  const strand = strandOf(page);
  const stops = [...root.querySelectorAll<HTMLElement>('[data-stop]')];
  const windows = stops.map((stop) => stop.querySelector<HTMLElement>('[data-window]')!);
  const views = stops.map((stop) => stop.querySelector<HTMLElement>('.st-view')!);
  const words = stops.map((stop) => stop.querySelector<HTMLElement>('[data-words]')!);
  const wide = matchMedia(STAGE);
  const calm = matchMedia(CALM);

  const parts: Part[] = stops.flatMap((stop, at) =>
    [...stop.querySelectorAll<HTMLElement>('[data-part]')].map((el, order) => {
      const form = el.querySelector<HTMLElement>('[data-form]')!;
      return {
        el,
        form,
        stop: at,
        order,
        hex: form.dataset.form === 'hex',
        rung: 0,
        late: 'late' in el.dataset,
        was: '',
      };
    })
  );
  const frames: Part[] = windows.map((el, stop) => ({
    el,
    form: el,
    stop,
    order: 0,
    hex: false,
    rung: 0,
    late: false,
    was: '',
  }));

  const due = [...COMES];
  let staged = false;
  let [width, height, tall] = [0, 0, 0];
  let rests = 0; // Where the words stay, from the top of the screen.
  let start = -1; // Where the tour is when the page is at its top.
  let p = NaN; // How far the tour is, in screens. It follows the scroll closely.
  let active = 0;
  let pinned = 0; // How far the step with the switch is there.
  let flowing = 0;
  let before = 0;
  let frame = 0;
  let inked = false;
  const gone = new Map<number, number>();

  const show = demo(root, () => ask());

  function measure() {
    staged = wide.matches;
    root.classList.toggle('is-staged', staged);
    [width, height] = [track.clientWidth, innerHeight];
    tall = staged ? height : Math.min(Math.round(height * 1.25), track.offsetHeight);
    const dpr = Math.min(devicePixelRatio || 1, width < 900 ? 2 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(tall * dpr);
    canvas.style.height = staged ? '' : `${tall}px`;
    canvas.style.transform = '';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inked = false;
    // Which rung becomes which part.
    const above = page.getBoundingClientRect().top;
    const top = track.getBoundingClientRect().top - above;
    start = Math.max(-0.92, -(top + above + scrollY) / height - 0.05);
    rests = parseFloat(getComputedStyle(words[0]).top) || 0;
    due[0] = Math.max(COMES[0], start + 0.3);
    for (const part of [...frames, ...parts]) {
      const { top: y, height: h } = part.form.getBoundingClientRect();
      const starts = part.el === windows[part.stop] ? start : due[part.stop] + part.order * APART[part.stop];
      const at = staged ? top + (starts + 0.28 + part.order * 0.055) * height : y - above + Math.min(h / 2, 90);
      part.rung = strand?.nearest(at) ?? 0;
    }
    p = NaN;
  }

  const fade = (part: Part, value: number) => {
    const next = value >= 1 ? '' : value.toFixed(3);
    if (next === part.was) return;
    part.el.style.opacity = part.was = next;
  };

  /** Draws a rung on its way to being a part: `open` is 0 for a rung, and 1 for the whole outline. */
  function ink(at: Rung, box: DOMRect, part: Part, open: number, over: number) {
    const alpha = 1 - over;
    if (alpha <= 0.01) return;
    const big = part.el === windows[part.stop];
    const round = part.hex ? 0 : part.form.closest('.st-phone') ? 22 : 11;
    const dots = upper(box.width, box.height, part.hex, round);
    // Each corner starts on the rung, as far along it as it is along the outline.
    const xs = dots.map(({ x, along }) => at.x + mix((2 * along - 1) * at.reach, x, open));
    ctx.beginPath();
    dots.forEach(({ y }, i) => ctx.lineTo(xs[i], at.y + y * open));
    for (let i = dots.length - 1; i >= 0; i--) ctx.lineTo(xs[i], at.y - dots[i].y * open);
    ctx.closePath();
    ctx.fillStyle = `rgba(10,16,20,${(0.92 * open * alpha).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(${TEAL},${(mix(0.95, 0.75, open) * alpha).toFixed(3)})`;
    ctx.lineWidth = big ? 2 : 1.8;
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

  /** A rung of the strand, on the screen. */
  function source(part: Part, left: number, above: number): Rung {
    const at = strand?.rung(part.rung) ?? { x: width + 40, y: 0, reach: 20, near: 0 };
    return { ...at, x: at.x - left, y: at.y + above };
  }

  /** A place in the strand that everything winds up into between two stops. */
  function slot(order: number, many: number, view: DOMRect): Rung {
    const pitch = Math.min(38, view.height / (many + 2));
    const angle = p * 8 + order * 0.62;
    return {
      x: view.left + view.width / 2,
      y: view.top + view.height / 2 + (order - (many - 1) / 2) * pitch,
      reach: Math.cos(angle) * 96,
      near: Math.sin(angle),
    };
  }

  /** Draws a part between where it comes from and where it stands. */
  function fly(part: Part, from: Rung, t: number) {
    const box = part.form.getBoundingClientRect();
    if (box.width === 0) return;
    const home = { x: box.left + box.width / 2, y: box.top + box.height / 2, reach: box.width / 2, near: 0 };
    const at = blend(from, home, ease(t / 0.62));
    const open = ease((t - 0.5) / 0.4);
    const over = ease((t - 0.8) / 0.2);
    fade(part, over);
    ink(at, box, part, open, over);
  }

  function stage(top: number, above: number, left: number) {
    const at = p;
    const next = at < SWAP[0] ? 0 : at < SWAP[1] ? 1 : 2;
    if (next !== active) {
      const from = document.activeElement?.closest('.st-side a');
      active = next;
      stops.forEach((stop, i) => stop.toggleAttribute('data-on', i === active));
      // Somebody who follows the menu stays in the menu.
      if (from && root.contains(from))
        windows[active].querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    }
    words.forEach((el, i) => {
      const { top: y } = el.getBoundingClientRect();
      const off = y - rests;
      const leaves = i === 2 && top + track.offsetHeight < height + 1;
      el.style.opacity = leaves || (i === 0 && off > 0) ? '' : clamp(1 - Math.abs(off) / 80).toFixed(2);
    });

    // The window itself.
    const frameAt = (at - start) / 0.36;
    if (frameAt < 1 && active === 0) fly(frames[0], source(frames[0], left, above), clamp(frameAt));
    else for (const each of frames) fade(each, 1);
    if (frameAt > 0) gone.set(frames[0].rung, clamp(frameAt * 3));

    const here = parts.filter(({ stop, late }) => stop === active && !(late && pinned === 0));
    const earlier = parts.filter(({ stop, late }) => stop === active - 1 && !(late && pinned === 0)).length;
    const later = parts.filter(({ stop }) => stop === active + 1).length;
    const view = views[active].getBoundingClientRect();
    const coil: { rung: Rung; alpha: number }[] = [];
    here.forEach((part, order) => {
      const comes = part.late ? pinned : clamp((at - due[active] - part.order * APART[active]) / FLIGHT);
      const goes = active < 2 ? clamp((at - GOES[active] - order * 0.01) / 0.2) : 0;
      const wound = active > 0 && order < earlier;
      if (!wound && comes > 0) gone.set(part.rung, Math.max(gone.get(part.rung) ?? 0, clamp(comes * 3)));
      if (goes > 0) {
        const to = slot(order, Math.min(here.length, later), view);
        fly(part, to, 1 - goes);
        coil.push({ rung: to, alpha: ease((goes - 0.6) / 0.4) });
      } else if (comes < 1) {
        const from = wound ? slot(order, Math.min(here.length, earlier), view) : source(part, left, above);
        if (wound || comes > 0) fly(part, from, comes);
        else fade(part, 0);
        if (wound) coil.push({ rung: from, alpha: 1 - ease(comes / 0.3) });
      } else fade(part, 1);
    });
    rails(coil);
  }

  /** The two rails of the strand in the middle. */
  function rails(coil: { rung: Rung; alpha: number }[]) {
    for (let i = 1; i < coil.length; i++) {
      const [a, b] = [coil[i - 1], coil[i]];
      const alpha = Math.min(a.alpha, b.alpha);
      if (alpha < 0.02) continue;
      const [from, to] = [Math.atan2(a.rung.near, a.rung.reach / 96), Math.atan2(b.rung.near, b.rung.reach / 96)];
      const turn = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      for (const way of [1, -1]) {
        ctx.beginPath();
        for (let k = 0; k <= 8; k++)
          ctx.lineTo(a.rung.x + way * 96 * Math.cos(from + (turn * k) / 8), mix(a.rung.y, b.rung.y, k / 8));
        ctx.strokeStyle = `rgba(${TEAL},${(alpha * (0.5 + 0.25 * way * Math.sin(from))).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      inked = true;
    }
  }

  /** The windows under each other: a part opens when it comes up the screen. */
  function flow(above: number, left: number) {
    for (const part of [...frames, ...parts]) {
      const box = part.form.getBoundingClientRect();
      const whole = part.el === windows[part.stop];
      const y = whole ? box.top : box.top + Math.min(box.height / 2, 90) + (part.order % 3) * 14;
      const up = clamp(((whole ? 1.02 : 0.96) * height - y) / (0.27 * height));
      const t = part.late ? Math.min(up, pinned) : up;
      if (t > 0 && t < 1) fly(part, source(part, left, above), t);
      else fade(part, t);
      if (t > 0 && y > -height) gone.set(part.rung, Math.max(gone.get(part.rung) ?? 0, clamp(t * 3)));
    }
  }

  /** Which beats are over, from how far each window has come up. */
  function beats() {
    if (staged) return BEAT_AT.filter((at) => p >= at).length;
    const up = (view: HTMLElement) => {
      const box = view.getBoundingClientRect();
      return (0.72 * height - box.top) / box.height;
    };
    const [second, third] = views.slice(1).map(up);
    // The PIN step is there from the start, so that nothing under it moves while somebody reads.
    return 1 + 5 * Number(second > 0.42) + Number(third > 0.8);
  }

  /** The films on their way: from the Video cell to every place that plays. */
  function streams(playing: string[], now: number, strength: number) {
    const box = (query: string) => root.querySelector(`[data-stop="technical"] ${query}`)!.getBoundingClientRect();
    const [video, screens] = [box('[data-cell="video"] [data-form]'), box('[data-cell="screens"] [data-form]')];
    // They go behind the places that stand in their way.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, -height, width, height * 3);
    for (const { el, form } of parts) {
      if (el.dataset.end === undefined) continue;
      const { left, top, width: w, height: h } = form.getBoundingClientRect();
      ctx.rect(left, top, w, h);
    }
    ctx.clip('evenodd');
    for (const place of playing) {
      const end = box(`[data-end="${place}"] [data-form]`);
      const beside = end.left > video.right;
      const way = (from: DOMRect, shift: number) => {
        const a: Dot = beside
          ? [from.right - 2, from.top + from.height / 2]
          : [from.left + from.width / 2, from.bottom - 2];
        const b: Dot = beside
          ? [end.left, end.top + end.height / 2 + shift]
          : [end.left + end.width / 2 + shift, end.top];
        const far = beside ? (b[0] - a[0]) * 0.55 : (b[1] - a[1]) * 0.55;
        const [c, d]: Dot[] = beside
          ? [
              [a[0] + far, a[1]],
              [b[0] - far, b[1]],
            ]
          : [
              [a[0], a[1] + far],
              [b[0], b[1] - far],
            ];
        const on = (t: number): Dot =>
          [0, 1].map(
            (i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * c[i] + 3 * (1 - t) * t ** 2 * d[i] + t ** 3 * b[i]
          ) as Dot;
        return { a, b, c, d, on };
      };
      const line = ({ a, b, c, d }: ReturnType<typeof way>, alpha: number, size: number) => {
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.bezierCurveTo(...c, ...d, ...b);
        ctx.strokeStyle = `rgba(${TEAL},${(alpha * strength).toFixed(3)})`;
        ctx.lineWidth = size;
        ctx.stroke();
      };
      const film = way(video, 5);
      line(film, 0.3, 1.5 + RATE[place] / 12);
      const many = 3 + Math.round(RATE[place] / 5);
      for (let k = 0; k < many; k++) {
        const [x, y] = film.on((now / 1900 + k / many) % 1);
        ctx.beginPath();
        ctx.arc(x, y, 2.4, 0, 7);
        ctx.fillStyle = `rgba(190,255,244,${strength.toFixed(3)})`;
        ctx.fill();
      }
      if (beside) {
        // The page that it plays on, and the presses that come back.
        const press = way(screens, -5);
        line(press, 0.14, 1);
        const [x, y] = press.on(1 - ((now / 3600 + RATE[place] / 9) % 1));
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, 7);
        ctx.fillStyle = `rgba(255,196,112,${strength.toFixed(3)})`;
        ctx.fill();
      }
      inked = true;
    }
    ctx.restore();
  }

  function tick(now: number) {
    frame = 0;
    const passed = Math.min(now - before, 50);
    before = now;
    const box = track.getBoundingClientRect();
    const base = page.getBoundingClientRect();
    const goal = -box.top / height;
    p = Number.isNaN(p) || Math.abs(goal - p) > 1.5 ? goal : mix(p, goal, 1 - 0.8 ** (passed / 16.7));
    if (Math.abs(goal - p) < 0.0006) p = goal;
    const seen = box.top < height * 1.3 && box.bottom > -height * 0.3;

    if (inked) ctx.clearRect(0, 0, width, tall);
    inked = false;
    gone.clear();
    let top = 0;
    if (!staged) {
      top = Math.round(Math.min(Math.max(-box.top - (tall - height) / 2, 0), track.offsetHeight - tall));
      canvas.style.transform = `translateY(${top}px)`;
    }
    ctx.save();
    ctx.translate(-box.left, -(staged ? canvas.getBoundingClientRect().top : box.top + top));

    let moves = p !== goal;
    if (!calm.matches) {
      if (seen || Number.isNaN(pinned)) show.play(beats());
      const want = Number(show.pin());
      if (pinned !== want) {
        // It leaves from the rung beside it, wherever the page is now.
        const step = parts.find(({ late }) => late)!;
        if (pinned === 0 || pinned === 1) {
          const { top: y } = step.form.getBoundingClientRect();
          step.rung = strand?.nearest(y - base.top + 30) ?? 0;
        }
        pinned = seen ? clamp(pinned + Math.sign(want - pinned) * (passed / 850)) : want;
        moves = true;
      }
      if (staged) stage(box.top, base.top, base.left);
      else flow(base.top, base.left);
      strand?.give(new Map(gone));
    }
    // A film goes from a cell that stands to a place that stands.
    const stands = (mark: string, id: string) => parts.some(({ el, was }) => el.dataset[mark] === id && was === '');
    const there = (!staged || active === 2) && stands('cell', 'video');
    const playing = there ? show.streams().filter((place) => stands('end', place)) : [];
    const on = playing.length > 0;
    flowing = calm.matches ? Number(on) : clamp(flowing + (on ? passed / 500 : -1));
    if (on && seen) streams(playing, calm.matches ? 0 : now, flowing);
    ctx.restore();
    if (moves || (on && seen && !calm.matches)) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  const listening = new AbortController();
  const { signal } = listening;
  const again = () => {
    for (const part of [...frames, ...parts]) fade(part, 1);
    for (const el of words) el.style.opacity = '';
    if (calm.matches) {
      show.still();
      stops.forEach((stop) => stop.toggleAttribute('data-on', true));
    }
    measure();
    if (!staged) stops.forEach((stop) => stop.toggleAttribute('data-on', true));
    else active = -1;
    ask();
  };

  // A link of the menu goes to where its stop is whole.
  root.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('.st-side a');
      if (!link) return;
      event.preventDefault();
      const mark = document.getElementById(link.hash.slice(1))!;
      const y = mark.getBoundingClientRect().top + scrollY;
      scrollTo({ top: y, behavior: calm.matches ? 'instant' : 'smooth' });
      if (!staged) {
        const at = stops.findIndex((stop) => stop.contains(mark));
        windows[at].querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
      }
    },
    { signal }
  );
  addEventListener('scroll', ask, { passive: true, signal });
  wide.addEventListener('change', again, { signal });
  calm.addEventListener('change', again, { signal });
  let size = '';
  const sizes = new ResizeObserver(() => {
    // The address bar of a phone comes and goes, and that is no new size.
    const now = `${track.clientWidth} ${wide.matches ? innerHeight : track.offsetHeight}`;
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
