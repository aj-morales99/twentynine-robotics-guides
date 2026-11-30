const el = id => document.getElementById(id);
const lab = ArenaLab;
const powers = [25,50,80];
const trims = [0,0,0];
const startY = 395;
const dt = 0.005;
let setup, current, baseline, job = 0, running = false;
lab.motionControls(el('motion-controls'));
lab.robot(el('robot'));
lab.robot(el('saved-pose'),'ghost');

function values() {
  const index = +el('speed').value;
  return {shape:el('shape').value, power:powers[index], trim:trims[index], pull:el('pull').value,
    loss:el('loss').valueAsNumber/100, ...lab.motionSettings(el('motion-controls'))};
}

function wheelCommands(power, trim) {
  return [power*(1-Math.max(0,-trim)/100),power*(1-Math.max(0,trim)/100)];
}

function reset(message = 'Press Start. Watch which way the robot drifts.') {
  cancelAnimationFrame(job);
  running = false;
  setup = values();
  current = {pose:{x:0,y:startY,theta:-Math.PI/2,motion:lab.dynamics(setup.seed)},wheels:{left:0,right:0},trail:[[0,startY]],end:'',total:0};
  el('status').textContent = message;
  draw();
}

function follow() {
  if (!current.end && lab.line(current.pose,setup.shape)) current.end = 'White line stop';
  const [left,right] = wheelCommands(setup.power,setup.trim);
  const command = current.end ? [0,0] : [left*(setup.pull==='left' ? 1-setup.loss : 1),right*(setup.pull==='right' ? 1-setup.loss : 1)];
  lab.move(current.pose,current.wheels,...command,setup,dt);
  current.total += dt;
  if (lab.edge(current.pose.x,current.pose.y,setup.shape)>lab.outer) current.end = 'Rear axle left the arena';
  if (current.end && Math.abs(current.pose.motion.lon)<2 && Math.abs(current.pose.motion.yaw)<.02 || current.total>15) {
    running = false;
    current.end ||= 'Example complete';
    const drift = current.pose.x;
    el('status').textContent = Math.abs(drift)<5 ? 'Nearly straight in this test. Check the next speed separately.'
      : drift<0 ? 'The robot pulled left. Try a higher trim.' : 'The robot pulled right. Try a lower trim.';
  }
}

function showDrift(value, unit) {
  const n = Math.round(value);
  return n ? `${Math.abs(n)}${unit} ${n<0 ? 'left' : 'right'}` : `0${unit}`;
}

function draw() {
  const pose = current.pose;
  lab.drawRobot(el('robot'),pose,lab.line(pose,setup.shape));
  el('circle-arena').setAttribute('visibility',setup.shape==='circle'?'visible':'hidden');
  el('square-arena').setAttribute('visibility',setup.shape==='square'?'visible':'hidden');
  const points = data => data.map(([x,y],i)=>`${i?'L':'M'}${x} ${y}`).join(' ');
  el('live-trail').setAttribute('d',points(current.trail));
  const match = baseline?.shape === setup.shape;
  el('saved-trail').setAttribute('d',match ? points(baseline.trail) : '');
  el('saved-pose').setAttribute('visibility',match?'visible':'hidden');
  if (match) lab.drawRobot(el('saved-pose'),baseline.pose,0);
  el('saved-label').textContent = baseline ? match ? `Saved: ${baseline.power}% power, trim ${baseline.trim.toFixed(1)}%, drift ${showDrift(baseline.pose.x,' mm')}.` : 'Saved path is hidden on a different arena shape.' : 'No comparison saved.';
  el('drift').textContent = showDrift(pose.x,' mm');
  el('distance').textContent = `${Math.round(startY-pose.y)} mm`;
  el('heading').textContent = showDrift((pose.theta+Math.PI/2)*180/Math.PI,'°');
  el('command').textContent = current.end ? '0.0% / 0.0%' : wheelCommands(setup.power,setup.trim).map(p=>p.toFixed(1)+'%').join(' / ');
  el('phase').textContent = current.end || (running ? 'Driving' : 'Ready');
  el('run').textContent = running ? 'Stop' : 'Start';
  el('run').disabled = running && Boolean(current.end);
  el('save-path').disabled = running || current.trail.length<2;
  el('clear-path').disabled = !baseline;
}

function trimText() {
  const value = trims[+el('speed').value];
  el('trim').value = value.toFixed(1);
  el('trim-help').textContent = value ? `The ${value>0?'right':'left'} wheel command is reduced by ${Math.abs(value).toFixed(1)}%.` : 'Zero trim sends equal power. An uneven robot can still drift.';
  el('anchor-trims').textContent = powers.map((power,i)=>`${power}%: ${trims[i].toFixed(1)}%`).join(' · ');
}

function setTrim(value) {
  if (!Number.isInteger(value*2) || Math.abs(value)>20) return;
  trims[+el('speed').value] = value;
  trimText();
  if (!running && !current.total) reset();
  else if (!running) el('status').textContent = 'Trim ready for the next run. Keep this path if you want to compare it.';
}

el('controls').addEventListener('submit',e=>e.preventDefault());
el('minus').addEventListener('click',()=>setTrim(lab.clamp(trims[+el('speed').value]-.5,-20,20)));
el('plus').addEventListener('click',()=>setTrim(lab.clamp(trims[+el('speed').value]+.5,-20,20)));
el('trim').addEventListener('change',()=> { if(el('trim').validity.valid) setTrim(el('trim').valueAsNumber); });
el('speed').addEventListener('change',()=>{trimText();reset();});
el('shape').addEventListener('change',()=>reset());
el('reset').addEventListener('click',()=>reset());
el('clear-path').addEventListener('click',()=>{baseline=null;draw();});
el('save-path').addEventListener('click',()=>{
  baseline={shape:setup.shape,power:setup.power,trim:setup.trim,trail:[...current.trail],pose:{...current.pose}};
  draw();
});
el('run').addEventListener('click',()=>{
  if (running) {current.end='Stopped';draw();return;}
  if (!el('controls').reportValidity()) return;
  reset('Watch the first part of the run, then Stop.');
  running = true;
  let previous = performance.now(), pending = 0;
  function frame(now) {
    pending+=Math.min(.08,(now-previous)/1000)*.5;
    previous=now;
    while(pending>=dt && running){follow();pending-=dt;}
    const point=[Math.round(current.pose.x),Math.round(current.pose.y)];
    const last=current.trail.at(-1);
    if(point[0]!==last[0]||point[1]!==last[1]) current.trail.push(point);
    draw();
    if(running) job=requestAnimationFrame(frame);
  }
  draw();
  job=requestAnimationFrame(frame);
});
trimText();
reset();
