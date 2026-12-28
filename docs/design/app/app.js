/* =========================================================
   MIRU 앱 프로토타입 공용 스크립트 (외부 의존 없음)
   - 화면 상태: ?state=이름   · 오버레이: ?ov=01
   - 글꼴 120% 확인: ?fs=120  · 움직임 줄이기 흉내: ?rm=1
   ========================================================= */
(function(){
const Q=new URLSearchParams(location.search);
const STATE=Q.get('state')||'default';
if(Q.get('fs'))document.documentElement.style.fontSize=(+Q.get('fs'))+'%';
if(Q.get('rm')==='1')document.documentElement.classList.add('rm');
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- 아이콘: Lucide(ISC) 모양을 그대로 옮긴 인라인 SVG ---------- */
const P={
 lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
 user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
 info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
 x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
 check:'<path d="M20 6 9 17l-5-5"/>',
 left:'<path d="m15 18-6-6 6-6"/>',
 right:'<path d="m9 18 6-6-6-6"/>',
 down:'<path d="m6 9 6 6 6-6"/>',
 up:'<path d="m18 15-6-6-6 6"/>',
 send:'<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
 more:'<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
 copy:'<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
 eyeoff:'<path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
 eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 pencil:'<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
 trash:'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
 alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
 alertc:'<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 msg:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
 clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
 help:'<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
 move:'<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
 refresh:'<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
 pause:'<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
 list:'<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
 server:'<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
 cloud:'<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
 map:'<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
 hourglass:'<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>'
};
const icon=(n,cls='')=>`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||''}</svg>`;

/* ---------- 예시 데이터 (지어낸 짧은 예시, 정보계 전문대 학생 말투) ----------
   루프 5회차 R5: answer의 문장은 모두 sc06 대화 각본(MAIN)의 학생 말 글자 그대로다(정리 확인 머리글 "대화에서 한 내 말"과 맞게).
   이유 칸은 확인 턴 뒤 학생이 [앞 문장 빼기]로 고친 문장 하나만 남김. "배운 것·다음엔" 문장은 정리 확인에서 체크를 끄고 저장한 예 */
const DATA={
 q:{no:'⑤',area:'B 전문성',title:'프로그래밍을 공부하다 가장 막혔던 때는 언제였나요?'},
 slots:['막혔던 장면','풀려고 내가 한 일','그 방법을 고른 이유','배운 것·다음엔'],
 answer:[
  ['2학년 1학기 자바 수업에서 도서 대출 프로그램 과제를 할 때요.','실행하면 계속 NullPointerException이 났어요.'],
  ['에러 메시지 줄 번호부터 보고, 변수마다 println을 찍어 봤어요.','선배가 알려 준 방법은 다 안 돼서 결국 혼자 찾았어요.','대출 목록을 만들기 전에 꺼내 쓰고 있던 걸 찾았어요.'],
  ['확실해서라기보다는, 수업에서 배운 방법이라 믿을 수 있었어요.'],
  []
 ],
 deleteDate:'12월 29일(화)'
};

/* ---------- 껍데기: 헤더·푸터 (원래 프로토타입 p01 메뉴 + 로드맵, D-051) ---------- */
const NAV=[['home','sc04.html','자기분석'],['graph','sc20.html','모티베이션 그래프'],['roadmap','sc05.html','로드맵'],['about','sc15.html','자기분석이란?'],['ask','sc16.html','1:1 문의']];
function header(o){
  if(o.loggedOut) return `<header class="app-hd"><div class="in"><a class="logo" href="sc01.html" aria-label="MIRU 처음 화면"><span class="mk" aria-hidden="true">M</span>MIRU</a></div></header>`;
  const cur=k=>o.active===k?' aria-current="page"':'';
  return `<a class="skip" href="#main">본문으로 건너뛰기</a>
  <header class="app-hd"><div class="in">
    <a class="logo" href="sc04.html" aria-label="MIRU 질문 리스트로"><span class="mk" aria-hidden="true">M</span>MIRU</a>
    <nav class="nav" aria-label="주 메뉴">${NAV.map(([k,h,t])=>`<a href="${h}"${cur(k)}>${t}</a>`).join('')}</nav>
    <div class="hd-r">
      <a class="hd-btn" href="sc02.html">${icon('logout')}<span>로그아웃</span></a>
      <a class="hd-btn hd-acct" href="sc13.html"${o.active==='account'?' aria-current="page"':''}>${icon('user')}<span>내 계정</span></a>
      <button class="icon-btn hd-menu" type="button" aria-label="메뉴 열기" aria-haspopup="dialog" data-menu>${icon('menu')}</button>
    </div>
  </div></header>`;
}
function footer(){
  return `<footer class="app-ft"><nav aria-label="아래 메뉴"><a href="#">이용약관</a><a href="#">개인정보 처리방침</a><a href="#">문의 메일</a></nav><small>© 2026 MIRU</small></footer>`;
}
/* ---------- D-068 손그림 언어: 모양 묶음(한 번) + 도우미. 장식이라 aria-hidden ---------- */
const MK_DEFS=`<svg class="mk-sym" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs>
 <pattern id="mk-wave" width="96" height="12" patternUnits="userSpaceOnUse"><path d="M0 6 C 10 0.5, 17 1, 25 6 S 40 11.5, 49 6 C 58 1.5, 65 1, 73 6 S 88 10.5, 96 6" fill="none" stroke="#3f5bd8" stroke-width="1.4" stroke-linecap="round"/></pattern>
 <symbol id="mk-u2" viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M3 6 C 50 2, 110 1.5, 150 4 C 172 5, 188 6, 197 3"/><path d="M14 15 C 62 11, 120 12, 160 13 C 176 13, 186 14, 193 11.5"/></symbol>
 <symbol id="mk-c2" viewBox="0 0 200 70" preserveAspectRatio="none"><path d="M30 11 C 82 1, 168 5, 191 24 C 207 40, 184 60, 128 64 C 78 68, 20 61, 9 43 C 0 27, 22 11, 66 7 C 98 4, 126 6, 142 9"/><path d="M152 6 C 182 12, 202 30, 189 47 C 176 63, 118 70, 68 64 C 28 59, 3 47, 8 31 C 13 17, 42 7, 92 5"/></symbol>
</defs></svg>`;
const mk={
  u:t=>`<span class="mk mk-u">${t}<svg aria-hidden="true" focusable="false"><use href="#mk-u2"/></svg></span>`,
  c:t=>`<span class="mk mk-c">${t}<svg aria-hidden="true" focusable="false"><use href="#mk-c2"/></svg></span>`,
  /* 겹동그라미 + 작은 별 둘: 안내 페이지 첫 화면과 같은 말. 앱에서는 SC-04 "자기분석" 제목 한 곳만(D-068 보완) */
  cs:t=>`<span class="mk mk-c mk-cs">${t}<svg aria-hidden="true" focusable="false"><use href="#mk-c2"/></svg>${[1,2].map(i=>`<svg class="mk-star s${i}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.8 L13.9 9.4 L21 9.6 L15.3 13.7 L17.6 20.6 L12 16.4 L6.3 20.7 L8.6 13.8 L3 9.5 L10.1 9.3 Z"/></svg>`).join('')}</span>`
};
const wave=(cls='')=>`<svg class="wave ${cls}" aria-hidden="true" focusable="false"><rect width="100%" height="12" fill="url(#mk-wave)"/></svg>`;
const check=()=>`<svg class="hw-check" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12.6 3.1C7.4 2.8 3.2 6.6 3.1 11.7c-.1 4.9 3.8 8.9 8.8 9.1 4.9.2 9-3.7 9.1-8.6.1-2.7-1-5-2.9-6.6"/><path d="M7.8 12.3l3 3.1 6.4-7.1"/></svg>`;
function shell(o={}){
  if(!document.querySelector('.mk-sym'))document.body.insertAdjacentHTML('afterbegin',MK_DEFS);
  document.body.insertAdjacentHTML('afterbegin',header(o));
  if(!o.noFooter)document.body.insertAdjacentHTML('beforeend',footer());
  document.body.insertAdjacentHTML('beforeend',`<div class="toast-zone" id="toastZone" role="status" aria-live="polite" aria-atomic="true"></div><div class="sr" id="liveA" aria-live="assertive"></div>`);
  if(o.talk)document.body.classList.add('is-talk');
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-menu]')){openMenu(e.target.closest('[data-menu]'));}
    const t=e.target.closest('[data-toast]');if(t){toast(t.dataset.toast)}
    const g=e.target.closest('[data-go]');if(g){location.href=g.dataset.go}
  });
}
function openMenu(btn){
  modal({sheet:true,label:'메뉴',html:`<div class="sheet-grab" aria-hidden="true"></div><h2 id="mdT">메뉴</h2>
   <div class="stack">${NAV.map(([k,h,t])=>`<a class="btn btn-secondary btn-block" href="${h}">${t}</a>`).join('')}<a class="btn btn-secondary btn-block" href="sc13.html">내 계정</a><a class="btn btn-secondary btn-block" href="sc02.html">${icon('logout')}로그아웃</a><button class="btn btn-text gray btn-block" data-close>닫기</button></div>`},btn);
}

