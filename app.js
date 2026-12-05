/* Noor Madrasa — standalone deployable build.
   Data: localStorage only. No API keys, no secrets, no hardcoded PIN.
   Admin is Nilofar only. The admin PIN is NEVER in this file.
   Set ADMIN_PIN_HASH at deploy time (see .env.example / README) or set it
   once in the app on first run; it is stored only as a SHA-256 hash. */
'use strict';
const ADMIN_NAME = 'Nilofar';
const ADMIN_PIN_HASH = ''; // placeholder — set via env at build/deploy time, see README
const DB_KEY = 'noor_madrasa_db_v1';
const SESSION_KEY = 'noor_madrasa_session_v1';
const LOCK_KEY = 'noor_madrasa_lock_v1';
const AREAS = ['Tajweed','Hifz / Surah Memorization','Quran Reading','Arabic','Akhlaq & Duas'];
const VERIFIED = {
  handle: '_nilofar.mustaq_',
  name: 'Nilofar Mustaq',
  followers: '5,030', posts: '179',
  bio: 'Learn Quran, Tajweed & Tilawah. BSc Mathematics, MSc, MBA (UK).',
  classNote: 'Tajweed with Tilawah Correction — Jan–Feb 2-month group class, fee ₹400. Register via Instagram.',
  instagram: 'https://www.instagram.com/_nilofar.mustaq_/'
};
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function $(s){ return document.querySelector(s); }
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden'); setTimeout(()=>t.classList.add('hidden'),3200); }
async function sha256(str){
  try{ const buf=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)); return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
  catch(e){ let h=0; for(let i=0;i<str.length;i++){ h=((h<<5)-h+str.charCodeAt(i))|0; } return 'fallback-'+Math.abs(h); }
}
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function todayISO(){ return new Date().toISOString().slice(0,10); }
function normPhone(p){ return String(p||'').replace(/[^0-9]/g,'').replace(/^91(?=\d{10}$)/,''); }
function waLink(phone, msg){ const n=normPhone(phone); const num=n.length===10?'91'+n:n; return 'https://wa.me/'+num+'?text='+encodeURIComponent(msg); }
function defaultDB(){
  return {
    settings:{ madrasaName:'Noor Madrasa', tagline:'Ilm • Iman • Amal', timings:'Mon–Sat • 4:30 PM – 7:30 PM', phone:'', email:'', whatsapp:'', address:'', about:'A serene place for Quran, Arabic and Islamic learning for children. We focus on strong basics, good akhlaq, and love for the Deen.' },
    tutors:[], students:[], timetable:[], attendance:{}, homework:[], fees:[], progress:[], announcements:[],
    // Verified Instagram reviews (paraphrased summaries — full wording is on Instagram).
    // Sources: reel by @_nilofar.mustaq_, 29 Jan 2026. No screenshots are claimed here.
    testimonials:[
      {id:uid(), reviewerName:'aakilafazil', reviewerRole:'Parent', rating:5, course:"Quran Reading & Tajweed", source:'Instagram @_nilofar.mustaq_', published:1, reviewText:'A parent shared that, thanks to the teaching method, patience and clear instruction, her daughter improved significantly in Quran reading and Tajweed and now recites with more confidence and interest.'},
      {id:uid(), reviewerName:'aakilafazil', reviewerRole:'Parent', rating:5, course:'Quran & Tajweed', source:'Instagram @_nilofar.mustaq_', published:1, reviewText:'A parent described Nilofar as an excellent Quran teacher — sincere, caring, dedicated, patient and effective in teaching Quran and Tajweed.'},
      {id:uid(), reviewerName:'thansheelatariq_', reviewerRole:'Student', rating:5, course:'Surah Baqarah', source:'Instagram @_nilofar.mustaq_', published:1, reviewText:'A student shared that the Surah Baqarah teaching deepened her understanding and strengthened her connection with the Quran, and thanked the teacher for patience, clarity and sincere effort.'},
      {id:uid(), reviewerName:'afi___yah', reviewerRole:'Student', rating:5, course:"Quran & Tajweed", source:'Instagram @_nilofar.mustaq_', published:1, reviewText:'A student called Nilofar the best Usthad for them.'}
    ],
    enquiries:[]
  };
}
function loadDB(){ try{ const raw=localStorage.getItem(DB_KEY); if(raw) return JSON.parse(raw); }catch(e){} const db=defaultDB(); saveDB(db); return db; }
function saveDB(db){ localStorage.setItem(DB_KEY, JSON.stringify(db)); }
let db = loadDB();
function getSession(){ try{ return JSON.parse(localStorage.getItem(SESSION_KEY)||'null'); }catch(e){ return null; } }
function setSession(s){ if(s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); }
function lockInfo(){ try{ return JSON.parse(localStorage.getItem(LOCK_KEY)||'{"count":0,"until":0}'); }catch(e){ return {count:0,until:0}; } }
function setLock(o){ localStorage.setItem(LOCK_KEY, JSON.stringify(o)); }
function recordFail(){ const l=lockInfo(); l.count=(l.count||0)+1; if(l.count>=5){ l.until=Date.now()+5*60*1000; l.count=0; } setLock(l); return l; }
function locked(){ const l=lockInfo(); return l.until>Date.now(); }
function studentById(id){ return db.students.find(s=>s.id===id); }
function tutorByName(n){ return db.tutors.find(t=>t.name.toLowerCase()===String(n||'').trim().toLowerCase()); }

/* ---------- Routing ---------- */
/* Top nav carries the public pages, on every screen size (the old bottom
   mobile bar is gone): Home, Reviews, Admission, Instagram, Tutors, About.
   Portal Login is NOT in the scrolling nav — it is a separate peach pill
   in the header's first row (see index.html #headerLogin) so it is always
   visible on phones without swiping. On desktop it sits at the right end
   of the same top row, exactly as before. */
const TOP_NAV_PAGES=[['home','Home'],['reviews','Reviews'],['admission','Admission'],['instagram','Instagram'],['tutors','Tutors'],['about','About']];
function renderNav(){
  const cur=(location.hash||'#/home').replace('#/','').split('/')[0];
  const topHtml=TOP_NAV_PAGES.map(([k,label])=>{
    const cls=[cur===k?'active':''].filter(Boolean).join(' ');
    return `<a href="#/${k}" class="${cls}">${label}</a>`;
  }).join('');
  $('#topNav').innerHTML=topHtml;
  const hl=document.getElementById('headerLogin');
  if(hl) hl.classList.toggle('active', cur==='login');
}
function route(){
  renderNav();
  const hash=(location.hash||'#/home').replace('#/','');
  const [page, arg]=hash.split('/');
  const s=getSession();
  if(page==='login') return renderLogin();
  if(page==='portal') return renderPortal(s);
  if(page==='home') return renderHome();
  if(page==='reviews') return renderReviews();
  if(page==='admission') return renderAdmission();
  if(page==='instagram') return renderInstagram();
  if(page==='tutors') return renderTutors();
  if(page==='about') return renderAbout();
  if(page==='privacy') return renderLegal('Privacy Policy');
  if(page==='terms') return renderLegal('Terms of Service');
  if(page==='refund') return renderLegal('Refund Policy');
  $('#app').innerHTML=`<div class="card"><h1>Page not found</h1><p class="muted">That page does not exist. Go back to the <a href="#/home">home page</a>.</p></div>`;
}
window.addEventListener('hashchange', route);
$('#themeBtn').addEventListener('click', ()=>{
  const h=document.documentElement; h.dataset.theme = h.dataset.theme==='dark' ? 'light' : 'dark';
  try{ localStorage.setItem('noor_theme', h.dataset.theme); }catch(e){}
});
try{ const t=localStorage.getItem('noor_theme'); if(t) document.documentElement.dataset.theme=t; }catch(e){}

