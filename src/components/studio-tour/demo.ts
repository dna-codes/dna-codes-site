// What the tour of StudioTour.astro can do: the rule, the PIN step, and five places to press Play. Once the
// cells are there, each press goes through them, from left to right, and somebody can follow it.
//
// The scroll plays it, press by press, and forgets it again on the way back. As soon as somebody changes a
// thing themselves, the scroll leaves that thing to them. Every press gets the answer that the platform's
// rule engine gave, from src/data/starflix/recorded.json.

type State = 'ready' | 'pin' | 'on' | 'refused';
interface Rules {
  [limit: string]: { says: string; answers: { allowed: boolean; policy?: string }[] };
}

const FEW: Record<number, string> = { 1: 'One at a time', 2: 'Two at once', 4: 'Four at once' };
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
const FILMS = 6;

/** A press on its way through the cells. It asks Titles, and goes on to Play, which checks it. From there it
    goes on to Video, or back with a no. */
export interface Trip {
  place: string;
  leg: 'ask' | 'pick' | 'pass' | 'check' | 'send' | 'back';
  since: number;
  lasts: number;
}
const LEGS = { ask: 950, pick: 550, pass: 350, check: 1100, send: 400, back: 900 };
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The scroll's part, in the order in which it happens. */
const BEATS = ['pin', 'tv', 'phone', 'web', 'limit', 'voice', 'agent', 'cells'] as const;
/** How long each of them stays before the next one, so that somebody can see it happen. */
const HOLDS = [500, 1600, 1600, 2600, 1700, 1600, 900, 0];
/** The still picture: two of them play, and the next ones meet the rule. */
const STILL = { limit: 2, pin: false, pressed: ['tv', 'phone', 'web', 'voice'] };

