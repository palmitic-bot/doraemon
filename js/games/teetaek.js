// teetaek.js — โต๊ะชิป "ตีแตก": ใช้คู่กับไพ่จริง ผลัดกันเล่นทีละคน (มือถือเครื่องเดียว)
// ถึงตาใคร → เลือกจำนวนที่จะเอาจากกอง (1..กอง) หรือไม่เล่น → ชนะ = ได้จากกอง / แพ้ = เติมเข้ากอง
// 1 รอบ = ทุกคนได้คนละ 1 ตา (ข้ามก็นับ) ครบรอบหรือกองหมด = จบรอบ แล้วเลื่อนคนเริ่มไป 1 คน
//   ครบรอบแต่กองยังเหลือ → เล่นต่อไม่ต้องลงเพิ่ม / กองหมด (แม้กลางรอบ) → จบรอบทันที ทุกคนลงใหม่
// กองหมด: พิมพ์จำนวนลงกองใหม่ หรือใช้เลขเดิม (เลขล่าสุดที่ใช้จะเป็น "เลขเดิม" ของครั้งถัดไป)
// เพิ่มผู้เล่นกลางเกมได้เฉพาะตอนกองหมด ก่อนลงกองใหม่ (ต่อท้ายลำดับ คนเริ่มรอบไม่เปลี่ยน)
// ออกจากวงได้เฉพาะตอนกองหมดเช่นกัน ยอดตอนออกเก็บใน s.left (เกมเก่าไม่มี s.left = ยังไม่มีใครออก)
// ชิปไม่พอ → กู้ครั้งละเท่าชิปเริ่มต้น (ชิปใหม่จากธนาคาร ไม่หักกองกลาง) และจดยอดกู้รายคน
// ยอดคงที่เสมอ (รวมคนที่ออกแล้ว): ชิปทุกคน + กองกลาง = ชิปเริ่มต้นทุกคน + ยอดกู้ทั้งหมด
const KEY = 'palmitic.teetaek.v2';
const MIN = 2, MAX = 8, MAX_UNDO = 30, TAP_GUARD = 350;
const COLORS = ['#e5484d', '#3b82f6', '#22a565', '#8b5cf6', '#f08c2e', '#e255a1', '#159fb0', '#6b7280'];
const DENOMS = [[500, '#8b5cf6'], [100, '#2b2b33'], [25, '#22a565'], [5, '#e5484d'], [1, '#d9cdb8']];

let root, s, undo, err = '', lockUntil = 0, lastPhase = '';
let settling = false;             // เปิดหน้าคิดเงินอยู่ (ไม่บันทึกลงเกม)
let leaving = null;               // null = ปิด, -1 = เลือกชื่อ, 0.. = ยืนยันคนนั้น (ไม่บันทึกลงเกม)
let anteDraft = '';               // เลขลงกองใหม่ที่พิมพ์ค้างไว้ (ไม่บันทึกลงเกม)
let adding = false, addName = ''; // ฟอร์มเพิ่มผู้เล่น (ไม่บันทึกลงเกม)

const esc = (t) => String(t).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => n.toLocaleString('en-US');
const gainText = (n) => (n > 0 ? `ได้ ${fmt(n)}` : n < 0 ? `เสีย ${fmt(-n)}` : 'เท่าทุน');
const signed = (n) => (n > 0 ? '+' : '') + fmt(n);

// step: turn = เลือกจำนวน/ไม่เล่น, result = ชนะ/แพ้, short = แพ้แต่ชิปไม่พอ, ante = กองหมด ลงใหม่
function fresh(){
  return { phase: 'setup', count: 5, names: Array(MAX).fill(''), start: '50', ante: '1',
           players: [], pot: 0, round: 1, starter: 0, played: 0, turn: 0, step: 'turn', bet: 0, open: true, log: [] };
}
// เกมที่บันทึกไว้ก่อนมีระบบรอบ (รวมถึงจุดย้อนกลับ) ยังไม่มีข้อมูลรอบ → เติมให้เล่นต่อได้
function upgrade(d){
  if(d.round === undefined){
    d.round = 1;
    d.starter = d.step === 'ante' ? d.turn : 0;
    d.played = d.step === 'ante' ? 0 : d.turn;
  }
  return d;
}
function load(){
  err = ''; adding = false; addName = ''; leaving = null; settling = false; anteDraft = '';
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if(d && d.s && Array.isArray(d.s.players) && Array.isArray(d.s.names)){
      s = upgrade(d.s); undo = Array.isArray(d.undo) ? d.undo : [];
      return;
    }
  } catch(e){ /* ข้อมูลเสีย/ปิด storage → เริ่มใหม่ */ }
  s = fresh(); undo = [];
}
function save(){
  try { localStorage.setItem(KEY, JSON.stringify({ s, undo })); } catch(e){ /* เล่นต่อได้ แค่ไม่จำ */ }
}
function remember(){
  undo.push(JSON.stringify(s));
  if(undo.length > MAX_UNDO) undo.shift();
}
function note(t){ s.log.unshift(t); s.log.length = Math.min(s.log.length, 20); }
function commit(){ err = ''; adding = false; addName = ''; leaving = null; settling = false; save(); render(); }
function fail(msg){ err = msg; render(); }