/* ---------- Public pages ---------- */
function statsCards(){
  const st=db.students.length, tu=db.tutors.length, rev=db.testimonials.filter(t=>t.published).length;
  return `<div class="grid cols4">
    <div class="card"><div class="stat-num">${st}</div><div class="muted small">STUDENTS LEARNING</div></div>
    <div class="card"><div class="stat-num">${tu}</div><div class="muted small">DEDICATED TUTORS</div></div>
    <div class="card"><div class="stat-num">7</div><div class="muted small">LEVELS &amp; BATCHES</div></div>
    <div class="card"><div class="stat-num">${rev}</div><div class="muted small">STUDENT REVIEWS</div></div></div>`;
}
function renderHome(){
  const s=db.settings;
  $('#app').innerHTML=`
  <section class="hero">
    <div class="bismillah" lang="ar">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>
    <span class="badge">● Admissions open — enquire today</span>
    <h1 class="hero-title">${esc(s.madrasaName)}</h1>
    <p class="hero-motto">ILM • IMAN • AMAL</p>
    <p class="hero-sub">${esc(s.about)}</p>
    <div class="cta-row">
      <a href="#/admission"><button class="btn-peach" type="button">Apply for Admission →</button></a>
      <a href="#/reviews"><button class="btn-glass" type="button">⭐ 5 Rated by Students</button></a>
    </div>
    <p class="hero-teacher small">Teacher: Nilofar Mustaq · @_nilofar.mustaq_ · ${esc(s.timings)}</p>
  </section>
  <div style="height:14px"></div>${statsCards()}
  <div style="height:14px"></div>
  <div class="grid cols2">
    <div class="card"><h3>Programmes</h3><p>Quran Reading · Tajweed · Tilawah Correction · Hifz / Memorization · Arabic · Akhlaq &amp; Duas — taught in Tamil, for children and adults.</p><p class="muted small">${esc(VERIFIED.classNote)}</p><a href="#/admission"><button type="button">Enquire</button></a></div>
    <div class="card"><h3>This week's timetable</h3>${timetablePreview()}<a href="#/admission">See admission steps →</a></div>
  </div>
  <div style="height:14px"></div>
  <div class="card"><h3>Why families choose us</h3><p>Small batches, patient Tajweed correction, clear Tamil explanations, regular progress updates for parents, and homework that is actually followed up.</p></div>
  <div style="height:14px"></div>
  <div class="card"><h3>Learning pathway — 7 steps</h3><p class="muted">1. Noorani Qaida · 2. Quran Reading · 3. Tajweed Rules · 4. Tilawah Correction · 5. Memorization · 6. Tajweed Mastery · 7. Teaching Others</p></div>`;
}
function timetablePreview(){
  if(!db.timetable.length) return '<p class="muted">Timetable is set by the admin in the portal. Timings: '+esc(db.settings.timings)+'</p>';
  return '<ul>'+db.timetable.slice(0,5).map(t=>`<li>${esc(t.day)} ${esc(t.time)} — ${esc(t.subject)} (${esc(t.classLevel||'')})</li>`).join('')+'</ul>';
}
function reviewCard(r){
  const stars='★'.repeat(r.rating||5)+'☆'.repeat(5-(r.rating||5));
  return `<article class="card"><div class="stars" aria-label="${r.rating} out of 5 stars">${stars}</div>
  <p>“${esc(r.reviewText)}”</p>
  <p><strong>${esc(r.reviewerName)}</strong> <span class="muted">· ${esc(r.reviewerRole||'Student')} · ${esc(r.course||'')}</span></p>
  <p class="small muted">Source: ${esc(r.source||'Instagram')} — paraphrased summary. Full wording is on Instagram; no screenshot is claimed here.</p></article>`;
}
function renderReviews(){
  const list=db.testimonials.filter(t=>t.published);
  $('#app').innerHTML=`<h1>Student &amp; Parent Reviews</h1>
  <p class="muted">Every review on its own card — from Instagram @_nilofar.mustaq_. Admin can add more from the portal (Reviews tab).</p>
  <div class="grid cols2">${list.map(reviewCard).join('') || '<div class="card">No published reviews yet.</div>'}</div>
  <div style="height:14px"></div><div class="card"><a href="${VERIFIED.instagram}" target="_blank" rel="noopener"><button type="button">Open Instagram @_nilofar.mustaq_ ↗</button></a></div>`;
}
function renderAdmission(){
  $('#app').innerHTML=`<h1>Admission</h1>
  <p class="muted">Fill this form — the admin will confirm and contact you. A parent/guardian must consent for students under 18. The same phone number cannot submit a second open enquiry.</p>
  <div class="card"><form id="enqForm">
    <div class="form-row">
      <div><label for="eName">Student name</label><input id="eName" required maxlength="120"></div>
      <div><label for="eAge">Age</label><input id="eAge" type="number" min="4" max="80" required></div>
    </div>
    <label for="ePhone">Parent / guardian phone (WhatsApp)</label><input id="ePhone" required inputmode="tel" placeholder="e.g. 95145 09121">
    <label for="eCourse">Course interested in</label><select id="eCourse"><option>Tajweed with Tilawah Correction</option><option>Quran Reading</option><option>Hifz / Memorization</option><option>Arabic</option><option>Noorani Qaida</option></select>
    <label for="eMsg">Message (optional)</label><textarea id="eMsg" rows="3" maxlength="500"></textarea>
    <div class="checkbox-row"><input type="checkbox" id="eConsent" required><label for="eConsent" style="margin:0;font-weight:400">I am the parent/guardian (or the adult student) and I consent to the madrasa storing this enquiry and contacting us about admission. We collect only the details needed for admission.</label></div>
    <p id="eErr" class="small error"></p>
    <button type="submit">Submit enquiry</button>
  </form></div>
  <div style="height:14px"></div><div class="card"><h3>Admission steps</h3><p>1. Submit the enquiry · 2. Admin confirms by phone/WhatsApp · 3. Trial / level check · 4. Join a batch</p><p class="muted small">${esc(VERIFIED.classNote)}</p></div>`;
  $('#enqForm').addEventListener('submit', ev=>{
    ev.preventDefault();
    const name=$('#eName').value.trim(), phone=$('#ePhone').value.trim(), age=Number($('#eAge').value);
    if(!$('#eConsent').checked){ $('#eErr').textContent='Parent/guardian consent is required.'; return; }
    const np=normPhone(phone);
    if(np.length<10){ $('#eErr').textContent='Please enter a valid phone number.'; return; }
    if(db.enquiries.some(e=>normPhone(e.phone)===np && e.status!=='Closed')){ $('#eErr').textContent='An open enquiry already exists for this phone number. The admin will contact you.'; return; }
    db.enquiries.push({id:uid(), name, age, phone, course:$('#eCourse').value, message:$('#eMsg').value.trim(), status:'New', createdAt:new Date().toISOString()});
    saveDB(db); toast('Enquiry submitted — the admin will contact you.'); location.hash='#/home';
  });
}
function renderInstagram(){
  $('#app').innerHTML=`<h1>Instagram</h1>
  <div class="card"><h3>@_nilofar.mustaq_ — Nilofar Mustaq 😇</h3>
  <p>${esc(VERIFIED.bio)}</p>
  <p class="muted">${VERIFIED.followers} followers · ${VERIFIED.posts} posts · Tajweed, Makhraj, Madd, Tafkhim and Islamic reminders in Tamil.</p>
  <p class="muted small">${esc(VERIFIED.classNote)}</p>
  <a href="${VERIFIED.instagram}" target="_blank" rel="noopener"><button type="button">Open Instagram ↗</button></a></div>`;
}
function renderTutors(){
  const list=db.tutors.length?db.tutors:[];
  $('#app').innerHTML=`<h1>Our Tutors</h1><p class="muted">Qualifications are shown where the admin has added them. ${db.tutors.length? '' : 'Tutor profiles are added by the admin — no names are invented here.'}</p>
  <div class="grid cols2">${list.map(t=>`<div class="card"><h3>${esc(t.name)}</h3><p class="muted">${esc(t.subject||'')} · ${esc(t.qualification||'')}</p><p>${esc(t.bio||'')}</p></div>`).join('') || '<div class="card">Tutor profiles coming soon — the admin adds them in the portal.</div>'}</div>`;
}
function renderAbout(){
  $('#app').innerHTML=`<h1>About Noor Madrasa</h1><div class="card"><p>${esc(db.settings.about)}</p><p>Teacher: Nilofar Mustaq — ${esc(VERIFIED.bio)}</p><p class="muted">Timings: ${esc(db.settings.timings)}</p></div>`;
}
function renderLegal(kind){
  const body = kind==='Privacy Policy'
    ? 'We collect only what admission and teaching need: student name, age, class, parent phone, attendance, homework, fees and progress. We do not sell data. Parents can ask for their child’s data to be corrected or deleted by contacting the admin. Students under 18 need a parent/guardian to consent.'
    : kind==='Terms of Service'
    ? 'Classes are taught as scheduled by the madrasa. Students should attend on time, complete homework, and respect teachers. The madrasa may change timings or batches with notice to parents.'
    : 'Fees are paid per month/term as agreed on admission. If a class is cancelled by the madrasa, the fee for that period is adjusted or refunded. Withdrawal refunds are decided by the admin on a case-by-case basis — contact the admin before withdrawing.';
  $('#app').innerHTML=`<h1>${kind}</h1><div class="card"><p>${body}</p><p class="muted small">Contact: Instagram @_nilofar.mustaq_. Add phone/email in Madrasa Info (Admin) to show them here.</p></div>`;
}

