(function exposeAbtikModel(root) {
'use strict';
const CENTER = 3500;
const GUARD_MS = 20;
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const degrees = rad => Math.round(rad * 180 / Math.PI);
const moves = [[1,0],[-1,0],[0,1],[0,-1]];
  function suggestStart(width,height,ink,tape) {
    let best = null;
    const stride = Math.max(2,Math.round(tape*.22));
    function reaches(x,y,dx,dy) {
      let length = 0;
      const increment = Math.max(1,tape*.15);
      for (let step = increment; step <= 5*tape && ink(x+dx*step,y+dy*step); step += increment) length = step;
      return length;
    }
    for (let y = height*.07; y < height*.93; y += stride) {
      for (let x = width*.06; x < width*.94; x += stride) {
        if (!ink(x,y)) continue;
        const arms = moves.slice(0,4).map(([dx,dy]) => reaches(x,y,dx,dy));
        for (const offset of [0,2]) {
          const forward = Math.min(arms[offset],arms[offset+1]);
          const a = arms[2-offset], b = arms[3-offset];
          if (forward < 3.5*tape || Math.min(a,b) < .85*tape || Math.max(a,b) > 3.2*tape) continue;
          const score = forward/tape - Math.abs(a-b)/tape - Math.abs((a+b)/2-1.7*tape)/tape;
          if (!best || score > best.score) best = {x,y,score};
        }
      }
    }
    return best;
  }

function tapeStrength(pixel,x,y) {
  return Math.round((pixel(x,y)*2 + pixel(x-2,y) + pixel(x+2,y) + pixel(x,y-2) + pixel(x,y+2))/6);
}
function readSensors(robot, config, pixel) {
  const cos = Math.cos(robot.angle), sin = Math.sin(robot.angle);
  const frontX = robot.x + cos * config.offset, frontY = robot.y + sin * config.offset;
  return Array.from({length:8}, (_,i) => {
    const offset = (i-3.5)*config.pitch;
    const x = frontX - sin * offset, y = frontY + cos * offset;
    return { x, y, value:tapeStrength(pixel,x,y) };
  });
}
function fullPwmSpeed(config) {
  // Return mm/s. A measured ground speed replaces the RPM-based estimate.
  return config.measuredSpeed > 0
    ? config.measuredSpeed * 1000 / 60
    : config.load * Math.PI * config.wheel * config.rpm / 60;
}

function chassisModel(config) {
  const mass = (config.front+config.rear)/1000;
  const wheelbase = config.offset;
  return {
    mass, grip:config.grip ?? 1, wheelbase, com:wheelbase*config.front/(config.front+config.rear),
    halfTrack:config.track/2, rearLoad:config.rear*.00981/2, frontLoad:config.front*.00981,
    inertia:mass*((config.length ?? 150)**2+(config.bodyWidth ?? 190)**2)/(12e6)
  };
}

function moveChassis(robot, model, dt) {
  const {grip,mass,com,wheelbase,halfTrack,rearLoad,frontLoad,inertia}=model;
  const cos=Math.cos(robot.angle),sin=Math.sin(robot.angle);
  const forward=robot.vx*cos+robot.vy*sin;
  const side=-robot.vx*sin+robot.vy*cos;
  const rearSlip=side-robot.yaw*com;
  const available=grip*rearLoad;
  function force(wheel,contact) {
    const x=(wheel-contact)/200*available;
    const y=-rearSlip/100*available;
    const ratio=Math.max(1,Math.hypot(x,y)/available);
    return {x:x/ratio,y:y/ratio,ratio};
  }
  const left=force(robot.left,forward+robot.yaw*halfTrack);
  const right=force(robot.right,forward-robot.yaw*halfTrack);
  // The front support has less sideways resistance than the driven silicone tires.
  const frontSide=-clamp((side+robot.yaw*(wheelbase-com))/140,-1,1)*grip*frontLoad*.30;
  const fx=left.x+right.x,fy=left.y+right.y+frontSide;
  const turnMoment=((left.x-right.x)*halfTrack-(left.y+right.y)*com+frontSide*(wheelbase-com))/1000;
  const cx=robot.x+cos*com,cy=robot.y+sin*com;
  robot.vx+=(fx*cos-fy*sin)/mass*1000*dt;
  robot.vy+=(fx*sin+fy*cos)/mass*1000*dt;
  robot.yaw+=turnMoment/inertia*dt;
  robot.angle+=robot.yaw*dt;
  robot.x=cx+robot.vx*dt-Math.cos(robot.angle)*com;
  robot.y=cy+robot.vy*dt-Math.sin(robot.angle)*com;
  robot.groundSpeed=Math.hypot(robot.vx,robot.vy);
  robot.gripLimited=Math.max(left.ratio,right.ratio)>1.05;
}

function advanceRobot(robot, config, pwm, dt, stopping, speedPerPwm, chassis) {
  const tau = (stopping ? config.brake : config.lag) * (config.front+config.rear) / 255;
  function updateWheels(ms) {
    const blend=tau ? 1-Math.exp(-ms/tau) : 1;
    robot.left+=(pwm[0]*speedPerPwm-robot.left)*blend;
    robot.right+=(pwm[1]*speedPerPwm-robot.right)*blend;
  }
  if(chassis) {
    const steps=Math.ceil(dt/4),ms=dt/steps;
    for(let i=0;i<steps;i++) {
      updateWheels(ms);
      moveChassis(robot,chassis,ms/1000);
    }
    return;
  }
  updateWheels(dt);
  const turn = (robot.left - robot.right) / config.track * dt / 1000;
  const distance = (robot.left + robot.right) / 2 * dt / 1000;
  robot.x += Math.cos(robot.angle + turn / 2) * distance;
  robot.y += Math.sin(robot.angle + turn / 2) * distance;
  robot.angle += turn;
  robot.groundSpeed=Math.abs((robot.left+robot.right)/2);
}
const commandRules = {
  TrackTime: [4,5], TrackCrossC: [4], TrackCrossL: [4], TrackCrossR: [4], TrackCross: [4],
  PID: [3], SetTurnBrake: [1], TrackLineColor: [1], SetMuxC0OnLeft: [1],
  SetTurnAdvance: [1,2], SetGapRecovery: [1,2], TurnSpeedLeft: [3], TurnSpeedRight: [3], SetTrackCrossCenterSensors: [2],
  TurnLeft: [0], TurnRight: [0], Stop: [0], Motor: [2], delay: [1]
};
function sourceLines(source) {
  const body = source.replace(/\/\*[\s\S]*?\*\//g, text=>text.replace(/[^\n]/g,' ')).replace(/\/\/[^\n]*/g,'');
  const definitions = new Map();
  for (const match of body.matchAll(/^\s*(?:#define\s+|(?:constexpr\s+|const\s+)(?:unsigned\s+)?(?:int|long|float|double|uint8_t|uint16_t)\s+)(\w+)\s*=?\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:[fFuUlL]+)?\s*;?\s*$/gm)) {
    definitions.set(match[1], Number(match[2]));
  }
  function block(name) {
    const open = new RegExp('\\bvoid\\s+' + name + '\\s*\\(\\s*\\)\\s*\\{').exec(body);
    if (!open) return null;
    const start = open.index+open[0].length;
    let end=start, depth=1;
    while(end<body.length && depth) {
      if(body[end]==='{') depth++;
      if(body[end]==='}') depth--;
      end++;
    }
    if(depth) throw Error('The '+name+'() block needs a closing brace.');
    return {text:body.slice(start,end-1),offset:body.slice(0,start).split('\n').length-1};
  }
  const program=block('Program1'), setup=block('setup');
  const lines=(text,offset=0)=>text.split(/\r?\n/).map((raw,i)=>({raw:raw.trim(),line:offset+i+1}));
  if (program) {
    const setupLines=setup ? lines(setup.text,setup.offset).filter(({raw})=>!/^(?:RobotSetup|OK|RobotReady|WaitForCalibratedStart|Program1|delay)\s*\(/.test(raw)) : [];
    const top=lines(body.split(/\bvoid\s+(?:Program1|setup|loop)\s*\(/)[0])
      .filter(({raw})=>/^(?:SetTurn|SetGapRecovery|TurnSpeed|TrackLineColor|SetMuxC0OnLeft|SetTrackCrossCenterSensors)/.test(raw));
    return {definitions,lines:[...top,...setupLines,...lines(program.text,program.offset)]};
  }
  if (setup || block('loop')) throw Error('No Program1() found. Load Program1.ino or paste its route commands here.');
  const filtered=lines(body).filter(({raw})=>!(raw.startsWith('#') || /^(?:constexpr|const)\s/.test(raw)));
  return {definitions,lines:filtered};
}

function parseRoute(source) {
  const input=sourceLines(source);
  return input.lines.flatMap(({raw,line:lineNumber}) => {
    const line = raw.split('//')[0].trim();
    if (!line) return [];
    const guarded = line.match(/^if\s*\(\s*!\s*(\w+\s*\([^()]*\))\s*\)\s*return\s*;$/);
    const match = (guarded ? guarded[1] : line.replace(/;$/, '')).match(/^(\w+)\s*\(([^()]*)\)$/);
    const fail = message => { throw new Error('Line ' + lineNumber + ' · ' + message); };
    if (!match || !Object.hasOwn(commandRules, match[1])) fail('Enter one supported call per line.');
    const [, name, list] = match;
    const cross = name.startsWith('TrackCross');
    const args = list.trim() ? list.split(',').map(arg => arg.trim()) : [];
    if (!commandRules[name].includes(args.length)) fail('Check the number of arguments for ' + name + '().');
    if (guarded && !cross && name !== 'TurnLeft' && name !== 'TurnRight') fail('Only junction and turn calls can use the false return check.');
    const values = args.map((arg, i) => {
      if (name === 'SetMuxC0OnLeft' && /^(true|false|SENSOR_C0\s*==\s*(?:LEFT|RIGHT))$/.test(arg)) return arg === 'true';
      if (cross && i === 3) {
        if (!/^'[lrps]'$/.test(arg)) fail("Use a quoted action: 'l', 'r', 'p' or 's'.");
        return arg[1];
      }
      if (input.definitions.has(arg)) return input.definitions.get(arg);
      const number=arg.replace(/(?<=\d)[fFuUlL]+$/,'');
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(number) || !Number.isFinite(Number(number))) fail('Use a number or a named numeric constant here.');
      return Number(number);
    });
    const whole = (n,min,max) => Number.isInteger(n) && n >= min && n <= max;
    if (['SetTurnAdvance','SetGapRecovery'].includes(name) && (!whole(values[0],0,65535) || (values.length === 2 && !whole(values[1],0,255)))) fail('Use an integer time and optional PWM from 0 to 255.');
    if (name.startsWith('TurnSpeed') && (!values.slice(0,2).every(n => whole(n,0,255)) || !whole(values[2],0,32767))) fail('Use wheel PWM from 0 to 255 and a nonnegative integer guard time.');
    if (name === 'SetTrackCrossCenterSensors' && (!values.every(n => whole(n,0,7)) || values[0] >= values[1])) fail('Choose two ordered sensor indices from 0 to 7.');
    if ((cross || name === 'TrackTime' || name === 'PID') && !whole(values[0],0,255)) fail('Approach PWM must be an integer from 0 to 255.');
    if (name === 'TrackTime' && (!whole(values[3],0,2147483647) || (values.length === 5 && !whole(values[4],0,values[0])))) fail('Use a nonnegative integer time and corner PWM no higher than the straight PWM.');
    if (name === 'TrackLineColor' && !whole(values[0],0,1)) fail('Use 0 for black tape or 1 for white.');
    if (name === 'SetTurnBrake' && !whole(values[0],0,65535)) fail('Use a nonnegative integer brake time.');
    if (name === 'delay' && !whole(values[0],0,2147483647)) fail('Delay must be a nonnegative integer in milliseconds.');
    if (name === 'Motor' && !values.every(n => whole(n,-255,255))) fail('Motor PWM must be an integer from −255 to 255.');
    return [{name, args:values, line:lineNumber, guarded:!!guarded}];
  });
}
function simulate(config, commands, pixel) {
  const angle = config.start.angle * Math.PI / 180;
  const x = config.start.x - Math.cos(angle) * config.offset;
  const y = config.start.y - Math.sin(angle) * config.offset;
  const robot = { x, y, angle, left:0, right:0, vx:0, vy:0, yaw:0, groundSpeed:0, gripLimited:false };
  const chassis=config.physics==='traction' ? chassisModel(config) : null;
  const eepromMotorOrder = config.motorOrder === 'eeprom';
  const speedPerPwm = fullPwmSpeed(config) / 255;
  const settings = {advance:config.advance, roll:config.roll, left:[config.pivot,config.pivot,GUARD_MS], right:[config.pivot,config.pivot,GUARD_MS], pair:[2,5], brake:0, lineColor:0};
  const events = [], frames = [];
  let cursor = 0, step = null, phase = '', phaseAt = 0, result = '';
  let lastPosition = CENTER, lastError = 0, pwm = [0,0];
  let lostAt = null, lastTrackedPwm = null;
  let gapSettings = config.recovery === 'eeprom' ? [180] : null;
  let gapAt = null, tapeSeen = false, tapeCentered = false;
  let stockLossAt = null, stockLossLogged = false;
  let edgeClear, departed, middleWasClear, slowed, centered, pivotAngle, segmentSpeed, lastOffCenter;
  let clearMiddleScans, branchSeen;
  const dt = config.scan;
  function mark(label, time, detail = '') {
    events.push({ label, time, detail, x:robot.x, angle:robot.angle, index:frames.length, line:step?.line });
  }
  function begin(stage,time) { phase = stage; phaseAt = time; }
  function finish(reason,time) {
    pwm = [0,0]; result = reason;
    mark(reason,time); begin('Stopping',time);
  }
  function next() { step = null; }
  function turnFailure(reason,time) {
    pwm = [0,0];
    if (step.guarded) finish(reason,time);
    else { mark(reason + ' · continued',time); next(); }
  }
  function startPivot(time) {
    if (settings.brake > 0 && phase !== 'Pre-pivot brake') {
      pwm = [0,0];
      begin('Pre-pivot brake',time);
      mark('Brake before pivot',time);
      return;
    }
    departed = middleWasClear = slowed = false;
    branchSeen = false;
    centered = clearMiddleScans = 0;
    pivotAngle = robot.angle;
    begin('Pivot', time);
    mark('Pivot starts',time);
  }
  function recoverLine(time, speed) {
    if (lostAt === null) { lostAt = time; mark('Line lost',time); }
    const elapsed = time - lostAt;
    const search = Math.min(speed,config.lostPwm);
    const hold = lastTrackedPwm ? config.lostHold : 0;
    if (elapsed >= hold + config.lostSearch) {
      finish('Lost line · search ended',time);
      return 'Stopping';
    }
    if (elapsed < hold) {
      pwm = lastTrackedPwm.map(value => clamp(value,0,Math.min(speed,search*2)));
      return 'Hold last steering';
    }
    pwm = [search,search];
    return 'Straight search';
  }
  function recoverEeprom(time, onLine, position, speed, straightPass = false) {
    const [limit,fixedPwm] = gapSettings;
    if (!limit) return '';
    const straight = straightPass || tapeCentered;
    if ((!onLine && !tapeSeen) || (gapAt !== null && time-gapAt >= limit)) {
      finish(!tapeSeen ? 'Tape lost at start' : straight ? 'Straight gap timed out' : 'Side recovery timed out',time);
      return 'Stopping';
    }
    if (onLine) {
      tapeSeen = true;
      if (gapAt !== null) {
        mark('Line found',time);
        lastError = Math.trunc((position-CENTER)*15/7);
        gapAt = null;
      }
      return '';
    }
    if (gapAt === null) {
      gapAt = time;
      mark(straight ? 'Straight gap' : 'Side recovery',time);
    }
    if (!straight) return '';
    pwm = Array(2).fill(speed > 0 ? (fixedPwm ?? speed) : 0);
    return 'Straight gap';
  }
  function startAction(time) {
    const [, , , action] = step.args;
    if (action === 'p') begin('Pass',time);
    else if (action === 's' && step.name !== 'TrackCrossC') { pwm = [0,0]; next(); }
    else begin('Find middle',time);
  }
  for (let time = 0; time <= 45000; time += dt) {
    while (!step && phase !== 'Stopping') {
      step = commands[cursor++];
      if (!step) { finish('Route commands complete',time); break; }
      const { name, args } = step;
      if (name === 'SetTurnAdvance') { [settings.advance, settings.roll = null] = args; next(); }
      else if (name === 'SetGapRecovery') { gapSettings = args; gapAt = null; tapeSeen = false; next(); }
      else if (name === 'SetTurnBrake') { settings.brake = args[0]; next(); }
      else if (name === 'TrackLineColor') { settings.lineColor = args[0]; next(); }
      else if (name === 'SetMuxC0OnLeft') { next(); }
      else if (name === 'TurnSpeedLeft') { settings.left = args; next(); }
      else if (name === 'TurnSpeedRight') { settings.right = args; next(); }
      else if (name === 'SetTrackCrossCenterSensors') { settings.pair = args; next(); }
      else if (name === 'Stop') { pwm = [0,0]; mark('Stop command',time); next(); }
      else if (name === 'Motor') {
        pwm = eepromMotorOrder ? [args[1], args[0]] : args;
        next();
      }
      else if (name === 'TurnLeft' || name === 'TurnRight') startPivot(time);
      else {
        edgeClear = false;
        segmentSpeed = args[4] ?? args[0];
        lastOffCenter = time;
        begin(name === 'delay' ? 'Delay' : 'Approach',time);
      }
    }
    const executingLine=step?.line;
    const sensors = readSensors(robot,config,settings.lineColor ? (x,y) => 1000-pixel(x,y) : pixel);
    const strengths = sensors.map(sensor => sensor.value);
    const onLine = Math.max(...strengths) > 250;
    if (step && phase === 'Approach' && config.recovery !== 'bounded' && !gapSettings?.[0]) {
      if (onLine) {
        if (stockLossLogged) mark('Tape recovered',time);
        stockLossAt=null;
        stockLossLogged=false;
      } else {
        stockLossAt ??= time;
        if (!stockLossLogged && time-stockLossAt>=40) {
          mark('No tape under sensors',time);
          stockLossLogged=true;
        }
      }
    } else {
      stockLossAt=null;
      stockLossLogged=false;
    }
    const sees = strengths.map(value => value > 450);
    const centerSees = sees[3] || sees[4];
    const bothMiddle = sees[3] && sees[4];
    const wide = sees[0] && sees[7];
    if (phase === 'Approach' && step?.name === 'TrackCrossL' && !sees[0]) edgeClear = true;
    if (phase === 'Approach' && step?.name === 'TrackCrossR' && !sees[7]) edgeClear = true;
    let position;
    if (onLine) {
      const weights = strengths.map(value => value > 30 ? value : 0);
      position = Math.floor(1000 * weights.reduce((sum,val,i) => sum + val*i,0) / weights.reduce((sum,val) => sum+val,0));
      if (phase === 'Approach' || phase === 'Pivot' || (phase === 'Pass' && gapSettings?.[0])) lastPosition = position;
      if (phase === 'Approach' || phase === 'Pivot' || phase === 'Pass') {
        tapeCentered = Math.abs(position-CENTER) <= 750 && (strengths[3] > 250 || strengths[4] > 250) &&
          strengths[0] <= 250 && strengths[7] <= 250;
      }
    } else position = lastPosition < CENTER ? 0 : 7000;
    const offset = Math.abs(position - CENTER);
    let replayPhase = '';
    if (step && phase === 'Approach' && gapSettings) {
      replayPhase = recoverEeprom(time,onLine,position,segmentSpeed);
      if (replayPhase === 'Straight gap') lastOffCenter = time;
    }
    if (step && phase === 'Approach' && !onLine && !gapSettings && config.recovery === 'bounded') {
      lastOffCenter = time;
      replayPhase = recoverLine(time,step.args[0]);
    } else if (step && phase === 'Approach' && !replayPhase) {
      const { name, args:[speed,kp,kd,duration,corner] } = step;
      if (name === 'TrackTime' && corner !== undefined) {
        const err = Math.max(strengths[0],strengths[7]) >= 750 ? 2000 : offset;
        const target = speed - Math.trunc((speed-corner) * clamp(err-500,0,1500) / 1500);
        if (err > 500) lastOffCenter = time;
        if (target < segmentSpeed || time-lastOffCenter >= 80) segmentSpeed = target;
      }
      const error = Math.trunc((position - CENTER) * 15 / 7);
      if (lostAt !== null) { mark('Line found',time); lastError = error; lostAt = null; }
      const correction = Math.trunc(clamp(kp * error + kd * (error-lastError),-510,510));
      lastError = error;
      pwm = [clamp(segmentSpeed + correction,-255,255),clamp(segmentSpeed - correction,-255,255)];
      if (onLine) lastTrackedPwm = [...pwm];
      if (name === 'PID') next();
      else if (name === 'TrackTime') {
        if (time-phaseAt >= duration && gapAt === null) { mark('TrackTime complete', time); next(); }
      } else {
        const edge = name === 'TrackCrossL' ? 0 : 7;
        const pair = name === 'TrackCrossC' ? settings.pair : [1,6];
        const pairDetection = name === 'TrackCrossC' || name === 'TrackCross';
        if (pairDetection ? pair.every(i => sees[i]) : edgeClear && sees[edge]) {
          const label = pairDetection ? 'F' + pair[0] + ' + F' + pair[1] + ' trigger' : 'F' + edge + ' trigger';
          mark(label,time);
          if (name === 'TrackCross') begin('Clear inner pair',time);
          else startAction(time);
        }
      }
    }
    if (step && phase === 'Clear inner pair') {
      pwm = Array(2).fill(step.args[0]);
      if (strengths[1] < 450 || strengths[6] < 450) startAction(time);
    }
    if (step && phase === 'Pass') {
      pwm = Array(2).fill(step.args[0]);
      if (time-phaseAt >= 5) {
        if (gapSettings) replayPhase = recoverEeprom(time,onLine,position,step.args[0],true);
        if (phase === 'Pass' && bothMiddle) { mark('Pass complete',time); next(); }
      }
    }
    if (step && phase === 'Find middle') {
      pwm = Array(2).fill(Math.trunc(step.args[0] / 2));
      const stoppingAtJunction = step.args[3] === 's';
      if (stoppingAtJunction ? bothMiddle : centerSees) {
        if (stoppingAtJunction) { pwm = [0,0]; mark('Junction stop',time); next(); }
        else begin('Advance',time);
      } else if (time-phaseAt >= 500) turnFailure('Approach timeout',time);
    }
    if (step && phase === 'Advance') {
      pwm = Array(2).fill(settings.roll ?? Math.trunc(step.args[0] / 2));
      if (time-phaseAt >= settings.advance) startPivot(time);
    }
    if (step && phase === 'Pre-pivot brake' && time-phaseAt >= settings.brake) startPivot(time);
    if (step && phase === 'Pivot') {
      const left = step.args[3] === 'l' || step.name === 'TurnLeft';
      const [firstPwm,secondPwm,guard] = left ? settings.left : settings.right;
      const leftPwm = eepromMotorOrder ? secondPwm : firstPwm;
      const rightPwm = eepromMotorOrder ? firstPwm : secondPwm;
      if (!centerSees) middleWasClear = true;
      if (!centerSees || offset > 750) departed = true;
      const ready = middleWasClear || time-phaseAt >= guard;
      const verifyBranch = config.exitCheck === 'branch';
      const turnSideOffset = (left ? -1 : 1)*(position-CENTER);
      if (verifyBranch && branchSeen && onLine && !wide && turnSideOffset < -750) {
        branchSeen = false;
        mark('Branch check reset',time);
      }
      if (verifyBranch && !branchSeen) {
        if (clearMiddleScans < 2) {
          clearMiddleScans = centerSees ? 0 : clearMiddleScans+1;
          if (clearMiddleScans === 2) mark('Middle cleared',time);
        }
        const onTurnSide = turnSideOffset > 750 && (left ? sees.slice(0,3) : sees.slice(5)).some(Boolean);
        if (time-phaseAt >= guard && clearMiddleScans >= 2 && onTurnSide && !wide) {
          branchSeen = true;
          mark(left ? 'Left branch seen' : 'Right branch seen',time);
        }
      }
      const armed = verifyBranch ? branchSeen : ready && departed;
      const exitVisible = armed && !wide && onLine;
      const floor = config.captureFloor / 100;
      const progressiveRatio = exitVisible ? floor + (1-floor) * clamp((offset-500)/3000,0,1) : 1;
      if (!slowed && (config.capture === 'progressive' ? progressiveRatio < 1 : (verifyBranch ? branchSeen : departed) && offset <= 1750 && !wide)) {
        slowed = true;
        mark('Pivot slows',time);
      }
      const ratio = config.capture === 'progressive' ? progressiveRatio : slowed ? .75 : 1;
      pwm = [Math.trunc(leftPwm*ratio)*(left ? -1 : 1), Math.trunc(rightPwm*ratio)*(left ? 1 : -1)];
      centered = armed && centerSees && offset <= 750 && !wide ? centered+1 : 0;
      if (verifyBranch && Math.abs(robot.angle-pivotAngle) >= 3*Math.PI/4) turnFailure('Turn angle limit',time);
      else if (time-phaseAt >= guard+750) turnFailure('Pivot timeout',time);
      else if (centered >= 2) {
        const delta = degrees(robot.angle - pivotAngle);
        mark('Center stop',time,Math.abs(delta) + '° ' + (delta < 0 ? 'left' : 'right'));
        lastError = Math.trunc((position-CENTER)*15/7);
        pwm = [0,0];
        next();
      }
    }
    if (step && phase === 'Delay' && time-phaseAt >= step.args[0]) next();
    if (phase !== 'Approach') { lostAt = null; lastTrackedPwm = null; }
    frames.push({ ...robot,time,phase:replayPhase || phase,sensors,line:executingLine,pwm:[...pwm] });
    if (robot.x < -config.offset || robot.y < -config.offset || robot.x > config.width+config.offset || robot.y > config.height+config.offset) {
      finish('Robot left the map',time);
      break;
    }
    const braking = pwm[0] === 0 && pwm[1] === 0;
    if (phase === 'Stopping' && Math.max(Math.abs(robot.left),Math.abs(robot.right),robot.groundSpeed,Math.abs(robot.yaw)*config.track/2) < 2) break;
    advanceRobot(robot,config,pwm,dt,braking,speedPerPwm,chassis);
  }
  return {frames,events,config,result:result || '45 s simulation limit', pending:step?.line};
}

const api = {parseRoute,simulate,suggestStart,fullPwmSpeed};
if (typeof module !== 'undefined') module.exports = api;
else root.AbtikModel = api;
})(globalThis);
