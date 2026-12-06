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
let sbQuestionsMissing=false; // true while the live Supabase has no 'questions' table yet (see sbPullRemote/sbPush)
let sbMarksMissing=false; // true while the live Supabase has no 'marks' table yet (same pattern as questions)
let sbLeaveMissing=false; // true while the live Supabase has no 'leave_requests' table yet (same pattern as questions/marks)
let sbStudentsMissing=false; // true while a students push failed (e.g. the live Supabase has no 'subjects' column yet) — local subject assignments are kept, not wiped (see sbPullAndMerge)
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
    // Questions (doubts) asked by students and parents to a chosen
    // tutor. No seed rows — only real questions asked in the portal.
    // Synced via the Supabase 'questions' table (created separately).
    questions:[],
    // Marks (test scores) added by the admin/tutor. No seed rows —
    // only real marks added in the portal. Synced via the Supabase
    // 'marks' table (created separately).
    marks:[],
    // Leave requests from students and parents. No seed rows — only
    // real requests made in the portal. Synced via the Supabase
    // 'leave_requests' table (created separately).
    leaveRequests:[],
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
/* A device whose localStorage was saved by an older build may lack a
   collection added later (questions, marks, leaveRequests). Fill any
   missing top-level key from the defaults so db[k] is never undefined
   for a synced collection — otherwise db.questions.push() (or the
   sync's db[k].map) throws before the first cloud pull lands. */
function loadDB(){ try{ const raw=localStorage.getItem(DB_KEY); if(raw){ const d=JSON.parse(raw); const def=defaultDB(); for(const k of Object.keys(def)){ if(d[k]===undefined) d[k]=def[k]; } return d; } }catch(e){} const db=defaultDB(); saveDB(db); return db; }
function saveDB(db){ try{ localStorage.setItem(DB_KEY, JSON.stringify(db)); }catch(e){} if(!sbApplyingRemote) scheduleSync(); }
let db = loadDB();
// Older saved data may lack newer collections — fill them in, keep the rest.
if(!Array.isArray(db.activityLog)) db.activityLog=[];
if(!Array.isArray(db.questions)) db.questions=[];
if(!Array.isArray(db.marks)) db.marks=[];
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
/* ---------- Session: sessionStorage + 10-minute idle logout ----------
   Refresh must NOT log out: the session lives in sessionStorage,
   which survives a page refresh/reload in the same tab but is cleared
   automatically when the tab/window is closed — so leaving the site
   logs out, while a refresh keeps the user signed in. It is NEVER
   written to localStorage, so a new tab or a new visit starts logged
   out. After 10 minutes with no activity (mouse, touch, keys,
   scroll) the user is logged out automatically and sent to the login
   screen with a short note. A refresh counts as activity (the timer
   restarts on load); while the tab is hidden the timer keeps running.
   DATA is NOT affected: the localStorage database cache and the
   Supabase sync (push-after-merge, pending-push queue, init retry)
   below are untouched, so saves, updates and deletes still persist
   and sync live exactly as before. */
