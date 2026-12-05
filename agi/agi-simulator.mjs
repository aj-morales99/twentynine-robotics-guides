import { createInitialState, formatElapsed, PRACTICE_WIFI, reduce, selectCoach, selectOnline } from './agi-simulator-model.mjs';
import { createCourseRunner } from './agi-course-runner.mjs';

const HOLD_MS = 1500;
const BADGE_KEY = 'twentynine-agi-practice-badges';
const COURSES = {
  'closed-loop': {
    name: 'Closed Loop',
    local: 'Local start/finish beam',
    note: 'Infrared light may be invisible. Check the beam response on the real timer before timing a run.',
  },
  external: {
    name: 'External Beam',
    local: 'Local start beam',
    finish: 'External finish beam (SIG1)',
    note: 'Use the specified SIG1 receiver and cable on the real timer. Check both beams before starting.',
  },
  master: {
    name: 'Master/Slave',
    local: 'Master start beam',
    finish: 'Slave finish beam (SIG1)',
    note: 'Power the real units separately. Switch both off before connecting the specified Master/Slave cable.',
  },
};
const COURSE_ORDER = Object.keys(COURSES);
const LCD_STATUS = {
  idle: 'ARM',
  armed: 'Waiting for pass',
  running: 'RUNNING',
  saving: 'Saving run...',
  finished: '<HOLD DONE RESET',
  stopped: '<HOLD STOP RESET',
};
const PHASE_LABEL = {
  idle: 'Idle',
  armed: 'Armed',
  running: 'Running',
  saving: 'Saving',
  finished: 'Finished',
  stopped: 'Stopped',
};
const ONLINE_LABEL = {
  idle: 'Ready to arm',
  armed: 'Waiting for start beam',
  running: 'Running',
  saving: 'Saving time on AGI',
  finished: 'Race finished',
  stopped: 'Run stopped',
};
const ONLINE_EXIT_MS = 5000;

function restoreBadges(state) {
  try {
    const saved = JSON.parse(localStorage.getItem(BADGE_KEY));
    for (const course of COURSE_ORDER) state.completion[course] = saved?.[course] === true;
  } catch {
    // Practice still works when storage is unavailable.
  }
  return state;
}

function saveBadges(completion) {
  try {
    localStorage.setItem(BADGE_KEY, JSON.stringify(completion));
  } catch {
    // Keep the badges in the current session.
  }
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function courseStageMarkup() {
  return '<section class="sim-course-stage" aria-label="Practice track">' +
    '<div class="sim-course-head"><div><strong>Event rehearsal</strong><span data-course-status aria-live="polite">Robot ready</span></div>' +
    '<span class="sim-course-time" data-course-time>00:00.000</span></div>' +
    '<div class="sim-track" data-track-course="closed-loop">' +
      '<svg viewBox="0 0 620 230" role="img" aria-label="Line tracing practice course">' +
        '<path class="sim-track-line sim-track-loop" data-course-path="closed-loop" d="M150 50 H470 A65 65 0 0 1 535 115 A65 65 0 0 1 470 180 H150 A65 65 0 0 1 85 115 A65 65 0 0 1 150 50 Z"/>' +
        '<path class="sim-track-line sim-track-open" data-course-path="external" d="M55 170 H165 C235 170 215 60 290 60 H330 C405 60 385 170 455 170 H565"/>' +
      '</svg>' +
      '<span class="sim-beam-gate sim-beam-start"><i></i><b>START</b></span>' +
      '<span class="sim-beam-gate sim-beam-finish"><i></i><b>FINISH</b></span>' +
      '<span class="sim-timer-marker">AGI</span><span class="sim-slave-marker">SLAVE</span>' +
      '<span class="sim-track-robot" data-course-robot aria-hidden="true"><i></i></span>' +
    '</div>' +
    '<div class="sim-course-actions"><button type="button" data-run-robot>Run robot</button>' +
      '<button type="button" data-stop-robot disabled>Stop robot</button></div>' +
  '</section>';
}

function mountCourseStage(host, options) {
  host.innerHTML = courseStageMarkup();
  const find = (selector) => host.querySelector(selector);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let course = options.course();
  let runner = createCourseRunner({ course, reducedMotion: motion.matches });
  let frame = null;
  let epoch = 0;

  function label(snapshot) {
    if (snapshot.status === 'finished') return 'Run finished';
    if (snapshot.status === 'paused') return 'Robot paused';
    if (snapshot.status !== 'running') return 'Robot ready';
    return snapshot.logicalMs < 600 ? 'Approaching start beam' : 'Timing the run';
  }

  function render(snapshot) {
    const track = find('.sim-track');
    const robot = find('[data-course-robot]');
    const path = find(snapshot.course === 'closed-loop' ? '[data-course-path="closed-loop"]' : '[data-course-path="external"]');
    const pathLength = path.getTotalLength();
    let visualProgress = snapshot.robotPosition;
    if (snapshot.course === 'closed-loop') {
      const start = 600 / 12000;
      const finish = 11200 / 12000;
      if (visualProgress >= start && visualProgress <= finish) {
        visualProgress = (start + (visualProgress - start) / (finish - start)) % 1;
      } else if (visualProgress > finish) {
        visualProgress = start + visualProgress - finish;
      }
    }
    const point = path.getPointAtLength(pathLength * visualProgress);
    const matrix = path.getScreenCTM();
    const bounds = track.getBoundingClientRect();
    const screenPoint = matrix ? new DOMPoint(point.x, point.y).matrixTransform(matrix) : point;
    track.dataset.trackCourse = snapshot.course;
    setText(find('.sim-beam-start b'), snapshot.course === 'closed-loop' ? 'START / FINISH' : 'START');
    setText(find('.sim-slave-marker'), snapshot.course === 'master' ? 'SLAVE' : 'RX');
    robot.style.left = matrix ? (screenPoint.x - bounds.left) + 'px' : (point.x / 620 * 100) + '%';
    robot.style.top = matrix ? (screenPoint.y - bounds.top) + 'px' : (point.y / 230 * 100) + '%';
    const placeGate = (selector, progress) => {
      const gatePoint = path.getPointAtLength(pathLength * progress);
      const gateScreen = matrix ? new DOMPoint(gatePoint.x, gatePoint.y).matrixTransform(matrix) : gatePoint;
      const before = path.getPointAtLength(pathLength * Math.max(0, progress - .006));
      const after = path.getPointAtLength(pathLength * Math.min(1, progress + .006));
      const gate = find(selector);
      gate.style.left = matrix ? (gateScreen.x - bounds.left) + 'px' : (gatePoint.x / 620 * 100) + '%';
      gate.style.top = matrix ? (gateScreen.y - bounds.top) + 'px' : (gatePoint.y / 230 * 100) + '%';
      gate.style.setProperty('--beam-angle', (Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI + 90) + 'deg');
      return { x: gateScreen.x - bounds.left, y: gateScreen.y - bounds.top };
    };
    const startGate = placeGate('.sim-beam-start', snapshot.course === 'closed-loop' ? 600 / 12000 : 600 / 9000);
    const finishGate = placeGate('.sim-beam-finish', snapshot.course === 'closed-loop' ? 600 / 12000 : 8200 / 9000);
    const timerMarker = find('.sim-timer-marker');
    timerMarker.style.left = startGate.x + 'px';
    timerMarker.style.top = startGate.y + 'px';
    const finishMarker = find('.sim-slave-marker');
    finishMarker.style.left = finishGate.x + 'px';
    finishMarker.style.top = finishGate.y + 'px';
    track.dataset.running = String(snapshot.status === 'running');
    setText(find('[data-course-status]'), label(snapshot));
    setText(find('[data-course-time]'), formatElapsed(snapshot.logicalMs));
    find('[data-run-robot]').textContent = snapshot.status === 'paused' ? 'Resume robot' : 'Run robot';
    find('[data-run-robot]').disabled = snapshot.status === 'running' || options.canStart?.(snapshot) === false;
    find('[data-stop-robot]').disabled = snapshot.status !== 'running';
  }

  function step() {
    const result = runner.advance(100);
    for (const event of result.events) options.onBeam(event, epoch + event.logicalMs);
    options.onTick(epoch + result.snapshot.logicalMs);
    render(result.snapshot);
    if (result.snapshot.status === 'running') frame = requestAnimationFrame(step);
    else frame = null;
  }

  function setCourse(nextCourse) {
    if (nextCourse === course) {
      render(runner.getSnapshot());
      return;
    }
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    course = nextCourse;
    render(runner.reset(course).snapshot);
  }

  find('[data-run-robot]').addEventListener('click', () => {
    setCourse(options.course());
    const before = runner.getSnapshot();
    if (before.status !== 'paused') {
      epoch = performance.now() + 1000;
      if (options.onPrepare(epoch) === false) return;
    }
    if (before.status === 'finished') render(runner.reset(course).snapshot);
    render(runner.start());
    if (frame === null) frame = requestAnimationFrame(step);
  });
  find('[data-stop-robot]').addEventListener('click', () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    render(runner.pause());
  });
  new ResizeObserver(() => render(runner.getSnapshot())).observe(find('.sim-track'));
  render(runner.getSnapshot());
  return {
    setCourse,
    now(fallback = performance.now()) {
      const snapshot = runner.getSnapshot();
      return ['running', 'paused'].includes(snapshot.status) ? epoch + snapshot.logicalMs : fallback;
    },
  };
}