/** `quiet` says if nothing should move. */
export function demo(root: HTMLElement, quiet: () => boolean, changed: () => void) {
  const all = (query: string) => [...root.querySelectorAll<HTMLElement>(query)];
  const again = root.querySelector<HTMLElement>('[data-again]')!;
  const rules = JSON.parse(root.querySelector('[data-rules]')!.textContent!) as Rules;
  const voice = root.querySelector('[data-live]')!;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  let beat = 0; // How many of the beats are over.
  let goal = 0; // How many the scroll has asked for.
  let next: ReturnType<typeof setTimeout> | undefined;
  /** What somebody changed themselves. */
  let own: { limit?: number; pin?: boolean; pressed?: string[] } = {};
  const shown: Record<string, State> = {};
  /** What a place becomes when its PIN is in. */
  const due = new Map<string, State>();
  let walked = false; // If the work has gone through the steps yet.
  let hadPin: boolean | undefined;

  let ran = false; // If the cells were there when we last looked.
  let brisk = false; // The first press is slow enough to follow. The next ones only repeat it.
  const trips = new Map<string, Trip>();
  /** Who asks next, and who has got an answer from the cells, and since when. */
  const queue: string[] = [];
  const settled = new Map<string, number>();
  /** Who was pressed while the cells were there. It plays when the film arrives, and not before. */
  const fresh = new Set<string>();
  /** The first press shows the way, the others take it together, and the last one gets a no. */
  let story: { first: string; others: string[]; last?: string } | undefined;

  const over = (name: (typeof BEATS)[number]) => beat > BEATS.indexOf(name);
  const limit = () => own.limit ?? (over('limit') ? 4 : 2);
  const pin = () => own.pin ?? over('pin');
  const pressed = () => own.pressed ?? (['tv', 'phone', 'web', 'voice', 'agent'] as const).filter(over);

  const wait = (key: string, then: () => void, ms: number) => {
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(then, ms));
  };
  const put = (el: Element | null, text: string) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  const tell = (text: string) => put(root.querySelector('[data-tale]'), text);

  /** Which steps the work is at now, and if one of them says no. */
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
  const playing = () => pressed().filter((place) => shown[place] === 'on');

  function show(place: string, state: State, quick = false) {
    const was = shown[place];
    shown[place] = state;
    const card = root.querySelector<HTMLElement>(`[data-place="${place}"]`)!;
    for (const el of card.querySelectorAll('.sf-no')) el.textContent = rules[limit()].says;
    const jump = quick || quiet();
    // The same press goes through the steps above the places.
    if (was !== state && !ran && !jump) {
      if (state === 'pin') walk(['enter-pin'], 1200);
      if (state === 'on') walk(['play', 'stream'], 450);
      if (state === 'refused') walk(['play no'], 1600);
      if (state === 'pin') tell(`${upper(NAMES[place])} asks for the PIN.`);
      if (state === 'on')
        tell(`${upper(NAMES[place])} plays. ${playing().indexOf(place) + 1} of ${limit()} players at once.`);
      if (state === 'refused') tell(`${upper(NAMES[place])} is refused. ${rules[limit()].says}`);
    }
    if (was !== state && ran) {
      leave(place);
      if (jump) settle(place);
      else if (was === 'on' && state === 'refused') travel(place, 'back');
      else if (state === 'on' || state === 'refused') {
        fresh.add(place);
        queue.push(place);
        call();
      } else call();
    }
    paint();
  }
  /** What is true now, when nobody has just pressed. */
  const sum = () =>
    tell(
      playing().length ? `${playing().length} of ${limit()} play. ${rules[limit()].says}` : 'Press Play on a player.'
    );

  // --- A press on its way through the cells ---

  function leave(place: string) {
    clearTimeout(timers.get(`trip ${place}`));
    trips.delete(place);
    settled.delete(place);
    fresh.delete(place);
    if (queue.includes(place)) queue.splice(queue.indexOf(place), 1);
  }
  function settle(place: string) {
    fresh.delete(place);
    if (shown[place] === 'on' || shown[place] === 'refused') settled.set(place, performance.now());
  }
  /** What the cells do when nobody asks. */
  function rest() {
    const out = playing().filter((place) => settled.has(place)).length;
    tell(
      out === 0
        ? 'Nobody plays. Press a player to start it.'
        : `Video sends ${out === 1 ? 'one film' : `${out} films`}. Press a player to stop or start it.`
    );
  }
  /** The next one asks when nobody is on the way to an answer. */
  function call() {
    if ([...trips.values()].some(({ leg }) => leg !== 'send' && leg !== 'back')) return;
    const place = queue.shift();
    if (place) return travel(place, 'ask');
    if (trips.size > 0) return;
    if (story) {
      // The first one has shown the way.
      const { others, last } = story;
      story = undefined;
      others.filter((id) => !settled.has(id)).forEach(settle);
      if (others.length) tell('The others get their film the same way.');
      paint();
      changed();
      if (last && shown[last] === 'refused') {
        wait(
          'story',
          () => {
            if (settled.has(last) || trips.has(last)) return;
            brisk = true;
            queue.push(last);
            call();
          },
          1700
        );
        return;
      }
    }
    brisk = false;
    // The last answer stays for as long as it takes to read.
    wait('rest', rest, 2200);
  }
  function travel(place: string, leg: Trip['leg']) {
    const lasts = LEGS[leg] * (brisk ? 0.7 : 1);
    clearTimeout(timers.get('rest'));
    trips.set(place, { place, leg, since: performance.now(), lasts });
    const yes = shown[place] === 'on';
    const who = NAMES[place];
    if (leg === 'ask') tell(`${upper(who)} asks for The Long Orbit.`);
    if (leg === 'check') {
      const seats = yes ? `${playing().indexOf(place) + 1} of ${limit()}` : `${limit()} of ${limit()} already play`;
      tell(`Play checks ${pin() ? 'the PIN and ' : ''}the limit: ${seats}.`);
      wait(`half ${place}`, paint, lasts * 0.45);
    }
    if (leg === 'send') tell(`Yes. Video sends the film to ${who}.`);
    if (leg === 'back') {
      const several = [...trips.values()].filter(({ leg }) => leg === 'back').length > 1;
      tell(`No for ${several ? 'the others' : who}. ${rules[limit()].says}`);
    }
    wait(
      `trip ${place}`,
      () => {
        if (leg === 'ask') travel(place, 'pick');
        else if (leg === 'pick') travel(place, 'pass');
        else if (leg === 'pass') travel(place, 'check');
        else if (leg === 'check') travel(place, yes ? 'send' : 'back');
        else {
          trips.delete(place);
          settle(place);
          // The next one waits until this film has arrived.
          wait('call', call, leg === 'send' ? 1100 : 300);
        }
        if (leg === 'check' && queue.length > 0) {
          brisk = true;
          call();
        }
        paint();
        changed();
      },
      lasts
    );
    paint();
    changed();
  }
  /** The cells are there now, or they are gone. */
  function open(on: boolean, quick: boolean) {
    if (on === ran) return;
    ran = on;
    for (const key of ['rest', 'walk', 'story', 'call']) clearTimeout(timers.get(key));
    light();
    story = undefined;
    brisk = false;
    for (const place of Object.keys(NAMES)) leave(place);
    if (!on) return sum();
    const asked = pressed().filter((place) => shown[place] === 'on' || shown[place] === 'refused');
    if (quick || quiet()) {
      asked.forEach(settle);
      return rest();
    }
    const [first, ...others] = asked.filter((place) => shown[place] === 'on');
    const no = asked.filter((place) => shown[place] === 'refused');
    if (!first) return rest();
    story = { first, others: [...others, ...no.slice(0, -1)], last: no.at(-1) };
    queue.push(first);
    call();
  }

  /** The places, and what each cell holds. */
  function paint() {
    let out = 0;
    for (const [place, state] of Object.entries(shown)) {
      const card = root.querySelector<HTMLElement>(`[data-place="${place}"]`)!;
      const asks = trips.has(place) && trips.get(place)!.leg !== 'back';
      const now = ran && fresh.has(place) && state !== 'pin' ? 'asks' : state;
      if (settled.has(place) && state === 'on') out++;
      if (card.dataset.state !== now) card.dataset.state = now;
      if (!ran) delete card.dataset.flow;
      else card.dataset.flow = trips.has(place) ? 'asks' : settled.has(place) ? 'in' : 'out';
      const button = card.querySelector<HTMLElement>('[data-do]')!;
      put(
        card.querySelector('[data-label]'),
        { ready: button.dataset.verb ?? 'Play', pin: 'Wait', asks: 'Wait', on: 'Stop', refused: 'Retry' }[now]
      );
      put(
        card.querySelector('[data-badge]'),
        ran && asks ? 'Asks' : ran && settled.has(place) && state === 'on' ? `${RATE[place]} Mb/s` : BADGE[state]
      );
    }
    const legs = [...trips.values()].map(({ leg }) => leg);
    const checks = [...trips.values()].find(({ leg }) => leg === 'check');
    const busy: Record<string, string | undefined> = {
      titles: legs.includes('pick') ? 'yes' : undefined,
      play: checks ? 'yes' : legs.includes('back') ? 'no' : undefined,
      video: legs.includes('send') ? 'yes' : undefined,
    };
    if (ran) {
      const early = checks && pin() && performance.now() - checks.since < checks.lasts * 0.4;
      light(
        busy.titles && 'pick',
        checks && (early ? 'enter-pin' : shown[checks.place] === 'on' ? 'play' : 'play no'),
        busy.play === 'no' && 'play no',
        busy.video && 'stream'
      );
    }
    const holds: Record<string, string> = {
      titles: `${FILMS} films`,
      play: checks
        ? `${pin() ? 'PIN ✓ ' : ''}limit ${shown[checks.place] === 'on' ? '✓' : '✕'}`
        : `${playing().length} of ${limit()} playing`,
      video: out === 1 ? '1 film out' : `${out} films out`,
    };
    for (const el of all('[data-cell]')) {
      const id = el.dataset.cell!;
      if (busy[id]) el.dataset.busy = busy[id];
      else delete el.dataset.busy;
      put(el.querySelector('[data-status]'), holds[id]);
    }
  }

  /** Brings the page to what is true now. A place that starts asks for the PIN first, when there is one. */
  function sync(quick = false) {
    const { result } = answers();
    root.dataset.pin = pin() ? 'on' : 'off';
    for (const el of all('[data-limit]')) el.setAttribute('aria-pressed', String(Number(el.dataset.limit) === limit()));
    for (const el of all('[data-pin][role="switch"]')) el.setAttribute('aria-checked', String(pin()));
    for (const el of all('[data-count="few"]')) el.textContent = FEW[limit()];
    for (const el of all('[data-count="limit"]')) el.textContent = String(limit());
    if (walked && pin() !== hadPin && !quick) walk(pin() ? STEPS.slice(1) : undefined, 850, 450);
    hadPin = pin();
    again.hidden = own === STILL || Object.keys(own).length === 0;
    for (const place of Object.keys(NAMES)) {
      const next = result[place] ?? 'ready';
      if (next === (due.get(place) ?? shown[place]) && !(quick && due.has(place))) {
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
        wait(
          place,
          () => {
            due.delete(place);
            show(place, next);
            slots();
            changed();
          },
          650
        );
      }
    }
    slots();
    if (quick && !ran) sum();
    open(over('cells'), quick);
    paint();
    changed();
    return answers().playing;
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

  function press(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (!button) return;
    const { do: place, limit: to } = button.dataset;
    if (own === STILL) own = { ...STILL };
    if (place) {
      if (shown[place] === 'pin' || fresh.has(place)) return;
      const others = pressed().filter((id) => id !== place);
      // Who was refused has to ask again when a player stops.
      own.limit ??= limit();
      own.pressed = shown[place] === 'on' ? others.filter((id) => shown[id] === 'on') : [...others, place];
      const many = sync();
      const { result } = answers();
      const what = { on: 'plays The Long Orbit', refused: `is refused. ${rules[limit()].says}`, ready: 'stops' }[
        (result[place] ?? 'ready') as 'on' | 'refused' | 'ready'
      ];
      if (!result[place]) tell(`${upper(NAMES[place])} stops. ${many} of ${limit()} play.`);
      voice.textContent = `${upper(NAMES[place])} ${what}${what.endsWith('.') ? '' : '.'} ${many} of ${limit()} playing.`;
    } else if (to) {
      own.limit = Number(to);
      const many = sync();
      voice.textContent = `${rules[to].says} ${many} playing.`;
    } else if (button.getAttribute('role') === 'switch') {
      own.pin = !pin();
      sync();
      voice.textContent = own.pin ? 'The PIN step is on.' : 'The PIN step is off.';
    } else if (button.dataset.again !== undefined) {
      own = quiet() ? STILL : {};
      sync(quiet());
      voice.textContent = 'The tour is as it was.';
      // The button is gone now, so the focus goes to the stop that is open.
      root.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    }
  }
  root.addEventListener('click', press);

  return {
    /** The scroll says how far the tour is. It goes on by itself, one beat after the other, until it is there. */
    play(to: number, quick = false) {
      if (own === STILL) own = {};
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
    /** The still picture: two of them play, the others meet the rule, and the cells are there. */
    still() {
      clearTimeout(next);
      beat = goal = BEATS.length;
      if (Object.keys(own).length === 0) own = STILL;
      sync(true);
    },
    walk() {
      if (!walked) walk();
    },
    /** What goes on between the cells and the places. */
    work: () => ({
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
