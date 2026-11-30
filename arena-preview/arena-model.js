// Shared drawing and approximate traction for the two lesson previews.
window.ArenaLab = (() => {
  const outer = 609.6, inner = 558.8, track = 150;
  const bodySize = 180;
  const distanceSensors = [
    ['Outer L',51,-87,-90], ['Front L',99,-48,-28], ['Center',102,0,0],
    ['Front R',99,48,28], ['Outer R',51,87,90],
  ];
  const lineSensors = [106,-67,67];
  const motionDefaults = Object.freeze({rpm:1000, diameter:48, effective:45, mass:1,
    wheelTorque:.12, blackGrip:.85, whiteGrip:.65, hardness:'10A', seed:29, variation:true});
  const fields = [
    ['rpm','Theoretical wheel RPM',100,2500,1], ['diameter','Wheel diameter (mm)',15,120,1],
    ['effective','Effective speed (%)',10,100,1], ['mass','Robot mass (kg)',.5,4,.1],
    ['wheelTorque','Estimated wheel torque (N·m)',.02,.4,.01],
    ['blackGrip','Black floor friction (μ)',.05,2,.05], ['whiteGrip','White line friction (μ)',.05,2,.05],
    ['seed','Run seed',1,999999,1],
  ];
  function motionControls(container) {
    container.innerHTML = fields.map(([key,label,min,max,step]) =>
      `<label>${label}<input data-motion="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${motionDefaults[key]}" required></label>`).join('') +
      `<label>Silicone hardness<select data-motion="hardness"><option>10A</option><option>12A</option><option>15A</option></select></label>
      <label class="variation"><input data-motion="variation" type="checkbox" checked> Vary grip and torque, allow skids</label>`;
    // Keep control IDs identical wherever the shared defaults are used.
    const aliases = {blackGrip:'black-grip',whiteGrip:'white-grip',wheelTorque:'wheel-torque'};
    container.querySelectorAll('[data-motion]').forEach(control => { control.id = aliases[control.dataset.motion] || control.dataset.motion; });
  }
  function motionSettings(container) {
    return Object.fromEntries(Array.from(container.querySelectorAll('[data-motion]'), input =>
      [input.dataset.motion, input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value]));
  }
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const edge = (x, y, shape) => shape === 'circle' ? Math.hypot(x, y) : Math.max(Math.abs(x), Math.abs(y));
  function point(pose, forward, side) {
    return {x: pose.x + forward * Math.cos(pose.theta) - side * Math.sin(pose.theta),
      y: pose.y + forward * Math.sin(pose.theta) + side * Math.cos(pose.theta)};
  }
  function surface(p, shape) {
    const distance = edge(p.x, p.y, shape);
    return distance < inner ? 'black' : distance <= outer ? 'white' : 'outside';
  }
  function line(pose, shape) {
    const [front,left,right] = lineSensors;
    return Number(surface(point(pose,front,left),shape) === 'white') +
      2*Number(surface(point(pose,front,right),shape) === 'white');
  }
  function boundaryPlacement(shape, hit) {
    const theta = -Math.PI/2 + (hit === 1 ? .32 : hit === 2 ? -.32 : 0);
    for (let y = -420; y >= -520; y--) {
      const pose = {x:0,y,theta};
      if (line(pose,shape) === hit) return pose;
    }
    throw new Error(`No line placement for ${shape}, sensor mask ${hit}`);
  }
  function random(seed) {
    let state = seed >>> 0 || 1;
    return () => {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  }
  function dynamics(seed) {
    const next = random(seed);
    return {next, torque: [0.92 + next() * .16, 0.92 + next() * .16],
      elapsed: 0, changeAt: 0, grip: [1,1], surge: [1,1], skidUntil: 0, skidSide: 0, slip: 0, lon: 0, yaw: 0};
  }
  function move(pose, wheels, left, right, config, dt) {
    const maximum = Math.PI * config.diameter * config.rpm / 60 * config.effective / 100;
    const mass = config.mass ?? motionDefaults.mass;
    const forcePerWheel = (config.wheelTorque ?? motionDefaults.wheelTorque) / (config.diameter / 2000);
    const motorAcceleration = forcePerWheel * 2000 / mass;
    const yawInertia = mass * (2 * (bodySize/1000) ** 2) / 12;
    const motion = pose.motion;
    const irregular = motion && config.variation;
    if (motion) motion.elapsed += dt;
    if (irregular && motion.elapsed >= motion.changeAt) {
      motion.grip = [.76 + motion.next() * .44, .76 + motion.next() * .44];
      motion.surge = [.89 + motion.next() * .22, .89 + motion.next() * .22];
      motion.changeAt = motion.elapsed + .10 + motion.next() * .24;
    }
    let lowestGrip = 2, availableForce = 0;
    for (const [index, key, power, side] of [[0,'left',left,-track/2],[1,'right',right,track/2]]) {
      const ground = surface(point(pose, 0, side), config.shape);
      const mu = (ground === 'black' ? config.blackGrip : ground === 'white' ? config.whiteGrip : .18) * (irregular ? motion.grip[index] : 1);
      lowestGrip = Math.min(mu, lowestGrip);
      const torque = irregular ? motion.torque[index] * motion.surge[index] : 1;
      const requested = maximum * power / 100;
      const limit = Math.min(9810 * mu, motorAcceleration * torque);
      availableForce += limit * mass / 2000;
      const change = limit * dt;
      const delta = requested - wheels[key];
      const response = motion ? Math.min(1, torque * dt / (power === 0 ? .033 : .026)) : 1;
      wheels[key] += clamp(delta * response, -change, change);
    }
    let speed = (wheels.left + wheels.right) / 2;
    let yaw = (wheels.left - wheels.right) / track;
    if (motion) {
      // Yaw lags the motors. Sharp turns and push contact can kick the rear sideways.
      const turningHard = Math.abs(left - right) > 32 || Math.abs(speed * yaw) > 2800 * lowestGrip;
      if (irregular && turningHard && motion.elapsed >= motion.skidUntil && motion.next() < dt * (1.4 + 1.1 / (.35 + lowestGrip))) {
        motion.skidUntil = motion.elapsed + .045 + motion.next() * .13;
        motion.skidSide = motion.next() < .5 ? -1 : 1;
      }
      const skidding = motion.elapsed < motion.skidUntil;
      const linearStep = availableForce * 1000 / mass * dt;
      const angularStep = availableForce * (track / 2000) / yawInertia * dt;
      motion.lon += clamp((speed - motion.lon) * Math.min(1, dt/.032), -linearStep, linearStep);
      const requestedYaw = yaw * (skidding ? .72 : 1);
      motion.yaw += clamp((requestedYaw - motion.yaw) * Math.min(1, dt/.055), -angularStep, angularStep);
      motion.slip *= Math.exp(-dt * (3 + 12 * lowestGrip));
      if (skidding) motion.slip += dt * motion.skidSide * (380 + Math.abs(speed * yaw) * .2);
      speed = motion.lon;
      yaw = motion.yaw;
    }
    const distance = speed * dt;
    const turn = yaw * dt;
    const heading = pose.theta + turn / 2;
    const sideways = (motion?.slip || 0) * dt;
    pose.x += distance * Math.cos(heading) - sideways * Math.sin(heading);
    pose.y += distance * Math.sin(heading) + sideways * Math.cos(heading);
    pose.theta += turn;
    return Math.abs(distance);
  }
  function robot(group, variant = 'mini') {
    const rival = variant === 'target';
    const ghost = variant === 'ghost';
    group.innerHTML = `
      <rect x="-90" y="-105" width="180" height="160" fill="#151a20" stroke="${rival ? '#e8ad70' : ghost ? '#ba9aff' : '#8b9bab'}" stroke-width="4"/>
      <rect x="-90" y="-125" width="180" height="26" fill="#59616e" stroke="#a7afbc" stroke-width="2"/>
      <path d="M-82-123H82" stroke="#c8d4dc" stroke-width="3"/>
      <rect x="-90" y="-24" width="30" height="48" rx="6" fill="#e54741" stroke="#741f26" stroke-width="3"/>
      <rect x="60" y="-24" width="30" height="48" rx="6" fill="#e54741" stroke="#741f26" stroke-width="3"/>
      <path d="M-84-17V17M65-17V17" stroke="#ff8173" stroke-width="3"/>
      <path d="M-58-91H58L63-52H-63Z" fill="#242c35"/>
      <path d="M-44 32H44M-51 40H51" stroke="#303a46" stroke-width="3"/>
      <text x="0" y="-28" text-anchor="middle" font-size="16" font-family="system-ui" font-weight="800" fill="${rival ? '#f7bb82' : '#f3f5f9'}">${rival ? 'TARGET' : 'MINI HUNTER'}</text>
      <path d="M0-18-7-7H7Z" fill="#a5adb9"/>
      ${distanceSensors.map(([,forward,side,angle]) => {
        const flank = Math.abs(angle) === 90;
        const width = flank ? 9 : 20, height = flank ? 18 : 11;
        return `<rect x="${side-width/2}" y="${-forward-height/2}" width="${width}" height="${height}" rx="3" fill="#477488" stroke="#89b9ca" stroke-width="2"/>`;
      }).join('')}
      ${lineSensors.slice(1).map(side => `<circle class="line-dot" cx="${side}" cy="${-lineSensors[0]}" r="8"/>`).join('')}`;
    group.classList.toggle('robot-ghost', ghost);
  }
  function drawRobot(group, pose, hit) {
    group.setAttribute('transform', `translate(${pose.x},${pose.y}) rotate(${pose.theta * 180 / Math.PI + 90})`);
    group.querySelectorAll('.line-dot').forEach((dot, index) => dot.classList.toggle('detected', !!(hit & (1 << index))));
  }
  return {outer, inner, bodySize, distanceSensors, clamp, edge, point, line, boundaryPlacement, move, robot, drawRobot, random, dynamics, motionControls, motionSettings, motionDefaults};
})();