function mountSimulator(root) {
  const find = (selector) => root.querySelector(selector);
  const all = (selector) => [...root.querySelectorAll(selector)];
  const [lcdTop, lcdBottom] = all('[data-lcd-row]');
  const tabs = all('[role="tab"]');
  const courseButtons = all('[data-course]');
  const beamButtons = all('[data-beam]');
  const guidanceButtons = all('[data-guidance]');
  const coach = find('[data-coach]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const holdAvailableSince = { left: null, right: null };
  let state = restoreBadges(createInitialState());
  let selectedCourse = state.mode;
  let guided = true;
  let frame = null;
  let gesture = null;
  let keyboardPress = null;
  let pointerPress = null;
  let courseStage = null;
  const modelNow = (fallback = performance.now()) => courseStage?.now(fallback) ?? fallback;

  function renderFace(nowMs) {
    // Keep reduced-motion previews legible without rapidly changing numerals.
    const elapsed = reducedMotion.matches && state.phase === 'running'
      ? Math.floor(state.elapsedMs / 1000) * 1000
      : state.elapsedMs;
    let top = state.screen === 'menu' ? 'Select mode' : formatElapsed(elapsed);
    let bottom = state.screen === 'menu' ? COURSES[selectedCourse].name : LCD_STATUS[state.phase];
    if (state.stopPromptUntil !== null) bottom = 'STOP?  YES    NO';
    if (state.phase === 'idle' || state.phase === 'armed') {
      const { title } = selectCoach(state);
      if (state.stopPromptUntil === null && title === 'Clear start beam') bottom = title;
      if (state.stopPromptUntil === null && title === 'Clear finish beam') bottom = 'Clear finish';
    }
    if (gesture) {
      const exits = gesture.button === 'left';
      const label = exits ? 'Exit ' : 'Reset ';
      const cells = 16 - label.length;
      const portion = Math.min(1, (nowMs - gesture.startedAt) / HOLD_MS);
      const progress = reducedMotion.matches ? Math.floor(portion * 4) / 4 : portion;
      const filled = Math.floor(progress * cells);
      if (exits) top = 'Exiting timer';
      bottom = label + '█'.repeat(filled) + '-'.repeat(cells - filled);
    }
    setText(lcdTop, top.slice(0, 16).padEnd(16));
    setText(lcdBottom, bottom.padEnd(16));
  }

  function renderState() {
    const onMenu = state.screen === 'menu';
    const stopPrompt = state.stopPromptUntil !== null;
    const stopChoices = 'Tap OK for YES or Right for NO.';
    const course = COURSES[state.mode];
    const { title, body, tone } = selectCoach(state);
    find('[data-course-picker]').hidden = !onMenu;
    find('[data-course-controls]').hidden = onMenu;
    find('[data-finish-beam]').hidden = !course.finish;
    find('[data-slave-link]').hidden = state.mode !== 'master';
    setText(find('[data-course-title]'), course.name);
    setText(find('[data-local-label]'), course.local);
    setText(find('[data-finish-label]'), course.finish ?? '');
    setText(find('[data-hardware-note]'), course.note);
    setText(find('[data-link-status]'), state.slaveLinked ? 'Connected' : 'Disconnected');
    find('[data-link-toggle]').setAttribute('aria-pressed', String(state.slaveLinked));
    for (const button of beamButtons) {
      const value = button.dataset.beam === 'local' ? state.localBeam : state.finishBeam;
      button.setAttribute('aria-pressed', String(value === button.dataset.beamValue));
    }
    for (const button of courseButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.course === selectedCourse));
    }
    for (const button of guidanceButtons) {
      button.setAttribute('aria-pressed', String((button.dataset.guidance === 'guided') === guided));
    }
    for (const badge of all('[data-badge]')) {
      const courseKey = badge.dataset.badge;
      const complete = state.completion[courseKey];
      badge.dataset.complete = String(complete);
      setText(badge, COURSES[courseKey].name + (complete ? ' complete' : ' incomplete'));
    }

    const hints = [];
    if (holdAvailableSince.left !== null) hints.push('Hold Left for 1.5 seconds to exit.');
    if (holdAvailableSince.right !== null) hints.push('Hold Right for 1.5 seconds to reset.');
    if (onMenu) hints.push('Use Left or Right to choose a course. Tap OK to open it.');
    if (stopPrompt) hints.push(stopChoices);
    const help = find('[data-key-help]');
    help.hidden = hints.length === 0;
    setText(help, hints.join(' '));

    coach.dataset.tone = tone;
    setText(find('[data-state-label]'), onMenu ? 'Select mode' : PHASE_LABEL[state.phase]);
    if (stopPrompt) {
      setText(find('[data-coach-title]'), 'STOP?');
      setText(find('[data-coach-body]'), stopChoices);
    } else {
      setText(find('[data-coach-title]'), guided && !onMenu && title !== course.name ? title : '');
      setText(find('[data-coach-body]'), guided ? (onMenu ? 'The course buttons open a timer directly.' : body) : '');
    }
    setText(find('[data-saved-time]'), state.result ? 'Saved time ' + formatElapsed(state.result.elapsedMs) : '');
  }

  function canHold(button) {
    // Ask the model without applying the result.
    return reduce(state, { type: 'HOLD_BUTTON', button, heldMs: HOLD_MS }) !== state;
  }

  function pressCanHold(press) {
    const availableAt = holdAvailableSince[press.button];
    return availableAt != null && press.startedAt >= availableAt;
  }

  function dispatch(action) {
    const previous = state;
    state = reduce(state, action);
    if (previous.completion !== state.completion) saveBadges(state.completion);
    const stateChanged = previous !== state && (action.type !== 'TICK' ||
      previous.phase !== state.phase || previous.stopPromptUntil !== state.stopPromptUntil);
    if (stateChanged) {
      // A display tick can reopen holds before an older captured press reaches its handler.
      const expiredStopAt = previous.stopPromptUntil === null ? null : state.expiredStopDeadline;
      const availableAt = previous.saving?.readyAt ?? expiredStopAt ?? action.nowMs ?? performance.now();
      for (const button of Object.keys(holdAvailableSince)) {
        holdAvailableSince[button] = canHold(button) ? holdAvailableSince[button] ?? availableAt : null;
      }
      if (gesture && !pressCanHold(gesture)) gesture = null;
      renderState();
    }
    renderFace(performance.now());
    scheduleTick();
  }

  function chooseCourse(course, nowMs) {
    selectedCourse = course;
    dispatch({ type: 'SELECT_MODE', screen: 'offline', mode: course, nowMs });
    courseStage?.setCourse(course);
    find('[data-key="ok"]').focus();
  }

  function tap(button, nowMs) {
    nowMs = modelNow(nowMs);
    if (state.screen !== 'menu') {
      dispatch({ type: 'PRESS_BUTTON', button, nowMs });
    } else if (button === 'ok') {
      chooseCourse(selectedCourse, nowMs);
    } else {
      const direction = button === 'left' ? -1 : 1;
      const next = COURSE_ORDER.indexOf(selectedCourse) + direction + COURSE_ORDER.length;
      selectedCourse = COURSE_ORDER[next % COURSE_ORDER.length];
      renderState();
      renderFace(performance.now());
    }
  }

  function scheduleTick() {
    if (frame !== null) return;
    if (gesture || state.phase === 'running' || state.saving || state.stopPromptUntil !== null) {
      frame = requestAnimationFrame(() => {
        frame = null;
        const nowMs = modelNow();
        if (gesture && nowMs - gesture.startedAt >= HOLD_MS) endGesture(nowMs);
        dispatch({ type: 'TICK', nowMs });
      });
    }
  }

  function startPress(press) {
    dispatch({ type: 'TICK', nowMs: press.startedAt });
    press.holding = !gesture && pressCanHold(press);
    if (press.holding) {
      gesture = press;
      renderFace(performance.now());
      scheduleTick();
    }
  }

  function releasePress(press, endedAt) {
    if (gesture === press) endGesture(endedAt);
    return !press.holding && !press.cancelled && endedAt - press.startedAt < HOLD_MS;
  }

  function cancelGesture() {
    gesture = null;
    renderFace(performance.now());
  }

  function endGesture(nowMs) {
    const press = gesture;
    const { button, startedAt } = press;
    const heldMs = nowMs - startedAt;
    if (heldMs < HOLD_MS || !pressCanHold(press) || !canHold(button)) {
      cancelGesture();
      return;
    }
    gesture = null;
    dispatch({ type: 'HOLD_BUTTON', button, heldMs, nowMs: modelNow(nowMs) });
    if (state.screen === 'menu') find('[data-course="' + selectedCourse + '"]').focus();
  }

  courseStage = mountCourseStage(find('[data-course-stage-host="offline"]'), {
    course: () => state.mode,
    canStart: (snapshot) => snapshot.status === 'paused' || state.screen !== 'menu',
    onPrepare: (nowMs) => {
      if (state.phase === 'finished' || state.phase === 'stopped') {
        dispatch({ type: 'HOLD_BUTTON', button: 'right', heldMs: HOLD_MS, nowMs });
      }
      if (state.mode === 'master' && !state.slaveLinked) dispatch({ type: 'SET_SLAVE_LINK', linked: true });
      dispatch({ type: 'SET_BEAM', beam: 'local', value: 'clear', nowMs });
      dispatch({ type: 'SET_BEAM', beam: 'finish', value: 'clear', nowMs });
      if (state.phase === 'idle') dispatch({ type: 'PRESS_BUTTON', button: 'ok', nowMs });
      return state.phase === 'armed';
    },
    onBeam: (event, nowMs) => dispatch({ type: 'SET_BEAM', beam: event.beam, value: event.value, nowMs }),
    onTick: (nowMs) => dispatch({ type: 'TICK', nowMs }),
  });

  for (const key of all('[data-key]')) {
    const button = key.dataset.key;
    key.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      pointerPress = { button, pointerId: event.pointerId, startedAt: event.timeStamp };
      startPress(pointerPress);
    });
    key.addEventListener('pointerup', (event) => {
      if (pointerPress?.pointerId === event.pointerId && pointerPress.button === button) {
        pointerPress.releasedAt = event.timeStamp;
        pointerPress.tap = releasePress(pointerPress, event.timeStamp);
      }
    });
    const cancelPointer = (event) => {
      if (pointerPress?.pointerId !== event.pointerId || pointerPress.releasedAt !== undefined) return;
      pointerPress.cancelled = true;
      if (gesture === pointerPress) cancelGesture();
    };
    key.addEventListener('pointerleave', cancelPointer);
    key.addEventListener('pointercancel', cancelPointer);
    key.addEventListener('lostpointercapture', cancelPointer);
    key.addEventListener('pointermove', (event) => {
      if (pointerPress?.pointerId !== event.pointerId) return;
      const { left, right, top, bottom } = key.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
        cancelPointer(event);
      }
    });
    key.addEventListener('click', (event) => {
      if (event.detail === 0) {
        tap(button, event.timeStamp);
      } else if (pointerPress?.button === button) {
        const press = pointerPress;
        pointerPress = null;
        if (press.tap) tap(button, press.releasedAt);
      }
    });

    key.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat && !keyboardPress) {
        keyboardPress = { button, key: event.key, startedAt: event.timeStamp };
        startPress(keyboardPress);
      }
    });
    key.addEventListener('keyup', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (keyboardPress?.button !== button || keyboardPress.key !== event.key) return;
      const press = keyboardPress;
      keyboardPress = null;
      if (releasePress(press, event.timeStamp)) tap(button, event.timeStamp);
    });
    key.addEventListener('blur', () => {
      if (keyboardPress?.button !== button) return;
      if (gesture === keyboardPress) cancelGesture();
      keyboardPress = null;
    });
    key.addEventListener('contextmenu', (event) => {
      if (pointerPress?.button === button && pointerPress.releasedAt === undefined) event.preventDefault();
    });
  }

  for (const button of courseButtons) {
    button.addEventListener('click', (event) => chooseCourse(button.dataset.course, event.timeStamp));
  }
  for (const button of beamButtons) {
    button.addEventListener('click', (event) => {
      dispatch({
        type: 'SET_BEAM',
        beam: button.dataset.beam,
        value: button.dataset.beamValue,
        nowMs: modelNow(event.timeStamp),
      });
    });
  }
  find('[data-link-toggle]').addEventListener('click', () => {
    dispatch({ type: 'SET_SLAVE_LINK', linked: !state.slaveLinked });
  });
  for (const button of guidanceButtons) {
    button.addEventListener('click', () => {
      guided = button.dataset.guidance === 'guided';
      renderState();
    });
  }

  function cancelInputs() {
    keyboardPress = null;
    pointerPress = null;
    if (gesture) cancelGesture();
  }

  function selectTab(current) {
    cancelInputs();
    cancelOnlineHold();
    for (const tab of tabs) {
      const selected = tab === current;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(selected));
      find('#' + tab.getAttribute('aria-controls')).hidden = !selected;
    }
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let target;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') target = tabs[1 - index];
      if (event.key === 'Home') target = tabs[0];
      if (event.key === 'End') target = tabs.at(-1);
      if (!target) return;
      event.preventDefault();
      selectTab(target);
      target.focus();
    });
  }
  window.addEventListener('blur', cancelInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelInputs();
  });
  reducedMotion.addEventListener('change', () => renderFace(performance.now()));

  const cancelOnlineHold = mountOnline(root.querySelector('#agi-online-panel'));
  renderState();
  renderFace(performance.now());
  selectTab(tabs[0]);
  find('[role="tablist"]').hidden = false;
}