/* ---------- กติกา ---------- */
const cur = () => s.players[s.turn];
const leftList = () => s.left || [];
const netOf = (p) => p.chips - p.loan;       // สุทธิ
const gainOf = (p) => netOf(p) - s.start;    // ได้/เสีย
// สีที่ยังไม่มีใครใช้ (เลี่ยงสีคนที่ออกไปแล้วก่อน ถ้าหมดค่อยใช้ซ้ำกับคนที่ออก)
function nextColor(){
  const used = s.players.map((p) => p.color), gone = leftList().map((p) => p.color);
  const free = COLORS.filter((c) => !used.includes(c));
  return free.find((c) => !gone.includes(c)) || free[0];
}
// ลำดับคนเริ่มหลังคนที่ i ออก: ถ้าคนเริ่มออกเอง ให้คนถัดไปเริ่มแทน
function starterAfterLeave(i){
  const n = s.players.length - 1;
  return (i < s.starter ? s.starter - 1 : s.starter) % n;
}
// ต้องกู้กี่ชิป (ทีละเท่าชิปเริ่มต้น) ถึงจะจ่าย amount ได้
const loanFor = (p, amount) => Math.ceil(Math.max(0, amount - p.chips) / s.start) * s.start;

function borrow(p, amount){
  if(amount <= 0) return;
  p.chips += amount; p.loan += amount;
  note(`🏦 ${p.name} กู้ ${fmt(amount)} (กู้รวม ${fmt(p.loan)})`);
}
function collectAnte(){
  s.players.forEach((p) => {
    borrow(p, loanFor(p, s.ante));
    p.chips -= s.ante;
    s.pot += s.ante;
  });
  note(`ทุกคนลงกองคนละ ${fmt(s.ante)}`);
}
function payAnte(amount){
  remember(); // จำก่อนเปลี่ยนเลข ย้อนกลับแล้วจะได้เลขเดิมคืน
  if(amount !== s.ante) note(`✏️ เปลี่ยนเงินลงกองจากคนละ ${fmt(s.ante)} เป็น ${fmt(amount)}`);
  s.ante = amount;
  collectAnte();
  s.step = 'turn';
  anteDraft = '';
  lockUntil = Date.now() + TAP_GUARD;
  commit();
}
function newRound(){
  s.round++;
  s.starter = (s.starter + 1) % s.players.length; // นับจากคนเริ่มรอบก่อน ไม่ใช่คนที่ทำกองหมด
  s.turn = s.starter;
  s.played = 0;
  note(`🔄 รอบ ${s.round} เริ่มที่ ${cur().name}${s.pot > 0 ? ` (กองเหลือ ${fmt(s.pot)} ไม่ต้องลงเพิ่ม)` : ' (กองหมด ลงใหม่)'}`);
}
function nextTurn(){
  s.played++;
  if(s.pot <= 0 || s.played >= s.players.length) newRound();
  else s.turn = (s.turn + 1) % s.players.length;
  s.bet = 0; s.open = true;
  s.step = s.pot > 0 ? 'turn' : 'ante';
  lockUntil = Date.now() + TAP_GUARD; // กันแตะเบิ้ลไปโดนปุ่มของคนถัดไป
}
function payLoss(){
  const p = cur(), pay = s.bet;
  remember();
  borrow(p, loanFor(p, pay));
  p.chips -= pay; s.pot += pay;
  note(`❌ ${p.name} แพ้ จ่าย ${fmt(pay)}`);
  nextTurn(); commit();
}

/* ---------- คิดเงิน ---------- */
// ยอดสุดท้ายรายคน = ชิป + ส่วนแบ่งกองที่เหลือ − กู้ − เงินทุน (อ่านอย่างเดียว ไม่แก้ยอดในเกม)
// กองที่เหลือแบ่งให้คนในวงเท่ากัน เศษให้คนละ 1 เรียงจากคนที่ถึงตา / ชื่อเดิมที่ออกแล้วกลับมา = รวมเป็นคนเดียว
function finalBalances(){
  const n = s.players.length, each = Math.floor(s.pot / n), extra = s.pot % n;
  const byName = new Map();
  const add = (p, share) => {
    const x = byName.get(p.name) || { name: p.name, color: p.color, chips: 0, loan: 0, capital: 0, share: 0, entries: 0 };
    x.chips += p.chips; x.loan += p.loan; x.capital += s.start; x.share += share; x.entries++;
    byName.set(p.name, x);
  };
  s.players.forEach((p, i) => add(p, each + ((i - s.turn + n) % n < extra ? 1 : 0)));
  leftList().forEach((p) => add(p, 0));
  const people = [...byName.values()].map((x) => ({ ...x, amount: x.chips + x.share - x.loan - x.capital }));
  const lucky = Array.from({ length: extra }, (_, k) => s.players[(s.turn + k) % n].name);
  return { people, each, lucky };
}

