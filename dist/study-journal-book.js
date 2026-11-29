const WIDTH = 920;
const HEIGHT = 520;
const SPINE_TOP = [449.5, 120];
const SPINE_BOTTOM = [479.5, 366.5];
const SIZE = 640;
const INK_RESOLUTION = 512;
const book = document.querySelector('#book');
const canvas = document.querySelector('#pages');
const studyScene = book.closest('.study');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const sound = document.querySelector('#sound');
const position = document.querySelector('#position');
const portraitPrevious = document.querySelector('#portrait-previous');
const portraitNext = document.querySelector('#portrait-next');
const portraitFolio = document.querySelector('#portrait-folio');
const portrait = matchMedia('(orientation: portrait)');
const transcript = document.querySelector('#transcript');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Top and bottom silhouettes of the two sheets in Book_Table.png, in half-resolution pixels.
const profiles = {
  L: [
    [449.5,429,409,389,369,349,329,309,289,264,237.5],
    [120,105,99,98,100,104,108,112,115,116,115.5],
    [479.5,454,428,401,374,347,318,290,263,233,202.5],
    [366.5,348.5,342.5,342,345,351,357,362,365,365.5,365]
  ],
  R: [
    [449.5,469,490,512,534,556,578,599,620,641,662],
    [120,105,98,96,97,101,104,107,107.5,106.5,104],
    [479.5,507,532,557,585,613,640,668,695,724,750.5],
    [366.5,348,339.5,337,338,341,344,347,347,345,342]
  ]
};
const entries = [
  { title: '旅の手帖', chapter: '扉', mark: 'compass',
    lines: ['霧の谷から星の岬まで。', '地図の余白をたどった、六つの記録。'] },
  { title: '霧の谷', chapter: '第一章', mark: 'mountain',
    lines: ['夜明け前、谷は乳白色に沈んでいた。', '川の音を頼りに石橋を渡ると、', '向こう岸で最初の鳥が鳴いた。'] },
  { title: '杉の森', chapter: '第二章', mark: 'trees',
    lines: ['杉の梢から雨粒が落ちる。', '根元の苔に靴跡を残さぬよう、', '倒れた幹を伝って森を抜けた。'] },
  { title: '湖畔の宿', chapter: '第三章', mark: 'cabin',
    lines: ['窓辺の灯が水面に揺れていた。', '宿の主人は濡れた地図を広げ、', '岬までの道を指でなぞった。'] },
  { title: '星の岬', chapter: '第四章', mark: 'moon',
    lines: ['岬の先で潮騒が途切れた。', '沖の灯が一つずつ消えていき、', '夜空の星だけが残った。'] },
  { title: '帰り道', chapter: '終章', mark: 'compass',
    lines: ['朝、拾った小石を手帖に挟む。', 'また来る日までと岬に背を向け、', '来た道をゆっくり引き返した。'] }
];
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (a, b, t) => a + (b - a) * t;
const other = side => side === 'L' ? 'R' : 'L';
const pageSide = index => index % 2 === 0 ? 'L' : 'R';
const spreadCount = entries.length;

function profile(side, u, v) {
  const [topX, topY, bottomX, bottomY] = profiles[side];
  const column = Math.min(9, Math.floor(u * 10));
  const t = u * 10 - column;
  const sample = values => {
    const a = values[column];
    const b = values[column + 1];
    const slopeA = (b - (values[column - 1] ?? a)) / 2;
    const slopeB = ((values[column + 2] ?? b) - a) / 2;
    return mix(a, b, t*t*(3-2*t)) + t*(1-t)*((1-t)*slopeA - t*slopeB);
  };
  return [mix(sample(topX), sample(bottomX), v), mix(sample(topY), sample(bottomY), v)];
}