function onlineBeamControls(beam, label) {
  return '<div class="sim-beam" role="group" aria-label="' + label + '" data-online-beam-group="' + beam + '">' +
    '<strong>' + label + '</strong><div class="sim-segment">' +
    '<button type="button" aria-pressed="true" data-online-beam="' + beam + '" data-beam-value="clear">CLEAR</button>' +
    '<button type="button" aria-pressed="false" data-online-beam="' + beam + '" data-beam-value="blocked">BLOCKED</button>' +
    '</div></div>';
}

function onlineAttemptFields(context) {
  return '<div class="sim-online-fields">' +
    '<div class="sim-online-field"><label for="agi-team-' + context + '">Team</label>' +
      '<select id="agi-team-' + context + '" data-online-team><option value="">Select a team</option></select></div>' +
    '<div class="sim-online-field"><label for="agi-run-' + context + '">Run</label>' +
      '<select id="agi-run-' + context + '" data-online-run><option value="1">Run 1</option><option value="2">Run 2</option></select></div>' +
    '</div>';
}

function signatureFields(index) {
  return '<div class="sim-signature"><label>Referee ' + index + ' name<input type="text" maxlength="100" data-signature-name></label>' +
    '<canvas width="560" height="160" tabindex="0" aria-label="Referee ' + index + ' signature pad" ' +
    'aria-describedby="agi-signature-help" data-signature-pad></canvas>' +
    '<div class="sim-signature-footer"><span data-signature-state>Signature needed</span>' +
    '<button type="button" aria-label="Clear Referee ' + index + ' signature" data-signature-clear>Clear</button></div></div>';
}