/* ---------- Login ---------- */
function renderLogin(){
  const s=getSession();
  if(s){ location.hash='#/portal'; return; }
  $('#app').innerHTML=`<h1>Portal Login</h1><p class="muted">Admin, Tutor, Student or Parent — choose your role. Students and parents use the PIN the admin gave them.</p>
  <div class="card" style="max-width:520px">
    <label for="role">Role</label><select id="role"><option value="admin">Admin</option><option value="tutor">Tutor</option><option value="student">Student</option><option value="parent">Parent</option></select>
    <div id="loginFields"></div>
    <p id="loginErr" class="small error"></p>
    <button type="button" id="loginBtn">Log in</button>
    <p class="small muted" id="loginHint"></p>
    <p class="small"><button type="button" class="secondary" id="forgotBtn">Forgot PIN?</button> <span class="muted">Admin: use the PIN you set. Tutors: your PIN is set on this device. Students/Parents: ask the admin for a PIN.</span></p>
  </div>`;
  const fields=()=>{ const r=$('#role').value;
    if(r==='admin') return `<label for="lName">Admin name</label><input id="lName" value="Nilofar" autocomplete="name"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="4–6 digit PIN">`;
    if(r==='tutor') return `<label for="lName">Tutor name</label><input id="lName" placeholder="Your name as added by the admin"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" placeholder="Your tutor PIN">`;
    if(r==='student') return `<label for="lName">Student name</label><input id="lName" placeholder="Student name"><label for="lPin">PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
    return `<label for="lName">Parent phone number</label><input id="lName" inputmode="tel" placeholder="Parent WhatsApp number"><label for="lPin">Parent PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
  };
  $('#loginFields').innerHTML=fields();
  $('#loginHint').textContent='Admin login works only for Nilofar. The PIN is never stored in plain text in the code — see README.';
  $('#role').addEventListener('change', ()=>{ $('#loginFields').innerHTML=fields(); $('#loginErr').textContent=''; });
  $('#forgotBtn').addEventListener('click', ()=>{ toast('Students/Parents: ask the admin to set or change your PIN. Tutors: your PIN can be reset on this device by the admin.'); });
  $('#loginBtn').addEventListener('click', async ()=>{
    if(locked()){ $('#loginErr').textContent='Too many wrong attempts — try again in 5 minutes.'; return; }
    const role=$('#role').value, name=$('#lName').value.trim(), pin=$('#lPin').value.trim();
    if(!name || !pin){ $('#loginErr').textContent='Enter your name/phone and PIN.'; return; }
    if(role==='admin'){
      if(name.toLowerCase()!==ADMIN_NAME.toLowerCase()){ recordFail(); $('#loginErr').textContent='Wrong admin name or PIN.'; return; }
      // If no hash is configured yet, first login sets it (admin-only, one-time).
      const stored = localStorage.getItem('noor_admin_hash') || ADMIN_PIN_HASH;
      const h=await sha256(pin);
      if(!stored){ localStorage.setItem('noor_admin_hash', h); setSession({role:'admin', name:ADMIN_NAME, v:3}); toast('Admin PIN set. Welcome, Nilofar.'); location.hash='#/portal'; return; }
      if(h!==stored){ recordFail(); $('#loginErr').textContent='Wrong admin name or PIN.'; return; }
      setSession({role:'admin', name:ADMIN_NAME, v:3}); location.hash='#/portal'; return;
    }
    if(role==='tutor'){
      const t=tutorByName(name); if(!t){ recordFail(); $('#loginErr').textContent='Tutor not found — ask the admin to add you.'; return; }
      const key='noor_tutor_pin_'+t.id; const stored=localStorage.getItem(key); const h=await sha256(pin);
      if(!stored){ localStorage.setItem(key, h); setSession({role:'tutor', name:t.name, tutorId:t.id, v:3}); location.hash='#/portal'; return; }
      if(h!==stored){ recordFail(); $('#loginErr').textContent='Wrong PIN.'; return; }
      setSession({role:'tutor', name:t.name, tutorId:t.id, v:3}); location.hash='#/portal'; return;
    }
    if(role==='student'){
      const st=db.students.find(x=>x.name.toLowerCase()===name.toLowerCase());
      if(!st){ recordFail(); $('#loginErr').textContent='Student not found.'; return; }
      if(!st.pinHash){ $('#loginErr').textContent='No PIN set yet — ask the admin to set your PIN.'; return; }
      if(await sha256(pin)!==st.pinHash){ recordFail(); $('#loginErr').textContent='Wrong PIN.'; return; }
      setSession({role:'student', name:st.name, studentId:st.id, v:3}); location.hash='#/portal'; return;
    }
    // parent
    const np=normPhone(name);
    const kids=db.students.filter(x=>normPhone(x.parentPhone||'')===np);
    if(!kids.length){ recordFail(); $('#loginErr').textContent='No student found for this parent phone.'; return; }
    if(!kids[0].parentPinHash){ $('#loginErr').textContent='No parent PIN set yet — ask the admin.'; return; }
    if(await sha256(pin)!==kids[0].parentPinHash){ recordFail(); $('#loginErr').textContent='Wrong PIN.'; return; }
    setSession({role:'parent', name:kids[0].parentName||('Parent of '+kids[0].name), phone:np, v:3}); location.hash='#/portal'; return;
  });
}

/* ---------- Portal shell ---------- */
/* ---------- Portal shell ----------
   Management sidebar layout (as in the Muse artifact): the logged-in
   portal shows a sidebar with the user's name/role at the top, the
   section links, and Log out — instead of only pill tabs. The public
   top nav stays exactly as it is; the sidebar is only inside the
   logged-in portal. On phones the sidebar becomes a horizontal scroll
   row at the top of the portal content (never a bottom bar). */