function illustration(ctx, mark) {
  const line = points => {
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.stroke();
  };
  const circle = (x,y,r) => { ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.stroke(); };
  ctx.save();
  ctx.translate(320, 323);
  ctx.strokeStyle = '#5c412bcc';
  ctx.lineWidth = 2.8;
  circle(0, 0, 76);
  if (mark === 'compass') {
    circle(0, 0, 60);
    line([[0,-83],[10,-11],[45,0],[10,11],[0,83],[-10,11],[-45,0],[-10,-11],[0,-83]]);
    line([[0,-83],[0,83]]);
    line([[-37,-37],[-20,-20]]);
    line([[37,37],[20,20]]);
    line([[37,-37],[20,-20]]);
    line([[-37,37],[-20,20]]);
  } else if (mark === 'mountain') {
    line([[-70,30],[-38,5],[-22,15],[10,-48],[62,33]]);
    line([[-8,-12],[10,-48],[23,-10],[13,-19],[2,-7]]);
    line([[-58,43],[-14,37],[18,47],[57,40]]);
    line([[-42,53],[-6,50],[17,57]]);
    circle(-35,-24,9);
  } else if (mark === 'trees') {
    for (const [x,y,h] of [[-34,32,49],[0,39,86],[35,32,58]]) {
      line([[x,y-h],[x,y+8]]);
      for (const ratio of [.38,.64,.88]) {
        const branch = y-h+h*ratio;
        line([[x-h*ratio*.27,branch+7],[x,branch-7],[x+h*ratio*.27,branch+7]]);
      }
    }
    line([[-62,43],[-21,47],[11,43],[61,43]]);
  } else if (mark === 'cabin') {
    line([[-48,2],[0,-38],[46,2],[-48,2]]);
    line([[-36,2],[-36,39],[34,39],[34,2]]);
    line([[-12,39],[-12,17],[9,17],[9,39]]);
    line([[-58,48],[-20,48],[9,53],[57,48]]);
    line([[20,-22],[20,-37],[30,-37],[30,-13]]);
    circle(-30,-31,6);
  } else {
    ctx.beginPath();
    ctx.arc(-5,-16,31,-1.16,1.8,true);
    ctx.quadraticCurveTo(21,0,7,-44);
    ctx.stroke();
    for (const [x,y] of [[37,-21],[39,10],[-50,2]]) {
      line([[x-4,y],[x+4,y]]);
      line([[x,y-5],[x,y+5]]);
    }
    line([[-61,40],[-26,30],[2,48],[55,48]]);
  }
  ctx.restore();
}

