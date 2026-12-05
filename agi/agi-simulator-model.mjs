const OFFLINE_HOLD_MS = 1500;
const ONLINE_EXIT_MS = 5000;
const STOP_PROMPT_MS = 5000;
const NO_STOP_PROMPT = { stopPromptUntil: null, expiredStopDeadline: null };
// Keep the practice save visible for a fixed duration.
const SAVING_MS = 500;
export const PRACTICE_WIFI = Object.freeze({
  ssid: 'AGI_4FD2',
  password: 'AGI-4FD2',
  pin: '4FD2',
  startupMs: 1500,
});
const PRACTICE_TEAMS = [
  ['Switchbacks', 12406, 11842],
  ['North Loop', 12118, 12377],
  ['Amber Circuit', 12560, 12118],
  ['Tracksmiths', 12921, 12503],
  ['Juniper Labs', 13204, 12887],
  ['Kestrel Club', 13615, 13209],
  ['Redwood Racing', 14251, 13709],
  ['Harbor Lines', 14531, 14016],
  ['Apex Makers', 15035, 14592],
  ['Signal Valley', 15283, 14712],
  ['Meadow Robotics', 16230, 15501],
  ['Cobalt Turn', 16849, 15840],
];
const COURSE_NAMES = {
  'closed-loop': 'Closed Loop',
  external: 'External Beam',
  master: 'Master/Slave',
};

export function createInitialState({ minimumLapMs = 2000 } = {}) {
  return {
    screen: 'menu',
    mode: 'closed-loop',
    localBeam: 'clear',
    finishBeam: 'clear',
    slaveLinked: false,
    minimumLapMs,
    completion: { 'closed-loop': false, external: false, master: false },
    ...emptyRun(),
  };
}

function emptyRun() {
  return {
    phase: 'idle',
    startedAt: null,
    elapsedMs: 0,
    result: null,
    saving: null,
    ...NO_STOP_PROMPT,
    earlyFinish: false,
  };
}

export function formatElapsed(ms) {
  const elapsed = Math.max(0, Math.floor(ms));
  const minutes = String(Math.floor(elapsed / 60_000)).padStart(2, '0');
  const seconds = String(Math.floor(elapsed / 1000) % 60).padStart(2, '0');
  const milliseconds = String(elapsed % 1000).padStart(3, '0');
  return minutes + ':' + seconds + '.' + milliseconds;
}

export function reduce(state, action) {
  switch (action.type) {
    case 'SELECT_MODE': {
      const { screen, mode = 'closed-loop' } = action;
      if (
        state.screen !== 'menu' ||
        (screen !== 'offline' && screen !== 'online') ||
        !Object.hasOwn(COURSE_NAMES, mode)
      ) {
        return state;
      }
      return { ...state, screen, mode };
    }
    case 'PRESS_BUTTON':
      return state.online ? state : pressButton(updateTime(state, action.nowMs), action.button, action.nowMs);
    case 'HOLD_BUTTON': {
      const next = holdButton(state, action.button, action.heldMs);
      return state.online && next.screen === 'menu' ? { ...next, online: null } : next;
    }
    case 'SET_BEAM':
      return setBeam(updateTime(state, action.nowMs), action.beam, action.value, action.nowMs);
    case 'SET_SLAVE_LINK':
      return { ...state, slaveLinked: action.linked };
    case 'TICK': {
      const next = updateTime(state, action.nowMs);
      return next.online?.wifi === 'starting' && action.nowMs >= next.online.wifiReadyAt
        ? changeOnline(next, { wifi: 'credentials' }) : next;
    }
    default:
      return reduceOnline(state, action);
  }
}

function practiceEvent(completed) {
  const start = Date.UTC(2026, 11, 3, 1, 12, 18);
  return {
    id: completed ? 'AGI-PRACTICE-4FD2-FINAL' : 'AGI-PRACTICE-4FD2',
    name: completed ? 'Bay Circuit Invitational · Completed sample' : 'Bay Circuit Invitational',
    teams: PRACTICE_TEAMS.map(([name, run1, run2], index) => ({
      id: name.toLowerCase().replaceAll(' ', '-'),
      name,
      runs: [
        completed || index > 0 ? { elapsedMs: run1, finalizedAt: start + index * 180_000 } : null,
        completed || index > 6 ? { elapsedMs: run2, finalizedAt: start + (index + 12) * 180_000 } : null,
      ],
    })),
  };
}