// หาวิธีโอนที่จำนวนครั้งน้อยที่สุด: amount ติดลบ = โอนออก, บวก = รอรับ (ผลรวมต้องเป็น 0)
// กลุ่มที่ยอดรวมเป็น 0 ซึ่งมี k คน โอนแค่ k−1 ครั้ง → ยิ่งแบ่งได้หลายกลุ่ม ยิ่งโอนน้อย
const EXACT_MAX = 18; // เกินนี้ (หลังตัดคู่ที่เท่ากันพอดี) คำนวณแบบครบทุกทางช้าไป จึงใช้วิธีประมาณ
export function minTransfers(people){
  if(people.reduce((a, p) => a + p.amount, 0) !== 0) return null;
  const transfers = [];
  let rest = people.filter((p) => p.amount !== 0).map((p) => ({ name: p.name, amount: p.amount }));
  // คู่ที่ยอดตรงกันพอดี โอนครั้งเดียวจบ (ตัดออกก่อนได้ ไม่ทำให้จำนวนครั้งรวมเพิ่ม)
  for(const a of rest.filter((p) => p.amount < 0)){
    const b = rest.find((p) => p.amount === -a.amount);
    if(!b) continue;
    transfers.push({ from: a.name, to: b.name, amount: b.amount });
    rest = rest.filter((p) => p !== a && p !== b);
  }
  const n = rest.length, exact = n <= EXACT_MAX;
  let groups = n ? [rest] : [];
  if(n && exact){
    // best[mask] = จำนวนกลุ่มยอดศูนย์มากที่สุดเมื่อเลือกคนใน mask
    const size = 1 << n, sum = new Float64Array(size), best = new Int8Array(size);
    for(let m = 1; m < size; m++){
      const low = 31 - Math.clz32(m & -m);
      sum[m] = sum[m & (m - 1)] + rest[low].amount;
      let top = 0;
      for(let i = 0; i < n; i++) if(m & (1 << i)) top = Math.max(top, best[m ^ (1 << i)]);
      best[m] = top + (sum[m] === 0 ? 1 : 0);
    }
    groups = [];
    for(let m = size - 1; m; ){ // ย้อนเส้นทาง เริ่มกลุ่มใหม่ทุกครั้งที่ยอดที่เหลือเป็น 0
      if(sum[m] === 0) groups.push([]);
      const need = best[m] - (sum[m] === 0 ? 1 : 0);
      const i = rest.findIndex((_, k) => (m & (1 << k)) && best[m ^ (1 << k)] === need);
      groups[groups.length - 1].push(rest[i]);
      m ^= 1 << i;
    }
  }
  for(const g of groups){
    const out = g.filter((p) => p.amount < 0).map((p) => ({ name: p.name, left: -p.amount }));
    const inn = g.filter((p) => p.amount > 0).map((p) => ({ name: p.name, left: p.amount }));
    while(out.length && inn.length){
      out.sort((a, b) => b.left - a.left); inn.sort((a, b) => b.left - a.left);
      const amount = Math.min(out[0].left, inn[0].left);
      transfers.push({ from: out[0].name, to: inn[0].name, amount });
      out[0].left -= amount; inn[0].left -= amount;
      if(!out[0].left) out.shift();
      if(!inn[0].left) inn.shift();
    }
  }
  return { transfers, exact };
}

/* ---------- ชิป ---------- */
function chip(color, text, cls = ''){
  return `<span class="tk-chip ${cls}" style="--c:${color}"><b>${esc(text)}</b></span>`;
}
const initial = (name) => {
  // ข้ามสระหน้า (เ แ โ ใ ไ) เพื่อให้ได้พยัญชนะตัวแรก
  const t = Array.from(name.trim());
  return (t.find((c) => !/[เแโใไ]/.test(c)) || t[0] || '?').toUpperCase();
};
function stacks(total){
  let left = Math.max(0, total), html = '';
  for(const [v, color] of DENOMS){
    const n = Math.floor(left / v);
    left -= n * v;
    if(!n) continue;
    const show = Math.min(n, 6);
    html += `<div class="tk-col"><div class="tk-stack">${
      Array.from({ length: show }, () => chip(color, v, v === 1 ? 'light' : '')).join('')
    }</div><small>×${fmt(n)}</small></div>`;
  }
  return html || '<span class="g-note">ยังไม่มีชิปในกอง</span>';
}

/* ---------- หน้าจอ ---------- */
const roundInfo = () => `รอบ ${s.round} · ตา ${s.played + 1}/${s.players.length}`;
const slidePct = (n) => (s.pot > 1 ? ((n - 1) / (s.pot - 1)) * 100 : 100);
const validBet = (n) => Number.isInteger(n) && n >= 1 && n <= s.pot;
const validAnte = (n) => Number.isInteger(n) && n >= 1 && n <= s.start;
// บอกก่อนลงกองว่าใครต้องกู้เท่าไหร่
function anteNeed(amount){
  const need = s.players.filter((x) => loanFor(x, amount) > 0);
  return need.length ? `<p class="tk-warn">ถ้าลงคนละ ${fmt(amount)} ต้องกู้ก่อน:<br>${
    need.map((x) => `${esc(x.name)} กู้ ${fmt(loanFor(x, amount))}`).join('<br>')}</p>` : '';
}
const draftNeed = () => (validAnte(Number(anteDraft)) && Number(anteDraft) !== s.ante ? anteNeed(Number(anteDraft)) : '');
const errLine = () => `<p class="tk-err" role="alert">${esc(err)}</p>`;