function artwork(entry = null) {
  const layer = document.createElement('canvas');
  layer.width = layer.height = INK_RESOLUTION;
  if (entry === null) return layer;
  const ctx = layer.getContext('2d');
  ctx.scale(INK_RESOLUTION/SIZE, INK_RESOLUTION/SIZE);
  const page = entries[entry];
  const serif = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4c311ded';
  ctx.font = '18px Georgia';
  ctx.fillText('T H E   W A Y F A R E R ’ S   J O U R N A L', 320, 90);
  ctx.strokeStyle = '#8d6d43';
  ctx.beginPath();
  ctx.moveTo(120, 109);
  ctx.lineTo(520, 109);
  ctx.stroke();
  ctx.font = `22px ${serif}`;
  ctx.fillText(page.chapter, 320, 158);
  ctx.font = `56px ${serif}`;
  ctx.fillText(page.title, 320, 227);
  illustration(ctx, page.mark);
  ctx.font = `30px ${serif}`;
  page.lines.forEach((line, row) => ctx.fillText(line, 320, 441 + row * 38, 500));
  ctx.font = '21px Georgia';
  ctx.fillText(String(entry + 1).padStart(2, '0'), 320, 583);
  ctx.font = `25px ${serif}`;
  if (entry > 0) ctx.fillText('‹ 前の頁', 133, 583);
  if (entry < spreadCount-1) ctx.fillText('次の頁 ›', 507, 583);
  return layer;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function makeRenderer(gl, ink, paper) {
  const vertex = `
    attribute vec2 uv;
    attribute vec3 start;
    attribute vec3 end;
    uniform float phase, direction, corner, bounce;
    varying vec2 tex;
    varying vec2 surface;
    varying vec2 tangent;
    varying vec2 sourcePoint, landingPoint;
    void main() {
      float lift = sin(phase * 3.14159265);
      float angle = phase * 3.14159265 +
        lift * (1.25 * (uv.x - 0.42) + 0.62 * (uv.y - corner) * uv.x);
      float gutter = mix(${SPINE_TOP[0]}, ${SPINE_BOTTOM[0]}, uv.y);
      float width = mix(abs(start.x - gutter), abs(end.x - gutter), phase);
      float z = width * sin(angle) * 0.78 + bounce * pow(uv.x, 2.0) * (0.55 + 0.45 * uv.y);
      float x = gutter + direction * width * cos(angle);
      float y = mix(start.y, end.y, phase) - z * (0.12 + 0.42 * uv.y)
        + lift * 15.0 * uv.x * (uv.y - corner);
      float dA = lift * (1.25 + 0.62 * (uv.y - corner));
      float dx = mix(abs(start.z), abs(end.z), phase) * cos(angle) - width * sin(angle) * dA;
      float dz = (mix(abs(start.z), abs(end.z), phase) * sin(angle) + width * cos(angle) * dA) * 0.78;
      // Interpolate vectors so crossing the angle's ±π boundary cannot create a seam.
      tangent = normalize(vec2(dx, dz));
      tex = uv;
      surface = vec2(x, y);
      sourcePoint = start.xy;
      landingPoint = end.xy;
      gl_Position = vec4(x / 460.0 - 1.0, 1.0 - y / 260.0, -z / 350.0, 1.0);
    }`;
  const fragment = `
    precision highp float;
    uniform sampler2D paper, frontInk, backInk;
    uniform int mode;
    uniform float phase, strength, shadowCenter, shadowWidth, shadowOpacity;
    varying vec2 tex;
    varying vec2 surface;
    varying vec2 tangent;
    varying vec2 sourcePoint, landingPoint;
    vec3 samplePaper(vec2 p) {
      return texture2D(paper, (p - vec2(${paperRegion.x}.0, ${paperRegion.y}.0))
        / vec2(${paperRegion.width}.0, ${paperRegion.height}.0)).rgb;
    }
    void main() {
      if (mode == 2) {
        float d = (surface.x - shadowCenter - (surface.y - 245.0) * 0.12) / shadowWidth;
        float falloff = exp(-d*d) * smoothstep(0.0, 0.12, tex.y) * (1.0 - smoothstep(0.83, 1.0, tex.y));
        gl_FragColor = vec4(0.16, 0.092, 0.037, shadowOpacity * falloff);
      } else if (mode == 0) {
        gl_FragColor = texture2D(frontInk, tex);
      } else {
        vec3 paperColor = mix(samplePaper(sourcePoint), samplePaper(landingPoint), smoothstep(0.0, 1.0, phase));
        vec4 print = gl_FrontFacing ? texture2D(frontInk, tex) : texture2D(backInk, tex);
        float face = gl_FrontFacing ? 1.0 : -1.0;
        float incidence = face * dot(normalize(tangent), vec2(cos(0.57), -sin(0.57)));
        float shading = 0.77 + 0.27 * max(0.0, incidence);
        vec3 printed = paperColor * (1.0 - print.a) + print.rgb;
        gl_FragColor = vec4(printed * mix(1.0, shading, strength), 1.0);
      }
    }`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms = Object.fromEntries(
    ['phase','direction','corner','bounce','mode','strength','shadowCenter','shadowWidth','shadowOpacity','paper','frontInk','backInk']
      .map(name => [name, gl.getUniformLocation(program, name)])
  );
  const scalar = (name, value) => gl.uniform1f(uniforms[name], value);

  // Preserve the traced knots horizontally while keeping the buffer small.
  const columns = 50;
  const rows = 26;
  const indices = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x;
      const b = a + columns + 1;
      indices.push(a, a+1, b, a+1, b+1, b);
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  const meshes = {};
  for (const side of ['L','R']) {
    const data = [];
    const sample = (s, u, v) => {
      const point = profile(s, u, v);
      const low = Math.max(0,u-.002);
      const high = Math.min(1,u+.002);
      const dx = (profile(s,high,v)[0] - profile(s,low,v)[0]) / (high-low);
      return [...point, dx];
    };
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= columns; x++) {
        const u = x / columns;
        const v = y / rows;
        data.push(u,v,...sample(side,u,v),...sample(other(side),u,v));
      }
    }
    meshes[side] = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes[side]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  }

  function texture(source, mipmap = false) {
    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return id;
  }
  const paperTexture = texture(paper);
  const blankTexture = texture(ink[0], true);
  const overlays = ink.map((layer, index) => index % 2 ? texture(layer, true) : blankTexture);
  const attributes = ['uv','start','end'].map(name => gl.getAttribLocation(program, name));
  function draw(side, phase, corner, bounce, mode) {
    gl.bindBuffer(gl.ARRAY_BUFFER, meshes[side]);
    attributes.forEach((attribute, i) => {
      gl.enableVertexAttribArray(attribute);
      gl.vertexAttribPointer(attribute, i === 0 ? 2 : 3, gl.FLOAT, false, 32, [0,8,20][i]);
    });
    gl.frontFace(side === 'R' ? gl.CW : gl.CCW);
    scalar('direction', side === 'R' ? 1 : -1);
    scalar('phase', phase);
    scalar('corner', corner);
    scalar('bounce', bounce);
    gl.uniform1i(uniforms.mode, mode);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  }

  function bind(name, unit, image) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.uniform1i(uniforms[name], unit);
  }

  return (spread, turn) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const base = [spread * 2, spread * 2 + 1];
    if (turn) {
      const movingIndex = turn.direction === 1 ? 1 : 0;
      base[movingIndex] += turn.direction * 2;
    }
    base.forEach(index => {
      bind('frontInk', 0, overlays[index]);
      draw(pageSide(index), 0, 0, 0, 0);
    });
    if (turn) {
      const { direction, phase, corner, bounce } = turn;
      const source = spread * 2 + (direction === 1 ? 1 : 0);
      const shade = Math.sin(phase * Math.PI);
      scalar('shadowCenter', 449.5 + direction * Math.cos(phase * Math.PI) * 128);
      scalar('shadowWidth', 35 + shade * 75);
      scalar('shadowOpacity', .34 * shade + bounce / 210);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const side of ['L','R']) draw(side, 0, 0, 0, 2);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      bind('frontInk', 0, overlays[source]);
      bind('backInk', 1, overlays[source + direction]);
      bind('paper', 2, paperTexture);
      scalar('strength', clamp(shade * 1.7 + bounce / 18));
      draw(pageSide(source), phase, corner, bounce, 1);
    }
  };
}