function attempts(event) {
  return [1, 2].flatMap((run) => event.teams.filter((team) => !team.runs[run - 1])
    .map((team) => ({ teamId: team.id, name: team.name, run })));
}

function nextAttempt(event) {
  const first = attempts(event)[0];
  return first ? { teamId: first.teamId, run: first.run } : null;
}

function changeOnline(state, changes) {
  return { ...state, online: { ...state.online, ...changes } };
}

function startOnline(state, nowMs) {
  if (state.screen !== 'menu' || !Number.isFinite(nowMs)) return state;
  const practice = practiceEvent(false);
  return { ...state, ...emptyRun(), screen: 'online', mode: 'closed-loop', localBeam: 'clear', finishBeam: 'clear',
    online: {
      wifi: 'starting', wifiReadyAt: nowMs + PRACTICE_WIFI.startupMs,
      role: null, referee: false, message: '', spectator: 'disconnected', live: false,
      events: { practice, completed: practiceEvent(true) }, eventKey: 'practice', selection: nextAttempt(practice),
      finalized: false, rerun: false, preview: null,
    },
  };
}

function replaceAttempt(event, selection, value) {
  return { ...event, teams: event.teams.map((team) => team.id === selection.teamId
    ? { ...team, runs: team.runs.map((run, index) => index === selection.run - 1 ? value : run) } : team) };
}

function finishOnlineAttempt(state, selection) {
  return changeOnline({ ...state, ...emptyRun() }, { selection, finalized: false, rerun: false });
}

function reduceOnline(state, action) {
  if (action.type === 'ONLINE_START') return startOnline(state, action.nowMs);
  const online = state.online;
  if (!online) return state;

  switch (action.type) {
    case 'ONLINE_CONNECT':
      if (online.wifi !== 'credentials') return state;
      return action.password === PRACTICE_WIFI.password
        ? changeOnline(state, { wifi: 'connected', message: '' })
        : changeOnline(state, { message: 'Incorrect Wi-Fi password.' });
    case 'ONLINE_ROLE':
      if (online.wifi !== 'connected' || online.referee ||
          ![null, 'referee', 'spectator'].includes(action.role)) return state;
      return changeOnline(state, { role: action.role, message: '',
        spectator: action.role === 'spectator' ? 'connected' : online.spectator });
    case 'ONLINE_SIGN_IN':
      if (online.referee) return changeOnline(state, { message: 'Only one referee can sign in at a time.' });
      if (online.wifi !== 'connected' || online.role !== 'referee') return state;
      return typeof action.pin === 'string' && action.pin.trim().toUpperCase() === PRACTICE_WIFI.pin
        ? changeOnline(state, { referee: true, message: '' })
        : changeOnline(state, { message: 'Incorrect referee PIN.' });
    case 'ONLINE_SPECTATOR':
      if (online.wifi !== 'connected') return state;
      return changeOnline(state, { spectator: action.connected ? 'connected' : 'lost' });
    default:
      return online.referee ? refereeAction(state, action) : state;
  }
}

