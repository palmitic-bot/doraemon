// newyear.js — จับฉลากปีใหม่: ใส่ชื่อ → เลือกคนแรก → หมุนวงล้อต่อกันเป็นทอด ๆ จนทุกคนจับครบ
// chain = วงที่กำลังเล่น (chain[0] คือคนเริ่ม) คนที่ i จับได้คนที่ i+1 / loops = วงที่ปิดแล้ว คนสุดท้ายของวงจับได้คนเริ่ม
// ชื่อคนเริ่มอยู่ในวงล้อด้วย ถ้าหมุนได้ตอนยังมีคนเหลือ วงนั้นปิด แล้วเลือกคนเริ่มใหม่จากคนที่เหลือ
// ทุกช่องบนวงล้อมีโอกาสเท่ากัน สุ่มผลก่อนเริ่มหมุน ท่าหมุนมีไว้ลุ้นอย่างเดียว ไม่เปลี่ยนผล
const KEY = 'palmitic.newyear.v1';
const MAX = 60;
const COLORS = ['#eab949', '#ff5d8f', '#5cc8b4', '#f7efe1', '#8f7bea', '#ff9457'];
const MISSIONS = [
  'อวยพรปีใหม่ให้ทุกคน 1 ประโยค', 'นับถอยหลัง 5 4 3 2 1 พร้อมกันทั้งวง', 'ทายก่อนว่าจะได้ใคร',
  'ทำท่าดีใจล่วงหน้า 3 วินาที', 'บอกเป้าหมายปีหน้า 1 ข้อ', 'ชมคนที่นั่งข้าง ๆ 1 อย่าง',
  'เล่าเรื่องดีที่สุดของปีนี้สั้น ๆ', 'ร้องเพลงปีใหม่ท่อนที่จำได้', 'ใบ้ของขวัญที่เตรียมมา 1 คำ',
  'ขอเสียงปรบมือจากทั้งวง', 'ทำหน้าเหมือนถูกรางวัลที่ 1', 'หมุนตัว 1 รอบก่อนหมุนวงล้อ',
];

let root = null, s, rotation, raf, timers, spinning, fx, audio, resizeFn;

/* ---------- ตัวช่วย ---------- */
const esc = (t) => t.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const $ = (q) => root.querySelector(q);
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
const mod = (a, n) => ((a % n) + n) % n;
function randInt(n) { // สุ่มแบบไม่เอนเอียง
  const lim = Math.floor(4294967296 / n) * n, b = new Uint32Array(1);
  do { crypto.getRandomValues(b); } while (b[0] >= lim);
  return b[0] % n;
}
function parse(text) { // ตัดเลขลำดับหน้าชื่อ เผื่อก๊อปมาจากไลน์ เช่น "1. สมชาย"
  return text.split(/\n/).map((l) => l.replace(/^\s*\d+\s*[.)]\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const dupes = (list) => [...new Set(list.filter((n, i) => list.indexOf(n) !== i))];
const names = () => parse(s.text);
const rest = () => { const out = new Set([...s.loops.flat(), ...s.chain]); return names().filter((n) => !out.has(n)); };
const closing = () => !rest().length;
// เหลือคนเดียวแล้วปิดวงไม่ได้ เพราะคนนั้นจะต้องจับได้ตัวเอง
const lastOne = () => s.chain.length > 1 && rest().length === 1;
function onWheel() {
  const left = rest(), start = s.chain[0];
  if (!left.length) return [start];
  if (s.chain.length === 1 || left.length === 1) return left; // คนเริ่มหมุนเอง ไม่ใส่ชื่อตัวเอง
  return names().filter((n) => n === start || left.includes(n));
}
const clear = () => { s.chain = []; s.loops = []; };
function undo() { // ย้อนข้ามวงได้: เปิดวงก่อนหน้ากลับมา ให้คนสุดท้ายหมุนใหม่
  if (s.chain.length > 1) s.chain.pop(); else s.chain = s.loops.pop();
  s.phase = 'play'; save(); render();
}
const newYear = () => { const d = new Date(); return d.getFullYear() + (d.getMonth() >= 6 ? 1 : 0) + 543; };
const pickMission = () => MISSIONS[randInt(MISSIONS.length)];

function load() {
  const base = { phase: 'names', text: '', first: '', chain: [], loops: [], missions: true, sound: true, mission: '' };
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d.text === 'string' && Array.isArray(d.chain)) {
      const m = { ...base, ...d }, list = parse(m.text);
      if (m.phase === 'done' && m.chain.length) { m.loops = [m.chain]; m.chain = []; } // ผลที่บันทึกจากเวอร์ชันก่อน
      const ready = { names: true, first: true, play: m.chain.length, next: m.loops.length, done: m.loops.length }[m.phase];
      return ready && [...m.loops.flat(), ...m.chain].every((n) => list.includes(n)) ? m : { ...base, text: m.text };
    }
  } catch (e) { /* เริ่มใหม่ */ }
  return base;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* เล่นต่อได้ แค่ไม่จำ */ } }