function viewSetup(){
  return `
    <div class="g-head">
      <h1 class="g-title">โต๊ะชิปตีแตก 🪙</h1>
      <p class="g-sub">แจกไพ่จริง ส่วนชิปกับกองกลางให้เครื่องนับ</p>
    </div>
    <div class="tk-panel">
      <div class="tk-field"><span>จำนวนผู้เล่น</span>
        <div class="stepper">
          <button data-act="count" data-d="-1" aria-label="ลดผู้เล่น" ${s.count <= MIN ? 'disabled' : ''}>−</button>
          <span class="val">${s.count}</span>
          <button data-act="count" data-d="1" aria-label="เพิ่มผู้เล่น" ${s.count >= MAX ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="tk-label">ใส่ชื่อตามลำดับการเล่น</div>
      ${s.names.slice(0, s.count).map((n, i) => `
        <div class="tk-name">
          ${chip(COLORS[i], n.trim() ? initial(n) : i + 1)}
          <input class="g-input" data-name="${i}" maxlength="14" value="${esc(n)}"
                 placeholder="ชื่อคนที่ ${i + 1}" aria-label="ชื่อคนที่ ${i + 1}" autocomplete="off">
        </div>`).join('')}
    </div>
    <div class="tk-panel">
      <label class="tk-field"><span>ชิปเริ่มต้น / คน</span>
        <input class="g-input" data-num="start" type="number" inputmode="numeric" min="1" value="${esc(s.start)}"></label>
      <label class="tk-field"><span>ลงกองกลาง / คน</span>
        <input class="g-input" data-num="ante" type="number" inputmode="numeric" min="1" value="${esc(s.ante)}"></label>
      <p class="g-note">แพ้จ่ายเท่าจำนวนที่กรอก · กู้ได้ครั้งละเท่าชิปเริ่มต้น</p>
    </div>
    ${errLine()}
    <button class="g-btn" data-act="start">เริ่มเล่น 🃏</button>`;
}

const netClass = (n) => (n < 0 ? 'neg' : n > 0 ? 'pos' : '');
function leftView(){
  if(!leftList().length) return '';
  return `
    <div class="tk-label tk-lefthead">🚪 ออกจากวงแล้ว (ยอดตอนออก)</div>
    <div class="tk-players">
      ${leftList().map((p) => `
        <div class="tk-player gone">
          ${chip(p.color, initial(p.name))}
          <div class="tk-who">
            <div class="tk-pname">${esc(p.name)}</div>
            <div class="tk-label">ออกก่อนรอบ ${fmt(p.round)} · ชิป ${fmt(p.chips)} · กู้ ${fmt(p.loan)}</div>
          </div>
          <div class="tk-out"><b>สุทธิ ${fmt(netOf(p))}</b><span class="${netClass(gainOf(p))}">${gainText(gainOf(p))}</span></div>
        </div>`).join('')}
    </div>`;
}