let spread = 0;
let turn = null;
let pointer = null;
let renderer;
let ink;
let paper;
let instant = false;
let muted = false;
let playingSound;
const turnModes = {
  normal: {
    travel: 590, settle: 210, audioOffset: .08,
    audio: new Audio('audio/study-journal/A_single_thick_antiq_%231-1795941364533.mp3')
  },
  fast: {
    travel: 320, settle: 110, audioOffset: .14,
    audio: new Audio('audio/study-journal/A_single_thick_antiq_%232-1795941364534.mp3')
  }
};
for (const mode of Object.values(turnModes)) mode.audio.preload = 'auto';

function playSound({ audio, audioOffset }) {
  if (muted) return;
  playingSound?.pause();
  playingSound = audio;
  audio.currentTime = audioOffset;
  audio.play().catch(() => {});
}

function render() {
  renderer?.(spread, turn);
}

function updateControls() {
  previous.disabled = !renderer || spread === 0;
  next.disabled = !renderer || spread === spreadCount-1;
  position.value = `${String(spread+1).padStart(2, '0')} / ${String(spreadCount).padStart(2, '0')}`;
  portraitPrevious.disabled = previous.disabled;
  portraitNext.disabled = next.disabled;
  portraitFolio.value = position.value;
  const page = entries[spread];
  const title = document.createElement('h2');
  const body = document.createElement('p');
  title.textContent = page.title;
  body.textContent = page.lines.join('');
  transcript.replaceChildren(title, body);
}

