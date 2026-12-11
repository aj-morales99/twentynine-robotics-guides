'use strict';
const byId = id => document.getElementById(id);
const canvas = byId('map'), ctx = canvas.getContext('2d');
const robotPreview = byId('robot-preview'), previewCtx = robotPreview.getContext('2d');
const chart = byId('speed-chart'), plot = chart.getContext('2d');
const bitmap = document.createElement('canvas');
const bitmapCtx = bitmap.getContext('2d');
const sensorMap = document.createElement('canvas');
const sensorCtx = sensorMap.getContext('2d',{willReadFrequently:true});
const form = byId('specs'), editor = byId('code'), setupEditor=byId('setup-code'), timeline = byId('timeline');
const workspaceTabs=[...document.querySelectorAll('.workspace-tabs [role=tab]')];
const numbers = byId('line-numbers'), activeRow = byId('code-active-row');
const {parseRoute,simulate,suggestStart,fullPwmSpeed} = AbtikModel;
const defaults = Object.fromEntries(new FormData(form));
const sensorTags = Array.from({length:8},(_,i)=>{
  const tag=document.createElement('span');
  tag.className='sensor';tag.textContent='F'+i;byId('sensor-line').append(tag);
  return tag;
});
const defaultTurnLeft = [50, 120, 20];
const defaultTurnRight = [120, 50, 20];
const defaultTurnAdvance = 0;
const defaultGapRecovery = 180;
const defaultSetup = [
  'void setup() {',
  '  TurnSpeedLeft(' + defaultTurnLeft.join(', ') + ');',
  '  TurnSpeedRight(' + defaultTurnRight.join(', ') + ');',
  '  SetTurnAdvance(' + defaultTurnAdvance + ');',
  '  SetGapRecovery(' + defaultGapRecovery + ');',
  '}'
].join('\n');
const example = [
  'void Program1() {',
  "  if (!TrackCrossC(100, 0.05, 0.95, 'l')) return;",
  '  TrackTime(65, 0.05, 0.95, 150);',
  '  Stop();',
  '}'
].join('\n');
let image, mapSource, pixels, settings, fileName, start, cursor, run, trackWidth, trackHeight, practiceKey;
let time=0, playing=false, animation=0, placing=false, loadId=0;
let activeLine=0, eventLine=0, tabLeaves=false;
let sketchPrefix='';
let view={x:0,y:0,zoom:1};
function showWorkspace(selected) {
  for(const tab of workspaceTabs) {
    const active=tab===selected;
    tab.setAttribute('aria-selected',String(active));
    tab.tabIndex=active?0:-1;
    byId(tab.getAttribute('aria-controls')).hidden=!active;
  }
}
function validateSettings() {
  if(form.checkValidity())return true;
  if(form.querySelector(':invalid'))showWorkspace(byId('advanced-tab'));
  form.reportValidity();
  return false;
}
for(const tab of workspaceTabs) {
  tab.onclick=()=>showWorkspace(tab);
  tab.onkeydown=event=>{
    const direction=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0;
    const target=direction?workspaceTabs[(workspaceTabs.indexOf(tab)+direction+workspaceTabs.length)%workspaceTabs.length]:
      event.key==='Home'?workspaceTabs[0]:event.key==='End'?workspaceTabs.at(-1):null;
    if(!target)return;
    event.preventDefault();
    showWorkspace(target);
    target.focus();
  };
}
function say(text) {byId('map-status').textContent=text;}
function codeStatus(text,error=false) {
  const message=byId('code-status');
  message.textContent=text;
  message.classList.toggle('error',error);
}
function codeBlock(source,name) {
  const masked=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,comment=>comment.replace(/[^\n]/g,' '));
  const open=new RegExp('\\bvoid\\s+'+name+'\\s*\\(\\s*\\)\\s*\\{').exec(masked);
  if(!open)return null;
  const first=open.index+open[0].length;
  let depth=1,end=first;
  while(end<masked.length&&depth){
    if(masked[end]==='{')depth++;
    if(masked[end]==='}')depth--;
    end++;
  }
  if(depth)throw Error('Close the '+name+'() block before adding code.');
  return {start:open.index,first,end};
}
function codeDraft(value,name) {
  const source=value.replace(/\r\n/g,'\n');
  let program=source, setup='void setup() {\n}';
  sketchPrefix='';
  try {
    const existing=codeBlock(source,'setup');
    if(existing) {
      setup=source.slice(existing.start,existing.end);
      sketchPrefix=source.slice(0,existing.start);
      program=source.slice(existing.end).replace(/^\n+/,'');
    } else {
      const first=codeBlock(source,'Program1')?.first??0;
      const body=source.slice(first).split('\n');
      const settings=[];
      for(let i=0;i<body.length;i++){
        if(/^\s*(?:\/\/.*)?$/.test(body[i]))continue;
        if(!/^\s*(?:SetTurnAdvance|SetGapRecovery|TurnSpeedLeft|TurnSpeedRight|SetTurnBrake|TrackLineColor|SetTrackCrossCenterSensors|SetMuxC0OnLeft)\s*\([^\n]*\);\s*(?:\/\/.*)?$/.test(body[i]))break;
        settings.push('  '+body[i].trim());
        body[i]=null;
      }
      if(settings.length){
        setup='void setup() {\n'+settings.join('\n')+'\n}';
        program=source.slice(0,first)+body.filter(line=>line!==null).join('\n');
      }
    }
  } catch {
    // Keep malformed drafts editable until the missing brace is fixed.
  }
  setupEditor.value=setup;
  byId('setup-status').textContent='';
  programDraft(program,name);
  showSetupFields();
}
function programDraft(program,name) {
  editor.value=program;
  renderLineNumbers();
  byId('code-name').textContent=name;
  invalidate('Run code to replay this program.');
}
function assembledCode() {
  const setup=setupEditor.value.trim();
  if(!/^void\s+setup\s*\(/m.test(setup))throw Error('Setup tab · keep the void setup() block around your settings.');
  const beforeSetup=sketchPrefix||'// Track Lab route. Copy the settings into your existing Abtik setup() before Program1().\n';
  const beforeProgram=beforeSetup+setup+'\n\n';
  const wrap=!/^\s*void\s+(Program1|loop)\s*\(/m.test(editor.value);
  const lead=beforeProgram+(wrap?'void Program1() {\n':'');
  return {source:lead+editor.value+(wrap?'\n}\n':''),programOffset:lead.split('\n').length-1,setupOffset:beforeSetup.split('\n').length-1};
}
function updateTotalWeight() {
  const {front,rear}=form.elements;
  const weight=front.checkValidity()&&rear.checkValidity()?front.valueAsNumber+rear.valueAsNumber:null;
  byId('total-weight').textContent=weight===null?'Total weight · —':'Total weight · '+weight+' g';
}
byId('run-setup-fields').addEventListener('input',event=>{
  updateTotalWeight();
  if(event.target.name==='offset' && event.target.checkValidity() && settings) {
    settings.offset=event.target.valueAsNumber;
    drawSensorPreview();
    if(!run)paint();
  }
  if(run)invalidate('Robot settings changed. Run code again.');
});
function loadSettings() {
  settings=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,['capture','recovery','physics','motorOrder'].includes(key)?value:Number(value)]));
  updateTotalWeight();
  drawSensorPreview();
  trackWidth=settings.width;
  trackHeight=settings.height;
  const speed=(fullPwmSpeed(settings)*.06).toFixed(1);
  const source=settings.measuredSpeed>0?'from your measurement':'estimated from wheel diameter, RPM, and loaded speed factor';
  byId('motor-summary').textContent='Full PWM target · '+speed+' m/min '+source+'.';
}
function prepareImage() {
  loadSettings();
  const aspect=trackWidth/trackHeight;
  bitmap.width=Math.max(6,Math.min(900,Math.round(1300*aspect)));
  bitmap.height=Math.max(6,Math.round(bitmap.width/aspect));
  bitmapCtx.fillStyle='#fff';
  bitmapCtx.fillRect(0,0,bitmap.width,bitmap.height);
  bitmapCtx.drawImage(image,0,0,bitmap.width,bitmap.height);
  // Keep sensor sampling independent of the lower-resolution display canvas.
  const sensorScale=Math.min(1,2600/Math.max(image.naturalWidth,image.naturalHeight));
  sensorMap.width=Math.max(1,Math.round(image.naturalWidth*sensorScale));
  sensorMap.height=Math.max(1,Math.round(image.naturalHeight*sensorScale));
  sensorCtx.fillStyle='#fff';
  sensorCtx.fillRect(0,0,sensorMap.width,sensorMap.height);
  if(practiceKey) {
    const practice=practiceMaps[practiceKey];
    sensorCtx.save();
    sensorCtx.scale(sensorMap.width/practice.width,sensorMap.height/practice.height);
    drawPracticeTrack(sensorCtx,practice);
    sensorCtx.restore();
  } else {
    sensorCtx.drawImage(image,0,0,sensorMap.width,sensorMap.height);
  }
  pixels=sensorCtx.getImageData(0,0,sensorMap.width,sensorMap.height).data;
  canvas.width=bitmap.width;canvas.height=bitmap.height;
  canvas.style.aspectRatio=bitmap.width+'/'+bitmap.height;
  byId('map-title').textContent=fileName;
  byId('map-caption').textContent=Math.round(trackWidth)+' × '+Math.round(trackHeight)+' mm';
}
function pixel(x,y) {
  if (!pixels || x<0 || y<0 || x>=trackWidth || y>=trackHeight) return 0;
  const {width,height}=sensorMap;
  const px=Math.max(0,Math.min(width-1,x/trackWidth*width-.5));
  const py=Math.max(0,Math.min(height-1,y/trackHeight*height-.5));
  const x0=Math.floor(px),y0=Math.floor(py);
  const x1=Math.min(x0+1,width-1),y1=Math.min(y0+1,height-1);
  const dx=px-x0,dy=py-y0;
  const luminance=(col,row)=>{
    const i=(row*width+col)*4;
    return pixels[i]*.213+pixels[i+1]*.715+pixels[i+2]*.072;
  };
  const top=luminance(x0,y0)*(1-dx)+luminance(x1,y0)*dx;
  const bottom=luminance(x0,y1)*(1-dx)+luminance(x1,y1)*dx;
  return 1000*(1-(top*(1-dy)+bottom*dy)/255);
}
async function loadImage(src,label,isDemo,project) {
  const id=++loadId;
  const incoming=new Image();
  try{
    await new Promise((resolve,reject)=>{incoming.onload=resolve;incoming.onerror=reject;incoming.src=src;});
  } catch {
    if(id===loadId) say('This image could not be opened. Try a PNG, JPEG, WebP, or BMP.');
    return false;
  }
  if(id!==loadId)return false;
  image=incoming;fileName=label;mapSource=src;practiceKey=project?.practiceKey;
  if(practiceKey)byId('practice-map').value=practiceKey;
  if(project) {
    for(const key of Object.keys(defaults)) form.elements.namedItem(key).value=project.specs[key];
    byId('heading').value=project.heading;
  } else if(isDemo) {
    form.elements.width.value=defaults.width;form.elements.height.value=defaults.height;
    form.elements.tape.value=defaults.tape;byId('heading').value='0';
  } else {
    form.elements.width.value=form.elements.width.checkValidity()?form.elements.width.value:defaults.width;
    form.elements.height.value=Math.max(100,Math.min(50000,Math.round(Number(form.elements.width.value)*image.height/image.width)));
  }
  prepareImage();
  start=project?project.start:isDemo?{u:685/2438.4,v:262/1524}:null;
  cursor=null;
  byId('zoom-view').setAttribute('aria-pressed','false');
  setPlacing(!start);
  invalidate('Run code to simulate the program.');
  const practice=practiceMaps[practiceKey];
  const atPracticeStart=practice && start?.u===practice.start[0]/practice.width && start?.v===practice.start[1]/practice.height;
  if(!start)say('Click the track to place the front sensor bar. Set the direction with Facing.');
  else if(atPracticeStart && !practice.stripe)say('Front sensor bar placed on the practice track.');
  else if(atPracticeStart || !project)say('Front sensor bar starts behind the start stripe.');
  else say('Saved front sensor position restored.');
  if(typeof project?.code==='string')codeDraft(project.code,project.codeName);
  byId('save-project').disabled=false;
  return true;
}
function invalidate(message) {
  pause();
  time=0;run=null;eventLine=0;
  renderEvents([]);
  setRunControls();
  codeStatus(message);
  paint();
}
function setRunControls() {
  byId('compile').disabled=!image || !start;
  for(const id of ['play','rewind','timeline']) byId(id).disabled=!run;
  timeline.max=run ? run.frames.at(-1).time/1000 : 0;
}
function setPlacing(on) {
  placing=on;
  byId('select-start').setAttribute('aria-pressed',String(on));
}
function placeFront(x,y) {
  const clamp=v=>Math.max(0,Math.min(1,v));
  start={u:clamp(x/trackWidth),v:clamp(y/trackHeight)};
  setPlacing(false);
  byId('zoom-view').setAttribute('aria-pressed','false');
  invalidate('Start updated. Run code again.');
  say('Front sensor bar placed. Check Facing before running.');
}
function initialPose() {
  if (!start) return null;
  const angle=Number(byId('heading').value)*Math.PI/180;
  return {angle,x:start.u*trackWidth-Math.cos(angle)*settings.offset,y:start.v*trackHeight-Math.sin(angle)*settings.offset,left:0,right:0};
}
function compileAndRun() {
  if (!start || !image) return;
  if(!validateSettings())return;
  pause();
  let code;
  try {
    if(trackWidth!==Number(form.elements.width.value)||trackHeight!==Number(form.elements.height.value))prepareImage();
    else loadSettings();
    code=assembledCode();
    const commands=parseRoute(code.source).map(command=>({...command,line:command.line>code.programOffset?command.line-code.programOffset:undefined}));
    if(!commands.length) throw Error('Add a command or load the example code.');
    run=simulate({...settings,start:{x:start.u*trackWidth,y:start.v*trackHeight,angle:Number(byId('heading').value)},
      advance:120,roll:80,pivot:120,exitCheck:'stock',captureFloor:30,lostHold:80,lostSearch:180,lostPwm:60},commands,pixel);
    time=0;eventLine=0;
    codeStatus(run.result+(run.pending ? ' · line '+run.pending : '')+'.');
    renderEvents(run.events);
    setRunControls();paint();startPlayback();
  } catch(error) {
    const message=error.message.replace(/^Line (\d+) · /,(label,line)=>code?
      (Number(line)>code.programOffset?'Program line '+(line-code.programOffset):'Setup line '+Math.max(1,line-code.setupOffset))+' · ':label);
    run=null;time=0;eventLine=0;renderEvents([]);setRunControls();paint();codeStatus(message,true);
  }
}
function renderEvents(events) {
  const list=byId('events');
  list.replaceChildren(...events.map(event=>{
    const row=document.createElement('li');
    const button=document.createElement('button');
    button.type='button';
    button.textContent=(event.line?'L'+event.line+' · ':'')+event.label+' · '+(event.time/1000).toFixed(3)+' s'+(event.detail?' · '+event.detail:'');
    button.onclick=()=>{pause();time=event.time/1000;eventLine=event.line || 0;paint();};
    row.append(button);return row;
  }));
}
function frameIndex() {
  if (!run) return 0;
  return Math.max(0,Math.min(run.frames.length-1,Math.floor(time*1000/settings.scan+.000001)));
}
function drawAbtik(g,{bodyWidth:width,length,offset:front,wheel,pitch},hits) {
  const tire=Math.min(40,width*.25);
  const nose=Math.min(60,length*.4), rear=wheel*.7, halfBoard=width/2-tire;
  const barWidth=Math.max(width*.72,pitch*7+18), rail=width*.28;
  function box(x,y,w,h,r,fill,stroke) {
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill();
    if(stroke){g.strokeStyle=stroke;g.lineWidth=1.6;g.stroke();}
  }
  for(const y of [-rail,rail]) {
    box(4,y-2,front+11,4,2,'#b7c6a4','#68735e');
    box(20,y-6,Math.max(7,nose-19),12,5,'#272a2e','#646d74');
  }
  box(-rear,-halfBoard,nose+rear,halfBoard*2,9,'#252930','#69717b');
  for(const y of [-width*.5,width*.5-tire]) {
    box(-wheel/2,y,wheel,tire,5,'#c52432','#7c1a26');
    box(-wheel*.34,y+2,wheel*.19,tire-4,2,'#e84d53');
  }
  box(16,-width*.19,17,width*.38,4,'#e7b439');
  box(-rear,-halfBoard+2,rear+20,halfBoard*2-4,5,'#1b2630','#848e96');
  box(-10,-width*.12,14,width*.24,2,'#394b55');
  for(const y of [-halfBoard+8,halfBoard-16]) {
    box(-12,y,12,8,2,'#2679ad');
    box(-rear+4,y-4,9,9,4,'#d6dde1');
  }
  box(nose-16,-width*.12,18,width*.24,3,'#286880','#82a2ae');
  for(const y of [-pitch*2.5,0,pitch*2.5]) {
    g.beginPath();g.moveTo(nose-1,0);
    g.bezierCurveTo(nose+(front-nose)*.5,0,nose+(front-nose)*.3,y,front-7,y);
    g.strokeStyle=y===0?'#c9d1dc':'#b44848';g.lineWidth=2;g.stroke();
  }
  box(front-6,-barWidth/2,12,barWidth,4,'#1c2128','#76828b');
  for(let i=0;i<8;i++) {
    const y=(i-3.5)*pitch;
    const pad=Math.min(7,pitch*.78);
    box(front-4,y-pad/2,8,pad,2,hits[i]?'#ffd087':'#e3e7ef');
  }
}
function drawSensorPreview() {
  const g=previewCtx,{offset,bodyWidth,wheel}=settings;
  const scale=Math.min(1.2,280/bodyWidth,173/(offset+12),39/wheel);
  const axleY=195;
  g.clearRect(0,0,robotPreview.width,robotPreview.height);
  g.save();g.translate(168,axleY);g.rotate(-Math.PI/2);g.scale(scale,scale);
  drawAbtik(g,settings,[]);
  g.restore();
  const frontY=axleY-offset*scale;
  g.lineWidth=2;g.strokeStyle='#a4b1bb';g.beginPath();
  g.moveTo(315,frontY);g.lineTo(315,axleY);g.stroke();
  g.fillStyle='#ffd087';g.fillRect(308,frontY-1,14,3);
  g.fillStyle='#31b8d4';g.fillRect(308,axleY-1,14,3);
}
function drawRobot(frame) {
  const {offset,pitch}=settings, cos=Math.cos(frame.angle), sin=Math.sin(frame.angle);
  const hits=Array.from({length:8},(_,i)=>{
    if(frame.sensors)return frame.sensors[i].value>450;
    const y=(i-3.5)*pitch;
    return pixel(frame.x+cos*offset-sin*y,frame.y+sin*offset+cos*y)>450;
  });
  ctx.save();ctx.translate(frame.x,frame.y);ctx.rotate(frame.angle);
  drawAbtik(ctx,settings,hits);
  ctx.restore();
  return hits;
}
function drawChart(stopIndex) {
  plot.clearRect(0,0,chart.width,chart.height);
  if(!run)return;
  const points=run.frames,last=points.at(-1);
  const speed=f=>f.groundSpeed*.06;
  const peak=Math.max(20,Math.ceil(points.reduce((top,f)=>Math.max(top,speed(f)),0)/10)*10);
  const left=50,bottom=chart.height-9,top=10,wide=chart.width-left-12;
  plot.font='12px "Segoe UI", sans-serif';
  plot.fillStyle='#bdc5cd';plot.fillText(peak+' m/min',4,16);plot.fillText('0',4,bottom);
  plot.strokeStyle='#49545e';plot.beginPath();plot.moveTo(left,bottom);plot.lineTo(left+wide,bottom);plot.stroke();
  plot.strokeStyle='#f18c81';plot.lineWidth=1.7;plot.beginPath();plot.moveTo(left,bottom);
  const stride=Math.max(1,Math.floor(points.length/550));
  const duration=Math.max(1,last.time);
  for(let i=0;i<points.length;i+=stride) {
    const f=points[i];
    plot.lineTo(left+f.time/duration*wide,bottom-speed(f)/peak*(bottom-top));
  }
  plot.stroke();
  const x=left+points[stopIndex].time/duration*wide;
  plot.strokeStyle='#ffd087';plot.lineWidth=1;plot.beginPath();plot.moveTo(x,top);plot.lineTo(x,bottom);plot.stroke();
}
function renderLineNumbers() {
  const total=editor.value.split('\n').length;
  if(numbers.childElementCount===total)return;
  numbers.replaceChildren(...Array.from({length:total},(_,i)=>{
    const label=document.createElement('span');
    label.textContent=i+1;
    return label;
  }));
  numbers.children[activeLine-1]?.classList.add('active');
  syncEditorScroll();
}
function syncEditorScroll() {
  numbers.style.transform='translateY('+(-editor.scrollTop)+'px)';
  if(activeLine) {
    const lineHeight=parseFloat(getComputedStyle(editor).lineHeight);
    const y=(activeLine-1)*lineHeight+10-editor.scrollTop;
    activeRow.style.top=y+'px';
    activeRow.hidden=y+lineHeight<=0 || y>=editor.clientHeight;
  } else activeRow.hidden=true;
}
function showActiveLine(line) {
  if(line===activeLine)return;
  numbers.children[activeLine-1]?.classList.remove('active');
  activeLine=line;
  numbers.children[activeLine-1]?.classList.add('active');
  if(line && document.activeElement!==editor) {
    const lineHeight=parseFloat(getComputedStyle(editor).lineHeight);
    const y=(line-1)*lineHeight+10;
    if(y<editor.scrollTop || y+lineHeight>editor.scrollTop+editor.clientHeight) {
      editor.scrollTop=Math.max(0,y-editor.clientHeight/2);
    }
  }
  syncEditorScroll();
}
function paint() {
  if(!image)return;
  const index=frameIndex();
  const frame=run?.frames[index] || initialPose();
  const zoom=byId('zoom-view').getAttribute('aria-pressed')==='true' && frame?2.8:1;
  const clip=(n,max)=>Math.max(0,Math.min(max,n));
  view={zoom,x:zoom>1?clip(frame.x-trackWidth/zoom/2,trackWidth-trackWidth/zoom):0,y:zoom>1?clip(frame.y-trackHeight/zoom/2,trackHeight-trackHeight/zoom):0};
  const sx=canvas.width*zoom/trackWidth,sy=canvas.height*zoom/trackHeight;
  ctx.setTransform(sx,0,0,sy,-view.x*sx,-view.y*sy);
  ctx.drawImage(bitmap,0,0,trackWidth,trackHeight);
  if (run && index>0) {
    for(const [offset,color] of [[0,'#31b8d4'],[settings.offset,'#ffd087']]) {
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2.5/sx;ctx.lineJoin='round';
      const point=f=>[f.x+Math.cos(f.angle)*offset,f.y+Math.sin(f.angle)*offset];
      ctx.moveTo(...point(run.frames[0]));
      for(let i=1;i<=index;i+=Math.max(1,Math.floor(10/settings.scan)))ctx.lineTo(...point(run.frames[i]));
      ctx.lineTo(...point(frame));ctx.stroke();
    }
  }
  const hits=frame?drawRobot(frame):[];
  if(start) {
    const x=start.u*trackWidth,y=start.v*trackHeight;
    ctx.strokeStyle='#157457';ctx.lineWidth=2/sx;ctx.beginPath();ctx.arc(x,y,8/sx,0,Math.PI*2);ctx.stroke();
    ctx.font=(12/sx)+'px "Segoe UI", sans-serif';
    const w=ctx.measureText('START · FRONT').width;
    const labelX=Math.min(x+13/sx,view.x+trackWidth/zoom-w-12/sx);
    const labelY=Math.max(y-21/sy,view.y+3/sy);
    ctx.fillStyle='#164137';ctx.fillRect(labelX,labelY,w+10/sx,17/sy);
    ctx.fillStyle='#eafff8';ctx.fillText('START · FRONT',labelX+5/sx,labelY+12/sy);
  }
  if(placing&&cursor&&canvas===document.activeElement){
    ctx.strokeStyle='#a8232b';ctx.lineWidth=2/sx;ctx.beginPath();
    ctx.moveTo(cursor.x-7/sx,cursor.y);ctx.lineTo(cursor.x+7/sx,cursor.y);
    ctx.moveTo(cursor.x,cursor.y-7/sy);ctx.lineTo(cursor.x,cursor.y+7/sy);ctx.stroke();
  }
  sensorTags.forEach((tag,i)=>tag.classList.toggle('on',!!hits[i]));
  byId('time').textContent=time.toFixed(2)+' / '+(run ? (run.frames.at(-1).time/1000).toFixed(2) : '0.00')+' s';
  byId('velocity').textContent='Ground speed · '+Math.round((frame?.groundSpeed || 0)*.06)+' m/min';
  byId('drive-pwm').textContent='PWM L/R · '+(frame?.pwm || [0,0]).join('/');
  byId('grip-state').hidden=!frame?.gripLimited;
  const line=eventLine || frame?.line || 0;
  showActiveLine(line);
  byId('run-section').textContent=line ? 'Line '+line+' · '+frame.phase : (frame?.phase || 'Ready');
  timeline.value=time;
  drawChart(index);
}
function pause() {
  playing=false;cancelAnimationFrame(animation);byId('play').textContent='Play run';
}
function startPlayback() {
  if(!run)return;
  if(playing){pause();return;}
  eventLine=0;
  const duration=run.frames.at(-1).time/1000;
  if(time>=duration) time=0;
  playing=true;byId('play').textContent='Pause';
  const startTime=performance.now()-time*1000;
  function tick(now){
    time=Math.min(duration,(now-startTime)/1000);paint();
    if(time>=duration)pause();else animation=requestAnimationFrame(tick);
  }
  animation=requestAnimationFrame(tick);
}
editor.addEventListener('scroll',syncEditorScroll);
editor.addEventListener('input',()=>{
  renderLineNumbers();
  if(run)invalidate('Code changed. Run it again.');
});
new ResizeObserver(syncEditorScroll).observe(editor);
editor.addEventListener('blur',()=>{tabLeaves=false;});
editor.addEventListener('keydown',event=>{
  if(event.key==='Escape'){tabLeaves=true;return;}
  if(event.key!=='Tab' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing)return;
  if(tabLeaves){tabLeaves=false;return;}
  event.preventDefault();
  const start=editor.selectionStart,end=editor.selectionEnd,text=editor.value;
  if(!event.shiftKey && !text.slice(start,end).includes('\n')) {
    editor.setRangeText('  ',start,end,'end');
  } else {
    const first=start===0 ? 0 : text.lastIndexOf('\n',start-1)+1;
    const tail=end>start&&text[end-1]==='\n'?end-1:end;
    const after=text.indexOf('\n',tail);
    const last=after===-1?text.length:after;
    const original=text.slice(first,last);
    const changed=original.split('\n').map(line=>event.shiftKey ? line.replace(/^(?:\t| {1,2})/,''):'  '+line).join('\n');
    editor.setRangeText(changed,first,last,start===end?'preserve':'select');
  }
  editor.dispatchEvent(new Event('input',{bubbles:true}));
});
byId('compile').onclick=compileAndRun;
byId('restore-example').onclick=()=>codeDraft(defaultSetup+'\n\n'+(practiceKey?practiceCode(practiceKey):example),'Program1.ino');
byId('new-route').onclick=()=>{
  if(editor.value.trim()&&!window.confirm('Replace the current code with a blank route?'))return;
  programDraft('void Program1() {\n  Stop();\n}','Program1.ino');
  byId('builder').open=true;
  byId('step-type').focus();
};
byId('code-file').onchange=async event=>{
  const file=event.target.files[0];
  if(!file)return;
  try {codeDraft(await file.text(),file.name);}
  catch {codeStatus('Could not read this file.',true);}
  event.target.value='';
};
function download(value,name,type) {
  const url=URL.createObjectURL(new Blob([value],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
byId('save-code').onclick=()=>{
  try {download(assembledCode().source,byId('code-name').textContent,'text/plain');}
  catch(error){codeStatus(error.message,true);}
};
byId('map-file').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  event.target.value='';
  const reader=new FileReader();
  const id=++loadId;
  reader.onload=()=>{if(id===loadId)loadImage(reader.result,file.name,false);};
  reader.onerror=()=>{if(id===loadId)say('Could not read this image. Try opening it again.');};
  reader.readAsDataURL(file);
};
byId('demo').onclick=()=>loadImage(roboquestMap,'Roboquest example',true);
byId('select-start').onclick=()=>{if(image){setPlacing(true);say('Click the tape where the front sensor bar should be placed.');}};
byId('suggest-start').onclick=()=>{
  if(!image)return;
  const found=suggestStart(bitmap.width,bitmap.height,(x,y)=>pixel(x/bitmap.width*trackWidth,y/bitmap.height*trackHeight)>500,settings.tape/trackWidth*bitmap.width);
  if(!found){say('No clear short cross marker found. Use Place front sensor bar.');return;}
  placeFront(found.x/bitmap.width*trackWidth,found.y/bitmap.height*trackHeight);
  say('Short cross marker suggested. Verify the front placement and facing direction.');
};
canvas.onclick=event=>{
  if(!placing)return;
  const rect=canvas.getBoundingClientRect();
  placeFront(view.x+(event.clientX-rect.left)*trackWidth/rect.width/view.zoom,
    view.y+(event.clientY-rect.top)*trackHeight/rect.height/view.zoom);
};
canvas.onkeydown=event=>{
  if(!placing||!image)return;
  cursor ||= {x:(start?.u??.5)*trackWidth,y:(start?.v??.5)*trackHeight};
  if(event.key==='Enter'){event.preventDefault();placeFront(cursor.x,cursor.y);return;}
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
  if(!delta)return;event.preventDefault();
  const step=event.shiftKey?25:5;
  cursor.x=Math.max(0,Math.min(trackWidth,cursor.x+delta[0]*step));
  cursor.y=Math.max(0,Math.min(trackHeight,cursor.y+delta[1]*step));
  paint();
};
byId('heading').onchange=()=>invalidate('Facing changed. Run code again.');
byId('zoom-view').onclick=event=>{const button=event.currentTarget;button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));paint();};
byId('play').onclick=startPlayback;
byId('rewind').onclick=()=>{pause();time=0;eventLine=0;paint();};
timeline.oninput=()=>{pause();time=Number(timeline.value);eventLine=0;paint();};
form.onsubmit=event=>{event.preventDefault();if(image){prepareImage();invalidate('Settings applied. Run code again.');}};
byId('motor-050').onclick=()=>{
  form.elements.rpm.value='960';
  form.elements.load.value='1';
  form.elements.measuredSpeed.value='';
  form.elements.recovery.value='eeprom';
  form.elements.motorOrder.value='eeprom';
  if(image && form.checkValidity()){
    prepareImage();
    invalidate('050 / 16GA profile applied. Run code again.');
  }
};
byId('reset').onclick=()=>{
  for(const [key,value] of Object.entries(defaults)){if(!['width','height','tape'].includes(key))form.elements.namedItem(key).value=value;}
  if(image&&validateSettings()){prepareImage();invalidate('Abtik reference settings restored.');}
};
const projectStatus=byId('project-status');
function readProject(data) {
  const validText=(value,max)=>typeof value==='string' && value.length<=max;
  const validPosition=data?.start===null || ['u','v'].every(key=>Number.isFinite(data?.start?.[key]) && data.start[key]>=0 && data.start[key]<=1);
  const raster=/^data:(?:image\/(?:png|jpeg|webp|bmp|x-ms-bmp)|application\/octet-stream);base64,/i;
  if(data?.format!=='abtik-track-lab' || data.version!==1 || !validText(data.map,60_000_000) || !raster.test(data.map) ||
    !validPosition || !validText(data.code,1_000_000) || !validText(data.codeName,255) || !validText(data.mapName,255) ||
    ![...byId('heading').options].some(option=>option.value===data.heading)) throw Error('Choose a valid Track Lab project file.');
  if(data.practiceKey!==undefined && !Object.hasOwn(practiceMaps,data.practiceKey))throw Error('Unknown practice map in this project.');
  // Version 1 projects created before this setting used the legacy motor order.
  const specs = {motorOrder:'legacy', ...data.specs};
  for(const key of Object.keys(defaults)) {
    const field=form.elements.namedItem(key).cloneNode(true), value=specs[key];
    field.removeAttribute('form');
    if(typeof value!=='string')throw Error('This project is missing its robot settings.');
    field.value=value;
    if(field.value!==value || !field.checkValidity() || (field.tagName==='SELECT' && !value))throw Error('Invalid project setting: '+key+'.');
  }
  return {...data, specs};
}
byId('save-project').onclick=()=>{
  if(!validateSettings())return;
  try {
    const data={format:'abtik-track-lab',version:1,map:mapSource,mapName:fileName,practiceKey,start,heading:byId('heading').value,
      specs:Object.fromEntries(new FormData(form)),code:assembledCode().source,codeName:byId('code-name').textContent};
    readProject(data);
    const name=fileName.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*]/g,'-');
    download(JSON.stringify(data),name+'.abtik.json','application/json');
    projectStatus.textContent='Project prepared for download.';
  } catch(error){projectStatus.textContent=error.message;}
};
byId('project-file').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  const id=++loadId;
  try {
    if(file.size>64_000_000)throw Error('This project is larger than 64 MB.');
    const data=readProject(JSON.parse(await file.text()));
    if(id!==loadId)return;
    if(await loadImage(data.map,data.mapName,false,data))projectStatus.textContent='Opened '+file.name+'.';
  } catch(error){if(id===loadId)projectStatus.textContent=error instanceof SyntaxError?'This file is not a Track Lab project.':error.message;}
};
byId('reference-route').onclick=()=>loadImage(roboquestMap,'Roboquest 2026',true,{
  specs:{...defaults,recovery:'bounded',motorOrder:'legacy'},heading:'0',start:{u:745/2438.4,v:262/1524},
  code:roboquestReferenceRoute,codeName:'Roboquest-sub-12.txt'
});
const brandMark=new Image();
brandMark.src=practiceLogo;
const brandReady=brandMark.decode();
function practiceCode(key) {
  const {duration}=practiceMaps[key];
  return 'void Program1() {\n  TrackTime(95, 0.04, 0.65, '+duration+');\n  Stop();\n}';
}
async function loadPractice(key, starter=false) {
  const request=++loadId;
  await brandReady;
  if(request!==loadId)return;
  const practice=practiceMaps[key];
  return loadImage(drawPracticeMap(practice,brandMark).toDataURL('image/png'),practice.name,false,{
    specs:{...Object.fromEntries(new FormData(form)),width:String(practice.width),height:String(practice.height),tape:'30'},
    start:{u:practice.start[0]/practice.width,v:practice.start[1]/practice.height},heading:'0',practiceKey:key,
    ...(starter?{code:defaultSetup+'\n\n'+practiceCode(key),codeName:'Program1.ino'}:{})
  });
}
byId('load-practice').onclick=()=>loadPractice(byId('practice-map').value);
byId('save-practice').onclick=async()=>{
  const key=byId('practice-map').value;
  await brandReady;
  drawPracticeMap(practiceMaps[key],brandMark).toBlob(blob=>{if(blob)download(blob,'abtik-'+key+'-practice.png','image/png');},'image/png');
};
byId('load-pid-code').onclick=()=>{
  programDraft(practiceCode(byId('practice-map').value),'Program1.ino');
  showWorkspace(byId('program-tab'));
};