/* ---------- 토스트 (OV-02) : 학생 글 없이 숫자만 ---------- */
let tT;
function toast(msg,{persist=true,link}={}){ /* link=[주소, 글] — 링크가 있는 토스트는 저절로 닫지 않고 ×로 닫음(마지막 인터뷰 F4) */
  const z=$('#toastZone');if(!z)return;
  z.innerHTML=`<div class="toast"><p>${esc(msg)}${link?` · <a href="${link[0]}">${esc(link[1])}</a>`:''}</p><button class="icon-btn" type="button" aria-label="알림 닫기">${icon('x')}</button></div>`;
  $('button',z).onclick=()=>z.innerHTML='';
  clearTimeout(tT);if(!persist&&!link)tT=setTimeout(()=>z.innerHTML='',5000);
}

/* ---------- 모달·시트·서랍: 포커스 가두기, Esc, 연 버튼으로 돌아가기 ---------- */
const stack=[];
function modal(o,opener){
  const prev=opener||document.activeElement;
  const s=document.createElement('div');
  s.className='scrim'+(o.sheet?' sheet-like':'')+(o.blur?' blur':'')+(o.drawer?' drawer-scrim':'');
  s.innerHTML=o.drawer?`<div class="drawer" role="dialog" aria-modal="true" aria-labelledby="mdT">${o.html}</div>`
    :`<div class="modal ${o.wide?'wide':''}" role="${o.alert?'alertdialog':'dialog'}" aria-modal="true" aria-labelledby="mdT" ${o.desc?'aria-describedby="mdD"':''} style="position:relative">${o.html}</div>`;
  document.body.appendChild(s);
  $$('body > *:not(.scrim):not(.toast-zone)').forEach(el=>el.setAttribute('inert',''));
  const close=()=>{s.remove();stack.pop();if(!stack.length)$$('[inert]').forEach(el=>el.removeAttribute('inert'));o.onClose&&o.onClose();prev&&prev.focus&&prev.focus()};
  const item={s,close,o};stack.push(item);
  s.addEventListener('click',e=>{if(e.target===s&&!o.noScrimClose)close();if(e.target.closest('[data-close]'))close()});
  s.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!o.noEsc){e.stopPropagation();(o.onEsc||close)()}
    if(e.key==='Tab'){const f=$$('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select,[tabindex]:not([tabindex="-1"])',s).filter(x=>x.offsetParent!==null);if(!f.length)return;
      const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}
  });
  const first=o.focus?$(o.focus,s):$('button:not([disabled]),a[href],input,textarea',s);
  setTimeout(()=>first&&first.focus({preventScroll:true}),30);
  return item;
}