function refereeAction(state, action) {
  const { online } = state;
  const { eventKey, events, selection, rerun, finalized, preview } = online;
  const event = events[eventKey];
  const team = event.teams.find((item) => item.id === selection?.teamId);
  const selectedResult = team?.runs[selection.run - 1];
  const ready = state.phase === 'idle' && !preview;

  switch (action.type) {
    case 'ONLINE_SELECT_EVENT':
      if (!ready || !Object.hasOwn(events, action.event) || action.event === eventKey) return state;
      return changeOnline(state, { eventKey: action.event, selection: nextAttempt(events[action.event]), rerun: false });
    case 'ONLINE_SELECT_ATTEMPT':
      if (!ready || ![1, 2].includes(action.run) || !event.teams.some((item) => item.id === action.teamId)) return state;
      return changeOnline(state, { selection: { teamId: action.teamId, run: action.run }, rerun: false });
    case 'ONLINE_TIMING':
      return ready && ['closed-loop', 'external'].includes(action.mode) ? { ...state, mode: action.mode } : state;
    case 'ONLINE_PUBLISH':
      return ready && typeof action.enabled === 'boolean' ? changeOnline(state, { live: action.enabled }) : state;
    case 'ONLINE_RERUN':
      return ready && selectedResult ? changeOnline(state, { rerun: true }) : state;
    case 'ONLINE_ARM':
      if (!ready || !selection || (selectedResult && !(rerun && action.confirmRerun))) return state;
      return pressButton(state, 'ok', action.nowMs);
    case 'ONLINE_DISARM':
      return state.phase === 'armed' ? finishOnlineAttempt(state, selection) : state;
    case 'ONLINE_STOP': {
      const next = updateTime(state, action.nowMs);
      return next.phase === 'running' && next.stopPromptUntil === null
        ? pressButton(next, 'ok', action.nowMs) : next;
    }
    case 'ONLINE_CONFIRM_STOP': {
      const deadline = state.stopPromptUntil ?? state.expiredStopDeadline;
      return state.phase === 'running' && deadline !== null && action.nowMs < deadline
        ? pressButton(state, 'ok', action.nowMs) : state;
    }
    case 'ONLINE_KEEP_TIMING':
      return pressButton(state, 'right', action.nowMs);
    case 'ONLINE_FINALIZE': {
      const next = updateTime(state, action.nowMs);
      if (next.phase !== 'finished' || finalized || !selection || !Number.isFinite(action.wallTimeMs)) return next;
      const value = { ...next.result, finalizedAt: action.wallTimeMs };
      return changeOnline(next, {
        events: { ...events, [eventKey]: replaceAttempt(event, selection,
          { elapsedMs: value.elapsedMs, finalizedAt: value.finalizedAt }) },
        finalized: true, rerun: false,
      });
    }
    case 'ONLINE_NEXT':
      return state.phase === 'finished' && finalized ? finishOnlineAttempt(state, nextAttempt(event)) : state;
    case 'ONLINE_DISCARD':
      return ['finished', 'stopped'].includes(state.phase) && !finalized ? finishOnlineAttempt(state, selection) : state;
    case 'ONLINE_DELETE_TIME':
      return ready && selectedResult ? changeOnline(state, {
        events: { ...events, [eventKey]: replaceAttempt(event, selection, null) }, rerun: false,
      }) : state;
    case 'ONLINE_OPEN_RESULTS':
      if (!ready || attempts(event).length || !Number.isFinite(action.wallTimeMs)) return state;
      return changeOnline(state, { preview: { generatedAt: action.wallTimeMs, referees: [
        { name: '', signed: false }, { name: '', signed: false },
      ] } });
    case 'ONLINE_SET_NAME':
      return typeof action.name === 'string' ? updateReferee(state, action.index, { name: action.name }) : state;
    case 'ONLINE_SET_SIGNATURE':
      return typeof action.signed === 'boolean' ? updateReferee(state, action.index, { signed: action.signed }) : state;
    case 'ONLINE_CLOSE_RESULTS':
      return preview ? changeOnline(state, { preview: null }) : state;
    default:
      return state;
  }
}

function updateReferee(state, index, changes) {
  const { preview } = state.online;
  if (!preview || ![0, 1].includes(index)) return state;
  return changeOnline(state, { preview: { ...preview, referees: preview.referees.map((referee, position) =>
    position === index ? { ...referee, ...changes } : referee) } });
}

function rankedTeams(event) {
  const rows = event.teams.map((team) => ({
    ...team,
    bestMs: Math.min(...team.runs.filter(Boolean).map((result) => result.elapsedMs)),
  })).sort((first, second) => first.bestMs - second.bestMs);
  let rank = null;
  return rows.map((row, index) => {
    if (!Number.isFinite(row.bestMs)) return { ...row, bestMs: null, rank: null };
    if (index === 0 || row.bestMs !== rows[index - 1].bestMs) rank = index + 1;
    return { ...row, rank };
  });
}