// ปุ่มที่ล้างผล ต้องแตะ 2 ครั้ง
function twice(btn, fn, ask = 'แตะอีกครั้งเพื่อยืนยัน') {
  const label = btn.textContent; let armed = false;
  btn.addEventListener('click', () => {
    if (armed) { fn(); return; }
    armed = true; btn.textContent = ask; btn.classList.add('sure');
    later(() => { armed = false; btn.textContent = label; btn.classList.remove('sure'); }, 3500);
  });
}

/* ---------- เสียง ---------- */
function wake() {
  if (!s.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
  } catch (e) { audio = null; }
}
function tone(freq, dur, { type = 'triangle', vol = 0.12, at = 0 } = {}) {
  if (!s.sound || !audio) return;
  const t = audio.currentTime + at, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
const tick = () => tone(1150, 0.035, { type: 'square', vol: 0.035 });
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.38, { at: i * 0.1 }));

/* ---------- พลุ + กระดาษสี ---------- */
function makeFx(canvas) {
  const c = canvas.getContext('2d'); let ps = [], id = 0, last = 0;
  function size() {
    const d = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * d; canvas.height = innerHeight * d; c.setTransform(d, 0, 0, d, 0, 0);
  }
  function step(now) {
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016); last = now;
    c.clearRect(0, 0, innerWidth, innerHeight);
    ps = ps.filter((p) => (p.life -= dt) > 0 && p.y < innerHeight + 30);
    ps.forEach((p) => {
      p.vy += p.g * dt; p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
      c.globalAlpha = Math.min(1, p.life * 1.6); c.fillStyle = p.color;
      c.save(); c.translate(p.x, p.y); c.rotate(p.a);
      if (p.dot) { c.beginPath(); c.arc(0, 0, p.w, 0, 7); c.fill(); }
      else c.fillRect(-p.w / 2, -p.h * Math.abs(Math.cos(p.a * 1.7)) / 2, p.w, p.h * Math.abs(Math.cos(p.a * 1.7)) + 1);
      c.restore();
    });
    c.globalAlpha = 1;
    id = ps.length ? requestAnimationFrame(step) : 0;
  }
  function go() { if (!id) { last = performance.now(); id = requestAnimationFrame(step); } }
  const col = () => COLORS[Math.floor(Math.random() * COLORS.length)];
  size();
  return {
    size,
    confetti(n = 110) {
      if (calm()) return;
      for (let i = 0; i < n; i++) {
        const left = i % 2, a = (left ? -1.05 : -2.09) + (Math.random() - 0.5) * 0.8, v = 500 + Math.random() * 650;
        ps.push({ x: left ? -5 : innerWidth + 5, y: innerHeight * 0.72, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 620, drag: 0.9,
          a: Math.random() * 6, spin: (Math.random() - 0.5) * 14, w: 7, h: 12, life: 2.6 + Math.random(), color: col() });
      }
      go();
    },
    firework() {
      if (calm()) return;
      const x = innerWidth * (0.15 + Math.random() * 0.7), y = innerHeight * (0.12 + Math.random() * 0.35), color = col();
      for (let i = 0; i < 54; i++) {
        const a = (i / 54) * Math.PI * 2, v = (i % 3 ? 250 : 150) * (0.85 + Math.random() * 0.3);
        ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 110, drag: 1.6, a: 0, spin: 0, w: 2.3, dot: true,
          life: 0.9 + Math.random() * 0.5, color: i % 3 ? color : '#fff6dc' });
      }
      tone(90, 0.3, { type: 'sine', vol: 0.16 }); go();
    },
    stop() { cancelAnimationFrame(id); id = 0; ps = []; c.clearRect(0, 0, innerWidth, innerHeight); },
  };
}