function finish() {
  spread += turn.direction;
  turn = null;
  render();
  updateControls();
}


function animate({ travel, settle }) {
  const active = turn;
  let started;
  function frame(time) {
    if (active !== turn) return;
    started ??= time;
    const elapsed = time-started;
    const t = clamp(elapsed/travel);
    active.phase = t*t*(3-2*t);
    const impact = Math.max(0, (elapsed-travel)/settle);
    active.bounce = 24 * Math.abs(Math.sin(impact*4)) * Math.exp(-impact*4.5);
    if (elapsed < travel+settle) {
      render();
      requestAnimationFrame(frame);
    } else {
      finish();
    }
  }
  requestAnimationFrame(frame);
}

function canTurn(direction) {
  return renderer && !studyScene.inert && !turn && !pointer &&
    spread+direction >= 0 && spread+direction < spreadCount;
}

function step(direction, corner = .92, mode = turnModes.normal) {
  if (!canTurn(direction)) return;
  turn = { direction, corner, phase: 0, bounce: 0 };
  playSound(mode);
  if (instant || reducedMotion.matches) {
    finish();
    return;
  }
  animate(mode);
}

function point(event, rect = book.getBoundingClientRect()) {
  return { x: (event.clientX-rect.left)/rect.width, y: (event.clientY-rect.top)/rect.height };
}

function edge({x, y}) {
  const px = x*WIDTH;
  const py = y*HEIGHT;
  const [previousX, previousY] = profile('R', 133/SIZE, 570/SIZE);
  if (canTurn(-1) && Math.abs(px-previousX) < 29 && Math.abs(py-previousY) < 16) return -1;
  for (const [side, direction] of [['L',-1],['R',1]]) {
    if (!canTurn(direction)) continue;
    const top = profile(side, 1, 0);
    const bottom = profile(side, 1, 1);
    if (py < top[1]-10 || py > bottom[1]+10) continue;
    const v = clamp((py-top[1])/(bottom[1]-top[1]));
    const foreEdge = profile(side, 1, v)[0];
    const innerEdge = profile(side, .62, v)[0];
    if ((foreEdge-px)*direction >= -16 && (px-innerEdge)*direction >= 0) return direction;
  }
  return 0;
}

book.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || pointer || turn || !renderer || studyScene.inert) return;
  const rect = book.getBoundingClientRect();
  const start = point(event, rect);
  const singlePage = portrait.matches;
  const direction = singlePage ? 0 : edge(start);
  if (!singlePage && !direction) return;
  const corner = clamp((start.y*HEIGHT-SPINE_TOP[1])/(SPINE_BOTTOM[1]-SPINE_TOP[1]));
  pointer = {
    id: event.pointerId, direction, corner, start, rect, singlePage,
    scale: singlePage ? rect.width / studyScene.clientWidth : 1/.66,
    moved: false, speed: 0,
    samples: [{ x: start.x, time: event.timeStamp }]
  };
  book.setPointerCapture(event.pointerId);
  book.dataset.dragging = '';
});

function sampleGesture(gesture, { x, y }, time) {
  const { start, rect, direction, scale, samples } = gesture;
  gesture.moved ||= Math.hypot((x-start.x)*rect.width, (y-start.y)*rect.height) > 9;
  while (samples.length > 1 && samples[1].time <= time-110) samples.shift();
  const oldest = samples[0];
  const distance = (direction ? (oldest.x-x)*direction : Math.abs(oldest.x-x))*scale;
  const elapsed = time-oldest.time;
  if (distance >= .045 && elapsed > 0) {
    gesture.speed = Math.max(gesture.speed, distance*1000/elapsed);
  }
  samples.push({ x, time });
}

book.addEventListener('pointermove', event => {
  if (!pointer) {
    book.toggleAttribute('data-edge', !portrait.matches && Boolean(edge(point(event))));
    return;
  }
  if (pointer.id === event.pointerId) sampleGesture(pointer, point(event, pointer.rect), event.timeStamp);
});