/* ---------- D-065: 지우는 확인 창의 두 줄 표 — 화면 말은 "교수님과 나눈 대화" / "칸에 담긴 말" 두 가지만 ---------- */
function keepTable({talk,n,slot='어느 쪽이든 남아요 · 칸에서 ×로 뺄 수 있어요'}){
  return `<dl class="keep-tbl"><div><dt>교수님과 나눈 대화</dt><dd>${talk}</dd></div><div><dt>칸에 담긴 말 ${n}문장</dt><dd>${slot}</dd></div></dl>`;
}

/* ---------- OV-01 자동 로그아웃 경고 (어느 화면이든 ?ov=01) ---------- */
function ov01(){
  let left=112;const fmt=n=>`${Math.floor(n/60)}분 ${String(n%60).padStart(2,'0')}초`;
  const m=modal({blur:true,alert:true,desc:true,label:'자동 로그아웃 경고',noScrimClose:true,onEsc:()=>m.close(),html:`
   <div class="ic-wrap gray" style="margin-bottom:14px">${icon('clock')}</div>
   <h2 id="mdT">2분 뒤 자동으로 로그아웃돼요</h2>
   <p class="desc" id="mdD">13분 동안 활동이 없어서 화면의 글을 흐리게 가렸어요. 계속 쓰려면 아래 버튼을 눌러 주세요.</p>
   <p style="margin-top:14px;font-size:var(--fs-15)">남은 시간 <b id="ovLeft" style="font-variant-numeric:tabular-nums">${fmt(left)}</b></p>
   <div class="btns"><button class="btn btn-primary btn-lg btn-block" data-close>계속하기</button></div>`});
}

/* ---------- 공통 조각 ---------- */
function steps(n){
  const L=['이야기하기','정리 확인','내 답변'];
  return `<ol class="steps" aria-label="단계">${L.map((t,i)=>`${i?'<li class="sep" aria-hidden="true"></li>':''}<li class="${i+1<n?'done':''}"${i+1===n?' aria-current="step"':''}><b>${i+1<n?'✓':i+1}</b><span>${t}</span></li>`).join('')}</ol>`;
}
function crumb(n,back='질문 리스트',href='sc04.html'){
  return `<div class="crumb"><a class="back" href="${href}">${icon('left')}${back}</a>${n?steps(n):'<span></span>'}<span></span></div>`;
}
function qhead(tag){
  return `<div class="q-head"><div class="tags">${tag||''}<span class="tag none">${DATA.q.no} · ${DATA.q.area}</span></div><h1>${DATA.q.title}</h1></div>`;
}
const T={none:'<span class="tag none">미작성</span>',talk:'<span class="tag talk">작성 중</span>',clear:'<span class="tag clear">작성 완료</span>',rest:'<span class="tag rest">이어 타기</span>'}; /* 용어집 상태 이름 (질문 리스트·답변 공통) */

window.APP={NAV,Q,STATE,$,$$,esc,icon,DATA,shell,mk,wave,check,toast,modal,ov01,keepTable,steps,crumb,qhead,T,
  live(msg){const a=$('#liveA');if(a)a.textContent=msg},
  after(fn){document.addEventListener('DOMContentLoaded',()=>{fn();if(Q.get('ov')==='01')setTimeout(ov01,60);document.documentElement.dataset.ready='1'})}
};
})();