/* ---------- วงล้อ ---------- */
function drawWheel() {
  const cv = root && $('#nyWheel'); if (!cv) return;
  const list = onWheel(), n = list.length, S = 720, R = S / 2, c = cv.getContext('2d');
  cv.width = cv.height = S; c.translate(R, R);
  const seg = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const a0 = i * seg - Math.PI / 2;
    let ci = i % COLORS.length;
    if (i === n - 1 && n > 1 && ci === 0) ci = 2; // ช่องสุดท้ายไม่ให้สีซ้ำช่องแรก
    c.beginPath(); if (n > 1) c.moveTo(0, 0);
    c.arc(0, 0, R - 4, a0, a0 + seg); c.closePath();
    c.fillStyle = COLORS[ci]; c.fill();
    if (n > 1) { c.strokeStyle = 'rgba(19,16,24,.55)'; c.lineWidth = n > 30 ? 2 : 4; c.stroke(); }
    // ชื่อวางตามแนวรัศมี อ่านจากขอบเข้าหาแกน
    const room = R - 150;
    let fs = Math.min(46, Math.max(13, (R - 80) * seg * 0.62)), label = list[i];
    c.save(); c.rotate(a0 + seg / 2); c.fillStyle = '#131018'; c.textAlign = 'right'; c.textBaseline = 'middle';
    const font = () => { c.font = `700 ${fs}px Kanit, sans-serif`; };
    font();
    while (c.measureText(label).width > room && fs > 24) { fs -= 1; font(); }
    if (c.measureText(label).width > room) {
      const ch = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('th').segment(label)].map((x) => x.segment) : [...label];
      while (ch.length > 1 && c.measureText(ch.join('') + '…').width > room) ch.pop();
      label = ch.join('') + '…';
    }
    c.fillText(label, R - 40, 0); c.restore();
  }
  // หมุดรอบขอบ (ตำแหน่งเดียวกับจังหวะเสียงติ๊ก)
  const pegs = pegCount(n);
  for (let i = 0; i < pegs; i++) {
    const a = (i / pegs) * Math.PI * 2 - Math.PI / 2;
    c.beginPath(); c.arc(Math.cos(a) * (R - 17), Math.sin(a) * (R - 17), pegs > 40 ? 4 : 6, 0, 7);
    c.fillStyle = '#fff6dc'; c.fill(); c.strokeStyle = 'rgba(19,16,24,.6)'; c.lineWidth = 2; c.stroke();
  }
}
const pegCount = (n) => n * Math.ceil(14 / n);

const outQuint = (t) => 1 - Math.pow(1 - t, 5);
const outCubic = (t) => 1 - Math.pow(1 - t, 3);
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// คืนจังหวะหมุนเป็นท่อน ๆ ท่อนสุดท้ายจบที่ end (องศาที่คำนวณจากผลที่สุ่มไว้แล้ว) เสมอ
function choreograph(end, seg, n) {
  if (calm()) return [{ to: end, ms: 900, ease: outCubic }];
  const nudge = Math.min(seg, 70), pool = ['smooth', 'smooth', 'long'];
  if (n > 1) pool.push('creep', 'back', 'restart');
  switch (pool[randInt(pool.length)]) {
    case 'long': return [{ to: end, ms: 7600, ease: (t) => 1 - Math.pow(1 - t, 6) }];
    case 'creep': return [ // เกือบหยุดก่อนถึง แล้วไหลต่ออีกนิด
      { to: end - nudge, ms: 4700, ease: outQuint }, { to: end - nudge, ms: 750, say: 'หยุดแล้ว… หรือยัง?' },
      { to: end, ms: 1700, ease: inOut, say: 'ยังไม่จบ!' }];
    case 'back': return [ // เลยไปแล้วไหลย้อนกลับ
      { to: end + nudge, ms: 4700, ease: outQuint }, { to: end + nudge, ms: 700, say: 'ได้แล้ว… เอ๊ะ' },
      { to: end, ms: 1500, ease: inOut, say: 'ไหลย้อนกลับ!' }];
    case 'restart': return [ // หยุดหลอก แล้วหมุนใหม่อีกรอบ
      { to: end - 720 - nudge * 1.4, ms: 3300, ease: outQuint }, { to: end - 720 - nudge * 1.4, ms: 800, say: 'คนนี้แหละ… ล้อเล่น' },
      { to: end, ms: 3600, ease: (t) => 1 - Math.pow(1 - t * t * (2 - t), 3), say: 'หมุนอีกรอบ!' }];
    default: return [{ to: end, ms: 5200, ease: outQuint }];
  }
}