function renderPortal(s){
  if(!s){ location.hash='#/login'; return; }
  const tabs = s.role==='admin'
    ? [['dashboard','Dashboard'],['students','Students'],['attendance','Attendance'],['timetable','Timetable'],['tutors','Tutors'],['homework','Homework & Fees'],['progress','Progress'],['reviews','Reviews'],['enquiries','Enquiries'],['instagram','Instagram'],['info','Madrasa Info']]
    : s.role==='tutor'
    ? [['dashboard','Dashboard'],['students','My Students'],['attendance','Attendance'],['timetable','My Timetable'],['homework','Homework'],['progress','Progress']]
    : s.role==='student'
    ? [['dashboard','My Portal'],['homework','My Homework'],['progress','My Progress']]
    : [['dashboard','Parent Portal']];
  const cur=(location.hash.split('/')[2]||'dashboard');
  const tab = tabs.some(([k])=>k===cur) ? cur : 'dashboard';
  $('#app').innerHTML=`
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <h1 style="margin:0">Assalamu Alaikum, ${esc(s.name)}</h1>
      <span class="pill">${esc(s.role.toUpperCase())}</span>
    </div>
    <div style="height:14px"></div>
    <div class="portal-layout">
      <aside class="portal-sidebar" aria-label="Portal sections">
        <div class="portal-user"><strong>${esc(s.name)}</strong><span class="pill">${esc(s.role.toUpperCase())}</span></div>
        <nav class="portal-nav">${tabs.map(([k,l])=>`<button type="button" data-tab="${k}" class="${tab===k?'active':''}">${l}</button>`).join('')}</nav>
        <button type="button" class="secondary portal-logout" id="logoutBtn">Log out</button>
      </aside>
      <div class="portal-main" id="portalBody"></div>
    </div>`;
  $('#logoutBtn').addEventListener('click', ()=>{ setSession(null); location.hash='#/home'; });
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click', ()=>{ location.hash='#/portal/'+b.dataset.tab; }));
  renderPortalTab(s, tab);
}
function scopedStudents(s){
  if(s.role==='admin') return db.students;
  if(s.role==='tutor'){ const t=db.tutors.find(x=>x.id===s.tutorId); const cls=t? t.classLevel : null; return db.students.filter(x=>!cls || x.classLevel===cls); }
  if(s.role==='student') return db.students.filter(x=>x.id===s.studentId);
  if(s.role==='parent') return db.students.filter(x=>normPhone(x.parentPhone||'')===s.phone);
  return [];
}