function viewPlay(){
  const label = { turn: `ตาของ ${cur().name}`, result: `${cur().name} ชนะหรือแพ้?`,
                  short: `${cur().name} ต้องกู้`, ante: 'ลงกองใหม่' }[s.step];
  return `
    <div class="tk-pot">
      <div class="tk-label">กองกลาง · ${roundInfo()}</div>
      <div class="tk-total">${fmt(s.pot)}</div>
      <div class="tk-stacks">${stacks(s.pot)}</div>
    </div>
    <button class="g-btn" data-act="open">${esc(label)} ▶</button>
    <div class="tk-players">
      ${s.players.map((p, i) => `
        <div class="tk-player ${i === s.turn ? 'now' : ''}">
          ${chip(p.color, initial(p.name))}
          <div class="tk-who">
            <div class="tk-pname">${esc(p.name)}${i === s.starter ? ' <span class="tk-first">เริ่มรอบนี้</span>' : ''}</div>
            ${p.loan ? `<div class="tk-loan">กู้ ${fmt(p.loan)}</div>` : ''}
          </div>
          <div class="tk-bal">${fmt(p.chips)}</div>
        </div>`).join('')}
    </div>
    <div class="g-row">
      <button class="g-btn ghost sm" data-act="undo" ${undo.length ? '' : 'disabled'}>↩ ย้อนกลับ</button>
      <button class="g-btn ghost sm" data-act="summary">สรุปยอด</button>
    </div>
    ${leftView()}
    ${s.log.length ? `<div class="tk-log">${s.log.slice(0, 8).map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : ''}
    ${s.open ? `<dialog class="tk-pop" tabindex="-1" autofocus aria-labelledby="tkPopTitle">${viewPopup()}</dialog>` : ''}`;
}

function viewPopup(){
  const p = cur();
  const foot = `
    <div class="tk-foot">
      <button data-act="undo" ${undo.length ? '' : 'disabled'}>↩ ย้อนกลับ</button>
      <button data-act="close">ดูโต๊ะ</button>
    </div>`;
  if(s.step === 'ante'){
    if(adding) return `
      ${chip(nextColor(), addName.trim() ? initial(addName) : s.players.length + 1, 'big')}
      <h2 id="tkPopTitle">เพิ่มผู้เล่นคนที่ ${s.players.length + 1}</h2>
      <p>ได้ชิป ${fmt(s.start)} แล้วลงกองพร้อมทุกคน</p>
      <input class="g-input tk-newname" id="tkNewName" maxlength="14" value="${esc(addName)}"
             placeholder="ชื่อผู้เล่นใหม่" aria-label="ชื่อผู้เล่นใหม่" autocomplete="off">
      ${errLine()}
      <div class="tk-two">
        <button class="g-btn ghost" data-act="addcancel">ยกเลิก</button>
        <button class="g-btn" data-act="addplayer">เพิ่ม</button>
      </div>`;
    if(leaving === -1) return `
      <h2 id="tkPopTitle">ใครจะออกจากวง?</h2>
      <div class="tk-picks">
        ${s.players.map((x, i) => `
          <button class="tk-pick" data-act="leavepick" data-i="${i}">
            ${chip(x.color, initial(x.name))}
            <span class="tk-who"><span class="tk-pname">${esc(x.name)}</span><small>สุทธิ ${fmt(netOf(x))}</small></span>
          </button>`).join('')}
      </div>
      <button class="g-btn ghost sm" data-act="leavecancel">ยกเลิก</button>`;
    if(leaving !== null){
      const x = s.players[leaving];
      const rest = s.players.filter((_, i) => i !== leaving);
      return `
        ${chip(x.color, initial(x.name), 'big')}
        <h2 id="tkPopTitle">${esc(x.name)} จะออกจากวง?</h2>
        <p>มีชิป ${fmt(x.chips)} − กู้ ${fmt(x.loan)}</p>
        <p>สุทธิ <b class="tk-bet">${fmt(netOf(x))}</b></p>
        <p class="tk-net ${netClass(gainOf(x))}">${gainText(gainOf(x))}</p>
        <p class="tk-label">เทียบกับชิปเริ่มต้น ${fmt(s.start)}</p>
        ${leaving === s.starter ? `<p>รอบ ${s.round} จะเริ่มที่ <b>${esc(rest[starterAfterLeave(leaving)].name)}</b> แทน</p>` : ''}
        <div class="tk-two">
          <button class="g-btn ghost" data-act="leaveopen">กลับ</button>
          <button class="g-btn alt" data-act="leave">ยืนยันออก</button>
        </div>`;
    }
    const full = s.players.length >= MAX, few = s.players.length <= MIN;
    return `
      <h2 id="tkPopTitle">กองกลางหมดแล้ว</h2>
      <p>ลงกองใหม่ แล้วเริ่มรอบ ${s.round} ที่ <b>${esc(p.name)}</b></p>
      <label class="tk-label" for="tkAnte">ลงกองคนละเท่าไหร่ (1–${fmt(s.start)})</label>
      <input class="g-input tk-amount" id="tkAnte" type="number" inputmode="numeric" min="1" max="${s.start}"
             value="${esc(anteDraft)}" placeholder="พิมพ์จำนวนใหม่" autocomplete="off">
      ${errLine()}
      <div class="tk-need" id="tkNeedNew" aria-live="polite">${draftNeed()}</div>
      <button class="g-btn" data-act="antenew">ลงกองตามเลขที่พิมพ์</button>
      <button class="g-btn ghost" data-act="ante">ใช้เลขเดิม (คนละ ${fmt(s.ante)})</button>
      ${anteNeed(s.ante)}
      <div class="tk-two">
        <button class="g-btn ghost sm" data-act="addopen" ${full ? 'disabled' : ''}>${full ? `ครบ ${MAX} คนแล้ว` : '+ เพิ่มผู้เล่น'}</button>
        <button class="g-btn ghost sm" data-act="leaveopen" ${few ? 'disabled' : ''}>🚪 ออกจากวง</button>
      </div>
      ${few ? `<p class="tk-label">เหลือ ${MIN} คน ออกเพิ่มไม่ได้ ถ้าจะเลิกให้กด ดูโต๊ะ → สรุปยอด</p>` : ''}${foot}`;
  }
  const who = `
    <div class="tk-label">${roundInfo()}${s.played === 0 ? ' · คนเริ่มรอบ' : ''}</div>
    ${chip(p.color, initial(p.name), 'big')}
    <h2 id="tkPopTitle">${s.step === 'turn' ? 'ตาของ ' : ''}${esc(p.name)}</h2>`;
  if(s.step === 'short'){
    const loan = loanFor(p, s.bet);
    return `${who}
      <p class="tk-warn">แพ้ต้องจ่าย ${fmt(s.bet)} แต่มี ${fmt(p.chips)}</p>
      <p>กู้ ${fmt(loan)} แล้วจ่าย จะเหลือ ${fmt(p.chips + loan - s.bet)}</p>
      <button class="g-btn" data-act="payshort">กู้ ${fmt(loan)} แล้วจ่าย</button>
      <div class="tk-foot"><button data-act="toresult">← กลับ</button></div>`;
  }
  if(s.step === 'result'){
    return `${who}
      <p>เล่น <b class="tk-bet">${fmt(s.bet)}</b> เหรียญ ผลเป็นยังไง?</p>
      <div class="tk-two">
        <button class="tk-big win" data-act="win">ชนะ<small>ได้ ${fmt(s.bet)}</small></button>
        <button class="tk-big lose" data-act="lose">แพ้<small>จ่าย ${fmt(s.bet)}</small></button>
      </div>
      <div class="tk-foot"><button data-act="toturn">← แก้จำนวน</button></div>`;
  }
  const info = `<p>มีชิป ${fmt(p.chips)} · กองกลาง <b class="tk-bet">${fmt(s.pot)}</b></p>`;
  if(p.chips <= 0){
    return `${who}${info}
      <p class="tk-warn">ชิปหมดแล้ว กู้ก่อนถึงจะเล่นได้${p.loan ? `<br>กู้ไปแล้ว ${fmt(p.loan)}` : ''}</p>
      <button class="g-btn" data-act="loan">🏦 กู้ ${fmt(s.start)}</button>
      <button class="g-btn ghost" data-act="skip">ไม่เล่น ข้าม</button>${foot}`;
  }
  return `${who}${info}
    <label class="tk-label" for="tkBet">จะเอากี่เหรียญ (1–${fmt(s.pot)})</label>
    <input class="g-input tk-amount" id="tkBet" type="number" inputmode="numeric" min="1" max="${s.pot}"
           value="${s.bet || 1}" placeholder="กรอกจำนวน" autocomplete="off">
    <div class="tk-slide">
      <input id="tkSlide" type="range" min="1" max="${s.pot}" step="1" value="${s.bet || 1}"
             style="--p:${slidePct(s.bet || 1)}%" aria-label="เลื่อนเลือกจำนวน" ${s.pot <= 1 ? 'disabled' : ''}>
      <div><span>1</span><span>${fmt(s.pot)}</span></div>
    </div>
    ${errLine()}
    <div class="tk-two">
      <button class="g-btn ghost" data-act="skip">ไม่เล่น</button>
      <button class="g-btn" data-act="play">เล่น</button>
    </div>${foot}`;
}

function viewSettle(){
  const { people, each, lucky } = finalBalances();
  const plan = minTransfers(people);
  const color = Object.fromEntries(people.map((p) => [p.name, p.color]));
  const person = (name) => `${chip(color[name], initial(name))}<span class="tk-pname">${esc(name)}</span>`;
  const potNote = s.pot > 0 ? `กองเหลือ ${fmt(s.pot)} แบ่งคืนคนในวง${each ? `คนละ ${fmt(each)}` : ''}${
    lucky.length ? `${each ? ' ส่วน' : ' '}เศษ ${fmt(lucky.length)} ให้คนละ 1: ${lucky.map(esc).join(', ')}` : ''}` : '';
  const pending = s.step === 'result' || s.step === 'short';
  return `
    <div class="g-head">
      <h1 class="g-title">คิดเงิน 💸</h1>
      <p class="g-sub">คืนเงินทุนคนละ ${fmt(s.start)} และยอดกู้แล้ว (1 ชิป = 1 บาท)</p>
    </div>
    ${pending ? `<p class="tk-preview tk-warn">${esc(cur().name)} ยังไม่ได้บันทึกผลตานี้ ยอดด้านล่างยังไม่รวม</p>` : ''}
    ${!plan ? '<p class="tk-preview tk-warn" role="alert">ยอดรวมไม่ลงตัว จึงยังบอกไม่ได้ว่าใครต้องโอนให้ใคร</p>' : `
      <div class="tk-panel">
        <div class="tk-label">${plan.transfers.length ? `โอนทั้งหมด ${plan.transfers.length} ครั้ง${plan.exact ? ' (น้อยที่สุดแล้ว)' : ' (คนเยอะมาก อาจยังไม่ใช่จำนวนน้อยที่สุด)'}` : 'ทุกคนเท่าทุน ไม่ต้องโอน 🎉'}</div>
        ${plan.transfers.map((x) => `
          <div class="tk-transfer">
            <div class="tk-side">${person(x.from)}</div>
            <div class="tk-arrow"><b>${fmt(x.amount)}</b><span>โอนให้ →</span></div>
            <div class="tk-side">${person(x.to)}</div>
          </div>`).join('')}
      </div>`}
    <div class="tk-label tk-lefthead">ยอดรายคน</div>
    <div class="tk-players">
      ${people.sort((a, b) => b.amount - a.amount).map((p) => `
        <div class="tk-player tk-final">
          ${chip(p.color, initial(p.name))}
          <div class="tk-who">
            <div class="tk-pname">${esc(p.name)}</div>
            <div class="tk-label">ชิป ${fmt(p.chips)}${p.share ? ` + กอง ${fmt(p.share)}` : ''}${p.loan ? ` − กู้ ${fmt(p.loan)}` : ''} − ทุน ${fmt(p.capital)}${
              p.entries > 1 ? ` · รวม ${p.entries} ครั้งที่เข้าวง` : ''}</div>
          </div>
          <div class="tk-out"><span class="${netClass(p.amount)}">${p.amount < 0 ? 'โอนออก' : p.amount > 0 ? 'รอรับ' : 'เท่าทุน'}</span><b>${fmt(Math.abs(p.amount))}</b></div>
        </div>`).join('')}
    </div>
    ${potNote ? `<p class="tk-preview">${potNote}</p>` : ''}
    <button class="g-btn" data-act="settleclose">กลับหน้าสรุป</button>`;
}

function viewSummary(){
  if(settling) return viewSettle();
  const rank = s.players.map((p) => ({ ...p, net: gainOf(p) })).sort((a, b) => b.net - a.net);
  return `
    <div class="g-head">
      <h1 class="g-title">สรุปยอด 🏆</h1>
      <p class="g-sub">ได้/เสีย = ชิปที่มี − ชิปเริ่มต้น (${fmt(s.start)}) − ยอดกู้</p>
    </div>
    <div class="tk-players">
      ${rank.map((p) => `
        <div class="tk-player">
          ${chip(p.color, initial(p.name))}
          <div class="tk-who">
            <div class="tk-pname">${esc(p.name)}</div>
            <div class="tk-label">มี ${fmt(p.chips)} · ${p.loan ? `<span class="tk-loan">กู้ ${fmt(p.loan)}</span>` : 'ไม่ได้กู้'}</div>
          </div>
          <div class="tk-net ${netClass(p.net)}">${signed(p.net)}</div>
        </div>`).join('')}
    </div>
    ${leftView()}
    ${s.pot > 0 ? `
      <p class="tk-preview">ยังมีกองกลางค้างอยู่ ${fmt(s.pot)}</p>
      ${s.pot >= s.players.length ? '<button class="g-btn ghost sm" data-act="split">แบ่งกองคืนเท่าๆ กัน</button>' : ''}` : ''}
    <button class="g-btn" data-act="settle">💸 คิดเงิน ใครโอนให้ใคร</button>
    <button class="g-btn ghost" data-act="back">กลับไปเล่นต่อ</button>
    <button class="g-btn ghost sm" data-act="reset">จบเกม ตั้งโต๊ะใหม่</button>`;
}

function render(){
  if(!root) return;
  const view = { setup: viewSetup, play: viewPlay, summary: viewSummary }[s.phase] || viewSetup;
  root.innerHTML = `<div class="g-wrap tk">${view()}</div>`;
  if(lastPhase && lastPhase !== s.phase) window.scrollTo(0, 0); // เปลี่ยนหน้าแล้วให้เห็นกองกลางก่อน
  lastPhase = s.phase;
  const pop = root.querySelector('dialog');
  if(pop){
    pop.addEventListener('cancel', (e) => { e.preventDefault(); actions.close(); }); // ปุ่ม Esc / Back
    pop.showModal();
  }
}

/* ---------- ปุ่ม / ช่องกรอก ---------- */
const inStep = (step, fn) => (d) => { if(s.phase === 'play' && s.step === step) fn(d); };
const actions = {
  count(d){ s.count = Math.min(MAX, Math.max(MIN, s.count + Number(d.d))); commit(); },
  start(){
    const names = s.names.slice(0, s.count).map((n) => n.trim());
    const start = Number(s.start), ante = Number(s.ante);
    const ok = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
    if(names.some((n) => !n)) return fail('ใส่ชื่อให้ครบทุกคนก่อน');
    if(new Set(names).size < names.length) return fail('มีชื่อซ้ำกัน ตั้งให้ต่างกันหน่อย');
    if(!ok(start, 1000000)) return fail('ชิปเริ่มต้นต้องเป็นเลขจำนวนเต็ม 1–1,000,000');
    if(!ok(ante, start)) return fail('เงินลงกองต้องเป็นจำนวนเต็มตั้งแต่ 1 และไม่เกินชิปเริ่มต้น');
    Object.assign(s, { phase: 'play', start, ante, pot: 0, round: 1, starter: 0, played: 0, turn: 0, step: 'turn', bet: 0, open: true, log: [], left: [],
      players: names.map((name, i) => ({ name, color: COLORS[i], chips: start, loan: 0 })) });
    undo = []; anteDraft = '';
    collectAnte();
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  },
  play: inStep('turn', () => {
    const n = Number(root.querySelector('#tkBet')?.value);
    if(cur().chips <= 0) return;
    if(!validBet(n)){ // ไม่วาดใหม่ จะได้เห็นเลขที่กรอกผิด
      root.querySelector('dialog .tk-err').textContent = `กรอกจำนวนเต็ม 1 ถึง ${fmt(s.pot)}`;
      return;
    }
    s.bet = n; s.step = 'result';
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  }),
  skip: inStep('turn', () => { remember(); note(`⏭ ${cur().name} ไม่เล่น`); nextTurn(); commit(); }),
  loan: inStep('turn', () => {
    if(cur().chips > 0) return;
    remember(); borrow(cur(), s.start);
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  }),
  win: inStep('result', () => {
    const p = cur();
    remember();
    p.chips += s.bet; s.pot -= s.bet;
    note(`✅ ${p.name} ชนะ ได้ ${fmt(s.bet)}`);
    nextTurn(); commit();
  }),
  lose: inStep('result', () => {
    if(loanFor(cur(), s.bet) > 0){
      s.step = 'short';
      lockUntil = Date.now() + TAP_GUARD;
      commit();
    } else payLoss();
  }),
  payshort: inStep('short', payLoss),
  toresult: inStep('short', () => { s.step = 'result'; commit(); }),
  toturn: inStep('result', () => { s.step = 'turn'; commit(); }),
  ante: inStep('ante', () => payAnte(s.ante)),
  antenew: inStep('ante', () => {
    const n = Number(anteDraft);
    if(!validAnte(n)){ // ไม่วาดใหม่ จะได้เห็นเลขที่กรอกผิด
      root.querySelector('dialog .tk-err').textContent = `พิมพ์จำนวนเต็ม 1 ถึง ${fmt(s.start)} หรือกดใช้เลขเดิม`;
      return;
    }
    payAnte(n);
  }),
  addopen: inStep('ante', () => {
    if(s.pot > 0 || s.players.length >= MAX) return;
    adding = true; addName = ''; err = '';
    lockUntil = Date.now() + TAP_GUARD;
    render();
    root.querySelector('#tkNewName').focus();
  }),
  addcancel(){
    adding = false; addName = ''; err = '';
    lockUntil = Date.now() + TAP_GUARD;
    render();
  },
  addplayer: inStep('ante', () => {
    const name = addName.trim(), i = s.players.length;
    if(!adding || s.pot > 0 || i >= MAX) return;
    if(!name) return fail('ใส่ชื่อผู้เล่นใหม่ก่อน');
    if(s.players.some((p) => p.name === name)) return fail('มีชื่อนี้ในวงแล้ว ตั้งให้ต่างกันหน่อย');
    remember();
    s.players.push({ name, color: nextColor(), chips: s.start, loan: 0 });
    s.names[i] = name; s.count = s.players.length; // ตั้งโต๊ะใหม่คราวหน้าจะมีชื่อนี้ด้วย
    note(`➕ ${name} เข้าวง ได้ชิป ${fmt(s.start)}`);
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  }),
  leaveopen: inStep('ante', () => {
    if(s.pot > 0 || s.players.length <= MIN) return;
    leaving = -1; err = '';
    lockUntil = Date.now() + TAP_GUARD;
    render();
  }),
  leavepick: inStep('ante', (d) => {
    const i = Number(d.i);
    if(leaving !== -1 || !s.players[i]) return;
    leaving = i;
    lockUntil = Date.now() + TAP_GUARD;
    render();
  }),
  leavecancel(){
    leaving = null;
    lockUntil = Date.now() + TAP_GUARD;
    render();
  },
  leave: inStep('ante', () => {
    const i = leaving, p = s.players[i];
    if(!p || s.pot > 0 || s.players.length <= MIN) return;
    remember();
    s.left = [...leftList(), { ...p, round: s.round }];
    s.starter = s.turn = starterAfterLeave(i); // คิดก่อนเอาคนออก
    s.players.splice(i, 1);
    s.names = Array.from({ length: MAX }, (_, k) => s.players[k]?.name || ''); // ตั้งโต๊ะใหม่จะไม่มีคนที่ออก
    s.count = s.players.length;
    note(`🚪 ${p.name} ออกจากวง สุทธิ ${fmt(netOf(p))} (${gainText(gainOf(p))})`);
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  }),
  open(){ s.open = true; commit(); },
  close(){ s.open = false; commit(); },
  undo(){
    if(!undo.length) return;
    s = upgrade(JSON.parse(undo.pop()));
    anteDraft = '';
    lockUntil = Date.now() + TAP_GUARD;
    commit();
  },
  summary(){ s.phase = 'summary'; commit(); },
  split(){
    const each = Math.floor(s.pot / s.players.length);
    if(each < 1) return;
    remember();
    s.players.forEach((p) => { p.chips += each; });
    s.pot -= each * s.players.length;
    s.bet = 0; s.step = s.pot > 0 ? 'turn' : 'ante'; // กองเปลี่ยน จำนวนที่กรอกค้างไว้ใช้ไม่ได้แล้ว
    note(`แบ่งกองคืนคนละ ${fmt(each)}`);
    if(s.pot <= 0 && s.played > 0) newRound(); // กองหมดกลางรอบ = จบรอบ (ถ้ารอบยังไม่เริ่ม คนเริ่มคงเดิม)
    commit();
  },
  settle(){ if(s.phase === 'summary'){ settling = true; render(); window.scrollTo(0, 0); } },
  settleclose(){ settling = false; render(); window.scrollTo(0, 0); },
  back(){ s.phase = 'play'; s.open = false; commit(); },
  reset(){
    if(!window.confirm('จบเกมนี้แล้วตั้งโต๊ะใหม่? ยอดชิปและยอดกู้จะหายทั้งหมด (ชื่อกับกติกายังอยู่)')) return;
    s = { ...fresh(), count: s.count, names: s.names, start: String(s.start), ante: String(s.ante) };
    undo = [];
    commit();
  },
};
function onClick(e){
  const b = e.target.closest('[data-act]');
  if(!b || b.disabled || Date.now() < lockUntil) return;
  if(actions[b.dataset.act]) actions[b.dataset.act](b.dataset);
}
function onKey(e){
  const go = { tkBet: actions.play, tkAnte: actions.antenew, tkNewName: actions.addplayer }[e.target.id];
  if(e.key === 'Enter' && go && !e.isComposing && Date.now() >= lockUntil){ e.preventDefault(); go(); }
}
function onFocus(e){ if(e.target.id === 'tkBet') e.target.select(); } // แตะแล้วพิมพ์ทับได้เลย
function onInput(e){
  const t = e.target;
  if(t.id === 'tkSlide' || t.id === 'tkBet'){ // แถบเลื่อนกับช่องกรอกเปลี่ยนตามกัน
    const slide = root.querySelector('#tkSlide'), n = Number(t.value);
    if(t === slide) root.querySelector('#tkBet').value = n;
    else if(validBet(n)) slide.value = n;
    slide.style.setProperty('--p', slidePct(Number(slide.value)) + '%');
    root.querySelector('dialog .tk-err').textContent = '';
  } else if(t.id === 'tkAnte'){
    anteDraft = t.value;
    root.querySelector('#tkNeedNew').innerHTML = draftNeed();
    root.querySelector('dialog .tk-err').textContent = '';
  } else if(t.id === 'tkNewName'){
    addName = t.value;
    root.querySelector('dialog .tk-chip b').textContent = addName.trim() ? initial(addName) : s.players.length + 1;
  } else if(t.dataset.name !== undefined){
    const i = Number(t.dataset.name);
    s.names[i] = t.value;
    t.parentElement.querySelector('.tk-chip b').textContent = t.value.trim() ? initial(t.value) : i + 1;
    save();
  } else if(t.dataset.num){
    s[t.dataset.num] = t.value;
    save();
  }
}

export function mount(c){
  root = c; lastPhase = '';
  load();
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  root.addEventListener('input', onInput);
  root.addEventListener('focusin', onFocus);
  render();
}
export function unmount(){
  if(root){
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('input', onInput);
    root.removeEventListener('focusin', onFocus);
  }
  root = null;
}
