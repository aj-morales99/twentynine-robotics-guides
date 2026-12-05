const beam = (logicalMs, target, value) => Object.freeze({
  logicalMs,
  type: 'beam',
  beam: target,
  value,
});

export const COURSE_REHEARSALS = Object.freeze({
  'closed-loop': Object.freeze({
    durationMs: 12_000,
    checkpoints: Object.freeze([
      beam(600, 'local', 'blocked'),
      beam(760, 'local', 'clear'),
      beam(11_200, 'local', 'blocked'),
      beam(11_360, 'local', 'clear'),
    ]),
  }),
  external: Object.freeze({
    durationMs: 9_000,
    checkpoints: Object.freeze([
      beam(600, 'local', 'blocked'),
      beam(760, 'local', 'clear'),
      beam(8_200, 'finish', 'blocked'),
      beam(8_360, 'finish', 'clear'),
    ]),
  }),
  master: Object.freeze({
    durationMs: 9_000,
    checkpoints: Object.freeze([
      beam(600, 'local', 'blocked'),
      beam(760, 'local', 'clear'),
      beam(8_200, 'finish', 'blocked'),
      beam(8_360, 'finish', 'clear'),
    ]),
  }),
});

function rehearsalFor(course) {
  const rehearsal = COURSE_REHEARSALS[course];
  if (!rehearsal) throw new RangeError(`Unknown AGI rehearsal course: ${course}`);
  return rehearsal;
}

export function createCourseRunner({ course = 'closed-loop', reducedMotion = false } = {}) {
  let selectedCourse = course;
  let status = 'idle';
  let logicalMs = 0;
  let nextCheckpoint = 0;

  rehearsalFor(selectedCourse);

  function snapshot() {
    const { durationMs } = rehearsalFor(selectedCourse);
    const progress = durationMs === 0 ? 1 : Math.min(logicalMs / durationMs, 1);
    const robotPosition = reducedMotion && progress > 0 && progress < 1
      ? Math.min(Math.ceil(progress * 4) / 4, 1)
      : progress;
    return Object.freeze({ selectedCourse, status, logicalMs, progress, robotPosition });
  }

  function publicSnapshot() {
    const { selectedCourse: courseName, ...state } = snapshot();
    return Object.freeze({ course: courseName, ...state });
  }

  function result(events = []) {
    return Object.freeze({ snapshot: publicSnapshot(), events: Object.freeze(events) });
  }

  return Object.freeze({
    start() {
      if (status === 'idle' || status === 'paused') status = 'running';
      return publicSnapshot();
    },

    pause() {
      if (status === 'running') status = 'paused';
      return publicSnapshot();
    },

    reset(nextCourse = selectedCourse) {
      rehearsalFor(nextCourse);
      selectedCourse = nextCourse;
      status = 'idle';
      logicalMs = 0;
      nextCheckpoint = 0;
      return result();
    },

    advance(deltaMs) {
      if (status !== 'running' || !Number.isFinite(deltaMs) || deltaMs <= 0) return result();

      const rehearsal = rehearsalFor(selectedCourse);
      const previousMs = logicalMs;
      logicalMs = Math.min(logicalMs + deltaMs, rehearsal.durationMs);
      const events = [];

      while (nextCheckpoint < rehearsal.checkpoints.length) {
        const checkpoint = rehearsal.checkpoints[nextCheckpoint];
        if (checkpoint.logicalMs > logicalMs) break;
        if (checkpoint.logicalMs > previousMs) events.push(checkpoint);
        nextCheckpoint += 1;
      }

      if (logicalMs >= rehearsal.durationMs) status = 'finished';
      return result(events);
    },

    getSnapshot: publicSnapshot,
  });
}