function release(event, canceled) {
  if (!pointer || pointer.id !== event.pointerId) return;
  const gesture = pointer;
  pointer = null;
  delete book.dataset.dragging;
  delete book.dataset.edge;
  if (book.hasPointerCapture(event.pointerId)) book.releasePointerCapture(event.pointerId);
  if (canceled) return;
  const end = point(event, gesture.rect);
  sampleGesture(gesture, end, event.timeStamp);
  const dx = gesture.start.x-end.x;
  const mode = gesture.moved && gesture.speed >= 1.55 ? turnModes.fast : turnModes.normal;
  if (gesture.singlePage) {
    const horizontal = Math.abs(dx)*gesture.rect.width;
    const vertical = Math.abs(gesture.start.y-end.y)*gesture.rect.height;
    if (Math.abs(dx)*gesture.scale >= .08 && horizontal > vertical*1.25) {
      step(Math.sign(dx), gesture.corner, mode);
    }
    return;
  }
  const inward = dx*gesture.direction*gesture.scale;
  if (gesture.moved && inward < .065) return;
  step(gesture.direction, gesture.corner, mode);
}
book.addEventListener('pointerup', event => release(event, false));
book.addEventListener('pointercancel', event => release(event, true));
book.addEventListener('lostpointercapture', event => release(event, true));
book.addEventListener('pointerleave', () => delete book.dataset.edge);
previous.addEventListener('click', () => step(-1));
next.addEventListener('click', () => step(1));
portraitPrevious.addEventListener('click', () => step(-1));
portraitNext.addEventListener('click', () => step(1));
window.addEventListener('keydown', event => {
  if (studyScene.inert || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  step(direction);
});
sound.addEventListener('click', () => {
  muted = !muted;
  sound.setAttribute('aria-pressed', String(!muted));
  sound.querySelector('span').textContent = muted ? 'OFF' : 'ON';
  if (muted) playingSound?.pause();
});

function resize() {
  const rect = book.getBoundingClientRect();
  const dpi = Math.min(window.devicePixelRatio || 1, 1.8, 1700/rect.width);
  canvas.width = Math.max(1, Math.round(rect.width*dpi));
  canvas.height = Math.max(1, Math.round(rect.height*dpi));
  render();
}

function fallback() {
  const replacement = canvas.cloneNode();
  canvas.replaceWith(replacement);
  instant = true;
  return current => {
    replacement.width = canvas.width;
    replacement.height = canvas.height;
    const ctx = replacement.getContext('2d');
    ctx.scale(canvas.width/WIDTH, canvas.height/HEIGHT);
    for (const index of [current*2,current*2+1]) {
      const side = pageSide(index);
      const upperGutter = profile(side, 0, .12);
      const upperOutside = profile(side, 1, .12);
      const lowerGutter = profile(side, 0, .88);
      ctx.save();
      ctx.transform(
        (upperOutside[0]-upperGutter[0])/SIZE, 0,
        (lowerGutter[0]-upperGutter[0])/SIZE, 250/SIZE,
        upperGutter[0], 100
      );
      ctx.drawImage(ink[index], 0, 0, SIZE, SIZE);
      ctx.restore();
    }
  };
}

async function initialize() {
  updateControls();
  const blank = artwork();
  ink = entries.flatMap((_, index) => [blank, artwork(index)]);
  let gl;
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL is unavailable');
    paper = await loadImage(paperAsset);
    renderer = makeRenderer(gl, ink, paper);
  } catch (error) {
    console.warn(error);
    renderer = fallback();
  }
  resize();
  updateControls();
  new ResizeObserver(resize).observe(book);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer = null;
    if (pointer) {
      const id = pointer.id;
      pointer = null;
      delete book.dataset.dragging;
      delete book.dataset.edge;
      if (book.hasPointerCapture(id)) book.releasePointerCapture(id);
    }
    turn = null;
    updateControls();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    renderer = makeRenderer(gl, ink, paper);
    resize();
    updateControls();
  });
}

initialize();