const stepForm=byId('step-form'), stepType=byId('step-type');
const tuning=[['pwm','Approach PWM',100,0,255],['kp','kP',.05,0,10,'any'],['kd','kD',.95,0,10,'any']];
function turnSetting(name, [left, right, guard]) {
  return {
    fields:[['left','First PWM argument',left,0,255],['right','Second PWM argument',right,0,255],['ms','Early guard (ms)',guard,0,32767]],
    help:'The guard gives the bar time to clear the incoming tape. A confirmed exit can finish the pivot early.',
    code:f=>name+'('+[f.left,f.right,f.ms].join(', ')+');'
  };
}
const stepOptions={
  time:{fields:[...tuning,['ms','Duration (ms)',500,1,2147483647]],help:'Use your tested PWM and gains. Time this section from where the previous step ends.',
    code:f=>'TrackTime('+[f.pwm,f.kp,f.kd,f.ms].join(', ')+');'},
  cross:{fields:[['trigger','Junction trigger',{L:'Left edge (F0)',R:'Right edge (F7)',C:'Center pair (F2 and F5 by default)'}],
    ['action','After detection',{p:'Pass through',l:'Turn left',r:'Turn right',s:'Stop'}],...tuning],
    help:'The trigger finds the junction. The action tells the robot where to go. A failed detection or turn ends the route.',
    code:f=>"if (!TrackCross"+f.trigger+'('+[f.pwm,f.kp,f.kd,"'"+f.action+"'"].join(', ')+')) return;'},
  arc:{fields:[['left','First Motor PWM',60,-255,255],['right','Second Motor PWM',120,-255,255],['ms','Duration (ms)',150,1,65535]],
    help:'Both motors follow these PWM values for the set time. A timed arc ignores the sensors until your next tracking command. Test it at low speed on the robot.',
    code:f=>'Motor('+f.left+', '+f.right+');\ndelay('+f.ms+');'},
  advance:{fields:[['ms','Advance time (ms)',defaultTurnAdvance,0,65535],['pwm','Advance PWM (optional)','',0,255]],
    help:'Moves the axle closer to the junction before a left or right turn. Set 0 ms to disable it. Leave PWM blank for half the approach PWM.',
    code:f=>'SetTurnAdvance('+f.ms+(f.pwm===''?'':', '+f.pwm)+');'},
  turnLeft:turnSetting('TurnSpeedLeft',defaultTurnLeft),
  turnRight:turnSetting('TurnSpeedRight',defaultTurnRight),
  gap:{fields:[['ms','Recovery timeout (ms)',defaultGapRecovery,0,65535],['pwm','Fixed gap PWM (optional)','',0,255]],
    help:'Leave PWM blank to use the active tracking speed. A centered gap carries straight. An off-center loss uses last-side steering. Set 0 ms for original V1.0 behavior.',
    code:f=>'SetGapRecovery('+f.ms+(f.pwm===''?'':', '+f.pwm)+');'}
};
function previewStep(form=stepForm,type=stepType,prefix='step') {
  const data=Object.fromEntries(new FormData(form));
  const code=stepOptions[type.value].code(data);
  byId(prefix+'-preview').textContent=form.checkValidity()?code:'Fill in the fields to preview the code.';
  return code;
}
function showStepFields(form=stepForm,type=stepType,prefix='step') {
  const step=stepOptions[type.value];
  byId(prefix+'-fields').replaceChildren(...step.fields.map(([name,title,value,min,max,precision])=>{
    const label=document.createElement('label');label.textContent=title;
    const input=document.createElement(typeof value==='object'?'select':'input');input.name=name;
    if(input.tagName==='SELECT'){
      for(const [key,text] of Object.entries(value))input.add(new Option(text,key));
    } else {
      input.type='number';input.value=value;input.min=min;input.max=max;input.step=precision||'1';input.required=value!=='';
    }
    label.append(input);return label;
  }));
  byId(prefix+'-help').textContent=step.help;
  previewStep(form,type,prefix);
}
stepType.onchange=()=>showStepFields();
stepForm.oninput=()=>previewStep();
stepForm.onsubmit=event=>{
  event.preventDefault();
  const status=byId('step-status');
  try {
    const code=previewStep();
    const command=parseRoute(code)[0];
    const source=editor.value;
    const masked=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,comment=>comment.replace(/[^\n]/g,' '));
    const open=/\bvoid\s+Program1\s*\(\s*\)\s*\{/.exec(masked);
    if(!open && /\bvoid\s+(?:setup|loop)\s*\(/.test(masked))throw Error('Add a Program1() block before using the helper.');
    const first=open?open.index+open[0].length:0;
    let end=first, depth=open?1:0;
    while(open && end<masked.length && depth){
      if(masked[end]==='{')depth++;
      if(masked[end]==='}')depth--;
      if(depth)end++;
    }
    if(depth)throw Error('Close the Program1() block before adding a step.');
    if(!open)end=masked.length;
    const body=masked.slice(first,end);
    let found=[...body.matchAll(/^[ \t]*Stop\(\);/gm)].at(-1);
    const beforeStop=body.slice(0,found?.index??body.length);
    const finish=/^[ \t]*(?:if\s*\(\s*!\s*)?TrackCross[CLR]?\([^\n]*,\s*'s'\s*\)(?:\s*\)\s*return)?;\s*$/m.exec(beforeStop.trimEnd());
    if(finish&&beforeStop.slice(finish.index+finish[0].length).trim()==='')found=finish;
    const indent=open?'  ':'';
    let offset=found?first+found.index:end;
    if(!found && open && source.slice(source.lastIndexOf('\n',end-1)+1,end).trim()==='')offset=source.lastIndexOf('\n',end-1)+1;
    const prefix=offset>0 && source[offset-1]!=='\n'?'\n':'';
    const suffix=source[offset]==='\n'?'':'\n';
    editor.setRangeText(prefix+indent+code.replaceAll('\n','\n'+indent)+suffix,offset,offset,'end');
    editor.dispatchEvent(new Event('input',{bubbles:true}));
    status.textContent='Added '+command.name+' to the program.';
  } catch(error){status.textContent=error.message;}
};
const setupForm=byId('setup-helper'),setupType=byId('setup-step-type');
const previewSetup=()=>previewStep(setupForm,setupType,'setup-step');
function setupCall(body,name) {
  return [...body.matchAll(new RegExp('^[ \\t]*'+name+'\\s*\\([^\\n]*?\\);','gm'))].at(-1);
}
function showSetupFields() {
  showStepFields(setupForm,setupType,'setup-step');
  try {
    const command=parseRoute(previewSetup())[0];
    const block=codeBlock(setupEditor.value,'setup');
    const prior=block&&setupCall(setupEditor.value.slice(block.first,block.end-1),command.name);
    if(!prior)return;
    const [current]=parseRoute(prior[0]);
    stepOptions[setupType.value].fields.forEach(([field],index)=>{
      setupForm.elements.namedItem(field).value=current.args[index]??'';
    });
    previewSetup();
  } catch {
    // The editor can contain an incomplete command while it is being edited.
  }
}
setupType.onchange=showSetupFields;
setupForm.oninput=previewSetup;
setupEditor.oninput=()=>{
  if(run)invalidate('Setup changed. Run code again.');
  byId('setup-status').textContent='';
};
setupForm.onsubmit=event=>{
  event.preventDefault();
  const status=byId('setup-status');
  try{
    const code=previewSetup();
    const command=parseRoute(code)[0];
    const source=setupEditor.value;
    const block=codeBlock(source,'setup');
    if(!block)throw Error('Keep the void setup() block around your settings.');
    const body=source.slice(block.first,block.end-1);
    const prior=setupCall(body,command.name);
    const call=/^[ \t]*Program1\s*\(\s*\)\s*;/m.exec(body);
    const index=block.first+(prior?.index??call?.index??body.length);
    const prefix=index>0&&source[index-1]!=='\n'?'\n':'';
    setupEditor.setRangeText(prefix+'  '+code+(prior?'':'\n'),index,index+(prior?.[0].length??0),'end');
    setupEditor.dispatchEvent(new Event('input'));
    status.textContent=(prior?'Updated ':'Added ')+command.name+' in Setup.';
  }catch(error){status.textContent=error.message;}
};
showStepFields();
loadPractice('basic',true);