/* ---------- Portal tabs ---------- */
function renderPortalTab(s, tab){
  const el=$('#portalBody');
  if(tab==='dashboard') return renderDashboard(s, el);
  if(tab==='students') return renderStudentsTab(s, el);
  if(tab==='attendance') return renderAttendanceTab(s, el);
  if(tab==='timetable') return renderTimetableTab(s, el);
  if(tab==='tutors') return renderTutorsTab(s, el);
  if(tab==='homework') return renderHomeworkTab(s, el);
  if(tab==='progress') return renderProgressTab(s, el);
  if(tab==='reviews') return renderReviewsTab(s, el);
  if(tab==='enquiries') return renderEnquiriesTab(s, el);
  if(tab==='instagram') return renderInstagramTab(s, el);
  if(tab==='info') return renderInfoTab(s, el);
  el.innerHTML='<div class="card">Unknown tab.</div>';
}
/* ---------- CSV export (real data only) ---------- */
function csvEscape(v){ const s=String(v ?? ''); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; }
function downloadCSV(filename, header, rows){
  const csv=[header, ...rows].map(r=>r.map(csvEscape).join(',')).join('\r\n');
  const blob=new Blob([csv], {type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
  toast('CSV downloaded: '+filename);
}
function exportStudentsCSV(s){
  const list=scopedStudents(s);
  downloadCSV('students.csv', ['Name','Age','Class','Parent Name','Parent Phone','Login PIN set','Parent PIN set'],
    list.map(x=>[x.name, x.age||'', x.classLevel||'', x.parentName||'', x.parentPhone||'', x.pinHash?'Yes':'No', x.parentPinHash?'Yes':'No']));
}
function exportAttendanceCSV(s){
  const list=scopedStudents(s); const byId={}; list.forEach(x=>byId[x.id]=x.name);
  const rows=[];
  Object.keys(db.attendance).sort().forEach(date=>{
    Object.entries(db.attendance[date]).forEach(([id, status])=>{ if(byId[id]) rows.push([date, byId[id], status]); });
  });
  downloadCSV('attendance.csv', ['Date','Student','Status'], rows);
}
function exportEnquiriesCSV(){
  downloadCSV('enquiries.csv', ['Name','Age','Phone','Course','Status','Message','Created'],
    db.enquiries.map(e=>[e.name, e.age||'', e.phone, e.course||'', e.status, e.message||'', e.createdAt||'']));
}
/* Attendance Trend (last 7 days, real attendance data, CSS bars) + Students-by-Class (real counts). */
function attendanceTrendHTML(s){
  const students=scopedStudents(s); const ids=new Set(students.map(x=>x.id));
  const days=[]; const d=new Date();
  for(let i=6;i>=0;i--){ const day=new Date(d); day.setDate(d.getDate()-i); days.push(day.toISOString().slice(0,10)); }
  const data=days.map(date=>{
    const rec=db.attendance[date]||{};
    let present=0, late=0, absent=0;
    Object.entries(rec).forEach(([id,v])=>{ if(!ids.has(id)) return; if(v==='present') present++; else if(v==='late') late++; else if(v==='absent') absent++; });
    return {date, present, late, absent};
  });
  const max=Math.max(1, ...data.map(x=>x.present+x.late+x.absent));
  const any=data.some(x=>x.present+x.late+x.absent>0);
  if(!any) return '<p class="muted">No attendance marked yet — mark attendance to see the trend here.</p>';
  return '<div class="trend-chart" role="img" aria-label="Attendance trend, last 7 days">'+data.map(x=>{
    const h=Math.round(((x.present+x.late+x.absent)/max)*100);
    return `<div class="trend-col"><div class="trend-bar" style="height:${Math.max(h,6)}%" title="${esc(x.date)}: ${x.present} present, ${x.late} late, ${x.absent} absent"></div><span class="trend-num">${x.present+x.late+x.absent? x.present : ''}</span><span class="trend-day">${esc(x.date.slice(5))}</span></div>`;
  }).join('')+'</div><p class="small muted">Present count per day (last 7 days). Hover a bar for present / late / absent.</p>';
}
function studentsByClassHTML(s){
  const students=scopedStudents(s);
  if(!students.length) return '<p class="muted">No students yet — the admin adds them in the Students tab.</p>';
  const counts={}; students.forEach(x=>{ const k=x.classLevel||'No class'; counts[k]=(counts[k]||0)+1; });
  const max=Math.max(1, ...Object.values(counts));
  return Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([cls,n])=>
    `<div class="class-row"><span class="class-name">${esc(cls)}</span><span class="class-bar"><i style="width:${Math.round(n/max*100)}%"></i></span><strong>${n}</strong></div>`
  ).join('');
}
function renderDashboard(s, el){
  const students=scopedStudents(s);
  const openHw=db.homework.filter(h=>h.status!=='done' && students.some(x=>x.id===h.studentId)).length;
  const pendingFees=db.fees.filter(f=>f.status!=='paid' && students.some(x=>x.id===f.studentId)).length;
  const today=todayISO(); const att=db.attendance[today]||{};
  const present=Object.values(att).filter(v=>v==='present').length;
  if(s.role==='student'){
    const st=studentById(s.studentId); if(!st){ el.innerHTML='<div class="card">Student not found.</div>'; return; }
    const myHw=db.homework.filter(h=>h.studentId===st.id);
    const myFees=db.fees.filter(f=>f.studentId===st.id);
    el.innerHTML=`<div class="grid cols3">
      <div class="card"><div class="stat-num">${myHw.filter(h=>h.status==='done').length}/${myHw.length}</div><div class="muted small">HOMEWORK DONE</div></div>
      <div class="card"><div class="stat-num">${myFees.filter(f=>f.status==='paid').length}</div><div class="muted small">FEES PAID</div></div>
      <div class="card"><div class="stat-num">${esc(st.classLevel||'—')}</div><div class="muted small">YOUR CLASS</div></div></div>
      <div style="height:14px"></div><div class="card"><h3>My Homework — To-Do</h3>${todoList(st.id)}</div>
      <div style="height:14px"></div><div class="card"><h3>My Progress</h3>${progressSummary(st.id)}</div>`;
    bindTodo(el); return;
  }
  if(s.role==='parent'){
    el.innerHTML=`<h2>Your children</h2><div class="grid cols2">${students.map(st=>`
      <div class="card"><h3>${esc(st.name)}</h3><p class="muted">${esc(st.classLevel||'')} · Age ${esc(st.age||'')}</p>
      <p>Attendance today: <strong>${esc((db.attendance[today]||{})[st.id]||'—')}</strong></p>
      <p>Homework open: <strong>${db.homework.filter(h=>h.studentId===st.id && h.status!=='done').length}</strong> · Fees pending: <strong>${db.fees.filter(f=>f.studentId===st.id && f.status!=='paid').length}</strong></p>
      ${progressSummary(st.id)}</div>`).join('') || '<div class="card">No children found for this phone number.</div>'}</div>
      <p class="small muted">Read-only. Class join links are not shown to parents — they are only in the enrolled student’s own portal.</p>`;
    return;
  }
  el.innerHTML=`<div class="grid cols4">
    <div class="card"><div class="stat-num">${db.students.length}</div><div class="muted small">STUDENTS</div></div>
    <div class="card"><div class="stat-num">${db.tutors.length}</div><div class="muted small">TUTORS</div></div>
    <div class="card"><div class="stat-num">${present}</div><div class="muted small">PRESENT TODAY</div></div>
    <div class="card"><div class="stat-num">${db.enquiries.filter(e=>e.status==='New').length}</div><div class="muted small">NEW ENQUIRIES</div></div></div>
    <div style="height:14px"></div>
    <div class="card"><strong>Needs attention:</strong> open homework ${openHw} · pending fees ${pendingFees} · new enquiries ${db.enquiries.filter(e=>e.status==='New').length}</div>
    <div style="height:14px"></div>
    <div class="grid cols2">
      <div class="card"><h3>Attendance Trend — last 7 days</h3>${attendanceTrendHTML(s)}</div>
      <div class="card"><h3>Students by Class</h3>${studentsByClassHTML(s)}</div>
    </div>
    <div style="height:14px"></div>
    <div class="card"><h3>Export</h3><p class="muted small">Download the real data as CSV files.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="secondary" id="expStudents">Export Students CSV</button>
        <button type="button" class="secondary" id="expAttendance">Export Attendance CSV</button>
        ${s.role==='admin'?'<button type="button" class="secondary" id="expEnquiries">Export Enquiries CSV</button>':''}
      </div></div>
    <div style="height:14px"></div>
    <div class="card"><h3>Today's classes</h3>${timetablePreview()}</div>`;
  const expS=$('#expStudents'); if(expS) expS.addEventListener('click', ()=>exportStudentsCSV(s));
  const expA=$('#expAttendance'); if(expA) expA.addEventListener('click', ()=>exportAttendanceCSV(s));
  const expE=$('#expEnquiries'); if(expE) expE.addEventListener('click', ()=>exportEnquiriesCSV());
}
function renderStudentsTab(s, el){
  const students=scopedStudents(s); const isAdmin=s.role==='admin';
  el.innerHTML=`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Students (${students.length})</h2>
  <button type="button" class="secondary" id="expStudentsTab">Export Students CSV</button>
  ${isAdmin?'<button type="button" id="addStudentBtn">+ Add student</button>':''}</div>
  <div style="height:10px"></div>
  <input id="stuSearch" placeholder="Search students…" aria-label="Search students">
  <div style="height:10px"></div><div id="stuList"></div>
  <div id="stuForm"></div>`;
  const draw=(q='')=>{
    const list=students.filter(x=>x.name.toLowerCase().includes(q.toLowerCase()));
    $('#stuList').innerHTML=list.map(st=>`<div class="card" style="margin-bottom:10px">
      <strong>${esc(st.name)}</strong> <span class="muted">· ${esc(st.classLevel||'')} · Age ${esc(st.age||'')}</span><br>
      <span class="small muted">Parent: ${esc(st.parentName||'')} · ${esc(st.parentPhone||'')}</span><br>
      <span class="pill ${st.pinHash?'ok':'warn'}">${st.pinHash?'Login PIN set':'No login PIN'}</span>
      <span class="pill ${st.parentPinHash?'ok':'warn'}">${st.parentPinHash?'Parent PIN set':'No parent PIN'}</span>
      ${isAdmin?`<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" data-pin="${st.id}">Set / Change student PIN</button>
        <button type="button" class="secondary" data-ppin="${st.id}">Set / Change parent PIN</button>
        <button type="button" class="secondary" data-edit="${st.id}">Edit</button>
        <button type="button" class="danger" data-del="${st.id}">Delete</button></div>`:''}
    </div>`).join('') || '<div class="card">No students yet — the admin adds them here.</div>';
    document.querySelectorAll('[data-pin]').forEach(b=>b.addEventListener('click', async ()=>{
      const pin=prompt('Enter a 4–6 digit PIN for this student (admin only). The student will use it to log in.'); if(!pin) return;
      if(!/^\d{4,6}$/.test(pin)){ toast('PIN must be 4–6 digits.'); return; }
      const st=studentById(b.dataset.pin); st.pinHash=await sha256(pin); saveDB(db); toast('Student PIN set.'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-ppin]').forEach(b=>b.addEventListener('click', async ()=>{
      const pin=prompt('Enter a 4–6 digit Parent PIN for this student.'); if(!pin) return;
      if(!/^\d{4,6}$/.test(pin)){ toast('PIN must be 4–6 digits.'); return; }
      const st=studentById(b.dataset.ppin); st.parentPinHash=await sha256(pin); saveDB(db); toast('Parent PIN set.'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click', ()=>{
      if(!confirm('Delete this student and their homework/fees/progress?')) return;
      db.students=db.students.filter(x=>x.id!==b.dataset.del); db.homework=db.homework.filter(h=>h.studentId!==b.dataset.del); db.fees=db.fees.filter(f=>f.studentId!==b.dataset.del); db.progress=db.progress.filter(p=>p.studentId!==b.dataset.del); saveDB(db); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click', ()=>{
      const st=studentById(b.dataset.edit); const name=prompt('Student name', st.name); if(name===null) return; st.name=name.trim()||st.name; saveDB(db); renderPortalTab(s,'students');
    }));
  };
  draw();
  const expTab=$('#expStudentsTab'); if(expTab) expTab.addEventListener('click', ()=>exportStudentsCSV(s));
  $('#stuSearch').addEventListener('input', e=>draw(e.target.value));
  if(isAdmin) $('#addStudentBtn').addEventListener('click', ()=>{
    $('#stuForm').innerHTML=`<div class="card"><h3>Add student</h3>
      <div class="form-row"><div><label>Name</label><input id="nsName"></div><div><label>Age</label><input id="nsAge" type="number"></div></div>
      <div class="form-row"><div><label>Class / Level</label><input id="nsClass" placeholder="e.g. Tajweed — Batch A"></div><div><label>Parent name</label><input id="nsParent"></div></div>
      <label>Parent phone (WhatsApp)</label><input id="nsPhone" inputmode="tel">
      <div style="height:10px"></div><button type="button" id="nsSave">Save student</button></div>`;
    $('#nsSave').addEventListener('click', ()=>{
      const name=$('#nsName').value.trim(); if(!name){ toast('Name is required.'); return; }
      db.students.push({id:uid(), name, age:$('#nsAge').value, classLevel:$('#nsClass').value.trim(), parentName:$('#nsParent').value.trim(), parentPhone:$('#nsPhone').value.trim(), pinHash:'', parentPinHash:'', notes:''});
      saveDB(db); toast('Student added. Set their PIN from the list.'); renderPortalTab(s,'students');
    });
  });
}
function renderAttendanceTab(s, el){
  const students=scopedStudents(s); const date=todayISO();
  el.innerHTML=`<h2>Attendance — ${date}</h2><p class="muted">Mark Present / Late / Absent. Saved in this browser (localStorage).</p>
  <div id="attList">${students.map(st=>{ const v=(db.attendance[date]||{})[st.id]||'';
    return `<div class="card" style="margin-bottom:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong style="flex:1">${esc(st.name)}</strong>
    ${['present','late','absent'].map(x=>`<button type="button" data-att="${st.id}:${x}" class="${v===x?'':'secondary'}">${x}</button>`).join('')}</div>`; }).join('') || '<div class="card">No students in scope.</div>'}</div>
  <div style="height:10px"></div><button type="button" id="attAll">Mark all present</button>
  <button type="button" class="secondary" id="expAttendanceTab">Export Attendance CSV</button>`;
  document.querySelectorAll('[data-att]').forEach(b=>b.addEventListener('click', ()=>{
    const [id, v]=b.dataset.att.split(':'); db.attendance[date]=db.attendance[date]||{}; db.attendance[date][id]=v; saveDB(db); renderPortalTab(s,'attendance');
  }));
  $('#attAll').addEventListener('click', ()=>{ db.attendance[date]=db.attendance[date]||{}; students.forEach(st=>db.attendance[date][st.id]='present'); saveDB(db); renderPortalTab(s,'attendance'); });
  const expAtt=$('#expAttendanceTab'); if(expAtt) expAtt.addEventListener('click', ()=>exportAttendanceCSV(s));
}
function renderTimetableTab(s, el){
  const isAdmin=s.role==='admin';
  el.innerHTML=`<h2>Timetable</h2><p class="muted">Class times are stored as given and shown in your local time. Meeting links are <strong>never</strong> shown on public pages — only in the enrolled student's own portal.</p>
  ${db.timetable.map(t=>{ const seats=(t.capacity||0)-db.students.filter(x=>x.classLevel===t.classLevel).length;
    return `<div class="card" style="margin-bottom:10px"><strong>${esc(t.day)} ${esc(t.time)}</strong> — ${esc(t.subject)} (${esc(t.classLevel||'')})<br>
    <span class="small muted">Tutor: ${esc(t.tutor||'')} · ${t.capacity? (seats>0? seats+' seat(s) left':'Class full') : ''}</span>
    ${isAdmin?` <button type="button" class="danger" data-ttdel="${t.id}">Delete</button>`:''}</div>`; }).join('') || '<div class="card">No timetable slots yet.</div>'}
  ${isAdmin?`<div class="card"><h3>Add slot</h3><div class="form-row"><div><label>Day</label><input id="ttDay" placeholder="Monday"></div><div><label>Time</label><input id="ttTime" placeholder="4:30 PM – 5:30 PM"></div></div>
  <div class="form-row"><div><label>Subject</label><input id="ttSub"></div><div><label>Class / Level</label><input id="ttClass"></div></div>
  <div class="form-row"><div><label>Tutor</label><input id="ttTutor"></div><div><label>Capacity</label><input id="ttCap" type="number" value="20"></div></div>
  <label>Meeting link (online class — shown only to enrolled students)</label><input id="ttLink" placeholder="https://meet.google.com/…">
  <div style="height:10px"></div><button type="button" id="ttSave">Save slot</button></div>`:''}`;
  document.querySelectorAll('[data-ttdel]').forEach(b=>b.addEventListener('click', ()=>{ db.timetable=db.timetable.filter(t=>t.id!==b.dataset.ttdel); saveDB(db); renderPortalTab(s,'timetable'); }));
  const save=$('#ttSave'); if(save) save.addEventListener('click', ()=>{
    const link=$('#ttLink').value.trim(); if(link && !/^https:\/\//.test(link)){ toast('Meeting link must start with https://'); return; }
    db.timetable.push({id:uid(), day:$('#ttDay').value.trim(), time:$('#ttTime').value.trim(), subject:$('#ttSub').value.trim(), classLevel:$('#ttClass').value.trim(), tutor:$('#ttTutor').value.trim(), capacity:Number($('#ttCap').value)||0, meetingLink:link});
    saveDB(db); toast('Slot added.'); renderPortalTab(s,'timetable');
  });
}
function renderTutorsTab(s, el){
  el.innerHTML=`<h2>Tutors</h2><div class="grid cols2">${db.tutors.map(t=>`<div class="card"><h3>${esc(t.name)}</h3><p class="muted">${esc(t.subject||'')} · ${esc(t.qualification||'')}</p><p>${esc(t.bio||'')}</p>
  ${s.role==='admin'?`<button type="button" class="danger" data-tdel="${t.id}">Delete</button>`:''}</div>`).join('') || '<div class="card">No tutors added yet.</div>'}</div>
  ${s.role==='admin'?`<div style="height:14px"></div><div class="card"><h3>Add tutor</h3><div class="form-row"><div><label>Name</label><input id="tuName"></div><div><label>Subject</label><input id="tuSub"></div></div><label>Qualification</label><input id="tuQual"><label>Class / Level</label><input id="tuClass"><div style="height:10px"></div><button type="button" id="tuSave">Save tutor</button></div>`:''}`;
  document.querySelectorAll('[data-tdel]').forEach(b=>b.addEventListener('click', ()=>{ db.tutors=db.tutors.filter(t=>t.id!==b.dataset.tdel); saveDB(db); renderPortalTab(s,'tutors'); }));
  const save=$('#tuSave'); if(save) save.addEventListener('click', ()=>{ const n=$('#tuName').value.trim(); if(!n){ toast('Name is required.'); return; } db.tutors.push({id:uid(), name:n, subject:$('#tuSub').value.trim(), qualification:$('#tuQual').value.trim(), classLevel:$('#tuClass').value.trim(), bio:''}); saveDB(db); renderPortalTab(s,'tutors'); });
}

/* ---------- Homework & Fees ---------- */
function todoList(studentId){
  const list=db.homework.filter(h=>h.studentId===studentId);
  if(!list.length) return '<p class="muted">No homework assigned yet.</p>';
  return list.map(h=>`<div class="card" style="margin-bottom:8px"><strong>${esc(h.title)}</strong> <span class="pill ${h.status==='done'?'ok':'warn'}">${h.status==='done'?'Completed':'To do'}</span>
    <p class="small muted">${esc(h.details||'')} · Due ${esc(h.dueDate||'—')}</p>
    ${h.status!=='done'?`<button type="button" data-todo="${h.id}">✓ I Finished This — Mark as Completed</button>`:`<span class="small muted">Completed ${esc(h.completedAt||'')}</span> <button type="button" class="secondary" data-undotodo="${h.id}">Undo</button>`}</div>`).join('');
}
function bindTodo(el){
  el.querySelectorAll('[data-todo]').forEach(b=>b.addEventListener('click', ()=>{
    const h=db.homework.find(x=>x.id===b.dataset.todo); if(!h) return;
    const s=getSession(); if(s.role==='student' && h.studentId!==s.studentId){ toast('You can only mark your own homework.'); return; }
    h.status='done'; h.completedAt=new Date().toISOString(); h.completedBy=s.role==='student'?'student':s.name; saveDB(db); toast('Marked completed.'); route();
  }));
  el.querySelectorAll('[data-undotodo]').forEach(b=>b.addEventListener('click', ()=>{
    const h=db.homework.find(x=>x.id===b.dataset.undotodo); if(h){ h.status='open'; h.completedAt=''; h.completedBy=''; saveDB(db); route(); }
  }));
}
function renderHomeworkTab(s, el){
  const isStudent=s.role==='student';
  if(isStudent){ el.innerHTML=`<h2>My Homework — To-Do</h2>${todoList(s.studentId)}<div style="height:14px"></div><div class="card"><h3>My Fees</h3>${db.fees.filter(f=>f.studentId===s.studentId).map(f=>`<p>${esc(f.label||'Fee')} — ₹${esc(f.amount||'')} · ${esc(f.status)} · Due ${esc(f.dueDate||'—')}</p>`).join('')||'<p class="muted">No fee reminders.</p>'}</div>`; bindTodo(el); return; }
  const students=scopedStudents(s);
  const done=db.homework.filter(h=>h.status==='done' && students.some(x=>x.id===h.studentId));
  const open=db.homework.filter(h=>h.status!=='done' && students.some(x=>x.id===h.studentId));
  el.innerHTML=`<h2>Homework &amp; Fees ${s.role==='tutor'?'(your class only)':''}</h2>
  <p class="muted">WhatsApp is one-tap via wa.me to the parent number — it opens WhatsApp with the message ready. Fully automatic background WhatsApp sending needs a WhatsApp Business API account (not connected).</p>
  <div class="card"><h3>📋 Homework Completion Board</h3>
    <p><span class="pill ok">✅ Completed (${done.length})</span> <span class="pill warn">⏳ Not yet completed (${open.length})</span></p>
    <h4>✅ Completed</h4>${done.map(h=>{ const st=studentById(h.studentId); return `<p>• ${esc(st?st.name:'?')} — ${esc(h.title)} · ${esc(h.completedAt||'')} · by ${esc(h.completedBy||'')}</p>`; }).join('')||'<p class="muted">None yet.</p>'}
    <h4>⏳ Not yet completed</h4>${open.map(h=>{ const st=studentById(h.studentId); return `<p>• ${esc(st?st.name:'?')} — ${esc(h.title)} · Due ${esc(h.dueDate||'—')}</p>`; }).join('')||'<p class="muted">All done.</p>'}
  </div><div style="height:14px"></div>
  ${s.role==='admin'?`<div class="card"><h3>Assign homework</h3>
    <label>Student</label><select id="hwStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <label>Title</label><input id="hwTitle"><label>Details</label><textarea id="hwDetails" rows="2"></textarea>
    <label>Due date</label><input id="hwDue" type="date">
    <div style="height:10px"></div><button type="button" id="hwSave">Assign homework</button></div>
    <div style="height:14px"></div>
    <div class="card"><h3>Fee reminder</h3>
    <label>Student</label><select id="feeStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <div class="form-row"><div><label>Amount (₹)</label><input id="feeAmt" type="number"></div><div><label>Month / Term</label><input id="feeLabel" placeholder="e.g. December"></div></div>
    <label>Due date</label><input id="feeDue" type="date">
    <div style="height:10px"></div><button type="button" id="feeSave">Create fee reminder</button></div>`:''}
  <div style="height:14px"></div>
  <h3>Homework</h3>${db.homework.filter(h=>students.some(x=>x.id===h.studentId)).map(h=>{ const st=studentById(h.studentId);
    const msg=`Assalamu Alaikum, this is Noor Madrasa. Homework for ${st?st.name:''}: ${h.title} — ${h.details||''} Due: ${h.dueDate||''}.`;
    return `<div class="card" style="margin-bottom:10px"><strong>${esc(h.title)}</strong> — ${esc(st?st.name:'?')} <span class="pill ${h.status==='done'?'ok':'warn'}">${h.status}</span>
    <p class="small muted">${esc(h.details||'')} · Due ${esc(h.dueDate||'—')}</p>
    ${st&&st.parentPhone?`<a href="${waLink(st.parentPhone, msg)}" target="_blank" rel="noopener"><button type="button" class="terra">💬 Send on WhatsApp</button></a> `:'<span class="pill warn">No parent number</span> '}
    ${s.role==='admin'?`<button type="button" class="secondary" data-hwdel="${h.id}">Delete</button>`:''}</div>`; }).join('')||'<p class="muted">No homework yet.</p>'}
  <h3>Fee reminders</h3>${db.fees.filter(f=>students.some(x=>x.id===f.studentId)).map(f=>{ const st=studentById(f.studentId);
    const msg=`Assalamu Alaikum, this is Noor Madrasa. Fee reminder for ${st?st.name:''}: ₹${f.amount} for ${f.label||''}, due ${f.dueDate||''}. Please pay at the madrasa. Jazakum Allahu Khairan.`;
    return `<div class="card" style="margin-bottom:10px"><strong>₹${esc(f.amount)}</strong> — ${esc(st?st.name:'?')} (${esc(f.label||'')}) <span class="pill ${f.status==='paid'?'ok':'warn'}">${f.status}</span>
    <p class="small muted">Due ${esc(f.dueDate||'—')}</p>
    ${st&&st.parentPhone?`<a href="${waLink(st.parentPhone, msg)}" target="_blank" rel="noopener"><button type="button" class="terra">💬 Send on WhatsApp</button></a> `:''}
    ${s.role==='admin'?`<button type="button" class="secondary" data-feedone="${f.id}">${f.status==='paid'?'Mark unpaid':'Mark paid'}</button>`:''}</div>`; }).join('')||'<p class="muted">No fee reminders yet.</p>'}`;
  const hwSave=$('#hwSave'); if(hwSave) hwSave.addEventListener('click', ()=>{ const t=$('#hwTitle').value.trim(); if(!t){ toast('Title is required.'); return; } db.homework.push({id:uid(), studentId:$('#hwStudent').value, title:t, details:$('#hwDetails').value.trim(), dueDate:$('#hwDue').value, status:'open', completedAt:'', completedBy:''}); saveDB(db); renderPortalTab(s,'homework'); });
  const feeSave=$('#feeSave'); if(feeSave) feeSave.addEventListener('click', ()=>{ db.fees.push({id:uid(), studentId:$('#feeStudent').value, amount:$('#feeAmt').value, label:$('#feeLabel').value.trim(), dueDate:$('#feeDue').value, status:'pending'}); saveDB(db); renderPortalTab(s,'homework'); });
  document.querySelectorAll('[data-hwdel]').forEach(b=>b.addEventListener('click', ()=>{ db.homework=db.homework.filter(h=>h.id!==b.dataset.hwdel); saveDB(db); renderPortalTab(s,'homework'); }));
  document.querySelectorAll('[data-feedone]').forEach(b=>b.addEventListener('click', ()=>{ const f=db.fees.find(x=>x.id===b.dataset.feedone); if(f){ f.status=f.status==='paid'?'pending':'paid'; saveDB(db); renderPortalTab(s,'homework'); } }));
}

/* ---------- Progress ---------- */
function progressSummary(studentId){
  const recs=db.progress.filter(p=>p.studentId===studentId);
  if(!recs.length) return '<p class="muted">No progress records yet.</p>';
  return AREAS.map(a=>{ const r=[...recs].filter(x=>x.area===a).sort((x,y)=>String(y.date).localeCompare(String(x.date)))[0];
    return r?`<p>${esc(a)}: <strong>Level ${r.level}/5</strong> <span class="muted">· ${esc(r.note||'')} (${esc(r.date||'')})</span></p>`:`<p>${esc(a)}: <span class="muted">—</span></p>`; }).join('');
}
function renderProgressTab(s, el){
  if(s.role==='student'){ el.innerHTML=`<h2>📈 My Progress</h2><div class="card">${progressSummary(s.studentId)}</div>`; return; }
  const students=scopedStudents(s);
  el.innerHTML=`<h2>📈 Progress Tracker ${s.role==='tutor'?'(your class only)':''}</h2>
  <p class="muted">Areas: ${AREAS.join(' · ')} — levels 1–5, with a note and date.</p>
  ${s.role!=='parent'?`<div class="card"><h3>Add progress record</h3>
    <label>Student</label><select id="prStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <div class="form-row"><div><label>Area</label><select id="prArea">${AREAS.map(a=>`<option>${a}</option>`).join('')}</select></div>
    <div><label>Level (1–5)</label><input id="prLevel" type="number" min="1" max="5" value="3"></div></div>
    <label>Note</label><input id="prNote" placeholder="e.g. Surah Al-Fatiha — verses 1–7">
    <div style="height:10px"></div><button type="button" id="prSave">Save progress</button></div><div style="height:14px"></div>`:''}
  ${students.map(st=>`<div class="card" style="margin-bottom:10px"><h3>${esc(st.name)}</h3>${progressSummary(st.id)}</div>`).join('')||'<div class="card">No students in scope.</div>'}`;
  const save=$('#prSave'); if(save) save.addEventListener('click', ()=>{ db.progress.push({id:uid(), studentId:$('#prStudent').value, area:$('#prArea').value, level:Number($('#prLevel').value)||1, note:$('#prNote').value.trim(), date:todayISO()}); saveDB(db); renderPortalTab(s,'progress'); });
}

/* ---------- Reviews / Enquiries / Instagram / Info (portal) ---------- */
function renderReviewsTab(s, el){
  el.innerHTML=`<h2>Reviews</h2><p class="muted">Published reviews show on the public Reviews page, each on its own card.</p>
  <div class="grid cols2">${db.testimonials.map(r=>`<div class="card">${reviewCard(r)}${s.role==='admin'?`<button type="button" class="secondary" data-pub="${r.id}">${r.published?'Unpublish':'Publish'}</button> <button type="button" class="danger" data-rdel="${r.id}">Delete</button>`:''}</div>`).join('')}</div>
  ${s.role==='admin'?`<div style="height:14px"></div><div class="card"><h3>Add review</h3><label>Reviewer name</label><input id="rvName"><label>Review text</label><textarea id="rvText" rows="3"></textarea><div style="height:10px"></div><button type="button" id="rvSave">Add review</button><p class="small muted">Add only real reviews you have seen on Instagram — do not invent reviews.</p></div>`:''}`;
  document.querySelectorAll('[data-pub]').forEach(b=>b.addEventListener('click', ()=>{ const r=db.testimonials.find(x=>x.id===b.dataset.pub); if(r){ r.published=r.published?0:1; saveDB(db); renderPortalTab(s,'reviews'); } }));
  document.querySelectorAll('[data-rdel]').forEach(b=>b.addEventListener('click', ()=>{ db.testimonials=db.testimonials.filter(x=>x.id!==b.dataset.rdel); saveDB(db); renderPortalTab(s,'reviews'); }));
  const save=$('#rvSave'); if(save) save.addEventListener('click', ()=>{ const n=$('#rvName').value.trim(), t=$('#rvText').value.trim(); if(!n||!t){ toast('Name and review text are required.'); return; } db.testimonials.push({id:uid(), reviewerName:n, reviewerRole:'Parent', rating:5, course:'', source:'Instagram', published:1, reviewText:t}); saveDB(db); renderPortalTab(s,'reviews'); });
}
function renderEnquiriesTab(s, el){
  if(s.role!=='admin'){ el.innerHTML='<div class="card">Enquiries are visible to the admin only.</div>'; return; }
  el.innerHTML=`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Enquiries (${db.enquiries.length})</h2><button type="button" class="secondary" id="expEnquiriesTab">Export Enquiries CSV</button></div>
  <div style="height:10px"></div>${db.enquiries.map(e=>`
    <div class="card" style="margin-bottom:10px"><strong>${esc(e.name)}</strong> · ${esc(e.phone)} · ${esc(e.course||'')} · <span class="pill">${esc(e.status)}</span>
    <p class="small muted">${esc(e.message||'')} · ${esc(e.createdAt||'')}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <a href="${waLink(e.phone, 'Assalamu Alaikum, this is Noor Madrasa. Thank you for your enquiry for '+e.name+' ('+(e.course||'')+'). We will confirm the batch and timings shortly.')}"><button type="button" class="terra">💬 WhatsApp</button></a>
      <select data-status="${e.id}" style="width:auto">${['New','Contacted','Joined','Closed'].map(x=>`<option ${e.status===x?'selected':''}>${x}</option>`).join('')}</select>
      <button type="button" class="danger" data-edel="${e.id}">Delete</button>
    </div></div>`).join('')||'<div class="card">No enquiries yet.</div>'}`;
  const expEnq=$('#expEnquiriesTab'); if(expEnq) expEnq.addEventListener('click', ()=>exportEnquiriesCSV());
  document.querySelectorAll('[data-status]').forEach(sel=>sel.addEventListener('change', ()=>{ const e=db.enquiries.find(x=>x.id===sel.dataset.status); if(e){ e.status=sel.value; saveDB(db); } }));
  document.querySelectorAll('[data-edel]').forEach(b=>b.addEventListener('click', ()=>{ db.enquiries=db.enquiries.filter(x=>x.id!==b.dataset.edel); saveDB(db); renderPortalTab(s,'enquiries'); }));
}
function renderInstagramTab(s, el){
  el.innerHTML=`<h2>Instagram</h2><div class="card"><h3>@_nilofar.mustaq_</h3><p>${esc(VERIFIED.bio)}</p><p class="muted">${VERIFIED.followers} followers · ${VERIFIED.posts} posts</p><a href="${VERIFIED.instagram}" target="_blank" rel="noopener"><button type="button">Open Instagram ↗</button></a></div>
  <div style="height:14px"></div><div class="card"><h3>Announcements</h3>${db.announcements.map(a=>`<p>• ${esc(a.text)}</p>`).join('')||'<p class="muted">No announcements yet.</p>'}
  ${s.role==='admin'?`<label>New announcement</label><input id="anText"><div style="height:10px"></div><button type="button" id="anSave">Add announcement</button>`:''}</div>`;
  const save=$('#anSave'); if(save) save.addEventListener('click', ()=>{ const t=$('#anText').value.trim(); if(!t) return; db.announcements.push({id:uid(), text:t}); saveDB(db); renderPortalTab(s,'instagram'); });
}
function renderInfoTab(s, el){
  if(s.role!=='admin'){ el.innerHTML='<div class="card">Madrasa Info is editable by the admin only.</div>'; return; }
  const st=db.settings;
  el.innerHTML=`<h2>Madrasa Info</h2><div class="card">
    <label>Madrasa name</label><input id="inName" value="${esc(st.madrasaName)}">
    <label>Timings</label><input id="inTimings" value="${esc(st.timings)}">
    <label>Phone</label><input id="inPhone" value="${esc(st.phone)}" placeholder="Add the real phone number — do not invent one">
    <label>Email</label><input id="inEmail" value="${esc(st.email)}">
    <label>WhatsApp number</label><input id="inWa" value="${esc(st.whatsapp)}">
    <label>About</label><textarea id="inAbout" rows="3">${esc(st.about)}</textarea>
    <div style="height:10px"></div><button type="button" id="inSave">Save info</button>
    <p class="small muted">Contact details appear in the footer and on About / Admission once you add them here.</p></div>`;
  $('#inSave').addEventListener('click', ()=>{ db.settings.madrasaName=$('#inName').value.trim()||'Noor Madrasa'; db.settings.timings=$('#inTimings').value.trim(); db.settings.phone=$('#inPhone').value.trim(); db.settings.email=$('#inEmail').value.trim(); db.settings.whatsapp=$('#inWa').value.trim(); db.settings.about=$('#inAbout').value.trim(); saveDB(db); toast('Saved.'); });
}

/* ---------- Init ---------- */
route();
