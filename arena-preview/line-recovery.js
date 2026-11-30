window.LineRecovery = (() => {
  const presets = {
    one: [85,170,70,90,85,170,70,90,90,220,75,200,35,110,10,20,350,90,3],
    three: [80,150,100,100,80,150,100,100,80,150,100,200,40,100,10,20,350,90,5],
  };
  const moves = [
    ['Reverse power (%)',0,100], ['Min. reverse (ms)',0,2000],
    ['Turn power (%)',0,100], ['Turn time (ms)',0,2000],
  ];
  const shared = [
    ['Initial reverse (%)',0,100], ['Reverse ramp (ms)',0,2000], ['Neutral pause (ms)',0,2000],
    ['Line clear time (ms)',0,2000], ['Reverse limit (ms)',1,2000], ['Settle time (ms)',0,2000],
  ];
  const limit = ['Recovery attempts (1–10)',1,10];
  const limits = [...moves,...moves,...moves,...shared,limit];
  const groups = {left:0,right:4,both:8,shared:12};

  function settings(values) {
    const [initial,ramp,neutral,clear,reverseLimit,settle,outsideHits] = values.slice(12);
    return {initial,ramp,neutral,clear,reverseLimit,settle,outsideHits,
      moves: [0,1,2].map(index => {
        const [reverse,min,turn,turnMs] = values.slice(index*4,index*4+4);
        return {reverse,min,turn,turnMs,direction:index===0 ? 1 : -1};
      })};
  }

  function step(state,pose,hit,time,tune) {
    if (state.phase === 'drive' && !hit) { state.bothCount = 0; return null; }
    function next(phase) {
      state.phase = phase;
      state.phaseAt = time;
      return [0,0];
    }
    if (state.phase === 'drive') {
      state.hit = hit;
      if (hit !== 3) state.bothCount = 0;
      return next('beforeReverse');
    }
    const move = tune.moves[state.hit-1];
    const elapsed = Math.round(time-state.phaseAt);
    if (state.phase === 'beforeReverse') {
      if (elapsed >= tune.neutral) {
        state.reverseStart = {x:pose.x,y:pose.y,theta:pose.theta};
        state.lastWhite = time;
        return next('reverse');
      }
    } else if (state.phase === 'reverse') {
      if (hit) state.lastWhite = time;
      if (elapsed >= tune.reverseLimit || (elapsed >= move.min && time-state.lastWhite >= tune.clear)) {
        const origin = state.reverseStart;
        const net = (origin.x-pose.x)*Math.cos(origin.theta)+(origin.y-pose.y)*Math.sin(origin.theta);
        state.backup = [Math.max(0,Math.round(net)),elapsed];
        return next('beforeTurn');
      }
      const start = Math.min(tune.initial,move.reverse);
      const power = tune.ramp ? start+Math.trunc((move.reverse-start)*Math.min(1,elapsed/tune.ramp)) : move.reverse;
      return [-power,-power];
    } else if (state.phase === 'beforeTurn' && elapsed >= tune.neutral) {
      state.turnStart = move.turnMs ? pose.theta : null;
      return next(move.turnMs ? 'turn' : 'settle');
    } else if (state.phase === 'turn') {
      return elapsed >= move.turnMs ? next('settle') : [move.turn*move.direction,-move.turn*move.direction];
    } else if (state.phase === 'settle' && elapsed >= tune.settle) {
      const angle = state.turnStart === null ? 0 : (pose.theta-state.turnStart)*180/Math.PI;
      state.pivot = [Math.round(Math.abs(angle)),Math.sign(angle),state.turnStart===null];
      if (hit !== 3) state.bothCount = 0;
      else if (state.hit === 3 && ++state.bothCount >= tune.outsideHits) state.out = true;
      return next('drive');
    }
    return [0,0];
  }

  function editFields(target, group, values, onChange) {
    const fields = group === 'shared' ? shared : group === 'both' ? [...moves,limit] : moves;
    target.replaceChildren(...fields.map(([name,min,max], offset) => {
      const index = group === 'both' && offset === 4 ? 18 : groups[group]+offset;
      const label = document.createElement('label');
      const input = document.createElement('input');
      label.textContent = name;
      Object.assign(input,{type:'number',min,max,required:true,value:values[index]});
      input.addEventListener('input',() => { values[index] = input.valueAsNumber; onChange(); });
      label.append(input);
      return label;
    }));
  }

  function invalidField(values) {
    return limits.findIndex(([,min,max],i) => !Number.isInteger(values[i]) || values[i]<min || values[i]>max);
  }
  function timingsFit(values) {
    return values[16] >= Math.max(values[1],values[5],values[9],values[15]);
  }
  return {presets, settings, step, editFields, invalidField, timingsFit};
})();