function mountOnline(panel) {
  panel.innerHTML = ONLINE_MARKUP;
  const find = (selector) => panel.querySelector(selector);
  const all = (selector) => [...panel.querySelectorAll(selector)];
  const show = (selector, visible) => { find(selector).hidden = !visible; };
  const text = (selector, value) => setText(find(selector), value);
  const disabled = (selector, value) => { find(selector).disabled = value; };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const teamSelects = all('[data-online-team]');
  const runSelects = all('[data-online-run]');
  const beamButtons = all('[data-online-beam]');
  const nav = all('[data-online-nav]');
  const lcd = all('[data-online-lcd-row]');
  const clocks = all('[data-online-clock]');
  const exitButton = find('[data-online-exit]');
  const status = find('[data-online-status]');
  const controls = all('[data-online-pane]');
  let state = createInitialState();
  let frame = null;
  let exitHold = null;
  let exitAllowedAt = null;
  let screen = 'timer';
  let wifiSettings = false;
  let confirmation = null;
  let tableEvent = null;
  let rosterKey = '';
  let liveTableEvent = null;
  let liveQueue = '';
  let courseStage = null;
  const canExit = () => !state.online?.preview && ['credentials', 'connected'].includes(state.online?.wifi) &&
    reduce(state, { type: 'HOLD_BUTTON', button: 'left', heldMs: ONLINE_EXIT_MS }).screen === 'menu';

  function lcdFace(nowMs) {
    const wifi = state.online?.wifi;
    const running = state.phase === 'running';
    const ms = motion.matches && running ? Math.floor(state.elapsedMs / 1000) * 1000 : state.elapsedMs;
    const elapsed = formatElapsed(ms);
    let first = 'Select mode';
    let second = 'Online Mode';
    if (wifi === 'starting') {
      first = 'Starting WiFi';
      const progress = 1 - (state.online.wifiReadyAt - nowMs) / PRACTICE_WIFI.startupMs;
      second = progressBar('', progress, motion.matches);
    } else if (wifi === 'credentials') {
      first = 'SSID ' + PRACTICE_WIFI.ssid;
      second = 'PASS ' + PRACTICE_WIFI.password;
    } else if (wifi === 'connected') {
      first = state.phase === 'idle' ? 'Ready to arm' : elapsed;
      second = state.stopPromptUntil !== null ? 'STOP?  YES    NO' :
        state.phase === 'idle' ? elapsed : LCD_STATUS[state.phase];
    }
    if (exitHold) {
      first = 'Exiting Online';
      second = progressBar('Exit ', (nowMs - exitHold.startedAt) / ONLINE_EXIT_MS, motion.matches);
    }
    setText(lcd[0], first.padEnd(16));
    setText(lcd[1], second.padEnd(16));
    for (const clock of clocks) setText(clock, elapsed);
  }

  function render() {
    const { online, phase } = state;
    const view = selectOnline(state);
    const connected = online?.wifi === 'connected';
    const credentials = online?.wifi === 'credentials';
    const role = online?.role;
    const referee = Boolean(online?.referee);
    const ready = phase === 'idle' && !online?.preview;
    const prompt = state.stopPromptUntil !== null;
    const runner = view?.runner;
    const hasPreview = Boolean(online?.preview);
    find('[data-online-phone]').dataset.view = referee ? 'referee' : 'onboarding';
    show('[data-online-start]', !online);
    for (const key of all('[data-online-key]')) key.hidden = !online;
    exitButton.disabled = !canExit();
    show('[data-online-exit-hint]', !exitButton.hidden);
    text('[data-online-exit-hint]', exitButton.disabled ? 'Exit becomes available when timing and saving are complete.'
      : 'Hold Left for five seconds to leave Online Mode.');
    show('[data-online-beams]', referee);
    courseStage?.setCourse(state.mode);
    show('[data-online-beam-group="finish"]', state.mode === 'external');
    for (const beamButton of beamButtons) {
      const value = beamButton.dataset.onlineBeam === 'local' ? state.localBeam : state.finishBeam;
      beamButton.setAttribute('aria-pressed', String(beamButton.dataset.beamValue === value));
    }
    const coach = selectCoach(state);
    text('[data-online-beam-help]', state.earlyFinish || coach.title.startsWith('Clear ') ? coach.body : '');
    show('[data-online-wifi-wait]', !connected && !credentials);
    text('[data-online-wifi-wait]', online ? 'Wait for the hotspot credentials on the LCD.' : 'Start Online Mode on the AGI front panel.');
    show('[data-online-wifi-settings]', credentials && !wifiSettings);
    show('[data-online-wifi-form]', credentials && wifiSettings);
    show('[data-online-role-picker]', connected && role === null);
    show('[data-online-pin-form]', connected && role === 'referee' && !referee);
    show('[data-online-return-role]', connected && Boolean(role) && !referee);
    show('[data-online-spectator-role]', connected && role === 'spectator');
    text('[data-online-message]', online?.message ?? '');
    show('[data-online-referee]', referee);
    for (const button of nav) button.setAttribute('aria-pressed', String(screen === button.dataset.onlineNav));
    for (const pane of controls) pane.hidden = screen !== pane.dataset.onlinePane;
    if (referee) {
      renderReferee(view, { ready, prompt });
    }
    renderLive(online, view);
    show('[data-online-preview]', hasPreview);
    if (hasPreview) {
      text('[data-online-preview-status]', view.previewFinalized ? 'FINALIZED EVENT RECORD' : 'DRAFT — NOT OFFICIAL');
      find('[data-online-preview-status]').dataset.finalized = String(view.previewFinalized);
      text('[data-online-preview-event]', view.event.name);
      text('[data-online-preview-id]', view.event.id);
      text('[data-online-generated]', practiceDate(online.preview.generatedAt));
      disabled('[data-online-preview-official]', !view.previewFinalized);
      if (!view.previewFinalized) show('[data-online-preview-confirmed]', false);
    }
  }

  function renderReferee(view, { ready, prompt }) {
    const { online, phase } = state;
    const { runner, event, standings } = view;
    text('[data-online-event-name]', event.name);
    text('[data-online-current-team]', runner?.name ?? 'No team selected');
    text('[data-online-run-detail]', runner
      ? 'Run ' + runner.run + ' · ' + (state.mode === 'external' ? 'Open Loop Master' : 'Closed Loop')
      : (state.mode === 'external' ? 'Open Loop Master' : 'Closed Loop'));
    find('[data-online-run-head]').dataset.phase = online.finalized ? 'finished' : phase;
    setText(status, online.finalized ? 'Official result' : prompt ? 'STOP? Confirm stop or keep timing.' : phase === 'idle' ? 'Ready' : ONLINE_LABEL[phase]);
    for (const select of teamSelects) {
      if (select.options.length === 1) {
        for (const team of event.teams) select.add(new Option(team.name, team.id));
      }
      select.value = runner?.teamId ?? '';
      select.disabled = !ready;
    }
    for (const select of runSelects) {
      select.value = String(runner?.run ?? 1);
      select.disabled = !ready || !runner;
    }
    const eventPicker = find('[data-online-event]');
    eventPicker.value = online.eventKey;
    eventPicker.disabled = !ready;
    const timing = find('[data-online-timing]');
    timing.disabled = !ready;
    disabled('[data-online-apply]', !ready);
    show('[data-online-locked]', !ready);
    const publish = find('[data-online-publish]');
    publish.checked = online.live;
    publish.disabled = !ready;
    show('[data-online-arm]', ready);
    disabled('[data-online-arm]', !runner || Boolean(runner.saved && !online.rerun));
    text('[data-online-saved-slot]', runner?.saved && ready
      ? 'Saved time ' + formatElapsed(runner.saved.elapsedMs) + '. Open Teams to rerun or delete it.' : '');
    show('[data-online-disarm]', phase === 'armed');
    show('[data-online-stop]', phase === 'running' && !prompt);
    show('[data-online-confirm-stop]', phase === 'running' && prompt);
    show('[data-online-keep-timing]', phase === 'running' && prompt);
    show('[data-online-reset]', ['finished', 'stopped'].includes(phase) && !online.finalized);
    show('[data-online-finalize]', phase === 'finished' && !online.finalized);
    show('[data-online-next]', phase === 'finished' && online.finalized);
    disabled('[data-online-rerun]', !ready || !runner?.saved);
    disabled('[data-online-delete]', !ready || !runner?.saved);
    text('[data-online-standings-title]', view.complete ? 'Final standings' : 'Standings');
    const savedRuns = event.teams.reduce((total, team) => total + team.runs.filter(Boolean).length, 0);
    text('[data-online-runs-saved]', savedRuns + ' of ' + (event.teams.length * 2) + ' runs saved');
    disabled('[data-online-export]', !ready || !view.complete);
    text('[data-online-export-help]', view.complete ? (ready ? '' : 'Tap Next run and wait for Ready before signing.')
      : 'Finalize both attempts for every team to export. The completed sample in Teams is ready to sign.');
    show('[data-online-confirmation]', confirmation !== null);
    if (confirmation) {
      text('[data-online-confirm-question]', correctionPrompt(confirmation, runner, state.result));
      text('[data-online-confirm-apply]', CONFIRM_ONLINE[confirmation]);
    }
    const eventChanged = event !== tableEvent;
    if (eventChanged) {
      tableEvent = event;
      fillPracticeTable(find('[data-online-standings]'), standings, true);
      fillPracticeTable(find('[data-online-tally]'), standings, true);
    }
    const nextRosterKey = event.id + ':' + (runner?.teamId ?? '') + ':' + (runner?.run ?? '');
    if (nextRosterKey !== rosterKey || eventChanged) {
      rosterKey = nextRosterKey;
      fillTeamRoster(find('[data-online-teams]'), event, runner);
    }
  }

  function renderLive(online, view) {
    const spectatorConnected = online?.spectator === 'connected';
    const published = Boolean(spectatorConnected && online?.live);
    show('[data-online-live-join]', !spectatorConnected && online?.wifi === 'connected');
    show('[data-online-live-leave]', spectatorConnected);
    show('[data-online-other-referee]', Boolean(online?.referee));
    show('[data-online-live-feed]', published);
    show('[data-online-live-phase]', !published);
    const phase = published ? (online.finalized ? 'Official result' : ONLINE_LABEL[state.phase]) :
      online?.spectator === 'lost' ? 'Connection lost' : 'Waiting for referee';
    text('[data-online-live-phase]', phase);
    text('[data-online-live-stage]', phase);
    text('[data-online-live-event]', view?.event.name ?? '');
    const livePanel = find('[data-online-live-panel]');
    livePanel.dataset.state = published ? (state.phase === 'saving' ? 'finished' : state.phase) : 'waiting';
    show('[data-online-live-track]', published && state.phase === 'running');
    if (!published) return;
    const runner = view.runner;
    text('[data-online-live-runner]', runner ? runner.name : 'No attempt selected');
    text('[data-online-live-run-detail]', runner ? 'Run ' + runner.run : '');
    text('[data-online-live-rank]', view.rankKind
      ? (view.rankKind === 'official' ? 'Official rank ' : 'Provisional rank ') + view.rank : '');
    text('[data-online-live-review]', view.rankKind === 'provisional' ? 'Awaiting referee finalization' : '');
    const queue = view.queue.map((attempt) => attempt.name + ' · Run ' + attempt.run);
    if (queue.join('|') !== liveQueue) {
      liveQueue = queue.join('|');
      find('[data-online-live-queue]').replaceChildren(...queue.map((name) => {
        const row = document.createElement('li');
        row.textContent = name;
        return row;
      }));
    }
    show('[data-online-empty-queue]', queue.length === 0);
    if (view.event !== liveTableEvent) {
      liveTableEvent = view.event;
      fillPracticeTable(find('[data-online-live-standings]'), view.standings.filter((row) => row.rank !== null).slice(0, 10));
    }
  }

  function dispatch(action) {
    const previous = state;
    state = reduce(state, action);
    const changed = previous !== state && (action.type !== 'TICK' || previous.online !== state.online ||
      previous.phase !== state.phase || previous.stopPromptUntil !== state.stopPromptUntil);
    if (changed) {
      exitAllowedAt = canExit() ? exitAllowedAt ?? previous.saving?.readyAt ?? action.nowMs ?? performance.now() : null;
      if (exitAllowedAt === null) exitHold = null;
      render();
    }
    lcdFace(performance.now());
    if (frame === null && (exitHold || state.online?.wifi === 'starting' || state.phase === 'running' ||
        state.saving || state.stopPromptUntil !== null)) {
      frame = requestAnimationFrame(() => {
        frame = null;
        const nowMs = courseStage?.now(performance.now()) ?? performance.now();
        if (exitHold && nowMs - exitHold.startedAt >= ONLINE_EXIT_MS) finishExit(nowMs);
        dispatch({ type: 'TICK', nowMs });
      });
    }
  }

  function action(name, values = {}) {
    const requestedNow = values.nowMs ?? performance.now();
    dispatch({ type: 'ONLINE_' + name, ...values, nowMs: courseStage?.now(requestedNow) ?? requestedNow });
  }

  courseStage = mountCourseStage(find('[data-course-stage-host="online"]'), {
    course: () => state.mode,
    canStart: (snapshot) => {
      if (snapshot.status === 'paused') return true;
      const runner = selectOnline(state)?.runner;
      const readyAttempt = state.phase === 'armed' || (state.phase === 'idle' && runner && (!runner.saved || state.online.rerun));
      return Boolean(state.online?.referee && readyAttempt);
    },
    onPrepare: (nowMs) => {
      dispatch({ type: 'SET_BEAM', beam: 'local', value: 'clear', nowMs });
      dispatch({ type: 'SET_BEAM', beam: 'finish', value: 'clear', nowMs });
      if (state.phase === 'idle') dispatch({ type: 'ONLINE_ARM', nowMs });
      return state.phase === 'armed';
    },
    onBeam: (event, nowMs) => dispatch({ type: 'SET_BEAM', beam: event.beam, value: event.value, nowMs }),
    onTick: (nowMs) => dispatch({ type: 'TICK', nowMs }),
  });

  function showPane(name) {
    screen = name;
    confirmation = null;
    render();
  }

  const simpleActions = {
    disarm: 'DISARM', stop: 'STOP', 'confirm-stop': 'CONFIRM_STOP', 'keep-timing': 'KEEP_TIMING',
    finalize: 'FINALIZE', next: 'NEXT', 'other-referee': 'SIGN_IN',
  };
  panel.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.onlineBeam) {
      dispatch({ type: 'SET_BEAM', beam: button.dataset.onlineBeam, value: button.dataset.beamValue,
        nowMs: courseStage?.now(event.timeStamp) ?? event.timeStamp });
      return;
    }
    if (button.dataset.onlineNav) {
      showPane(button.dataset.onlineNav);
      return;
    }
    if (button.dataset.roleChoice) {
      action('ROLE', { role: button.dataset.roleChoice });
      return;
    }
    const change = button.dataset.onlineAction;
    if (Object.hasOwn(simpleActions, change)) {
      action(simpleActions[change], { nowMs: event.timeStamp, wallTimeMs: Date.now() });
      return;
    }
    switch (change) {
      case 'start':
        action('START', { nowMs: event.timeStamp });
        break;
      case 'wifi':
        wifiSettings = true;
        render();
        find('[data-online-wifi-password]').focus();
        break;
      case 'return-role':
        action('ROLE', { role: null });
        break;
      case 'join-live':
      case 'leave-live':
        action('SPECTATOR', { connected: change === 'join-live' });
        break;
      case 'apply':
        action('TIMING', { mode: find('[data-online-timing]').value });
        break;
      case 'arm':
        if (state.online?.rerun) openConfirmation('rerun');
        else action('ARM', { nowMs: event.timeStamp });
        break;
      case 'rerun':
        action('RERUN');
        showPane('timer');
        find('[data-online-arm]').focus();
        break;
      case 'reset':
        openConfirmation('discard');
        break;
      case 'delete':
        openConfirmation('delete');
        break;
      case 'cancel':
        confirmation = null;
        render();
        break;
      case 'confirm':
        confirmPending(event.timeStamp);
        break;
      case 'export':
        action('OPEN_RESULTS', { wallTimeMs: Date.now() });
        if (state.online?.preview) {
          for (const reset of signatures) reset();
          find('[data-online-preview]').focus();
        }
        break;
      case 'close-preview':
        action('CLOSE_RESULTS');
        find('[data-online-export]').focus();
        break;
      case 'preview-official':
        show('[data-online-preview-confirmed]', true);
        find('[data-online-preview-status]').focus();
        break;
    }
  });

  function openConfirmation(kind) {
    confirmation = kind;
    render();
    find('[data-online-confirm-apply]').focus();
  }

  function closeConfirmation() {
    confirmation = null;
    show('[data-online-confirmation]', false);
  }

  function confirmPending(nowMs) {
    const pending = confirmation;
    confirmation = null;
    if (pending === 'rerun') action('ARM', { confirmRerun: true, nowMs });
    if (pending === 'discard') action('DISCARD');
    if (pending === 'delete') action('DELETE_TIME');
    render();
  }

  for (const select of [...teamSelects, ...runSelects]) {
    select.addEventListener('change', () => {
      const fields = select.closest('.sim-online-fields');
      closeConfirmation();
      action('SELECT_ATTEMPT', {
        teamId: fields.querySelector('[data-online-team]').value,
        run: Number(fields.querySelector('[data-online-run]').value),
      });
    });
  }
  find('[data-online-event]').addEventListener('change', (event) => {
    closeConfirmation();
    action('SELECT_EVENT', { event: event.target.value });
  });
  find('[data-online-publish]').addEventListener('change', (event) => action('PUBLISH', { enabled: event.target.checked }));
  find('[data-online-wifi-form]').addEventListener('submit', (event) => {
    event.preventDefault();
    action('CONNECT', { password: find('[data-online-wifi-password]').value });
    if (state.online.wifi === 'connected') {
      find('[data-online-wifi-password]').value = '';
      find('[data-role-choice="referee"]').focus();
    }
  });
  find('[data-online-pin-form]').addEventListener('submit', (event) => {
    event.preventDefault();
    action('SIGN_IN', { pin: find('[data-online-pin]').value });
    if (state.online.referee) {
      find('[data-online-pin]').value = '';
      nav[0].focus();
    }
  });

  function cancelExit() {
    if (!exitHold) return;
    exitHold = null;
    lcdFace(performance.now());
  }

  function startExit(event, input) {
    if (exitHold || exitAllowedAt === null || event.timeStamp < exitAllowedAt || !canExit()) return;
    exitHold = { ...input, startedAt: event.timeStamp };
    dispatch({ type: 'TICK', nowMs: performance.now() });
  }

  function finishExit(nowMs) {
    if (!exitHold) return;
    const heldMs = nowMs - exitHold.startedAt;
    const eligible = canExit() && exitAllowedAt !== null && exitHold.startedAt >= exitAllowedAt;
    cancelExit();
    if (!eligible || heldMs < ONLINE_EXIT_MS) return;
    wifiSettings = false;
    showPane('timer');
    dispatch({ type: 'HOLD_BUTTON', button: 'left', heldMs, nowMs });
    find('[data-online-start]').focus();
  }

  exitButton.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    startExit(event, { pointer: event.pointerId });
  });
  exitButton.addEventListener('pointerup', (event) => {
    if (exitHold?.pointer === event.pointerId) finishExit(event.timeStamp);
  });
  exitButton.addEventListener('pointermove', (event) => {
    if (exitHold?.pointer !== event.pointerId) return;
    const rect = exitButton.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) cancelExit();
  });
  for (const type of ['pointercancel', 'pointerleave', 'lostpointercapture']) {
    exitButton.addEventListener(type, (event) => {
      if (exitHold?.pointer === event.pointerId) cancelExit();
    });
  }
  exitButton.addEventListener('keydown', (event) => {
    if (![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) startExit(event, { key: event.key });
  });
  exitButton.addEventListener('keyup', (event) => {
    if (exitHold?.key === event.key) finishExit(event.timeStamp);
  });
  exitButton.addEventListener('blur', () => {
    if (exitHold?.key) cancelExit();
  });
  exitButton.addEventListener('contextmenu', (event) => {
    if (exitHold) event.preventDefault();
  });
  window.addEventListener('blur', cancelExit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelExit();
  });

  const signatures = all('.sim-signature').map((section, index) => mountSignature(section, {
    name: (name) => action('SET_NAME', { index, name }),
    signed: (signed) => action('SET_SIGNATURE', { index, signed }),
  }));
  render();
  lcdFace(performance.now());
  return cancelExit;
}