const IDLE_LIMIT_DEFAULT_MS=10*60*1000; // 10 minutes
const IDLE_NOTE_KEY='noor_idle_logout_v1';
function idleLimitMs(){
  // Test hook: a harness may set window.__NOOR_IDLE_LIMIT_MS before load.
  try{ const v=window.__NOOR_IDLE_LIMIT_MS; if(typeof v==='number' && v>0) return v; }catch(e){}
  return IDLE_LIMIT_DEFAULT_MS;
}
let session=null;
let idleTimer=null;
let lastIdleArmAt=0;
function getSession(){ return session; }
function setSession(s){
  session=s||null;
  try{
    if(session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  }catch(e){}
  if(session) armIdleTimer(); else disarmIdleTimer();
}
function disarmIdleTimer(){ if(idleTimer){ clearTimeout(idleTimer); idleTimer=null; } }
function armIdleTimer(){
  disarmIdleTimer();
  if(!getSession()) return;
  idleTimer=setTimeout(idleLogout, idleLimitMs());
}
function noteActivity(){
  if(!getSession()) return;
  const now=Date.now();
  if(now-lastIdleArmAt<1000) return; // re-arm at most once a second
  lastIdleArmAt=now;
  armIdleTimer();
}
function idleLogout(){
  try{ sessionStorage.setItem(IDLE_NOTE_KEY,'1'); }catch(e){}
  setSession(null); setUserMenu(false);
  location.hash='#/login';
}
let idleListenersInit=false;
function initIdleTracking(){
  if(idleListenersInit) return; idleListenersInit=true;
  ['mousemove','mousedown','keydown','touchstart','scroll','wheel'].forEach(ev=>
    window.addEventListener(ev, noteActivity, {passive:true}));
}
// Restore the session for this tab (survives refresh; a new tab or a
// closed tab starts logged out because sessionStorage is per-tab).
// A session saved by an older build in localStorage must never
// auto-log anyone in.
try{ localStorage.removeItem(SESSION_KEY); }catch(e){}
try{
  const raw=sessionStorage.getItem(SESSION_KEY);
  if(raw){
    const s=JSON.parse(raw);
    if(s && ['admin','tutor','student','parent'].indexOf(s.role)>=0 && typeof s.name==='string' && s.name) session=s;
    else sessionStorage.removeItem(SESSION_KEY);
  }
}catch(e){ try{ sessionStorage.removeItem(SESSION_KEY); }catch(_){} }
// A restored session counts as activity on load: restart the timer.
if(session) armIdleTimer();
initIdleTracking();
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
const TOP_NAV_PAGES=[['home','Home'],['portal','Dashboard'],['login-student','Student Login'],['courses','Courses'],['ramadan','Ramadan'],['prayer','Prayer Timings'],['reviews','Reviews'],['admission','Admission'],['instagram','Instagram'],['tutors','Tutors'],['about','About']];
function renderNav(){
  setMenu(false); /* navigating always closes the menu */
  const cur=(location.hash||'#/home').replace('#/','').split('?')[0].split('/')[0];
  const topHtml=TOP_NAV_PAGES.map(([k,label])=>{
    // "Dashboard" goes to the portal dashboard (a logged-out user is
    // sent to the login page by renderPortal); "Student Login" opens
    // the login page with the Student role pre-selected.
    const href=k==='portal'?'#/portal/dashboard':k==='login-student'?'#/login?role=student':'#/'+k;
    const active=(k==='portal'&&cur==='portal')||(k==='login-student'&&cur==='login')||k===cur;
    return `<a href="${href}" class="${active?'active':''}">${label}</a>`;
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
      // Role avatar: the same role image as the login page, small and
      // circular inside the chip — it changes with the role.
      const av=wrap.querySelector('#headerUserAvatar'); if(av){ av.src=ROLE_IMGS[s.role]||ROLE_IMGS.admin; av.alt=s.role.charAt(0).toUpperCase()+s.role.slice(1)+' — '+s.name; }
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
  // The role avatar sits inside the chip: clicking it opens the same
  // ▾ menu instead of following the chip's portal link.
  const av=document.getElementById('headerUserAvatar');
  if(av && !av.dataset.init){ av.dataset.init='1'; av.addEventListener('click', e=>{ e.preventDefault(); e.stopPropagation(); setUserMenu(btn.getAttribute('aria-expanded')!=='true'); }); }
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
  const hash=(location.hash||'#/home').replace('#/','').split('?')[0];
  const [page, arg]=hash.split('/');
  const s=getSession();
  if(page==='login') return renderLogin();
  if(page==='portal') return renderPortal(s);
  if(page==='home') return renderHome();
  if(page==='courses') return renderCourses();
  if(page==='ramadan') return renderRamadan();
  if(page==='prayer') return renderPrayer();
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
/* ---------- Prayer timings + Dua of the day ----------
   Timings come from the FREE Aladhan API (no key needed) for the
   region the visitor picks (country + city). Default: Trichy, India.
   The region is remembered per device (localStorage) and the last
   timings for that region + date are cached, so repeat visits are
   instant and a failed fetch still shows the saved timings with a
   note. Times are NEVER invented — only what the API returned (or
   its cached copy) is shown; a bad city shows a clear error.
   Dua of the day rotates by day-of-year through a built-in list of
   well-known authentic duas (Arabic + transliteration + meaning). */
const PRAYER_REGION_KEY='noor_prayer_region_v1';
const PRAYER_CACHE_KEY='noor_prayer_cache_v1';
const PRAYER_TIMES=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
const DUAS=[
  {title:'Dua for Knowledge', arabic:'رَّبِّ زِدْنِي عِلْمًا', translit:"Rabbi zidnī 'ilmā", meaning:'“My Lord, increase me in knowledge.”', source:'Qur’an 20:114'},
  {title:'Dua for Parents', arabic:'رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا', translit:"Rabbi irhamhumā kamā rabbayānī saghīrā", meaning:'“My Lord, have mercy upon them as they brought me up when I was small.”', source:'Qur’an 17:24'},
  {title:'Dua for Good in Both Worlds', arabic:'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', translit:"Rabbanā ātinā fid-dunyā hasanatan wa fil-ākhirati hasanatan wa qinā 'adhāban-nār", meaning:'“Our Lord, give us good in this world and good in the Hereafter, and protect us from the punishment of the Fire.”', source:'Qur’an 2:201'},
  {title:'Dua for Forgiveness', arabic:'رَبَّنَا ظَلَمْنَا أَنفُسَنَا وَإِن لَّمْ تَغْفِرْ لَنَا وَتَرْحَمْنَا لَنَكُونَنَّ مِنَ الْخَاسِرِينَ', translit:"Rabbanā zalamnā anfusanā wa in lam taghfir lanā wa tarhamnā lanakūnanna minal-khāsirīn", meaning:'“Our Lord, we have wronged ourselves, and if You do not forgive us and have mercy upon us, we will surely be among the losers.”', source:'Qur’an 7:23'},
  {title:'Dua When Leaving Home', arabic:'بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ، لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', translit:"Bismillāhi tawakkaltu 'alallāh, lā hawla wa lā quwwata illā billāh", meaning:'“In the name of Allah, I place my trust in Allah; there is no power and no strength except with Allah.”', source:'Sunan Abi Dawud 5095'},
  {title:'Dua Before Eating', arabic:'بِسْمِ اللَّهِ وَعَلَى بَرَكَةِ اللَّهِ', translit:"Bismillāhi wa 'alā barakatillāh", meaning:'“In the name of Allah and upon the blessings of Allah.”', source:'Sunan Abi Dawud 3767'},
  {title:'Dua for Beneficial Knowledge', arabic:'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', translit:"Allāhumma innī as'aluka 'ilman nāfi'an, wa rizqan tayyiban, wa 'amalan mutaqabbalā", meaning:'“O Allah, I ask You for beneficial knowledge, good provision, and accepted deeds.”', source:'Sunan Ibn Majah 925'}
];
function duaOfTheDay(d){
  const dt=d||new Date();
  const start=new Date(dt.getFullYear(),0,0);
  const doy=Math.floor((dt-start)/86400000);
  return DUAS[doy % DUAS.length];
}
function duaCardHTML(d){
  return `<div class="card dua-card"><p class="section-label" style="margin-top:0">🤲 Dua of the Day — ${esc(d.title)}</p>
  <p class="dua-arabic" lang="ar" dir="rtl">${esc(d.arabic)}</p>
  <p><em>${esc(d.translit)}</em></p>
  <p class="muted">${esc(d.meaning)}</p>
  <p class="small muted">Source: ${esc(d.source)}</p></div>`;
}
function getPrayerRegion(){
  try{ const raw=localStorage.getItem(PRAYER_REGION_KEY); if(raw){ const v=JSON.parse(raw); if(v && v.country && v.city) return {country:String(v.country), city:String(v.city)}; } }catch(e){}
  return {country:'India', city:'Trichy'};
}
function savePrayerRegion(region){ try{ localStorage.setItem(PRAYER_REGION_KEY, JSON.stringify(region)); }catch(e){} }
function prayerCacheKey(region){ return region.country.toLowerCase()+'|'+region.city.toLowerCase()+'|'+localISODate(new Date()); }
function prayerCacheRead(region){
  try{ const raw=localStorage.getItem(PRAYER_CACHE_KEY); if(!raw) return null; const c=JSON.parse(raw); if(c && c.key===prayerCacheKey(region) && c.data && c.data.timings) return c.data; }catch(e){}
  return null;
}
function prayerCacheWrite(region, data){ try{ localStorage.setItem(PRAYER_CACHE_KEY, JSON.stringify({key:prayerCacheKey(region), data})); }catch(e){} }
/* Fetch today's timings from Aladhan (free, no key). Returns
   {timings, hijri, timezone} or {error}. A cached copy for the same
   region + date is used as a fallback when the fetch fails, and times
   are never invented. */
async function fetchPrayerTimings(region){
  const url='https://api.aladhan.com/v1/timingsByCity?city='+encodeURIComponent(region.city)+'&country='+encodeURIComponent(region.country)+'&method=2';
  try{
    const res=await fetch(url);
    const j=await res.json().catch(()=>null);
    if(!j || j.code!==200 || !j.data || !j.data.timings) throw new Error('bad response');
    const data={timings:j.data.timings, hijri:(j.data.date&&j.data.date.hijri)?j.data.date.hijri:null, timezone:(j.data.meta&&j.data.meta.timezone)||''};
    prayerCacheWrite(region, data);
    return data;
  }catch(e){
    const cached=prayerCacheRead(region);
    if(cached) return Object.assign({}, cached, {fromCache:true});
    return {error:'Could not load prayer timings for '+region.city+', '+region.country+' — check the spelling of the city, then try again.'};
  }
}
/* Current time in the region's timezone (HH:MM, 24h) so the "next
   prayer" highlight is right even when the visitor is in another
   country than the selected region. */
function nowInTimezone(tz){
  try{ return new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:tz||undefined}).format(new Date()); }
  catch(e){ const d=new Date(); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
}
function nextPrayerName(timings, tz){
  const now=nowInTimezone(tz);
  for(const name of PRAYER_TIMES){
    const t=String(timings[name]||'').slice(0,5);
    if(/^\d{2}:\d{2}$/.test(t) && t>now) return name;
  }
  return 'Fajr';
}
function prayerTimesHTML(data, region){
  const t=data.timings||{};
  const next=nextPrayerName(t, data.timezone);
  const hijri=data.hijri? (data.hijri.day+' '+data.hijri.month.en+' '+data.hijri.year+' AH') : '';
  const tiles=PRAYER_TIMES.map(name=>{
    const v=String(t[name]||'').slice(0,5);
    return `<div class="prayer-tile${name===next?' next':''}"><div class="prayer-name">${name}${name===next?' <span class="pill ok">Next</span>':''}</div><div class="prayer-time">${v?esc(fmtTime12(v)): '—'}</div></div>`;
  }).join('');
  const imsak=String(t.Imsak||'').slice(0,5);
  return `<div class="prayer-grid">${tiles}</div>
  ${imsak?`<p class="small muted">Imsak ${esc(fmtTime12(imsak))}${hijri?` · 🕌 ${esc(hijri)}`:''}</p>`:hijri?`<p class="small muted">🕌 ${esc(hijri)}</p>`:''}
  <p class="small muted">Timings for ${esc(region.city)}, ${esc(region.country)} · Source: Aladhan API (method: ISNA)${data.fromCache?' · Showing the last saved timings for this region — the live timings could not be loaded just now.':''}</p>`;
}
function renderPrayer(){
  const region=getPrayerRegion();
  $('#app').innerHTML=`
  <h1 style="margin-bottom:4px">🕌 Prayer Timings</h1>
  <p class="muted">Today's prayer times for any place in the world — pick a country and city below.</p>
  <div class="card"><h3 style="margin-top:0">🌍 Choose your region</h3>
    <div class="form-row">
      <div><label>Country</label><select id="prCountry">${COUNTRIES.map(([n])=>`<option value="${esc(n)}"${n===region.country?' selected':''}>${esc(n)}</option>`).join('')}</select></div>
      <div><label>City</label><input id="prCity" value="${esc(region.city)}" placeholder="e.g. Trichy" maxlength="80"></div>
    </div>
    <div style="height:10px"></div><button type="button" id="prLoad">Show prayer timings</button>
    <p class="small muted">Your region is remembered on this device, so it stays selected when you come back.</p>
  </div>
  <div style="height:14px"></div>
  <div class="card" id="prayerResults"><p class="muted">Loading today's prayer timings for ${esc(region.city)}, ${esc(region.country)}…</p></div>
  <div style="height:14px"></div>
  ${duaCardHTML(duaOfTheDay())}`;
  const load=async ()=>{
    const box=document.getElementById('prayerResults'); if(!box) return;
    const cached=prayerCacheRead(region);
    if(cached){ box.innerHTML=`<h3 style="margin-top:0">Today — ${esc(region.city)}, ${esc(region.country)}</h3>`+prayerTimesHTML(cached, region); }
    const data=await fetchPrayerTimings(region);
    if(!document.getElementById('prayerResults')) return;
    if(data.error){ box.innerHTML=`<h3 style="margin-top:0">Today — ${esc(region.city)}, ${esc(region.country)}</h3><p class="error">${esc(data.error)}</p>`; return; }
    box.innerHTML=`<h3 style="margin-top:0">Today — ${esc(region.city)}, ${esc(region.country)}</h3>`+prayerTimesHTML(data, region);
  };
  load();
  $('#prLoad').addEventListener('click', ()=>{
    const country=$('#prCountry').value;
    const city=$('#prCity').value.trim();
    if(!city){ toast('Type a city name.'); return; }
    savePrayerRegion({country, city});
    renderPrayer();
  });
}
/* Home page: today's prayer times at a glance + Dua of the day. The
   card fills in asynchronously (cached timings first, then the live
   API) without re-rendering the whole page. */
function loadHomePrayer(){
  const box=document.getElementById('homePrayer'); if(!box) return;
  const region=getPrayerRegion();
  const fill=(data)=>{
    if(!document.getElementById('homePrayer')) return;
    if(data.error){ box.innerHTML=`<p class="muted">Prayer timings could not be loaded for ${esc(region.city)}, ${esc(region.country)}. <a href="#/prayer">Try another region →</a></p>`; return; }
    const t=data.timings||{};
    const next=nextPrayerName(t, data.timezone);
    const mini=['Fajr','Dhuhr','Asr','Maghrib','Isha'].map(n=>{
      const v=String(t[n]||'').slice(0,5);
      return `<div class="prayer-tile${n===next?' next':''}"><div class="prayer-name">${n}${n===next?' <span class="pill ok">Next</span>':''}</div><div class="prayer-time">${v?esc(fmtTime12(v)):'—'}</div></div>`;
    }).join('');
    box.innerHTML=`<div class="prayer-grid">${mini}</div>
    <p class="small muted">Today in ${esc(region.city)}, ${esc(region.country)}${data.hijri?` · 🕌 ${esc(data.hijri.day+' '+data.hijri.month.en+' '+data.hijri.year+' AH')}`:''}${data.fromCache?' · Last saved timings':''} · <a href="#/prayer">All timings &amp; change region →</a></p>`;
  };
  const cached=prayerCacheRead(region);
  if(cached) fill(cached);
  fetchPrayerTimings(region).then(fill);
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
  <div class="card"><p class="section-label">Prayer Timings</p><h2 style="margin-top:0">🕌 Today's Prayer Times</h2><div id="homePrayer"><p class="muted">Loading prayer timings…</p></div></div>
  <div style="height:14px"></div>
  ${duaCardHTML(duaOfTheDay())}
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
  loadHomePrayer();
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

/* ---------- Login role images (base64, text-only push) ----------
   One emblem per role, embedded as data URIs (192px PNGs, ~337KB total)
   because the GitHub push connector cannot push binary files. */
const ROLE_IMGS={
  admin:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAYAAABS3GwHAADWFklEQVR42rT9d7Ct2XUfBv7W3vs759xzc74vx36dcwON3AABkiJBURLloU1ItliyytIMx3LJU2WXZI+GI41dHpVGcnnkkccjeSyJooJNiuQwigAIEECjgUZ3o/N7/XK8OZ9zT/i+vdf8sdcO333dAAP8UF3ocMM559thrd/6BTInjzIUAYoABgD2/weAmQEiOGaAGUQKBAIrBjFAAEAEtg7EAIPACmA4EGmAGOQYcP4nUmHkZzNACgT/c9mx/H4GVQ7QCo7SayAArAjEANh/LSnlf7djwDn5fvkmxYCV32uU/xmkEP+Q/DzLIALCG2YC2Pn3Ej8P5wDyv5sY4EL7X+McQBoMgGwFAvmfSwQi/17YWkArsFIg6/wvUip+jbLOf8Za+/dLgLL+/bBW/mcjvGfl/985wPnPn40CQCB5TgAA6+L3+2dG6YnK1/jPguOH4T8f+M9Sfhfr8J7Z/0ytEF5K/BiZweTft39tLM/EpS9i/y7CyyOtwOHnymdG7F83M8c1ByKQ8t/E1vrPQj43VgTl5Dkyg0Bw8n7ko5ffSSBw/LkK/nsh75MJMAwGW79A2MVVXfuASFaJ/+HOLy5QejAk20YeIjEBzsqiks0F+d7KAZpAyv8Gds5vqvDJag2w/DtF8tn6jURaw79e5z/QsPh1eI0KDJs+cJ29fvmw4v5j/yH7D1YeJMP/Dmf9IiF5fyD/gGTDkrwvYicbwf8zE/zXW5tWimOAbXpv4U9l4ZR/DXAWSvn/5pS8tuw9MjNIs99IpACy/rVa5x9ototZlruSQ8MRwX/Y7BesUn7BIWyG8NmT/6awcJw8L4RDRcmzSv+K5WCIG0khbs74J2xchj8M/JMFLPuvl9/vXxuBw6ZwcjAiHSrxXTq/eGH983CyxsL5Fz4PZvaHd1jRBHBl4waDczAcTnrn/DMLu11ObtLywMH+xTMDTj5qAthZKKNlZ4XNAb97VXrDDP+G4q0BuUWUP1nIOjl5AHKyGB37D13JInYunfz+o/KvTW4QDicOyX9h+MUoH1A8DeNpBf/q4vGEuDgoPNR8E8eFIxs83DzZqc7WpYUlG4I0xZ8FsH+vlC0SkL8twmEiGx/ZzwIDVFm/iZQCk5zMluHC5yOfLSm5oYzOTn3/GlRcnBxP//BRxcVW+Y3tf6/LNjLkc1fpIJDblUludefi2iDnv5aVSreQlc9My0kM/zviJgT8Sa0pbRypQCC3GstrIXmOFG6C2rlN8TXGteGcX4MK8XY0IAJpuW6YwUz+BFLy4F26ksKJCZ1OgXi6kt/hROHr5aqT48CfuIgnPxyDtS+pwsL2J4FcU5blJPVviguVHlx8PQjXiLwhF08lDjcW5FTXCrBV2iCUFkI4I4j9qRfLpfy4CycZwS9+OU2hlN9cYRMT+X/vnC9RtIobjiCbmkheZ7hRZBPKomNFYFKAycs+5W8FF0595Z+RlEQItw+F90TI1zrJlQ85jiAnqr+4yZ/2Tk5irQFjpGzz79+R/xkkNz9LaZj+W1ZKhhtfNgG0rJNw+mYbla2TAzV95PkFwiSHJHNek8gmIyhN/tsVpfKYpQSW0p6lXAMDZFT8GUyAIVWv8VOpIzWXUWkHQq6xcHrKSSQfi3+4IDBpWXkuPej8umWWOhBgSjU+mLJ6Pi10lpIIWS0bfq4/ZXW6CcCxNmbHoEKDSfmrz1r/oLTcNHL0UX4rGC0nnZwicmL5DSX/LK+NFYG0krrcyaKVh6V1qo1DdehYFq8sCIt4QoERe4dQ/HMs3eS9h98lfRIpAkhLv+F8SabThg0ndDj1ScopqPT+CJxq/9KCw9mgCjit4s1CefGfHwh5nxJ2lCL/Gpl9SYe0+FlOfgqHq02bPlQD4XaPnwl8ucNhWYXNLmcfyefJzvm17OBv3VC2ye3CcluHzUTMMP7zJ6mXXDoYFaUPRuozqHAK+L7BXyeUru3QHFoARqUzKNRyKvUD8frSqr7ApNlSWsM5qXVJxZLEN1kWZKVRqhyYHbgwIKMBa7NGSq50ZwFbSamTbSI5+fzGDTdYvVfwG1KDQKDKxpsOkFszbAilAB3qWfj6Ntv4cUGHFSPlS1jgHG7gbMHFQiw/FpUCDIDKecBBFyB28TaBRTz54Fz8GWD4W9Cx//xAcuv60hMO8SaDY5C1YKP8CY6sOQ3np3O+LzI6NeHh/YbzMpSF4U2o1LSmUk/VLluOm0o2C8g/U+l14u8K5bSc9C52P9IAEcENK/8e5UYOGyy8VibyPQCFDlu+OVVjSIs8XGvI1lBY3PLBOfhbgaz1L0wWSg0pCDeBQmqMKSE6sUeQa7XW5JFKjZljuT2k5SstnHOgwqTrlJTvU8B+EceaXPvGN/QzlMqYWBIEhEpqdspuBVZy+lbS7Got172UQaFeVRQXUPj8fAPsYo3OUjoRCC47VWsIEHxTCjj/MI3vA1BZwFX+9WelVvx/x2DtN7piB7BfVKRMujUEpQL5w4id87+LSMoE9u9LDgyPMlk4qaEVERy72LPFc0pR7BtBHv1BZf0NCQYjHHwOZDMUkKVZDXW99EGxlKHUixEBDi6WyVCp/vfAgRxK4cbJwJbwNEy8vVQdzmJI46izHcwJ0owwqaL4i+NDIxUXKLS8+XhNhx4iq+GdnEKhSaXU6VO4iUAeTQmbUcnGUgqo2N8ClgFUQGHShyBNOYwCQ6X6XjY2aw1UVl5KxF7BcnX7+tOXapCanwTFAcMvRikvwoID+xOSoaSkoNS0WV9rc6Hi+/f9iQPB+c2Ul5xy6rLxpSdZC3byurSCEqAAWsWDhqQkC4ABshOYMpTFRfib46ED0v4oI/IoE9iXdmCgrPwhE26/AH6wSiVr2LDSxAbY0a+FBKWGtjgccpQ987hQHdch3eyA8LdSVlY7uVl0dspr/7kr6Rc46y7C3xnK8Pass00nVjiJw8nmWE5RuSoUJUg0bA5OkGjsH5SCMkYerlzZJKiHYynmVLxVONTLAnWxkcXLLjbmBP81ZABU8t9ib4GEOkjtTtpv+Yhqubxc4Np7jrdc+FmULf4AP2ZXNIF87xGvaQ3FDCfNlrK+9AARUOhUDoWm3mh/2lmbeoHsa+Lj0cZvAiuIkJZSx8ntEJpnx4dgzHQCKnluFMAEgXNZaf+zYxnkQEb7nyNYOoW1YUw6tcMmlM/K9/PZ6yfU/j+hNgm6ZELWb8hnrgiOKYILHq5O1QrHf5+AFbmuav1BRMLk90RkCYBhKyVO2JHSdConi0SQGYRhiQqIUfaiI+QkaEKsk+FPZ2QnsVYRZg11JYXTLTz0HIRRACl/KnJZ1ZrEeN0VGtTQIMvgUF5YaWjDa9UCXVYuoTcRLcgafbkqKWx8cCzRwAzn8qadQQEuNDo1b6Rk+IKIcrF1AmHmm4zTCUbkUTHnIt4eYN14loRTT2vf11QyaJPP02PpLiE90r/4w43T5lQq9RwswKMS1E3gaMoWcOyRHIMLDRWAAit9gAy+wiyFwQIGZLA0ZzWCLNrYO4GBoY3lSTgcQmPse5YcqJG5Syj7IIcRyXuWn6MELHHkm+LYl2TwqvFvgBLkRoBS8oGGq08h/uKwQQKSEQdTitJpplWa7sWGM6EqHK4qzoAtlfBqJ7/TD5kEmQrwX9jCnOH2pQUVABsDIhuvVrJSZ1ubbirnfAnG/kpnUjJIE1TrviYnNXfxGg4zkoAQGR2PF7/oXWzOWPlDyWPfKpZ3hEPDqHDWaz81Zk5DSWaXDZdkgQfIubKxjk9QrJLTVWVzBI51sQsHVigRScVhVFy0gqRF6JIZqmHAoW+RMsuxEyBDylyWHkIOVhdLMVW/XcOmIumJFHyJmr0Gkj6SjI6HSLyFspFMftOEw7LWKMe+klOFIeW7iaUEp5rUn0aIHzrH/iD7oVmdSqEDluaPpK4nTfGFMEmtG66q/IQJV771Jx/JgoonAXOstXO8OA6KAHBpwdp/nX99NsFshfGbjq0M5xKsR9Z6mJH9pDle69miTHCsNN3sQFamo4WOGzJCtZXztbk2UnPneHQ6DPOHWSvbQhseavrKzx5IG7BKPYIv/7R/j2x9WeIcKJ/ZyVwjDgmrbFG4QHHINqQCUBj/Wqp0mvrN7DeEHw7671HGSN/j10ekkYTFGgadTtA2ASLCrCA0znFtQMpeJ4WAY0G7lCc85EiTE5g9IESUptnxZ7pUFkf0J0P8DCnyv0zqsTTgkOlkWCw5nSDjbMRNIqd/mLiR0hF29NNdf1PEiWyYyIXfEybBBKCs5AXmmC2yYYg0wFqDWE6GGmriX4MTlCJMuiE1cUQ3tO8bKAySbEJAOJzWhGyKm0G6xvgJtfy3+LvLKl7zNWAgzIH58NAnwYKIfVGCNBL8q9KgjGQxhB5I+UY+0UpkwcaSLjSJHtFhlWHs8l5ZuEph4h6n0bFs0nIzyzMPyAqlgyiVPAJ8ZPwkck7Wlz+cyOjILOBA1cgAFjIqGy0I5UH52Qkc++FXOGyZ69SjWFikzZuu2NQXuECF8MNNf5XGAQVlg6CA3JjQ3afGg9mTlUhQI1Qu9QWUFm+AFsOHF8fvARkRxCeS1awDCl3rnpizjSUQJQKdgtLC92WYgdIyoi9t/CD8SSvlgxF+jvz+2qgnG8XnPDrIxqtNGEMJUVYJJo0cIaT3jHwAFYZV2W1IaavVKFnyD4oZXFV+8QS6Sny9WmYH4bmkCTMrgoJKU/zU8QnKllEuILemExSwMPGGU5azW6rGPMvAD0o9UqDOsIPTcrhJaZMgWKrBtyQlaX4bwrp4eMbPUFNCheL0TjZUjqIZFQ+82suMVIjA6TlMGiKCMgpOTiiKfArBzrUseIJnflr54AJsWZURC089AOrDKL6vqEkL1XJ6MKGJlVMjlhyWY/3pG7WwsQjE0jxVNlESZPAUN294yDIr8BQQ+XfWxcmoI4pTVAqwJ+KtD+VsRrLydSxnpw1ntSrlTyFQQdgh3E3s0iaOU0/5QU4oJRw2dIAaLdd/dnbv+D7FSGnIcNbFEg/htoi3gT+NPd/OycnuYskSoE1f0ulYYkL5g9MZT8TlGqCA9MwymBmccbcinJ76qzBDYeEikRaSIThynAhpPVE2KCThSbnwm9nVym2m1EOaOEQIJU6kqHooUmk/anehfHGc6r3Ay1AUT1omJATAOhCr2ESz8HbCz/XTXz/Y4dJmTUcaokFKnLgowsCJPOzIRMCwSsO6gACFKqJh/ElRWX//hiaOfV3KHFCMrB9RVGMNRvgs3jxU670CYOAMRaZprdbPuCeIN2I6hcMPC9Tv+/7IpDgOEMOALuwsRWBbeTYscSpPlB+gUVnFfkoFxIYTVh4JYypNflEY6RmsoD2e3hGa7Uj9kOl/oKvHM61isEnsdOdC/4QEn4eyJ5S5KhwoqUcKLE8PDGSlVThQXFZ+U/o4wyEaaCOp9kkHEAEwnE3g4onluI7TSnPKLhs3wy9uh2xkX2i/cMJJyr5mY+fAsP4rVeo3IjMulF6y6EgWaWT4KcpKBAK0NDjxeyAEMn8bEXG2qAAaVrIxTWwM/S2RnYZhbO9kMkme5+MyKgIFfk+AF8NNoOpoSxj55/g35UOtAJja8KGjDu+Ski8NM4V02/gyzt/IlEPJMs2GU4JyyU0u/ZdHsDxkHA4nBIauUjVaCzkAVSW0C53NidJGVVYgV6VqiFxE+8jG3tEV2YGoADSKDKZVcgBxZNI65188GV9+UWXBln1Jm82dwgAswrxh6BZK1zD8ciwwKMe+IjThhg6RTQKhLHXvXIPIOeONs2VZCC5x5I0GW+eHLVp78YycfiR4M2c7MbwQX1KZVJ86hqL6vCE2fZFIVfk3VxihCwvGH+jHlfUnh1GiM5APTGXDE6X8YIrT4vLXsE2ktFojmxiaVMO30zg+UDo4W/xcGzgGwn69X+N8UJTdyDkXnpAPJgMVpdYqJCIjJ+IeGiYNgUIzKwuOpX8IFA1uFLEEYmSHTTZwYxnAxcNO0DWEsjV0MyproEQME3kzoUAKN5uACqHv5IzjRFLGpqY4+3wDRcZmcHEOZFTOz4fCJDpDIxSHq1k+VM7ZmJxECbHpkxF4/O+wEdPNT6PalJUAIiOLksFDl+jB4UMLkBsn7nn6AkRGIFXWIy2B5y8DKK5kOuqclAKUGskgRLHO3xjhFFaUNdpZc2786R94QLHZpDoaFB+4E8w6nkYZCFGrlbK3xGkxA6g1l7W+MkPe/GwlqMKyW8a6KHaJPP0AB2ot1JAMpXHZUDIvx0TBFp93LE1kxiDrIQ7JAv1aSiWUlVBCbFS/kXw9Bwo1u9rCDSo3cv5GjCikSjSUMFsKJ3haa6jrICKVPBs0yuwjzm+yrwURDEvNGq8RnXDy8IuUUumS0J54FneiS8cOB8qBiGo4r7vYevpvGKXbCrCUaLsqlVqREKa0XO1OYE8TyWaczQXC+D0wISk8gEAhpqy5Zkpwo2Ng6GFLFYZ0WnBwRaCGEf4SxwdBKg3xQvlDzPmBlo44Ql0dlaEnVMNCE7ad6vtMtEI1WpAnzcnVGJpXGKGnWJGoagM00olHjkGlzWBujgOz+BxFbIOs56EgxCEId0hln3uCe1XlUvlqXWRysshiVeyJXAadpzkAhQ0eCIwUNgbHsivRWpO4hnPGrcr0K5wRq0kqjEpuOUVeRMQMo6ROzpsEFYZhzgmU6C80gkcgwmkTToccFQvXJgW9arZI0RD8vrRgSwJDUhyUOIhIhkVQEmYKBDDJ+D8nSYUHFF6bnIAulHBa1VRiFP5Zam+iQNVwQrzTvrwYVpHo5V9PfTBGmSopioFcXurI4lJp8lsbqt23HzLODwW0Q3QA6pBs8TA3PwAGYeAo5QspEYoEjXNZSR+j4msPaAg5AQTkPcfZQ+gXwvoIWt/sdAUpkTYi9RLCKk2vLd2MLMPHsJGcACGsRVuBuoYCRnnqvcCmtfdts0GYSxuBshssQuxay8FlM0o2SRMcBNtEafGHRRSaT87kcUKgoozbEkbMjiAEKmRCaznBQUBV+XpM6LCpVFBpBpQ9VAoc8sAYBcCK89mloGqUyENwkfpAgROvUNMkcKR6I6EnRvnFEGAzzgdYHEtAtiz9RsJUKS9zBAoleLFR3DiuTovmHPYN3+fYS4gjgYvSvCDOUqg2lPNzDgYaUuqobDgXaAyyUDlQAphr/KcgaVWcbsz4M1SgqlNGgRF+f0AGhXbNEP22QNS1AWIu3eTsn52fzvmyjQ8xEPxtpVzSESe5KXn5JHsZZVwfsaLILo2cHRvABAcY2MrvGm08rzvD60lOWjIGsJ4DHgYLcWoYrkKZUpLWdXcJkjlCnMiGAtCBWUPlgw1QvBJdgMBc2nCJQ56R1SohyCnfkHuagkx05TX4gZmKajBS5JEhOeGj0CQgTjZDnQYVoAnO6EgFgRGacxlId9kY3/m+iA7Rb3NhfpygZtRkBHoBp9qacnxCSF2RKhzhDPkaY/x7E6ZqLHnExcJF0RJF3XN086g8hZwCsJAT9GqKr4z4GKfBorgLoK5DpGK7ABlbd0hNhoQeMUSGK3yFMEeSwZnKoFBUvldgHfpLP4tQHOjuAsVrwVMzeD++J00RMPEXjAwxmAV/zRvgAG8dYiiy9kLQnDjGmfpfbu50Mkdhta7VcmFH+jNbFkywK8l8DvwOpoReBKzYyRWsUz0aiWdKRaQlKITiRhpWoMKILFH4QUE2lz3wUPqh8ogU51ewUuCm8gO7eHBwQn1YZiCZHUigFURCB3NtGEgBiiyUDLdQ577nlU/4HiWNbpBOCqU5UjJqAlsk5Z1KhxJVMvgqjD+Jw/vPS79smOnlpg7KBmhTJVw/DiPF0CCHeIOWGYFjpBKRjNnrHMJrY85dVRKLNcCaocSj1MxzTsdH4gjFMjgaPeioeVeOAOccXFXByfXowm7XFMXqtVktJ9IFBz1soE6H6SCH6yzXGSAUnL4z59QQqlCXydibg01LbEBdBp2kKxANj3JQmABq5XFmrZKySKBd5xwwqGTBU0K8fBscG+d82sEkbM/KJspE1sRxIWzF4FGUGxkgndQc+DG56qyGWMgzKsLAkKP2mSOPKeezkKclN3SNMkHsQKWtifUzNXlaCNalBRNUYVWV6CSVZ9Cyrr9OlUHAQf8QD8yMl++C/joAJ0I9J2SeUnCZegzZZBeJECKaEA50+ihIcnH9OGGl3vdHUQY4CHghQ9Gw0VStllQU1xsyBwHSOs0FKLtawmg51HyC50Z2npP1Ljs/UDbIaN9kCvnOEeACvBnsPGQAEhRjNZ2uQGouLNSswUpKCI6ojYfBdCwPODTIQRcsoqb6GJbr2uLAGQqNlhXGJ/u+B4WONInYE0QpaWK1BrsPlsOBcmJFYUQXgVp/xZGfkqBaGGkcnZiJhduqtGnRIufFcCL6qTr7hBXEjIzAVSW3PEVZZP1TSS8lTsdzS5o485FTO8hGiyTez9ePpzureGtHeW7YaAHVkbIzUndQdyaJKrUanMz19RxnK0ngpSLfQkQKnq0afG4QbTDyoRVRuqqgVZQ8xisu+OMEaV4kHwnUZnQykgr4sJCyOAi1y0wZFetmlYarYYEEpVq07KhTtRGQqsqKz5WG96Cy8X2o4HjH6XSmw2hLsH0JPH8w3GAIktcZKCDU1PdzoIIoJ9imiACIa0iOv5YDDaDmURSQNjEBC4cHSgseVOlZCcRHAs3G1x3qZZXbihy60QNSEg42rWtUbQq2MZQOzFDOsTYR7QqHRUKOKV1eRiV6swzeONiqFDqVPlI9qErmQwGx00rAmIQe5v1VwPcDzykvFkM/m4ze/OtVwZyIgtNBDl0iqcIC8zJx2rP6VeVM0CSny7kwUfkT3AqCg1iYQAZyWKBGZzpi77iga8LoRJFOXJwgaom3WpgZVJUflAUMP45LObpDEHKdg4uNOx2CK6OJmNGJYzSoZJHIZ9gw6TaIVoxI1obKl02+kcymYzZxk3IPrlgqNgs/tQaDhtY36JkyquayR9mCDQ0+1Q20kDmuIX6tjvpmT4mwAkBkTNDMe8cbadnEyg23fyj3tIKS90osclAnz5wEpXP554vo+eNkc8Q1FA9LFRGfNI3POP+KIs09TqSzGyChzgzFYeGFyR+FX5p0npR5Avn17eI1HyhxsVO3iVuTW/WBg7tCshcMjQ0KHbXGUeomoncyOhM6I5LdYpMs3p+wVdpQOSQp01POrQM5sxAQ0884zwNn6AFlsBrdNzFGw0TZJQ1tEtVk9XsYNkVDqQzmjXOCnAUZyGiRoCfIW8OkyW1pwQLDcsDZBdVI7y84J2Qifvc+U7lAJ86fc+D41+vhdCg4FQ0BPILlMjhTvlzK3NgfaF2ztUKhBRjIZiXhCnYJTKn9qcLBhKx8TNZmTN5/NvQ/nNvtZJz2yN1iIcOpXDAQMOkwHVYUdbGRd8+HOOWBB6QontgkJ30NVckGQS4v15TnCLlAN+ZkrxhNYlnYfSzObKQTVm88CS+4I0ShTm44RYlLktvoRSkg5VYqLgpVGJzhy1xzlIh05vDQhpVfkFrlFPXoBBHoyUwBrpT3btPghzXAZRiecTzVPAxYgcowaPR9khLYMEx4KVAcgqkAEvITcPZaU5zd9VGYIz46vmzRdSGO9R5LKLSUpC41luyHihTev1YR0iaBIMlxNNzinENF6QbgTBMR338ow02GQhAOuVFktBFksPOhgojgkW6/9JSKsFZuQReFG5yxMbk+uYzlEt0n/I8oj3LZ1USJhpqmooljTuLiFSp9jlciRFzDUVTPwYCWXRTr52Kg6DQcOeJU23A5ysC5cbTKXIkpgyfDZUHJPDZQuRGMAIi8cH9QxobTw41ycmc4fLTqiztPNgRT7QDwJxd5/XJZghR5zTayeURgN6hMW5w3hPlhgFQnh7+PzzeTPgZsP6JEkAGhdan5dTJLCZrrhvHPLlgxylS+hhRlRDnObsmwyZVwySgRhqIJQxwi5jd0bo4Qnvsh5wc+dJsEnYDv/5A1QKHOy/4KiiYKyIrgrZG3wtm/y24QBKRFCf044LXyQlWA4mRMHshbQW8aPzRrIxc8GskKnJVMsrKmWNRZcWfm0sDgJVQ7QQ4hItnklkG1UgiH6BCJ5WiirSOJ1hRlmZrYRgHVKOLi1VaAV+WXghZ/HxLAQDUKqFYjuTsEopkyIr12UMZ4vg8l1iXVanrORELZQsod6g7TMUJvlRmUpf3pYnka+hfKxPQsTM/8VM/ZsqHxD3BpjSPFSXaXuwcCHA+2vKSlzFMqmjVkJazfBIz7uIicGQBL+anCgoids5xWzHWxRtTr5jdnRlNG6B2Qrm/vHaMSWzIIFILELS+DKOG0cagW5JVKZWUU126PmoswVG3SGU9z8tdwnCtk7nMcFwTVhmXvR2CLvJ9Is0g3jFKidZDyigrtF7sMv0grv2CthULmohEWq9ag0N8VIqZ3MuKPzEqpfYXXQv4ByvvUEV8n+b5k+pt03Bzp3HldkLF5s7o6NZ6JFRwFKZwhQaGHyW9dacyVdXVLHCFW1si+1sY5S7DM55gDkVPnk2vcYXM2xiHRGQ59bfb3uc26CbWfC1hxcH6gdAoGd7PcLDlivuC6sSvSAIhJg0wBtmUkeMWHHq27qTbup3xqFya6lNyrgyIrqqdCqeGsP4lDvRpldK5+0IeBFb0P9zg0q9KMK6rbOvrJoWDTyj84UkW83ZR0bk548iogXqEJ1Aqu0OKWIBrbTPSjCg1oA0eADqau5MXoFEyfZFG4jHaQNAeU/l7eYxrv5cTFQBJLp2c0PKZDAgZFnvKR35xCQosqPZXMEUg+u/yWzT//QLaLHK9wuARtAct7DMNFSjAsDg/16JBZAgk3iFJlgmD0wPXPKDxvk9dORMlq3FcXaRTOOR5/2CRUPApUOK3zUkMhelEm67vwCbg0P+D6yUO5mKKq4vAquMbFtJBgYyiUzGjR4hyIxUvfspSZsuFU2KQUYUNWyGzVszyCXMl16IT0LgvWy0ZJgbSIxwUJojAJr6ooHVWNBpz1TtUqOmHI7y8KuMpBO+v7CGMAUpGG4RVqnOYhnCjXKX3g0OCX0gA91ebIbAoDV+uQtSFxnegY1Fgud/1D3XoxDNCC8W8MxEiGucTZzw0LX55txFcy1VeO9sBmrNLoI5rG4If7Uc4pJErQn+i6FzYAc422nOtE8/+SWuMQ9uBiZFItiicLpwjZALFGVVmsDtgTm+6/jVFTzIpxbBigxB4jNDcqvUISsT6R/3CcMFZJBjAkMsZgERJ7HqUQKhIOkU9hA4bfT/WaNlmGWC/28asEVFlP2yZAZ5+HK4feuUFpb1TrnPfgB0fnNa4q3xuVvqnUcpD4v7ysVOtCTkVx86ak4Q6vz8UST2XSQIo8HULdg6gm4slknrFWz/uGnKqsVIwmigd0FMxkVulhgh4njbrmds0ZklPvsTjd2IqQCkLOWFt8H9cpfze1ch2pVAozEkOH6qZ6VErW9EWPHs6EGnQocEJlln6uJnDI45I4grbvg/WKmanLzWuFekA2MP3qb6pm0SHqGCd0V59RkF5T4uLJFIpV1BCnEYLI5ZyP36H7xguc4eKAQoo4QsMAlYJjGy5AsNbealJio1S0d0mkQC/pk1IkNJlQntEbegy5aViSTpRkIHBWCgRwkTk4yoWFQ9G5zfcFWfkqN4jLT5bMKt0F/83YHKcFRJnVfDAa8HCl3ILiNcoZ7SMnUUboFZxUfJxHUXGq4yhPsKNELWWHnC2S9iTVehyPMIqHW5wD5A5hnDSdjEMOzjk3nA8pc+L1KVRcrSHEbQmx42ivUQtYiCVG8tZH5g8P8SitiWuzwjapAuq8fSKPVDhnvT1KcL+r7H0ZaCQU5LgvBA72Dy71J0TZww8ms6EMYgdFQcSjgIaChk5yP3bism28t08oa1h0ESEjILgeKBIPHueb6EJHRzhmByU+l+yy6bJWKbpIThUVGZpWBEzJyTlCgZxt/mygxFmqT7QYR6I3uIzSXVf+cRx61s9TjrMBcoeyeYINDicCHR+Skga4lWrDvMxH6j4qV+Rah1CnjPKhYnlkKET6iP1IDXXJkjiCAisfJ4TsKwoenhpwoiv2YXOurtSORlNioyKndG4XkmC9QzVmbhmYwV+H/kvi/5PkAIT3YZQMz5D5y0ujmqZiIFKeC5VRI0gSLYPLgcrqS1Ur80RcXlZ+/K+NaI/F0YBTaRWRGNHIHmIt+/5UEcgIKGErMAhOB0Khv1kdTBQxpas2DJ8ksZMplntKbg+OEDfVtAWhtk6cR3XIfeJ9ruxIXEs3LGcUizBbSN49yUaRcroyZ2Q9SSclTqYKsTznkA2Qb0pVuwHjbCs4kMtrdJZBYVgH9prgcDWT0Zn0L5fg1UuZ/JiIrsHKR6NSYFlmYQceXVEJQgxIgPZT1zzQLJ4wWnk7jECiChI4lzBrymYGLCBJCtpwkaRH4cFmw7JghuUYdT8eKZMCo1VRyA3LwYMAUbrojRRYsIoUqFeBbAXV8EYAjinZnCgFBYKToAQXXDjChZt/yEaBCwU+GHq8YKSZqBhi8KtA8TYJmgglbtwO7G/AbILtWSAqDqoi794lh4aoZ8gADzp0xHIuDVVUDz+h5Pef847un/pyXB9OFnZsB/K42dpJ548fFySS+cZFffYTUa/YeJN3wa4cuLJQRDDsbOKlRLRHnADignGHygaVoPegAwg24JTZluQpbSrDo5FNWmWqWYPe4yhbEkso9wWCZNiSL3HiiSIPN6irShcHNPEkKqu0iOX0ccEzSSnhkXh8Xw3LRKYUtqyWh6VE+6oow12iB66WW8UTMH3on071skxVdSjxlAM46weiCEc0EfCvkSHmVwKP+mzcbFEf4jBR0OQ6SXAhBS2oElcWrqqy0gd1+oAKToAS9GEPwaB5L5DdoMz1AyJ+H+rQed0OhWrGwskPqU7Jjyo0ymcWUtxQ3XYSNZQ7zbhitqhOt5oJeGsND1d1G2/OfGk4eahImgiSe1cu2AhwVjBFVUI5FsRDBQVPiOIB1+SC4eSnoBGQAVmw9GZUEg6RM0LTBxpqDMXshfzBES44Q8SEEvl7W0IrAunCexlZBlUVoDSUYpkF+lTCeBDJ+a9lKEWy0FSQNEZWpFgOsgWTlbimoFPUYJL6XkhlfuZhk7d9UUgV6uTRHBbHEywUnGOwraCUgSMFxQ4MB2VUtAdny170r1Pd6Q6ZGygicCl+SpyhRu6Qa3YGK8ZpfWDsWltjE9SntYeoMM6mljUL8og9YggPUbkuHdE5I1pR5vr23OnvkKrOZb/HIBDYQm3O7JM4stsgGhblLbZjMFc1jhBngvkIyGQp5zX5RzjZFe6rLTkLLCKlpafI4KvAS0HKxoqhHdnQJPBMmPwHqQsDJ170Xj/sPyillY+OqSyUrTxc2SiksWS/MUhJtK2DLnT8fSm+zwvKvTCIRaUWnJUDhTiJP8OY3ysTZE6AhHB5pJD97VEo2MEQZGUjKyk12cJBgYoCqnKoDvreXEzpqAwPVuDsHFxl4SoLavqQC1c5gVNTwjuFVJ6IgVANhPD8f4rGVhSCOZBCzWs6CCQH7bywjtoSEfTnlIewoFWI0LUpMYgc6pB0kOuGKKvczAH1pCCKFQokCJxhONBkxXgosDjjFE7+36lQZyfUQQXL85jSLp9VFrYdZYcO9aA4vp9sxpm7WlzEhkBliNNUWY2nouYgWf1QnFKEFBjWgLIq1b6aay4L4QYimeS6cgiNAmQ0VKOAds4Ls+XnavEi1VoJ3SGcXNoPAssKDBbOnoo2jEoFpESLkwFHZ2TjKGYqB7EIic+oE3RMGT8lRkMnWoc20ErDliX0oPLvSRGsj5pARRAPVn/DWuFM+QbQI1POhgqS6wM/nRkZ6EyamGVHB5q1IwFaxY+fq0p4XypTDt7fO0fUnlN6DWf1PNu6KCqaCMjn5+Dis0u+oH5gF1CtUMbFJHrHtRvUUJWCzEIDG3TLlHV+LuRghVE1xIkgDHUoC62gjJ5AWbwlcukiJ1eB+z4ZijucgwkWe50qFdojKjaFpymp67g2Qgt1rYouCX6D69hsesakk4Ed+/KGDahy0OL/r7UBuUoejh+1KyM5f9ZCGfKbIjpbaMHt4eFKl9mayLQ9WJREVmTcKMmvJm5qo+Cc9f6aAJxysIEiwQz0h/6nGA3ryJtUiGZDa+2tK52DsxZGJsoBIXIswzbnvHF2KFkV/K2o/EZhmSOEfopziWqh65nO1ltVco7wULJez72TakhRbq1ubeLvh4Y/Js+nxoWU8vAzc6ZI44xBTHEexSEIRKodJ/2LgaTEhwksie14tEIXKDFZoIjYwDqP25JKE+PKep6K0akJizYpJI1bNsJ2kkwvIK073LzU+NUKVAQjVRdhSqLMKUBYrSRTVWaKqSTBYVgVRaIQSMi3YoYS7g41xH2uHEKZQmBRP4ZXWsEQQSvt0QS20Nb6kkh7TYKPD6BIjvM5nB4Fc4HQVbqkCw40AQUYU3jcHzKwcj4d0jHBki9f7NBCtRogZthB6WFRVfiqxYkTM3syHsEDBa4qYRTBGg1rrU9NjOCNZ04qgzQoo0yvEUT5KncJFqsTnVmkyCEZrSaZ7yOthRM5LHyqmdgiqb2EHMpZeQ7KyIfZANYFjpnO5LLSHLM8V19+prguOER/W5PMnVjSWzPljPNDlHiZBKcBsY2vlTQCo7rD3Xf+8/MVLbwQh8xkNs8oOMTuC348yhTRfAlZ1FA4ZZxcm2wZpJOkTkcLQB81BDgPF0pT4bUpGkr7WwKWoUoL3dJQyvhF4vxgymg/BPMnvYJmhnIVyBBUUcA5h9IxykEJV1ooo2EMod0o0CwUipZGoQiFBFdY5zD0KmUMSoteWWFYWVQD73WqTQGjNRqFhqOBd/Bggm7438WSoeYCNl4Y33SXFbgq5WAwko2hYK1LMDAArvyt5FyFEJjEYllCLnOACw9G0iOTf5AAJUJG5EMGYDV9RibxjLAz1bPSajB31jAzyfqkui1jzSw3aq1tYjg7m8yPQWC2ngGgyJ9PoVZXUN51LSi5cl1poEFYjoSoGCoXnJu1qonoPRxZ+QUlfHGSeM9gZ0fMYJsIU7GRQn1TQBzZvMFo5g6Rw3H5a8kgWxDDsfXNrPVhzTpMPoX16Q84Cy0EOSoMyDko62CaDZABlKug2Xk0SJpiLSL0wbDEcGjRcg7TYyNYnB3DielRzE+MYnZyFOMtg5Yp/JJzjKqqMKwqieTyPy/UA2Xl0OmV2O30sLrXx82dAyzv97C110e/tCiUQtE0IOfLGBBQAaiEYqGMkbJGaAyS+B6DzEGwUsYoZhgRCCmmOFdRimpACLNLzZb0dBTKNgpIVyaJPNxTIFPmRQ00R4F7YPaSzkyzXJb6E2ZUWa6xR8x0sklHImwmD1pXm2JzNPXyDoMmxqKG0ka8dVRwAYCM2VnE2CEIIUjxApclh69Eh5uaUfkQYrIJp9A1waa4lguUTQwzPWoM2OasaQuJg47rpq9I+tGQVUCZca5fFEo0Or65VQG6lDpdGQ3lLIzzQy2tNRQUtNYwWmEwHKB/MMRYs8Cjp+bw+Ol5nD86h3ZDo98fYGOvh5WdA7z37h30BiWGZQUioDus0B+UmBptAiCs7x5gtNVAu6lhqwrNooGRVgNHpkawNDWCx09MYWK0gX7pcHV1D2/c2cZ793aw16/QbDXQamhoa33pSlqsUyv/lJuNWOaENadCBkEGUjjrF4ZVKum85XMPjnTx1tU6yj9JrNVZrPoS1J1Kozz3OFq/Z04jlDEFYskjvaRikryAzFY/hGBnFG5X2fSahYUaHUly5pHOJtIMkD53gtm5FIvJnBybg+mV2GqEQDoKVnSBOqF1DF6LQcbWga2NzVDuOkwh9bFyWY5TNjjRKkMOqEa6QsZdSbbpLrlTOMnjLS1Uw8SegGzl5XZwUEqDCoKR5lxr5a9COd20ImhSftJLFtoxdLOJRqsBbQj9gyGq4QBnj8/hU4+ewoUj0xhWFW4sb+HK8i7urO+g2y9RaOCjDx/F/kGFK8vbUARcODqN129s4DNPnMDp+XHAMa6t7eErb9/B4ydncWv9AMOqwumFMcyNNvHSlVV0h4xWoXBkqoUHlyZxemECo80mrm928fuX7uHde9sgpTA60kJZWZSDCjwcgrWBhYK1DCvmUd7MwS9S5/wBVTkHtt44zAWEU2Y8ZBm28kxWZ5PRFzF8PvOhyCvGIZ0IZzlp+XOCn0mQgC8xUjfXaITmNvhScXKKVkTiLCEmDVbwUS2bO9Az5Hbj4PQRyqnKSkKMGF+x+Lr7OizBiyERnpz8krDAsqlj8N6UpFeBMkN2l4tBaZlgN2VOWU5KNInBDJ78fMjMKNp1c0bPDlYc1rMpc9iNsigeJYa1igjaWVAp1AUAiv1wSkmrqqGgyY/KiQlGEZrEGFRDlBXjwxeO4IWHj2K83cLle9v4Z1/8LlY2OxhUDh++sIRCKyxMtvCnPvogVrc6OL/YwMJEA2/c2EDTAMdnRnB2YQJf+u5tlLbCZ588gRMzbbQLBaMYT52fx7HpEWzu9fGFj53Fr79+D4OhxVizgV/9zi0UhjA7MYIPnZnHn3vuBPr2KL56dQcvXt2AqyqMuAoleaqyhkUFB+UcKpkLsLOptLEM7ZxQMsLJSzGk2qHO+Y+2+SaFc0dCWo1/VPN3yzhjYkCTmTDwYa5Y0CropBOgzHaTanMGWT+F8cZqFfywMeRURN/aoCNPhENnrT/4XFV5vFgpuLL0C1essbk2IfanvYsGRAlSy31zas1LFmIHa5PyCJmPftD25hwVcDZ1rldHOaOZcqvBqPQPjNFAG/Anu7/IjJwoDEUMLVoArRSM8hQFj+L4xrkQ4c5e7wDPnT6Cf/fTT6HXO8BX37iK166s4uziFD73xEk45/CVN29jt9PFwmQT7UaBylb4zW9fx0PHJ/Cxh4/g5r1tNBShwQ6KK8yONWG5CQNCAcKIIUy2DE7MNPDSe6t4584e/uILp3FiegT9oUO/qnByro1PP7yAygGv3drCb791C0+dnMYPXVjCjz1+FL/28jW8eGkVo+0RmEL7iCx2qCxDM6GCAtkKzjGsdT7jLoMiaVhJ8LmKvHsP22qQqxKXyiUggoEanz+ctogeqekQU8iIblk6kS+rVWZrnwytPJJH2WCVak7dka8W+szc4ULQyFqfUIWUIOWT4kkrOCWTN5NiMcNY3jG/b8BDQHr82e0Sxyd8TUicCZ6dRkNZCV4LyY8uZAZz3V4ls++gzKXYBbcE5x9MPO6DF651MsNQnobMDkob37xaC6V9aaOtg9YiSlfKbwZSKLSKE/6RokCnN8B4U+E//amP4fTCJH79pUu4eHcV+z2Lp88u4ZMPH8F3r6xhYbqFTzx6BBdvbWJppo3LN7fQVIQ/90MXMNo02NjtoTcYotXQKK3De7d38NSZaUARrtzbxrDyh0CvX2LvwOKTDy/hqdMz0Fphe7eHU/OjWNur8ODZOTjrsLzZww9dmEO7YfDqrV28t9rB2fkJ/JnnTuHTDx/BP/nmdWx0hhhtFhgMracvy+fjMu2ADqUuUrqlUh6uhgNgq0jt8BNbP8uOCTKUzWwoiXeTHY7OVGlUG356ZI9SMJ/YWIZmhTOQgw8LETOtr+IgmpFAxoySEcI/KKPxc6aW0zQ7+fOBqkohliYy54IdIcXwNgRbjny0R3Qf7IWM2RlPl9BoR7NSqjkIcB55j9zmDoKrZ1mzmmpOZF56qcNFAqW1hy11AW2UIDdAAX/lazF61dZBOYsCDqYwMGDoqkSDge2tXTx7bhH/2U9/Em9fuYd/8MsvYmW7g08+dhK9gz6WJkexMD2K333lJsbbBc4dncLrV9ZwdG4c+70SK9sHcFWJlc09vHV9Da3C4OBgiIZR6PYH2N7tYm23i83dHgpD2O8MYB3jxvo+KmtRlSUu3dsHMzA5anBro4unz0zj2uo+Xruxg8dOTKLbH2L3YIDnTs3j1Wvr+PKbtzHRNPjZT15Ap9vDxdsbaBktZY9v+J1zQOlkVhN8i6oIS5Iu/LzHeZQonMhMOk2I5QRVuWdSlnZTt9Q7lJXGCUmMxDTtyYgkudP5cC1HI0m4SnUNACVNCh0SSOWGXjUHDAF81QMnONjrw7kYLBYVQ5Gnx3VDUlXn4weEh42KV5uLDRNFOoELEkTHnuordIpAHAsC5hz+jG8sr/lUbt6avdEQf6n8VU+FgSoUDPtNZDjwgjQUA6QcikJDGw0DwDgLbTQ6+z184bOP4cMPnsQ/++IrqAYDPHB8HjfXd9Dtlfjc06fx4pu38MLTpzHW8sjLpZubeO/ONtotjVajwMLkCE4vTOD8kSkcnZ3A3OQYmg0FQw6GCLaycPB/X1qLfunQ6w2xud/D8lYXN1Z3cXujg83uEJ1+ic7A4oGlMTx8bBwOGtYBX7+0iseOz+Dlq+vQGjg3P4obG130K4ef/tApXFzt4J++dBPthoGrGBUIpQKqIaO01jfCBNjSgk0Bq5R/XdaXxix++2H0E0sdzhG5wBjmRE2WE56z0DxQmnp7+apKxgWS48xCoosRrLloH5n0U2J2A2kO1h3yrsp2X6DgCw2agus1A6TOn/AXTXAv0wpKG5C1MRs4x15DDhMFDncAzSzDOZu5pmmxoMss0kMzHGzyxGnOCRqkBOt1meFtjUElarOQdKJiw6uigFqRjpg+OQtlCmijoYUZqg1BFwZa+UGXaSgYo6FIoQDDFBoDW+E//3c+AcMO/93/+nU8dnYeLzx+HKtbB5gda+GVK8tRATasSrSbRvYm4SOPnsBTZ5dwenEC2ijs7A9wc3UXN1b2sLJ9gO39AdZ3O9jb76JRGBhFqKzDeLuJhekxTLU1FiZaODbbxrGpNqbHmrCuwvWVHbx5ewcvX12LVOhO6WCtRdsUYGY8eXoCq7tDHJ0exXdubOPbV9fxH37qPHSjib//xYtoao3B0KIEYMGohgxbsUybPdO3Yo8YsfPPxZZDsPLCnooz4VE0XeDIIuAgg60EAQzzGZUhjFmSJEIKfdAilDZxyCgEc5P0ji76B/khXNZnCtzJGZWyJsIK1ujiHhgd/7QC0dljQRWSrhyTIkUpG2RErFdsEsMUN0QYxZC8zN+T8r6AM0MtTckjpsrSwPPJYcgmy7H+QNgzGqyVXIcJs/YojnzwVQlVFCgaBgoOxjporaALA0W+9GkWBQhA0ShQNDQ6Bz38zS+8gH5viP/nL30Ni3MT+LMffQA3Vnfx9bfu4C989mGs7fRw5d42ptsNrG138PHHjuNPfOg8Th6dxvJ6B9969x6+c+kerq3sYbvbR6Mo0G41QezQbhocmxvFsblx7HZLOGuxMDmC5a0ubq13cTD0CE23P0B/UGGspXFuYQzPnJnGc+dncWJ2BLc3O/jyWyv45nsbGGtqdPoVzh+dwtyYwS988y6eOTWBc4vj+J2313F3cx8/+8kLGB9r4b/5zTcx0mxgaBnVsIStHCoQLPwNxtaitD7RmUnDVRXscAgqClThtoBM+4PEMfSClavZzdRMeTPdQjRP5oQkBQpGVPmFBjlT5rGEoXvKiYv2k5E7ZtMtEE2+SMLehQvElY3Dv5BlRnTyCAcfFi6txO3UCU6H9QJhgBJqcjZK0hble20edZkKwABfRilsqOmrhA9TRmPlLDmR8tfh3CEP/gS5emRHqA/WQTe0n5oCfgMo58sdY2AANBsGSnlMfHe7g7/+hRfQamj8j7/2LXzmqTP4vTev4/PPncOJmVGs7h5gaaqNV95bxub+AT775Gl84XNPwjLwa9+4hH/7netY2e6h3W5hZqKF8ZEC8xMtdAYl7mx2sDQ1gsXpEXQ6Q1xe3sPN9T0wA2cXJnD+yDjaTYPV3T62uwMcmWxjrKGxujvAVneA7f0BeoMB5kcNfuSpY/iJD51E0yj80jev4XffXMb0aAMfPjuN5X2LsabGeneAL769io89sIgXr6zip545ico6/HdfvIixsRGQeJQNrIVlBe/U4rlGrAlOadhhhcqWgDb+VgDBOp/kAus8a4DZi/mDjkCrGg2Z80MvZga46Pvqh1/W92+15MwMcBHXbDJG/t7PkbxGONjDqGixT1lfQjGWK4BCglDZAJWePMIopLkZhghSlXxC2UVyHBHd9wI5hEO4HN+X6ybTF3OWmxunhIETbsWdWcGP8YnjiZHCFnJ5Ze57Q+In6U9/JQ2zEYKcaRqYZsM3xNbCaAdTFP7EB2NQlajKCqfmJ/CFFx7H+GgD//U//wpOLs1As8MnHzuOl966iaceWMLU6Ajeu72Oxakx/NxPfQTNRhP/4N98C7/76g2Mt0dwZGYcYyNNHwZuh5gda2K700e3Yoy2R7C62cE7N9ewsTeAUhrNwqMlw9IPqGbHCzx0YgaLkyPoHvTRbhAWxlrY7Jaw5DlDB4MKq9t9dA4GeOGRefyVz14AyOEf/u672O4OcGp+HLs9i7dubeG580v4+nvLIN3EjdVt/EcvnMfQMv71q7dwb2cIEtTLgjEc+rqfLaNUXoVWlRZVaWP2WgUCs+/tnPX0kporR8h2u4/bm7vSpkBrLlQsf/LE+ZqLtdhjwhgPoYpLBRSAYZWo9CGiNdB1kCWfSs8JoYeQGDL43vPscSYZJEXmpFHJNSyb4rmsw4j0h1wmJ4s9ZLByfotkdhbB5Y2lMeUQrSosRs5ypZiSvV8soyj59Cgpx0iJx4tz0NrAGAKVpSeitVswzqHhLLRyqBgorUPbAI+dXcQPPXEap5fm8I03r+K7V5fx8YePYXaijVcvL6NQjKmxEdxZ28PBQR//3g8/iZ/6sWfxy7/5Kv5fv/oKFmcmcGJpGls7HUy1DfqVxfG5SWzsdNGzJeamJ3BjeQfv3trC7sEQzcKgEI1zFswDkPJT3Mphot3Ag0cmsTTdxMFggJYxGG8arO/10RuWcABmJ8dwc+0AKxu7+Cs/8gB+5oWz+NWXbuBfvngTE22D2bEWeqVFZ2jx6PFZ7PWGePXGCi4sTOHZM/NY2e/hK5fW8PrNXRw4oMGMwihYEEoGrDTpdmh9LnFVwbKGYwfHDBvy2dizYh2njDcOssQsSivCQFVGTyg8gxb6EKByeAOozL49zwwW6JNCHOoh2CYBJ8JarRxsMDIOjtbqgRMMx0JaU4lnEYXkKv77FLmDFLMZNLpOrhpTh0jZ+O6+BotxyhRGsMqOTbjk07pDduSUHCMiX0fpaDirmEGu9EJnAhqtpndk0xooCthhH9zvYaRZ4PSRaXzisVN45NQ8nLX4zqU7ePvGKtqNBp5/8AimRzXubXTx8Kk5/O4rV7A4NYHVzV383E89jw8/eR7/yd/9VVy8s4tPPXUCDeOhrbnxESjFePfmOlZ2ezh7fAE7nT5efOsOdg+GaDcKaEWey/89/ijy3JdBaTHW0njm3DxmJpq4tbKNhdEWHjkzj95wiIEFbFWhN9T4/Xfu4fSMwX//F5/HmzfW8P/5yhWMt0ewdTDEC48cxZWVPUy0/ADzW1c3sLk/wCPHJvHMqTmQZryzfICXLq3h9uYBurb0zNGi4QVCUp6W/QoODMs+xccx4MjnOrCtxPkyW6DMdYG6VAUQTj8ZnSgMeZhI/r15jKysoYAqBVfsaLqlVd3FJJDrpBlHENgEUoIWZZh64AR7b/2MRRdqsxBPo1QSQ+R+/zbz4yexyQ63gxbrQ6OTYD6zx1bCM2cJe3NllUQyIk4PU0QOgRzay/90sM5g7wKnlYayFmQHfqgFRs8CbCuMNAscmZ/C2blRPHp8Gg+dXkS7aXDp7hbevraCe+vbsMyYHR/BA0dmcf7oJN6+voZLd7bwM59+ELdWt/Ha5TX8l3/+E3j64dP46b/5LzA5PoGnHjiGu5sbWJwcwcp2H/1+ic39DibaIzh5ZBZvXFvDd6+sYrTVgNZ+YsmEP/AfpXy93R9UePTUDM4vtLGy1cWwcjixNA62wORYA3udISbHxnD57haW1zbxL/7qJ3B1vYP/+6+/i8dPzeDkzAj+9bfu4OhUCx86M4nb2wO8dGMbnf4QxMDCRBOPHJvBg0enUVqHi7d38dbyNm7uDrG+20NnUEGTQjNmeDCskogr8VOyCEGPDC5LwfF9rhcC3BjQoRCSJzV84J7V7HMir4sjnyem/UQjMdkopY2yVs6F+YE7lNEI4iEbnAwLDaLzJzgaDsWhkkoJ41kTG643xbkNXeqoczVYSCT3odm5zyRFvyCyYmtitMR6Zn1CoRNv3CUkCIX23psCQGtJh9REUOzkAlH40WfO4NGTU5ibHIdpaHQOBrixvI13bq7h1uoedEPjM48cwaMn56C1xlffuAF2Fs8/cBSOgZGWgiHgN775Hv79zz2OP/nZJ/BT//m/wOL8HCbGW1je2EJhNEYFI9/plwADD59cwO++ehUr2z1MtFuwzr3vAg96W/d9bgStCJ1eibmxBj7zxFFcW9kDQDh7ZAIHvQFWdvsoqwonZ8fQObC4uryJX/vPPoMvv7WMX/zmLfzQY0tgdtjvDdFsarxxZx8buwd44cIiWClcXOngqxdX4azD8Zk2HlqaxIm5CYw2NAaVxW6vxMW1Dr741gqcKMcqkCBCFP2ILPyB6aoqGRMEO5vAMeK64i/MCzhLiM+5PsSJBuF7BymXlF8vEfaPQ60U8Rp9IIT3RFr7DRCT4/3BrdXM5M+D+VBYQpBEIkbs5MERJJqsGJOae7AExCeYnca4IJ3yA2I2sYs3T+4ARlneVN48qyDQsBXYVt6XU/gq2mjohoED4djcBP7Tn3gav/6tS/j9i/fw8tVV/MY3r+DlS3fw0Ik5lBXj4WMzeP78An7xq2/DOcZHHz6Ky3e3sd8fotAOu90+XnlvGY+dnsNf+plP4a/9P34DujGCZkPDViUeObOE3c4Af/lHnsDuQR8ruwd45PQR/OqLF7F9UGJspJEIZocWNBGhrBz6Q+t5R/TBVwM7oNXQ6PQtbq138MlHjqI/HKDVIPzpj57HN969h4eOTmCr0wNphfH2KH771Vv4a3/qCVy7t4NvX9sCM0ErhxsbB9jsDPHR87O4uLyPr15cw6ceXIRzwE5/iKNTbfzqd+/g2ze3cHl1H9+5vY3NvQP85JPH8Ma9fexXwrNyQmeROFS2lcfqZcYTLRCDRptET5xTo1VOc1e1RjqZ6WaJkjkSGJzm8iEpJaQxN+BlmWURpSEpZXb4mmanfj7G9+RhYtIUh5pM5aELGRstWldTMi5VMcRMOvjsZwU3CJIUEm9NKOWXTSIKT8BS6daICjMvZNDkFVFKEYwKVAc/d5gdK3B8solf+Mq7ePL8EfyJp0/jydOzMFphbbeDY7MTMOSwND2KW+v7ODE3hpmxFt66sYGJdgN31nZx0Bvipz75MP7Sz3wCv/Lbb+O3Xr6Jpy4cxa998yK+8JnHcWdzF3OTbfzSN97BleVdPPvgKfzWS5ew16/QbhT3ney+pCHs94YYDEosTbXw4IkZ9AYV+iER8/AtkUldC6PQKy1ure/hIw8ewds31/Gdiys4NjeJ0bECjx2fx7/8xjV89KFFvHN7D2U5xP/hJx6BAeOV65tY3vb9z9ruEA8uTmCnM8R+3+L84ihWd3sYaxms7fRwdmECn3/iCJ46OYWDgcWLV7bwwHwbVzZ72B9Ybw8vQnnHoVwOk3yT4qIk0DysJQ4D0rAIYzQqxZMeVqgX0tSGqoSU8lh+yFbLSEGUu3O6BHuSy3KQQdHxpGabSwStp8Z/vpa3qrMOPjTF4f/JD6AoD3imzOCUUqeex1VSCJ0QZh9JAmFwiqPC+KFWjhzJwIsQmdZ+/inIj5LbSRvP+SmIUEiHPTs+gucfPIYbq9v48WdP49dfvoyqsnj8xBzW93p44MgEvnt9FUdn2vjUo8dQaIUvvXYVVWUx2S7w0y88ir/2730Kc1Nj+Pu/+CL+5ZffwQvPnMV3L9/Dyflx9MsKrYbGtZVd7PUrfOSRM/j6GzdxZ6uLdvP+xa+Vwv7BEBMtgx964gT+4594BH/mY2dx9e4+rq/teWbk+22AQ/nWDaOw36+wudfHRy4s4cbaLrQmtJoNrO0coN1qYHXnAE+fm8evfecm3ry+iZ989iR+5qNnMNZUUUSzsnOAx05M4umT01jZ6eGVW7t46MgE9kvgmdPTuLfbx3du7+DTF2Zxd6eHJ47P4J2VPez1ShiXzIYT+9cPzqKRlgApwaKm5ucpMbkR3AjOIs7VKS0S05rPfygGCyRef4idimIbroeYqOiYLaYHLlM0GgXD7E9s5txFOYtKyoUsUrq4eBO4qB3mYPaUSRk5ZgmLasi6pO/MEmBCr+DnCeL44CSIOvjvGO19d8LNwioyUUk2JcgLO5Rs0MWZCQxLi7tbHYy3mmgoYHmzg8kRg5ML4/id127gxXcLnJgbxfMPHcNPfvxBnDs5hxu3dvB//kdfxrcvreD0kWn88IfO4fbqFj718BE8+8hp/Le//E089+BRjBjCqflJXLu3hffubWHyfWp+RYTNvQN87qmT+OFnTmF+1L/u/9M/+jrubPYxPtp838WfxEP5EIfRbhjcWO/i3bs7OLkwif6wwtLkGC4ub+DPf/oC3r6xgXdubeDTT5zAjfUD/MX/4SU8d2oKf+HTZ/H3//xzePvONn7z9bt4684W7u1W2O1bzI83sL43xNpeH5NNgze6FW5vH6BihyPTI3DkYtgHi0EYi5ZAKYJlnWkFJNQ6WJo4J0J7r7Bj5UPRSVi7eYRTRC6NEdqyixG9yfYwy0HPh1LBSSPcQMIlCocL5dJaqWjYMQyHoYA4OHgUCHXsNmC+EYMNJkWCFinUa7Gc9ZeZrCujxVLD777YEDOAgTRPRvm/ShYTp0IyAnzKij8Ekn05gjuB9f9eiWqpVTTw5o1VPHFmGj/3J56EdQ6X7+6gMArDqsKpuTF87smT+PijJ/DQiXn0BxW+9Op1/Nf//EXcXT/A2WOz+NTTp/HuzXXP2Dyw2OgMcenWBsphhYI8g7LdGMFXXr/2vg2vIsJ+b4C/8uNP4pGTU3j10l00zy3ib/2Ll3FQAdPjLY+nf48/nFmRQzbB2EiB165v4UeeOIb+sIetvQ629np45+YmOn2Ljf0hpsdKuKqPjz92AssbHfzVf/IKTkw18eNPHcFf+NgZNBoGV9e7ePnaDi6v7mOtU0IBuLa+j4+cmsTHz05is1virVt7+PSFJShiGNFDW8kzi2HfAXEJDgxiZoUiywYoJAhkaGPYeFBvxc9Lqg4XzWwDJ0zXjMTy4K8YVBO0yQTAUOKgxTJaRcOxIJwnRTAUFr9Ajwgne4BFkTpyWD50/bkYSVTTCgTdZwh8DmnqWiV3r6D4yhMA5XdAeyG3K/2kTxVG5g5WbMvTXCBaEEqtaDRg2EErhUah8duv3sTCRAtGEW6t7+PC0Sn83b/0aZxYmMTOXh8vvn0b/9NvfBcXb22hMA2cPjaHmZkZ7Ozt49KtdcyNj+C5C0fxtTfvYMgOF5c3sbQwjZXNA5AqcGN1F6VlFPr+smen08df/vEncGpxDL/18hX86Y+cx//wW2+jM3QYHylQOcZ9flG5gDz3uueUeaWY4Zhwfb2Lpakmdrt9PHx8Dqu7PRSFQVMrnJofx/WVLbxz8x6mR9t44swCBmWJf/rNO/jHX72BB46M44UH5/ATTx7BZPsUbm8f4Od/7V28eHULc6v7GGkWuL3dgzaEQntETGvRfgQtezCocpU/2GzIMlPRYc45B2oUcuOLUKWha9JHzjKjmZ3PQM5sb7I0MTFHTmooFsNhzty7ffObQlDAAff3pbwqDNywBFcOPtrEiNWEFdfcGC2Zpq/x64yOMUShMeXa6e8i/cHVSHnJlIiNShSJUOtnA5RoQ26Mx4q1kqAMvzm1MFa1UDa08lexFjp1q92CBWN+agznlqbQMIRyWOLI7DiqwRAnlmbwt/+/v4df/eZVnFqcxpHZMTx87ih2O32sbe9iu9vHhx88irmJEbx88Rburu/g3/3kA7h0bxtKN3F0dgL//He/jZMLM7h+ZR2tQtfqfq0Iu90+fvTZUzg+P47ff/s2TixO453bO/jutU3MTIzABt/LQ9FL920EHAr9lgXTKBTubnZw/sgRLG/v4jNPnsGN1V1UDnj8ow/ijVvLKLnCpx45hbvre3jj+hqWZkawNDuGkUaBg4MB/udv3Mbf+Y3L+PRDs/gvf+pxjDUUPnxuAZ1eHyMtg4mRBq6td1C5CoVR0K2G1PQS78SSN+AcVFWh7A8AY3xzDAYPSomPQsw+CCUNgnKLKZowo6oS6hfoDYEOo7zvVMixCGBKGLJRlm9Mlb1vg/lq3SbeWOHXlmGjYh3vrypd+7CRR9QDdSvsbFgRzUyFNhERHMv1iB1D0Wg193hkdnHD1DYGFFxlvZ2g8IzYWijFUJWFlotLOfY3sVgZagK2uz1cumMxO9YCuwpDW+HM/ATYAddX9vHDH34Q4ArXlrexfWcLsxOjOH1kBieJcP3uDk4tzKDVaEGbFt64tYXXLi+j2WjgFb6N+Yk2yorRPRii2TC1DVBVjLmxFj799Gl8693bmBkbwdxYE199axnGGO/l833w/7wT5sPPA57s1x1W6PaHaGuFL792FRv7Q3R7FR47NQOlC4w3m5huGbyx38OzFxZhiHHpXgdXux1MtxUePjqOh0/M4Nq9bQwdQ2vCjfVdEBF0v8RGZ4Be3/pEG+dghMVoJIPNQUE5r5121sGInsBT40VIEyKn5JRmeLOqWpZDgMpFHBNgdRKXaw5WkGC/uHN6Q3B/kNlQiJsirYQzRIkvJLqBYMBFWvuQvHidhGCM2JUnC4to2ccZ0SjchUbFaJxoOsspmILi14krWKj7MxUZxeCJQ8Hbwi5NGK6CNtL8OgcaWtEJkL+SSwfbPwDZEros8eT5I3j49CwGwyHevrkeda4T7SY6B31sdw5wZGYUZ5amsbXfx8Z+F8em/WT1yQtLeOTMIn7/jRs4eXQBH3n4FG6ubuLswiS+9tYNjLa1r/szqpNWhJ2DAX7sw4/g0q1NGAVs7R7gxNQIbq3tolmk4Rcx3nc6TIcCbvPFn5yWPSvzoF8BtsLx+QmMtduYnxrFy9fWsLffw2efOIH1gz4uLu/h2MwkNjp9jI8qzEyMwZDDrc0u5ibHMTXajPj+4lgTpxdGMWI0Li7v49UbWx7zLyXzgBQqG+jHlV+YRcN/AEJhIXgpalTvZe+DskyyWMaGW0FlVolBdqvTFDgOsyrRqYQBrGwiF6Jxs9y6uOBjaDlFtxMo7x9XT30PKI0SjJeQWZxnaeOhRyh0XQoX4lMpmTAxEqkt+PSjqvxuLktwWXlfl/BiZfIb+EYhskhLnaiN9p6eWtobY6AbBXRRgJoG2miQ0ZifHsczF5Zw6c4mOr0SH76wiHZDiVGsF4YPLbA0NYGGdnjszBw2d3voM3DuxDRurGxhWDk8+9BxKB5geX0d2/sHePXaMs4fm/Na20PxLo4JI80CZ5fGcdDt4OjMCLTW0Iqxf1DBKA2qf9q1ha+QUty/79UgHkNnj87h+sourq5s4/b6NtoNwocuzKMsh9g7qHBmcQL7wwpD63BuYQIN5TDWVH6iyxCqM9DQhKdOTaJQwM2NPXz47DRmxxveB6nh+UG6MF5EVDT8FL4wcLaK7s4hSUcHx42YHeZRwPBXyI72NvQWKigKY7PvSXe1RDDO8p1lAQckMvLTQgJ9nkthkpt31ClEmDR8sxNFTnDRlSuE8rBXojrZKdjzB0FyFn5Qc3DIaMwE72oMYzxWTMZrQY32NGzj3Ysh7susfQPDYvungkdR+H3kyx0d46wIpvCmsAvTo2AivHNzEzfW9tBuNDBitLcJj87S3gbmxOIkCA5Lk028deUuzi5NwSigcg6bOx1Mtgrc3jzA/PQ4CtPCrY0u3rm9iVZW/hABw7LCkek2Gpqx2RmghMb0RAFdNASSywKcVd0W/jAcGugfDlyPkZISsWk0rq908M7tXTSKJo7PjOLG6j5mW01s7fWwvNPB7ZVtHJ9p4+76HlrKwyAnFye9BeMwhGQ4sLOYaBmMNhRurHVxebUL6xjz403oQsNonzyjwCgUQyt/+mql/VBSGzkYISZrng/m/wpwuBJRi/K3hdHybCnTmXCMqo2kSq2iHJYCy0CSQ/PY2rx/cs5FZZnLjdasS8mjAAzLhwAxd2W5yqISOBqSJpGBEmgr0J6R2VtEi8R8OOEozQ0yajRnZVEYW8egZTjAKnEbE9NUawH2HCElgRNeyB68ILXnBQEoiHB9eQvPnl/En/vsw2g3DK7e2cROdwgts4zSOpw9MoGHzy7hV772FhgKF5amcGxuDDvdCjfv7uD40hx2Owe4s9bH+ePzePnSMm6t7QMgNAtVX8AglNZhcaqNjf0e5qfaGGsRNnb8rd0wCmUWQn6YF3M46I1zYUnuoYoUamcd442bW7DMODk7iidOTeLN2xtYnB7D2cURXLnXwUi3xANLkxhrFXj71hbGx0bw4TNLaDe3sbJXQmnvcN0ZWKxs9/CxC7N4cjCFvV6JG5tdfJq8hUx0znPeV9UUBbiqYIxXlHmrQ/8cgmv34VxfylKFWKqBPLw6soyjGoxifxCmw4Qk06X7vNez8jJY+cutAStATGFkIObEGMt5221o5dl1YccFWSSlSNO4kFnSVQIBzrnE9c/ecDDXjgMKLSe3jLmVEJhcCJALznPwgnUCSwgcxNpExtRG7Au19v6WYnrlbwHPCCXn8FsvXcKFEzMAE9a2uzi1MO6vPqUx2R7B6lYHl25v4cnzJ9DvD3B9ZRvjrQJ3N7p47PwRbO11fbPbr1BWDstbBxgdacQgulozSx6nH283sLHXQ2ukgZILDK1CfzDE7EQLdzYO0DQqBbnlU3h+n0lwbgB7aDgWvm+kVQBEWN/rw7pxsHOoKoedA4unzi7gzVt7aBiL1e0unntgCeWwi8v3dnBtZRfH5qext1/BsUKrYfDOchcre0NU7HB5pRMZn4XW0PJsq1g2O++rqhS09YefhdeGq/D5OI6WKwBHTyklxl3RzQ9hzSlEtuVhp7jskA3+pIxDifESagJRjnGWn+y1B8JVEg6bB84pLcjgvpbbSzAlSCpa2Kla1k2a+gptgjJfeM7DJSUbi8UfPsCs3hw20xIEZFWJn1ChPU0aHLXD3qvTW1oQPCfIaA2jPdd8ZrSJx88sYGykhYl2A4+cnIXRfjKttZGrktEsFIZlhf/fi+/J8yhxanESihz29jsYaxo8fW4R3YOBV0gdWvyHEZ3KWpxYnML+QYWy8qfnymYXT5yZw0FZ+TIO9zfAH9gQA/WUFTmMnHj4OTk1+xXjYODw+MlZtBsKvd4QnV6FkwujMXXyl79+Cfs9xmir8BkDlqMvrFGEBxbHMdIsMNFu4MKRCcyPN+BYSh1FwrrNkDqjQc7fukqcBRHNxyS3QYWkSCmBjPY5OQH5QRpcEWXyyUPmuiG/LNJA5QCNyaYxRyzZ9FBm6hy5bqJLYCIoBG1mOJNC3tX7oBFBdUOHfBtZJ0ev2kAsRAhlmbIp4FZeXFlGikS4PbyoV8chh+9ZhEUqH5SKvkXi268VDBhGE6w4WpSOcW99H/udA+ztdXBnbccfLvDOB9Y5bOz28fqVe2gVwLljMxhpakyPj6CyFW6t72NifAxDR3jl8jq+eXEZzab5YAozC315KD6ktsJB9wCdbg/d0uLxU9OYaBlfLtAHT34/CBXi95kTRE9OxxgpNF65toVXb+zgYAiMtkawsdcDD4eYajcx2i5wZHYUS1MN3NrawWZ3ELOHww+/t93DXs+bc23uDVFWFgZ+wq4V+YmwMTBK+QSckNQpcKjSkpqjsgM1VBRBbw6v1UBVp+FzzRf0UARucJ1TaeNAqoeUOywkuFyQTxnkEGDWQLHRysOg3paT6l6NwdPTsY8piidefRwdxtOcJf8hi6ep1XHyNFl56xIfXE2A9kZNKTzOZUM3ikqgMPFVtgLBx7Qo46OJtCJodnDCDfeoHuHY/CQeOjkNtiXevbkRgg3AzmEwqKDAOLs4jcIUqAjYPajQHZQ46JV44OQifvOlK9jtDlFoQlHoQ4m+h5V8jIZRuLfZQaEU2A4xHBIWZsewvLmP7tDhP/ihR/D3fvVVHJ0ZQ5UbwtYGQBIimDF0B5VFoXV8BvVyKfHoHQh3t/u4uX6AsVaBTz92BLfWdjFVOjSaBjMTLXR7JZ49NYebK7e9Kot9qekYGG1pnFtqoyCDd+7uYrs/lKrVeZYvM6ySMtMBKB0MgCEAMkWcOvk8NG+z7ioPl0b5a2Wj12cMt6BMPXlfxgSQgicy0ytOiFGeYVYLW0fyEfWZJi5Z7FAI0CbUu3CqhxrQITNTiCsY5fztHLqTETUycUNwiVakhKxGYOPRHyUkOq5sJMLRsJRmmwR/Fk0C+VmDFkTI16CpXFJEMOL6MN1u4PmHlrC10wUz4/FzC2iIZNNDcyWMAr55aRmvXL6Hx07O4pFT89jc7uKhU0v4zZcuozesMNFuoNnQMTqEs/InBF6HBVkYjZVN7/DcGTBWd/rodLs4NjuCd+9s48hMG1944SEsb3X8TEOwb5VbsIZsQikpt7t9fOSBWUy2DWygDH/Q7UG+2R4dMehbhy+9cRdnFsaxtneAMwvjOLc4gTdv7+N33ljGaFNDBUNiqc0fOTaGQgFb+z08d3YKk20DpTVMoX0Pxhxd+gjOU9FJwSgSyNOjRbC+UYazPm0TEqI+rKIPrOetqPtRsEPWhyk0IwMk8yokhPeFMt0lyk6A1RGjUpOm3TOLw3BCU2xKKE9rUUng4p16GbW8eJe4K/nAoxaMnOXKBiZpLLdCEAOR94lUENtDWexVGUObiTK5XDTl8tRZEEMpDa0JRUFwzmFusomycnj9ygqu3t3BRLuJdqvwmVkgKM2YmhjB5549j4dPLcAS4d7mLmbG27i9tou97gCtwkSjKHZcb0Az1wrONdKO8eqle3j+4WMAWzxxbhFb+xZLUy38+rev4EMXFvAff/4xHPQH2OmWMeBPaf8XKe/Jv98vsX/Qw8/96EP40aeO4t5WF43YQL9f6Bxqo/+WUTgoLe5uH2CqZXBnfRekC5yYb+PZ84toN7XIUz0Hp10QRhsGV1a6eOvuLhQqLI02fJCf9Fukdcy40BGfchI6blPQCftnF0JI4gIOPQHlaY8cD5WY/xv6yOwzJ3dos2cWngTy5MhonUh53laaPNcOL4aKBqRcHzQEgywqjP+B+S5ymT156LAdx0XgGZ4uSt6ii3CYHeRRT6CYUg5jPOcnjMatjYOMGKeqUnyDgoNWXgSvyDP9CgmtKxTh7vouSlvhT3/qAXzqyRO4t7GHrb2DOIF0pFHZCnMTDdjKZytqMJqFwU7X24YEPBmM9+XkHEZunGOMtRv42tvLUASMt1v47pVNaLIgN8TDJ2fxm9+6gpFC429+4Xm88OgiCkPoDkrsHZTYPSjRHfib6SMXZvFzP3oBP/X8CfyvL96EVgW+J4GC7399igi9gcXkWAvDQQVnK8yMN3Fipo3KAmW0HGd0ehU2OwN86OwkfuzJRQxLh+XtLhrk633TbEBrJXQv7wuqECSGBGUIpDnaXHp/Viunsvj1yOCULGcJP8nrMwxMObNLT8ZtWUZyPmANDAZBgVjEVVRocTjJxV7pUHdggdCzK8ZlvjsxxU+a1JCyDTEyqnG13SEPc+cbVcfJ7i52Buzi+eHAWUQOR7sUUoG956OIIMns3t3ZN9eGCJoYmgFjPDlOOe+FTwrQ2uD3X7+Oc0emUJUV7m52cHRmDHAVmB0axQiqbg/fePMaxkdGMT42gp3uAGx9jQumzHLvEBWBP2gBsuxlg1/88iX873/iaXz32j2UjtBsFbh+YxuPnp3D1bV93N7o4JMPLeAzTxzHXqeHnYMhlFKYHGlgYaKJ1c0dTI0V+J+/cg2v3tjB5GgDtnLfYwNkafGZosxohc6gBMGh0IR7WwO8dGkVWhsUhcGg1/fWOxp4/eY2liZbaBTA3e2Bj4NVDHK+DHXKN/q+d5USVFI7lUDZ4QD2FYUGtPcCdSlFQ6DMLBcZSWQVglGQoWXKhvmBqym6wrmtZPGH8AslYXhU56cnN+s0G+O6h0pec0kN5VwSqORe68jTua318JK18b9xuPIyLDu8cIgFd5jeRv1mGIaFwt5Z3zQ59oQ3awFbRqorhRgccX/WzkELvDk51sLZI7MSj6Rx9uhc/ECUxChNtAz+o89/DJt7+7i5vIZnzi3BRitY/p4n7Qe5PDADrULjxloH/8tXL+LRk/N45coGNjveA7TT7WFhagStFnBtZQdfe+MWBqVFtzeALSvsd3v4+ps3wc5hc8/il166hbFWAXuoaf7gfZCFxsnLrazFRx4+ilevrOHynW38pc8+hMkWRTlqKGyPTbUl11vh2Mw45sZbcMzecMD5fDJjCIpcjNPTgvYpx9CukiShSgiU5AdjpECV8HhipjPVfPzDgcd5uCIRlM3WnExyWZKLKMymcvmlbD6OWncVm4nkZh24mSH9TyzjwtCKw7BAkBoKiexEPr08s7YOMUe5uCGiN1mDmCe9qMgIpYhjKygJrE7TO5U7QRsttGeCbmifuq48fUIxYCopiQoDYzRsWWFr9wDtpkZZVtixA0y0TTSNIaUBVvgnv/0q+sMKD52cx4vv3MGR+Sm8e3NTDiiui1OQDGI/uBLxodRj7QLfvryGQVniZz/zCC7d20YHwPaBg6EuptoFDoaMx87OY6fTx8ruAKONIdoF8JGHjuHudgf/6IuX0CiKZAz2PuzQGCHFuJ8aoIDuoMTS1Bi+8e4yzixN4e7mHr558Y7MKLypmPKLAfu9oY9UdQ4Da32whtymBQ0wtBU0iwZbKWjNsACUE+c265m7mhRQOR/HpEOXn2WDZd0sOzo0/MvTTzKk0YdDyJoKnkIiynIhA07UYJUX6Xt2M9X7Bj4UQxcIS4GNp4L1iRUKgkxvSQQtCN78yLTD4s2fe3wmhy5EbTGJkotdaow4bD2V7LbT9+hYIzp/XcDINE8pBS3RR7qynq8iommjlV+EzSbOHp3GqaVpAP6BxDgmx1jd7eHaygb+3Oeewd31HXR6Q0yMjmB5s4OmBD7XReqUBT9/wC0gIIKzDpNjTbx5exf/4Ne+i7nxETz7wAKmxxooK+D2agfDaoDlzS5saXFkvMATJybx+JkF/M6by/iH//YyGo3i8DO77/eG11UXJvnvaRqN5e0eptpNrGweYH2ni5987iyurnRwb3tQA/cYBK0UTi+0cW5xFO0GoXTOl57wMKjSCix1feDgcxjFKh8yxeIdy8FZnOqOgjFegt9vtpHhv5ycnyONQlBIzqFQpaLNSfCviid95WKZhMM2O0Qw4fT32V+JDu1CUchJWuYyYytO+ampfm9o7yPqfCqhR5RSWniN2sfsPeBlpE65ualLNADF8MmOwggNPBLSBZQknKiqgir8BtLsx/PMDqMjGs8+vIT1rX1MjRd47NwCrt3diRK5clhiaXoU7WYD/+r33oRWCs89dAqvXVlFf+gwUig44APJagoZ6/ADSiVrHcZbBvsDi//2V1/D+aMTeOrcHE4tTqKhGIUMISvrsNnp4/fe3cAbN7bQLx0mRjyBzuUZEPzBZU/t9XGiG/dLh7fv7uC58wt47942/tU3LmFuooVGw6GyQ/FtUrBscX5xHONjBnsHAzx7agpbnVWPsIWDkbxuQA0rn5ipFIx1GAyG/ndWTk5nn01MYhvvYUknZghUo6/l3qEsZmfBmVAhD8PwSkGuAp1Z1UPVwy0ZiXNivVhZMWjjqAf2kaySE8yioKGQ9i3fEOHLIDY4DG9m1tc+Sktsz0M9L2e7fz+Z83NSvURkKdCnwezT2uNIwY/XVWBOMkMVhcee4TwfRZLZg32L1j4A7cjsKApD+PbFO5idbOOZB4+i3UyC7QoWpxfGsdUpsXMwxKeeOItvvXML795ax0izmVLI8zLjfZwb+HvoeZUgQ4aAyXYLt9cOcPnuNTQ0YaRlYEjBMjAorfgEKYy0Cowbjr5ClNEf8mHZ4c0QFXo5/wWMkYbGxTt7KCvG06dn8N3ra6gq4OhMC6vbQ4AJpbNoGMJYE3jjxi429vv4sScXMDtuoEAotM7YMQRFGmQ97KmNguYCdlB6aoIDyASnQJ+94MhTVkJca57dW3fBSJPaELQX8o1Z0COqbHaq14PWU0qTkOfCLKCUtRmIh64CkYbBoEx+6tYPokjG1cG0iMlL11gdOmki2UiMXsvK7zQdrkJXw2Ih01mqZUsFHxkJVFM6DjZ0sIzWnCaMReHjPisLMh5qE2aJ7wfYgtijHSubXZQO+NyHz6NhFO5u7GNnfyjqJIdms4m7Gzvol8BHHz2Br79xDZfubGGi3YS17n1r++/P038fYQvSUKZpFFrNZiz1SgmwLgqNVuGRNSvGAe/HCfqgf/7Am0AW20jT4NLyHoalw4fPL+Dmxg5Wd/owysTA7v2+w1a/wnNnJ1DaCTjnsN0p0TAKSnsETpNfTEoxDBMq76sOpQxIe22AX7Ee7VMOcOLbRNrAVmXinXEa+tUEVuI6zTFwNKRbCptT2MmEjDKN+5mEwXGOxJco5ApEJ+uQEpncGcSeRMKmoSUFMnsxkYiUlU5OhC+KWTwwfYaXUlrG1KIhDpPhQktgtUpXVhAt++sjc7tgELSImbV4SjpoHYwFLIqYAElinQIY5Qc3L71xA0fmx9A9GOLWyj5mp9oIgTiTrQKbB33MzY7jjSvLePfWFqbGW37xv59OF/UMrD/IZsgXZPwMHcOQwkFZAkxotwystagYP/A/gZHLDphoFbi+vo/JdoGlqTb2DnoYa2tsDDzq0zQaF+920OlVGGtqLO/0vARSTn8PQbM8kzDX8rMUWJ8rQIVKtGMAipyXJgYrExG+15REnKXDh4oguKVoAVysl2XGZBfHCVThQ9dx/GZEn1sK8HrlamRLxeQ7fm8+K36cAugcPk1IjK/IWn/aS9BysFR0PpkieQXBK36i67MkwignXG3h9evACLQWKIcyRlfC8pShV9jNZYVCKNYk9T6xRx1IeXWYMv6WGBtpYGJ0BIOBQ790WJofh9HKX8sgDPsVlNGwlcV3r6xiauz+k/8DDW25PlX8Xsa3kVLCyTFiq9PDIyem8cSZWWzt9Txq8r/Rn8C3tJYx3mrgjVs7MDLVH1oWkwENrRUWJlroDx06Q4exkRZGm4UfEip59kwp8Sjqcv2aUKXP36JCJ6MDoadoZ8FlKXlglLKAgwViWLCMxAkT8XtMjxcgJZLiIMzOqpLeI9sLmSE5hyAWpA0RBsBGNRS4dGHF+zdKOuGq+eXCwZNRZaxOGWAoiasUEQwY4NKKbZ6uBSVEQlf4sYJvq8y01DkLRc7nUwmSQC6wQH3Ys3ck8LUdaY8XKyXTPRniOefA2gAMDMrKW8bAojAKe32L+ekxfOfdu2gURfLyzJRGtaTzQz49xN+/JKmdxpJCv9sZ4jNPHMNPPn8Otiox1gC+9s4aJtoNn8DCf7yroGYBeIhS7LEOwpu3tvDYyWlsd0pvq1Q5OOswFLGLVgqObbzBFftSgiKDU4Fg5XSVB155V2jSGswaVAHOyeYhgjLe1cqF1JYQlyQaD5aE95AnzJItTdoHuHjLQ5leZRG60DrLEAuW7IfUo8Ykm85QBilAsdJAo/DXs/Y5wbVcg8CpC7YmlGimMNp/EFH761U2Ifkx1Gp8GOYKfA0+NLBQMvkN1hZE3gxLkW+4mOOoQSsFxWmQA8dQTryW2KLQgigRMD/Vwsx4E53uQD58i35pcWxuFA1FuLPZQaPQH9jMvt9Cpz/kGiUiDMoKaztdnF1s4/PPncLf/sVv4v/6i9/CJx89hjMLbaztHWAYYqp+QH/4kGiH4fUPt7d6aBqN47Oj6JcV2PnF3i8rzI4XWJr0KFvpJFfNOUG7hUXpBHjIaMwkwAmqSlRbHh73ohqJVdXGm1S5rA/MJ7QhPEWy5pT2eoOA/MT86MzyJAZ041CwSvhS5ftXv5E8fd+vXQ1DVjpukxYAK5XLL5IYQ1OtB6CkAMnyu8QOQ7DZ4PyWD8OgfAxmZJEGboYIYyz5JEdf9jioClETAFIwIuEjpcEmsfxIJ5GEJkarUPjQI8exu9/FZNNgpKlxc3UfUITBsMLp+VF8+bs3/UV2qEz5gZYgROiVFT7x8CI+9tACziyO4zdfvo7nH1jE+GgDb91axV//s0/i9sY+vvrOOr5xcQ2thsnMXX+wf8JjurPZwaceWcK7N/0MhQh45NgYpkYb6A0tnj03i29e2vC9VqH9HCA6lAeRuaB0hkCVt9m0TsoiUXhFY1pL0eSADUcuGKlDQ4GoQExiKhWAAUrhjSFaiQ9lir0f6h4rFeEisVQThocVqGGSJ8shmw/OZlnBM5SR9AHx5M9CjX0J4cMtEj+FxdwqM9CCSoF6LozkWSJW/YvWYn1IppBgMwtUPkWGjJZ5gwRjCzelMAZKAcfnxqHA+PprNzA53sbjF45gY6cHWzoYTRhWjDsbHRijYsLh+8GLf9w/xmjsbHfx6MkZfOOte7h2r41PPX4cl+5ugwA8ffY4vvT6Hdxe3cUzFxbx66/cxolWgfIHsQGCvQjXJYYNrbCycwBblVDkUDFjYkRjerSB12/sYr0zxOefWsLcWAFmT3v2w7awxuQZyyIl5xEfZQFtNJz1TtIsMC8LgTKS3GK2F6c+QKkIfcZYLMu194HcS0jKLkV0/+0tCaMxS5pjA+ZLLKHdGMpgSlIUjUdjVE2gqxIyueShIIMgZUzxHCneNIhgwPCaLYo+LtFcV/gS4uyT6tbKAgJ18qCECy2xQoJnw1SWXMoIdv6B7e33QAR8/OmzKIzBxu4B9roDaKNQWYdmw2BytIWVnT4a+v3ZnX/cP1or7B0M8PT5OTxxZh6VdTg+P46X3r2LjzxyBIo0vvbWHTx0ahYzYwaPnZjAhx9YwLt3djDWKv43uwWcA5raL1QHoFAa+32H3Z7FEycn0RlUcMxY3enh0ZPTXmRUG1yFU9ilwSYYDso3u5L6yM7PApi8CoytBTPVYnxJoPQQwxU2AWezgdzqvEa6JNSFWlmWXPzSfC2HSNXoCpH9EJc5w/GhJjBtBMpvqUhsCiqyZJtOkVkaJnXxe1vNSNgKV19wAoubw3lCGpOCG5QeMC0a3mhL+0bc1RiY/vhWsvmCWeubl+5iamoU2/sDXFvewdRoC2CCMQYHgwoPn5zDO7e3U9haDqX9ABb/dqePTz9+BJ//8Bn8m29cxL/ziQfwpddv47PPnMWXXr+J/hD4U8+dwG986wo+8/RJ/OMvXsIXPnUev/fGHfzOd+9hduz7G+h+v3qH36cZt+xwZmEUnQFgdAOWCEYrvHlzD6dmWxhparxxc0+sJz2krULjm9s1kqc2sDGpHystXFmCo4LNN8pOG1GNcRqEMtemwewcOLgTBrrYfUMRqsHR+TIgZNb7nCjWcSM4GwlzBMAEu+h4xYi6P04VD28CpEUS7SwkJCqyEAN3P07o/EIOwmyfFeUyQYk3UoXyrEMXay6hYhRhKu0TIEl5L0pSRWaQK3MA5YdKxmi0WxpUFNjZH2C308PU6IhXAAEYaRS4eHsLi1NtTI02MKhcSmqh76l8/J5OztHgiggHwwqPn5rGn/7IGfyN/+kb+JHnTuAbF+/iM08cx9feuIN//G+vwhiN8SbwuedO4OtvrWBxcgx/619+G/+Xn34aO50hXr+5i5GG+kHsx/jHOsZYU2FqbATLndKLhOQEH20ZbHSHGHdNaE0YbWqvt9aeouB9jTiKk0IgBQNQpvDqLzEvs+L2QKxEN4xkcchCjYgblCJaFEokprwaQS0dpqYZOOyyF5GpLJI3XHsAmDRgKymBChNPaJ/27eK1E/3+wz9zFmCdB2McejHRx5NC0B187d4w3lrJWhDb7OryzW3gvPiaX8NFaFgikMgn/XFIl3EW5IJCiWKWR2H8Q2sU2ieRkB/YMAnVQ8bhB/0hLt/p4qkzi/jyGzcx9cc8be9jaBJhUDlvlTI2gp0Di8Vphc39HtqtAu2mjiXknbUujNY4qCq0R5qwlUN/WNXg8T/sZny/ck4pwl5viA+fm8PdnS5ajaaHOoVCrgNurwhGUnq0EBJzBCY+OWujM7qzQ/86C+P9XMkr21wQ3bPzqZNie84hzSWcYA0/h+JhGSuL6LJ8SDyjcgPdkFOX3XphPURZZO0C4cguNjkDz3fJps6poPeZhBLlRjjysFVS6ARjrGB/EAxSM2OklENMqZEStEkzQLaCMSYiAY4Ap/0U0ZUW3GxEwYQLKBVHvTMUMWzpUJUlxiZG0K+auHpvE7OTbUD7Ef7M1CjWNgY4Nj+Oo7Nj2NrvoyEHwh92Yb0f0jLS0Lh8bxe/8HuX8Nd/+ml89c07+NADR/DylRV89MEFFI2HYC3j+XOz+PIbt/DU2UVsH6zjr33+Ufybb93EW3f3MTlSvG/W2B9mM+Zcm9IyZsZGcHZxEvc2tjDRHMHurhVPJYXtgxJnFtsYLQhrO4MoRfVZcb4ESsaAFH123HAIZgVnFGzQ/YqegyoHZR2c0hKu4cX7gWnIWYJQJE5qnfhAhfiAhvB1odBHm37K6DJBopWVfpxR+YPPLGuSeYPzAcIqCoZ9UnzwBU27jqIbQeQO5T4t4TIIlOmwqLVOLg9RzkgyMBE8Nqa9h5Nc8qGCeCKnVYvdNrGLu5OgYtfvS0uPaReG8cwTZzE/M47zx6bw7EPH46TXGI3SOkxPtnFteQsvPHUG1nK0L8yNe/8gHJz3bzQZ06MtvHVrF3/vl1/HZx4/iq++cRfz4+P43VfvYW5iBMfmRvErL13H0blZfOfyOn7osSP473/7It64vYvJ9h9t8X8AGAQQobQWn3lsCbc3dsAE9KrKT4KVP+EfPTGB03MjmB0fwbPnZ9EuhLAi+VsBcQ/IS82nM9DHg+GZdZn1iYouDd7BTyUGcGiAYwCGipFIKmyCCMJwDe5M0knxHuXkH8QZOhRDHBUlxgMAhcorrpzElMI6z5dQgbqQOT+EE1AUYlHhBSUpHlL/Ch8cisBVlbKi8swnUfIoIilTKEMDANXwMTlU2uQOHWqcZsO/QWt90+ScdyTTYeP64dzc7DjYlvj9ly/jW2/exPRYC+MjDTjr0GpoVCAMrcPRmSZWNzfxJz/2AAaDISqbBXD8sQB3X29Pthu4strBxdu7sERY7wzxycePo9utcGe1gx995gRuru2hdApXV3dxc72L8ZECzv6gFj/BMtAdlviRJ49hr9PFVNtgWFaiGfALbnxEY3q0wKtXt/H7by+DwVicGgFpQgmPPrOo9VhsYFzlg6i5MCD2g0jF4gAehqFNE2dLMTJXa6BhogYE4vARFy8AVA4umu5SJLLx/akiMiGm+jML9ifR1FluFnaepTD0WRiRhhzq4xArn698DtZBIeVFRNF+OCbubJlHEMfReIhMPUR/DS+0tL45iiEYFL0fSW4HttY358L3cARYnaxiQJ7s5cTwqj8oQYqwu38A6yo89dBxPPXQcXS6faxt7UMRYaRp0O/10W41cWR+Dhdvb2Jnv4M/84kLaGjPm1F/1PVPdeOr0jKm2k185+om5sbbeOrUDL702nV86/IqLi3v49+8dB0fe3ABs5Mj+MY765gebaL6XtrfP8TC94vfm9n+yWePYzAc4M0bm5idGMPc5CiqyqFdeMryTrfCoKzw5JkpPHt+FsSE3QO/SYaV9YicnMgs+l+GcMCEuAjnQC5QKBjUaMCR9rnCoXwJ3zmsgMrJIqyTouOHP6zqeufDWL/Kml26n7NOEIF84BsNK3CZ0uMNjPZ0VpPTjLU0w+Ls67g2+eXQYKjkZsQAnE4i8uDAFZ3AqP7+4FwkKanK+vpS0B4n30/kf78SY1PHJSwYRmn/hosiwl4EJVnMjMGwgmXC/kGFqzfXMTbexu5+D5fvbKA/rDAYDjE1WuDudhfb3SGIOnji7BL2uwPcW9/D5z96Ab/64nt/6PKDc5ao0DxCVnLDKLx9awdff2cVDxwZx1/9k0/gv/pfXkHFFn/9zzyFv/Mrb+K95Q6mRpsoCpUGQH/kPViXbX7+mZO4s7GHYVXhqfOL2NjroTuo4CwwM2EwtA7dYYW3bu7g7NIo2iMNXFzuxtjSclj5Jjbaw0jJUggHC4zS2RSSkjEy2bLc8pIQYy0wTAcsS46wk8jc9L3SYw7LdBjqZA4UtMAheeb+UlWGaVKNoKyiypGck7WlE/5OhREXZhfVWUo4GbnCugbhSuQpBVJTZhYVfUeFsQknIo9DKZQ+ObAED0s4Ylh/DyampRinehjXwlYOiv01bLWCDVaHpYUDYX/oUDrCwDFWNnZxd3kD99Z3MTXexshIA1u7XSxNjsA54GDocHV5EzOTo/j0M+dxa30fmzsHeOL0PA6GpfBd/hAnfzZ4oVpuAMNohaMzY7iz1ce/+dY1/FdfeAp/5889g9/8zk3c3OrjyOyo9/1xAP64fCDRU/eGFg8eGUf3oI+rqx288PgpnJgfxXt3d9HplRhUjIXJFra7PRAIk2MjuLnWxbXlfWzs9WAleGJo/VTWWYYjBas9syFII7myoKEVNaCUodrEwEY/t5GSVkJNgj0hB346v487cJDEZv2gCh5B30Mh55NhrB/EBVcSZlCzEW/GFJOqhQrg/CbgsoqqML/bXZb7mmKN4JAyXpXyYhYFCbrThzzbXdwIzD7SxieJc4QCPVLkJCZTmmx2sNIg66DocYzKORinYAFUheepV87BMmO/O0BvYFE0mlian8HefhcwwNZuF71+hZ39Po7PT6Lfv4VjS6N4+MRxXF/dwjffvI7nHz6CO2t7WJoZR7PhpTZBoPP9GuDv99+ZGWVVoVVoXFvZw5nFUTAzrq93MVJoVJU0cT8A0D/McYwiLE62sLLdwdPnpnF1eQdcDfHDT53AjdUd3N48wPHZUWztD9EbWOweDLA40QIx0J5uobIl+gOgN/CwtRM2sHUO1lpYxx5YcFZyDBSc3OIuHpYExQRbDmTeoyJnzOVhh5wgTM43gXgRReljlSS8nFND89JIWLWslGexOgbpQPQMYnqCgrWJAhCS3LWk+IkxFYfk7igGF04Q+Wsk2KkzMhZoqEHz5JhsxM2HrMyC5xBbBy69h02YD7DkzzIHIy1/GlXWBacMOCg4MqgYOBiW2O300Wo28e71FazvdFEYhfZIA9YCdzf3cP7ELPrDEpos2FU4tzCL9+5uY2K0jdGRAqVlTI404Zz9I7E/vzdG7x/k+m4XW/t9mVKmvLUf1J/KMcZa3sx3rGkwP9bAq5fv4ezSDAwxWgaw1uLc4iTubvfABEyOFjCKsL7fw7WVPYw0CnQHFXqlRSWQs60sXOWPdiu3gpWT37MvPfYf01vAwHDgF6IOSFDiG1AusopVRjK1DWL4OC1WBKey5vfwZ1ZZMVVTUUhDklFMhxSNKtjFOXZRJAAJKw6q/JgVUCXP9WCjgtyRwGXzBCTRAaOuLaBD1ULNFVUb0QhUYGZUnK7U8F2OlDwMsXmXOtENBnDWorSMzd0OxtsNkCI8/+Q5HJubwJMPHseFU/O4ubKFI/NjaBUGRhf4t69cw7ev3MGHHjyGhYkRrGzuQxPQahSiiPtBLn5RBCqg3SwwNlKg0CQjkx/kbwq9h0ahCTc3OxhpNvHM+SN4+eo6fveNOyiKAq3CYHGmjZtbBzi/NIYnT07hxPw4PvbwERSFwnirwGa3j4F4b7rSGyY4ZtjS3wrWMpwy0tORuAV5KowjgG3paegqDP5S6KIKXE3K/HsC8BIYoUJnhspcC5WnNgcrTwpIYWmlvtciuWSwMVkIfB09UunBSMBxwHcDCuNSYkfUbUpQMjkpn7IHFyR/wSox5b2GYAShPTDVodXsfw7aT605b5Q8hOWkdHKkUDGjAsc61fcBfhS/vLWP8bERjLSa0Frj975zBa+9cxOnjkzgzto+lCYcmRnBXmcIQwpPn1lAORzi3voWpsYaABEah+JPfzCr0mdxbe4NcXm5g+sru1jdK2EM4Qf+qwIGwYSZ8TZurnXRL0s8cmwcIw2Njf0B5sYKNI3C5v4AJ+dG8fKVTfzuG8toGsJES2G8ZbCxN4RWBWzJKMGwSiUrTOUd2SxksYenGMpba+Esg5SBlU0QnN+8ja4nRfoS+ZDzBoc6GzW/2hgvpTOlV+652SiEtSNlUpq5eYFO3idFnD+k7mU+nkzk87vkh+eOXWwSZTn3gVdGpzyozBuo5q8TyqqczyR5w5yPoANb1DHYQgy0XKZ0UtE60gkhy4pYemV9DyPNApX1aSlPPnQMJ49M4+BgiFtre9jZ7uCJs3NY297FwnQbdzZ2cfb4DFb3BmBo9AYlJtsFrE3w7g9MpwtCKX77U+MjsC47iX5QLFTl4c+JkQKlsGOZCcfmJnB3p4vxlsb6Thdn5kex1x3i7mYHlbU4tTCGx05Moqw8J2ukqbG22wOXHoGDENxc8OMR1z2EwVYkYnroW1mfJORy6BvytSGHOlQOQSd8KPEouWKkWVJaQ/J8QileaJk8e7PkmHxKWWxSzd2CVB1yyCZruYglenUegpm4xuuQ8IpgP55dOUHbyZxO/2TKy+DADZKdTVp73F96j/ADKaaCZBwSUh6ZAKGUgLaVrT0QgF6vj8u3VzE92UYFwjvX1lE6i9cu3cMLT57BQb9C0WiiO7C4fmcLe50BpsdH0OsPcOboNIwmDIbWb+4/DCL0faay1jG290swGhhWgYrwwbbn/Af8vUosZEqBJh84OolOf4DZiRZ2Dga4cm8XDIXRVhN7ByWePT2Jd+5sYVgxXr+xAwfG/GQT7610sN+v4BywvN2BIz8Ic2JqFoTr0RuKxIlfZc6CscCRrDctT91lJDgJaEROemPUh6bh6+5bphwRtmB2xdGRkOVGyknHIW4rYfKKDpmF1ohD1vpBRM78zG6JujTMbwIXLCjA6UVGp69keBRiasJCDvkByJICI9GO/PDNOXgYjj1Uagl+AhwGZeR5/hUz9oYWa/s9nD6+gIs3V/GVly9jbbOLomHwyOlFfOe9ZZw9tYDZ8TYGpZdb/tATpzGsKhyZncDZ43O4vryFP/3xBzExUqDbL3Ew9NGqPwCEEsyMmbEGwFacFvA9JZl/UP7RwaDEwcCi1VD40aeP4u7GPhYmWzh/ZAJgix9+bBGoLKxSmBgp8PipWbx8dR0PHBlDsyCs7Q7wjUvruLK6j9OzY1jrDLBXefvDamhRlRWqspLK2EVKOlsHWwY+T64XySapCG6i4TaPInGEKzCUzRFxug9EyeS1GfuWAvvAuVRJVFYSIYVBKj0ssirH+PorU6I5WbiR/Zfoz1RZsFExBR65cuC+2o3S9ZSoHKlBFuGzt8kAoiCzqmTi6J3FHMlmEdc6B296Rc6LLxwTHDtUCtClt0kpVQE44PbqHh48OY+7azuYnWjDGI2tTg83VnZBBJSDIZ65sIRvXVrG9FgDX3nnNmbHm7h2bwsnl6ahANxe3sKnHj+GvV6J3W4f15d30OnZGBj3R2wDwGC0Ck8StPzHv1YcAw1DePDYLMbbBabbDWztdVBVFoUGri1vYmzE4PffXsagKtEZAs+cmQWUwa3NHiw7TLQamBvXOD0/is3OEAvTY3hveR+ucrDsUA1K2IphmWC5QsWEoXOwlS+JrK1gATgxQWCXDHSpErhbpVT40IRyLmMU9udh/6mIUgY+WcwVqJ0qfpEHCo+zkf5MQWfsXEoSYYZi62LuVhxuRcA/GI9yCrazKXU7BB4js3RMXI00MUvkueAD5Cm37NiPpUN5VFZSH0rohTIi9PWnvJWTw1oHNyxRVd652jpG6RhVWcGCUDmGUYQrN9cxPTGKTneAO6s7uHlvAycXp/D4uUWUZYWX3ryBP/Wx89ja7kDpAi9fWkZhFI7MjOLNK8tYnB3Dg6fmcWN5Gwe9ARYnR/D8hSUMs6C7P84tQNBQSmfxU3/En6UIg6rCYycmcXS6BXYWGzt7ODo/ipNLE7h4ewdGF+gNKtzY7MKxwu5+Hz/2zHG8dnMbQws8enwKp+bbuL2xjzubPQyGFabaDVxf3oUBYEXQwiJ0quJQE3BDKyiP6ISFtmLZDyqDjyeJdiRC5TFaNcUZ4X3c7nBIDBY3Q0bNdofSiuKhHEKxw8BOhmIkJZMKgyXOU/Qyk9vg4xh+EFkHBL42pWaW8gkwZW4BuR6VOQXniSem9250KTIniCNk0fvIJES3Aa4srHWwAb4t/fSY2QvwHREcE5Q2uLO5h939A0yNt0FEeP7xUxhvGixOjeGjj53Ci29ex+lT0zg6OwKtDT504QieOHsUnV4fZ45MYHVzF+u7B5ibnYApGnjj+hoahYExftij/oiwJbN3tdjuVSgKyWj7I67/XA872irw5s0tDB0wPjYCdoSVzT0cnRtHt9fHRx6YwfHZJhqFxvSIxoNL4/jWlXU8e3YacxNNtJoaz52bAQiYGDHY2u/i7vY+mMi7PJPPhnaOQUrDOT95d0SwwxJVaWErGyNKnXN+RqDl+8DgQioIFkv9QJrMOodIROS6HU1MeCmzgD3m+jUo8lyKmuOshAwh3SFGSRFUrqZnFaavSaVDWqX8qhgxL1rPXMHPXC+JkDTDyJqQ2DCTN7GiVgEaaXhrFmtjaqGyFiSOYxRSWpz4/JAnYLG8YZZQBAsVRD+orMWwsnj3xioePLsEC2BspIVvvH4NL79zHYvTbVy9u427d9bxH/zwE7h8c9XrhvcHOD4/gZ1uiUdPL+LG6i5m2g3sHfRwdG4czlqcWZqABdAdVH8g6PJw5lrQYAyqEgf9wR9VgAbHjG5/CGctTsyOodUoMDPRQr+0WJwdxxvX1/DhBxfRG1Y4NjeOzU4FpTVurXXwk8+dwo31fVxb3sLxmRZevb6Fb1/ewMRIgcoxzi9N4b17e+hbh+Gw8ou7dD6jwFqpCMRRsNAyA1AyAfZZwbDO82/KyiOGDkBZgQqx1DEabHTsLXNRVS6XjKS23LU8GDjkfZLQ8ZOstZ6/zHmEKiUecyp5Qm3Pmfo+7CyXEZSIag8tLn7n6i8G2fBCTquw21HZbGE4cN87wgXrFYb2HjIBdlVaps7aG12FDDFjosucBVBJSPSwstBG482rKzgyPw2jFTZ2DvCpZ8/hqQdPYK87ROWAf/2lt/DpD59HoRhF0cA/+/Lb+O71TUABK9sdnDsyic29Azx8YhEPLE3h9voOHjk+g888voQ/8cwxNAv1B5oVRDatvMbJ0QLnF5sYawALkw1ULsSQ0h/4FjGa8LmnjuKTDy/gqdMzWN/v4vhsG48en8bG5g4uHJ/GleUOjFa4sd3Hv37pDibaY1AE/MiTx/Gbr96BBWH3YIinTk7hYxfmsN93GGkYLEyO4t17ez490wrNRHIPHBNsyWDSyaHcNGLJ4aTZo0BUg2iDxUoFpUuMT4Uae6AmeM8OjXSyhbRQFYPuAo2fKXMldCKtzYaslIXqhZ+tImYfBl0BZ+VUEvndm16051ZktSwjpUdWLiFAhFpwMWcSS8dS/oSuXCzQA0rkZGjhoqFuyiLwn4cfsTnnYKsKFZxviOE97UspUVa2O1jd2MfC1AS+/e4d7HeH2Nwb4GuvX8PxxSlcvruNtdVt/OWfeAavXLyNH/vwOVy9vYGf/NgFTE2MoNsb4oGTi+iUQ1xZ3cEDJ+dweWULG3sHKBRjYaKFsuIPHOLmLFgVYkMZGB9pYLTdQLNh0CwUSmfRHfqI1u+3oQhA6RxmxhpoNzxO/8q1e9DKD7R2DwY4OjeDzkGJhbEmPvf4Mbx3ZxefemgBr19ZwU9/9LSnOqzv4ej0GL76zjo2uyV2uiV+751VTLUN7m53sLw78CxbKD9oBIF9rqQ/aBzDiQ+Qd3A2YoVDcZNasKdQKyVZE1pMrgRqrwRVDIs6g9o5z2EAgEEJdiKJzYasIbkoWJ5EGD+zT48hCzYNx7zqfGbi5ymoqqyNplY1YlEcRlDK8YWovXLqq1iWBEQ7F9OkNxQGHp7VF9M/ah+SDDq01xD7zGOfUKi0/A6SEIRK5HdaQRP5+FRiyQ8jaKPRHZT47IcexEtvXsfKVgdlWeGhs0tY397H/oHFbrePn/nJZ/ErX3kbk6NtaMV46/oGRtttPHBiBt+8eBt7ByUWp0bRMAZLU6OYHW3jzsYeHAMbe32YwJ/6IIZohnI0tMLaTh/nF8Yw2tS4tr6H9d0hnjs3i+Ozbez1KwwqF6Oj3neOYBkLEw2AHU4uTGFpehRFo8DB0KJyDu/cWscLjx/BzfUuXr2+jbECaDU09veH+Pmffgq/8I2rWN4doGkI55cmcW1tH9fWD9ArLT7/zCl88Y072Oz4OcDAMkrLsM4P10oBHqxlVCSO1sxw7DcIM8OGA09q8gi/S1p8/EAqG+c53rU7lcjI6OXBbJcPzaNA/tANh2yARCFqxDB1jkW9q6OW0W6AWfgTwR4kkoXE7jBaHcpCdUIyUod7AEre73nSH6dpHyGITSjxtoPpaXDxdchuoeQi54SWy0ywVYUy1P7MsOxQsv9vjoGKAa013rmxhl7JOH9iHvMzk5gYbePO8g66B0Mszo3hxXfu4vq1NfyNL3wcX33tKh4/u4TSWihirGzvozdkfO6ZBzE/1sCNe5u4fG8H9zb3MNoyaDV0ZiRwvxXh++mJoy2Y0njgyBR+9KkzeO7sHH76Y2fwH37mPE7NjqFf2Vr5eHiS7Jgx1irQNITt/S5Wdw5w5c4WTi+M4pkzc9AE3Fjdx2izQEMTzi/N4bWrW/hrP/ko3lvZxSvXNjE71sDewRB3tjqYGG3gxNwYzi+MYVgyLi3vQxUaAwCVlcUOPw+wZFCS8WhcWcIGBNGxn8iL/2ckLrrEIXO5x5TllOxe40tyaoADvs9cc30QO3AfyMIMGJUirEJjnQnpSYzXfNRv+lA1zU7+fJQayhfG1JccZA1XSpCdOY6055gtHF3iAoqqsiY5sUNJ8GF2PjSNqwoorfcDtV5ETdZ6ZMpVgHNQWvxLvce2Hx4NSw8jau9dE1ymvUWKFqDJE/0Oej189pnz+L1X3sNBb4jZqVF85PGTWJhqY6zVwCuX7uCnf/wZXL+xhvfu7aLVKjDZamK01YQhYHe/i7NHptDplzh7dA6PnpnDG1fuYWFqFNdXO9DvI8q4bz6S+CfolxYvPLqA+fEGbm47PDDbBjea+PIbd/Dm7d0gyajBfzm4UFqHx09NY2OviydPz2G0WaDTK/HsuXncXtvF9MQIyDEO+iV6Q4uN/QoPHRnFz37mAfyPX76Eo1MtPHxyHCdm21jf7eHWVg8r2138+NMn8Xtv38Py9gEcKZTQqJzcAJXPDCut8j2B802xU8rPZOAPHgvySGHlkR6yMsupvOcrh2ftrFQVKpXQh9ifFBKKkLELtERnsWTYBYllzYIztzd0NZ0AsuGvChYhcH5MHDk2WSqkd2LzxxcLHTXkfVFlk6lpTG2Umq4UG/XSQlUpf4Aaxv9VKHChPN+oMJ7EVBigoeEaBbihQY0GyBRwyCaDzsFWFlZr+fA9TGetr0VL9gtkUFkMHKNoGLx6+S46/RIPn14EFPDouUW89NZtfOU7V/HQ6QXcWtvHr33xNfztv/JZrK3vYGFqHFdXtvDye/dwfHYUS9NtvHZ1E72S8MbVVbz07j3Mz0yg2SgwPd5Ead33kIl9DwjTETrdHnRTYQiDr729hood9PeAhqxjTI82MdrybM6ra3u4vrKPmakRfOmNWzBEWJpo461bW7i6tofp0TburW3gv/ipx/BLL13D3c0eHjw2ha9f2sG3rm3joaMTADPOLY5j6BxevbmBwigMh85PfhmwimCJUMZygn2zSwrsQuqKlEFEfmAaQQuBuMXOUoWEeCO0F6MjehNQm2Bd6FNeDonhlWRJBwZoKH2C22CYQ7lMKF8zd0D8XSpCSpL04UUEHJ10oyInBhgkqwnWEpEaNkHMd015X5lOMMJXLNwd1sbbVjcMuOkXPhrGQ2NG+EBAVPfXTlilwaYQjNkPQiwpsd1TXvAOhcoJ6FA08evfehefeuYCuv0ByqrC9EQbM5OjODjoY3ayjV/4ndexsraFv/t//BF85duX8fiZJbx5fRP/6htXcW+7iyv3tjDSNDi5NIWDHuPI7BQ6ByUeOTWPQWWhlbqfK5TxVA4rlgBCq6mhYfH69XW4fhd/62eexSNHJ9Ebvv+wzd8eFR44NomNvR7OHZvF/lDh5OIUjs+2cFAyVvb6+JXv3MKV9QN85IFjePHdFfzffuZZrO8d4Je+dR2T7QKDwRBTIwVmx1og0uj0B/jEI0v44turYFVgAI1S3PeYvMuzMxowhSxYD2O6wki5QWLfU4m/q/FpQZIYBC1myUb556s1oAsPhaqE47NQrB1SqcQ+ptJ/ZmJuC5uJYnL/Kc7C26UKUVrLYDVpLoKtivLZvJnTlrVQlVihh/A8eYChwSCXhhWsvByuHnLgohgewg4NCBAPSvCwSp26NDFUekkdDaskcqj8lNjJFBrWs0LZcpwc89DBDS1sWcZhTFlaVKWDrXwE0aB0aBDh3euruLu5h8996GF86dXrOHd8AY+eXcR3Lt7B+tYuHj6zhL/7i1/HEw8u4ef+zNP47Zcu4QuffRS9/gAToyP48IWj+PgjR9AwQFEQWk2D21s7mB9vYH68haHlSP/6oIsgaKY1Eawrsbl/ACaFFy9u4t7WLm5v72N9f+DRIsf3iXFK5zDW0liabGJ1ex8z44VIH0s8fmIWj52axfxYA84xfuYTF/CVN+/iZz99Fs9fWMI//LeX8OCxGazvdvH6rS08eLSN80tj+PI7q3j+/AI29vp488YmGkyohg52WKEsK5RVhXJYwvZLuH4JG4TlQ+8oYoOrSFVJaeMkzgiRn6OsX9yqcj5II58Gi6op5MoljhnVfEdrtBwWzXiASHMLeFGAKYSQRc5sdjh5Ljrne4BYWxrv/5iC6wJuT8mqlFIyImU8txiTGkKLtZecJbW+FzSTEilklvfkg7Bl7kCCAonNBavwJsTVjb2zGIU3GnqKyKRlgK1nkpLkiDEBZYlGYXDlzjr+dz/0NF597w6uLW/jtct3MDfZxuzECDb3+7i72cXa6hb+0r//Aq5dXcOr7y3jh587h29fuof37m2h0+1jc7+DyRGDK3fX0RWC2Pmlabx7ZxutRvGBFNDcVECTw1/8zGmMthv4L37xNfQrwhs3t/DipXXsHVQoVBKKhOZOKUKnX+LTjx7FXncAkMLGzj6mRzX2eiUuL+/iu1c3cHfrAB9/6AjevLGJB4+M4m/82afw937jLbxzbx9No3B0dgTWAV+/tIF7O0MMqwo/+sQJ/NOvXIZ1jGHlMGQPJVvLqFihrCrYoUeFrPXT+IrJB2s4J4MvrwZwFDhenCqB4CtUygYR6aNyWeRUTA2l1IPGuVPmGZS5ideE9TkVJwS1BDqO8IigSTamX7xaz8/8fJjCUT6oUsl4KFrkhHCMGEuZ+ZRmKY7ew4XSiSfeLPENhrIr2GFT4HKrTADtBydBdRbw25AJS+L9Q0XwHFWxIfbaT47UaSUZVUVhsDusYK3FT37iYfzWN9/BE2eWYG2FsnIwhcFzDx/Hq5fugfol/spf+Ay+/q3LuLPRwfljs/jG23cwNT6Bexv7ePrMIla393FyfgqX72xicWYU85OjuLqyi5GGrsHAuO/vgdL6Seq1lS7eurXvG3YoMfc91DUTYJTCfq/EM+cXsDQ1grfvbuHs4gScdZgfb+D1GzsYWsKle/v4yPklLG91oHmA//df/hj+5dcv4+sXV/D8hSVsdXpxWLgwNYL37u3iZz91Hl+7uoW3V7vQymBYOZSVRUVeE105r8JzYQjGjIp8ORPS670e3JMYcwVg1Oda550hpGRRihKdXQTxFJ4VZZh5NFXIcoJDCRRKRIeaJUoa01J05eAwJbYcwxt9Ys/0xM/XKNBB8+sEqgwNbuBvcJaUyEnTSTrbHKQDBVwYgUkyGeCoGHOvleeJi7gCwVZPpxlBssoQLUE4EQjQMr9QmSlShNIkLI+CtM4ojGiNSzdX8eTZJRydGcWlW+vY61WYnRrHRx45jrIc4okHjuLXv/4uWtbhr/7Fz+C3vvIWtnYGeOHpk7i7vo92s4FnLixgrTvAI8em8Mz5Jbx8ZQUPnZhBv7RY2e76gIuc134IDi2Uwhs3d/H6jW2fDnm4x8nWv9YanX6JU/NjeOr0DK4tb+MnnjuJdkujYsLSZBM31w9QVSU+99QJrGx30R/08c//k0/j11+5gV/5zm189vElOFicWxjH1v4Qt7cH2D0o8fzZaTQKg19++SbahUHPudjwOuURoGpYwsGgsh5Rs87bozjPTvRltWT8+sSfZLjMmcV+EMKHJCDWWTIM0tCU5cCKcCeSF2jcWM4lW35FadBFuZtEaIa967k3YXaRQEhKQdP0xM9HoloYJigfS8QhlEx2K+WbQclALFztgcjmGDBpZ1MwOQ3QlvFOAP//vt402K7rOg/81t7n3jdhngeCBEACBEdxEEVNlixZg61EVjmRk3bHaduJ04njdidV3V1d1V2pYlVX50f/SLk7SZczVGIntpN2Oa24ZMkDZVJWNJAUJ5EEB4AEAWIgpofpgXjv3Xv2Xv1jr7X22gdwu0pVFgS8d+85e1jrW99ApL8nVMffqdSA+juoinMCVz/RKqrO4igmt0Gszr2UUkmNj6NagvUJYZoxM+rw4tH38Nc+8zDePnUBS8tTfPKBO/DykdP4/qvHsX/XRizMz+I/f+d17FyYxa/9zU/iT773Jt4+fRUfv+82vHv2EhaXJti0dg4nz17C3OwMFmZmcPz8Zdyzaz2ufLCCxesTiT29Bfojm3RmHDEzjv+/PKAYA5ZWptixfoxP3bsNh9+7iNu2rAHlHqcXP8DWDQv40fFLuLLS49P378ZLRy+gQ8Jv/8Mfx7dfO4PfePIIHtq3BTOR8PUX3wc44+DO9Xj97AdYGBE+96Hd+I1vvQVKhH5SGLV9COhDV2jQfQ/OxRQ99X0pd0ia3lxIbhAeUKnNqzeUuf3pO9HUd7XisRKlWhZWRwuWUnd4gHDDDaq6T8e5Hwhp9LS3mYK7kSNvWPOEUUjlFA1KixANQFH8BMH55Qe6NHebwmVu4uoZNfSOzaKu2l6wZcNyjWqNdVeTtpQsTgqaR+b+DhRDJmnU5acHEMjV4yEzgrhchBgxyRlHT57H3/vKx/Hs4fcwP9Phrj1bMT83wo6Na3D42AXs3rYBT7/wNuYj8A//1mfwxpEz+Nbz7+Czj96J105cwsIoYG5MOHZuCRvWzODi1es4cfYqPnznVqz2GeevrjSboGYniITVQ9S32CkxRiwtT7F32zw+eWg7Xj5+EWAqk+QbU2xcM8aRU9dw+vIKPv/Q7fjWS6dx59Y5/Ktf/SS+8cJx/Nafv4O7d2/AucUl7Nm6gPXzc9i3bQFnLi/jvcXr+G+/cC9+8+kjOLtUAi2mgu1Pcyl7VGst2iU5xBkJQeSRHTLlwrcPsXiypkEwEQ+jisRdMPMtbK+51u6hhl9rsqPpTMTYitzt0ljta8mc2uA8YjgXadkAtGndEyynqGL7lrLXpzqYkN0TeMDUC87UVGNTHUuU9EpTsY2KpnORO9qJrdMyHZUHcge+WGloLZnF9sKcKaqxLkOc5KJ4J3JfbEsFGWCBkGdnZnDu6gdYXu3x8194GH/yzJuYmR1h8/oFvH3yMrZvXot779iMXRsX8OzhU1i8cAW/9gufQpcSfvfJ1/D5D9+JyzdW8NzRRSwvT/HYwR247/bNuD5JOHHuCh7atx1zs2McO3cV466zq5y4lYLeej5QpprXV1bx8L7NeOTOrTh+/gp2bV2HT9+3Cyn3eOPUdRw9ex3rFyIe2b8FX/svR/Ezj+3G//aLj+Pf/dlhfPPF0/jYvTtwx5Z5IHQ4d2UFG9eOcf7aKn707iL+1k8cwlOvn8VzRy9idqbIMlPOmPSMCcuJP0no+xJ0nckAwQI3BwKL9TunXBCh7Dc4tVnK+uea0ihzAxqEeekCLoenBO25wSpxLg12diWVs22nLAexfBhyfRS5ksr2IjasfYIkzqYGtKj+VvBXrd+DYLJUjUq9fpOd5Xld1K3wnQYNUjNZ1kZFP3h2wnndSKPS6HIsPB89RQJKQLcRhTgDk14s/GJ5cNqQc/m986OIt46fx/qFMX7i0bvwe0+9ghNnr2JhfgYHdm/An//oONbMFtz/T3/4Lk6dvIi/89MfxkcO7ca//vqLmB9HfPjuXThx/jp+8OYpzI5H2L5xLWZGAa+fXMShnRuwZ+sCjp65gpyB8agQx8ChXRiNmD2U1EYwPnvfLmxdO8br7y1i/46NuHvPJhx9/xr+6MXTAEV86t6dWF7JePb1M/jHP/8Ifu6T+/BPv/EKvvnSaXxo/1asmSU8dfh93LNnI04tLuPFE5dx9NxV/DefOogjZ6/hD184hbWzs1hNjD4lTBPQJ2F9sligTHOhQCS5EcSAIKv5bTcChygKvnrLs2VFoBoqqHRRa3CnzyVqvTP9f7USCvBOQQWbDAMvUaXQaCmvxDdXtRjDODMiNq59IugCNlEB1Sh6/aJUT3kkwV4Tm1iGJfqSlJUXYbbWtRxz2eqhhmordltuISeR05rR+zvGWAhyFAyZqr1LJ4klJYGm/JtoHvZyP4g9d0Fi5mdn8Pxbp3Dn7i343KMH8fTzR3Fwz1bMjQPePHERG9bMYHauw9r5Obxx4iKefO4tfPEjd+KXf/oR/PnLx/Hs4VP43EO3Y93CLF577yIevH0z1s5EbFo3h5ffPoMN8yM8tG8zFpdWsLi0ilEXW6tJ8sIWwtLyFLs3z+MnH96NpZUp3j13Fffu2YDZEbC80uOpV8/g3ts34eH9m/HUyyewe+Mcfusf/DgWZgj/6+88h+MXV3D37k24dP0Gtq6ZxfEL17F9zQijUYfDJy/jlz9zNy5e7/Hb3z9WFn+fhEZOpWpgRuLinJ1TKogPitY7Z0JPwsLlkvomc0dRB6o+OFXqgsyYKNaFQFK3kwtWZEdaq7Fa1LhlkKvfDX6XKsKsOTnXDEadRQUXSCa3BlACYSI2rX3CGmCt+1VEwM6aTkodq7+d1w9iEA/5VP837Qf8cJRc/Gpo5W/ETszgFGmQKSALekCm9tHJnKTP6yBPdahE4NRLeny0RHPFmzOpHheYn53Bs4ffw75d6/DFjxzCHz9zBDs2LuDB/VsBIrxz+gqOnFrE5o3zGI87/MkzR7BuNuJX/vrHsHPtLH7nW4exZnYGjx/aiXffv4R3zi5h96Y1mOsIr7x3GZNJwsP7tmPz+nmcufwBVlanxZI8iKqMCDdWp4iR8MlD2/HAHRvxxulrOHflBj60fws2LIzx8rFLmCbGI3duw9mL1/HCW6fxP3zlQfyPf/1RfO/Vk/j1P3gJsesQY8TFaytYWBjjxuoED9+xEdcnwDNHz+MXP30XLlyb4N98522snZvFJGVMU0IPMRpLuXB9dPqegAkXL1DOQOrFHAtUwvCEjlBgxcrnKYeb9GqZJTIr1DxoRitTDLUCaDKZfTObUuX66JwhcxNqbtYomjKk6i+F7RW0CZVBSrR/N3vFPWkTqwWfEy17aWTrw+6a25xkkZURNzdfxptJuBQzVfd0sUKf3k2OvMUKy8fwhCaum4OKzC2iSCi7cUScmcEo5cJsj0EyrwKiGNaOO8LcKODG9SX84k8+hkN7tuKff+272LphHnu2rMHJC9exee0s7t+7GbNdxNKNVfzp8+/iwTu34e9++cPYsDCDf/KfXsA3nj2OQ7dvws7NC3jz1CIObl+DC0ureG/xBvpJwm1bFrBt41ocff8a3jh1ySq8AMa9d2zGvbs34uziVZy5sgKigAM7FrBl3SxePnYJB2/biDOL1/H6e5fw+Qd34X/+6qNYWlnGv/jmazj83iX8xEO7MNNFTBPw6ntXcHV5BXPjEd67sITJdIL/7qcexDsXbuA3//wdLMyPMUm5DLmmGX2ImDIjrU7R9wkJhWOVUo++z0ghIotvKQPoxSVOE4AYcvqTJvZUaSN7GohG67qZDqtxAqP9T+MsnIU1Sq19vmOKIqjhGjceQFodZDHLhYarQwaztH83GwLjNgCk4cjQwDFG4/DvwzO0odOMYXFvY5fkRzyAvfykbyrySh0g2Qkh5Rb5YVIZsgVlA4qXHIktX1TeHhiUErpxhzgzQteX5plGETESusCIgqh0gTEaRcx3ATeWPsCXPn4In3/kTvzfX/sBZiQk7tG7tuL6co/vvXYKn3/kdqz2GT94/X2snenwpcf24qs/fgjvX1jG//67z+LwiUXct38LRqNQfPWF+nDp6nUsrybs3bEJ49EYb5xZBIHw0P6tWJ32OHJyEXMzHfZsWYtJ30vlSZj2jFeOnced29fgf/nqoziwZyO+9v2j+Nr338a15YSPHtqG2RHjyZfO4NP37kDoIl46cQV9z5j2U/zSj9+FHxy9hG++egbzszNY7RlTTphOywbIgQqtvFebw1D4/H1G3yexpGEjHbIGGapAicpw00Y1uAX0Y7T7kisGlLmMGbGZ92eovhnaRxiM3VtCkbmWKHiSUi1vtM+jSkUzGGtaeGvcBbk0Nq57glSVrZRnXaSpUBQKPS+WGpvU8c3XZmWRZmHqUSDQLTo8dZ+DeDna6Z4qqYmENsspF7441eGIkqoYFc5qXADACMYLKa7WFCNC6CAONmVI4x6KbioKATklzI5GeOXYOVxbXsav/szHcez0Jbx6/Bz2bNuIjQvFH2jv9vU4s3gDl6+v4KEDu/D1Z9/B0y8dw66Nc/j7f+VRHNy5Hn/6/HGcvPgBdm9dhxgLU3XfznVYmBnhyOlLWJlm3LVzLW7bvIAT56/hxPlreHjfNmxaM4vVaULsSmbz4WMXcX15Bf/orz2Cf/DTD+Llt8/i//j95/GDt87h4QO7cHrxOuZmI7avm8WV6yvYvWkeKynj2aMXceeOtfi7X3gAv/fccTz52lmsnRljuU/oKSAlFM5U6jFFwHSakXIR0zDFsgFSsZ1XkQvDRTFmH5Lo1nuogyrkDEooB09f40vJcfrJefwQXACbG7IGPQxdHrW5k2h8E9xAzLm/ec6Z9bCNU8UdO7kgPVyvkFGsWKo0tRRjWwqpRkAD9lS8wS3i4yFS0xlnlDjNcVe+VN8XZmig8v87LYF28axYbw3MkQdI1uAWWCuLXqA8+DgzRhxFRKFqMwPdTIcuELqcMeoCYgjouoCOGCFNMTsaYXl1ir071uG//8rH8NqxU/j699/CZx/Zi9s2LeDds1fw5qlrePiurXj+yBnMz3TYunYWV5ZWsGPjPP7Gpw/h4L4t+L1vH8W//uPXMTc3xqHbN2HSrwIpY9O6tTh65gpOX15Gnxk71o3w0N4tWO2nuLbcYzyexVsnL+Da0jJ+8bOH8Dc/cw9ef+88fvc7R3Dq0hI2rp3F1Q96LE96PLB3M350/BIO7VyLvdvmcPLSMp565Qw+d/9OfOTgbvzzP3sTx85/gPmOsDJlpNEMEgP9tMdk0hdOD5VEzjTpS7PbRWTEYmrb56LHZiGrMSEFNqoCOzMroja0lyhUYpwlxMi7lJJXT2Wb3oab9RMKkWc1U0gMTn09NJ1Dia1Hq/vZ2MvUF/sWcmxlCrfvZCbUD9PnOrxCtUhkpxeG1GCeW63HOTtVvO1KXyLpzmUGRl2dMXShToa6WJNpdPcOIkjBcNi/BKpRQJFjdAhghNwjjDqEUVnwQTyQ4swIHReqRxeBKJPl0ThiROXlzFLElDM69PilLzyAvTs24V9+4wVcWlrF2oU5bFk7g7VzI1y9sYJH92/GKBA2rJnDC0cv4J0zl/CRu3fib3/hfmxYO4t/9oev4evPHce29TO4Y9sCrq9McWO1x6nFVUxSwv23bcD8XAcKwLvvX8PFy8v4mY/uw6986QFcun4D//KPD+O5o2exd/tafOTAVkz7jBurCc8fW8S6uRGuftDj7NIyVqZTbJgf4xc+dRBnFq/j3333GCYcMEMByzmjj11hr08Kw7MQbrmUPshGZcixK2a301QYt11Edt5PmvGc1f6+sSDkuiCrUWg5tlI1tw19rlQIjUGSwSapTYpOiLW0cvV9VitGXVumx3C0C70RdFcmt4ZlDhFpy4YnDB+N+surcsZ82d0Q2kXEO8deahPs9QNnF3tjWk8x3nVpfaVJrlaLlHTo5lwm9OFKXWhQsdZ95UsI5psr5quBDDkL01QebiTb2CzxP4hdMfBKCTEGxFGH77x6EivTKf72lz5cSqTj53Db1vU4dvYqdm6cw+5NC/jdbx/Fat/j4f3bcOz8EhaXVvDUS8dxaekG/s4X78Ff/cRdePv0FXzn1bOYn53BXbs3YLYj7Nw4h51b1uLE+et45Z1LeHT/Fvz63/sUPn7PNvzbJ1/Db/zJa1j8oCzWT92zA88eOYenXzuLD+3bjEs3VnH07AfYsmEOJy5cw+fu3YmvPLYff/r6efynH55CFO78JAM5dEXZNe0LfVk0vJnVxkQli8Lrl2fGXJAydgNPVvy9BLNVi/OcDWtXgQyJnQ1lHuRGuPeeW5tDjU1VB3KvOydntEyN5Qa3Y2UNTOR6CyiRkoWJTDFUOrTpWi14TD+k+DyGiBCrL5AnJSnMxAEVtxcpnOo6TWzvJsQUahOUg2OJplQZgpaAwYU6m7nhkIPL7UGpuExwSmVjKUVadM4sznIYdSXK0JwwROxBhc+iwRwpVArH/Pws3j57Dc+8eQqffngfvvzRA3jx6Bm8ffYKtqyfx96tC2ACbtu0gMzAK8cvYd/OdVjpGd959Qy++cNjmB0H/OpfehA/+egdeOXEIr772mls37gOiQnfefUkDu7aiH/yyz+Gn/nEXvzB94/iH/32M/jhO4uYn5vFrs0LOLN4HVs3zGF+tsPsOGDr+hm8e3EZ75y7hq0LY/zKT96PPjP+2ZNv4cj5D7CwMMY06VSX0IsJW88Ah640uiiKtDLI6pCDKOtk4RfXDdcbTgvN3NaKciT0Zk9y2KUCQJglidISVNsrLGA9dG3xkpfbSlOt/46cZYqgQuojW5piKY2VU0RokM0KqpSSTKNcKdx5G8MFYxgb2yqXXPFYk50N+BmMhgOklAX4NPlxV4dsuQrsIShDSfNIraucSwWB94MkNJhw6VnKIIRjMdziaV/KnXFnPpFBBmKBMkZdLE7K4tIW5ErtAqGjUlJ1MRavHs4Yx7JLr08n+MjdO/FffeIQ3l+8it/6s8O4Y+scHrhjKwiMP37pJB7cuxUBwIvvXsAXHtoDZMaRM5dx+foq/v5P3Y/Pf/QA3jlxGf/4/3kGzAn/01cfxz17N+Obz76N/+sbP8L62Yh7b98KCgFP/egk7t2zCfOjiBeOXcRPPXIbmBJeOXEVpxdv4L/++H7s3LwG//HZ43ju2CLWdGVImJjQM6HPGdNcuPsli7qwNXu1mORS+qRcGl4EEpuT4n6HXt7JKJqQKduEN8sQdEDr8fJFS5XnGriiqZIMQ4KUB2aet7bwtd8LpkOx+UFmJ5pBLYM6CVHMg6vCOUqrSzTRvt2sC7VCUVzT39nNA7KzT9TAatmFEN6G5wGVD0RWVpnHi4bwqaY4lH9r014/HidX1+mEz2bsVIlyyjsnKqEdk4QQCTQuDzusThH071FAjGT/PUi+bSRCCGzqu4gCmRKADhmjmRHi3AyWVycYpR5f/sid+ImH9+Hbr57A1585BibCjvXz2Lmp8PW/8KHbMOoCLlxbwcEd6/HMkQs4/N4i7tmxDr/25Q/hYw/sAZjx7ZdP4v/8gxfx1vvXcPdt6/HZ+3bg7QvXsTDbYRwjnnzpFO7euR7vX13Fuas3ECjhLz18Bx4/uBPfOXwK33zxFKZdh7nZEaYrU+RJX3j7AFLWHC+Z9ApckDhVPx8uOcLlMM9F1D4alVJkOi3ozSgiS0nCTUoimWWOCdCd/5O5OCsak3JdJ3ob6LvrQpWPcrVKRAwI4groVrIR45gHpRIcjG4H9UCmKn830oZ1T7DQTtXTR6trdh78ZjsnmcJ2XWmZEqoMIThud9NA2GYSl18dbBl3G9XPRfkaqL/bUAaXTm9+pV4dJCgDxWjEK6Qsw7JYDZjMkUDG8EH1ql0ZpYWCjjATMOqQxyOklDFCuR1ePr6IF46cw4cPbMfP/tjduLEyxTvnr2IlEZYnGR87sBU/fHcRf/b6WXz8wHZcuLaCS9cn2LpuFv/0jw7j1Xcv4A9+8A5+/es/woHdm7C0mrFt4wx2bVqD3/nucRAID+zZjMOnr+HaSo+lGyv42N078UufewBLy1P8qydfxwvvXsbMqNxsEzGxmhLZQu4ZyBzRh1h006EotpJw8kspVDTaOTgFoE5MJYIKnTuBrQUMlQNGLR2ZBlnJZZHfrI4bWuc34RVmglTJl9XduebVWekcNZgl2OxAe84GuFc+EhGI7ryNYfVynfI20zuqYdo8LbUd2zBKcl9j3RgkRCMNQbDEPuVg6EbKlUtkuDCTGjY6bjih1fo4ZEH7AS+ICKW0Cl2HMIriUZlAXUE5utiJIkknyDI8E3Mt9SwqqecMoow4igjEZaKcgW48QkcJ/aTH9ZUp7j+wHX/l8f2YH3X4ne8exasnLuJjB7bjsQOb8cFKwvzMGN969TTmImGaEm5MGLs2zmEUgGPnShjd3DjgynKPz963CyDG2rkOLx+/hO+9dQ7337YRP/vR/bi20uP3nz+Bt45fwJouYjSewSRn5GlfXDK6KBA8Y9onIJeuJsvBkDIXhZe6Kot7GyDUEXF2K+S2CExL6DWNO2Rx8iMZXmp2F/HNDhZsOb6q9ygzAaYKhhi0LUHqWsIoyspq06O3g9Gjy6YgSa63IZiaq5Gj7cshq4M74mKvaAAP3XUbW9pcDNW/0eo6bjKC0VildHID5LK4VR6nSYB9lvqezOPfYChpTOEGb4oOcNBazTmK/QVCc/JjCX/apAwadQhdLBaMiYFQSqzRaAxGArEabkkpFIoLXcljK81d4IDRuHCRYpoi9D2ibKDAxb2tiwErKWE1TfGJA7vw04/tx+K1D/Cfn38Xy5MJ9u/YjDNXVnH28hI+f/9uPH34DL7y+O0IDEynPbpA+MMXT+GxAzvw3Tfex/aNa7BvxxocfX8R812Hv/zIHdiwMIOv/fA4nj12ETMxYJRZprKC+lEpdzJ14NCh52Idw30yz6ey8IuzdtHxCr4OWWB9MR0TclX5d71sgC4iS1pPGV46YpnT5xLX3rEc1KEMwvTiaDhgiszFWiHAyV8BYwLohrKsOv3zoLpiRam4hq0ovc79dxaoX3lmkTauf6LeFp6Syu30TfF2uyEqq85L10rpE6weNNOtoXhGf4Zroqx8IafsolsseB+uF2o6pWpKyRn5hlggNbNj7EpsaPGZCfKdQjNWtxCOJCefpJ3naWGXFkKYnKoUIakGmJ+dwbsXruFbrxzHmrkxfu7HDmL9/By+9eppvH3uKr740B144Z2LWDs/xoN3bMB/+O4xvHbyCj5+cAfev7qMd84t4fFDu/DUa6ewdGOCLz+8F5//0G78lzfO4l88fRTvX5tgzcwYKWWssnLzURAeMDJF9OItmuT5JIM4gZ4ZmcqtwKkgJ9lyG6RmcYHVDNdzSfSVN59SaSoNBD16+ytsCXVwoNpbmhmzakCsXA4NY9O04/Ca9KoiC1JJkNqjmAkDbqnH1qkxya1DdGBP0VFxbk5QZuf84MXG+svFpFT/3HBh7yKn+G4XC7VBJ4Hk6KkxSh5x+XIsWs9mx1pySHYdikyeM9eyR0X2QZLECaCuA+eELAO+EMXb36bIwh1XBCwwolhodLNdhVRTMoF9UFOwwIgxgtIUoU/ouog4jqAMXJ70mOuArz62H5++73b84MhZfP2FY1ha6TEaBfzsR29HDAF9nxEB/P5zJ3B9JWPD/Ay+8vh+PLxnA77/xmn8vz88hhscsG5hFoyMfnm1LN5uhCyzCxZ+jpkGpymom0GOkik96UsZEArsGUCF4iwPNjsaDE/7GnUrdAh/wFn/l7MNtqymRmlqEaWEzi7hE9UxRIEHDlSqAPUFVRpLLr5UzLmK3xlVly56YSXRNYwDb1Hpw7fVd7TPiBL0V7KvD9zOTU5va+VaF37OEl2T60nu3LxUMVYGDVWNw16zyZU2YSdGrLMAiOeoNSiZDS3ilArl2Zrtm/wCrRGjECqJTkuzPoNHoZ5i8m+ico1kdB84FT3xeIzYRcGip8JLLxbm+sI6EjybewRiRGbQqMwVwqhDBnBl8Rp2b5rHz3/mPty9YwO+8dJx/NGLJ7B2boxP3bcdKWV8780LWLqxii9+6HZ8+aMH8ObJi/itpw/j/JUb2LB+AYgRKRVsPq9MwLnExLI0rFlxey6ucWb93XVIwnHiaW9a3jLIijXDzd+yipProZKyqwjcc9Z5TRNiUZmf7E5wjlUF6NvRHGqQhQ4ja0XhECFnpqtry3Hsy2Q4i3oxy/qi1odJp8vUs5mSFVOGu/aUX0tDL9BsO7jp2t2MAB6XNe2u5/pXxmA5NHKdyCmer6d2zsbp1xgbW8DTvt4W2kAZ0kBtkILICQ1D7kJZ/GLLqJswNDTtYOP90PcI4w5xZlxuuWlvThwMlj5BbD1yBjEhjroyZ1BO+zia0/WIi1HX0soE9+zahL/xYwexYaHDf/j+MXzvyDmAGZ+4ext+7mP7cOVGwr//7tt48/QlrJ+bQUckvBzRLkyn4oMfJRywmNBSVwZ6Rd+QQRykyc0ggTNZY6WCEsGo0l30FpfDzQiLAmX7GVFTpsotoAeShabocuqE3Zsd/cUvXu359FD1AzFJedfKQNNguDFNdeefleODjcTcwFGVtSMcsnDXHma6hT5VJ2wD0yKLzWCqQca5Ku8tpMCpuuD/jJzPY6z+7eTwX3WSs7KnT6LsqkiT7urmc7tGy/qALkjXL79PxvUgLdOqazPL4u9mRuVU6XtxslYOVJIRRCwUbGZENRNTkp800hYOkcsziF3ASp/wwY1VPL5/M37hM/fixvIUITDmZ2fwm08fxnNvX8DCmjnMjCLyaipfda64vHGfkFYnyOKGkEjSNFPJRSh0cLH8k0ZWw6xpZgYgQu579JO+lCna9zhRuZ3WdjOQZcdpWZm1D8x1YVGqUblGQlM6hVusIZsVQtlw+o41P8zpT4L0B9k06WKu5X5CU6dYrKrOEKjC7lxdT0jS68GMkCGTYCO+OeEitXz+1uQsyB7J5txri1kRAi9Do9b/pf7ZYMM5JiHLoiquFDTILEN1qvbTaP9ZFRodlUKYNP4p1QkhuReAPpWfOTeDSAxM+1qnBgm3cDFQFDsT3qgIJ4diykW5L5YsCienctsFKkL/G8sTTKcJX3rkdsQA/OELJ9CFDmvnx2I8VZiXIRAw0xVa8spqqbIjxAS4bv4MKggOM1IUvkwu8k/W+nzclaql7wuvXgLvWCWKrkQNo2hmUiFXYyljWnpEgpxa3mlFjKCmU0XpGy0PllAFMcwtyhFc4HZzmvsps9MPu5vJfKtckHZdy4wgPY9ZfYa9u1gXlu2mnAX3Vztyarzp0TSofEucksygtPr50PBDuVOcs4+x8Y5hNXaJu1gdJnSQJt5DeeClr5uQu2C3r4WqsZNchoJpEzMwOy7C7gRw6guE6vZV8FLQLoBSqv40VBZOTn2hT+j68PFScjIJSoxry6sAEzbMj8pBleuzLLOVKExMmbVkLhNaENLKRPopRUWE2CZnplGUc4GbWV3ZLJnHTUu5DUjnUbS5jzcmqDFYGmqC1n/HZSDrqc1yYJLZlEt2cICbBTjUyRknNOoxs1OEgzUdqsQ1mfSWzhuGSrUZBJ2Nkn2qY6CWfMS+D8oyLKl9A3Ml0pml4tARVsvygVrIX5kN3Jmdp0uWvkAC+1j9JpVujUEpBMcutEZJzHZVl6o4aqrXPSZ9GcJJnZxVkMNFdZbliiqAV+Whk9wCqZ+CmEs8KIAwOyqckwwgcuW5CLlr3cwYjOLFWVEvaSaluc250BFYODncr8oMRUKf5fOXMogaSSFLH2B1fT+tSJ0OjgSe9OGF5BmU3CgwUNNMHUTNFeHhgQM2ieEte8dDaRYzVe9/TzJuxsQ0CMl2MV92qFFuqfK60MnbDZWTIusNoRWypbELPVQ1moa0aM0Hki6/UoiNm+MnwFruiIaTHFmOyFFk1eclUEvT8OQmoUlwkFfQS/3KwQkgUJ3mJCiNxIgXZlYtU8NxVwyzQhUUMNeTKnhHPE5yUhUEI4WuLPTMSMQGkihdowzNxIueC85cBk3150NQoyRoRSINBy0TcD2EOEuerrjvMQoVgwUEyAxwjGYwlr3jmZGTc/XGtJC4yothF0dqKa2OlszsAqXJZ81VXStnVJ6XF0kpodEQIkkfylTTJaWxNcaxK4NMPetKZvayWt/o+tLaLBjh+Ei5STAyNzmB4zvt6Dm00aasTsvUljq1Ma4/yMLIbF1x1QfoaaO/wzlFFN2uVxORnS5qsW5ejsROZ+CUQv4zDrKlfFZx3WCu3nQROvrDbUNYL1H+jeYulMUS7GqHLECgeGmW5ndUNofEByldnHIqQyeupSBLecDOk8lEJ1ovdwEpdtJLFH/OaoUjzW9wh2XWly7IGtoQ8wo4oJzCqDx/e76uvlbBkY+7JTgFIHOT9k4uXL02pDxoJlUh5gw9lWbtSXbAwCRhAHo447V6gVCdNQ2TegZgT9cQzHLdgtRktLpgDIELGxPaJn5G6+9Qbw04Q1OFoDxnwzvNqYMXt9UXKarA7kTwLyHXD1k5Qtko2pomUq3f3algJ0MQRwP9e4Jbi06gmYAKkqiLkVw9nWlSHIg691Z6RujEQrDvjVLCIRugxl0A9QXaLCd/NJSFJ5NyW1C92bKdoHKyshgYyAIKVOmzhBpRZfi/vGsNl2jKUx0UphJny1F7Kfk3BKfnHZz8SYVHoYnO9WwABQiykzHar9eDxebTVCO1vA2KnBxqimaH9rCCsrvAIZtiptZpYrZBX15XaZbslb5qlhceBWB2KX/qvc4O8mVT9FcP94K6sCT5KerDWWE2tb1mY2VwYLPKsxMr68viyjtCgTSbRm51It8luiBwm4iVk5mSyzgIrgUiY7AaTG23RwaNZyXdZFJQJumjMs1IbQ2ZbBZ0SZt91jLBbr0AjgF52oNyRmYxJp4mScMs6E+YHZfn0E/KjIOqGxs3zml6tsiNoGZnyILIOFqyKw/KxTIy7UdhAyiNuZ7MNkTzh5zeCH21J4RWBHrrqc0lco3c1Q+b1Q+qsjm5uRnQ0iFItknmW2D9cJsdlSXgLpBOm0J2Uz525DS7PnUxVXVKHZ44+rSHx0iUZuwD9tiT7JTzHeo4xvuBEkvtmJ1FHlqIFkLL4JpJAJXSxYAwFWuXGM06pblt3GCvoYBEqpNQ4TexhiKHIHV8BoVRZVJCEnOEexOgyI9IBSeTolUQO0FkbaxFC8uCzY9GlRYgXB6EWECrvjgscCf9kblx4CYoOGf5HhyMCwWJPKIY0JyPWtpo6YkqfGJx6GPSYGvvuqBoYbbFn1VXkqkOJx2KWOdODk1So2NmLzBuy52BK7mVqHB8IV84qYheU8345qiqTmu8sjjJmsY2+lTt7v6CBagRpqhaXC9ONnG8MyqyRsUtSO/6hUi1ugqOdJeyeZBWqxW4gYqcLhb8jTaEg30wR0v8UwZqUFWRRHly4wNG9VQXX8CcJQlRT3JRPGVVu2WAphOEmRHyeAykJG2RLgb5mUFpdQSWv8fIhu6wTMMLi9bxoezGdtAFq5+O+PZwktIlV7BBa22q2CFTsDgh49g4Y4Ma+eaihuTUDMoAdVUBe+2GwLMknC523p6mDbbQbKqHQAyVk6TrZmgurH3IkNbj7KmHaGPIQFcUX/ol/di7vW0UdRme8IY5c22sDOpSHFg2AssXICXg6/BM6RTK/WEXquFtFEMN2TCBduabsnQtYdyP+rl1LoAzWiUrieqpwx4fd1oD/XNtyjLUNZsdP0lE3Wr/nhkYj5C7Uc2rzYLYswwUp6mAA+Ou9CK6mV1Tbhx7VMEPYjB6r38frk6BRilwqF793NBebnHapizOacGoFPCQtW3gagnNQ6auT7txsxCbQrPjkYkEUgusfKtcAD3Ihn2ATojpL0gq99+VXJ/EjI6Fc02cbTBCA6LZgAnUgC0VMeC6+0Joai+t5wgAW1CZ8m+cplR3OAYsQu1Hch1nN/UgNUKlqh/1Nxi4GYrU6WGq+LfRBzKQNWW8LuyKVrkTV4TbDTLG3Gpku1jqZ3FEyzp15hI2YYhXn8H9pKjSAiFTaWTLAkzV1FXpDtA8BW5YkM131g3uxNWV/+ONDP37Zju52YVc5Opy0iqtrP8nd+tSY26VgRKEaAs1CNZbPy0pdYWdjaJ3f07sIFG3NnJNhrxZNOLQQS+vlRsj3HQ3OFE6Oy4Qez6/u2mo9kEmXm6cvfyVIrxtdF256hltlha5ckvJbE4VRMwunyDXwctA70mDyWS1KqLWat0KntDqV3W2g6pog6RjukQ3OehTFfNzbbp4wKvilIrb8uqkDLFcXcrutAWoePFoCZKzzDSolETazOoprdwpvsXEPvNNsB87lmT5vCTaN8JQ064vmVFt5a0vlHKPQeYGoXOSqumVzevE9Ry80IDagDxJiDGqi02hqT7zW9TxNtfxVGi3/phau54s9BAmIIQspKA6GaliZPblwC2uGV9v+US/mzgb7h7x4pvMzYhadclKYdYX3JQ0CoXF7pa33a3CqQtBLbQlIbGbbwygMxVyeB8k1/v4BV4mkeJyoHaAJKUMVHrIwCQBk75Sc9UorJ8aGmTeO11XptbTVOcoo2LvYuzLIP48NtGt/q7wSBxzmz/GtUSpC4Ob6KlqM+JVd2y3IJwhFpArvZ3bk5jM6kZuvFC8+24e5xIc5fam8qagSdzmAdyE0UdDYcjBrNw01UIT95b8/sQuk1T2uRp1LG51Gg+Tb8sppZepZwX6k92fisyldqSaP2AvKAunu5M60b9UFW3HirmbHjXX8slQhlxPAnYTxRqpegsWLNXF44KcGkuOxm47V+46Z6Fcz4zMGMpuPrEQ18l1ORV7UJJbjSo3yTY7udJNOTGdpqvkSvGwNEZ383lrEm9rRnWc58tGEoiUHJSnsK82qzoAs2efHb05hJtPn5QbBxFXP1XjYz14mdpSldio7UrP5gH87h0DyzGT64Gd3fMP1KxBdpVCMP99BxPxoAywE+VWrbT7wp5GG9T0Kg8yAMQvXpEnGlxrOnMovVWoC43Z6U25acjI30jUsNeK4EZFOH2y0Xsj5NZSjquImodlk3sB3p6bSEObhbnZVZ4ONwM+ajPV0rScaaqNhnfkYzMgZvXGn/aVbyOJmpSTs5v0diGoJRXV6SjdAmEkobSXWUE1jtJIovbzU+MBxI5V6W/89uBS5xDtCzIqB10vBH+wUI3ogrPXpAF5z5kjgJzMIEmguodX4Q4947kVukq5uyNakYHDaH1QszcqZVXug5tJrg5P2OpsN9WNdedXclWdypI3YtLT0pRFuSFsYTBB1qhWY6u6vABGdZFrFrWLYWVw/T7u2me38azf6UK5pfq+QpPjMuiiXqSCk75lOVqDLgYBuZLuCoU8uc0bXEA0alqPOGcDBBp1RSPRJyP5NUZiGQ3FvRkTceUMsdZTyt50Fvd6c1FNqG2rFA0qaWYyQmEO4gSoCzY6DF8nt3CdNadqtQIqvCUHPFSinSvT2VEzqApsyNGih3C9zc+68oyDiiaUVcnMTWJfY46b3WkCT44aXE3677tQrAhdg150oLm8OBtUlKs8K69HuSzkhBUu4cNTZ1XYXqJ5xMFY+wejG5D5DVWoTSHUutnsdJebLAufhh27lKM2frJRx6NyowktGykDk2lJIBnwabT4LEO6WJ0Lgrpxs7FrmbM7iFhnSvL9UjkPYiwbQUsBhxJVpi439JFSI7MxNOUDmTGyola+sWYtuVKW24ob7Xg9iV35ZGKoFnbVmygICGIQKdeBKFsoeywTdAycAMGDyW9tktmVkUqYYweaEHPRakgJ15X0RBrYk6AmgHCtt4Kr43XoboQkfSiBnGhi8CHJEaeE5qB0Xev84U4ELaPMM9IRxKwWzVYmqRDEx+BovCpCqJCepJbnwfja9rBRrBVXlzIEklGWJfU8dO6WEJtvge5Y8HqDC/VE7JNJQdnNGDhQKXO6qnzzJDnzzzGV3LT0GyGIz19xdqAIoJ+CUo25Yh831Nhg6o2ey7NiLtGyEo5B3ltf1WVKfHRnqt0O7OvrSo0hOZhYwk3QLEiX5ELVEY5IykLlWrl1oGml/uC2nAB9ljLQIz0AizzIwtuVwNCZ/YRBW3BCCLZEd+WgI+VqoZjrzjent8EAqSI4aBYYq9haToegU82kPv6EOqCsSiOvUgtElWqs+HHktvHj3CLchOIJNM01+4ylMaRW0meLRDjtEGSnUobZwtbQp2oBowMiTTyXUs6kg7qQB0lAWh6RzTHcACm4UVOQnzWdAqORLAKuFHQSIwCLGKWb5K51uptrzteoK89H43G1hyAV3tQYXBJBfHnvA2qJlo8qSrIYo+bhVZNxo7a2A1AlXtqcJfgebOBT1UzoxO7GgtbJeGbs88SMDeq4GSqE1ocUTLmlPPVcvVs0sxVV2KAfVBeCMV5TsdfT3apW7FqvlgcSmlwxQ3GcVK6mzHCzMSwUQa9si8HRrEEZcDGqBYeYRlEXBfbjauGn03xRSKmaihyrNygylrIEiKAlATYdYzYzWV39QQ8VczDuwHmKPJ0OKtZB42r9VBTJqFi9a2auGJAFKfHYnqUTo+s71sUz7oRykGtfpiVNGhAfPc0B7cCUTTXmMt4kJdL8l1I9qRvXQYXDheAXQp1HFci4DWMhVQ1KuEZBMUXvy3XcwEgD3UA9fDo90W1BEbUiFW1g/YdWEXPXgYciHmdZyC6mhiwlBE0wNku+bEliZts8Oj1UBAGx2mZr4DHrJjLpJNnArN48Ua7T+rI5Sm1Jsih71CQa9SbKEtI8M5LEyVxH/D6JXJAm9kYAXhmnzyr52ljtH51UMrtpfMqDtJXW3MmbP7EeHpqzpmWkCHuyp254SNbHCGkfsdpXpIorH8zMzmzST7Wz8QIoRiH5IdfgDFa78kq7NpQnVDcKEu6SH2IZ4BPJWLx1TgO7+YlLwqX9Xy8TdlGB+e/EnrYNoGMvctHdHSr328qTJPaHlRzUvhi5/pQfrw1HtVIMzvKuNt7GTYlkDWDTNzCJWaT4Dun1rbg1wQKyieAc6lSLHKTPCO4arsQ57qLh6cpaVHTGuD+2qVyivZQyNRaKEHJAptyUUTqgIke3ALGXsDpITwUr1IBxdrt6yNUqhrLZgvitZofK5CaPmFqUTZmVWjr2eosFq6drGTEYOnkbxOFgNCdQ6MCsgXZysyI41I8ayDYoi1bROm2ae1Uptq4PPDBo0MOpxuvKzZ9zq1lX1EqC/QCVROoL0wmsLM7A3sEttNZyhGbCaCJKHtSazM5rRuodZ2fI5ETzkUDUgZHKyaYsBRVgBOdQ7dAgDgP0Ay4Iz9F7gXKyW5OLDIqd4/vIyWRGXqinpXpYihNz1kbblTkZ1Q6NvRWHHzg1pDkMDD7IiX0GVk3OreMWouuqikoZPOkFFo6lNHJqM+p07sM2b8ma80tu7GetYTCKOLjV21YBikC2eohJU26NMwW3iV1gNaqwyG4+L3hiFCOr6MxQBl6ZrMCI2sRIf2Vrwd+cgaq9D2sTDJffRGgGPHClkMGfghDwQDk0HGNXyoHjfGe0Adx2IkgDt5rryFwfmrq2KREOFZGouWUDiqz+GQ9VcbESPUIRxFtdbimIFQQgX4qg0nWzKts8iQ+KapFzLGBwpsp6dDYkJhm1IVJoA0qa4Vkjyat6Zn/yqouEv33EuIuphpzzsLRKWS5HtpdkFRDX27WcqMkOMHIhitYsq/TTlaDm5J2khocs6NBaXyrVmSPViIFYS7zK9x8cDOxcN2K7DrXcDkJwJKc3ULODrir/uSGtmZ2JDWrY6NKW7k1tfhgN6LTmxQPnMiC1IhnxSeipGqDGGZiWqC+Wcqk8uFyRKO8F6QIRjGOONqTBhR00+lEAxea7YwSBzZT2y5piKGUF5QHbUjYoS5lGQW4JpoqMsJP/CeGtgRDZGQGIoJ7MThxm4ETOU9M2jniomlYha/MnGoCZCCVz0Oq0OOhKKk6hWpdNk0O08pG9LNHNCYqWgJ1jCFnMbROGomHW6kTRRUOkMjNCJ16jqkKEE8AbqzqIGZFIZyPcTULtWhOzM3Z2N6ReQxhYp6RCBy+9pJaSQGennZYVub0J4H0WBxmr6LM1KdrYkLA5jWcWWkc5WxzkpszK59ZQs+AYkmKOxIHMlawY7Qbj7djsIVQD3wLleaTCJhd17C65CKWBTA123zBonFMFSbOaFbEQ1wZW/krjwkA28SQa2PMNTim7MTPfktVbHdAc0zF4BghVt71RrHSRaap/f9q34RXsqNWBQJRb/QQnd2PXzazT3Lo2gq0hEyKlOsijPBCns1dvO4OC4IQz1NLWmxPWQAPvOyUlhjsglYlcLjZXWjrT307HwhpGQFpH+ZuBW4W90RacF5AP+rDhRK7Yq7e5YCIzmboVhdP3XOT6DjS0V64JLy6K0xRFQtIrCJIzTnJph2bNrouuoxoUrtPqqGNzmKC/6skDQH31MDIzmdw6iMBBozr0sX4lOH9Vx3WnWzCudEGJ1SM3gie2l21gwVTQLyGjGZnMbk0BOkKuFInspqc+0ZOKrUr2Dt0qFTXXiGHd6fTcjWDDWdN7cr8XtWsKvfcnys6G31gKVFmtcts0s1L9WVHg7QywUH8yMzr/hLN5AjloztXTdnToFM+pVay09GIIpSDI1c4aUzpIfFGdKQtHKLg0GaAGqWmNiI5cze8XX25umCaj2PnYMwtiFB0yRG5SrZZ+gjNzpoGQJjioMIApSwp6ENSj0qlNuM9oOVfsbisp/bwTMqnfkD+R1YJe+Efk3NpYw0fU+lFTGoVGLTiZ2km0qqabegZnU1PN+Mufi3iqiuizGYNZf6PfQzUSVF31Slml+XLebrFanzNKSaqHZ0mh0bgmJ5bydkBwTfWA5GjDWimnyBHtOtUAB7RKIsWv7aQ3YcGtSUZ2+qXs+N3UpL8wnNJ/qCPogg1IEIMbrQuEGtCosYaaUFMP+VKj2QS5yTnWkz94x2GXMM7epdhrIxQi7GoZRRLW1trwwU4oQ6gYjROE+hSxNZJOdOO0Fsq5IZnYclc3J+lAzT8OTftx9GCfmEhGlFM+QDAim05rfToQBWoPFgs+rP2QuT6AWmgXBXlSv6KgmhOPLHG2I0N5QEl9oNRkkuTzUp1JKLW8ulqgzS7Q0jIXXpr976l6nXbevY0DVbGGq9egMwBuw449I9OGtazJKWRaVB9bY6VBrjwATR1HFKPXIY/IsOEqpvYC/cIZyhUiVYpwQw2mpg4sHCjHiVbeU/AJhyr+JtM9VOQhDwTZXEpRozbJhpeVmQfyThJTKutiHUcnDPO23OZT8ICnvWXisvj3VDDgL0p7YMHMqTmxbQCpMCqpFb0M7LwONzr/qAaF8dqCWyiTxC27+ABlq1EyFUEW/BxEWQHeCVoOBGKqTn/eUEGrmCY1iFtWQSBnGlN+X6dXk5oGwU3bwOI4Zs4C6teTW0qynA7kGjhyImSonaLYkSvi05zWPBCdKHSnG8UePDU+pjblUy96kRs2JDAuJDYSd2KynAKqli+euZg9T8lpARoUpPjqsHgSBZs9cBsn23w/ajwyS79f3poykjVhU4l65AcrXZS0615sXqLcSKkuwswWGl1voVqWqEembTrtq1K5hbLeGnpAkLMTzABGwp8aCNM9Td0L3oeUbHJWJqTDS7qFgFDg6Wqq6+jOVbks1jO5fH3lqAWXL3ArHbiTtRYqBA205dmFYxM5dRVuGpVbaSPddyYvtHByR5b5gfeEcVDmTY0feUmmowpLXxKkvMnB/TtJgrHeQ/hAZeNyvcW4ir7V9QAkonSXdWZcd3XLRsk15lhE7kE9gxT54BovyinVzNibu1nz6mQaKLhERlknwE4UImxTdJ2VXGSoByzlpgkF5SpSIY10pGh8rKJP0dJTUTw0XkmVg59q2KHPbmaIn7/A2NrzdDT4vuX3BOk3c0ziNVuF/TW+1EQN1fmBB6Jl87Ci1oVEREXeOLn0RVx5RHKzdnA2fwYB6vhZTwKv2vcmRT4AWaEnL0HTdjDnapfHtRSBDtyGtaNdz8LxDw5BCgM3CsXsRYxiTgZmlhTKG00sU1xqIpqscUsupPsWYYEapkcpF6fmWNJb0CfQtJj2qnBcS0mjHyk3XWgl/qQkdskmElpXizzX2Ikg3gLK+1R0A7Ixg1AZMpW7iPpUUh27WBeIjtkkdpSz04YqktdJsBjr71J82TXgudT12edJ+JI0D+BaZ19jLoDZ2zE6q0pD60Kj9mK+aQJmtxwZo3eg9PM8IIc9e0Syc9EHFet3NAZTTYUgPpIFBSBvhy2jO8tnstq9LhwznfWNYko1RcT52LhIAXc6eYMqoS5ruJvg90qOIx2IQF4Gl/7CNh67gYo4Nlg+spfyuQ1PiSvjsk9WN3MXSlSjI+mZz1LO3uq4HS7ZRZrcrereBNXPw5qaqKCEuGCr3LOUC7HecH0u5DB/U4u1pJrQYprqvMdtD87Z3jmLX6r1ampo5qNG5ZazAXV2RsXCTLWADa5eSjVIjytdhdBQR0hv/UhW15NTgUHhV893kt/XWKpLyc4h1NJWSr0Og3xX8jRkuHo9c9P8mmGqd+tyLMjgLF/U25GduZXh8JFaYwJ9oboAY6UgKFsQkYeGE2IdWJNAvEcmEIDp1Ikj5HN0ZWAUXCHKFfW72VU4Z6MUVDFOaGxLKvcqgCg3L5hCbIXh9uO5wdtN2qhQZherw7LzYbXwDW3+WRJ1EtfMLKUt53rHctTJezAoEw46ZWmuraNnp5SKcltZekt1/yYvRHc0dWQphzSg2j1ju40Tt8gSVzCBElsVoChR4FT2oqkFU92YZmjgddbVNZnMuiZUKgTJsEBrWDT+Ls773dwZoqR7F059EZURiKJ4dXK1Q+dqlpSdFtef+pYOwsXPkm0oU05dj0yRlisqkImhprGI92U1eZUJchdqaorT25IvR5QSgFbMDpcwEySNhjToTxeBitBz9SvNIdiLUH66wonsyW1KpPOB0IZdB1PBmZpO+C3KrmX10FGZaawKupqx6xSs7AREOtX1G1P4WZzZkd0qpURvghKGLSBAljxiyVRjKT85JwxmXaItIZmvSHyULX7NO5NeKBCCN8SSDZN9qk2oZbvm1zXxXj5zQvsUQaO6xkKw0dtqpeDEudLw6hfT7K3sBx05V2GCGjh5FIA8T76qiaq4QZrS1FesODgvUPWJhJMIpXI65xjKydUrb4nN71R1DqbIcte4ef3rDWGDPHeY6ZRVNiY7RqqexBwiECshzPgsEIVYrqoow+GtiQ6NBDEHJ/DWepkqKU9TL1n6A50Oq22KR024jfiRmz3JhF02kNK49cbrczM7UJGN3hgajtEAd8rcRXXXgPMRYmdNzs4/yryVcuuGoTdWdgdyJnalkpiFIRhVv7WFxEA6CZdTrdwp5sZhzcsaGx6MjWxLfhbEoDVrDamsTc6NMKOieDW1BY1nEFWuupYvrh4zPadcw5lzpesKSYudCqo4TmSr87jvy2aVCM8gMwNWOoEWkVonNsIeapIntdEFSxMqJZHBu31fcfE+OwcEFRJpuLQnGpKDQ0tt7pXXlDXTK1v9Tlw57ZREz+ueOTeDu3yzHFIkj8USR60camKP2dn4sjSVKXABZqJ4gVVrwOwEQdVl3AVdcNtWkfrfw0Wuer6/jiYyO8mkm0EVQRyYYum/+kF2gG+Vueo6hk4iXeX4y7RUpmZGJsreJS5VAygNoOPWk6dO89oUEciDtVNGocpcbo3MOuSRB90FeBMA3RQ1ECIUbS8cHVqdxEIsDMZQ4kwrekI1Idx+f7ZNUK0RHZ1BB2xcQ5tJc9VyrhSRTmYWKVfPHOMwxTp3EDiOIiyp3t64/i6qmmtOyaBITkkWuvCEU4WFVWikKE9mZ/HOLQkQ1NUoJnJRt84ZnILwfvT07UbVScMJ2tGI46nVlnuFoKfGi2SRvP1mcFN6MwRo50RVHF+rE1KtQCqsYe/7A/IKRa6yXBe31JHz9yHnxEx5EJThTmRrTjwvtSFAMTCVenWoG5UygFBC6OwKNO6ILGzlJInmlUjH3mT4PCn8EGBsQBYogkTfyK4kYLEu9FAnqx25EHYox4YTb65nmtIYohwOoZ4qYnOiU1M7QWWQR1KelXLI2bZ0sdE3VAsQgXRRo4f04Aiy+aAuDmr+JfJDtTChLtbJqdc5hArZ2FAMFcMv9qQlz4tiVaSxTfPr1cA08Cf2JrVU5aA0YHKaLaab5Bp07cx2dcZB3PbObV4f19RJHhDuuOVaNlbsOlu0GyC43afqnRCtmNLTPGj9mrlhQDbNQ6RaAjC12QPaS3jvSuPcuMmjYsm6IbnG3euNUAY7DjHiUG+pBiumSl+wMIlwM+80J5tqN7lWyck8c501wDEmdUBEQa7lIPbowjrEtK/ITAy1TNITVmNelcUppZUJbiJZnayhHWR6ZOeWpjx9deDLyWJEKXQiELe6pvZ4oZoQI+RKhTD6Rx74SldXB7PPB1eKdnbOzrn2U/Zegvo/VRZlu08q3dnGTeLioUIdZu9tRC7rbEAhd1VOhWtZ5gDkuIvqnCbYa+sn2X6wTN7wlm5K4uNRMBzXLMS9+7L3bI/Ofc58KnOlmBA100R//BCpvE96B82KYp/4AtOalv0QxVhWlBhWmFaNQeMiCzg98GDIp78vwFn+Zd2x1dFAJ66xk2GeuryFamglaY9aspFXhUlumy2awDaRpQH9oE5I9XaCizbtRODTOz+mymfixlpOFHDOnYIkt0zLT7VLgcsYY6aWi0ztBNdiluSwzQ4WbtIcA1rOv2tkg5OP3uRWy0OzV+WjhcrrChlIwP8HJit3VWm+BEgAAAAASUVORK5CYII=',
  tutor:'data:image/png;base64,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',
  student:'data:image/png;base64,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',
  parent:'data:image/png;base64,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'
};

/* ---------- Login ---------- */
function renderLogin(){
  const s=getSession();
  if(s){ location.hash='#/portal'; return; }
  $('#app').innerHTML=`<div class="login-page"><div class="card login-card">
    <img class="login-role-img" id="loginRoleImg" src="${ROLE_IMGS.admin}" alt="Admin" width="132" height="132">
    <h1>Portal Login</h1>
    <p class="muted login-intro">Admin, Tutor, Student or Parent — choose your role. Tutors, students and parents use the PIN the admin gave them.</p>
    <label for="role">Role</label><select id="role"><option value="admin">Admin</option><option value="tutor">Tutor</option><option value="student">Student</option><option value="parent">Parent</option></select>
    <div id="loginFields"></div>
    <p id="loginNote" class="small idle-note"></p>
    <p id="loginErr" class="small error"></p>
    <button type="button" id="loginBtn">Log in</button>
    <p class="small muted" id="loginHint"></p>
    <p class="small"><button type="button" class="secondary" id="forgotBtn">Forgot PIN?</button> <span class="muted">Admin: use the PIN you set. Tutors, Students and Parents: ask the admin for a PIN.</span></p>
  </div></div>`;
  const fields=()=>{ const r=$('#role').value;
    if(r==='admin') return `<label for="lName">Admin name</label><input id="lName" value="Nilofar" autocomplete="name"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="4–6 digit PIN">`;
    if(r==='tutor') return `<label for="lName">Tutor name</label><input id="lName" placeholder="Your name as added by the admin"><label for="lPin">PIN</label><input id="lPin" type="password" inputmode="numeric" placeholder="PIN given by the admin">`;
    if(r==='student') return `<label for="lName">Student name</label><input id="lName" placeholder="Student name"><label for="lPin">PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
    return `<label for="lName">Parent phone number</label><input id="lName" inputmode="tel" placeholder="Parent WhatsApp number"><label for="lPin">Parent PIN given by admin</label><input id="lPin" type="password" inputmode="numeric">`;
  };
  $('#loginFields').innerHTML=fields();
  // Menu "Student Login" opens this page with the Student role
  // pre-selected (hash #/login?role=student). Any of the four roles
  // may be pre-selected the same way.
  try{
    const qp=(location.hash.split('?')[1]||'').split('&');
    for(const p of qp){ if(p.indexOf('role=')===0){ const r=p.slice(5); if(['admin','tutor','student','parent'].indexOf(r)>=0){ $('#role').value=r; $('#loginFields').innerHTML=fields(); } } }
  }catch(e){}
  // Role emblem: the image above the form matches the selected role
  // from the moment the page loads and switches instantly on change.
  const setRoleImg=()=>{ const img=$('#loginRoleImg'); if(!img) return; const r=$('#role').value; img.src=ROLE_IMGS[r]||ROLE_IMGS.admin; img.alt=r.charAt(0).toUpperCase()+r.slice(1); };
  setRoleImg();
  // Idle-logout note: shown once after a 10-minute auto-logout.
  try{ if(sessionStorage.getItem(IDLE_NOTE_KEY)){ $('#loginNote').textContent='Logged out after 10 minutes of inactivity. Please log in again.'; sessionStorage.removeItem(IDLE_NOTE_KEY); } }catch(e){}
  $('#loginHint').textContent='Admin login works only for Nilofar. Her PIN is set once and shared across devices — a new device cannot set its own admin PIN. The PIN is never stored in plain text — see README.';
  $('#role').addEventListener('change', ()=>{ $('#loginFields').innerHTML=fields(); $('#loginErr').textContent=''; setRoleImg(); });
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
    // Fresh parent login starts on their first child (not a child
    // selected in an earlier login in this tab).
    parentProfileChildId=''; parentProfileFor='';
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
    ? [['dashboard','Dashboard'],['students','Students'],['attendance','Attendance'],['timetable','Timetable'],['tutors','Tutors'],['homework','Homework & Fees'],['progress','Progress'],['marks','Marks'],['reviews','Reviews'],['enquiries','Enquiries'],['questions','Questions'],['leave','Leave Requests'],['instagram','Instagram'],['ramadan','Ramadan'],['info','Madrasa Info']]
    : s.role==='tutor'
    ? [['dashboard','Dashboard'],['students','My Students'],['mysubjects','My Subjects'],['attendance','Attendance'],['timetable','My Timetable'],['homework','Homework'],['progress','Progress'],['marks','Marks'],['questions','Questions'],['leave','Leave Requests']]
    : s.role==='student'
    ? [['profile','My Profile'],['dashboard','My Portal'],['homework','My Homework'],['progress','My Progress'],['questions','Ask a Question'],['leave','Apply for Leave']]
    : [['profile','Your Child Profile'],['dashboard','Parent Portal'],['questions','Ask a Question'],['leave','Apply for Leave']];
  // Students and parents land on their profile; staff land on the dashboard.
  const defTab=(s.role==='student'||s.role==='parent')?'profile':'dashboard';
  const cur=(location.hash.split('/')[2]||defTab);
  const tab = tabs.some(([k])=>k===cur) ? cur : defTab;
  // Opening the Enquiries tab marks everything in it as seen — do it
  // before the sidebar is built so the badge clears in this render.
  if(s.role==='admin' && tab==='enquiries') markEnquiriesSeen();
  const newEnqCount = s.role==='admin' ? newEnquiries().length : 0;
  // Unanswered-questions badge (same pattern as the Enquiries badge):
  // the admin sees every unanswered question, a tutor sees only the
  // ones addressed to them. Students and parents get no badge.
  const newQCount = s.role==='admin' ? (db.questions||[]).filter(q=>q.status!=='answered').length
    : s.role==='tutor' ? unansweredQuestionsForTutor(s).length : 0;
  // Pending leave requests badge (same pattern as Enquiries/Questions):
  // the admin sees every pending request, a tutor sees only their own
  // class's students' pending requests. Students/parents get no badge.
  const newLeaveCount = s.role==='admin' ? (db.leaveRequests||[]).filter(l=>l.status==='pending').length
    : s.role==='tutor' ? pendingLeavesForTutor(s).length : 0;
  $('#app').innerHTML=`
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <h1 style="margin:0">Assalamu Alaikum, ${esc(s.name)}</h1>
      <span class="pill">${esc(s.role.toUpperCase())}</span>
    </div>
    <div style="height:14px"></div>
    <div class="portal-layout">
      <aside class="portal-sidebar" aria-label="Portal sections">
        <div class="portal-user"><div class="portal-user-row"><img class="portal-user-avatar" src="${ROLE_IMGS[s.role]||ROLE_IMGS.admin}" alt="${esc(s.role)}" width="44" height="44"><strong>${esc(s.name)}</strong></div><span class="pill">${esc(s.role.toUpperCase())}</span></div>
        <nav class="portal-nav">${tabs.map(([k,l])=>{
          const badge=(k==='enquiries' && newEnqCount>0)?`<span class="nav-badge" aria-label="${newEnqCount} new ${newEnqCount===1?'enquiry':'enquiries'}">${newEnqCount}</span>`
            :(k==='questions' && newQCount>0)?`<span class="nav-badge" aria-label="${newQCount} unanswered ${newQCount===1?'question':'questions'}">${newQCount}</span>`
            :(k==='leave' && newLeaveCount>0)?`<span class="nav-badge" aria-label="${newLeaveCount} pending leave ${newLeaveCount===1?'request':'requests'}">${newLeaveCount}</span>`:'';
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
/* ---------- Subjects per student (admin assigns; tutors see by subject) ----------
   The 8 subjects the madrasa teaches (same names as the Courses page).
   A student's subjects live on the student row as one comma-separated
   string (subjects column, set by the admin in the Students tab).
   Tutors type their subject as free text, so matching is by a
   normalised key, not exact text: 'Tajweed' matches 'Tajweed with
   Tilawah Correction', 'Qur'an' matches 'Qur’an (Nazra)'. Older
   cached rows have no subjects at all — that is treated as "no
   subjects yet", never an error. */
const SUBJECT_NAMES=['Qur’an (Nazra)','Tajweed with Tilawah Correction','Hifz','Arabic','Islamic Studies','Duas & Akhlaq','Seerah','Fiqh'];
function subjectKey(name){
  const s=String(name||'').toLowerCase().replace(/[’‘`]/g,"'").replace(/'/g,'');
  if(!s.trim()) return '';
  if(s.includes('tajweed')||s.includes('tilawah')) return 'tajweed';
  if(s.includes('hifz')) return 'hifz';
  if(s.includes('arabic')) return 'arabic';
  if(s.includes('islamic')) return 'islamic';
  if(s.includes('dua')||s.includes('akhlaq')) return 'duas';
  if(s.includes('seerah')) return 'seerah';
  if(s.includes('fiqh')) return 'fiqh';
  if(s.includes('quran')||s.includes('nazra')) return 'quran';
  return s.replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}
function subjectDisplayName(key){
  return SUBJECT_NAMES.find(x=>subjectKey(x)===key)||null;
}
function studentSubjects(st){
  if(!st) return [];
  const raw=st.subjects;
  const arr=Array.isArray(raw)?raw:String(raw||'').split(',');
  return arr.map(x=>String(x).trim()).filter(Boolean);
}
function tutorSubjectKeys(t){
  if(!t||!t.subject) return [];
  const seen=new Set(); const out=[];
  String(t.subject).split(',').map(p=>p.trim()).filter(Boolean).forEach(label=>{
    const key=subjectKey(label);
    if(key && !seen.has(key)){ seen.add(key); out.push({key, label}); }
  });
  return out;
}
function studentsForSubjectKey(key){
  return db.students.filter(x=>studentSubjects(x).some(n=>subjectKey(n)===key));
}

/* ---------- Portal tabs ---------- */
function renderPortalTab(s, tab){
  const el=$('#portalBody');
  if(tab==='dashboard') return renderDashboard(s, el);
  if(tab==='profile') return renderProfileTab(s, el);
  if(tab==='marks') return renderMarksTab(s, el);
  if(tab==='students') return renderStudentsTab(s, el);
  if(tab==='mysubjects') return renderMySubjectsTab(s, el);
  if(tab==='attendance') return renderAttendanceTab(s, el);
  if(tab==='timetable') return renderTimetableTab(s, el);
  if(tab==='tutors') return renderTutorsTab(s, el);
  if(tab==='homework') return renderHomeworkTab(s, el);
  if(tab==='progress') return renderProgressTab(s, el);
  if(tab==='reviews') return renderReviewsTab(s, el);
  if(tab==='enquiries') return renderEnquiriesTab(s, el);
  if(tab==='questions') return renderQuestionsTab(s, el);
  if(tab==='leave') return renderLeaveTab(s, el);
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
  downloadCSV('students.csv', ['Name','Age','Class','Subjects','Parent Name','Parent Phone','Login PIN set','Parent PIN set'],
    list.map(x=>[x.name, x.age||'', x.classLevel||'', studentSubjects(x).join('; '), x.parentName||'', x.parentPhone||'', x.pinHash?'Yes':'No', x.parentPinHash?'Yes':'No']));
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
/* ---------- My Profile / Your Child Profile ----------
   One page with ALL of a student's real details: what they study
   (class timetable + progress levels), marks, homework done/pending,
   attendance counts + recent records, and fees. Students see only
   their own data; parents see only their own children (with a child
   selector when there is more than one). Nothing is invented — an
   empty section says so plainly. Meeting links are shown only to
   the enrolled student, never to parents. */
function marksForStudent(st){ return (db.marks||[]).filter(m=>normQName(m.studentName)===normQName(st.name)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))); }
function attendanceCounts(studentId){
  let present=0, late=0, absent=0; const recent=[];
  Object.keys(db.attendance||{}).sort().forEach(d=>{ const v=db.attendance[d]&&db.attendance[d][studentId]; if(!v) return; if(v==='present') present++; else if(v==='late') late++; else if(v==='absent') absent++; recent.push({date:d, status:v}); });
  return {present, late, absent, recent:recent.slice(-5).reverse()};
}
function profileHTML(st, withLinks){
  const slots=sortedTimetable(db.timetable.filter(t=>!t.classLevel || t.classLevel===st.classLevel));
  const assigned=studentSubjects(st);
  const subjects=[...new Set(slots.map(t=>t.subject||'').filter(Boolean))];
  const marks=marksForStudent(st);
  const hw=[...db.homework.filter(h=>h.studentId===st.id)].sort((a,b)=>String(b.dueDate||'').localeCompare(String(a.dueDate||'')));
  const fees=db.fees.filter(f=>f.studentId===st.id);
  const att=attendanceCounts(st.id);
  return `<div class="card"><h3>👤 ${esc(st.name)}</h3>
    <p>Class: <strong>${esc(st.classLevel||'—')}</strong> · Age: <strong>${esc(st.age||'—')}</strong></p>
    <p class="small muted">Parent: ${esc(st.parentName||'—')} · ${esc(st.parentPhone||'—')}${st.address?` · ${esc(st.address)}`:''}</p></div>
  <div style="height:14px"></div>
  <div class="card"><h3>📚 What I'm studying</h3>
    ${assigned.length?`<p>Subjects: <strong>${assigned.map(esc).join(' · ')}</strong></p>`:subjects.length?`<p>Subjects (from timetable): <strong>${subjects.map(esc).join(' · ')}</strong></p>`:'<p class="muted">No subjects assigned yet — the admin assigns subjects in the Students tab.</p>'}
    ${classTimesHTML(st, withLinks)}
    <h4>Progress</h4>${progressSummary(st.id)}</div>
  <div style="height:14px"></div>
  <div class="card"><h3>📝 Marks</h3>
    ${marks.length?`<div class="table-scroll"><table class="marks-table"><thead><tr><th>Subject</th><th>Test</th><th>Marks</th><th>Date</th></tr></thead><tbody>${marks.map(m=>`<tr><td>${esc(m.subject||'—')}</td><td>${esc(m.testName||'—')}</td><td><strong>${esc(m.obtained)}</strong> / ${esc(m.total)}</td><td>${esc(m.date||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No marks added yet — the admin or your tutor adds marks after tests.</p>'}</div>
  <div style="height:14px"></div>
  <div class="card"><h3>📋 Homework</h3>
    ${hw.length?hw.map(h=>{ const overdue=h.status!=='done' && h.dueDate && h.dueDate<todayISO(); return `<p>• <strong>${esc(h.title)}</strong> <span class="pill ${h.status==='done'?'ok':'warn'}">${h.status==='done'?'✅ Done':'⏳ Pending'}</span>${overdue?' <span class="pill warn">Overdue</span>':''} <span class="muted">· Due ${esc(h.dueDate||'—')}${h.status==='done'&&h.completedAt?` · Completed ${esc(String(h.completedAt).slice(0,10))}`:''}</span></p>`; }).join(''):'<p class="muted">No homework assigned yet.</p>'}</div>
  <div style="height:14px"></div>
  <div class="card"><h3>🗓️ Attendance</h3>
    <p><span class="pill ok">✅ Present: ${att.present}</span> <span class="pill">Late: ${att.late}</span> <span class="pill warn">Absent: ${att.absent}</span></p>
    ${att.recent.length?`<ul>${att.recent.map(r=>`<li>${esc(r.date)} — ${esc(r.status)}</li>`).join('')}</ul>`:'<p class="muted">No attendance marked yet.</p>'}</div>
  <div style="height:14px"></div>
  <div class="card"><h3>💰 Fees</h3>
    ${fees.length?fees.map(f=>{ const overdue=f.status!=='paid' && f.dueDate && f.dueDate<todayISO(); return `<p>• <strong>₹${esc(f.amount)}</strong> (${esc(f.label||'')}) <span class="pill ${f.status==='paid'?'ok':'warn'}">${f.status==='paid'?'✅ Paid':'⏳ Pending'}</span>${overdue?' <span class="pill warn">Overdue</span>':''} <span class="muted">· Due ${esc(f.dueDate||'—')}</span></p>`; }).join(''):'<p class="muted">No fee reminders.</p>'}</div>`;
}
let parentProfileChildId='';
let parentProfileFor=''; // parent phone the child selection belongs to
function renderProfileTab(s, el){
  if(s.role==='student'){
    const st=studentById(s.studentId);
    if(!st){ el.innerHTML='<div class="card">Student not found.</div>'; return; }
    el.innerHTML=`<h2>👤 My Profile</h2>${profileHTML(st, true)}`;
    return;
  }
  if(s.role==='parent'){
    const kids=scopedStudents(s);
    if(!kids.length){ el.innerHTML='<div class="card">No children found for this phone number.</div>'; return; }
    // A different parent logging in (same tab) starts on their first
    // child instead of keeping the previous parent's selection.
    if(parentProfileFor!==s.phone){ parentProfileFor=s.phone; parentProfileChildId=''; }
    if(!kids.some(k=>k.id===parentProfileChildId)) parentProfileChildId=kids[0].id;
    const st=studentById(parentProfileChildId)||kids[0];
    el.innerHTML=`<h2>👤 Your Child Profile</h2>
    ${kids.length>1?`<div class="card"><label>Child</label><select id="profChild">${kids.map(k=>`<option value="${k.id}" ${k.id===st.id?'selected':''}>${esc(k.name)}</option>`).join('')}</select></div><div style="height:14px"></div>`:''}
    ${profileHTML(st, false)}`;
    const sel=$('#profChild'); if(sel) sel.addEventListener('change', ()=>{ parentProfileChildId=sel.value; renderPortalTab(s,'profile'); });
    return;
  }
  el.innerHTML='<div class="card">This page is for students and parents.</div>';
}
/* ---------- Marks (test scores) ----------
   Admin and tutors add / edit / delete marks per student; tutors only
   their own class's students (scopedStudents). Students and parents
   see marks read-only in My Profile / Your Child Profile. */
function renderMarksTab(s, el){
  if(s.role!=='admin' && s.role!=='tutor'){ el.innerHTML='<div class="card">Marks are managed by the admin and tutors.</div>'; return; }
  const students=scopedStudents(s);
  let editingMkId=null;
  const listHTML=(fStu='')=>{
    const rows=(db.marks||[]).filter(m=>students.some(x=>normQName(x.name)===normQName(m.studentName)) && (!fStu || normQName(m.studentName)===normQName(fStu))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    if(!rows.length) return '<p class="muted">No marks yet — add one above.</p>';
    return `<div class="table-scroll"><table class="marks-table"><thead><tr><th>Student</th><th>Subject</th><th>Test</th><th>Marks</th><th>Date</th><th></th></tr></thead><tbody>${rows.map(m=>`<tr><td>${esc(m.studentName)}</td><td>${esc(m.subject||'—')}</td><td>${esc(m.testName||'—')}</td><td><strong>${esc(m.obtained)}</strong> / ${esc(m.total)}</td><td>${esc(m.date||'—')}</td><td><button type="button" class="secondary" data-mkedit="${m.id}">Edit</button> <button type="button" class="danger" data-mkdel="${m.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  };
  el.innerHTML=`<h2>📝 Marks ${s.role==='tutor'?'(your class only)':''}</h2>
  <p class="muted">Add test marks per student. Students and parents see them read-only in My Profile / Your Child Profile.</p>
  <div class="card"><h3 id="mkFormTitle">Add marks</h3>
    <label>Student</label><select id="mkStudent">${students.map(x=>`<option value="${esc(x.name)}">${esc(x.name)}${x.classLevel?` — ${esc(x.classLevel)}`:''}</option>`).join('')}</select>
    <div class="form-row"><div><label>Subject</label><input id="mkSubject" placeholder="e.g. Tajweed"></div><div><label>Test name</label><input id="mkTest" placeholder="e.g. Monthly test"></div></div>
    <div class="form-row"><div><label>Marks obtained</label><input id="mkObtained" type="number" min="0" step="any"></div><div><label>Total marks</label><input id="mkTotal" type="number" min="1" step="any"></div></div>
    <label>Date</label><input id="mkDate" type="date" value="${todayISO()}">
    <p id="mkErr" class="small error"></p>
    <div style="height:10px"></div><button type="button" id="mkSave">Save marks</button></div>
  <div style="height:14px"></div>
  <div class="card"><h3>All marks</h3>
    <label>Student</label><select id="mkFilter"><option value="">All students</option>${students.map(x=>`<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select>
    <div id="mkList">${listHTML()}</div></div>`;
  const bindList=()=>{
    document.querySelectorAll('[data-mkedit]').forEach(b=>b.addEventListener('click', ()=>{ const m=(db.marks||[]).find(x=>x.id===b.dataset.mkedit); if(!m) return; editingMkId=m.id; $('#mkFormTitle').textContent='Edit marks'; $('#mkStudent').value=m.studentName; $('#mkSubject').value=m.subject||''; $('#mkTest').value=m.testName||''; $('#mkObtained').value=m.obtained; $('#mkTotal').value=m.total; $('#mkDate').value=m.date||''; $('#mkSave').textContent='Save changes'; }));
    document.querySelectorAll('[data-mkdel]').forEach(b=>b.addEventListener('click', ()=>{ if(!confirm('Delete these marks?')) return; const m=(db.marks||[]).find(x=>x.id===b.dataset.mkdel); db.marks=(db.marks||[]).filter(x=>x.id!==b.dataset.mkdel); saveDB(db); if(m) logActivity('marks', 'Marks deleted for '+m.studentName+': '+(m.subject||'')+' — '+(m.testName||''), s.name); renderPortalTab(s,'marks'); }));
  };
  bindList();
  $('#mkFilter').addEventListener('change', ()=>{ $('#mkList').innerHTML=listHTML($('#mkFilter').value); bindList(); });
  $('#mkSave').addEventListener('click', ()=>{
    const studentName=$('#mkStudent').value, subject=$('#mkSubject').value.trim(), testName=$('#mkTest').value.trim();
    const obtained=Number($('#mkObtained').value), total=Number($('#mkTotal').value), date=$('#mkDate').value;
    const err=$('#mkErr');
    if(!studentName){ err.textContent='Choose a student.'; return; }
    if(!subject){ err.textContent='Subject is required.'; return; }
    if(!testName){ err.textContent='Test name is required.'; return; }
    if(isNaN(obtained) || obtained<0){ err.textContent='Enter the marks obtained.'; return; }
    if(isNaN(total) || total<=0){ err.textContent='Enter the total marks.'; return; }
    if(obtained>total){ err.textContent='Marks obtained cannot be more than the total marks.'; return; }
    err.textContent='';
    if(editingMkId){ const m=(db.marks||[]).find(x=>x.id===editingMkId); if(m){ m.studentName=studentName; m.subject=subject; m.testName=testName; m.obtained=obtained; m.total=total; m.date=date; saveDB(db); logActivity('marks', 'Marks updated for '+studentName+': '+subject+' — '+testName+' ('+obtained+'/'+total+')', s.name); } }
    else { db.marks.push({id:uid(), studentName, subject, testName, obtained, total, date, addedBy:s.name, createdAt:new Date().toISOString()}); saveDB(db); logActivity('marks', 'Marks added for '+studentName+': '+subject+' — '+testName+' ('+obtained+'/'+total+')', s.name); }
    editingMkId=null; toast('Marks saved.'); renderPortalTab(s,'marks');
  });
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
      <span class="small">Subjects: ${studentSubjects(st).length?esc(studentSubjects(st).join(' · ')):'<span class="muted">No subjects assigned yet</span>'}</span><br>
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
      <label>Subjects (tick all this student takes)</label>
      <div class="subj-checks">${SUBJECT_NAMES.map(n=>`<label><input type="checkbox" class="nsSubject" value="${esc(n)}" ${(st?studentSubjects(st):[]).some(x=>subjectKey(x)===subjectKey(n))?'checked':''}> ${esc(n)}</label>`).join('')}</div>
      <div style="height:10px"></div><button type="button" id="nsSave">${st?'Save changes':'Save student'}</button></div>`;
    $('#nsSave').addEventListener('click', ()=>{
      const name=$('#nsName').value.trim(); if(!name){ toast('Name is required.'); return; }
      const subjects=[...document.querySelectorAll('.nsSubject:checked')].map(c=>c.value).join(', ');
      const vals={name, age:$('#nsAge').value, classLevel:$('#nsClass').value.trim(), parentName:$('#nsParent').value.trim(), parentPhone:$('#nsPhone').value.trim(), address:$('#nsAddress').value.trim(), subjects};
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
/* ---------- Tutor: My Subjects ----------
   Students grouped BY SUBJECT: for each subject this tutor teaches,
   the students who take that subject (name + class). A tutor sees
   ONLY students taking their own subject(s) — never students of
   other subjects. Class-based scoping for homework / progress /
   marks / questions / leave is untouched; this tab only ADDS the
   subject view. (The tutor's existing "My Students" tab stays
   class-scoped, exactly as before.) */
function renderMySubjectsTab(s, el){
  if(s.role!=='tutor'){ el.innerHTML='<div class="card">This page is for tutors.</div>'; return; }
  const t=db.tutors.find(x=>x.id===s.tutorId);
  if(!t){ el.innerHTML='<div class="card">Tutor profile not found — please ask the admin to check your tutor record.</div>'; return; }
  const keys=tutorSubjectKeys(t);
  if(!keys.length){
    el.innerHTML=`<h2>📚 My Subjects</h2><div class="card"><p>Your subject is not set — please ask the admin to set it in the Tutors tab.</p><p class="muted">Once the admin sets your subject, the students taking that subject will be listed here, grouped by subject.</p></div>`;
    return;
  }
  const groups=keys.map(({key, label})=>{
    const name=subjectDisplayName(key)||label;
    const list=studentsForSubjectKey(key).sort((a,b)=>a.name.localeCompare(b.name));
    return {name, list};
  });
  el.innerHTML=`<h2>📚 My Subjects</h2>
  <p class="muted">Students taking your subject${keys.length>1?'s':''}, grouped by subject. Only students taking your subject${keys.length>1?'s':''} are shown here.</p>
  ${groups.map(g=>`<div class="card" style="margin-bottom:12px"><h3>${esc(g.name)} (${g.list.length})</h3>
    ${g.list.length?`<ul>${g.list.map(st=>`<li><strong>${esc(st.name)}</strong> <span class="muted">· ${esc(st.classLevel||'No class')}</span></li>`).join('')}</ul>`:`<p class="muted">No students assigned to this subject yet — the admin can assign subjects in the Students tab.</p>`}</div>`).join('')}`;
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
    ${isAdmin && t.meetingLink?`<br><span class="small" style="overflow-wrap:anywhere">Meeting link: <a href="${esc(t.meetingLink)}" target="_blank" rel="noopener">${esc(t.meetingLink)}</a></span>`:''}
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
/* ---------- Ask a Question (doubts) ----------
   Students and parents ask a question to a CHOSEN tutor; it shows in
   that tutor's login, and the admin sees every question. Matching is
   by tutor name (the session already stores the tutor's name, as
   elsewhere in the app). A student's "My Questions" are the ones they
   asked (by asker name + role); a parent's are the ones they asked on
   behalf of a child. Tutors and parents never see other people's
   questions. Questions sync through the Supabase 'questions' table
   like the other tables — see sbPullRemote/sbPush for the
   missing-table tolerance (the table is created separately, so a
   failed questions pull/push must never break the rest of sync). */
function normQName(n){ return String(n||'').trim().toLowerCase(); }
function questionsForTutor(s){
  return (db.questions||[]).filter(q=>normQName(q.tutorName)===normQName(s.name));
}
function unansweredQuestionsForTutor(s){ return questionsForTutor(s).filter(q=>q.status!=='answered'); }
function myQuestions(s){
  if(s.role==='student') return (db.questions||[]).filter(q=>q.askerRole==='student' && normQName(q.askerName)===normQName(s.name));
  if(s.role==='parent') return (db.questions||[]).filter(q=>q.askerRole==='parent' && normQName(q.askerName)===normQName(s.name));
  return [];
}
function fmtQDate(iso){ const v=String(iso||''); return v? v.slice(0,10)+' '+v.slice(11,16) : '—'; }
function questionCardHTML(q, o){
  o=o||{};
  const statusPill=q.status==='answered'?'<span class="pill ok">✅ Answered</span>':'<span class="pill warn">⏳ Pending</span>';
  const meta=[];
  if(o.showAsker) meta.push(esc(q.askerName)+' ('+(q.askerRole==='parent'?'Parent':'Student')+')');
  if(o.showAsker && q.askerRole==='parent' && q.studentName) meta.push('for '+esc(q.studentName));
  if(o.showTutor) meta.push('To: '+esc(q.tutorName));
  meta.push(fmtQDate(q.createdAt));
  let h=`<div class="card" style="margin-bottom:10px"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><strong>${esc(q.question)}</strong> ${statusPill}</div>
  <p class="small muted">${meta.join(' · ')}</p>`;
  if(q.status==='answered' && q.answer) h+=`<p><strong>💬 Answer${q.answeredAt?' · '+fmtQDate(q.answeredAt):''}:</strong> ${esc(q.answer)}</p>`;
  if(o.canReply) h+=`<label>Your reply</label><textarea rows="2" data-qanswer="${q.id}" placeholder="Type your answer here…">${esc(q.answer||'')}</textarea>
  <div style="height:8px"></div><button type="button" data-qsend="${q.id}">${q.status==='answered'?'Update reply':'Send reply'}</button>`;
  if(o.canDelete) h+=`<div style="height:8px"></div><button type="button" class="danger" data-qdel="${q.id}">Delete</button>`;
  return h+'</div>';
}
function bindQuestionReplies(s){
  document.querySelectorAll('[data-qsend]').forEach(b=>b.addEventListener('click', ()=>{
    const q=db.questions.find(x=>x.id===b.dataset.qsend); if(!q) return;
    const ta=document.querySelector('[data-qanswer="'+q.id+'"]');
    const ans=ta?ta.value.trim():'';
    if(!ans){ toast('Type your reply first.'); return; }
    q.answer=ans; q.status='answered'; q.answeredAt=new Date().toISOString();
    saveDB(db);
    logActivity('question', s.name+' answered a question from '+q.askerName+' (to '+q.tutorName+')', s.name);
    toast('Reply sent.');
    renderPortalTab(s,'questions');
  }));
}
function renderQuestionsTab(s, el){
  if(s.role==='student' || s.role==='parent'){
    const isParent=s.role==='parent';
    const kids=isParent? scopedStudents(s) : [];
    const tutors=db.tutors;
    const mine=myQuestions(s).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
    const canAsk=tutors.length>0 && (!isParent || kids.length>0);
    el.innerHTML=`<h2>❓ Ask a Question</h2>
    <p class="muted">Have a doubt in your studies? Choose a tutor and ask — the tutor will reply here.${isParent?' You are asking on behalf of your child.':''}</p>
    <div class="card"><h3>Ask a tutor</h3>
      ${canAsk?`
      ${isParent?`<label>Child</label><select id="qChild">${kids.map(k=>`<option value="${esc(k.name)}">${esc(k.name)}</option>`).join('')}</select>`:''}
      <label>Tutor</label><select id="qTutor">${tutors.map(t=>`<option value="${esc(t.name)}">${esc(t.name)}${t.subject?` — ${esc(t.subject)}`:''}</option>`).join('')}</select>
      <label>Your question</label><textarea id="qText" rows="3" placeholder="Type your doubt here…"></textarea>
      <p id="qErr" class="small error"></p>
      <div style="height:10px"></div><button type="button" id="qSend">Send question</button>`
      :`<p class="muted">${!tutors.length?'No tutors yet — the admin adds tutors in the Tutors tab.':'No children found for this parent phone number.'}</p>`}
    </div>
    <div style="height:14px"></div>
    <h3>My Questions (${mine.length})</h3>
    ${mine.map(q=>questionCardHTML(q,{showTutor:true})).join('')||'<div class="card"><p class="muted">No questions yet.</p></div>'}`;
    const send=$('#qSend');
    if(send) send.addEventListener('click', ()=>{
      const tutorName=$('#qTutor').value;
      const text=$('#qText').value.trim();
      if(!tutorName){ $('#qErr').textContent='Choose a tutor to send your question to.'; return; }
      if(!text){ $('#qErr').textContent='Type your question first.'; return; }
      const stName=isParent ? $('#qChild').value : s.name;
      db.questions.push({id:uid(), askerName:s.name, askerRole:s.role, studentName:stName, tutorName, question:text, answer:'', status:'pending', createdAt:new Date().toISOString(), answeredAt:''});
      saveDB(db);
      toast('Question sent to '+tutorName+'.');
      renderPortalTab(s,'questions');
    });
    return;
  }
  if(s.role==='tutor'){
    const mine=questionsForTutor(s).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
    const un=mine.filter(q=>q.status!=='answered').length;
    el.innerHTML=`<h2>❓ Questions for you (${mine.length})</h2>
    <p class="muted">${un?`<span class="pill warn">${un} unanswered</span>`:'<span class="pill ok">All answered ✅</span>'} Questions students and parents send to you appear here.</p>
    ${mine.map(q=>questionCardHTML(q,{showAsker:true, canReply:true})).join('')||'<div class="card"><p class="muted">No questions for you yet.</p></div>'}`;
    bindQuestionReplies(s);
    return;
  }
  // admin: every question, for every tutor; can reply to any and delete.
  const all=[...(db.questions||[])].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
  const un=all.filter(q=>q.status!=='answered').length;
  el.innerHTML=`<h2>❓ Questions (${all.length})</h2>
  <p class="muted">${un?`<span class="pill warn">${un} unanswered</span>`:'<span class="pill ok">All answered ✅</span>'} Every question from students and parents, for every tutor.</p>
  ${all.map(q=>questionCardHTML(q,{showAsker:true, showTutor:true, canReply:true, canDelete:true})).join('')||'<div class="card"><p class="muted">No questions yet.</p></div>'}`;
  bindQuestionReplies(s);
  document.querySelectorAll('[data-qdel]').forEach(b=>b.addEventListener('click', ()=>{ if(!confirm('Delete this question?')) return; db.questions=db.questions.filter(q=>q.id!==b.dataset.qdel); saveDB(db); renderPortalTab(s,'questions'); }));
}
/* ---------- Leave requests ----------
   Students and parents apply for leave (from/to dates + reason);
   the tutor of their class approves or rejects it with a note, and
   the admin can decide any request. Scoping matches questions/marks:
   a tutor sees only their own class's students' requests, a parent
   sees only their own children's, a student only their own. */
function leaveStatusPill(l){
  if(l.status==='approved') return '<span class="pill ok">✅ Approved</span>';
  if(l.status==='rejected') return '<span class="pill warn">❌ Rejected</span>';
  return '<span class="pill warn">⏳ Pending</span>';
}
function myLeaves(s){
  if(s.role==='student') return (db.leaveRequests||[]).filter(l=>l.askerRole==='student' && normQName(l.askerName)===normQName(s.name));
  if(s.role==='parent') return (db.leaveRequests||[]).filter(l=>l.askerRole==='parent' && normQName(l.askerName)===normQName(s.name));
  return [];
}
function leavesForTutor(s){
  const names=new Set(scopedStudents(s).map(x=>normQName(x.name)));
  return (db.leaveRequests||[]).filter(l=>names.has(normQName(l.studentName)));
}
function pendingLeavesForTutor(s){ return leavesForTutor(s).filter(l=>l.status==='pending'); }
function leaveCardHTML(l, o){
  o=o||{};
  const meta=[];
  if(o.showAsker) meta.push(esc(l.askerName)+' ('+(l.askerRole==='parent'?'Parent':'Student')+')');
  if(o.showAsker && l.askerRole==='parent' && l.studentName) meta.push('for '+esc(l.studentName));
  meta.push(esc(l.fromDate)+' → '+esc(l.toDate));
  meta.push(fmtQDate(l.createdAt));
  let h=`<div class="card" style="margin-bottom:10px"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><strong>📅 Leave: ${esc(l.fromDate)} → ${esc(l.toDate)}</strong> ${leaveStatusPill(l)}</div>
  <p class="small muted">${meta.join(' · ')}</p>
  <p><strong>Reason:</strong> ${esc(l.reason)}</p>`;
  if(l.status!=='pending'){
    h+=`<p><strong>${l.status==='approved'?'✅ Approved':'❌ Rejected'}${l.reviewedBy?' by '+esc(l.reviewedBy):''}${l.decidedAt?' · '+fmtQDate(l.decidedAt):''}:</strong> ${esc(l.reviewNote||'—')}</p>`;
  }
  if(o.canReview && l.status==='pending'){
    h+=`<label>Note (optional)</label><textarea rows="2" data-lvnote="${l.id}" placeholder="Add a note for the student/parent…"></textarea>
    <div style="height:8px"></div><div style="display:flex;gap:8px;flex-wrap:wrap">
    <button type="button" data-lvok="${l.id}">✅ Approve</button>
    <button type="button" class="danger" data-lvno="${l.id}">❌ Reject</button></div>`;
  }
  return h+'</div>';
}
function decideLeave(s, l, status){
  const ta=document.querySelector('[data-lvnote="'+l.id+'"]');
  l.status=status; l.reviewedBy=s.name; l.reviewNote=ta?ta.value.trim():''; l.decidedAt=new Date().toISOString();
  saveDB(db);
  logActivity('leave', s.name+' '+status+' a leave request from '+l.askerName+' ('+l.studentName+', '+l.fromDate+' → '+l.toDate+')', s.name);
  toast(status==='approved'?'Leave approved.':'Leave rejected.');
  renderPortalTab(s,'leave');
}
function bindLeaveReview(s){
  document.querySelectorAll('[data-lvok]').forEach(b=>b.addEventListener('click', ()=>{
    const l=db.leaveRequests.find(x=>x.id===b.dataset.lvok); if(!l) return;
    decideLeave(s, l, 'approved');
  }));
  document.querySelectorAll('[data-lvno]').forEach(b=>b.addEventListener('click', ()=>{
    const l=db.leaveRequests.find(x=>x.id===b.dataset.lvno); if(!l) return;
    decideLeave(s, l, 'rejected');
  }));
}
function renderLeaveTab(s, el){
  if(s.role==='student' || s.role==='parent'){
    const isParent=s.role==='parent';
    const kids=isParent? scopedStudents(s) : [];
    const mine=myLeaves(s).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
    const canApply=!isParent || kids.length>0;
    el.innerHTML=`<h2>📅 Apply for Leave</h2>
    <p class="muted">Need a few days off from classes? Apply here — your tutor will approve or reject it and you will see the answer here.${isParent?' You are applying on behalf of your child.':''}</p>
    <div class="card"><h3>New leave request</h3>
      ${canApply?`
      ${isParent?`<label>Child</label><select id="lvChild">${kids.map(k=>`<option value="${esc(k.name)}">${esc(k.name)}</option>`).join('')}</select>`:''}
      <div class="form-row">
        <div><label>From date</label><input id="lvFrom" type="date"></div>
        <div><label>To date</label><input id="lvTo" type="date"></div>
      </div>
      <label>Reason</label><textarea id="lvReason" rows="3" placeholder="Why do you need leave? e.g. family function, travelling, not feeling well…"></textarea>
      <p id="lvErr" class="small error"></p>
      <div style="height:10px"></div><button type="button" id="lvSend">Send leave request</button>`
      :`<p class="muted">No children found for this parent phone number.</p>`}
    </div>
    <div style="height:14px"></div>
    <h3>My Leave Requests (${mine.length})</h3>
    ${mine.map(l=>leaveCardHTML(l,{})).join('')||'<div class="card"><p class="muted">No leave requests yet.</p></div>'}`;
    const send=$('#lvSend');
    if(send) send.addEventListener('click', ()=>{
      const err=$('#lvErr');
      const from=$('#lvFrom').value, to=$('#lvTo').value, reason=$('#lvReason').value.trim();
      if(!from || !to){ err.textContent='Pick both a from date and a to date.'; return; }
      if(to<from){ err.textContent='The to date cannot be before the from date.'; return; }
      if(!reason){ err.textContent='Type the reason for the leave.'; return; }
      const stName=isParent ? $('#lvChild').value : s.name;
      db.leaveRequests.push({id:uid(), studentName:stName, askerName:s.name, askerRole:s.role, fromDate:from, toDate:to, reason, status:'pending', reviewedBy:'', reviewNote:'', createdAt:new Date().toISOString(), decidedAt:''});
      saveDB(db);
      toast('Leave request sent.');
      renderPortalTab(s,'leave');
    });
    return;
  }
  if(s.role==='tutor'){
    const mine=leavesForTutor(s).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
    const un=mine.filter(l=>l.status==='pending').length;
    el.innerHTML=`<h2>📅 Leave Requests (${mine.length})</h2>
    <p class="muted">${un?`<span class="pill warn">${un} pending</span>`:'<span class="pill ok">Nothing pending ✅</span>'} Leave requests from your class's students appear here.</p>
    ${mine.map(l=>leaveCardHTML(l,{showAsker:true, canReview:true})).join('')||'<div class="card"><p class="muted">No leave requests yet.</p></div>'}`;
    bindLeaveReview(s);
    return;
  }
  // admin: every leave request; can approve/reject any.
  const all=[...(db.leaveRequests||[])].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
  const un=all.filter(l=>l.status==='pending').length;
  el.innerHTML=`<h2>📅 Leave Requests (${all.length})</h2>
  <p class="muted">${un?`<span class="pill warn">${un} pending</span>`:'<span class="pill ok">Nothing pending ✅</span>'} Every leave request from students and parents.</p>
  ${all.map(l=>leaveCardHTML(l,{showAsker:true, canReview:true})).join('')||'<div class="card"><p class="muted">No leave requests yet.</p></div>'}`;
  bindLeaveReview(s);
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
  students:{ toRow:s=>({id:s.id, name:s.name, age:sbInt(s.age), class_level:s.classLevel||null, parent_name:s.parentName||null, parent_phone:s.parentPhone||null, address:s.address||null, subjects:s.subjects||null, login_pin_hash:s.pinHash||null, parent_pin_hash:s.parentPinHash||null, notes:s.notes||null}),
    fromRow:r=>({id:r.id, name:r.name, age:(r.age===null||r.age===undefined)?'':r.age, classLevel:r.class_level||'', parentName:r.parent_name||'', parentPhone:r.parent_phone||'', address:r.address||'', subjects:Array.isArray(r.subjects)?r.subjects.join(', '):(r.subjects||''), pinHash:r.login_pin_hash||'', parentPinHash:r.parent_pin_hash||'', notes:r.notes||''}) },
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
  questions:{ toRow:q=>{ const r={id:q.id, asker_name:q.askerName||null, asker_role:q.askerRole||null, student_name:q.studentName||null, tutor_name:q.tutorName||null, question:q.question, answer:q.answer||null, status:q.status||'pending', answered_at:q.answeredAt||null}; if(q.createdAt) r.created_at=q.createdAt; return r; },
    fromRow:r=>({id:r.id, askerName:r.asker_name||'', askerRole:r.asker_role||'', studentName:r.student_name||'', tutorName:r.tutor_name||'', question:r.question||'', answer:r.answer||'', status:r.status||'pending', createdAt:r.created_at||'', answeredAt:r.answered_at||''}) },
  marks:{ toRow:m=>{ const r={id:m.id, student_name:m.studentName||null, subject:m.subject||null, test_name:m.testName||null, marks_obtained:sbNum(m.obtained), total_marks:sbNum(m.total), date:m.date||null, added_by:m.addedBy||null}; if(m.createdAt) r.created_at=m.createdAt; return r; },
    fromRow:r=>({id:r.id, studentName:r.student_name||'', subject:r.subject||'', testName:r.test_name||'', obtained:(r.marks_obtained===null||r.marks_obtained===undefined)?'':r.marks_obtained, total:(r.total_marks===null||r.total_marks===undefined)?'':r.total_marks, date:r.date||'', addedBy:r.added_by||'', createdAt:r.created_at||''}) },
  leave_requests:{ toRow:l=>{ const r={id:l.id, student_name:l.studentName||null, asker_name:l.askerName||null, asker_role:l.askerRole||null, from_date:l.fromDate||null, to_date:l.toDate||null, reason:l.reason, status:l.status||'pending', reviewed_by:l.reviewedBy||null, review_note:l.reviewNote||null, decided_at:l.decidedAt||null}; if(l.createdAt) r.created_at=l.createdAt; return r; },
    fromRow:r=>({id:r.id, studentName:r.student_name||'', askerName:r.asker_name||'', askerRole:r.asker_role||'', fromDate:r.from_date||'', toDate:r.to_date||'', reason:r.reason||'', status:r.status||'pending', reviewedBy:r.reviewed_by||'', reviewNote:r.review_note||'', createdAt:r.created_at||'', decidedAt:r.decided_at||''}) },
  announcements:{ toRow:a=>({id:a.id, text:a.text}),
    fromRow:r=>({id:r.id, text:r.text||''}) },
  activity_log:{ toRow:e=>({id:e.id, kind:e.kind||null, detail:e.detail||null, actor:e.actor||null, created_at:e.createdAt||null}),
    fromRow:r=>({id:r.id, kind:r.kind||'', detail:r.detail||'', actor:r.actor||'', createdAt:r.created_at||''}) }
};
/* [table, local db key] — settings + attendance are handled separately. */
const SB_COLLECTIONS=[['tutors','tutors'],['students','students'],['timetable','timetable'],['homework','homework'],['fee_reminders','fees'],['progress','progress'],['testimonials','testimonials'],['enquiries','enquiries'],['announcements','announcements'],['activity_log','activityLog'],['questions','questions'],['marks','marks'],['leave_requests','leaveRequests']];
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
  d.enquiries=[]; d.activityLog=[]; d.questions=[]; d.marks=[]; d.leaveRequests=[];
  d.ramadan=null; // null = no 'ramadan' row in the cloud yet; filled below if one exists
  return d;
}
async function sbPullRemote(){
  // Marks: the table may not exist yet on the live Supabase (it is
  // created separately). A failed fetch must NOT fail the whole pull:
  // it resolves to null here and is handled in sbPullAndMerge.
  const marksP=sbFetch('marks?select=*&order=date.desc&limit=1000').catch(()=>null);
  const questionsP=sbFetch('questions?select=*&order=created_at.desc&limit=1000').catch(()=>null);
  const leaveP=sbFetch('leave_requests?select=*&order=created_at.desc&limit=1000').catch(()=>null);
  const [tutors, students, timetable, attRows, homework, fees, progress, testimonials, enquiries, announcements, activity, settingsRows, questionsRows, marksRows, leaveRows]=await Promise.all([
    sbFetch('tutors?select=*&limit=1000'), sbFetch('students?select=*&limit=1000'),
    sbFetch('timetable?select=*&limit=1000'), sbFetch('attendance?select=*&limit=5000'),
    sbFetch('homework?select=*&limit=1000'), sbFetch('fee_reminders?select=*&limit=1000'),
    sbFetch('progress?select=*&limit=1000'), sbFetch('testimonials?select=*&limit=1000'),
    sbFetch('enquiries?select=*&order=created_at.desc&limit=1000'),
    sbFetch('announcements?select=*&limit=1000'),
    sbFetch('activity_log?select=*&order=created_at.asc&limit=200'),
    sbFetch('settings?select=*'),
    questionsP,
    marksP,
    leaveP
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
  // Questions: null means the fetch failed (the table does not exist
  // yet on the live Supabase). remote.questions stays null so
  // sbPullAndMerge can keep the local questions instead of wiping
  // them, and the rest of sync proceeds as normal.
  if(questionsRows===null){ remote.questions=null; sbQuestionsMissing=true; }
  else { remote.questions=questionsRows.map(SB_MAP.questions.fromRow); sbQuestionsMissing=false; }
  // Marks: null means the fetch failed (the table does not exist yet
  // on the live Supabase). remote.marks stays null so sbPullAndMerge
  // can keep the local marks instead of wiping them, and the rest of
  // sync proceeds as normal.
  if(marksRows===null){ remote.marks=null; sbMarksMissing=true; }
  else { remote.marks=marksRows.map(SB_MAP.marks.fromRow); sbMarksMissing=false; }
  // Leave requests: null means the fetch failed (the table does not
  // exist yet on the live Supabase). remote.leaveRequests stays null
  // so sbPullAndMerge can keep the local requests instead of wiping
  // them, and the rest of sync proceeds as normal.
  if(leaveRows===null){ remote.leaveRequests=null; sbLeaveMissing=true; }
  else { remote.leaveRequests=leaveRows.map(SB_MAP.leave_requests.fromRow); sbLeaveMissing=false; }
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
  // remote[k] is null for questions while the table does not exist
  // yet — treat it as an empty set, never call .map on null.
  SB_COLLECTIONS.forEach(([t,k])=>{ ids[t]=new Set((remote[k]||[]).map(x=>x.id)); });
  ids.questions = questionsRows===null ? new Set() : new Set(remote.questions.map(x=>x.id));
  ids.marks = marksRows===null ? new Set() : new Set(remote.marks.map(x=>x.id));
  ids.leave_requests = leaveRows===null ? new Set() : new Set(remote.leaveRequests.map(x=>x.id));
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
  // Remember whether the questions table was missing before this
  // pull: if it appears now, the local-only questions must be merged
  // in (and pushed) instead of being wiped by remote-wins — see the
  // union below, after the merge.
  const questionsWasMissing=sbQuestionsMissing;
  const localQuestionsBefore=db.questions;
  const marksWasMissing=sbMarksMissing;
  const localMarksBefore=db.marks;
  const leaveWasMissing=sbLeaveMissing;
  const localLeaveBefore=db.leaveRequests;
  const localStudentsBefore=db.students;
  const {remote, ids}=await sbPullRemote();
  // Questions table missing on the live Supabase (remote.questions is
  // null): keep this device's local questions so a failed pull can
  // never wipe them, and the rest of sync proceeds as normal.
  if(remote.questions===null){
    remote.questions=db.questions;
    ids.questions=new Set(db.questions.map(x=>x.id));
  }
  // Marks table missing (remote.marks is null): same — keep this
  // device's local marks so a failed pull can never wipe them.
  if(remote.marks===null){
    remote.marks=db.marks;
    ids.marks=new Set(db.marks.map(x=>x.id));
  }
  // Leave requests table missing (remote.leaveRequests is null): same
  // — keep this device's local requests so a failed pull can never
  // wipe them.
  if(remote.leaveRequests===null){
    remote.leaveRequests=db.leaveRequests;
    ids.leave_requests=new Set(db.leaveRequests.map(x=>x.id));
  }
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
  // The students push failed (the live Supabase has no 'subjects'
  // column yet): the pull's remote rows carry no subjects, so restore
  // this device's local subject assignments instead of letting
  // remote-wins wipe them. Only fills in subjects the cloud left
  // blank — a subject set in the cloud wins. The push is retried
  // (sbPendingPush) and succeeds once the column exists.
  if(sbStudentsMissing){
    const localById=new Map(localStudentsBefore.map(x=>[x.id, x]));
    db.students.forEach(st=>{
      const loc=localById.get(st.id);
      if(loc && studentSubjects(loc).length && !studentSubjects(st).length) st.subjects=loc.subjects;
    });
    sbPendingPush=true;
  }
  // The questions table just appeared (it was missing on an earlier
  // pull and exists now): union this device's local-only questions
  // into the merged result and push them to the cloud, instead of
  // letting remote-wins delete them.
  if(questionsWasMissing && !sbQuestionsMissing){
    const seenQ=new Set(db.questions.map(x=>x.id));
    localQuestionsBefore.forEach(x=>{ if(!seenQ.has(x.id)) db.questions.push(x); });
    sbPendingPush=true;
  }
  // The marks table just appeared (it was missing on an earlier pull
  // and exists now): union this device's local-only marks into the
  // merged result and push them to the cloud, instead of letting
  // remote-wins delete them.
  if(marksWasMissing && !sbMarksMissing){
    const seenM=new Set(db.marks.map(x=>x.id));
    localMarksBefore.forEach(x=>{ if(!seenM.has(x.id)) db.marks.push(x); });
    sbPendingPush=true;
  }
  // The leave_requests table just appeared (it was missing on an
  // earlier pull and exists now): union this device's local-only leave
  // requests into the merged result and push them to the cloud,
  // instead of letting remote-wins delete them.
  if(leaveWasMissing && !sbLeaveMissing){
    const seenL=new Set(db.leaveRequests.map(x=>x.id));
    localLeaveBefore.forEach(x=>{ if(!seenL.has(x.id)) db.leaveRequests.push(x); });
    sbPendingPush=true;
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
    try{
      await sbUpsert(table, db[key].map(SB_MAP[table].toRow), 'id');
      const gone=[...(sbRemoteIds[table]||new Set())].filter(id=>!db[key].some(x=>x.id===id));
      await sbDeleteIds(table, gone);
      if(table==='students') sbStudentsMissing=false; // students push worked — the 'subjects' column exists
    }catch(e){
      // The questions table may not exist yet on the live Supabase.
      // A failed questions push must NOT break the rest of sync or
      // abort the push of the other tables: skip it, remember the
      // table is missing, and keep the questions local-only until
      // the table exists (the next pull merges them in — see
      // sbPullAndMerge). Any other table failing still aborts.
      if(table==='questions'){ sbQuestionsMissing=true; continue; }
      // Same for marks: a failed marks push must NOT break the rest
      // of sync or abort the push of the other tables.
      if(table==='marks'){ sbMarksMissing=true; continue; }
      // Same for leave_requests: a failed leave push must NOT break
      // the rest of sync or abort the push of the other tables.
      if(table==='leave_requests'){ sbLeaveMissing=true; continue; }
      // Same for students: a failed students push (e.g. the live
      // Supabase has no 'subjects' column yet — the upsert sends a
      // column the cloud does not know) must NOT break the rest of
      // sync or abort the push of the other tables. Local subject
      // assignments are kept (see sbPullAndMerge) and pushed once
      // the column exists.
      if(table==='students'){ sbStudentsMissing=true; continue; }
      throw e;
    }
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
