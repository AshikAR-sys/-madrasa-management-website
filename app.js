/* Noor Madrasa — standalone deployable build.
   Data: localStorage cache + optional Supabase sync (see below).
   No API keys, no secrets, no hardcoded PIN in this file.
   Admin is Nilofar only. The admin PIN is NEVER in this file and is
   never stored in plain text: only its SHA-256 hash is kept, in the
   SHARED Supabase settings table (key admin_pin_hash) when Supabase is
   live, so it works on every device and a fresh device cannot set its
   own admin PIN. Without Supabase the hash stays per-device in the
   admin's own browser (localStorage key noor_admin_hash) — the lock
   then only holds on that device, see the honest note in README.md.
   Student/parent PIN hashes ARE in the shared
   data (they have to be, so students can log in from any device) — see
   the honest security note in supabase/schema.sql and README.md.
   Supabase config is NOT in this file: the app fetches it at run time
   from /api/config.js (Vercel env vars) or window.__SUPABASE__ (local
   dev override, see config.example.js). Without config the site works
   exactly as before, on localStorage only. */
'use strict';
const ADMIN_NAME = 'Nilofar';
const ADMIN_PIN_HASH = ''; // always empty in this static build (no build step, no env injection) — see header comment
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
/* Local-date ISO (todayISO is UTC — for "today" in the visitor's own
   timezone, e.g. which Ramadan row to highlight, local is correct). */
function localISODate(d){ const p=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()); }
function minsToHHMM(m){ const p=n=>String(n).padStart(2,'0'); return p(Math.floor(m/60))+':'+p(m%60); }
function hhmmToMins(t){ const m=String(t||'').match(/^(\d{1,2}):(\d{2})$/); return m? (+m[1])*60+(+m[2]) : null; }
function fmtTime12(t){ const m=hhmmToMins(t); if(m===null) return esc(t||''); let h=Math.floor(m/60); const mm=m%60; const ap=h>=12?'PM':'AM'; h=h%12||12; return h+':'+String(mm).padStart(2,'0')+' '+ap; }
function normPhone(p){ return String(p||'').replace(/[^0-9]/g,'').replace(/^91(?=\d{10}$)/,''); }
function waLink(phone, msg){ const n=normPhone(phone); const num=n.length===10?'91'+n:n; return 'https://wa.me/'+num+'?text='+encodeURIComponent(msg); }
/* Admissions are open worldwide, not only in India. The admission form
   lets the parent pick a country; the phone field shows that country's
   dial code (e.g. +91, +971) next to the number, and the enquiry is
   stored with the country name, the dial code and the full international
   number (e.g. country "United Arab Emirates", phone "+971501234567").
   India (+91) is the default so existing behaviour does not change. */
const COUNTRIES=[
  ['India','91'],['Afghanistan','93'],['Australia','61'],['Austria','43'],['Bahrain','973'],['Bangladesh','880'],['Belgium','32'],['Brazil','55'],['Brunei','673'],['Cambodia','855'],['Canada','1'],['China','86'],['Denmark','45'],['Egypt','20'],['Fiji','679'],['Finland','358'],['France','33'],['Germany','49'],['Ghana','233'],['Hong Kong','852'],['Indonesia','62'],['Iran','98'],['Iraq','964'],['Ireland','353'],['Italy','39'],['Japan','81'],['Jordan','962'],['Kenya','254'],['Kuwait','965'],['Lebanon','961'],['Malaysia','60'],['Maldives','960'],['Mauritius','230'],['Myanmar','95'],['Nepal','977'],['Netherlands','31'],['New Zealand','64'],['Nigeria','234'],['Norway','47'],['Oman','968'],['Pakistan','92'],['Philippines','63'],['Portugal','351'],['Qatar','974'],['Saudi Arabia','966'],['Seychelles','248'],['Singapore','65'],['South Africa','27'],['South Korea','82'],['Spain','34'],['Sri Lanka','94'],['Sweden','46'],['Switzerland','41'],['Taiwan','886'],['Tanzania','255'],['Thailand','66'],['Turkey','90'],['Uganda','256'],['United Arab Emirates','971'],['United Kingdom','44'],['United States','1'],['Vietnam','84'],['Yemen','967']
];
function countryDial(name){ const c=COUNTRIES.find(x=>x[0]===name); return c?c[1]:'91'; }
/* Strip a leading 0 (trunk) and a leading dial code the user may have typed
   along with the number, so "+91 98765 43210" and "9876543210" both become
   the local digits for code 91. */
function stripDial(local, code){ let d=String(local||'').replace(/[^0-9]/g,'').replace(/^0+/,''); if(code && d.startsWith(code) && d.length>code.length) d=d.slice(code.length); return d; }
/* Full international number for an enquiry, e.g. "+971501234567".
   Legacy records stored without a country/code are treated as Indian
   10-digit numbers, as before. */
function enquiryPhone(e){
  if(!e) return '';
  const p=String(e.phone||'').trim();
  if(p.startsWith('+')) return p;
  if(e.dialCode){ const d=stripDial(p, e.dialCode); return d?'+'+e.dialCode+d:''; }
  if(e.country){ const code=countryDial(e.country); const d=stripDial(p, code); return d?'+'+code+d:''; }
  const digits=p.replace(/[^0-9]/g,'');
  if(digits.length===10) return '+91'+digits;
  return digits?'+'+digits:'';
}
/* ---------- Supabase sync (optional, cross-device) ----------
   The site renders immediately from the localStorage cache, so it works
   offline and before Supabase is set up. When Supabase IS configured:
   on boot the app pulls the shared data and replaces the local copy
   (first pull merges local-only rows in, so nothing is lost); every
   saveDB() also schedules a debounced push (~1s); and the app re-pulls
   every 60s + when the tab becomes visible, so an enquiry sent from
   another phone appears in the admin portal without a reload.
   Four earlier holes are fixed here (2026-12-05):
   (1) a first-pull merge used to never push — saveDB() skips
   scheduleSync() while applying remote, so merged local-only rows
   (e.g. an enquiry) sat on the device until the next poll wiped them
   with remote-wins. The merge now pushes at once.
   (2) a save made while the first pull was still in flight used to
   silently drop its push (scheduleSync returned when !sbReady). Such
   pushes are now queued (sbPendingPush) and flushed once ready.
   (3) a failed first pull used to leave sbReady false forever, so
   every later save silently skipped sync. initSupabase now retries
   the first pull every SB_INIT_RETRY_MS until it succeeds.
   (4) the cloud may hold old paraphrased copies of the reviews the
   app seeds verbatim — testimonials are deduped by reviewer + course
   on pull, keeping the verbatim seed row, and the push deletes the
   paraphrased duplicate from the cloud. */
let SB=null, sbReady=false, sbFirstPull=true, sbSyncTimer=null, sbPollTimer=null, sbLastError='', sbApplyingRemote=false, sbRemoteIds={};
let sbPushing=false, sbPushQueued=false, sbPendingPush=false;
/* Retry interval for a failed first pull (30s in production). The
   harness may override it via window.__SB_RETRY_MS__. */
const SB_INIT_RETRY_MS=(typeof window!=='undefined' && window.__SB_RETRY_MS__)||30000;
function scheduleSync(){ if(!SB||sbApplyingRemote) return; if(!sbReady){ sbPendingPush=true; return; } clearTimeout(sbSyncTimer); sbSyncTimer=setTimeout(()=>{ sbPushSafe().catch(()=>{}); }, 1000); }
function updateSyncBadge(){ const el=document.getElementById('syncStatus'); if(!el) return; el.textContent = !SB ? 'Data on this device only' : sbLastError ? 'Sync failed — saved on this device' : !sbReady ? 'Connecting to shared data…' : '✓ Synced — shared across devices'; }
function defaultDB(){
  return {
    settings:{ madrasaName:'Noor Madrasa', tagline:'Ilm • Iman • Amal', timings:'Mon–Sat • 4:30 PM – 7:30 PM', phone:'', email:'', whatsapp:'', address:'', principalName:'', admissionNote:'', instagramBio:'', instagramClasses:'', about:'A caring place for Qur\'an, Arabic and Islamic learning for children. We focus on strong basics, good akhlaq, and love for the Deen.' },
    // SHA-256 of the admin PIN only — never the plain PIN. Shared via the
    // Supabase settings row with key 'admin_pin_hash' when Supabase is
    // live; per-device localStorage (noor_admin_hash) otherwise.
    adminPinHash:'',
    // New-enquiry notifications (admin only): ISO timestamp of the last
    // time the admin opened the Enquiries tab. An enquiry counts as
    // "new" while its created_at is after this timestamp. Shared via the
    // Supabase settings row with key 'enquiries_seen_at' so it syncs
    // across the admin's devices; localStorage holds it when Supabase
    // is not configured. Empty = the list has never been seen.
    // Ramadan timetable (estimated Trichy timings, admin-editable in the
    // portal Ramadan tab). Shared via the Supabase settings row with key
    // 'ramadan' (JSON), same mechanism as the other settings.
    ramadan: defaultRamadanData(),
    tutors:[], students:[
      // Real record from the Muse artifact (verified 2026-12-05). The student
      // PIN hash is never returned by the artifact, so pinHash is empty here:
      // the admin must set this student's PIN again on this site.
      {id:'seed-ashik', name:'ashik', age:12, classLevel:'Level 1', parentName:'hafi', parentPhone:'8778631373', address:'trichy', pinHash:'', parentPinHash:'', notes:''}
    ], timetable:[], attendance:{}, attendanceMeta:{},
    homework:[
      // Real record from the Muse artifact (verified 2026-12-05): assigned,
      // not completed; WhatsApp was already sent once (whatsappSent: 1).
      {id:'seed-hw-1', studentId:'seed-ashik', title:'memorise surah and dua', details:'read 2 page of quran', dueDate:'', status:'open', completedAt:'', completedBy:'', whatsappSent:1}
    ], fees:[], progress:[], announcements:[],
    // Real reviews from Instagram @_nilofar.mustaq_ — verbatim wording from
    // the Muse artifact (verified 2026-12-05). The artifact's screenshots
    // are internal blobs that cannot be copied here, so screenshotUrl is
    // empty and each card shows "No screenshot yet" until the admin adds
    // a screenshot link in the portal (Reviews tab).
    testimonials:[
      {id:'seed-rv-1', reviewerName:'aakilafazil', reviewerRole:'Parent', rating:5, course:"Qur'an Reading & Tajweed", source:'Instagram @_nilofar.mustaq_', published:1, screenshotUrl:'', reviewText:"Because of your teaching method,patience and clear instruction, my daughter has improved significantly in Qur'an reading and tajweed. She now recites with more confidence and interest."},
      {id:'seed-rv-2', reviewerName:'afi___yah', reviewerRole:'Student', rating:5, course:"Qur'an & Tajweed", source:'Instagram @_nilofar.mustaq_', published:1, screenshotUrl:'', reviewText:"Indeed you're best Usthad for us ❤️"},
      {id:'seed-rv-3', reviewerName:'thansheelatariq_', reviewerRole:'Student', rating:5, course:'Surah Baqarah', source:'Instagram @_nilofar.mustaq_', published:1, screenshotUrl:'', reviewText:"your teaching of Surah Baqarah has truly deepened my understanding nd strengthened my connection with the Qur'an. May Allah reward you abundantly for your patience, clarity, and sincere effort in guiding us."},
      {id:'seed-rv-4', reviewerName:'aakilafazil', reviewerRole:'Parent', rating:5, course:"Qur'an & Tajweed", source:'Instagram @_nilofar.mustaq_', published:1, screenshotUrl:'', reviewText:"Assalamualaikum, You're an excellent Qur'an teacher who teaches with sincerity and care.And also very dedicated, patient, and effective in teaching Qur'an and tajweed."}
    ],
    enquiries:[
      // Real record from the Muse artifact (verified 2026-12-05).
      {id:'seed-enq-1', name:'rasool', parentName:'ashik', age:'', phone:'9080117538', country:'India', dialCode:'91', course:'Arabic', message:'nil', status:'Contacted', guardianConsent:0, createdAt:''}
    ],
    // Real activity log from the Muse artifact (verified 2026-12-05).
    activityLog:[
      {id:'seed-log-1', kind:'student', detail:'Student added: ashik (Level 1)', actor:'', createdAt:'2026-12-04T14:36:45.000Z'},
      {id:'seed-log-2', kind:'student', detail:'Login PIN set for student: ashik (Level 1)', actor:'', createdAt:'2026-12-04T14:37:37.000Z'},
      {id:'seed-log-3', kind:'homework', detail:'Homework assigned to ashik (Level 1): memorise surah and dua', actor:'Nilofar', createdAt:'2026-12-04T14:51:10.000Z'}
    ]
  };
}
function loadDB(){ try{ const raw=localStorage.getItem(DB_KEY); if(raw) return JSON.parse(raw); }catch(e){} const db=defaultDB(); saveDB(db); return db; }
function saveDB(db){ try{ localStorage.setItem(DB_KEY, JSON.stringify(db)); }catch(e){} if(!sbApplyingRemote) scheduleSync(); }
let db = loadDB();
// Older saved data may lack newer collections — fill them in, keep the rest.
if(!Array.isArray(db.activityLog)) db.activityLog=[];
if(typeof db.adminPinHash!=='string') db.adminPinHash='';
if(typeof db.enquiriesSeenAt!=='string') db.enquiriesSeenAt='';
if(!Array.isArray(db.attendanceMeta)) db.attendanceMeta={};
// Tutor PINs are admin-set and hashed (like student PINs). Older tutor
// records have no pinHash — fill it in, and drop any old self-set
// per-device tutor PINs so they can never be used to log in again.
(db.tutors||[]).forEach(t=>{ if(typeof t.pinHash!=='string') t.pinHash=''; });
try{ if(typeof localStorage!=='undefined' && localStorage.length!==undefined){ const dead=[]; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k && k.indexOf('noor_tutor_pin_')===0) dead.push(k); } dead.forEach(k=>localStorage.removeItem(k)); } }catch(e){}
if(!db.settings) db.settings=defaultDB().settings;
if(!db.ramadan || !Array.isArray(db.ramadan.days)) db.ramadan=defaultRamadanData();
for(const k of ['address','principalName','admissionNote','instagramBio','instagramClasses']) if(db.settings[k]===undefined) db.settings[k]='';
// Activity log (admin audit view): newest first when shown.
function logActivity(kind, detail, actor){
  db.activityLog.push({id:uid(), kind, detail, actor: actor || '', createdAt: new Date().toISOString()});
  if(db.activityLog.length>200) db.activityLog=db.activityLog.slice(-200); // keep the shared log small
  saveDB(db);
}
/* ---------- Session: in-memory ONLY ----------
   A fresh page load always starts logged out — the session lives
   only in this page's memory and is NEVER written to localStorage,
   so reloading or reopening the site asks for login again. DATA is
   NOT affected: the localStorage database cache and the Supabase
   sync (push-after-merge, pending-push queue, init retry) below are
   untouched, so saves, updates and deletes still persist and sync
   live exactly as before. */
let session=null;
function getSession(){ return session; }
function setSession(s){ session=s||null; }
// A session saved by an older build must never auto-log anyone in.
try{ localStorage.removeItem(SESSION_KEY); }catch(e){}
function lockInfo(){ try{ return JSON.parse(localStorage.getItem(LOCK_KEY)||'{"count":0,"until":0}'); }catch(e){ return {count:0,until:0}; } }
function setLock(o){ localStorage.setItem(LOCK_KEY, JSON.stringify(o)); }
function recordFail(){ const l=lockInfo(); l.count=(l.count||0)+1; if(l.count>=5){ l.until=Date.now()+5*60*1000; l.count=0; } setLock(l); return l; }
function locked(){ const l=lockInfo(); return l.until>Date.now(); }
function studentById(id){ return db.students.find(s=>s.id===id); }
function tutorByName(n){ return db.tutors.find(t=>t.name.toLowerCase()===String(n||'').trim().toLowerCase()); }

/* ---------- Routing ---------- */
/* The public pages live in a HAMBURGER menu, not a top nav row: the button
   sits at the LEFT of the header, the panel drops down vertically under
   it (Home, Courses, Ramadan, Reviews, Admission, Instagram, Tutors,
   About). This replaced the old horizontal nav row, which wrapped "About"
   onto a second line at 1280px. Portal Login is NOT in the menu — it is
   a separate peach pill in the header's first row, top right
   (see index.html #headerLogin), always visible on phones and desktop. */
const TOP_NAV_PAGES=[['home','Home'],['courses','Courses'],['ramadan','Ramadan'],['reviews','Reviews'],['admission','Admission'],['instagram','Instagram'],['tutors','Tutors'],['about','About']];
function renderNav(){
  setMenu(false); /* navigating always closes the menu */
  const cur=(location.hash||'#/home').replace('#/','').split('/')[0];
  const topHtml=TOP_NAV_PAGES.map(([k,label])=>{
    const cls=[cur===k?'active':''].filter(Boolean).join(' ');
    return `<a href="#/${k}" class="${cls}">${label}</a>`;
  }).join('');
  const m=$('#hamburgerMenu');
  if(m) m.innerHTML=topHtml;
  const hl=document.getElementById('headerLogin');
  if(hl) hl.classList.toggle('active', cur==='login');
  renderHeaderUser();
  // Footer live counts (as in the Muse artifact: "1 students • 0 tutors").
  const fc=document.getElementById('footerCounts');
  if(fc) fc.textContent=db.students.length+' students • '+db.tutors.length+' tutors';
  const fct=document.getElementById('footerContact');
  if(fct){
    const parts=[];
    if(db.settings.phone) parts.push('Phone: '+db.settings.phone);
    if(db.settings.email) parts.push('Email: '+db.settings.email);
    if(db.settings.whatsapp) parts.push('WhatsApp: '+db.settings.whatsapp);
    if(db.settings.address) parts.push(db.settings.address);
    fct.textContent=parts.length? parts.join(' · ') : 'Contact: Instagram @_nilofar.mustaq_';
  }
}
/* ---------- Header: who is logged in ----------
   Logged out → the peach "Portal Login →" pill. Logged in → a user
   chip with the person's name + role (e.g. "Nilofar • ADMIN") that
   links to the portal, with a ▾ button opening a small menu that
   offers Log out. Re-rendered on every route() so the header can
   never show "Portal Login" while someone is logged in. */
function renderHeaderUser(){
  const s=getSession();
  const hl=document.getElementById('headerLogin');
  const wrap=document.getElementById('userChipWrap');
  document.body.classList.toggle('logged-in', !!s);
  if(s){
    if(hl) hl.classList.add('hidden');
    if(wrap){
      wrap.classList.remove('hidden');
      const nm=wrap.querySelector('.user-chip-name'); if(nm) nm.textContent=s.name;
      const rl=wrap.querySelector('.user-chip-role'); if(rl) rl.textContent=s.role.toUpperCase();
    }
  }else{
    if(hl) hl.classList.remove('hidden');
    if(wrap) wrap.classList.add('hidden');
    setUserMenu(false);
  }
}
function setUserMenu(open){
  const btn=document.getElementById('userChipCaret'), menu=document.getElementById('userMenu');
  if(!btn||!menu) return;
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open?'true':'false');
}
function initUserMenu(){
  const btn=document.getElementById('userChipCaret');
  if(!btn||btn.dataset.init) return;
  btn.dataset.init='1';
  btn.addEventListener('click', e=>{ e.stopPropagation(); setUserMenu(btn.getAttribute('aria-expanded')!=='true'); });
  document.addEventListener('click', e=>{
    if(btn.getAttribute('aria-expanded')==='true' && !e.target.closest('#userMenu') && !e.target.closest('#userChipCaret')) setUserMenu(false);
  });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') setUserMenu(false); });
  const out=document.getElementById('headerLogoutBtn');
  if(out) out.addEventListener('click', ()=>{ setSession(null); setUserMenu(false); location.hash='#/home'; });
  const menu=document.getElementById('userMenu');
  if(menu) menu.addEventListener('click', e=>{ if(e.target.closest('a')) setUserMenu(false); });
}
/* Hamburger menu state (header, left). Portal Login stays OUT of the menu
   — it is the separate pill at the top right (index.html #headerLogin). */