function spin() {
  if (spinning || s.phase !== 'play') return;
  wake(); spinning = true;
  const list = onWheel(), n = list.length, seg = 360 / n, win = randInt(n);
  const landed = win * seg + seg * (0.14 + Math.random() * 0.72);
  const base = rotation + 360 * 6;
  const end = base + mod(-landed - base, 360);
  const steps = choreograph(end, seg, n);
  const wheel = $('#nyWheel'), flap = $('#nyFlap'), live = $('#nyLive'), say = $('#nySay'), box = $('#nyStage');
  $('#nySpin').disabled = true; $('#nySpin').textContent = 'กำลังลุ้น…';
  root.querySelectorAll('.ny-tools button').forEach((b) => { b.disabled = true; });
  box.classList.add('spinning');
  const pegStep = 360 / pegCount(n);
  let k = 0, start = performance.now(), from = rotation, lastPeg = Math.floor(rotation / pegStep), lastTick = 0, bend = 0;
  if (steps[0].say) say.textContent = steps[0].say;
  function frame(now) {
    if (!root) return;
    let st = steps[k], t = Math.min(1, Math.max(0, (now - start) / st.ms));
    rotation = st.ease ? from + (st.to - from) * st.ease(t) : st.to;
    wheel.style.transform = `rotate(${rotation}deg)`;
    const peg = Math.floor(rotation / pegStep);
    if (peg !== lastPeg) { bend = peg > lastPeg ? -24 : 24; lastPeg = peg; if (now - lastTick > 42) { tick(); lastTick = now; } }
    bend *= 0.84; flap.style.transform = `translateX(-50%) rotate(${bend}deg)`;
    const at = list[Math.floor(mod(-rotation, 360) / seg) % n];
    if (live.textContent !== at) live.textContent = at;
    if (t >= 1) {
      from = st.to; start = now; k++;
      if (k >= steps.length) { flap.style.transform = 'translateX(-50%)'; box.classList.remove('spinning'); land(list[win]); return; }
      if (steps[k].say) say.textContent = steps[k].say;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
}

function land(name) {
  const giver = s.chain[s.chain.length - 1], closed = name === s.chain[0];
  if (closed) { s.loops.push(s.chain); s.chain = []; s.phase = closing() ? 'done' : 'next'; } else s.chain.push(name);
  s.mission = pickMission();
  save();
  later(() => reveal(giver, name, closed), calm() ? 100 : 500);
}

function reveal(giver, name, closed) {
  const last = s.phase === 'done';
  const next = last ? 'ดูผลทั้งหมด 🎆' : closed ? 'เลือกคนเริ่มคนใหม่' : `ถึงตา ${esc(name)} หมุนต่อ`;
  const o = $('#nyReveal');
  o.innerHTML = `
    <div class="ny-pop" role="dialog" aria-modal="true" aria-label="ผลจับฉลาก">
      <div class="ny-gift" aria-hidden="true"><i class="ny-rays"></i><i class="ny-lid"></i><i class="ny-box"></i></div>
      <p class="ny-giver"><b>${esc(giver)}</b> จับได้</p>
      <p class="ny-name">${esc(name)}</p>
      ${closed ? `<p class="g-sub">วนกลับมาหาคนเริ่มแล้ว ${last ? 'ครบทุกคนพอดี' : `ยังเหลืออีก ${rest().length} คน`}</p>` : ''}
      <button class="g-btn ny-wide" id="nyNext" type="button" disabled>${next}</button>
    </div>`;
  o.classList.add('on');
  [330, 330, 392].forEach((f, i) => tone(f, 0.1, { at: i * 0.16 }));
  later(() => {
    o.classList.add('open'); fanfare(); fx.confetti(last ? 170 : 100);
    if (navigator.vibrate) navigator.vibrate([40, 40, 90]);
    later(() => { const b = $('#nyNext'); b.disabled = false; b.focus({ preventScroll: true }); }, 350);
  }, calm() ? 50 : 850);
  $('#nyNext').addEventListener('click', () => { spinning = false; rotation = mod(rotation, 360); render(); });
}

/* ---------- หน้าจอ ---------- */
const head = (t, sub) => `<div class="g-head"><h1 class="g-title">${t}</h1><p class="g-sub">${sub}</p></div>`;

function render() {
  timers.forEach(clearTimeout); timers = []; fx.stop();
  ({ names: viewNames, first: viewFirst, play: viewPlay, next: viewNext, done: viewDone })[s.phase]();
  window.scrollTo(0, 0);
}
const view = (html) => { $('#nyView').innerHTML = html; const o = $('#nyReveal'); o.className = 'ny-reveal'; o.innerHTML = ''; };
const go = (phase) => { s.phase = phase; save(); render(); };

function viewNames() {
  view(`
    ${head(`จับฉลากปีใหม่ ${newYear()} 🎁`, 'พิมพ์ชื่อทุกคน บรรทัดละ 1 คน หรือวางจากไลน์ได้เลย')}
    <textarea class="g-input ny-names" id="nyNames" aria-label="รายชื่อ บรรทัดละ 1 คน" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="สมชาย&#10;น้องฟ้า&#10;พี่บอย"></textarea>
    <p class="ny-count" id="nyCount" role="status"></p>
    <label class="ny-check"><input type="checkbox" id="nyMis" ${s.missions ? 'checked' : ''}> มีภารกิจสนุก ๆ ก่อนหมุนแต่ละตา</label>
    <button class="g-btn ny-wide" id="nyGo" type="button">เริ่มจับฉลาก</button>`);
  const ta = $('#nyNames'), out = $('#nyCount'), btn = $('#nyGo');
  const check = () => {
    const l = names(), d = dupes(l);
    const err = d.length ? `ชื่อซ้ำ: ${d.join(', ')} — เติมชื่อเล่นหรือนามสกุลให้ต่างกัน`
      : l.length > MAX ? `ใส่ได้สูงสุด ${MAX} คน ตอนนี้มี ${l.length} คน` : '';
    out.textContent = err || (l.length < 2 ? `${l.length} คน — ต้องมีอย่างน้อย 2 คน` : `ทั้งหมด ${l.length} คน`);
    out.classList.toggle('bad', !!err); btn.disabled = !!err || l.length < 2;
  };
  ta.value = s.text; check();
  ta.addEventListener('input', () => { s.text = ta.value; save(); check(); });
  $('#nyMis').addEventListener('change', (e) => { s.missions = e.target.checked; save(); });
  btn.addEventListener('click', () => { wake(); ta.blur(); go('first'); });
}

function viewFirst() {
  const l = names(); if (!l.includes(s.first)) s.first = '';
  view(`
    ${head('ใครหมุนเป็นคนแรก? 👑', 'เลือกคนเปิดวง ชื่อคนนี้จะอยู่ในวงล้อให้คนอื่นหมุนได้ด้วย')}
    <div class="ny-pick" id="nyPick" role="group" aria-label="เลือกคนแรก">${l.map((n, i) => `<button type="button" data-i="${i}" aria-pressed="${n === s.first}">${esc(n)}</button>`).join('')}</div>
    <div class="ny-dock">
      <button class="g-btn ny-wide" id="nyBegin" type="button"></button>
      <div class="g-row"><button class="g-btn ghost sm" id="nyBack" type="button">แก้รายชื่อ</button><button class="g-btn ghost sm" id="nyRand" type="button">สุ่มคนแรกให้</button></div>
    </div>`);
  const btn = $('#nyBegin');
  const mark = () => {
    root.querySelectorAll('#nyPick button').forEach((b) => b.setAttribute('aria-pressed', String(l[+b.dataset.i] === s.first)));
    btn.disabled = !s.first; btn.textContent = s.first ? `ให้ ${s.first} เริ่มก่อน` : 'แตะชื่อคนแรก';
  };
  mark();
  $('#nyPick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { s.first = l[+b.dataset.i]; save(); mark(); } });
  $('#nyRand').addEventListener('click', () => {
    s.first = l[randInt(l.length)]; save(); mark();
    $('#nyPick [aria-pressed="true"]').scrollIntoView({ block: 'center' });
  });
  $('#nyBack').addEventListener('click', () => go('names'));
  btn.addEventListener('click', () => { wake(); clear(); s.chain = [s.first]; s.mission = pickMission(); rotation = 0; go('play'); });
}

function viewPlay() {
  const total = names().length, len = s.chain.length, turn = s.loops.flat().length + len, who = s.chain[len - 1], end = closing();
  const path = [...s.loops.map((l) => [...l, l[0]]), s.chain].map((l) => l.map((n) => `<span>${esc(n)}</span>`).join('<b>→</b>')).join('<b>|</b>');
  view(`
    <div class="ny-turn"><span class="g-tag">ตาที่ ${turn}/${total}</span>
      <h1 class="g-title"><span>${esc(who)}</span> หมุนเลย!</h1>
      <p class="g-sub" id="nySay" aria-live="polite">${end ? 'คนสุดท้ายแล้ว หมุนเพื่อปิดวง' : s.missions ? `ภารกิจ: ${s.mission}` : `ยังไม่ถูกจับ ${rest().length} คน`}</p></div>
    <div class="ny-stage" id="nyStage">
      ${Array.from({ length: 20 }, (_, i) => `<i class="ny-bulb" style="--a:${i * 18}deg;--d:${(i % 2) * 0.45}s"></i>`).join('')}
      <div class="ny-flap" id="nyFlap"></div>
      <canvas class="ny-wheel" id="nyWheel" role="img" aria-label="วงล้อรายชื่อที่เหลือ" style="transform:rotate(${rotation}deg)"></canvas>
      <div class="ny-hub" aria-hidden="true">🎁</div>
    </div>
    <p class="ny-live" id="nyLive">${lastOne() ? 'เหลือคนเดียว ต้องได้คนนี้ก่อนปิดวง' : 'แตะวงล้อหรือกดปุ่ม'}</p>
    <button class="g-btn ny-wide" id="nySpin" type="button">${end ? 'หมุนปิดวง 🎆' : 'หมุนวงล้อ'}</button>
    ${turn > 1 ? `<div class="ny-chain" id="nyChain" aria-label="ผลที่ออกแล้ว">${path}</div>` : ''}
    <div class="g-row ny-tools">
      ${turn > 1 ? '<button class="g-btn ghost sm" id="nyUndo" type="button">ย้อน 1 ตา</button>' : ''}
      <button class="g-btn ghost sm" id="nySound" type="button"></button>
      <button class="g-btn ghost sm" id="nyReset" type="button">เริ่มใหม่</button>
    </div>`);
  drawWheel();
  if (document.fonts && document.fonts.load) document.fonts.load('700 30px Kanit', 'กขAb').then(drawWheel).catch(() => {});
  const ch = $('#nyChain'); if (ch) ch.scrollLeft = ch.scrollWidth;
  $('#nySpin').addEventListener('click', spin); $('#nyStage').addEventListener('click', spin);
  const snd = $('#nySound'), label = () => { snd.textContent = s.sound ? 'เสียง: เปิด' : 'เสียง: ปิด'; };
  label(); snd.addEventListener('click', () => { s.sound = !s.sound; save(); label(); wake(); });
  twice($('#nyReset'), () => { clear(); go('first'); }, 'แตะอีกครั้งเพื่อล้างผล');
  const un = $('#nyUndo');
  if (un) twice(un, undo, 'แตะอีกครั้งเพื่อย้อน');
}

// วงปิดก่อนครบคน: เด้งให้เลือกคนเริ่มใหม่จากคนที่ยังไม่ถูกจับ
function viewNext() {
  const left = rest(); let pick = '';
  view('');
  const o = $('#nyReveal'); o.classList.add('on');
  o.innerHTML = `
    <div class="ny-pop" role="dialog" aria-modal="true" aria-labelledby="nyNextT">
      <h1 class="g-title" id="nyNextT" tabindex="-1">ใครเริ่มคนต่อไป? 👑</h1>
      <p class="g-sub">วงที่ ${s.loops.length} ปิดแล้ว ยังเหลือ ${left.length} คน เลือกคนเริ่มคนใหม่</p>
      <div class="ny-pick" id="nyPick" role="group" aria-label="เลือกคนเริ่มคนใหม่">${left.map((n, i) => `<button type="button" data-i="${i}">${esc(n)}</button>`).join('')}</div>
      <button class="g-btn ny-wide" id="nyBegin" type="button"></button>
      <div class="g-row"><button class="g-btn ghost sm" id="nyUndo" type="button">ย้อน 1 ตา</button><button class="g-btn ghost sm" id="nyRand" type="button">สุ่มให้</button></div>
    </div>`;
  const btn = $('#nyBegin');
  const mark = () => {
    o.querySelectorAll('#nyPick button').forEach((b) => b.setAttribute('aria-pressed', String(left[+b.dataset.i] === pick)));
    btn.disabled = !pick; btn.textContent = pick ? `ให้ ${pick} เริ่มต่อ` : 'แตะชื่อคนเริ่ม';
  };
  mark(); $('#nyNextT').focus({ preventScroll: true });
  $('#nyPick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick = left[+b.dataset.i]; mark(); } });
  $('#nyRand').addEventListener('click', () => { pick = left[randInt(left.length)]; mark(); $('#nyPick [aria-pressed="true"]').scrollIntoView({ block: 'nearest' }); });
  twice($('#nyUndo'), undo, 'แตะอีกครั้งเพื่อย้อน');
  btn.addEventListener('click', () => { wake(); s.chain = [pick]; rotation = 0; go('play'); });
}

function viewDone() {
  const pairs = s.loops.flatMap((c) => c.map((n, i) => [n, c[(i + 1) % c.length]]));
  view(`
    ${head(`สวัสดีปีใหม่ ${newYear()} 🎆`, `จับครบแล้วทั้ง ${pairs.length} คน`)}
    <ol class="ny-list">${pairs.map(([a, b], i) => `<li style="--i:${Math.min(i, 20)}"><span>${esc(a)}</span><b aria-label="จับได้">🎁→</b><span>${esc(b)}</span></li>`).join('')}</ol>
    <button class="g-btn ny-wide" id="nyCopy" type="button">คัดลอกผลไปวางในไลน์</button>
    <div class="g-row"><button class="g-btn ghost sm" id="nyAgain" type="button">จับใหม่ รายชื่อเดิม</button><button class="g-btn ghost sm" id="nyEdit" type="button">แก้รายชื่อ</button></div>`);
  for (let i = 0; i < 9; i++) later(() => fx.firework(), 200 + i * 480);
  $('#nyCopy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const text = `🎁 ผลจับฉลากปีใหม่ ${newYear()}\n` + pairs.map(([x, y], i) => `${i + 1}. ${x} → ${y}`).join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (err) {
      const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e2) { /* แจ้งด้านล่าง */ } t.remove();
    }
    b.textContent = ok ? 'คัดลอกแล้ว ✓' : 'คัดลอกไม่ได้ ลองแคปหน้าจอแทน';
    later(() => { b.textContent = 'คัดลอกผลไปวางในไลน์'; }, 2200);
  });
  twice($('#nyAgain'), () => { clear(); go('first'); }, 'แตะอีกครั้งเพื่อล้างผล');
  twice($('#nyEdit'), () => { clear(); go('names'); }, 'แตะอีกครั้งเพื่อล้างผล');
}

export function mount(container) {
  root = container; timers = []; rotation = 0; spinning = false; raf = 0; s = load();
  root.innerHTML = '<div class="g-wrap" id="nyView"></div><div class="ny-reveal" id="nyReveal"></div><canvas class="ny-fx" id="nyFx" aria-hidden="true"></canvas>';
  fx = makeFx($('#nyFx')); resizeFn = () => fx.size(); addEventListener('resize', resizeFn);
  render();
}
export function unmount() {
  cancelAnimationFrame(raf); timers.forEach(clearTimeout); fx.stop(); removeEventListener('resize', resizeFn);
  if (audio) { audio.close().catch(() => {}); audio = null; }
  root = null;
}