export function selectOnline(state) {
  const online = state.online;
  if (!online) return null;
  const { selection, finalized, events, eventKey, preview } = online;
  const event = events[eventKey];
  const team = event.teams.find((item) => item.id === selection?.teamId);
  const runner = team ? { ...selection, name: team.name, saved: team.runs[selection.run - 1] } : null;
  const remaining = attempts(event);
  const standings = rankedTeams(event);
  let rankKind = null;
  let rank = null;
  if (state.phase === 'finished' && runner) {
    rankKind = finalized ? 'official' : 'provisional';
    const ranked = finalized ? standings : rankedTeams(replaceAttempt(event, selection, state.result));
    rank = ranked.find((row) => row.id === runner.teamId).rank;
  }
  return {
    event, runner, standings, rank, rankKind, complete: remaining.length === 0,
    queue: remaining.filter((attempt) => attempt.teamId !== selection?.teamId || attempt.run !== selection?.run).slice(0, 5),
    previewFinalized: Boolean(preview && preview.referees.every((referee) => referee.name.trim() && referee.signed)),
  };
}

function updateTime(state, nowMs) {
  if (state.saving && nowMs >= state.saving.readyAt) {
    const { status } = state.saving;
    const earnedBadge = status === 'finished' && state.screen === 'offline';
    return {
      ...state,
      phase: status,
      result: { status, elapsedMs: state.elapsedMs },
      saving: null,
      completion: earnedBadge ? { ...state.completion, [state.mode]: true } : state.completion,
    };
  }

  const elapsedMs = state.phase === 'running' ?
    Math.max(state.elapsedMs, Math.floor(nowMs - state.startedAt)) : state.elapsedMs;
  const promptExpired = state.stopPromptUntil !== null && nowMs >= state.stopPromptUntil;
  if (promptExpired) {
    // Hide the prompt and keep its deadline for an earlier captured tap.
    return { ...state, elapsedMs, stopPromptUntil: null, expiredStopDeadline: state.stopPromptUntil };
  }
  return elapsedMs === state.elapsedMs ? state : { ...state, elapsedMs };
}

function pressButton(state, button, nowMs) {
  if (state.screen === 'menu') return state;

  const stopDeadline = state.stopPromptUntil ?? state.expiredStopDeadline;
  const withinStopWindow = stopDeadline !== null && nowMs < stopDeadline;
  if (button === 'right' && withinStopWindow) {
    return { ...state, ...NO_STOP_PROMPT };
  }
  if (button !== 'ok') return state;

  if (state.phase === 'idle' && state.localBeam === 'clear' && !finishBeamBlocked(state)) {
    return { ...state, phase: 'armed' };
  }
  if (state.phase !== 'armed' && state.phase !== 'running') return state;

  if (!withinStopWindow) {
    return { ...state, stopPromptUntil: nowMs + STOP_PROMPT_MS, expiredStopDeadline: null };
  }
  if (state.phase === 'armed') return { ...state, ...emptyRun() };
  return startSaving(state, 'stopped', nowMs);
}

function holdButton(state, button, heldMs) {
  if (state.screen === 'menu' || state.stopPromptUntil !== null) return state;

  const settled = state.phase === 'finished' || state.phase === 'stopped';
  if (button === 'left') {
    const exitMs = state.screen === 'online' ? ONLINE_EXIT_MS : OFFLINE_HOLD_MS;
    if (heldMs >= exitMs && (settled || state.phase === 'idle')) {
      return { ...state, ...emptyRun(), screen: 'menu' };
    }
  }

  if (button === 'right' && state.screen === 'offline' && heldMs >= OFFLINE_HOLD_MS) {
    const allowsReset = state.mode === 'master' ? state.phase === 'idle' : state.phase === 'armed';
    if (settled || allowsReset) return { ...state, ...emptyRun() };
  }

  return state;
}