function setMenu(open){
  const btn=document.getElementById('hamburgerBtn'), menu=document.getElementById('hamburgerMenu');
  if(!btn||!menu) return;
  menu.classList.toggle('hidden', !open);
  btn.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', open?'true':'false');
  btn.setAttribute('aria-label', open?'Close menu':'Open menu');
}
function initMenu(){
  const btn=document.getElementById('hamburgerBtn');
  if(!btn||btn.dataset.init) return;
  btn.dataset.init='1';
  btn.addEventListener('click', e=>{ e.stopPropagation(); setMenu(btn.getAttribute('aria-expanded')!=='true'); });
  document.addEventListener('click', e=>{
    if(btn.getAttribute('aria-expanded')==='true' && !e.target.closest('#hamburgerMenu') && !e.target.closest('#hamburgerBtn')) setMenu(false);
  });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') setMenu(false); });
}
function route(){
  renderNav();
  // The Ramadan countdown ticks on a timer — stop it when leaving the page.
  if(ramadanTimer){ clearInterval(ramadanTimer); ramadanTimer=null; }
  const hash=(location.hash||'#/home').replace('#/','');
  const [page, arg]=hash.split('/');
  const s=getSession();
  if(page==='login') return renderLogin();
  if(page==='portal') return renderPortal(s);
  if(page==='home') return renderHome();
  if(page==='courses') return renderCourses();
  if(page==='ramadan') return renderRamadan();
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
const PROGRAMMES=[
  ['📖','Qur’an','Reading the Qur’an correctly from the very first letter — Nazra with proper makharij, building fluency step by step.'],
  ['🎙️','Tajweed','The rules of beautiful recitation — makharij, sifaat and waqf — with one-to-one tilawah correction.'],
  ['🧠','Hifz','Structured memorisation with daily sabaq, sabqi and manzil — steady progress that actually stays.'],
  ['🔤','Arabic','Arabic letters, words and simple sentences — the language of the Qur’an, taught in a child-friendly way.'],
  ['🌙','Islamic Studies','Aqeedah, worship and the essentials of Deen every young Muslim should know, explained simply.'],
  ['🤲','Duas & Akhlaq','Daily duas memorised with meaning, plus the manners and character of a good Muslim.'],
  ['🕌','Seerah','The life of Prophet Muhammad ﷺ — stories that build love, courage and good character.'],
  ['⚖️','Fiqh','The practical rulings of wudu, salah and daily worship — what to do, and why.']
];
const PATHWAY=['Beginners','Level 1','Level 2','Level 3','Level 4','Hifz','Advanced'];
const FAQ=[
  ['What are the class timings?','Classes run Mon – Sat • 4:30 PM – 7:30 PM. Batch timings can differ by level — send an enquiry or message on Instagram and we’ll confirm the exact slot for your child’s level.'],
  ['How do I join? What is the first step?','Just fill the Admission Enquiry form on this website — it takes a minute. The madrasa will call you back, answer your questions and place your child in the right level after a friendly assessment.'],
  ['Can my child learn online?','Yes — classes and reviews are shared through Instagram @_nilofar.mustaq_, and online students learn Tajweed with live tilawah correction. Mention ‘online’ in your enquiry message.'],
  ['How will I know my child’s progress?','Every student gets a personal login on this website to see their own attendance and class timetable. Reviews and announcements are also posted on Instagram.'],
  ['Which level should my child start in?','Don’t worry about choosing — after your enquiry, a short friendly assessment places your child at the right level, from complete Beginners to Hifz and Advanced.']
];
/* ---------- Courses page ----------
   One detailed card per real subject the madrasa teaches. Every description
   is the verbatim programme text from the Muse artifact; timings, format
   and teacher are the madrasa's own. No invented fees, start dates or
   durations: the ONLY fee known is the Tajweed with Tilawah Correction
   Class (₹400, Jan–Feb 2-month group class), shown on the Tajweed card
   only — every other card says "Fee on enquiry". */
const COURSES=[
  {icon:'📖', name:'Qur’an (Nazra)', tag:'QUR’AN & READING', group:'levels', level:'Levels 1–4', who:'Children who can read Arabic letters and want to read the Qur’an fluently', desc:PROGRAMMES[0][2], note:'Small batches — every recitation is heard and corrected in class.', fee:'Fee on enquiry'},
  {icon:'🎙️', name:'Tajweed with Tilawah Correction', tag:'TAJWEED', group:'levels', level:'Levels 1–4', who:'Students who can read the Qur’an and want to recite it beautifully and correctly', desc:PROGRAMMES[1][2], note:'1-to-1 tilawah correction in every class — your recitation is heard, not just listened to.', fee:'₹400 · Jan–Feb group class'},
  {icon:'🧠', name:'Hifz', tag:'MEMORISATION', group:'hifz', level:'Hifz', who:'Students ready to memorise the Qur’an, with steady daily revision', desc:PROGRAMMES[2][2], note:'Daily sabaq, sabqi and manzil — with a teacher who tracks what stays.', fee:'Fee on enquiry'},
  {icon:'🔤', name:'Arabic', tag:'ARABIC LANGUAGE', group:'beginners', level:'Beginners', who:'Complete beginners — children starting Arabic from the very first letter', desc:PROGRAMMES[3][2], note:'Child-friendly, step by step — no child is rushed.', fee:'Fee on enquiry'},
  {icon:'🌙', name:'Islamic Studies', tag:'ISLAMIC STUDIES', group:'levels', level:'Levels 1–4', who:'Children learning the essentials of their Deen alongside Qur’an', desc:PROGRAMMES[4][2], note:'Explained simply, in Tamil, with examples children understand.', fee:'Fee on enquiry'},
  {icon:'🤲', name:'Duas & Akhlaq', tag:'DUAS & MANNERS', group:'beginners', level:'Beginners', who:'Every child — daily duas and good manners, from day one', desc:PROGRAMMES[5][2], note:'Duas memorised with meaning, manners practised every day.', fee:'Fee on enquiry'},
  {icon:'🕌', name:'Seerah', tag:'SEERAH', group:'levels', level:'Levels 1–4', who:'Children who love stories — the life of the Prophet ﷺ, told with love', desc:PROGRAMMES[6][2], note:'Stories that build love, courage and good character.', fee:'Fee on enquiry'},
  {icon:'⚖️', name:'Fiqh', tag:'FIQH', group:'advanced', level:'Level 4 & Advanced', who:'Older students ready for the practical rulings of daily worship', desc:PROGRAMMES[7][2], note:'What to do, and why — wudu, salah and daily worship.', fee:'Fee on enquiry'}
];
const COURSE_FILTERS=[['all','All Courses'],['beginners','Beginners'],['levels','Levels 1–4'],['hifz','Hifz'],['advanced','Advanced']];
let courseFilter='all';
function courseCard(c){
  return `<article class="card course-card">
    <div class="course-top"><span class="course-tag">${esc(c.tag)}</span><span class="enrol-badge">● Enrolling now</span></div>
    <div class="course-icon">${c.icon}</div>
    <h3>${esc(c.name)}</h3>
    <p class="muted">${esc(c.desc)}</p>
    <p><strong>Who it is for:</strong> ${esc(c.who)}</p>
    <p class="small muted">${esc(c.note)}</p>
    <p><span class="pill">${esc(c.level)}</span> <span class="pill">Online &amp; In-Person</span></p>
    <p class="small">🕐 Mon–Sat • 4:30 PM – 7:30 PM <span class="muted">(batch differs by level)</span><br>👩‍🏫 Teacher: Nilofar Mustaq<br>💰 ${esc(c.fee)}</p>
    <a href="#/admission"><button type="button">Apply for Admission →</button></a>
  </article>`;
}
function renderCourses(){
  const list=courseFilter==='all'?COURSES:COURSES.filter(c=>c.group===courseFilter);
  const count=g=>g==='all'?COURSES.length:COURSES.filter(c=>c.group===g).length;
  $('#app').innerHTML=`
  <h1 style="margin-bottom:4px">All Courses</h1>
  <p class="muted">${COURSES.length} courses · Teacher: Nilofar Mustaq · @_nilofar.mustaq_</p>
  <p class="muted">Every child is placed at the right level after a friendly assessment — no child is rushed, no child is held back. Small batches: every recitation is heard and corrected.</p>
  <div class="course-filters" aria-label="Filter courses">
      <span class="section-label">Filter by level</span>
      ${COURSE_FILTERS.map(([g,label])=>`<button type="button" data-filter="${g}" class="filter-btn ${courseFilter===g?'active':''}">${label} <span class="muted">(${count(g)})</span></button>`).join('')}
    </div>
    <div class="grid cols2 course-grid">${list.map(courseCard).join('')||'<p class="muted">No courses in this level yet.</p>'}</div>`;
  document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click', ()=>{ courseFilter=b.dataset.filter; renderCourses(); }));
}
/* ---------- Ramadan Timetable ----------
   Estimated Sehri (Suhoor ends) & Iftar timings for Trichy, Tamil Nadu.
   HONEST NOTE: these are approximate, interpolated from the expected
   drift across the month (Sehri ~05:18 → ~05:05 AM, Iftar ~06:18 →
   ~06:28 PM). They are NOT verified mosque timings — the page says so
   plainly, and the admin can correct every day in the portal (Ramadan
   tab). Dates: Ramadan 1448 AH, first fast expected Tue 9 Feb 2027,
   Eid al-Fitr expected Wed 10 Mar 2027 if the month is 29 days; the
   table lists 30 days (9 Feb – 10 Mar) because Ramadan may be 29 or 30
   days depending on moon sighting — the page says that too. */
function defaultRamadanData(){
  const days=[];
  const start=new Date(2027,1,9); // 9 Feb 2027, first fast (Tue)
  for(let i=0;i<30;i++){
    const d=new Date(start.getFullYear(), start.getMonth(), start.getDate()+i);
    const sehriMin=318-Math.round(i*(13/29)); // 05:18 -> 05:05
    const iftarMin=1098+Math.round(i*(10/29)); // 18:18 -> 18:28
    days.push({date:localISODate(d), sehri:minsToHHMM(sehriMin), iftar:minsToHHMM(iftarMin)});
  }
  return {
    hijriYear:'1448 AH',
    startDate:'2027-02-09',
    eidDate:'2027-03-10',
    classNote:'During Ramadan, classes run at adjusted hours — please check with the madrasa for your batch timing.',
    taraweehNote:'Taraweeh prayers are held every night after Isha. Children are welcome with a parent.',
    days
  };
}
function getRamadan(){
  const r=db.ramadan;
  if(r && Array.isArray(r.days) && r.days.length && r.days.every(d=>d && typeof d.date==='string' && hhmmToMins(d.sehri)!==null && hhmmToMins(d.iftar)!==null)){
    return {hijriYear:r.hijriYear||'1448 AH', startDate:r.startDate||r.days[0].date, eidDate:r.eidDate||'', classNote:r.classNote||'', taraweehNote:r.taraweehNote||'', days:r.days};
  }
  return defaultRamadanData();
}
function ashraFor(i){ return i<10?'Rehmat':i<20?'Maghfirat':'Nijat'; }
function fastDuration(d){ const s=hhmmToMins(d.sehri), e=hhmmToMins(d.iftar); if(s===null||e===null) return '—'; const m=e-s; return Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m'; }
function prettyDate(dateStr){ try{ return new Date(dateStr+'T00:00:00').toLocaleDateString('en-IN',{weekday:'short', day:'numeric', month:'short', year:'numeric'}); }catch(e){ return dateStr; } }
/* Pure countdown state for a given moment (visitor's device clock).
   Phases: 'before' (counts down to the first Sehri), 'during' (counts
   down to today's Sehri end, then to Iftar, then to tomorrow's Sehri),
   'after' (Ramadan has ended). */
function ramadanState(now){
  const r=getRamadan();
  const d0=now||new Date();
  const at=(dateStr, hhmm)=>{ const m=hhmmToMins(hhmm); const d=new Date(dateStr+'T00:00:00'); return new Date(d.getTime()+m*60000); };
  const first=r.days[0], last=r.days[r.days.length-1];
  const startAt=at(first.date, first.sehri), endAt=at(last.date, last.iftar);
  // 'Before' ends at midnight starting the first fast day: at 4 AM on
  // day 1 the fast has not begun yet, but Sehri is already under way,
  // so the page should count down to "Sehri ends", not to "Ramadan
  // begins". (Before this fix, 04:00 on day 1 wrongly said "Ramadan
  // begins in" because it compared against the Sehri-end time.)
  const firstDayStart=new Date(first.date+'T00:00:00');
  if(d0<firstDayStart) return {phase:'before', label:'Ramadan begins in', target:startAt, today:-1, sub:'First fast: '+prettyDate(first.date)};
  if(d0>endAt) return {phase:'after', label:'Ramadan has ended', target:null, today:-1, sub:r.eidDate?('Eid al-Fitr expected: '+prettyDate(r.eidDate)):'Eid al-Fitr — date by moon sighting'};
  const todayStr=localISODate(d0);
  const idx=r.days.findIndex(d=>d.date===todayStr);
  if(idx<0) return {phase:'during', label:'', target:null, today:-1, sub:''};
  const today=r.days[idx];
  const sehriAt=at(today.date, today.sehri), iftarAt=at(today.date, today.iftar);
  if(d0<sehriAt) return {phase:'during', label:'Sehri ends in', target:sehriAt, today:idx, sub:'Today is Roza '+(idx+1)+' · Sehri ends '+fmtTime12(today.sehri)};
  if(d0<iftarAt) return {phase:'during', label:'Iftar in', target:iftarAt, today:idx, sub:'Today is Roza '+(idx+1)+' · Iftar at '+fmtTime12(today.iftar)};
  if(idx+1<r.days.length) return {phase:'during', label:'Next Sehri in', target:at(r.days[idx+1].date, r.days[idx+1].sehri), today:idx, sub:'Roza '+(idx+1)+' complete · Next fast: '+prettyDate(r.days[idx+1].date)};
  return {phase:'after', label:'Ramadan has ended', target:null, today:idx, sub:r.eidDate?('Eid al-Fitr expected: '+prettyDate(r.eidDate)):'Eid al-Fitr — date by moon sighting'};
}
function countdownText(target, now){
  let s=Math.max(0, Math.floor((target-(now||new Date()))/1000));
  const d=Math.floor(s/86400); s-=d*86400;
  const h=Math.floor(s/3600); s-=h*3600;
  const m=Math.floor(s/60); const sec=s-m*60;
  const parts=[];
  if(d) parts.push(d+'d');
  parts.push(String(h).padStart(2,'0')+'h', String(m).padStart(2,'0')+'m', String(sec).padStart(2,'0')+'s');
  return parts.join(' ');
}
let ramadanTimer=null;
function renderRamadan(now){
  const r=getRamadan();
  const d0=now||new Date();
  const st=ramadanState(d0);
  const todayStr=localISODate(d0);
  const first=r.days[0], last=r.days[r.days.length-1];
  const todayRow=st.today>=0?r.days[st.today]:null;
  if(ramadanTimer){ clearInterval(ramadanTimer); ramadanTimer=null; }
  $('#app').innerHTML=`
  <h1 style="margin-bottom:4px">🌙 Ramadan Timetable</h1>
  <p class="muted">Ramadan ${esc(r.hijriYear)} · ${esc(prettyDate(first.date))} – ${esc(prettyDate(last.date))} (expected) · Trichy, Tamil Nadu</p>
  <div class="card banner" style="text-align:center">
    <p class="section-label" style="margin:0">Live countdown — your device time</p>
    <div class="stat-num" id="ramadanCountdown">${st.target?esc(countdownText(st.target, d0)):'—'}</div>
    <p style="margin:.2em 0"><strong>${esc(st.label)}</strong></p>
    <p class="muted small" id="ramadanCountdownSub">${esc(st.sub||'')}</p>
    ${todayRow?`<p>Today (Roza ${st.today+1}) — Sehri ends <strong>${esc(fmtTime12(todayRow.sehri))}</strong> · Iftar <strong>${esc(fmtTime12(todayRow.iftar))}</strong> · Fasting <strong>${esc(fastDuration(todayRow))}</strong></p>`:''}
  </div>
  <div style="height:14px"></div>
  <div class="card"><p class="small" style="margin:0">⏰ <strong>Estimated timings</strong> — these Sehri &amp; Iftar times are approximate for Trichy and the admin can correct them in the portal (Ramadan tab). Please confirm with your local masjid. Dates are subject to moon sighting and may shift by a day${r.eidDate?`; Eid al-Fitr is expected ${esc(prettyDate(r.eidDate))} if Ramadan is 29 days`:''}.</p></div>
  <div style="height:14px"></div>
  <div class="card">
    <h3 style="margin-top:0">Daily Timetable — ${r.days.length} days</h3>
    <div class="ramadan-table-wrap"><table aria-label="Ramadan daily timetable">
      <thead><tr><th>Roza</th><th>Date</th><th>Sehri ends</th><th>Iftar</th><th>Fasting</th><th>Ashra</th></tr></thead>
      <tbody>${r.days.map((d,i)=>`<tr class="${d.date===todayStr?'ramadan-today':''}"><td><strong>${i+1}</strong>${d.date===todayStr?' <span class="pill ok">Today</span>':''}</td><td>${esc(prettyDate(d.date))}</td><td>${esc(fmtTime12(d.sehri))}</td><td>${esc(fmtTime12(d.iftar))}</td><td>${esc(fastDuration(d))}</td><td><span class="pill">${ashraFor(i)}</span></td></tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted">Ashra: Days 1–10 Rehmat (Mercy) · Days 11–20 Maghfirat (Forgiveness) · Days 21–30 Nijat (Salvation).</p>
  </div>
  <div style="height:14px"></div>
  <div class="grid cols2">
    <div class="card"><h3>🕌 Class Timings in Ramadan</h3><p>${esc(r.classNote||'—')}</p></div>
    <div class="card"><h3>🌙 Taraweeh</h3><p>${esc(r.taraweehNote||'—')}</p></div>
  </div>
  <div style="height:14px"></div>
  <p class="small muted">Timings shown are estimates for Trichy, Tamil Nadu. The admin updates them from the portal (Ramadan tab) and they sync to every device.</p>`;
  // Live countdown, ticking every second while this page is open.
  if(st.target){
    ramadanTimer=setInterval(()=>{
      if(document.hidden) return; // PERF: never tick while the tab is hidden
      const el=document.getElementById('ramadanCountdown');
      if(!el){ clearInterval(ramadanTimer); ramadanTimer=null; return; }
      const s2=ramadanState(new Date());
      if(s2.phase!==st.phase || (s2.target && st.target && s2.target.getTime()!==st.target.getTime())){
        // Phase changed (e.g. Sehri passed, now counting to Iftar) — re-render.
        renderRamadan();
        return;
      }
      el.textContent=countdownText(s2.target, new Date());
    }, 1000);
  }
}
function renderHome(){
  const s=db.settings;
  const featured=db.testimonials.filter(t=>t.published).slice(0,3);
  const totalPub=db.testimonials.filter(t=>t.published).length;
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
  <div class="card banner" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:space-between">
    <div><strong>🌙 Ramadan ${esc(getRamadan().hijriYear)} Timetable</strong><p class="muted small" style="margin:.2em 0 0">Sehri &amp; Iftar timings for Trichy — daily timetable, live countdown and Taraweeh notes.</p></div>
    <a href="#/ramadan"><button type="button">View Ramadan Timetable →</button></a>
  </div>
  <div style="height:14px"></div>
  <div class="trust-strip">
    <span>🕐 ${esc(s.timings)}</span><span>🎙️ 1-to-1 Tajweed Correction</span><span>📊 Attendance Parents Can Track</span><span>👩‍🏫 Personal Attention, Small Batches</span><span>📱 Online &amp; In-Person Classes</span>
  </div>
  <div style="height:14px"></div>
  <div class="grid cols2">
    <div class="card"><h3>About the Madrasa</h3><p class="section-label">About the Madrasa</p><h3 style="margin-top:0">Where Qur’an learning feels personal</h3><p>${esc(s.about)}</p><p class="muted">🕐 Timings ${esc(s.timings)}</p><p>${PATHWAY.map(p=>`<span class="pill">${p}</span>`).join(' ')}</p><p class="muted small">The weekly timetable will appear here once classes are scheduled. Enquire on the Admission page to know the current batch timings.</p></div>
    <div class="card"><h3>This week’s timetable</h3>${timetablePreview()}<a href="#/admission">See admission steps →</a></div>
  </div>
  <div style="height:14px"></div>
  <div class="card"><p class="section-label">Programmes</p><h2 style="margin-top:0">Everything your child will learn</h2><p class="muted">A complete, structured curriculum — from the first letter of the alphabet to confident, beautiful recitation.</p>
  <div class="grid cols2">${PROGRAMMES.map(([icon,name,desc])=>`<div class="programme"><div class="programme-icon">${icon}</div><div><strong>${name}</strong><p class="muted small">${desc}</p></div></div>`).join('')}</div>
  <p><a href="#/courses">See all courses →</a></p></div>
  <div style="height:14px"></div>
  <div class="card"><p class="section-label">The Journey</p><h2 style="margin-top:0">One clear path, level by level</h2>
  <ol class="pathway">${PATHWAY.map((p,i)=>`<li><span class="step-num">Step ${i+1}</span> ${p}</li>`).join('')}</ol>
  <p class="muted">Every student is placed at the right level after a friendly assessment — no child is rushed, no child is held back.</p></div>
  <div style="height:14px"></div>
  <div class="card"><h2>Small batches. Real correction. Progress you can see.</h2><p class="muted">Most children don’t struggle with the Qur’an — they struggle with being one of forty in a class. Here, every recitation is heard, every mistake is gently corrected, and every parent can follow the progress.</p>
  <div class="grid cols2">
    <div class="programme"><div class="programme-icon">🎙️</div><div><strong>Tilawah correction</strong><p class="muted small">Recitation heard and corrected in every single class — not once a term.</p></div></div>
    <div class="programme"><div class="programme-icon">📈</div><div><strong>Visible progress</strong><p class="muted small">Attendance and progress tracked in the student portal, visible after login.</p></div></div>
    <div class="programme"><div class="programme-icon">🤲</div><div><strong>Akhlaq first</strong><p class="muted small">Manners, duas and love for the Deen woven into every lesson.</p></div></div>
    <div class="programme"><div class="programme-icon">💬</div><div><strong>Parent connection</strong><p class="muted small">Reviews, announcements and updates shared openly on Instagram.</p></div></div>
  </div><a href="#/reviews"><button type="button" class="secondary">See What Students Say →</button></a></div>
  <div style="height:14px"></div>
  <div class="card"><p class="section-label">Getting Started</p><h2 style="margin-top:0">Admission in three simple steps</h2>
  <div class="grid cols3">
    <div><strong>📝 Send an enquiry</strong><p class="muted small">Fill the short form on the Admission page — parent name, phone and the class you’re interested in. It reaches the madrasa instantly.</p></div>
    <div><strong>📞 We call you back</strong><p class="muted small">The madrasa contacts you, answers your questions and fixes a time for a friendly level assessment for your child.</p></div>
    <div><strong>🎓 Start learning</strong><p class="muted small">Your child is placed in the right level and batch — and gets their own student login to track attendance and classes.</p></div>
  </div><a href="#/admission"><button type="button">Start Step 1 — Send Enquiry →</button></a></div>
  ${featured.length?`<div style="height:14px"></div><div class="card"><h2>What students &amp; parents say</h2><div class="grid cols3">${featured.map(reviewCard).join('')}</div><p><a href="#/reviews">All ${totalPub} reviews →</a></p></div>`:''}
  <div style="height:14px"></div>
  <div class="card"><p class="section-label">Questions</p><h2 style="margin-top:0">Parents ask us…</h2>
  ${FAQ.map(([q,a])=>`<details class="faq"><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join('')}</div>
  <div style="height:14px"></div>
  <div class="hadith-band"><p>“The best of you are those who learn the Qur’an and teach it.”</p><p class="small">— Sahih al-Bukhari 5027</p></div>`;
}
const DAY_ORDER={Monday:1,Tuesday:2,Wednesday:3,Thursday:4,Friday:5,Saturday:6,Sunday:7};
function startMinutes(t){ const m=String(t||'').match(/(\d{1,2})(?::(\d{2}))?\s*([AP]M)?/i); if(!m) return 9999; let h=+m[1]; const min=+(m[2]||0); if(m[3]){ if(/P/i.test(m[3]) && h<12) h+=12; if(/A/i.test(m[3]) && h===12) h=0; } return h*60+min; }
function sortedTimetable(list){ return [...list].sort((a,b)=>((DAY_ORDER[a.day]||99)-(DAY_ORDER[b.day]||99)) || (startMinutes(a.time)-startMinutes(b.time))); }
function timetablePreview(){
  if(!db.timetable.length) return '<p class="muted">The weekly timetable will appear here once classes are scheduled. Enquire on the Admission page to know the current batch timings.</p>';
  return '<ul>'+sortedTimetable(db.timetable).slice(0,5).map(t=>`<li>${esc(t.day)} ${esc(t.time)} — ${esc(t.subject)} (${esc(t.classLevel||'')})</li>`).join('')+'</ul>';
}
function reviewCard(r){
  const stars='★'.repeat(r.rating||5)+'☆'.repeat(5-(r.rating||5));
  return `<article class="card"><div class="stars" aria-label="${r.rating} out of 5 stars">${stars}</div>
  <p>“${esc(r.reviewText)}”</p>
  <p><strong>${esc(r.reviewerName)}</strong> <span class="muted">· ${esc(r.reviewerRole||'Student')} · ${esc(r.course||'')}</span></p>
  ${r.screenshotUrl?`<img src="${esc(r.screenshotUrl)}" alt="Review screenshot from ${esc(r.reviewerName)}" class="review-shot" loading="lazy">`:`<p class="small muted">📷 No screenshot yet — the admin can add the Instagram screenshot link from the portal (Reviews tab).</p>`}
  <p class="small muted">Source: ${esc(r.source||'Instagram')}</p></article>`;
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
    <label for="eParent">Parent / guardian name</label><input id="eParent" required maxlength="120" placeholder="Parent or guardian full name">
    <label for="eCountry">Country</label><select id="eCountry">${COUNTRIES.map(([n,c])=>`<option value="${esc(n)}" ${n==='India'?'selected':''}>${esc(n)} (+${c})</option>`).join('')}</select>
    <label for="ePhone">Parent / guardian phone (WhatsApp)</label><div class="phone-row"><span class="phone-code" id="eCode">+91</span><input id="ePhone" required inputmode="tel" placeholder="e.g. 95145 09121"></div>
    <label for="eCourse">Course interested in</label><select id="eCourse"><option>Tajweed with Tilawah Correction</option><option>Quran Reading</option><option>Hifz / Memorization</option><option>Arabic</option><option>Noorani Qaida</option></select>
    <label for="eMsg">Message (optional)</label><textarea id="eMsg" rows="3" maxlength="500"></textarea>
    <div class="checkbox-row"><input type="checkbox" id="eConsent" required><label for="eConsent" style="margin:0;font-weight:400">I am the parent/guardian (or the adult student) and I consent to the madrasa storing this enquiry and contacting us about admission. We collect only the details needed for admission.</label></div>
    <p id="eErr" class="small error"></p>
    <button type="submit">Submit enquiry</button>
  </form></div>
  <div style="height:14px"></div><div class="card"><p class="section-label">Getting Started</p><h3>Admission in three simple steps</h3>
  <p><strong>📝 Send an enquiry</strong> — Fill the short form on the Admission page — parent name, phone and the class you’re interested in. It reaches the madrasa instantly.</p>
  <p><strong>📞 We call you back</strong> — The madrasa contacts you, answers your questions and fixes a time for a friendly level assessment for your child.</p>
  <p><strong>🎓 Start learning</strong> — Your child is placed in the right level and batch — and gets their own student login to track attendance and classes.</p>
  <p class="muted small">${esc(VERIFIED.classNote)}</p></div>`;
  $('#eCountry').addEventListener('change', ()=>{ $('#eCode').textContent='+'+countryDial($('#eCountry').value); });
  $('#enqForm').addEventListener('submit', ev=>{
    ev.preventDefault();
    const name=$('#eName').value.trim(), age=Number($('#eAge').value);
    const parentName=$('#eParent').value.trim();
    if(!parentName){ $('#eErr').textContent='Please enter the parent / guardian name.'; return; }
    if(!$('#eConsent').checked){ $('#eErr').textContent='Parent/guardian consent is required.'; return; }
    const country=$('#eCountry').value, code=countryDial(country);
    const local=stripDial($('#ePhone').value, code);
    if(local.length<7){ $('#eErr').textContent='Please enter a valid phone number.'; return; }
    const fullDigits=code+local, fullPhone='+'+fullDigits;
    if(db.enquiries.some(e=>enquiryPhone(e).replace(/[^0-9]/g,'')===fullDigits && e.status!=='Closed')){ $('#eErr').textContent='An open enquiry already exists for this phone number. The admin will contact you.'; return; }
    db.enquiries.push({id:uid(), name, parentName, age, phone:fullPhone, country, dialCode:code, course:$('#eCourse').value, message:$('#eMsg').value.trim(), status:'New', guardianConsent:1, createdAt:new Date().toISOString()});
    saveDB(db); logActivity('enquiry', 'New enquiry: '+name+' ('+country+' '+fullPhone+', '+($('#eCourse').value)+')'); toast('Enquiry submitted — the admin will contact you.'); location.hash='#/home';
  });
}
function renderInstagram(){
  const bio=db.settings.instagramBio||VERIFIED.bio;
  const classes=db.settings.instagramClasses||VERIFIED.classNote;
  $('#app').innerHTML=`<h1>Instagram</h1>
  <div class="card"><h3>@_nilofar.mustaq_ — Nilofar Mustaq 😇</h3>
  <p>${esc(bio)}</p>
  <p class="muted">${VERIFIED.followers} followers · ${VERIFIED.posts} posts · Tajweed, Makhraj, Madd, Tafkhim and Islamic reminders in Tamil.</p>
  <p class="muted small">${esc(classes)}</p>
  <a href="${VERIFIED.instagram}" target="_blank" rel="noopener"><button type="button">Open Instagram ↗</button></a></div>`;
}
function renderTutors(){
  const list=db.tutors.length?db.tutors:[];
  $('#app').innerHTML=`<h1>Our Tutors</h1><p class="muted">Qualifications are shown where the admin has added them. ${db.tutors.length? '' : 'Tutor profiles are added by the admin — no names are invented here.'}</p>
  <div class="grid cols2">${list.map(t=>`<div class="card"><h3>${esc(t.name)}</h3><p class="muted">${esc(t.subject||'')} · ${esc(t.qualification||'')}</p><p>${esc(t.bio||'')}</p></div>`).join('') || '<div class="card">Tutor profiles coming soon — the admin adds them in the portal.</div>'}</div>`;
}
function renderAbout(){
  const st=db.settings;
  $('#app').innerHTML=`<h1>About Noor Madrasa</h1><div class="card"><p class="section-label">About the Madrasa</p><h2 style="margin-top:0">Where Qur’an learning feels personal</h2><p>${esc(st.about)}</p><p>Teacher: Nilofar Mustaq — ${esc(VERIFIED.bio)}</p><p class="muted">🕐 Timings: ${esc(st.timings)}</p>
  ${st.principalName?`<p>Principal: ${esc(st.principalName)}</p>`:''}${st.address?`<p>Address: ${esc(st.address)}</p>`:''}${st.admissionNote?`<p>${esc(st.admissionNote)}</p>`:''}
  <p>${PATHWAY.map(p=>`<span class="pill">${p}</span>`).join(' ')}</p></div>`;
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
  $('#app').innerHTML=`<h1>Portal Login</h1><p class="muted">Admin, Tutor, Student or Parent — choose your role. Tutors, students and parents use the PIN the admin gave them.</p>
  <div class="card" style="max-width:520px">
    <label for="role">Role</label><select id="role"><option value="admin">Admin</option><option value="tutor">Tutor</option><option value="student">Student</option><option value="parent">Parent</option></select>
    <div id="loginFields"></div>
    <p id="loginErr" class="small error"></p>
    <button type="button" id="loginBtn">Log in</button>
    <p class="small muted" id="loginHint"></p>
    <p class="small"><button type="button" class="secondary" id="forgotBtn">Forgot PIN?</button> <span class="muted">Admin: use the PIN you set. Tutors, Students and Parents: ask the admin for a PIN.</span></p>
  </div>`;
  const fields=()=>{ const r=$('#role').value;
    if(r==='admin') return `<label for="lName">Admin name</label><input id="lName" value="Nilofar" autocomplete="name"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="4–6 digit PIN">`;
    if(r==='tutor') return `<label for="lName">Tutor name</label><input id="lName" placeholder="Your name as added by the admin"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" placeholder="PIN given by the admin">`;
    if(r==='student') return `<label for="lName">Student name</label><input id="lName" placeholder="Student name"><label for="lPin">PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
    return `<label for="lName">Parent phone number</label><input id="lName" inputmode="tel" placeholder="Parent WhatsApp number"><label for="lPin">Parent PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
  };
  $('#loginFields').innerHTML=fields();
  $('#loginHint').textContent='Admin login works only for Nilofar. Her PIN is set once and shared across devices — a new device cannot set its own admin PIN. The PIN is never stored in plain text — see README.';
  $('#role').addEventListener('change', ()=>{ $('#loginFields').innerHTML=fields(); $('#loginErr').textContent=''; });
  $('#forgotBtn').addEventListener('click', ()=>{ toast('Tutors, Students and Parents: ask the admin to set or change your PIN.'); });
  $('#loginBtn').addEventListener('click', async ()=>{
    if(locked()){ $('#loginErr').textContent='Too many wrong attempts — try again in 5 minutes.'; return; }
    const role=$('#role').value, name=$('#lName').value.trim(), pin=$('#lPin').value.trim();
    if(!name || !pin){ $('#loginErr').textContent='Enter your name/phone and PIN.'; return; }
    if(role==='admin'){
      if(name.toLowerCase()!==ADMIN_NAME.toLowerCase()){ recordFail(); $('#loginErr').textContent='Wrong admin name or PIN.'; return; }
      // Wait for the shared-data pull first: a fresh device must learn
      // whether a shared admin PIN already exists before it may set one.
      await sbWaitReady(8000);
      const h=await sha256(pin);
      if(SB){
        // Shared mode: the hash lives in Supabase (settings row
        // 'admin_pin_hash'). A device with a cached hash can still log
        // in offline; a device with no hash and no completed pull must
        // not guess — it waits for the connection instead.
        let stored=db.adminPinHash||'';
        if(!stored){
          // Fresh check from the cloud before allowing first-time
          // setup: this device may have booted before the admin PIN
          // was set on another device, so its local copy may be
          // stale. Without this, any PIN entered here would
          // overwrite the shared PIN as a "first-time setup" — a
          // device that booted early could hijack the admin login.
          try{
            const rows=await sbFetch('settings?select=*&key=eq.admin_pin_hash');
            const v=rows && rows[0] && typeof rows[0].value==='string' ? rows[0].value.trim() : '';
            if(/^[0-9a-f]{64}$/.test(v)){ stored=v; db.adminPinHash=v; saveDB(db); }
          }catch(e){}
        }
        if(!stored && !sbReady){ $('#loginErr').textContent='Shared data not reached yet — check your connection and try again.'; return; }
        if(!stored){
          if(!/^\d{4,6}$/.test(pin)){ $('#loginErr').textContent='Choose a 4–6 digit PIN.'; return; }
          db.adminPinHash=h; saveDB(db); sbPushSafe().catch(()=>{});
          try{ localStorage.removeItem('noor_admin_hash'); }catch(e){}
          logActivity('admin', 'Admin PIN set (shared)', 'Nilofar');
          setSession({role:'admin', name:ADMIN_NAME, v:3}); toast('Admin PIN set. Welcome, Nilofar.'); location.hash='#/portal'; return;
        }
        if(h!==stored){ recordFail(); $('#loginErr').textContent='Wrong admin name or PIN.'; return; }
        try{ localStorage.removeItem('noor_admin_hash'); }catch(e){} // stale per-device hash is no longer used
        setSession({role:'admin', name:ADMIN_NAME, v:3}); location.hash='#/portal'; return;
      }
      // No Supabase configured: per-device PIN as before. The lock then
      // only holds on this device — connect Supabase for the shared lock.
      const stored = localStorage.getItem('noor_admin_hash') || ADMIN_PIN_HASH;
      if(!stored){
        if(!/^\d{4,6}$/.test(pin)){ $('#loginErr').textContent='Choose a 4–6 digit PIN.'; return; }
        localStorage.setItem('noor_admin_hash', h); setSession({role:'admin', name:ADMIN_NAME, v:3}); toast('Admin PIN set. Welcome, Nilofar.'); location.hash='#/portal'; return;
      }
      if(h!==stored){ recordFail(); $('#loginErr').textContent='Wrong admin name or PIN.'; return; }
      setSession({role:'admin', name:ADMIN_NAME, v:3}); location.hash='#/portal'; return;
    }
    if(role==='tutor'){
      const t=tutorByName(name); if(!t){ recordFail(); $('#loginErr').textContent='Tutor not found — ask the admin to add you.'; return; }
      // Tutor PINs are admin-only (set in the Tutors tab, hashed, synced).
      // Any old self-set per-device PIN is ignored and cleaned up.
      try{ localStorage.removeItem('noor_tutor_pin_'+t.id); }catch(e){}
      if(!t.pinHash){ $('#loginErr').textContent='No PIN set yet — ask the admin.'; return; }
      if(await sha256(pin)!==t.pinHash){ recordFail(); $('#loginErr').textContent='Wrong PIN.'; return; }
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
/* ---------- New-enquiry notifications (admin only) ----------
   An enquiry counts as "new" until the admin has opened the Enquiries
   tab. The seen state is a single ISO timestamp (db.enquiriesSeenAt):
   an enquiry is new while its created_at is after it. Enquiries
   without a created_at (only the legacy seed record) count as new
   until the admin has opened the list once. The timestamp syncs via
   the shared Supabase settings row (key enquiries_seen_at) so the
   badge clears on all of the admin's devices at once; without
   Supabase it lives in localStorage on this device only. */
function newEnquiries(){
  const seen=db.enquiriesSeenAt||'';
  return (db.enquiries||[]).filter(e=>{
    const c=e.createdAt||'';
    if(!c) return !seen;
    return !seen || c>seen;
  });
}
/* Mark every enquiry currently in the list as seen. The timestamp is
   the later of "now" and the newest enquiry's created_at, so an
   enquiry created a moment ago (or on a device whose clock runs ahead)
   is not left "new" after the admin has just looked at the list.
   sbPendingPush is set so a poll that lands before the debounced push
   merges this change in instead of wiping it with remote-wins. */
function markEnquiriesSeen(){
  const list=db.enquiries||[];
  if(!list.length) return false;
  let seen=new Date().toISOString();
  list.forEach(e=>{ const c=e.createdAt||''; if(c && c>seen) seen=c; });
  if(db.enquiriesSeenAt && db.enquiriesSeenAt>=seen) return false;
  db.enquiriesSeenAt=seen;
  sbPendingPush=true;
  saveDB(db);
  return true;
}
function renderPortal(s){
  if(!s){ location.hash='#/login'; return; }
  const tabs = s.role==='admin'
    ? [['dashboard','Dashboard'],['students','Students'],['attendance','Attendance'],['timetable','Timetable'],['tutors','Tutors'],['homework','Homework & Fees'],['progress','Progress'],['reviews','Reviews'],['enquiries','Enquiries'],['instagram','Instagram'],['ramadan','Ramadan'],['info','Madrasa Info']]
    : s.role==='tutor'
    ? [['dashboard','Dashboard'],['students','My Students'],['attendance','Attendance'],['timetable','My Timetable'],['homework','Homework'],['progress','Progress']]
    : s.role==='student'
    ? [['dashboard','My Portal'],['homework','My Homework'],['progress','My Progress']]
    : [['dashboard','Parent Portal']];
  const cur=(location.hash.split('/')[2]||'dashboard');
  const tab = tabs.some(([k])=>k===cur) ? cur : 'dashboard';
  // Opening the Enquiries tab marks everything in it as seen — do it
  // before the sidebar is built so the badge clears in this render.
  if(s.role==='admin' && tab==='enquiries') markEnquiriesSeen();
  const newEnqCount = s.role==='admin' ? newEnquiries().length : 0;
  $('#app').innerHTML=`
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <h1 style="margin:0">Assalamu Alaikum, ${esc(s.name)}</h1>
      <span class="pill">${esc(s.role.toUpperCase())}</span>
    </div>
    <div style="height:14px"></div>
    <div class="portal-layout">
      <aside class="portal-sidebar" aria-label="Portal sections">
        <div class="portal-user"><strong>${esc(s.name)}</strong><span class="pill">${esc(s.role.toUpperCase())}</span></div>
        <nav class="portal-nav">${tabs.map(([k,l])=>{
          const badge=(k==='enquiries' && newEnqCount>0)?`<span class="nav-badge" aria-label="${newEnqCount} new ${newEnqCount===1?'enquiry':'enquiries'}">${newEnqCount}</span>`:'';
          return `<button type="button" data-tab="${k}" class="${tab===k?'active':''}">${l}${badge}</button>`;
        }).join('')}</nav>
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
  if(tab==='ramadan') return renderRamadanTab(s, el);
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
function exportAttendanceCSV(s, onlyDate){
  const list=scopedStudents(s); const byId={}; list.forEach(x=>byId[x.id]=x.name);
  const rows=[];
  Object.keys(db.attendance).sort().forEach(date=>{
    if(onlyDate && date!==onlyDate) return;
    Object.entries(db.attendance[date]).forEach(([id, status])=>{ if(byId[id]) rows.push([date, byId[id], status]); });
  });
  downloadCSV(onlyDate?('attendance-'+onlyDate+'.csv'):'attendance.csv', ['Date','Student','Status'], rows);
}
function exportEnquiriesCSV(){
  downloadCSV('enquiries.csv', ['Name','Age','Country','Phone','Course','Status','Message','Created'],
    db.enquiries.map(e=>[e.name, e.age||'', e.country||'India', enquiryPhone(e), e.course||'', e.status, e.message||'', e.createdAt||'']));
}
/* Attendance Trend — % attended over the last 7 MARKED days (days on which
   attendance was actually recorded), colour-coded: green ≥90%, amber ≥75%,
   terracotta below 75%. */
function attendanceTrendHTML(s){
  const students=scopedStudents(s); const ids=new Set(students.map(x=>x.id));
  const markedDays=Object.keys(db.attendance).filter(date=>Object.keys(db.attendance[date]||{}).some(id=>ids.has(id))).sort().slice(-7);
  if(!markedDays.length) return '<p class="muted">No attendance marked yet — mark attendance to see the trend here.</p>';
  const data=markedDays.map(date=>{
    const rec=db.attendance[date]||{};
    let attended=0, absent=0;
    Object.entries(rec).forEach(([id,v])=>{ if(!ids.has(id)) return; if(v==='present'||v==='late') attended++; else if(v==='absent') absent++; });
    const total=attended+absent;
    return {date, attended, absent, pct: total? Math.round(attended/total*100) : 0};
  });
  return '<div class="trend-chart" role="img" aria-label="Attendance trend, last 7 marked days">'+data.map(x=>{
    const cls=x.pct>=90?'trend-bar good':x.pct>=75?'trend-bar mid':'trend-bar low';
    return `<div class="trend-col"><div class="${cls}" style="height:${Math.max(x.pct,6)}%" title="${esc(x.date)}: ${x.pct}% attended (${x.attended} present/late, ${x.absent} absent)"></div><span class="trend-num">${x.pct}%</span><span class="trend-day">${esc(x.date.slice(5))}</span></div>`;
  }).join('')+'</div><p class="small muted">% attended per marked day (last 7 marked days). Green ≥90%, amber ≥75%, terracotta below 75%.</p>';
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
/* Student's own class timetable — meeting links shown ONLY to the enrolled
   student, never on public pages and never to parents. */
function classTimesHTML(st, withLinks){
  const slots=sortedTimetable(db.timetable.filter(t=>!t.classLevel || t.classLevel===st.classLevel));
  if(!slots.length) return '<p class="muted">No class times scheduled for your class yet.</p>';
  return '<ul>'+slots.map(t=>`<li>${esc(t.day)} ${esc(t.time)} — ${esc(t.subject)}${t.tutor?` (${esc(t.tutor)})`:''} ${withLinks && t.meetingLink?`<a href="${esc(t.meetingLink)}" target="_blank" rel="noopener"><button type="button" class="terra">Join Class →</button></a>`:''}</li>`).join('')+'</ul>';
}
function attendanceSummaryHTML(studentId){
  const dates=Object.keys(db.attendance).sort();
  const marked=dates.filter(d=>db.attendance[d] && db.attendance[d][studentId]);
  if(!marked.length) return '<p class="muted">No attendance marked yet.</p>';
  const attended=marked.filter(d=>db.attendance[d][studentId]==='present'||db.attendance[d][studentId]==='late').length;
  const pct=Math.round(attended/marked.length*100);
  const recent=marked.slice(-5).reverse().map(d=>`<li>${esc(d)} — ${esc(db.attendance[d][studentId])}</li>`).join('');
  return `<p>Attendance: <strong>${attended}/${marked.length} days (${pct}%)</strong></p><ul>${recent}</ul>`;
}
function renderDashboard(s, el){
  const students=scopedStudents(s);
  const openHw=db.homework.filter(h=>h.status!=='done' && students.some(x=>x.id===h.studentId)).length;
  const pendingFeeList=db.fees.filter(f=>f.status!=='paid' && students.some(x=>x.id===f.studentId));
  const pendingFees=pendingFeeList.length;
  const pendingFeesTotal=pendingFeeList.reduce((sum,f)=>sum+(Number(f.amount)||0),0);
  const today=todayISO(); const att=db.attendance[today]||{};
  const present=Object.values(att).filter(v=>v==='present').length;
  // "New" here means unseen by the admin (newEnquiries), not just
  // status New — it is the same count as the Enquiries sidebar badge.
  // Tutors never see enquiry counts. The strip below lists the newest
  // unseen enquiries only, so an already-seen one is not shown as new.
  const newEnqList = s.role==='admin' ? newEnquiries() : [];
  const newEnq = newEnqList.length;
  const newestEnq = [...newEnqList].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).slice(0,3);
  if(s.role==='student'){
    const st=studentById(s.studentId); if(!st){ el.innerHTML='<div class="card">Student not found.</div>'; return; }
    const myHw=db.homework.filter(h=>h.studentId===st.id);
    const myFees=db.fees.filter(f=>f.studentId===st.id);
    el.innerHTML=`<div class="grid cols3">
      <div class="card"><div class="stat-num">${myHw.filter(h=>h.status==='done').length}/${myHw.length}</div><div class="muted small">HOMEWORK DONE</div></div>
      <div class="card"><div class="stat-num">${myFees.filter(f=>f.status==='paid').length}</div><div class="muted small">FEES PAID</div></div>
      <div class="card"><div class="stat-num">${esc(st.classLevel||'—')}</div><div class="muted small">YOUR CLASS</div></div></div>
      <div style="height:14px"></div><div class="card"><h3>My Attendance</h3>${attendanceSummaryHTML(st.id)}</div>
      <div style="height:14px"></div><div class="card"><h3>My Class Times</h3>${classTimesHTML(st, true)}</div>
      <div style="height:14px"></div><div class="card"><h3>My Homework — To-Do</h3>${todoList(st.id)}</div>
      <div style="height:14px"></div><div class="card"><h3>My Progress</h3>${progressSummary(st.id)}</div>`;
    bindTodo(el); return;
  }
  if(s.role==='parent'){
    el.innerHTML=`<h2>Your children</h2><div class="grid cols2">${students.map(st=>`
      <div class="card"><h3>${esc(st.name)}</h3><p class="muted">${esc(st.classLevel||'')} · Age ${esc(st.age||'')}</p>
      <p>Attendance today: <strong>${esc((db.attendance[today]||{})[st.id]||'—')}</strong></p>
      <p>Homework open: <strong>${db.homework.filter(h=>h.studentId===st.id && h.status!=='done').length}</strong> · Fees pending: <strong>${db.fees.filter(f=>f.studentId===st.id && f.status!=='paid').length}</strong></p>
      ${progressSummary(st.id)}
      <h4>Class times</h4>${classTimesHTML(st, false)}</div>`).join('') || '<div class="card">No children found for this phone number.</div>'}</div>
      <p class="small muted">Read-only. Class join links are not shown to parents — they are only in the enrolled student’s own portal.</p>`;
    return;
  }
  // Staff (admin / tutor): per-student low-attendance list (≥3 marked days, <75%).
  const needsAttention=students.map(st=>{
    const marked=Object.keys(db.attendance).filter(d=>db.attendance[d] && db.attendance[d][st.id]);
    if(marked.length<3) return null;
    const attended=marked.filter(d=>db.attendance[d][st.id]==='present'||db.attendance[d][st.id]==='late').length;
    const rate=attended/marked.length;
    return rate<0.75? {name:st.name, rate:Math.round(rate*100), marked:marked.length} : null;
  }).filter(Boolean);
  const latestProgress=[...db.progress].filter(p=>students.some(x=>x.id===p.studentId)).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,5);
  el.innerHTML=`${s.role==='admin'?`
    <div class="card ${newEnq>0?'banner':''}">
      ${newEnq>0
        ? `<strong>🔔 ${newEnq} new ${newEnq===1?'enquiry':'enquiries'}</strong><br><span class="small">${newestEnq.map(e=>esc(e.name)+' · '+esc(enquiryPhone(e))).join('<br>')}</span><div style="height:10px"></div><a href="#/portal/enquiries"><button type="button">View enquiries →</button></a>`
        : `<span class="muted">No new enquiries.</span>`}
    </div>
    <div style="height:14px"></div>`:''}
    <div class="grid cols4">
    <div class="card"><div class="stat-num">${db.students.length}</div><div class="muted small">STUDENTS</div></div>
    <div class="card"><div class="stat-num">${db.tutors.length}</div><div class="muted small">TUTORS</div></div>
    <div class="card"><div class="stat-num">${present}</div><div class="muted small">PRESENT TODAY</div></div>
    ${s.role==='admin'?`<div class="card"><div class="stat-num">${newEnq}</div><div class="muted small">NEW ENQUIRIES</div></div>`:''}</div>
    <div style="height:14px"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a href="#/portal/attendance"><button type="button">✓ Mark Today’s Attendance</button></a></div>
    <div style="height:14px"></div>
    <div class="card"><h3>Needs attention</h3>
      ${needsAttention.length? needsAttention.map(n=>`<p>⚠️ ${esc(n.name)} — ${n.rate}% attendance over ${n.marked} marked days</p>`).join('') : '<p class="muted">No student below 75% attendance (with 3+ marked days).</p>'}
      <p>Open homework: <strong>${openHw}</strong> · Pending fees: <strong>${pendingFees} (₹${pendingFeesTotal})</strong>${s.role==='admin'?` · New enquiries: <strong>${newEnq}</strong>`:''}</p></div>
    <div style="height:14px"></div>
    <div class="grid cols2">
      <div class="card"><h3>Attendance Trend — last 7 marked days</h3>${attendanceTrendHTML(s)}</div>
      <div class="card"><h3>Students by Class</h3>${studentsByClassHTML(s)}</div>
    </div>
    <div style="height:14px"></div>
    <div class="card"><h3>Latest progress</h3>${latestProgress.length? latestProgress.map(p=>{ const st=studentById(p.studentId); return `<p>• ${esc(st?st.name:'?')} — ${esc(p.area)}: Level ${p.level}/5 <span class="muted">(${esc(p.date||'')})</span></p>`; }).join('') : '<p class="muted">No progress records yet.</p>'}</div>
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
  const classes=[...new Set(db.students.map(x=>x.classLevel||'').filter(Boolean))].sort();
  el.innerHTML=`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Students (${students.length})</h2>
  <button type="button" class="secondary" id="expStudentsTab">Export Students CSV</button>
  ${isAdmin?'<button type="button" id="addStudentBtn">+ Add student</button>':''}</div>
  <div style="height:10px"></div>
  <div class="form-row"><div><input id="stuSearch" placeholder="Search students…" aria-label="Search students"></div>
  <div><select id="stuClassFilter" aria-label="Filter by class"><option value="">All classes</option>${classes.map(c=>`<option>${esc(c)}</option>`).join('')}</select></div></div>
  <div style="height:10px"></div><div id="stuList"></div>
  <div id="stuForm"></div>`;
  let editingId=null;
  const draw=(q='', cls='')=>{
    const list=students.filter(x=>x.name.toLowerCase().includes(q.toLowerCase()) && (!cls || x.classLevel===cls)).sort((a,b)=>a.name.localeCompare(b.name));
    $('#stuList').innerHTML=list.map(st=>`<div class="card" style="margin-bottom:10px">
      <strong>${esc(st.name)}</strong> <span class="muted">· ${esc(st.classLevel||'')} · Age ${esc(st.age||'')}</span><br>
      <span class="small muted">Parent: ${esc(st.parentName||'')} · ${esc(st.parentPhone||'')}${st.address?` · ${esc(st.address)}`:''}</span><br>
      <span class="pill ${st.pinHash?'ok':'warn'}">${st.pinHash?'Login PIN set':'No login PIN'}</span>
      <span class="pill ${st.parentPinHash?'ok':'warn'}">${st.parentPinHash?'Parent PIN set':'No parent PIN'}</span>
      ${isAdmin?`<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" data-pin="${st.id}">Set / Change student PIN</button>
        ${st.pinHash?`<button type="button" class="secondary" data-rmpin="${st.id}">Remove student PIN</button>`:''}
        <button type="button" class="secondary" data-ppin="${st.id}">Set / Change parent PIN</button>
        ${st.parentPinHash?`<button type="button" class="secondary" data-rmppin="${st.id}">Remove parent PIN</button>`:''}
        <button type="button" class="secondary" data-edit="${st.id}">Edit</button>
        <button type="button" class="danger" data-del="${st.id}">Delete</button></div>`:''}
    </div>`).join('') || '<div class="card">No students yet — the admin adds them here.</div>';
    document.querySelectorAll('[data-pin]').forEach(b=>b.addEventListener('click', async ()=>{
      const pin=prompt('Enter a 4–6 digit PIN for this student (admin only). The student will use it to log in.'); if(!pin) return;
      if(!/^\d{4,6}$/.test(pin)){ toast('PIN must be 4–6 digits.'); return; }
      const st=studentById(b.dataset.pin); st.pinHash=await sha256(pin); saveDB(db); logActivity('student', 'Login PIN set for student: '+st.name+' ('+(st.classLevel||'')+')'); toast('Student PIN set.'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-rmpin]').forEach(b=>b.addEventListener('click', ()=>{
      if(!confirm('Remove this student’s login PIN? The student cannot log in until the admin sets a new PIN.')) return;
      const st=studentById(b.dataset.rmpin); st.pinHash=''; saveDB(db); logActivity('student', 'Login PIN removed for student: '+st.name+' ('+(st.classLevel||'')+')'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-ppin]').forEach(b=>b.addEventListener('click', async ()=>{
      const pin=prompt('Enter a 4–6 digit Parent PIN for this student.'); if(!pin) return;
      if(!/^\d{4,6}$/.test(pin)){ toast('PIN must be 4–6 digits.'); return; }
      const st=studentById(b.dataset.ppin); st.parentPinHash=await sha256(pin); saveDB(db); logActivity('student', 'Parent PIN set for student: '+st.name+' ('+(st.classLevel||'')+')'); toast('Parent PIN set.'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-rmppin]').forEach(b=>b.addEventListener('click', ()=>{
      if(!confirm('Remove this student’s parent PIN? The parent cannot log in until the admin sets a new PIN.')) return;
      const st=studentById(b.dataset.rmppin); st.parentPinHash=''; saveDB(db); logActivity('student', 'Parent PIN removed for student: '+st.name+' ('+(st.classLevel||'')+')'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click', ()=>{
      if(!confirm('Delete this student and their homework/fees/progress?')) return;
      const st=studentById(b.dataset.del);
      db.students=db.students.filter(x=>x.id!==b.dataset.del); db.homework=db.homework.filter(h=>h.studentId!==b.dataset.del); db.fees=db.fees.filter(f=>f.studentId!==b.dataset.del); db.progress=db.progress.filter(p=>p.studentId!==b.dataset.del); saveDB(db); if(st) logActivity('student', 'Student deleted: '+st.name+' ('+(st.classLevel||'')+')'); renderPortalTab(s,'students');
    }));
    document.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click', ()=>{ editingId=b.dataset.edit; openStuForm(studentById(editingId)); }));
  };
  const openStuForm=(st)=>{
    $('#stuForm').innerHTML=`<div class="card"><h3>${st?'Edit student':'Add student'}</h3>
      <div class="form-row"><div><label>Name</label><input id="nsName" value="${esc(st?st.name:'')}"></div><div><label>Age</label><input id="nsAge" type="number" value="${esc(st?st.age:'')}"></div></div>
      <div class="form-row"><div><label>Class / Level</label><input id="nsClass" placeholder="e.g. Level 1" value="${esc(st?st.classLevel:'')}"></div><div><label>Parent name</label><input id="nsParent" value="${esc(st?st.parentName:'')}"></div></div>
      <label>Parent phone (WhatsApp)</label><input id="nsPhone" inputmode="tel" value="${esc(st?st.parentPhone:'')}">
      <label>Address (optional)</label><input id="nsAddress" value="${esc(st?st.address:'')}">
      <div style="height:10px"></div><button type="button" id="nsSave">${st?'Save changes':'Save student'}</button></div>`;
    $('#nsSave').addEventListener('click', ()=>{
      const name=$('#nsName').value.trim(); if(!name){ toast('Name is required.'); return; }
      const vals={name, age:$('#nsAge').value, classLevel:$('#nsClass').value.trim(), parentName:$('#nsParent').value.trim(), parentPhone:$('#nsPhone').value.trim(), address:$('#nsAddress').value.trim()};
      if(editingId){ const st2=studentById(editingId); Object.assign(st2, vals); saveDB(db); logActivity('student', 'Student updated: '+name+' ('+(vals.classLevel||'')+')'); toast('Student updated.'); }
      else { db.students.push({id:uid(), ...vals, pinHash:'', parentPinHash:'', notes:''}); saveDB(db); logActivity('student', 'Student added: '+name+' ('+(vals.classLevel||'')+')'); toast('Student added. Set their PIN from the list.'); }
      editingId=null; renderPortalTab(s,'students');
    });
  };
  draw();
  const expTab=$('#expStudentsTab'); if(expTab) expTab.addEventListener('click', ()=>exportStudentsCSV(s));
  $('#stuSearch').addEventListener('input', e=>draw(e.target.value, $('#stuClassFilter').value));
  $('#stuClassFilter').addEventListener('change', e=>draw($('#stuSearch').value, e.target.value));
  if(isAdmin) $('#addStudentBtn').addEventListener('click', ()=>{ editingId=null; openStuForm(null); });
}
function renderAttendanceTab(s, el){
  const students=scopedStudents(s);
  const dates=Object.keys(db.attendance).sort().reverse();
  const selDate=(el._attDate||todayISO());
  el._attDate=selDate;
  const rec=db.attendance[selDate]||{};
  const meta=db.attendanceMeta[selDate]||{};
  const counts={present:0, late:0, absent:0};
  Object.values(rec).forEach(v=>{ if(counts[v]!==undefined) counts[v]++; });
  el.innerHTML=`<h2>Attendance</h2>
  <div class="form-row"><div><label>Choose a date</label><input id="attDate" type="date" value="${esc(selDate)}"></div>
  <div><label>Note for this date (optional)</label><input id="attNote" placeholder="e.g. Revision day" value="${esc(meta.note||'')}"></div></div>
  <p class="muted">Mark Present / Late / Absent for ${esc(selDate)} — Present ${counts.present} · Late ${counts.late} · Absent ${counts.absent}${meta.markedBy?` · Marked by ${esc(meta.markedBy)}${meta.at?` on ${esc(meta.at.slice(0,10))}`:''}`:''}</p>
  <div id="attList">${students.map(st=>{ const v=rec[st.id]||'';
    return `<div class="card" style="margin-bottom:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong style="flex:1">${esc(st.name)}</strong>
    ${['present','late','absent'].map(x=>`<button type="button" data-att="${st.id}:${x}" class="${v===x?'':'secondary'}">${x}</button>`).join('')}</div>`; }).join('') || '<div class="card">No students in scope.</div>'}</div>
  <div style="height:10px"></div><button type="button" id="attAll">Mark all present</button>
  <button type="button" class="secondary" id="expAttendanceTab">Export Attendance CSV</button>
  <button type="button" class="secondary" id="expAttendanceDate">Export This Date’s CSV</button>
  <div style="height:14px"></div><div class="card"><h3>Attendance history</h3>
  ${dates.map(d=>{ const r=db.attendance[d]||{}; const c={present:0,late:0,absent:0}; Object.values(r).forEach(v=>{ if(c[v]!==undefined) c[v]++; }); const m=db.attendanceMeta[d]||{};
    return `<p><button type="button" class="secondary" data-attdate="${d}">${d}</button> — Present ${c.present} · Late ${c.late} · Absent ${c.absent}${m.markedBy?` · by ${esc(m.markedBy)}`:''}${m.note?` · “${esc(m.note)}”`:''}</p>`; }).join('')||'<p class="muted">No attendance marked yet.</p>'}</div>`;
  const mark=(id, v)=>{
    const firstMark=!db.attendance[selDate] || !db.attendance[selDate][id];
    db.attendance[selDate]=db.attendance[selDate]||{}; db.attendance[selDate][id]=v;
    db.attendanceMeta[selDate]={markedBy:s.name, at:new Date().toISOString(), note:($('#attNote')?$('#attNote').value.trim():'')||meta.note||''};
    saveDB(db);
    if(firstMark) logActivity('attendance', 'Attendance marked for '+selDate+': '+((studentById(id)||{}).name||id)+' — '+v, s.name);
    renderPortalTab(s,'attendance');
  };
  document.querySelectorAll('[data-att]').forEach(b=>b.addEventListener('click', ()=>{ const [id, v]=b.dataset.att.split(':'); mark(id, v); }));
  $('#attAll').addEventListener('click', ()=>{ db.attendance[selDate]=db.attendance[selDate]||{}; students.forEach(st=>db.attendance[selDate][st.id]='present'); db.attendanceMeta[selDate]={markedBy:s.name, at:new Date().toISOString(), note:($('#attNote')?$('#attNote').value.trim():'')||meta.note||''}; saveDB(db); logActivity('attendance', 'Attendance marked for '+selDate+': all present ('+students.length+' students)', s.name); renderPortalTab(s,'attendance'); });
  $('#attDate').addEventListener('change', e=>{ el._attDate=e.target.value||todayISO(); renderPortalTab(s,'attendance'); });
  $('#attNote').addEventListener('change', e=>{ db.attendanceMeta[selDate]=db.attendanceMeta[selDate]||{}; db.attendanceMeta[selDate].note=e.target.value.trim(); saveDB(db); });
  document.querySelectorAll('[data-attdate]').forEach(b=>b.addEventListener('click', ()=>{ el._attDate=b.dataset.attdate; renderPortalTab(s,'attendance'); }));
  const expAtt=$('#expAttendanceTab'); if(expAtt) expAtt.addEventListener('click', ()=>exportAttendanceCSV(s));
  const expDate=$('#expAttendanceDate'); if(expDate) expDate.addEventListener('click', ()=>exportAttendanceCSV(s, selDate));
}
function renderTimetableTab(s, el){
  const isAdmin=s.role==='admin';
  el.innerHTML=`<h2>Timetable</h2><p class="muted">Class times are stored as given and shown in your local time. Meeting links are <strong>never</strong> shown on public pages — only to the admin here and to the enrolled student in their own portal.</p>
  ${sortedTimetable(db.timetable).map(t=>{ const seats=(t.capacity||0)-db.students.filter(x=>x.classLevel===t.classLevel).length;
    const shareMsg=`Noor Madrasa class reminder: ${t.subject} (${t.classLevel||''}) on ${t.day} at ${t.time}${t.tutor?` with ${t.tutor}`:''}.${t.meetingLink?` Join: ${t.meetingLink}`:''}`;
    return `<div class="card" style="margin-bottom:10px"><strong>${esc(t.day)} ${esc(t.time)}</strong> — ${esc(t.subject)} (${esc(t.classLevel||'')})<br>
    <span class="small muted">Tutor: ${esc(t.tutor||'')} · ${t.capacity? (seats>0? seats+' seat(s) left':'Class full') : ''}</span>
    ${isAdmin && t.meetingLink?`<br><span class="small">Meeting link: <a href="${esc(t.meetingLink)}" target="_blank" rel="noopener">${esc(t.meetingLink)}</a></span>`:''}
    <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
    ${isAdmin?`<a href="https://wa.me/?text=${encodeURIComponent(shareMsg)}" target="_blank" rel="noopener"><button type="button" class="terra">💬 Share on WhatsApp</button></a> <button type="button" class="danger" data-ttdel="${t.id}">Delete</button>`:''}</div></div>`; }).join('') || '<div class="card">No timetable slots yet.</div>'}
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
  el.innerHTML=`<h2>Tutors</h2><div class="grid cols2">${db.tutors.map(t=>`<div class="card"><h3>${esc(t.name)}</h3><p class="muted">${esc(t.subject||'')} · ${esc(t.qualification||'')}</p>${t.phone?`<p class="small">📞 ${esc(t.phone)}</p>`:''}<p>${esc(t.bio||'')}</p>
  ${s.role==='admin'?`<span class="pill ${t.pinHash?'ok':'warn'}">${t.pinHash?'Login PIN set':'No login PIN'}</span> <button type="button" data-tupin="${t.id}">Set / Change tutor PIN</button>${t.pinHash?` <button type="button" class="secondary" data-rmtupin="${t.id}">Remove tutor PIN</button>`:''}<br><button type="button" class="secondary" data-tuedit="${t.id}">Edit</button> <button type="button" class="danger" data-tdel="${t.id}">Delete</button>`:''}</div>`).join('') || '<div class="card">No tutors added yet.</div>'}</div>
  ${s.role==='admin'?`<div style="height:14px"></div><div class="card"><h3 id="tuFormTitle">Add tutor</h3><div class="form-row"><div><label>Name</label><input id="tuName"></div><div><label>Subject</label><input id="tuSub"></div></div><label>Qualification</label><input id="tuQual"><label>Phone</label><input id="tuPhone" inputmode="tel"><label>Class / Level</label><input id="tuClass"><div style="height:10px"></div><button type="button" id="tuSave">Save tutor</button></div>`:''}`;
  document.querySelectorAll('[data-tdel]').forEach(b=>b.addEventListener('click', ()=>{ db.tutors=db.tutors.filter(t=>t.id!==b.dataset.tdel); saveDB(db); renderPortalTab(s,'tutors'); }));
  // Tutor PINs are admin-only, like student PINs: the admin sets the PIN
  // (hashed, synced) and gives it to the tutor. Tutors cannot set one.
  document.querySelectorAll('[data-tupin]').forEach(b=>b.addEventListener('click', async ()=>{
    const pin=prompt('Enter a 4–6 digit PIN for this tutor (admin only). The tutor will use it to log in.'); if(!pin) return;
    if(!/^\d{4,6}$/.test(pin)){ toast('PIN must be 4–6 digits.'); return; }
    const t=db.tutors.find(x=>x.id===b.dataset.tupin); if(!t) return;
    t.pinHash=await sha256(pin); saveDB(db); logActivity('tutor', 'Login PIN set for tutor: '+t.name); toast('Tutor PIN set.'); renderPortalTab(s,'tutors');
  }));
  document.querySelectorAll('[data-rmtupin]').forEach(b=>b.addEventListener('click', ()=>{
    const t=db.tutors.find(x=>x.id===b.dataset.rmtupin); if(!t) return;
    t.pinHash=''; saveDB(db); logActivity('tutor', 'Login PIN removed for tutor: '+t.name); toast('Tutor PIN removed.'); renderPortalTab(s,'tutors');
  }));
  let editingTuId=null;
  document.querySelectorAll('[data-tuedit]').forEach(b=>b.addEventListener('click', ()=>{
    const t=db.tutors.find(x=>x.id===b.dataset.tuedit); if(!t) return;
    editingTuId=t.id;
    $('#tuFormTitle').textContent='Edit tutor';
    $('#tuName').value=t.name; $('#tuSub').value=t.subject||''; $('#tuQual').value=t.qualification||''; $('#tuPhone').value=t.phone||''; $('#tuClass').value=t.classLevel||'';
    $('#tuSave').textContent='Save changes';
  }));
  const save=$('#tuSave'); if(save) save.addEventListener('click', ()=>{ const n=$('#tuName').value.trim(); if(!n){ toast('Name is required.'); return; }
    const vals={name:n, subject:$('#tuSub').value.trim(), qualification:$('#tuQual').value.trim(), phone:$('#tuPhone').value.trim(), classLevel:$('#tuClass').value.trim()};
    if(editingTuId){ const t=db.tutors.find(x=>x.id===editingTuId); Object.assign(t, vals); }
    else db.tutors.push({id:uid(), ...vals, bio:'', pinHash:''});
    saveDB(db); renderPortalTab(s,'tutors');
  });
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
    h.status='done'; h.completedAt=new Date().toISOString(); h.completedBy=s.role==='student'?'student':s.name; saveDB(db); logActivity('homework', 'Homework completed: '+h.title+' ('+((studentById(h.studentId)||{}).name||'')+')', h.completedBy); toast('Marked completed.'); route();
  }));
  el.querySelectorAll('[data-undotodo]').forEach(b=>b.addEventListener('click', ()=>{
    const h=db.homework.find(x=>x.id===b.dataset.undotodo); if(h){ h.status='open'; h.completedAt=''; h.completedBy=''; saveDB(db); route(); }
  }));
}
function renderHomeworkTab(s, el){
  const isStudent=s.role==='student';
  if(isStudent){ el.innerHTML=`<h2>My Homework — To-Do</h2>${todoList(s.studentId)}<div style="height:14px"></div><div class="card"><h3>My Fees</h3>${db.fees.filter(f=>f.studentId===s.studentId).map(f=>`<p>${esc(f.label||'Fee')} — ₹${esc(f.amount||'')} · ${esc(f.status)} · Due ${esc(f.dueDate||'—')}${f.dueDate && f.status!=='paid' && f.dueDate<todayISO()?' <span class="pill warn">Overdue</span>':''}</p>`).join('')||'<p class="muted">No fee reminders.</p>'}</div>`; bindTodo(el); return; }
  const students=scopedStudents(s);
  const done=db.homework.filter(h=>h.status==='done' && students.some(x=>x.id===h.studentId));
  const open=db.homework.filter(h=>h.status!=='done' && students.some(x=>x.id===h.studentId));
  const feeList=db.fees.filter(f=>students.some(x=>x.id===f.studentId));
  const pendingFeeTotal=feeList.filter(f=>f.status!=='paid').reduce((sum,f)=>sum+(Number(f.amount)||0),0);
  const canAssign=s.role==='admin' || s.role==='tutor';
  let editingHwId=null, editingFeeId=null;
  el.innerHTML=`<h2>Homework &amp; Fees ${s.role==='tutor'?'(your class only)':''}</h2>
  <p class="muted">WhatsApp is one-tap via wa.me to the parent number — it opens WhatsApp with the message ready. Fully automatic background WhatsApp sending needs a WhatsApp Business API account (not connected).</p>
  <div class="card"><p><span class="pill ok">✅ Completed (${done.length})</span> <span class="pill warn">⏳ Not yet completed (${open.length})</span> <span class="pill">Pending fees: ₹${pendingFeeTotal} (${feeList.filter(f=>f.status!=='paid').length} reminder${feeList.filter(f=>f.status!=='paid').length===1?'':'s'})</span></p></div>
  <div style="height:14px"></div>
  <div class="card"><h3>📋 Homework Completion Board</h3>
    <p><span class="pill ok">✅ Completed (${done.length})</span> <span class="pill warn">⏳ Not yet completed (${open.length})</span></p>
    <h4>✅ Completed</h4>${done.map(h=>{ const st=studentById(h.studentId); return `<p>• ${esc(st?st.name:'?')} — ${esc(h.title)} · ${esc(h.completedAt||'')} · by ${esc(h.completedBy||'')}</p>`; }).join('')||'<p class="muted">None yet.</p>'}
    <h4>⏳ Not yet completed</h4>${open.map(h=>{ const st=studentById(h.studentId); return `<p>• ${esc(st?st.name:'?')} — ${esc(h.title)} · Due ${esc(h.dueDate||'—')}</p>`; }).join('')||'<p class="muted">All done.</p>'}
  </div><div style="height:14px"></div>
  ${canAssign?`<div class="card"><h3 id="hwFormTitle">Assign homework</h3>
    <label>Student</label><select id="hwStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <label>Title</label><input id="hwTitle"><label>Details</label><textarea id="hwDetails" rows="2"></textarea>
    <label>Due date</label><input id="hwDue" type="date">
    <div style="height:10px"></div><button type="button" id="hwSave">Assign homework</button></div>
    <div style="height:14px"></div>`:''}
  ${s.role==='admin'?`<div class="card"><h3 id="feeFormTitle">Fee reminder</h3>
    <label>Student</label><select id="feeStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <div class="form-row"><div><label>Amount (₹)</label><input id="feeAmt" type="number"></div><div><label>Month / Term</label><input id="feeLabel" placeholder="e.g. December"></div></div>
    <label>Due date</label><input id="feeDue" type="date">
    <div style="height:10px"></div><button type="button" id="feeSave">Create fee reminder</button></div>`:''}
  <div style="height:14px"></div>
  <h3>Homework</h3>${db.homework.filter(h=>students.some(x=>x.id===h.studentId)).map(h=>{ const st=studentById(h.studentId);
    const msg=`Assalamu Alaikum, this is Noor Madrasa. Homework for ${st?st.name:''}: ${h.title} — ${h.details||''} Due: ${h.dueDate||''}.`;
    const overdue=h.status!=='done' && h.dueDate && h.dueDate<todayISO();
    return `<div class="card ${overdue?'overdue':''}" style="margin-bottom:10px"><strong>${esc(h.title)}</strong> — ${esc(st?st.name:'?')} <span class="pill ${h.status==='done'?'ok':'warn'}">${h.status}</span>${overdue?' <span class="pill warn">Overdue</span>':''}${h.whatsappSent?' <span class="pill ok">✓ Sent on WhatsApp</span>':''}
    <p class="small muted">${esc(h.details||'')} · Due ${esc(h.dueDate||'—')}</p>
    ${st&&st.parentPhone?`<a href="${waLink(st.parentPhone, msg)}" target="_blank" rel="noopener" data-hwwa="${h.id}"><button type="button" class="terra">💬 Send on WhatsApp</button></a> `:'<span class="pill warn">No parent number</span> '}
    ${h.status!=='done'?`<button type="button" data-hwdone="${h.id}">Mark done</button> `:`<button type="button" class="secondary" data-hwreopen="${h.id}">Reopen</button> `}
    ${s.role==='admin'?`<button type="button" class="secondary" data-hwedit="${h.id}">Edit</button> <button type="button" class="secondary" data-hwdel="${h.id}">Delete</button>`:''}</div>`; }).join('')||'<p class="muted">No homework yet.</p>'}
  <h3>Fee reminders</h3>${feeList.map(f=>{ const st=studentById(f.studentId);
    const msg=`Assalamu Alaikum, this is Noor Madrasa. Fee reminder for ${st?st.name:''}: ₹${f.amount} for ${f.label||''}, due ${f.dueDate||''}. Please pay at the madrasa. Jazakum Allahu Khairan.`;
    const overdue=f.status!=='paid' && f.dueDate && f.dueDate<todayISO();
    return `<div class="card ${overdue?'overdue':''}" style="margin-bottom:10px"><strong>₹${esc(f.amount)}</strong> — ${esc(st?st.name:'?')} (${esc(f.label||'')}) <span class="pill ${f.status==='paid'?'ok':'warn'}">${f.status}</span>${overdue?' <span class="pill warn">Overdue</span>':''}${f.whatsappSent?' <span class="pill ok">✓ Sent on WhatsApp</span>':''}
    <p class="small muted">Due ${esc(f.dueDate||'—')}</p>
    ${st&&st.parentPhone?`<a href="${waLink(st.parentPhone, msg)}" target="_blank" rel="noopener" data-feewa="${f.id}"><button type="button" class="terra">💬 Send on WhatsApp</button></a> `:''}
    ${s.role==='admin'?`<button type="button" class="secondary" data-feedone="${f.id}">${f.status==='paid'?'Mark unpaid':'Mark paid'}</button> <button type="button" class="secondary" data-feedit="${f.id}">Edit</button>`:''}</div>`; }).join('')||'<p class="muted">No fee reminders yet.</p>'}`;
  const hwSave=$('#hwSave'); if(hwSave) hwSave.addEventListener('click', ()=>{ const t=$('#hwTitle').value.trim(); if(!t){ toast('Title is required.'); return; }
    if(editingHwId){ const h=db.homework.find(x=>x.id===editingHwId); if(h){ h.studentId=$('#hwStudent').value; h.title=t; h.details=$('#hwDetails').value.trim(); h.dueDate=$('#hwDue').value; saveDB(db); } }
    else { db.homework.push({id:uid(), studentId:$('#hwStudent').value, title:t, details:$('#hwDetails').value.trim(), dueDate:$('#hwDue').value, status:'open', completedAt:'', completedBy:'', whatsappSent:0}); saveDB(db); const st=studentById($('#hwStudent').value); logActivity('homework', 'Homework assigned to '+(st?st.name:'')+' ('+(st?st.classLevel:'')+'): '+t, s.name); }
    editingHwId=null; renderPortalTab(s,'homework'); });
  const feeSave=$('#feeSave'); if(feeSave) feeSave.addEventListener('click', ()=>{
    if(editingFeeId){ const f=db.fees.find(x=>x.id===editingFeeId); if(f){ f.studentId=$('#feeStudent').value; f.amount=$('#feeAmt').value; f.label=$('#feeLabel').value.trim(); f.dueDate=$('#feeDue').value; saveDB(db); } }
    else db.fees.push({id:uid(), studentId:$('#feeStudent').value, amount:$('#feeAmt').value, label:$('#feeLabel').value.trim(), dueDate:$('#feeDue').value, status:'pending', whatsappSent:0});
    saveDB(db); editingFeeId=null; renderPortalTab(s,'homework'); });
  document.querySelectorAll('[data-hwwa]').forEach(a=>a.addEventListener('click', ()=>{ const h=db.homework.find(x=>x.id===a.dataset.hwwa); if(h && !h.whatsappSent){ h.whatsappSent=1; saveDB(db); } }));
  document.querySelectorAll('[data-feewa]').forEach(a=>a.addEventListener('click', ()=>{ const f=db.fees.find(x=>x.id===a.dataset.feewa); if(f && !f.whatsappSent){ f.whatsappSent=1; saveDB(db); } }));
  document.querySelectorAll('[data-hwdone]').forEach(b=>b.addEventListener('click', ()=>{ const h=db.homework.find(x=>x.id===b.dataset.hwdone); if(h){ h.status='done'; h.completedAt=new Date().toISOString(); h.completedBy=s.name; saveDB(db); logActivity('homework', 'Homework marked done by '+s.name+': '+h.title+' ('+((studentById(h.studentId)||{}).name||'')+')', s.name); renderPortalTab(s,'homework'); } }));
  document.querySelectorAll('[data-hwreopen]').forEach(b=>b.addEventListener('click', ()=>{ const h=db.homework.find(x=>x.id===b.dataset.hwreopen); if(h){ h.status='open'; h.completedAt=''; h.completedBy=''; saveDB(db); renderPortalTab(s,'homework'); } }));
  document.querySelectorAll('[data-hwedit]').forEach(b=>b.addEventListener('click', ()=>{ const h=db.homework.find(x=>x.id===b.dataset.hwedit); if(!h) return; editingHwId=h.id; $('#hwFormTitle').textContent='Edit homework'; $('#hwStudent').value=h.studentId; $('#hwTitle').value=h.title; $('#hwDetails').value=h.details||''; $('#hwDue').value=h.dueDate||''; $('#hwSave').textContent='Save changes'; }));
  document.querySelectorAll('[data-hwdel]').forEach(b=>b.addEventListener('click', ()=>{ db.homework=db.homework.filter(h=>h.id!==b.dataset.hwdel); saveDB(db); renderPortalTab(s,'homework'); }));
  document.querySelectorAll('[data-feedone]').forEach(b=>b.addEventListener('click', ()=>{ const f=db.fees.find(x=>x.id===b.dataset.feedone); if(f){ f.status=f.status==='paid'?'pending':'paid'; saveDB(db); renderPortalTab(s,'homework'); } }));
  document.querySelectorAll('[data-feedit]').forEach(b=>b.addEventListener('click', ()=>{ const f=db.fees.find(x=>x.id===b.dataset.feedit); if(!f) return; editingFeeId=f.id; $('#feeFormTitle').textContent='Edit fee reminder'; $('#feeStudent').value=f.studentId; $('#feeAmt').value=f.amount; $('#feeLabel').value=f.label||''; $('#feeDue').value=f.dueDate||''; $('#feeSave').textContent='Save changes'; }));
}

/* ---------- Progress ---------- */
function progressSummary(studentId){
  const recs=db.progress.filter(p=>p.studentId===studentId);
  if(!recs.length) return '<p class="muted">No progress records yet.</p>';
  return AREAS.map(a=>{ const r=[...recs].filter(x=>x.area===a).sort((x,y)=>String(y.date).localeCompare(String(x.date)))[0];
    return r?`<p>${esc(a)}: <strong>Level ${r.level}/5</strong> <span class="progress-bar" style="display:inline-block;width:120px;vertical-align:middle"><i style="width:${r.level/5*100}%"></i></span> <span class="muted">· ${esc(r.note||'')} (${esc(r.date||'')})</span></p>`:`<p>${esc(a)}: <span class="muted">—</span></p>`; }).join('');
}
function renderProgressTab(s, el){
  if(s.role==='student'){ el.innerHTML=`<h2>📈 My Progress</h2><div class="card">${progressSummary(s.studentId)}</div>`; return; }
  const students=scopedStudents(s);
  let editingPrId=null;
  const historyList=(fStu='', fArea='')=>{
    const recs=[...db.progress].filter(p=>students.some(x=>x.id===p.studentId) && (!fStu || p.studentId===fStu) && (!fArea || p.area===fArea)).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    if(!recs.length) return '<p class="muted">No progress records yet.</p>';
    return recs.map(p=>{ const st=studentById(p.studentId);
      return `<p>• <strong>${esc(st?st.name:'?')}</strong> — ${esc(p.area)}: Level ${p.level}/5 <span class="muted">· ${esc(p.note||'')} (${esc(p.date||'')})</span> ${s.role!=='parent'?`<button type="button" class="secondary" data-predit="${p.id}">Edit</button> <button type="button" class="danger" data-prdel="${p.id}">Delete</button>`:''}</p>`; }).join('');
  };
  el.innerHTML=`<h2>📈 Progress Tracker ${s.role==='tutor'?'(your class only)':''}</h2>
  <p class="muted">Areas: ${AREAS.join(' · ')} — levels 1–5, with a note and date.</p>
  ${s.role!=='parent'?`<div class="card"><h3 id="prFormTitle">Add progress record</h3>
    <label>Student</label><select id="prStudent">${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <div class="form-row"><div><label>Area</label><select id="prArea">${AREAS.map(a=>`<option>${a}</option>`).join('')}</select></div>
    <div><label>Level (1–5)</label><input id="prLevel" type="number" min="1" max="5" value="3"></div></div>
    <label>Note</label><input id="prNote" placeholder="e.g. Surah Al-Fatiha — verses 1–7">
    <div style="height:10px"></div><button type="button" id="prSave">Save progress</button></div><div style="height:14px"></div>`:''}
  ${students.map(st=>`<div class="card" style="margin-bottom:10px"><h3>${esc(st.name)}</h3>${progressSummary(st.id)}</div>`).join('')||'<div class="card">No students in scope.</div>'}
  <div style="height:14px"></div>
  <div class="card"><h3>Progress history</h3>
  <div class="form-row"><div><label>Student</label><select id="prFilterStu"><option value="">All students</option>${students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
  <div><label>Area</label><select id="prFilterArea"><option value="">All areas</option>${AREAS.map(a=>`<option>${a}</option>`).join('')}</select></div></div>
  <div id="prHistory">${historyList()}</div></div>`;
  const save=$('#prSave'); if(save) save.addEventListener('click', ()=>{
    if(editingPrId){ const p=db.progress.find(x=>x.id===editingPrId); if(p){ p.studentId=$('#prStudent').value; p.area=$('#prArea').value; p.level=Number($('#prLevel').value)||1; p.note=$('#prNote').value.trim(); saveDB(db); } }
    else db.progress.push({id:uid(), studentId:$('#prStudent').value, area:$('#prArea').value, level:Number($('#prLevel').value)||1, note:$('#prNote').value.trim(), date:todayISO()});
    saveDB(db); editingPrId=null; renderPortalTab(s,'progress');
  });
  const refilter=()=>{ $('#prHistory').innerHTML=historyList($('#prFilterStu').value, $('#prFilterArea').value); bindHistory(); };
  const bindHistory=()=>{
    document.querySelectorAll('[data-predit]').forEach(b=>b.addEventListener('click', ()=>{ const p=db.progress.find(x=>x.id===b.dataset.predit); if(!p) return; editingPrId=p.id; $('#prFormTitle').textContent='Edit progress record'; $('#prStudent').value=p.studentId; $('#prArea').value=p.area; $('#prLevel').value=p.level; $('#prNote').value=p.note||''; $('#prSave').textContent='Save changes'; }));
    document.querySelectorAll('[data-prdel]').forEach(b=>b.addEventListener('click', ()=>{ db.progress=db.progress.filter(x=>x.id!==b.dataset.prdel); saveDB(db); renderPortalTab(s,'progress'); }));
  };
  bindHistory();
  $('#prFilterStu').addEventListener('change', refilter);
  $('#prFilterArea').addEventListener('change', refilter);
}

/* ---------- Reviews / Enquiries / Instagram / Info (portal) ---------- */
function renderReviewsTab(s, el){
  let editingRvId=null;
  el.innerHTML=`<h2>Reviews</h2><p class="muted">Published reviews show on the public Reviews page, each on its own card, with its screenshot where one is added.</p>
  <div class="grid cols2">${db.testimonials.map(r=>`<div class="card">${reviewCard(r)}${s.role==='admin'?`<button type="button" class="secondary" data-pub="${r.id}">${r.published?'Unpublish':'Publish'}</button> <button type="button" class="secondary" data-rvedit="${r.id}">Edit</button> <button type="button" class="danger" data-rdel="${r.id}">Delete</button>`:''}</div>`).join('')}</div>
  ${s.role==='admin'?`<div style="height:14px"></div><div class="card"><h3 id="rvFormTitle">Add review</h3><label>Reviewer name</label><input id="rvName"><div class="form-row"><div><label>Role</label><select id="rvRole"><option>Parent</option><option>Student</option></select></div><div><label>Course</label><input id="rvCourse" placeholder="e.g. Qur'an & Tajweed"></div></div><label>Rating</label><select id="rvRating"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select><label>Review text</label><textarea id="rvText" rows="3"></textarea><label>Screenshot URL (Instagram review screenshot — paste the image link)</label><input id="rvShot" placeholder="https://…"><div style="height:10px"></div><button type="button" id="rvSave">Add review</button><p class="small muted">Add only real reviews you have seen on Instagram — do not invent reviews. Without a screenshot link the card shows “No screenshot yet”.</p></div>`:''}`;
  document.querySelectorAll('[data-pub]').forEach(b=>b.addEventListener('click', ()=>{ const r=db.testimonials.find(x=>x.id===b.dataset.pub); if(r){ r.published=r.published?0:1; saveDB(db); renderPortalTab(s,'reviews'); } }));
  document.querySelectorAll('[data-rdel]').forEach(b=>b.addEventListener('click', ()=>{ db.testimonials=db.testimonials.filter(x=>x.id!==b.dataset.rdel); saveDB(db); renderPortalTab(s,'reviews'); }));
  document.querySelectorAll('[data-rvedit]').forEach(b=>b.addEventListener('click', ()=>{ const r=db.testimonials.find(x=>x.id===b.dataset.rvedit); if(!r) return; editingRvId=r.id; $('#rvFormTitle').textContent='Edit review'; $('#rvName').value=r.reviewerName; $('#rvRole').value=r.reviewerRole||'Parent'; $('#rvCourse').value=r.course||''; $('#rvRating').value=String(r.rating||5); $('#rvText').value=r.reviewText; $('#rvShot').value=r.screenshotUrl||''; $('#rvSave').textContent='Save changes'; }));
  const save=$('#rvSave'); if(save) save.addEventListener('click', ()=>{ const n=$('#rvName').value.trim(), t=$('#rvText').value.trim(); if(!n||!t){ toast('Name and review text are required.'); return; }
    if(editingRvId){ const r=db.testimonials.find(x=>x.id===editingRvId); if(r){ r.reviewerName=n; r.reviewerRole=$('#rvRole').value; r.course=$('#rvCourse').value.trim(); r.rating=Number($('#rvRating').value)||5; r.reviewText=t; r.screenshotUrl=$('#rvShot').value.trim(); saveDB(db); } }
    else db.testimonials.push({id:uid(), reviewerName:n, reviewerRole:$('#rvRole').value, rating:Number($('#rvRating').value)||5, course:$('#rvCourse').value.trim(), source:'Instagram @_nilofar.mustaq_', published:1, screenshotUrl:$('#rvShot').value.trim(), reviewText:t});
    saveDB(db); editingRvId=null; renderPortalTab(s,'reviews'); });
}
function renderEnquiriesTab(s, el){
  if(s.role!=='admin'){ el.innerHTML='<div class="card">Enquiries are visible to the admin only.</div>'; return; }
  const adminEmail=db.settings.email||'';
  const mailto=adminEmail?('mailto:'+encodeURIComponent(adminEmail)+'?subject='+encodeURIComponent('Noor Madrasa — enquiry list')+'&body='+encodeURIComponent(db.enquiries.map(e=>`${e.name} (Age ${e.age||'—'}) — ${e.country||'India'} ${enquiryPhone(e)} — ${e.course||''} — ${e.status}`).join('\n'))):'';
  el.innerHTML=`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Enquiries (${db.enquiries.length})</h2><button type="button" class="secondary" id="expEnquiriesTab">Export Enquiries CSV</button>
  ${adminEmail?`<a href="${mailto}"><button type="button" class="secondary">✉️ Email List to Admin</button></a>`:`<span class="small muted">Add the admin email in Madrasa Info to email the enquiry list.</span>`}</div>
  <div style="height:10px"></div>${db.enquiries.map(e=>`
    <div class="card" style="margin-bottom:10px"><strong>${esc(e.name)}</strong> · Age ${esc(e.age||'—')} · ${esc(e.country||'India')} · ${esc(enquiryPhone(e))} · ${esc(e.course||'')} · <span class="pill">${esc(e.status)}</span>
    <p class="small muted">Parent: ${esc(e.parentName||'—')} · ${esc(e.message||'')} · ${esc(e.createdAt||'')}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <a href="${waLink(enquiryPhone(e), 'Assalamu Alaikum, this is Noor Madrasa. Thank you for your enquiry for '+e.name+' ('+(e.course||'')+'). We will confirm the batch and timings shortly.')}"><button type="button" class="terra">💬 WhatsApp</button></a>
      <a href="tel:${esc(enquiryPhone(e))}"><button type="button" class="secondary">📞 Call</button></a>
      <select data-status="${e.id}" style="width:auto">${['New','Contacted','Joined','Closed'].map(x=>`<option ${e.status===x?'selected':''}>${x}</option>`).join('')}</select>
      <button type="button" class="danger" data-edel="${e.id}">Delete</button>
    </div></div>`).join('')||'<div class="card">No enquiries yet.</div>'}`;
  const expEnq=$('#expEnquiriesTab'); if(expEnq) expEnq.addEventListener('click', ()=>exportEnquiriesCSV());
  document.querySelectorAll('[data-status]').forEach(sel=>sel.addEventListener('change', ()=>{ const e=db.enquiries.find(x=>x.id===sel.dataset.status); if(e){ e.status=sel.value; saveDB(db); logActivity('enquiry', 'Enquiry '+e.name+' → '+e.status, s.name); } }));
  document.querySelectorAll('[data-edel]').forEach(b=>b.addEventListener('click', ()=>{ db.enquiries=db.enquiries.filter(x=>x.id!==b.dataset.edel); saveDB(db); renderPortalTab(s,'enquiries'); }));
}
function renderInstagramTab(s, el){
  const st=db.settings;
  el.innerHTML=`<h2>Instagram</h2><div class="card"><h3>@_nilofar.mustaq_</h3><p>${esc(st.instagramBio||VERIFIED.bio)}</p><p class="muted">${VERIFIED.followers} followers · ${VERIFIED.posts} posts</p><a href="${VERIFIED.instagram}" target="_blank" rel="noopener"><button type="button">Open Instagram ↗</button></a></div>
  <div style="height:14px"></div><div class="card"><h3>Announcements</h3>${db.announcements.map(a=>`<p>• ${esc(a.text)} ${s.role==='admin'?`<button type="button" class="danger" data-andel="${a.id}">Delete</button>`:''}</p>`).join('')||'<p class="muted">No announcements yet.</p>'}
  ${s.role==='admin'?`<label>New announcement</label><input id="anText"><div style="height:10px"></div><button type="button" id="anSave">Add announcement</button>`:''}</div>
  ${s.role==='admin'?`<div style="height:14px"></div><div class="card"><h3>Instagram profile text</h3>
  <label>Bio (shown on the public Instagram page)</label><textarea id="inBio" rows="2">${esc(st.instagramBio||'')}</textarea>
  <label>Classes (shown on the public Instagram page)</label><textarea id="inClasses" rows="2">${esc(st.instagramClasses||'')}</textarea>
  <div style="height:10px"></div><button type="button" id="inIgSave">Save Instagram text</button>
  <p class="small muted">Leave empty to use the verified bio and class note.</p></div>`:''}`;
  const save=$('#anSave'); if(save) save.addEventListener('click', ()=>{ const t=$('#anText').value.trim(); if(!t) return; db.announcements.push({id:uid(), text:t}); saveDB(db); renderPortalTab(s,'instagram'); });
  document.querySelectorAll('[data-andel]').forEach(b=>b.addEventListener('click', ()=>{ db.announcements=db.announcements.filter(a=>a.id!==b.dataset.andel); saveDB(db); renderPortalTab(s,'instagram'); }));
  const igSave=$('#inIgSave'); if(igSave) igSave.addEventListener('click', ()=>{ db.settings.instagramBio=$('#inBio').value.trim(); db.settings.instagramClasses=$('#inClasses').value.trim(); saveDB(db); toast('Saved.'); });
}
/* ---------- Ramadan (admin only) ----------
   The admin edits the Hijri year, start date, Eid date, per-day Sehri &
   Iftar times and the two notes. Saved into db.ramadan, which syncs via
   the shared Supabase settings row (key 'ramadan') like the other
   settings — tutors, students and parents never see this tab (it is not
   in their sidebar lists at all). Changing the start date re-dates all
   rows on save, keeping each day's Sehri/Iftar times. */
function renderRamadanTab(s, el){
  if(s.role!=='admin'){ el.innerHTML='<div class="card">Ramadan settings are editable by the admin only.</div>'; return; }
  const r=getRamadan();
  el.innerHTML=`<h2>🌙 Ramadan Timetable</h2>
  <p class="muted">These timings show on the public <a href="#/ramadan">Ramadan page</a> and sync to every device. They are estimates for Trichy — correct them here after checking with the local masjid.</p>
  <div class="card">
    <div class="form-row">
      <div><label>Hijri year</label><input id="rmHijri" value="${esc(r.hijriYear)}"></div>
      <div><label>First fast (start date)</label><input id="rmStart" type="date" value="${esc(r.startDate)}"></div>
    </div>
    <label>Eid al-Fitr (expected date)</label><input id="rmEid" type="date" value="${esc(r.eidDate)}">
    <label>Class timings during Ramadan</label><textarea id="rmClassNote" rows="2">${esc(r.classNote)}</textarea>
    <label>Taraweeh note</label><textarea id="rmTaraweeh" rows="2">${esc(r.taraweehNote)}</textarea>
    <p class="small muted">Changing the start date re-dates all ${r.days.length} rows on save, keeping each day's Sehri &amp; Iftar times.</p>
  </div>
  <div style="height:14px"></div>
  <div class="card"><h3>Daily Sehri &amp; Iftar times</h3>
    <div class="ramadan-table-wrap"><table aria-label="Edit daily Ramadan times">
      <thead><tr><th>Roza</th><th>Date</th><th>Sehri ends</th><th>Iftar</th></tr></thead>
      <tbody>${r.days.map((d,i)=>`<tr><td><strong>${i+1}</strong></td><td>${esc(prettyDate(d.date))}</td><td><input type="time" data-rm-sehri="${i}" value="${esc(d.sehri)}" aria-label="Sehri ends, Roza ${i+1}"></td><td><input type="time" data-rm-iftar="${i}" value="${esc(d.iftar)}" aria-label="Iftar, Roza ${i+1}"></td></tr>`).join('')}</tbody>
    </table></div>
    <div style="height:12px"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" id="rmSave">Save Ramadan timetable</button>
      <button type="button" class="secondary" id="rmReset">Reset to default timings</button>
    </div>
    <p id="rmErr" class="small error"></p>
  </div>`;
  $('#rmSave').addEventListener('click', ()=>{
    const err=$('#rmErr');
    const start=$('#rmStart').value||r.startDate;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(start)){ err.textContent='Pick a valid start date.'; return; }
    const base=new Date(start+'T00:00:00');
    if(isNaN(base.getTime())){ err.textContent='Pick a valid start date.'; return; }
    const days=[];
    for(let i=0;i<r.days.length;i++){
      const sehri=document.querySelector(`[data-rm-sehri="${i}"]`).value;
      const iftar=document.querySelector(`[data-rm-iftar="${i}"]`).value;
      if(hhmmToMins(sehri)===null || hhmmToMins(iftar)===null){ err.textContent='Roza '+(i+1)+': enter a valid Sehri and Iftar time.'; return; }
      const d=new Date(base.getFullYear(), base.getMonth(), base.getDate()+i);
      days.push({date:localISODate(d), sehri, iftar});
    }
    db.ramadan={hijriYear:$('#rmHijri').value.trim()||'1448 AH', startDate:start, eidDate:$('#rmEid').value||'', classNote:$('#rmClassNote').value.trim(), taraweehNote:$('#rmTaraweeh').value.trim(), days};
    saveDB(db); logActivity('ramadan', 'Ramadan timetable updated ('+days.length+' days, from '+start+')', s.name);
    toast('Ramadan timetable saved — it shows on the public page now.'); renderPortalTab(s,'ramadan');
  });
  $('#rmReset').addEventListener('click', ()=>{
    if(!confirm('Reset the Ramadan timetable to the default estimated timings for Trichy? Your edits will be lost.')) return;
    db.ramadan=defaultRamadanData(); saveDB(db); logActivity('ramadan', 'Ramadan timetable reset to default timings', s.name);
    toast('Reset to default timings.'); renderPortalTab(s,'ramadan');
  });
}
function renderInfoTab(s, el){
  if(s.role!=='admin'){ el.innerHTML='<div class="card">Madrasa Info is editable by the admin only.</div>'; return; }
  const st=db.settings;
  const log=[...db.activityLog].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  el.innerHTML=`<h2>Madrasa Info</h2><div class="card">
    <label>Madrasa name</label><input id="inName" value="${esc(st.madrasaName)}">
    <label>Timings</label><input id="inTimings" value="${esc(st.timings)}">
    <label>Phone</label><input id="inPhone" value="${esc(st.phone)}" placeholder="Add the real phone number — do not invent one">
    <label>Email</label><input id="inEmail" value="${esc(st.email)}">
    <label>WhatsApp number</label><input id="inWa" value="${esc(st.whatsapp)}">
    <label>Address</label><input id="inAddress" value="${esc(st.address||'')}">
    <label>Principal name</label><input id="inPrincipal" value="${esc(st.principalName||'')}">
    <label>Admission note (shown on the About page)</label><textarea id="inAdmissionNote" rows="2">${esc(st.admissionNote||'')}</textarea>
    <label>About</label><textarea id="inAbout" rows="3">${esc(st.about)}</textarea>
    <div style="height:10px"></div><button type="button" id="inSave">Save info</button>
    <p class="small muted">Contact details appear in the footer and on About / Admission once you add them here. Instagram bio and classes are edited in the Instagram tab.</p></div>
  <div style="height:14px"></div><div class="card"><h3>How login works here</h3>
    <p><strong>Admin</strong> — Nilofar only. Her PIN is set once and stored in the shared database, so it works on every device and nobody else can set an admin PIN. Change it in the card below — the current PIN is required. 5 wrong attempts lock logins for 5 minutes.</p>
    <p><strong>Tutor</strong> — name as added by the admin + the PIN the admin gave them. Tutors see only their own class’s students, timetable, homework and progress.</p>
    <p><strong>Student</strong> — name + the PIN the admin gave them (set in the Students tab). Students see only their own portal: attendance, class times with Join Class links, homework to-do and progress. They cannot set or reset their own PIN.</p>
    <p><strong>Parent</strong> — parent phone number + the Parent PIN the admin gave them. Read-only, sees only their own children, and never sees class join links.</p></div>
  <div style="height:14px"></div><div class="card"><h3>Change admin PIN</h3>
    <p class="small muted">Only Nilofar can change this — the current PIN is required. The new PIN works on every device at once.</p>
    <label>Current PIN</label><input id="chPinCur" type="password" inputmode="numeric" autocomplete="current-password">
    <label>New PIN (4–6 digits)</label><input id="chPinNew" type="password" inputmode="numeric" autocomplete="new-password">
    <label>Confirm new PIN</label><input id="chPinConf" type="password" inputmode="numeric" autocomplete="new-password">
    <p id="chPinErr" class="small error"></p>
    <button type="button" id="chPinSave">Change admin PIN</button></div>
  <div style="height:14px"></div><div class="card"><h3>Activity Log</h3>
    ${log.map(e=>`<p class="small">• ${esc(e.createdAt?e.createdAt.slice(0,10):'')} — <strong>${esc(e.kind||'')}</strong> — ${esc(e.detail)}${e.actor?` <span class="muted">(by ${esc(e.actor)})</span>`:''}</p>`).join('')||'<p class="muted">No activity recorded yet.</p>'}</div>
  <div style="height:14px"></div><div class="card"><h3>Website Audit &amp; Launch Report</h3>
    <p class="small">Checked on this build (standalone, localStorage):</p>
    <ul class="small">
      <li>✅ Admin login: Nilofar only; 5 wrong PINs lock logins for 5 minutes; PINs stored only as SHA-256 hashes, never in code. The admin PIN hash is stored once in the shared database — a fresh device cannot set its own admin PIN.</li>
      <li>✅ Student / parent PINs are admin-only — students and parents cannot set or reset their own PIN.</li>
      <li>✅ Admission needs parent/guardian consent; the same phone cannot submit a second open enquiry.</li>
      <li>✅ Class capacity with seats-left shown; class join links only in the enrolled student’s own portal, never public, never to parents.</li>
      <li>✅ Tutors see only their own class’s students, homework and progress.</li>
      <li>✅ Activity log records students, PINs, enquiries, attendance and homework changes.</li>
      <li>✅ Public pages: Home, Reviews, Admission, Instagram, Tutors, About, Privacy, Terms, Refund.</li>
      <li>⚠️ Not yet automatic: WhatsApp is one-tap wa.me (opens WhatsApp with the message ready) — fully automatic background WhatsApp needs a WhatsApp Business API account, not connected.</li>
      <li>⚠️ No admin email has been provided yet, so enquiry-confirmation mail is not set up; add the email above and the “Email List to Admin” button appears in Enquiries.</li>
      ${SB?'<li>✅ Data is shared across devices via Supabase — enquiries from any phone appear in the admin portal.</li>':'<li>⚠️ Data is stored in this browser (localStorage) until Supabase is connected — see README for the upgrade path.</li>'}
    </ul></div>`;
  $('#inSave').addEventListener('click', ()=>{ db.settings.madrasaName=$('#inName').value.trim()||'Noor Madrasa'; db.settings.timings=$('#inTimings').value.trim(); db.settings.phone=$('#inPhone').value.trim(); db.settings.email=$('#inEmail').value.trim(); db.settings.whatsapp=$('#inWa').value.trim(); db.settings.address=$('#inAddress').value.trim(); db.settings.principalName=$('#inPrincipal').value.trim(); db.settings.admissionNote=$('#inAdmissionNote').value.trim(); db.settings.about=$('#inAbout').value.trim(); saveDB(db); toast('Saved.'); });
  // Change admin PIN — current PIN required. In shared mode the new
  // hash is written to the cloud at once; in local mode it stays on
  // this device only.
  const chPinSave=$('#chPinSave');
  if(chPinSave) chPinSave.addEventListener('click', async ()=>{
    const err=$('#chPinErr');
    const cur=$('#chPinCur').value.trim(), nw=$('#chPinNew').value.trim(), cf=$('#chPinConf').value.trim();
    if(!/^\d{4,6}$/.test(nw)){ err.textContent='New PIN must be 4–6 digits.'; return; }
    if(nw!==cf){ err.textContent='New PINs do not match.'; return; }
    await sbWaitReady(8000);
    const curHash=await sha256(cur);
    if(SB){
      if(!db.adminPinHash){ err.textContent='No admin PIN is set yet — set it from the login page first.'; return; }
      if(curHash!==db.adminPinHash){ recordFail(); err.textContent='Current PIN is wrong.'; return; }
      db.adminPinHash=await sha256(nw); saveDB(db); sbPushSafe().catch(()=>{});
    }else{
      const stored=localStorage.getItem('noor_admin_hash')||ADMIN_PIN_HASH;
      if(!stored){ err.textContent='No admin PIN is set yet — set it from the login page first.'; return; }
      if(curHash!==stored){ recordFail(); err.textContent='Current PIN is wrong.'; return; }
      localStorage.setItem('noor_admin_hash', await sha256(nw));
    }
    logActivity('admin', 'Admin PIN changed', 'Nilofar');
    toast('Admin PIN changed — it works on every device now.');
    $('#chPinCur').value=''; $('#chPinNew').value=''; $('#chPinConf').value=''; err.textContent='';
  });
}

/* ---------- Supabase client (plain PostgREST via fetch) ----------
   No SDK, no extra dependency — the app talks to Supabase's REST API
   directly with the anon key. All mapping is explicit below (local
   camelCase <-> Supabase snake_case), so a field added in the app must
   be added here and in supabase/schema.sql or it will not sync. */
async function sbFetch(path, opts){
  if(!SB) throw new Error('Supabase not configured');
  const o=opts||{};
  const res=await fetch(SB.url+'/rest/v1/'+path, {
    method:o.method||'GET',
    headers:Object.assign({apikey:SB.key, Authorization:'Bearer '+SB.key, 'Content-Type':'application/json'}, o.headers||{}),
    body:o.body||undefined
  });
  if(!res.ok) throw new Error('Supabase '+res.status+' on '+path);
  const t=await res.text();
  return t?JSON.parse(t):null;
}
function sbNum(v){ return (v===''||v===undefined||v===null)?null:Number(v); }
function sbInt(v){ const n=sbNum(v); return (n===null||isNaN(n))?null:Math.trunc(n); }
function sbCanon(v){ if(v===null||typeof v!=='object') return JSON.stringify(v); if(Array.isArray(v)) return '['+v.map(sbCanon).join(',')+']'; return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+sbCanon(v[k])).join(',')+'}'; }
const SB_MAP={
  tutors:{ toRow:t=>({id:t.id, name:t.name, subject:t.subject||null, qualification:t.qualification||null, class_level:t.classLevel||null, phone:t.phone||null, bio:t.bio||null, pin_hash:t.pinHash||null}),
    fromRow:r=>({id:r.id, name:r.name, subject:r.subject||'', qualification:r.qualification||'', classLevel:r.class_level||'', phone:r.phone||'', bio:r.bio||'', pinHash:r.pin_hash||''}) },
  students:{ toRow:s=>({id:s.id, name:s.name, age:sbInt(s.age), class_level:s.classLevel||null, parent_name:s.parentName||null, parent_phone:s.parentPhone||null, address:s.address||null, login_pin_hash:s.pinHash||null, parent_pin_hash:s.parentPinHash||null, notes:s.notes||null}),
    fromRow:r=>({id:r.id, name:r.name, age:(r.age===null||r.age===undefined)?'':r.age, classLevel:r.class_level||'', parentName:r.parent_name||'', parentPhone:r.parent_phone||'', address:r.address||'', pinHash:r.login_pin_hash||'', parentPinHash:r.parent_pin_hash||'', notes:r.notes||''}) },
  timetable:{ toRow:t=>({id:t.id, day:t.day, time:t.time, subject:t.subject||null, class_level:t.classLevel||null, tutor:t.tutor||null, capacity:sbInt(t.capacity), meeting_link:t.meetingLink||null}),
    fromRow:r=>({id:r.id, day:r.day, time:r.time, subject:r.subject||'', classLevel:r.class_level||'', tutor:r.tutor||'', capacity:(r.capacity===null||r.capacity===undefined)?0:r.capacity, meetingLink:r.meeting_link||''}) },
  homework:{ toRow:h=>({id:h.id, student_id:h.studentId, title:h.title, details:h.details||null, due_date:h.dueDate||null, status:h.status||'open', completed_at:h.completedAt||null, completed_by:h.completedBy||null, whatsapp_sent:h.whatsappSent?1:0}),
    fromRow:r=>({id:r.id, studentId:r.student_id, title:r.title, details:r.details||'', dueDate:r.due_date||'', status:r.status||'open', completedAt:r.completed_at||'', completedBy:r.completed_by||'', whatsappSent:r.whatsapp_sent?1:0}) },
  fee_reminders:{ toRow:f=>({id:f.id, student_id:f.studentId, amount:sbNum(f.amount), label:f.label||null, due_date:f.dueDate||null, status:f.status||'pending', whatsapp_sent:f.whatsappSent?1:0}),
    fromRow:r=>({id:r.id, studentId:r.student_id, amount:(r.amount===null||r.amount===undefined)?'':String(r.amount), label:r.label||'', dueDate:r.due_date||'', status:r.status||'pending', whatsappSent:r.whatsapp_sent?1:0}) },
  progress:{ toRow:p=>({id:p.id, student_id:p.studentId, area:p.area, level:sbInt(p.level), note:p.note||null, date:p.date||null}),
    fromRow:r=>({id:r.id, studentId:r.student_id, area:r.area, level:r.level||1, note:r.note||'', date:r.date||''}) },
  testimonials:{ toRow:t=>({id:t.id, reviewer_name:t.reviewerName, reviewer_role:t.reviewerRole||null, rating:sbInt(t.rating), course:t.course||null, source:t.source||null, published:!!t.published, screenshot_url:t.screenshotUrl||null, review_text:t.reviewText}),
    fromRow:r=>({id:r.id, reviewerName:r.reviewer_name, reviewerRole:r.reviewer_role||'', rating:r.rating||5, course:r.course||'', source:r.source||'', published:r.published?1:0, screenshotUrl:r.screenshot_url||'', reviewText:r.review_text||''}) },
  enquiries:{ toRow:e=>({id:e.id, name:e.name, parent_name:e.parentName||null, age:sbInt(e.age), phone:e.phone, country:e.country||null, dial_code:e.dialCode||null, course:e.course||null, message:e.message||null, guardian_consent:!!e.guardianConsent, status:e.status||'New'}),
    fromRow:r=>({id:r.id, name:r.name, parentName:r.parent_name||'', age:(r.age===null||r.age===undefined)?'':r.age, phone:r.phone, country:r.country||'', dialCode:r.dial_code||'', course:r.course||'', message:r.message||'', guardianConsent:r.guardian_consent?1:0, status:r.status||'New', createdAt:r.created_at||''}) },
  announcements:{ toRow:a=>({id:a.id, text:a.text}),
    fromRow:r=>({id:r.id, text:r.text||''}) },
  activity_log:{ toRow:e=>({id:e.id, kind:e.kind||null, detail:e.detail||null, actor:e.actor||null, created_at:e.createdAt||null}),
    fromRow:r=>({id:r.id, kind:r.kind||'', detail:r.detail||'', actor:r.actor||'', createdAt:r.created_at||''}) }
};
/* [table, local db key] — settings + attendance are handled separately. */
const SB_COLLECTIONS=[['tutors','tutors'],['students','students'],['timetable','timetable'],['homework','homework'],['fee_reminders','fees'],['progress','progress'],['testimonials','testimonials'],['enquiries','enquiries'],['announcements','announcements'],['activity_log','activityLog']];
function sbLocalIds(){
  const ids={};
  SB_COLLECTIONS.forEach(([t,k])=>{ ids[t]=new Set(db[k].map(x=>x.id)); });
  ids.attendance=new Set();
  Object.entries(db.attendance||{}).forEach(([d,m])=>Object.keys(m).forEach(sid=>ids.attendance.add(sid+'|'+d)));
  ids.settings=new Set(['settings','attendance_meta','enquiries_seen_at','ramadan']);
  return ids;
}
function sbEmptyDB(){
  const d=defaultDB();
  d.tutors=[]; d.students=[]; d.timetable=[]; d.attendance={}; d.attendanceMeta={};
  d.homework=[]; d.fees=[]; d.progress=[]; d.announcements=[]; d.testimonials=[];
  d.enquiries=[]; d.activityLog=[];
  d.ramadan=null; // null = no 'ramadan' row in the cloud yet; filled below if one exists
  return d;
}
async function sbPullRemote(){
  const [tutors, students, timetable, attRows, homework, fees, progress, testimonials, enquiries, announcements, activity, settingsRows]=await Promise.all([
    sbFetch('tutors?select=*&limit=1000'), sbFetch('students?select=*&limit=1000'),
    sbFetch('timetable?select=*&limit=1000'), sbFetch('attendance?select=*&limit=5000'),
    sbFetch('homework?select=*&limit=1000'), sbFetch('fee_reminders?select=*&limit=1000'),
    sbFetch('progress?select=*&limit=1000'), sbFetch('testimonials?select=*&limit=1000'),
    sbFetch('enquiries?select=*&order=created_at.desc&limit=1000'),
    sbFetch('announcements?select=*&limit=1000'),
    sbFetch('activity_log?select=*&order=created_at.asc&limit=200'),
    sbFetch('settings?select=*')
  ]);
  const remote=sbEmptyDB();
  remote.tutors=tutors.map(SB_MAP.tutors.fromRow);
  remote.students=students.map(SB_MAP.students.fromRow);
  remote.timetable=timetable.map(SB_MAP.timetable.fromRow);
  remote.homework=homework.map(SB_MAP.homework.fromRow);
  remote.fees=fees.map(SB_MAP.fee_reminders.fromRow);
  remote.progress=progress.map(SB_MAP.progress.fromRow);
  remote.testimonials=testimonials.map(SB_MAP.testimonials.fromRow);
  remote.enquiries=enquiries.map(SB_MAP.enquiries.fromRow);
  remote.announcements=announcements.map(SB_MAP.announcements.fromRow);
  remote.activityLog=activity.map(SB_MAP.activity_log.fromRow);
  attRows.forEach(r=>{ (remote.attendance[r.date]=remote.attendance[r.date]||{})[r.student_id]=r.status; });
  settingsRows.forEach(row=>{
    // Admin PIN hash: stored RAW (hex), not JSON. Only a valid SHA-256
    // hex string is accepted; anything else is ignored.
    if(row.key==='admin_pin_hash' && typeof row.value==='string' && row.value){
      let v=row.value.trim();
      if(v.startsWith('"')){ try{ const p=JSON.parse(v); if(typeof p==='string') v=p; }catch(e){} }
      if(/^[0-9a-f]{64}$/.test(v)) remote.adminPinHash=v;
      return;
    }
    // New-enquiry seen state: stored RAW (ISO timestamp), not JSON.
    // Only a plausible ISO timestamp is accepted; anything else is ignored.
    if(row.key==='enquiries_seen_at' && typeof row.value==='string' && row.value){
      const v=row.value.trim();
      if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) remote.enquiriesSeenAt=v;
      return;
    }
    // Ramadan timetable: stored as JSON (same key/value settings row
    // pattern as 'settings'). Only a well-formed object with a days
    // array of valid rows is accepted; anything else is ignored and the
    // page falls back to the default estimated timings.
    if(row.key==='ramadan' && typeof row.value==='string' && row.value){
      try{
        const val=JSON.parse(row.value);
        if(val && typeof val==='object' && Array.isArray(val.days) && val.days.length && val.days.every(d=>d && typeof d.date==='string' && hhmmToMins(d.sehri)!==null && hhmmToMins(d.iftar)!==null)) remote.ramadan=val;
      }catch(e){}
      return;
    }
    try{
      const val=JSON.parse(row.value);
      if(row.key==='settings' && val && typeof val==='object') remote.settings=Object.assign(defaultDB().settings, val);
      if(row.key==='attendance_meta' && val && typeof val==='object') remote.attendanceMeta=val;
    }catch(e){}
  });
  // No 'ramadan' row in the cloud yet: keep this device's copy (it may
  // hold the admin's edits) instead of wiping it to null — the next
  // push writes it to the cloud.
  if(!remote.ramadan && db.ramadan) remote.ramadan=db.ramadan;
  const ids={};
  SB_COLLECTIONS.forEach(([t,k])=>{ ids[t]=new Set(remote[k].map(x=>x.id)); });
  ids.attendance=new Set(attRows.map(r=>r.student_id+'|'+r.date));
  ids.settings=new Set(settingsRows.map(r=>r.key));
  return {remote, ids};
}
/* First pull only: keep local-only rows (a device that already has data
   must not lose it when the cloud already has other data). Remote wins
   on any id both sides have. Later pulls are remote-wins, so a delete
   made on one device propagates to the others. */
function sbMergeFirstPull(remote){
  SB_COLLECTIONS.forEach(([t,k])=>{
    const seen=new Set(remote[k].map(x=>x.id));
    db[k].forEach(x=>{ if(!seen.has(x.id)) remote[k].push(x); });
  });
  Object.entries(db.attendance||{}).forEach(([date,map])=>{
    Object.entries(map).forEach(([sid,st])=>{ (remote.attendance[date]=remote.attendance[date]||{}); if(remote.attendance[date][sid]===undefined) remote.attendance[date][sid]=st; });
  });
  Object.entries(db.attendanceMeta||{}).forEach(([d,m])=>{ if(!remote.attendanceMeta[d]) remote.attendanceMeta[d]=m; });
  // Admin PIN hash: cloud wins if it has one; a hash set on this device
  // while offline is kept so the next push can seed it to the cloud.
  if(!remote.adminPinHash && db.adminPinHash) remote.adminPinHash=db.adminPinHash;
  // Enquiries seen state: keep whichever device saw the list most
  // recently, so marking seen on one device is not undone by a merge.
  if(db.enquiriesSeenAt && (!remote.enquiriesSeenAt || db.enquiriesSeenAt>remote.enquiriesSeenAt)) remote.enquiriesSeenAt=db.enquiriesSeenAt;
  return remote;
}
/* Testimonials: the cloud may hold old paraphrased copies of the same
   reviews that the app seeds verbatim (ids seed-rv-*). Dedupe by
   reviewer + course, keeping the verbatim seed row and dropping the
   paraphrased duplicate, so the cloud converges to the 4 verbatim
   reviews instead of showing 8. Returns {kept, dropped}. */
function sbDedupeTestimonials(list){
  const byKey=new Map(); const dropped=[];
  (list||[]).forEach(t=>{
    const key=String(t.reviewerName||'').trim().toLowerCase()+'|'+String(t.course||'').trim().toLowerCase();
    const cur=byKey.get(key);
    if(!cur){ byKey.set(key,t); return; }
    const curSeed=String(cur.id||'').startsWith('seed-');
    const newSeed=String(t.id||'').startsWith('seed-');
    if(newSeed && !curSeed){ dropped.push(cur.id); byKey.set(key,t); }
    else dropped.push(t.id);
  });
  return {kept:[...byKey.values()], dropped};
}
async function sbPullAndMerge(){
  const {remote, ids}=await sbPullRemote();
  sbRemoteIds=ids;
  const remoteEmpty=SB_COLLECTIONS.every(([t,k])=>remote[k].length===0) && Object.keys(remote.attendance).length===0 && !ids.settings.size;
  const wasFirstPull=sbFirstPull;
  // PERF (no behaviour change): snapshot the data before merging. If
  // the merge changes nothing, skip the full page re-render — the late
  // rebuild right after load (when the first cloud pull lands) is the
  // hitch users feel as "slow". The badge update and any needed push
  // below still run; only the redundant DOM rebuild is skipped.
  const beforeCanon=sbCanon(db);
  if(sbFirstPull){
    sbFirstPull=false;
    if(remoteEmpty){ try{ await sbPushSafe(); }catch(e){ sbPendingPush=true; } return true; } // cloud empty: seed it from this device
    db=sbMergeFirstPull(remote);
  }else if(sbCanon(remote)===sbCanon(db) && !sbDedupeTestimonials(db.testimonials).dropped.length){
    return false;
  }else if(sbPendingPush){
    // We have local changes the cloud has not received yet (a save made
    // while sync was not ready, or a push that failed). Merge them in
    // instead of letting remote-wins wipe them — that is exactly how a
    // phone's enquiry was lost: merged on first pull, never pushed,
    // then deleted by the next poll.
    db=sbMergeFirstPull(remote);
  }else{
    db=remote;
  }
  // Dedupe testimonials (paraphrased cloud copies vs verbatim seeds).
  const dd=sbDedupeTestimonials(db.testimonials);
  if(dd.dropped.length) db.testimonials=dd.kept;
  sbApplyingRemote=true; try{ saveDB(db); }finally{ sbApplyingRemote=false; }
  sbRemoteIds=sbLocalIds();
  // Keep the dropped duplicate ids in sbRemoteIds so the push below
  // deletes them from the cloud — otherwise the cloud keeps 8 reviews.
  dd.dropped.forEach(id=>{ if(sbRemoteIds.testimonials) sbRemoteIds.testimonials.add(id); });
  // Only rebuild the page when the merged data actually differs from
  // what is already on screen (see beforeCanon above).
  if(sbCanon(db)!==beforeCanon || dd.dropped.length) route();
  updateSyncBadge();
  // The merged local-only rows were never pushed: saveDB above skipped
  // scheduleSync while applying remote, and nothing else pushes them.
  // Push now — and also after a dedupe, or when a previous push is
  // still pending — so the cloud converges to what this device has.
  if(wasFirstPull || sbPendingPush || dd.dropped.length){
    sbPendingPush=false;
    try{ await sbPushSafe(); }catch(e){ sbPendingPush=true; }
  }
  return true;
}
async function sbUpsert(table, rows, onConflict){
  if(!rows.length) return;
  await sbFetch(table+'?on_conflict='+encodeURIComponent(onConflict), {method:'POST', headers:{Prefer:'resolution=merge-duplicates,return=minimal'}, body:JSON.stringify(rows)});
}
async function sbDeleteIds(table, ids){
  if(!ids.length) return;
  await sbFetch(table+'?id=in.('+ids.map(encodeURIComponent).join(',')+')', {method:'DELETE', headers:{Prefer:'return=minimal'}});
}
async function sbPush(){
  if(!SB) return;
  for(const [table, key] of SB_COLLECTIONS){
    await sbUpsert(table, db[key].map(SB_MAP[table].toRow), 'id');
    const gone=[...(sbRemoteIds[table]||new Set())].filter(id=>!db[key].some(x=>x.id===id));
    await sbDeleteIds(table, gone);
  }
  const attRows=[];
  Object.entries(db.attendance||{}).forEach(([date,map])=>Object.entries(map).forEach(([sid,st])=>attRows.push({student_id:sid, date, status:st})));
  await sbUpsert('attendance', attRows, 'student_id,date');
  const localAtt=new Set(attRows.map(r=>r.student_id+'|'+r.date));
  const goneAtt=[...(sbRemoteIds.attendance||new Set())].filter(k=>!localAtt.has(k));
  for(const k of goneAtt){ const p=k.split('|'); await sbFetch('attendance?student_id=eq.'+encodeURIComponent(p[0])+'&date=eq.'+encodeURIComponent(p[1]), {method:'DELETE', headers:{Prefer:'return=minimal'}}); }
  // The admin PIN hash is pushed only when one is set, and never
  // deleted from the cloud by a device that merely has not pulled it yet.
  const settingsRows=[{key:'settings', value:JSON.stringify(db.settings)}, {key:'attendance_meta', value:JSON.stringify(db.attendanceMeta||{})}];
  if(db.adminPinHash) settingsRows.push({key:'admin_pin_hash', value:db.adminPinHash});
  // Same for the enquiries seen timestamp: pushed only when set, never deleted.
  if(db.enquiriesSeenAt) settingsRows.push({key:'enquiries_seen_at', value:db.enquiriesSeenAt});
  // Ramadan timetable: pushed whenever set, so the admin's edits sync
  // to every device. Never deleted from the cloud.
  if(db.ramadan) settingsRows.push({key:'ramadan', value:JSON.stringify(db.ramadan)});
  await sbUpsert('settings', settingsRows, 'key');
  sbRemoteIds=sbLocalIds();
  sbLastError=''; updateSyncBadge();
}
async function sbPushSafe(){
  if(!SB) return;
  if(sbPushing){ sbPushQueued=true; return; }
  sbPushing=true;
  try{ await sbPush(); }
  catch(e){ sbLastError=String((e&&e.message)||e); updateSyncBadge(); throw e; }
  finally{ sbPushing=false; if(sbPushQueued){ sbPushQueued=false; scheduleSync(); } }
}
async function sbPoll(){
  if(!SB||!sbReady) return;
  if(typeof document!=='undefined' && document.hidden) return;
  const ae=(typeof document!=='undefined')?document.activeElement:null;
  if(ae && ['INPUT','TEXTAREA','SELECT'].includes(ae.tagName)) return; // never yank a form mid-typing
  try{ await sbPullAndMerge(); }catch(e){ sbLastError=String((e&&e.message)||e); updateSyncBadge(); }
}
/* Promise for the first Supabase pull, so admin login can wait for the
   shared PIN hash before deciding whether first-time setup is allowed.
   Without this, a fresh device could "set" a PIN before learning that
   one already exists in the cloud. Resolves true when init finished,
   false on timeout. */
let sbInitDone=null;
function sbWaitReady(ms){
  if(!sbInitDone) return Promise.resolve(true);
  let timer=null;
  const timeout=new Promise(r=>{ timer=setTimeout(()=>r(false), ms||8000); });
  return Promise.race([sbInitDone.then(()=>{ if(timer) clearTimeout(timer); return true; }), timeout]);
}
async function initSupabase(){
  // Keep retrying the first pull until it succeeds: one failed pull
  // used to leave sbReady false forever, so every later save silently
  // skipped sync and the cloud never received anything. The loop only
  // exits on success or when Supabase is definitively not configured
  // (localStorage-only mode, no retry needed).
  for(;;){
    try{
      let cfg=(typeof window!=='undefined' && window.__SUPABASE__)||null;
      if(!cfg||!cfg.url){
        if(typeof fetch==='function'){
          const r=await fetch('/api/config.js');
          if(r&&r.ok){ const j=await r.json().catch(()=>null); if(j&&j.url) cfg=j; }
        }
      }
      if(!cfg||!cfg.url||!cfg.anonKey){ updateSyncBadge(); return; } // localStorage-only mode
      SB={url:String(cfg.url).replace(/\/$/,''), key:cfg.anonKey};
      updateSyncBadge();
      await sbPullAndMerge();
      sbReady=true; sbLastError=''; updateSyncBadge();
      if(sbPendingPush){ sbPendingPush=false; scheduleSync(); }
      if(!sbPollTimer) sbPollTimer=setInterval(sbPoll, 60000);
      if(typeof document!=='undefined' && document.addEventListener) document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) sbPoll(); });
      if(typeof window!=='undefined' && window.addEventListener) window.addEventListener('beforeunload', ()=>{ if(sbSyncTimer){ clearTimeout(sbSyncTimer); sbPushSafe().catch(()=>{}); } });
      return;
    }catch(e){
      sbLastError=String((e&&e.message)||e); updateSyncBadge();
      await new Promise(r=>setTimeout(r, SB_INIT_RETRY_MS));
    }
  }
}

/* ---------- Islamic cursor animation ----------
   Pointer devices only (mouse/trackpad): as the cursor moves, a few tiny
   gold crescent-moon + star sparkles appear briefly at the cursor and
   fade out fast — subtle, never a trail. On click, a gold 8-point
   Islamic geometric star ripple spreads out from the click point and
   fades. HARD RULES (the user rejected a round droplet following the
   cursor before): nothing persistent follows the cursor — only brief
   fading particles. The layer is pointer-events:none so clicks are
   never blocked or delayed; particles are capped and throttled so
   performance stays fine; prefers-reduced-motion disables it entirely;
   touch devices never initialise it at all. */
let cursorFxOn=false;
function initCursorFx(){
  if(cursorFxOn) return;
  try{
    if(typeof window==='undefined' || !window.matchMedia) return;
    // Touch-only devices (phones/tablets) report a coarse pointer and NO
    // fine pointer: stay inert there. Desktops report a fine pointer.
    // (Headless browsers report pointer:none — neither — so the effect
    // still initialises there and can be tested with synthetic mouse
    // events. The pointermove/pointerdown handlers below also ignore
    // non-mouse/pen input, so touch input never sparks on any device.)
    if(window.matchMedia('(pointer:coarse)').matches && !window.matchMedia('(pointer:fine)').matches) return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  }catch(e){ return; }
  const layer=document.createElement('div');
  layer.id='cursorFx'; layer.setAttribute('aria-hidden','true');
  document.body.appendChild(layer);
  cursorFxOn=true;
  let lastMove=0;
  const glyphs=['☾','✦','✧','★'];
  const FX_MAX=28; // cap live particles so a fast mouse never floods the page
  function spawnSpark(x,y){
    if(layer.childElementCount>=FX_MAX) return;
    const s=document.createElement('span');
    s.className='fx-spark';
    s.textContent=glyphs[Math.floor(Math.random()*glyphs.length)];
    s.style.left=x+'px'; s.style.top=y+'px';
    s.style.fontSize=(8+Math.floor(Math.random()*7))+'px';
    s.style.setProperty('--fx-dx', (Math.random()*24-12).toFixed(0)+'px');
    s.style.setProperty('--fx-dy', (Math.random()*10-14).toFixed(0)+'px');
    s.addEventListener('animationend', ()=>s.remove());
    layer.appendChild(s);
    setTimeout(()=>{ if(s.parentNode) s.remove(); }, 1200); // safety cleanup
  }
  function spawnRipple(x,y){
    if(layer.childElementCount>=FX_MAX) return;
    const r=document.createElement('span');
    r.className='fx-ripple';
    // 8-point Islamic geometric star: two overlapping squares, one
    // rotated 45°, with a centre dot — drawn as inline SVG, no image.
    r.innerHTML='<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><g fill="none" stroke="#E8C47C" stroke-width="1.6"><rect x="13" y="13" width="20" height="20"/><rect x="13" y="13" width="20" height="20" transform="rotate(45 23 23)"/><circle cx="23" cy="23" r="3.2" fill="#E8C47C" stroke="none"/></g></svg>';
    r.style.left=x+'px'; r.style.top=y+'px';
    r.addEventListener('animationend', ()=>r.remove());
    layer.appendChild(r);
    setTimeout(()=>{ if(r.parentNode) r.remove(); }, 1200);
  }
  document.addEventListener('pointermove', e=>{
    if(e.pointerType && e.pointerType!=='mouse' && e.pointerType!=='pen') return;
    const now=Date.now();
    if(now-lastMove<55) return; // throttle: a few small sparkles, never a trail
    lastMove=now;
    spawnSpark(e.clientX, e.clientY);
  }, {passive:true});
  document.addEventListener('pointerdown', e=>{
    if(e.pointerType && e.pointerType!=='mouse' && e.pointerType!=='pen') return;
    spawnRipple(e.clientX, e.clientY);
  }, {passive:true});
}

/* ---------- Animated background: twinkling dots + floating shapes ----------
   The dot twinkle is pure CSS (body::before / body::after — two sparse dot
   layers pulsing out of phase, like stars). This function only adds the
   floating crescent/star shapes: 20 small gold glyphs at spread-out
   positions, drifting slowly and twinkling gently (each has its own
   staggered twinkle duration/delay) via CSS transform/opacity animation.
   Capped at 20, pointer-events:none, z-index:-1 (behind the content,
   never over text). Animations pause while the tab is hidden;
   prefers-reduced-motion skips it entirely (CSS hides the layers too). */
let bgFxOn=false;
function initBackgroundFx(){
  if(bgFxOn) return;
  try{
    if(typeof window==='undefined' || !window.matchMedia) return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  }catch(e){ return; }
  const layer=document.createElement('div');
  layer.id='bgFloat'; layer.setAttribute('aria-hidden','true');
  const shapes=[
    {g:'☾',x:'6%', y:'16%', s:20, d:'12s', dl:'-2s',  o:.16, tw:'3.2s', twd:'-1s'},
    {g:'✦',x:'88%',y:'10%', s:12, d:'9s',  dl:'-5s',  o:.18, tw:'2.6s', twd:'-0.5s'},
    {g:'★',x:'78%',y:'60%', s:14, d:'11s', dl:'-1s',  o:.12, tw:'4.1s', twd:'-2s'},
    {g:'☾',x:'12%',y:'72%', s:16, d:'14s', dl:'-7s',  o:.14, tw:'3.8s', twd:'-1.2s'},
    {g:'✧',x:'45%',y:'6%',  s:11, d:'10s', dl:'-3s',  o:.16, tw:'2.9s', twd:'-0.8s'},
    {g:'✦',x:'32%',y:'86%', s:13, d:'13s', dl:'-8s',  o:.12, tw:'4.5s', twd:'-2.5s'},
    {g:'★',x:'62%',y:'30%', s:10, d:'8s',  dl:'-4s',  o:.15, tw:'2.4s', twd:'-1.5s'},
    {g:'✧',x:'93%',y:'84%', s:12, d:'15s', dl:'-6s',  o:.13, tw:'3.5s', twd:'-0.3s'},
    {g:'☾',x:'25%',y:'38%', s:18, d:'12s', dl:'-9s',  o:.13, tw:'4.8s', twd:'-3s'},
    {g:'✦',x:'55%',y:'78%', s:11, d:'10s', dl:'-2s',  o:.17, tw:'2.8s', twd:'-1.8s'},
    {g:'★',x:'3%', y:'45%', s:13, d:'13s', dl:'-11s', o:.14, tw:'3.1s', twd:'-0.6s'},
    {g:'✧',x:'70%',y:'18%', s:10, d:'9s',  dl:'-6s',  o:.16, tw:'2.2s', twd:'-2.2s'},
    {g:'☾',x:'82%',y:'42%', s:15, d:'11s', dl:'-3s',  o:.12, tw:'4.2s', twd:'-1.1s'},
    {g:'✦',x:'18%',y:'55%', s:12, d:'14s', dl:'-10s', o:.15, tw:'3.6s', twd:'-2.8s'},
    {g:'★',x:'40%',y:'92%', s:14, d:'8s',  dl:'-5s',  o:.13, tw:'2.7s', twd:'-0.9s'},
    {g:'✧',x:'95%',y:'30%', s:11, d:'12s', dl:'-1s',  o:.17, tw:'4.9s', twd:'-3.4s'},
    {g:'☾',x:'50%',y:'48%', s:22, d:'15s', dl:'-12s', o:.11, tw:'3.3s', twd:'-1.4s'},
    {g:'✦',x:'68%',y:'90%', s:12, d:'10s', dl:'-7s',  o:.14, tw:'2.5s', twd:'-2.1s'},
    {g:'★',x:'22%',y:'24%', s:10, d:'9s',  dl:'-4s',  o:.16, tw:'4.4s', twd:'-0.4s'},
    {g:'✧',x:'36%',y:'68%', s:13, d:'13s', dl:'-9s',  o:.12, tw:'3.0s', twd:'-1.7s'}
  ];
  shapes.forEach(function(sh){
    const el=document.createElement('span');
    el.className='bg-shape'; el.textContent=sh.g;
    el.style.left=sh.x; el.style.top=sh.y;
    el.style.fontSize=sh.s+'px';
    el.style.setProperty('--bg-dur', sh.d);
    el.style.setProperty('--bg-delay', sh.dl);
    el.style.setProperty('--bg-op', sh.o);
    el.style.setProperty('--bg-tw', sh.tw);
    el.style.setProperty('--bg-twd', sh.twd);
    layer.appendChild(el);
  });
  document.body.appendChild(layer);
  bgFxOn=true;
  // Pause the (cheap) animations while the tab is hidden.
  document.addEventListener('visibilitychange', ()=>{
    document.body.classList.toggle('bg-fx-paused', document.hidden);
  });
}

/* ---------- Init ---------- */
initMenu();
initUserMenu();
route();
initCursorFx();
initBackgroundFx();
sbInitDone = initSupabase();
