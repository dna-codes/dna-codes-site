// What the tour of StudioTour.astro can do: the rule, the PIN step, five places to press
// Play, and a deploy. Once the cells run, each press goes through them, and somebody can follow it.
//
// The scroll plays it, press by press, and forgets it again on the way back. As soon as somebody changes a
// thing themselves, the scroll leaves that thing to them. Every press gets the answer that the platform's
// rule engine gave, from src/data/starflix/recorded.json.

type State = 'ready' | 'pin' | 'on' | 'refused';
interface Rules {
  [limit: string]: { says: string; answers: { allowed: boolean; policy?: string }[] };
}

const COUNT: Record<number, string> = {
  1: 'One player at a time',
  2: 'Two players at once',
  4: 'Four players at once',
};
const NAMES: Record<string, string> = {
  tv: 'the TV',
  phone: 'the phone',
  web: 'the web page',
  voice: 'the speaker',
  agent: 'the agent',
};
const BADGE: Record<State, string> = { ready: 'Off', pin: 'PIN', on: 'Playing', refused: 'Refused' };
/** What a place gets, in megabits a second. */
export const RATE: Record<string, number> = { tv: 25, phone: 4, web: 8, voice: 1, agent: 8 };
const STEPS = ['pick', 'enter-pin', 'play', 'stream'];
/** One for each step, and the PIN step goes with Play. */
const CELLS = ['titles', 'play', 'video'];
const FILMS = 6;

/** A press on its way: to the Play cell, which checks it, and then on to the Video cell, or back with a no. */
export interface Trip {
  place: string;
  leg: 'ask' | 'check' | 'send' | 'back';
  since: number;
  lasts: number;
}
const LEGS = { ask: 1000, check: 900, send: 500, back: 800 };
/** How long the films take from the Titles cell to the players. */
export const SHELF = 1300;
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The scroll's part, in the order in which it happens. */
const BEATS = ['pin', 'tv', 'phone', 'web', 'limit', 'voice', 'agent', 'deploy'] as const;
/** How long each of them stays before the next one, so that somebody can see it happen. */
const HOLDS = [500, 1600, 1600, 2600, 1700, 1600, 900, 0];
/** The still picture: two of them play, and the next ones meet the rule. */
const STILL = { limit: 2, pin: false, pressed: ['tv', 'phone', 'web', 'voice'], deployed: true };