function progressBar(label, progress, reducedMotion) {
  const cells = 16 - label.length;
  const portion = Math.min(1, Math.max(0, progress));
  const filled = Math.floor((reducedMotion ? Math.floor(portion * 4) / 4 : portion) * cells);
  return label + '█'.repeat(filled) + '-'.repeat(cells - filled);
}

function practiceDate(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

function fillPracticeTable(body, rows, full = false) {
  body.replaceChildren(...rows.map((team) => {
    const row = document.createElement('tr');
    const duration = (value) => value == null ? '—' : formatElapsed(value);
    const timestamp = (run) => run ? practiceDate(run.finalizedAt) : '—';
    const [first, second] = team.runs;
    const values = [team.rank ?? '—', team.name];
    if (full) values.push(duration(first?.elapsedMs), timestamp(first), duration(second?.elapsedMs), timestamp(second));
    values.push(duration(team.bestMs));
    if (full) values.push(first && second ? 'Final' : 'Pending');
    values.forEach((value, index) => {
      const cell = document.createElement(index === 1 ? 'th' : 'td');
      if (index === 1) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  }));
}

function fillTeamRoster(body, event, runner) {
  body.replaceChildren(...event.teams.map((team, index) => {
    const row = document.createElement('tr');
    row.dataset.selected = String(team.id === runner?.teamId);
    const values = [index + 1, team.name, ...team.runs.map((run) => run ? formatElapsed(run.elapsedMs) : '—')];
    values.forEach((value, position) => {
      const cell = document.createElement(position === 1 ? 'th' : 'td');
      if (position === 1) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  }));
}

function mountSignature(section, update) {
  const canvas = section.querySelector('[data-signature-pad]');
  const name = section.querySelector('[data-signature-name]');
  const label = section.querySelector('[data-signature-state]');
  const pen = canvas.getContext('2d');
  pen.strokeStyle = '#171719';
  pen.lineWidth = 3;
  pen.lineJoin = 'round';
  pen.lineCap = 'round';
  let signed = false;
  let penDown = false;
  let pointer = null;
  const start = { x: 30, y: 65 };
  let position = start;
  const coordinates = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  function draw(next) {
    if (position.x === next.x && position.y === next.y) return;
    pen.beginPath();
    pen.moveTo(position.x, position.y);
    pen.lineTo(next.x, next.y);
    pen.stroke();
    position = next;
    if (!signed) {
      signed = true;
      setText(label, 'Signature added');
      update.signed(true);
    }
  }

  function clear() {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    position = start;
    penDown = false;
    pointer = null;
    signed = false;
    setText(label, 'Signature needed');
    update.signed(false);
  }

  name.addEventListener('input', () => update.name(name.value));
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    position = coordinates(event);
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer === event.pointerId) draw(coordinates(event));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => {
      if (pointer === event.pointerId) pointer = null;
    });
  }
  canvas.addEventListener('keydown', (event) => {
    if (event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) penDown = !penDown;
      return;
    }
    const next = {
      ArrowLeft: { x: Math.max(2, position.x - 10), y: position.y },
      ArrowRight: { x: Math.min(canvas.width - 2, position.x + 10), y: position.y },
      ArrowUp: { x: position.x, y: Math.max(2, position.y - 10) },
      ArrowDown: { x: position.x, y: Math.min(canvas.height - 2, position.y + 10) },
    }[event.key];
    if (!next) return;
    event.preventDefault();
    if (penDown) draw(next);
    else position = next;
  });
  canvas.addEventListener('blur', () => { penDown = false; });
  section.querySelector('[data-signature-clear]').addEventListener('click', clear);
  return () => {
    name.value = '';
    clear();
  };
}

const CONFIRM_ONLINE = {
  rerun: 'Arm for rerun',
  discard: 'Discard result',
  delete: 'Delete time',
};

function correctionPrompt(kind, runner, result) {
  const attempt = runner.name + ', Run ' + runner.run;
  if (kind === 'discard') {
    return 'Discard the device result for ' + attempt + ' (' + formatElapsed(result.elapsedMs) + ')?';
  }
  const saved = formatElapsed(runner.saved.elapsedMs);
  return kind === 'rerun'
    ? 'Rerun ' + attempt + '? Its saved time of ' + saved + ' stays in the standings until you finalize its replacement.'
    : 'Remove the saved time for ' + attempt + ' (' + saved + ')?';
}

const TALLY_COLUMNS = ['Rank', 'Team', 'Run 1', 'Run 1 finalized', 'Run 2', 'Run 2 finalized', 'Best', 'Status']
  .map((label) => '<th scope="col">' + label + '</th>').join('');

const GUIDE_LOGO = new URL('../images/twentynine-robotics-logo.svg', import.meta.url).href;
const AGI_MARK = '<span class="sim-agi-mark" role="img" aria-label="AGI">' +
  ['abcefg', 'acdefg', 'adul'].map((segments) => '<span class="sim-agi-digit" aria-hidden="true">' +
    [...segments].map((segment) => '<i class="' + segment + '"></i>').join('') + '</span>').join('') + '</span>';

const ONLINE_MARKUP = [
  '<div class="sim-workbench sim-online-workbench">',
    '<div class="sim-controls">',
      '<div class="sim-device" role="group" aria-label="Online AGI front panel">',
        '<p class="sim-device-name">AGI <span>Line Tracing Timer</span></p>',
        '<div class="sim-lcd" role="group" aria-label="Online 1602 LCD">',
          '<span data-online-lcd-row>Select mode</span><span data-online-lcd-row>Online Mode</span>',
        '</div>',
        '<button class="sim-online-start" type="button" data-online-action="start" data-online-start>Start Wi-Fi</button>',
        '<div class="sim-keys"><button type="button" data-online-key="left" data-online-exit aria-describedby="agi-online-exit-help" hidden>Left</button>' +
          '<button type="button" data-online-key="ok" disabled hidden>OK</button><button type="button" data-online-key="right" disabled hidden>Right</button></div>',
        '<p class="sim-key-help" id="agi-online-exit-help" data-online-exit-hint hidden></p>',
      '</div>',
      '<div class="sim-group" data-online-beams hidden>',
        '<div data-course-stage-host="online"></div>',
        '<details class="sim-beam-diagnostics"><summary>Beam diagnostics</summary><div class="sim-beam-diagnostics__body">',
        onlineBeamControls('local', 'Local start beam'),
        onlineBeamControls('finish', 'External finish beam (SIG1)'),
        '<p class="sim-hardware-note" data-online-beam-help></p>',
        '</div></details>',
      '</div>',
    '</div>',
    '<section class="sim-online-phone" aria-label="Referee phone practice" data-online-phone>',
      '<p class="sim-phone-label">Released v1.0.0 referee app practice</p>',
      '<p data-online-wifi-wait>Start Online Mode on the AGI front panel.</p>',
      '<button type="button" data-online-action="wifi" data-online-wifi-settings hidden>Open Wi-Fi settings</button>',
      '<form class="sim-online-form" data-online-wifi-form hidden>',
        '<strong>Hotspot ' + PRACTICE_WIFI.ssid + '</strong>',
        '<label>Wi-Fi password<input type="text" autocomplete="off" autocapitalize="off" data-online-wifi-password required></label>',
        '<p>If your phone reports no internet on AGI Wi-Fi, choose to stay connected.</p>',
        '<button type="submit">Connect</button>',
      '</form>',
      '<div class="sim-online-form" data-online-role-picker hidden>',
        '<p class="sim-heading">Choose your role</p>',
        '<div class="sim-segment">',
          '<button type="button" data-role-choice="referee">Enter as referee</button>',
          '<button type="button" data-role-choice="spectator">Enter as spectator</button>',
        '</div>',
      '</div>',
      '<form class="sim-online-form" data-online-pin-form hidden>',
        '<label>Referee PIN<input type="text" autocomplete="off" autocapitalize="characters" maxlength="12" required data-online-pin></label>',
        '<p>The practice PIN is the four characters after AGI_ on the LCD.</p>',
        '<button type="submit">Sign in</button>',
      '</form>',
      '<p data-online-spectator-role hidden>Follow the race on the AGI Live practice screen below.</p>',
      '<button type="button" data-online-action="return-role" data-online-return-role hidden>Choose your role</button>',
      '<p class="sim-online-message" role="status" aria-atomic="true" data-online-message></p>',
      '<div class="sim-online-referee" data-online-referee hidden>',
        '<header class="sim-phone-masthead">',
          '<div class="sim-phone-brand">', AGI_MARK, '<span>Line Tracing Timer</span></div>',
          '<span class="sim-about-icon" aria-label="About">i</span>',
        '</header>',
        '<div class="sim-segment sim-referee-nav" role="group" aria-label="Referee navigation">',
          '<button type="button" data-online-nav="timer" aria-pressed="true">Timer</button>',
          '<button type="button" data-online-nav="teams" aria-pressed="false">Teams</button>',
          '<button type="button" data-online-nav="standings" aria-pressed="false">Standings</button>',
          '<button type="button" data-online-nav="device" aria-pressed="false">Device</button>',
        '</div>',
        '<div class="sim-release-inner">',
        '<section class="sim-online-pane" aria-label="Timer controls" data-online-pane="timer">',
          '<div class="sim-release-run-head" data-online-run-head>',
            '<span class="sim-release-race-status" role="status" aria-atomic="true" data-online-status>Ready</span>',
            '<h3 data-online-event-name></h3>',
            '<p data-online-run-detail>Run 1 · Closed Loop</p>',
            '<strong class="sim-online-time" data-online-clock>00:00.000</strong>',
          '</div>',
          onlineAttemptFields('timer'),
          '<p data-online-saved-slot></p>',
          '<div class="sim-segment">',
            '<button type="button" data-online-action="arm" data-online-arm>Arm timer</button>',
            '<button type="button" data-online-action="disarm" data-online-disarm hidden>Disarm</button>',
            '<button type="button" data-online-action="stop" data-online-stop hidden>Stop timer</button>',
            '<button type="button" data-online-action="confirm-stop" data-online-confirm-stop hidden>Confirm stop</button>',
            '<button type="button" data-online-action="keep-timing" data-online-keep-timing hidden>Keep timing</button>',
            '<button type="button" data-online-action="reset" data-online-reset hidden>Reset timer</button>',
            '<button type="button" data-online-action="finalize" data-online-finalize hidden>Finalize time</button>',
            '<button type="button" data-online-action="next" data-online-next hidden>Next run</button>',
          '</div>',
        '</section>',
        '<section class="sim-online-pane" aria-label="Teams and attempts" data-online-pane="teams" hidden>',
          '<div class="sim-release-current-team"><span>Current team</span><strong data-online-current-team>No team selected</strong></div>',
          '<div class="sim-online-field"><label for="agi-practice-event">Practice event</label>',
            '<select id="agi-practice-event" data-online-event><option value="practice">Event in progress</option>',
            '<option value="completed">Completed sample</option></select></div>',
          onlineAttemptFields('teams'),
          '<div class="sim-segment">',
            '<button type="button" data-online-action="rerun" data-online-rerun>Rerun attempt</button>',
            '<button type="button" data-online-action="delete" data-online-delete>Delete saved time</button>',
          '</div>',
          '<div class="sim-table-scroll sim-roster-panel" tabindex="0" role="region" aria-label="Practice team roster">',
            '<table aria-label="Practice teams"><thead><tr><th scope="col">Start</th><th scope="col">Team</th>',
              '<th scope="col">Run 1</th><th scope="col">Run 2</th></tr></thead><tbody data-online-teams></tbody></table>',
          '</div>',
        '</section>',
        '<section class="sim-online-pane" aria-label="Referee standings" data-online-pane="standings" hidden>',
          '<div class="sim-release-standings-title"><h3 data-online-standings-title>Standings</h3>',
            '<button type="button" data-online-action="export" data-online-export>Export</button></div>',
          '<p class="sim-release-progress" data-online-runs-saved></p>',
          '<div class="sim-table-scroll" tabindex="0" role="region" aria-label="Scroll referee standings">',
            '<table aria-label="Event standings"><thead><tr>', TALLY_COLUMNS, '</tr></thead><tbody data-online-standings></tbody></table>',
          '</div>',
          '<p data-online-export-help></p>',
        '</section>',
        '<section class="sim-online-pane" aria-label="Device settings" data-online-pane="device" hidden>',
          '<div class="sim-online-field"><label for="agi-practice-mode">Timing mode</label>',
            '<select id="agi-practice-mode" data-online-timing><option value="closed-loop">Closed Loop</option>',
            '<option value="external">Open Loop Master</option></select></div>',
          '<button type="button" data-online-action="apply" data-online-apply>Apply timing settings</button>',
          '<label class="sim-online-switch"><input type="checkbox" data-online-publish>Publish spectator standings</label>',
          '<p data-online-locked hidden>Return to Ready to change timing settings or publication.</p>',
        '</section>',
        '<div class="sim-online-confirm" data-online-confirmation hidden>',
          '<p data-online-confirm-question></p>',
          '<div class="sim-segment"><button type="button" data-online-action="confirm" data-online-confirm-apply></button>',
          '<button type="button" data-online-action="cancel">Cancel</button></div>',
        '</div>',
        '</div>',
      '</div>',
    '</section>',
  '</div>',
  '<section class="sim-live" role="region" aria-label="AGI Live spectator practice">',
    '<header class="sim-live-header">',
      '<div class="sim-live-brand"><img src="', GUIDE_LOGO, '" alt="Twentynine Robotics" width="44" height="44">',
        '<span><strong>AGI</strong><small>VERSION 1.0.0</small></span></div>',
      '<strong class="sim-live-event" data-online-live-event>AGI Live</strong>',
      '<span class="sim-live-word"><strong>LIVE</strong><small>agi.live</small></span>',
    '</header>',
    '<div class="sim-live-board">',
    '<p class="sim-display-note">The phone and spectator displays can update later over Wi-Fi. AGI’s saved duration stays the same.</p>',
    '<div class="sim-live-actions">',
      '<button type="button" data-online-action="join-live" data-online-live-join hidden>Connect spectator screen</button>',
      '<button type="button" data-online-action="leave-live" data-online-live-leave hidden>Disconnect spectator screen</button>',
      '<button type="button" data-online-action="other-referee" data-online-other-referee hidden>Try a second referee sign-in</button>',
    '</div>',
    '<p class="sim-live-phase" role="status" aria-atomic="true" data-online-live-phase>Waiting for referee</p>',
    '<div class="sim-live-feed" data-online-live-feed hidden>',
      '<article class="sim-live-strip" role="group" aria-label="Current runner" data-online-live-panel>',
        '<span class="sim-live-stage" data-online-live-stage>Ready to arm</span>',
        '<div class="sim-live-runner"><strong data-online-live-runner>No attempt selected</strong><span data-online-live-run-detail></span></div>',
        '<div class="sim-live-result"><span class="sim-online-time" data-online-clock>00:00.000</span>',
          '<svg class="sim-live-track" width="105" height="31" viewBox="0 0 108 33" aria-hidden="true" data-online-live-track hidden>',
            '<path d="M9 9H87Q103 9 103 17Q103 25 88 25H68L60 20L53 29L46 20L39 25H20Q3 25 3 17Q3 12 9 9Z"/><circle r="2.7"/></svg>',
          '<p data-online-live-rank></p><p data-online-live-review></p></div>',
      '</article>',
      '<div class="sim-live-tables">',
      '<div class="sim-live-queue"><strong>Waiting to run</strong>',
        '<ol aria-label="Next five attempts" data-online-live-queue></ol>',
        '<p data-online-empty-queue>No upcoming attempts.</p>',
      '</div>',
      '<div class="sim-live-standings"><strong>Live standings</strong>',
        '<table aria-label="Top ten standings"><thead><tr><th scope="col">Rank</th><th scope="col">Team</th>',
          '<th scope="col">Best</th></tr></thead><tbody data-online-live-standings></tbody></table>',
      '</div>',
      '</div>',
    '</div>',
    '</div>',
  '</section>',
  '<section class="sim-results sim-release-certification" role="region" aria-label="Practice results preview" tabindex="-1" data-online-preview hidden>',
    '<div class="sim-screen-heading">',
      '<h2 class="sim-heading">Practice results preview</h2>',
      '<button type="button" data-online-action="close-preview">Back to standings</button>',
    '</div>',
    '<p class="sim-results-status" role="status" aria-atomic="true" tabindex="-1" data-online-preview-status>DRAFT — NOT OFFICIAL</p>',
    '<div class="sim-results-meta">',
      '<p class="sim-heading" data-online-preview-event></p>',
      '<dl><div><dt>Event ID</dt><dd data-online-preview-id></dd></div>',
      '<div><dt>Generated</dt><dd data-online-generated></dd></div></dl>',
    '</div>',
    '<div class="sim-table-scroll" tabindex="0" role="region" aria-label="Scroll final event tally">',
      '<table aria-label="Final event tally"><thead><tr>', TALLY_COLUMNS, '</tr></thead><tbody data-online-tally></tbody></table>',
    '</div>',
    '<p id="agi-signature-help">Draw with touch or a mouse. On a keyboard, press Space to lower or lift the pen, then use the arrow keys to draw.</p>',
    '<div class="sim-signatures">', signatureFields(1), signatureFields(2), '</div>',
    '<div class="sim-segment"><button type="button" data-online-action="preview-official" data-online-preview-official disabled>Preview official PDF</button></div>',
    '<p data-online-preview-confirmed hidden>Preview ready. On a real referee phone, Save official PDF opens the Android file picker.</p>',
    '<p class="sim-display-note">For practice only. The referees approve the official record in the AGI app.</p>',
  '</section>',
].join('');

const root = document.querySelector('[data-agi-simulator]');
if (root) mountSimulator(root);