function hasFinishInput(state) {
  return state.mode === 'external' || (state.mode === 'master' && state.slaveLinked);
}

function finishBeamBlocked(state) {
  return hasFinishInput(state) && state.finishBeam === 'blocked';
}

function setBeam(state, beam, value, nowMs) {
  const field = beam === 'local' ? 'localBeam' : 'finishBeam';
  if (state[field] === value) return state;

  const isBreak = state[field] === 'clear' && value === 'blocked';
  const next = { ...state, [field]: value };
  if (!isBreak) return next;

  if (state.phase === 'armed' && beam === 'local' && !finishBeamBlocked(next)) {
    return { ...next, phase: 'running', startedAt: nowMs, ...NO_STOP_PROMPT };
  }
  if (state.phase !== 'running') return next;

  if (state.mode === 'closed-loop' && beam === 'local') {
    if (nowMs - state.startedAt < state.minimumLapMs) return { ...next, earlyFinish: true };
    return startSaving(next, 'finished', nowMs);
  }

  if (beam === 'finish' && hasFinishInput(state)) {
    return startSaving(next, 'finished', nowMs);
  }
  return next;
}

function startSaving(state, status, nowMs) {
  return {
    ...state,
    phase: 'saving',
    // A newer display tick can be processed before this captured input.
    elapsedMs: Math.max(0, Math.floor(nowMs - state.startedAt)),
    saving: { status, readyAt: nowMs + SAVING_MS },
    ...NO_STOP_PROMPT,
    earlyFinish: false,
  };
}

export function selectCoach(state) {
  if (state.screen === 'menu') {
    return coach('Choose a practice mode', 'Select a course for Offline practice or open Online practice.');
  }
  if (state.saving) {
    return coach('Saving run', 'Wait for the saved result before leaving the timer.');
  }
  if (state.stopPromptUntil !== null) {
    return coach('Stop this attempt?', 'Tap OK to confirm or Right to keep timing.', 'caution');
  }
  if (state.phase === 'finished') {
    const nextStep = state.screen === 'offline' ?
      'Hold Right for 1.5 seconds to reset the timer.' : 'Review the saved time in the referee view.';
    return coach('Run finished', nextStep, 'success');
  }
  if (state.phase === 'stopped') {
    return coach('Run stopped', 'The time was saved as STOP.', 'caution');
  }

  if (state.phase === 'idle') {
    if (state.localBeam === 'blocked') return coach('Clear start beam', 'Clear the local beam, then tap OK.', 'caution');
    if (finishBeamBlocked(state)) return coach('Clear finish beam', 'Clear the finish beam, then tap OK.', 'caution');
  }
  if (state.mode === 'master' && !state.slaveLinked) {
    return coach('Slave disconnected', 'Connect the simulated Slave and check its finish beam before timing.', 'caution');
  }

  if (state.phase === 'armed') {
    if (finishBeamBlocked(state)) {
      return coach('Clear finish beam', 'Clear the finish beam, then make a fresh pass through the local beam.', 'caution');
    }
    if (state.localBeam === 'blocked') {
      return coach('Clear start beam', 'Clear the local beam, then break it again to start.', 'caution');
    }
    return coach('Waiting for pass', 'Break the local beam to start timing.');
  }
  if (state.phase === 'running') {
    if (state.earlyFinish) {
      const seconds = state.minimumLapMs / 1000;
      return coach('Early finish', 'Clear the local beam and break it again after ' + seconds + ' seconds from the start.', 'caution');
    }
    if (state.mode === 'closed-loop') {
      return coach('Run in progress', 'Break the local beam again after the minimum lap time.', 'success');
    }
    const finishBeam = state.mode === 'master' ? 'Slave beam' : 'external finish beam';
    return coach('Run in progress', 'Break the ' + finishBeam + ' to finish.', 'success');
  }

  return coach(COURSE_NAMES[state.mode], 'Clear the start beam and tap OK to arm the timer.');
}

function coach(title, body, tone = 'neutral') {
  return { title, body, tone };
}