export function demo(root: HTMLElement, changed: () => void) {
  const all = (query: string) => [...root.querySelectorAll<HTMLElement>(query)];
  const again = root.querySelector<HTMLElement>('[data-again]')!;
  const rules = JSON.parse(root.querySelector('[data-rules]')!.textContent!) as Rules;
  const voice = root.querySelector('[data-live]')!;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  let beat = 0; // How many of the beats are over.
  let goal = 0; // How many the scroll has asked for.
  let next: ReturnType<typeof setTimeout> | undefined;
  /** What somebody changed themselves. */
  let own: { limit?: number; pin?: boolean; pressed?: string[]; deployed?: boolean } = {};
  let where = 'production';
  const shown: Record<string, State> = {};
  /** What a place becomes when its PIN is in. */
  const due = new Map<string, State>();
  const cells: Record<string, 'waiting' | 'starting' | 'running'> = {};
  let live: boolean | undefined; // What was asked of the cells.
  let walked = false; // If the work has gone through the steps yet.
  let hadPin: boolean | undefined;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let ran = false; // If the cells ran when we last looked.
  let shelf = 0; // When the films left the Titles cell.
  let brisk = false; // The first press is slow enough to follow. The next ones only repeat it.
  const trips = new Map<string, Trip>();
  /** Who asks next, and who has got an answer from the cells, and since when. */
  const queue: string[] = [];
  const settled = new Map<string, number>();

  const over = (name: (typeof BEATS)[number]) => beat > BEATS.indexOf(name);
  const limit = () => own.limit ?? (over('limit') ? 4 : 2);
  const pin = () => own.pin ?? over('pin');
  const pressed = () => own.pressed ?? (['tv', 'phone', 'web', 'voice', 'agent'] as const).filter(over);
  const running = () => where === 'staging' || CELLS.every((id) => cells[id] === 'running');

  /** Which steps the work is at now, in every layer that shows them, and if one of them says no. */
  function light(...now: (string | false | undefined)[]) {
    for (const step of all('[data-step]')) {
      const at = now.find((action) => action && action.split(' ')[0] === step.dataset.step);
      if (at) step.dataset.now = at.split(' ')[1] ?? '';
      else delete step.dataset.now;
    }
  }
  /** The work goes through the steps, one after the other, and stops at the end. */
  function walk(steps = pin() ? STEPS : STEPS.filter((step) => step !== 'enter-pin'), ms = 850, first = 0) {
    walked = true;
    const [now, ...then] = steps;
    wait(
      'walk',
      () => {
        light(now);
        if (now) walk(then, ms, ms);
      },
      first
    );
  }

  /** Everybody who pressed Play, in turn, under the rule as it is now. */
  function answers() {
    const result: Record<string, State> = {};
    let playing = 0;
    for (const place of pressed()) {
      const { allowed } = rules[limit()].answers[playing];
      result[place] = allowed ? 'on' : 'refused';
      if (allowed) playing++;
    }
    return { result, playing };
  }

  const says = (place: string, state: State) => {
    const rule = rules[limit()].says;
    if (place === 'voice')
      return { ready: 'Listening.', pin: 'What is your PIN?', on: 'Playing in the bedroom.', refused: rule }[state];
    return { ready: '', pin: 'What is your PIN?', on: 'Here it is. Enjoy.', refused: rule }[state];
  };

  function show(place: string, state: State, quick = false) {
    const was = shown[place];
    shown[place] = state;
    const card = root.querySelector<HTMLElement>(`[data-place="${place}"]`)!;
    card.dataset.state = state;
    const verb = card.querySelector<HTMLElement>('[data-do]')!.dataset.verb ?? 'Play';
    card.querySelector('[data-label]')!.textContent = { ready: verb, pin: 'Wait', on: 'Stop', refused: 'Retry' }[state];
    card.querySelector('[data-badge]')!.textContent = BADGE[state];
    for (const el of card.querySelectorAll('.sf-no')) el.textContent = rules[limit()].says;
    for (const el of card.querySelectorAll('[data-says]')) el.textContent = says(place, state);
    for (const el of card.querySelectorAll('[data-tool]'))
      el.textContent = state === 'pin' ? 'movies-enter-pin' : 'movies-play';
    // The same press goes through the steps above the places.
    if (was !== state && !ran && !quick && !calm.matches) {
      if (state === 'pin') walk(['enter-pin'], 1200);
      if (state === 'on') walk(['play', 'stream'], 450);
      if (state === 'refused') walk(['play no'], 1600);
    }
    if (was !== state && ran) {
      leave(place);
      if (quick || calm.matches) settle(place);
      else if (was === 'on' && state === 'refused') travel(place, 'back');
      else if (state === 'on' || state === 'refused') {
        queue.push(place);
        call();
      } else call();
    }
    ends();
  }

  // --- A press on its way through the cells ---

  const tell = (text: string) => {
    for (const el of all('[data-tale]')) if (el.textContent !== text) el.textContent = text;
  };
  const wait = (key: string, then: () => void, ms: number) => {
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(then, ms));
  };
  function leave(place: string) {
    clearTimeout(timers.get(`trip ${place}`));
    trips.delete(place);
    settled.delete(place);
    if (queue.includes(place)) queue.splice(queue.indexOf(place), 1);
  }
  function settle(place: string) {
    if (shown[place] === 'on' || shown[place] === 'refused') settled.set(place, performance.now());
  }
  /** What the cells do when nobody asks. */
  function rest() {
    const out = [...settled.keys()].filter((place) => shown[place] === 'on').length;
    tell(
      out === 0
        ? 'Nobody plays. Press a player to start it.'
        : `Video sends ${out === 1 ? 'one film' : `${out} films`}. Press a player to stop or start it.`
    );
  }
  /** The next one asks when the Play cell is free. */
  function call() {
    if (shelf || [...trips.values()].some(({ leg }) => leg === 'ask' || leg === 'check')) return;
    const place = queue.shift();
    if (place) travel(place, 'ask');
    else if (trips.size === 0) {
      brisk = false;
      // The last answer stays for as long as it takes to read.
      wait('rest', rest, 1800);
    }
  }
  function travel(place: string, leg: Trip['leg']) {
    const lasts = LEGS[leg] * (brisk ? 0.6 : 1);
    clearTimeout(timers.get('rest'));
    trips.set(place, { place, leg, since: performance.now(), lasts });
    const yes = shown[place] === 'on';
    const playing = Object.keys(shown).filter((id) => shown[id] === 'on');
    const who = NAMES[place];
    if (leg === 'ask' && !brisk) tell(`${upper(who)} asks the Play cell.`);
    if (leg === 'check') {
      const seats = yes
        ? `${
            pressed()
              .filter((id) => playing.includes(id))
              .indexOf(place) + 1
          } of ${limit()}`
        : `${limit()} of ${limit()} already play`;
      tell(
        brisk ? `Play checks ${who}, too: ${seats}.` : `Play checks ${pin() ? 'the PIN and ' : ''}the limit: ${seats}.`
      );
    }
    if (leg === 'check') wait(`half ${place}`, ends, lasts * 0.45);
    if (leg === 'send' && !brisk) tell(`Yes. Video sends the film to ${who}.`);
    if (leg === 'back') {
      const several = [...trips.values()].filter(({ leg }) => leg === 'back').length > 1;
      tell(`No for ${several ? 'the others' : who}. ${rules[limit()].says}`);
    }
    wait(
      `trip ${place}`,
      () => {
        if (leg === 'ask') travel(place, 'check');
        else if (leg === 'check') {
          travel(place, yes ? 'send' : 'back');
          brisk ||= queue.length > 0;
        } else {
          trips.delete(place);
          settle(place);
        }
        call();
        ends();
        changed();
      },
      lasts
    );
    ends();
    changed();
  }
  /** The cells have started, or they are gone. */
  function open(quick: boolean) {
    if (running() === ran) return;
    ran = !ran;
    for (const key of ['shelf', 'rest', 'walk']) clearTimeout(timers.get(key));
    shelf = 0;
    light();
    for (const place of Object.keys(NAMES)) leave(place);
    if (!ran) return;
    const asked = pressed().filter((place) => shown[place] === 'on' || shown[place] === 'refused');
    if (quick || calm.matches) {
      asked.forEach(settle);
      return rest();
    }
    // First the films to pick from, and then everybody who pressed Play.
    shelf = performance.now();
    tell('Titles shows the films on every player.');
    queue.push(...asked);
    brisk = false;
    wait(
      'shelf',
      () => {
        shelf = 0;
        call();
        ends();
        changed();
      },
      SHELF
    );
  }

  /** The players in Technical DNA, and what each cell holds. */
  function ends() {
    const put = (el: Element | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    let out = 0;
    for (const [place, state] of Object.entries(shown)) {
      const end = settled.has(place)
        ? state
        : trips.has(place) || (state === 'pin' && ran)
          ? 'asks'
          : state === 'ready'
            ? 'ready'
            : 'waits';
      if (end === 'on') out++;
      const el = root.querySelector<HTMLElement>(`[data-end="${place}"]`)!;
      el.dataset.state = end;
      put(
        el.querySelector('[data-rate]'),
        { on: `${RATE[place]} Mb/s`, refused: 'Refused', asks: 'Asks', waits: 'Waits', ready: 'Off' }[end]
      );
      el.querySelector('[data-do]')!.setAttribute(
        'aria-label',
        state === 'on' ? `Stop ${NAMES[place]}` : place === 'agent' ? 'Play with the agent' : `Play on ${NAMES[place]}`
      );
    }
    const legs = [...trips.values()].map(({ leg }) => leg);
    const checks = [...trips.values()].find(({ leg }) => leg === 'check');
    const busy: Record<string, string | undefined> = {
      titles: shelf ? 'yes' : undefined,
      play: checks ? 'yes' : legs.includes('back') ? 'no' : undefined,
      video: legs.includes('send') ? 'yes' : undefined,
    };
    if (ran) {
      const early = checks && pin() && performance.now() - checks.since < checks.lasts * 0.4;
      light(
        busy.titles && 'pick',
        checks && (early ? 'enter-pin' : shown[checks.place] === 'on' ? 'play' : 'play no'),
        busy.video && 'stream'
      );
    }
    const holds: Record<string, string> = {
      titles: `${FILMS} films`,
      play: checks
        ? `${pin() ? 'PIN ✓ ' : ''}limit ${shown[checks.place] === 'on' ? '✓' : '✕'}`
        : `${out + legs.filter((leg) => leg === 'send').length} of ${limit()} playing`,
      video: out === 1 ? '1 film out' : `${out} films out`,
    };
    for (const id of CELLS) {
      const el = root.querySelector<HTMLElement>(`[data-cell="${id}"]`)!;
      if (busy[id]) el.dataset.busy = busy[id];
      else delete el.dataset.busy;
      const state = where === 'staging' ? 'running' : cells[id];
      put(el.querySelector('[data-status]'), { waiting: 'Ready', starting: 'Starting', running: holds[id] }[state]);
    }
  }

  /** Brings the page to what is true now. A place that starts asks for the PIN first, when there is one. */
  function sync(quick = false) {
    const { result, playing } = answers();
    root.dataset.pin = pin() ? 'on' : 'off';
    for (const el of all('[data-limit]')) el.setAttribute('aria-pressed', String(Number(el.dataset.limit) === limit()));
    for (const el of all('[data-pin][role="switch"]')) el.setAttribute('aria-checked', String(pin()));
    for (const el of all('[data-count="players"]')) el.textContent = COUNT[limit()];
    for (const el of all('[data-count="few"]')) el.textContent = COUNT[limit()].replace(/ players?/, '');
    for (const el of all('[data-count="limit"]')) el.textContent = String(limit());
    if (walked && pin() !== hadPin && !quick) walk(pin() ? STEPS.slice(1) : undefined, 850, 450);
    hadPin = pin();
    again.hidden = own === STILL || Object.keys(own).length === 0;
    for (const place of Object.keys(NAMES)) {
      const next = result[place] ?? 'ready';
      if (next === (due.get(place) ?? shown[place])) {
        // The same answer, but maybe with other words: the rule has changed.
        if (next === 'refused' && !due.has(place)) show(place, next, quick);
        continue;
      }
      clearTimeout(timers.get(place));
      due.delete(place);
      // Who plays already, and may not any more, is not asked again.
      const stopped = next === 'refused' && shown[place] === 'on';
      if (next === 'ready' || stopped || quick || !pin()) show(place, next, quick);
      else {
        show(place, 'pin');
        due.set(place, next);
        timers.set(
          place,
          setTimeout(() => {
            due.delete(place);
            show(place, next);
            slots();
            changed();
          }, 650)
        );
      }
    }
    slots();
    deploy(own.deployed ?? over('deploy'), quick);
    ends();
    changed();
    return playing;
  }

  /** Who plays now, beside the setting that says how many may: a seat for each, and then those without one. */
  function slots() {
    const asked = pressed();
    const taken = asked.filter((place) => shown[place] === 'on' || shown[place] === 'pin').length;
    for (const el of all('[data-slot]')) {
      const state = shown[el.dataset.slot!];
      el.hidden = state === 'ready';
      el.dataset.is = state;
      el.style.order = String(asked.indexOf(el.dataset.slot!) + { on: 0, pin: 10, ready: 0, refused: 30 }[state]);
    }
    all('[data-free]').forEach((el, i) => {
      el.hidden = i >= limit() - taken;
      el.style.order = '20';
    });
    root.toggleAttribute('data-seated', asked.length > 0);
  }
  /** The tour presses a setting itself, and shows which one. */
  function tap(name: (typeof BEATS)[number]) {
    const query =
      name === 'pin' && own.pin === undefined
        ? '[role="switch"]'
        : name === 'limit' && own.limit === undefined
          ? '[data-limit="4"]'
          : undefined;
    const el = query && root.querySelector(query);
    if (!el) return;
    el.setAttribute('data-tap', '');
    wait('tap', () => el.removeAttribute('data-tap'), 900);
  }

  function cell(id: string, state: (typeof cells)[string], quick = false) {
    cells[id] = state;
    paint(quick);
  }
  function paint(quick = false) {
    let up = 0;
    for (const id of CELLS) {
      const state = where === 'staging' ? 'running' : cells[id];
      if (state === 'running') up++;
      for (const el of all(`[data-cell="${id}"]`)) el.dataset.state = state;
    }
    for (const el of all('[data-runs]')) el.toggleAttribute('data-idle', up < CELLS.length);
    for (const el of all('[data-running]')) el.textContent = `${up} of ${CELLS.length} cells running`;
    for (const el of all('[data-where]')) el.setAttribute('aria-pressed', String(el.dataset.where === where));
    if (up < CELLS.length)
      tell(
        up || Object.values(cells).includes('starting')
          ? 'Cells start around the steps.'
          : 'Press Deploy to start the cells.'
      );
    open(quick);
    ends();
    changed();
  }
  /** One cell after the other. */
  function deploy(on: boolean, quick = false) {
    if (live === on) return;
    live = on;
    CELLS.forEach((id, i) => {
      clearTimeout(timers.get(`cell ${id}`));
      if (!on || quick) return cell(id, on ? 'running' : 'waiting', quick);
      cell(id, 'waiting');
      const later = (state: 'starting' | 'running', ms: number) =>
        timers.set(
          `cell ${id}`,
          setTimeout(() => {
            cell(id, state);
            if (state === 'starting') later('running', 520);
          }, ms)
        );
      later('starting', 150 + i * 330);
    });
  }

  function press(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (!button) return;
    const { do: place, limit: to, where: env } = button.dataset;
    if (own === STILL) own = { ...STILL };
    if (place) {
      if (shown[place] === 'pin') return;
      const others = pressed().filter((id) => id !== place);
      // Who was refused has to ask again when a player stops.
      own.limit ??= limit();
      own.pressed = shown[place] === 'on' ? others.filter((id) => shown[id] === 'on') : [...others, place];
      const playing = sync();
      const { result } = answers();
      const what = { on: 'plays The Long Orbit', refused: `is refused. ${rules[limit()].says}`, ready: 'stops' }[
        (result[place] ?? 'ready') as 'on' | 'refused' | 'ready'
      ];
      voice.textContent = `${upper(NAMES[place])} ${what}${what.endsWith('.') ? '' : '.'} ${playing} of ${limit()} playing.`;
    } else if (to) {
      own.limit = Number(to);
      const playing = sync();
      voice.textContent = `${rules[to].says} ${playing} playing.`;
    } else if (button.getAttribute('role') === 'switch') {
      own.pin = !pin();
      sync();
      voice.textContent = own.pin ? 'The PIN step is on.' : 'The PIN step is off.';
    } else if (env) {
      where = env;
      paint();
    } else if (button.dataset.deploy !== undefined) {
      where = 'production';
      own.deployed = true;
      live = undefined;
      deploy(true);
      sync();
      voice.textContent = 'Three cells are starting in production.';
    } else if (button.dataset.again !== undefined) {
      own = calm.matches ? STILL : {};
      where = 'production';
      sync();
      voice.textContent = 'The tour is as it was.';
      // The button is gone now, so the focus goes to the stop that is open.
      root.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    }
  }
  root.addEventListener('click', press);

  return {
    /** The scroll says how far the tour is. It goes on by itself, one beat after the other, until it is there. */
    play(to: number, quick = false) {
      if (to === goal && !quick) return;
      goal = to;
      clearTimeout(next);
      // On the way back, and past the places, there is nobody to watch it happen.
      const jump = quick || to < beat || to === BEATS.length;
      if (jump) beat = to === BEATS.length ? to - 1 : to;
      if (jump) sync(true);
      const step = () => {
        if (beat >= goal) return;
        beat++;
        tap(BEATS[beat - 1]);
        sync();
        next = setTimeout(step, HOLDS[beat - 1]);
      };
      step();
    },
    /** The still picture: two of them play, the others meet the rule, and everything runs. */
    still() {
      beat = BEATS.length;
      own = STILL;
      sync(true);
    },
    pin,
    walk() {
      if (!walked) walk();
    },
    /** What goes on between the cells and the players. */
    work: () => ({
      shelf,
      trips: [...trips.values()],
      films: [...settled].filter(([place]) => shown[place] === 'on'),
    }),
    stop() {
      root.removeEventListener('click', press);
      clearTimeout(next);
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
