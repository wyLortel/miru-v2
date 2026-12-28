/* 내 답변 화면 묶음(SC-08~SC-11) 공용 조각 */
(function(){
const {icon,esc,DATA,modal}=APP;
const S=DATA.slots;
const CUE=['어떤 장면이었나요?','그때 무엇을 했나요?','왜 그렇게 했나요?','무엇을 배웠고, 다음엔 어떻게 할까요?'];

function rows(o){
  return DATA.answer.map((ss,i)=>{
    let body;
    if(o.mode==='hidden') body=`<div class="hidden-s"><p class="cue">${CUE[i]}</p>${ss.length?ss.map((_,j)=>`<span class="bar" style="--w:${[86,64,74,58][(i+j)%4]}%" aria-hidden="true"></span>`).join(''):'<span class="help-line">아직 비어 있어요</span>'}</div>`;
    else if(!ss.length) body=`<p class="empty">아직 비어 있어요 ${o.mode==='edit'||o.retired?'':`<a class="btn btn-tonal btn-sm" href="sc06.html?state=default">이 칸 이야기하기</a>`}</p>`;
    else body=ss.map((t,j)=>{
      if(o.mode==='edit'&&(!o.only||(o.only[0]===i&&o.only[1]===j))){
        const empty=o.empty&&o.empty[0]===i&&o.empty[1]===j;
        return `<div class="edit-s"><div style="flex:1;min-width:0"><label class="sr" for="e${i}${j}">${S[i]} 문장 ${j+1}</label><textarea class="textarea ${empty?'is-error':''}" id="e${i}${j}" rows="2" ${empty?'aria-invalid="true" aria-describedby="er'+i+j+'"':''}>${empty?'':esc(t)}</textarea>${empty?`<p class="err-line" id="er${i}${j}" style="margin-top:6px">${icon('alertc')}비워 두려면 빼기를 눌러 주세요.</p>`:''}</div><button class="btn btn-secondary btn-sm" data-del="${i}-${j}">${icon('trash')}빼기</button></div>`;
      }
      const hv=o.hover&&o.hover[0]===i&&o.hover[1]===j;
      return `<div class="ans-s ${hv?'is-hover':''}" ${o.mode==='view'?'tabindex="0" data-sent':''}><p>${esc(t)}</p>${o.mode==='view'&&!o.retired?`<a class="btn btn-text btn-sm ask" href="sc12.html">이 문장으로 면접 연습</a>`:''}</div>`;
    }).join('');
    return `<div class="ans-row"><div class="nm">${S[i]}</div><div class="ss">${body}</div></div>`;
  }).join('');
}
function count(){return DATA.answer.reduce((a,s)=>a+s.length,0)}

function page(o){
  const tag=o.done?APP.T.clear:APP.T.talk;
  let acts='';
  if(o.mode==='view'&&!o.locked) acts=`<div class="btns pc-only"><a class="btn btn-secondary btn-sm" href="sc10.html">${icon('eyeoff')}가리고 말해 보기</a><button class="btn btn-secondary btn-sm" data-copy>${icon('copy')}복사하기</button><a class="btn btn-secondary btn-sm" href="${o.noConsent?'sc08.html?state=consentoff':'sc11.html?state=result'}">AI 검토 받기</a><a class="btn btn-secondary btn-sm" href="sc09.html">${icon('pencil')}고치기</a></div>`;
  if(o.mode==='edit') acts=`<div class="btns"><a class="btn btn-primary btn-sm" href="sc08.html">고치기 끝</a></div>`;
  if(o.mode==='hidden') acts='';
  const head=o.mode==='hidden'
    ?`<div class="banner info" role="status" style="margin-bottom:12px">${icon('eyeoff')}<div class="bd"><b>내 답변을 가렸어요. 소리 내어 먼저 말해 보세요.</b>점수를 매기거나 녹음하지 않아요.</div></div>`:'';
  const body=o.locked
    ?`<div class="empty-big"><div class="ic-wrap gray">${icon('lock')}</div><p style="font-weight:700;color:var(--fg)">잠시 열 수 없어요.</p><p style="margin-top:4px">내 글은 그대로 있어요. 잠시 뒤 다시 열어 주세요.</p><div class="btns center" style="margin-top:14px"><button class="btn btn-secondary">${icon('refresh')}다시 열기</button></div></div>`
    :`<div class="ans">${rows(o)}</div>`;
  let foot='';
  if(o.mode==='view'&&!o.locked){
    foot=o.done?`<div class="ans-foot"><a class="btn btn-secondary btn-lg" href="sc04.html">질문 리스트로</a><a class="btn btn-secondary btn-lg" href="sc06.html?state=default">이야기 덧붙이기</a><button class="btn btn-text gray btn-lg">다시 작성 중으로</button></div>`
     :o.retired?`<div class="ans-foot"><a class="btn btn-secondary btn-lg" href="sc04.html">질문 리스트로</a></div>`
     :`<div class="ans-foot"><a class="btn btn-secondary btn-lg" href="sc04.html">질문 리스트로</a><a class="btn btn-secondary btn-lg" href="sc06.html?state=resume">이어서 이야기하기</a><button class="btn btn-primary btn-lg" data-toast="프로토타입: 작성 완료하면 질문 리스트에서 작성 완료로 바뀌어요.">작성 완료</button></div>`;
  }
  if(o.mode==='hidden') foot=`<div class="ans-foot" style="display:flex"><a class="btn btn-primary btn-lg pc-only" href="sc08.html">${icon('eye')}다시 펼치기</a></div>`;
  const left=o.leftover?`<div class="left-over" role="status"><span>칸에 담긴 말 2개가 남아 있어요</span><a class="btn btn-tonal" href="sc07.html?state=afterclean">지금 모은 말로 정리하기</a></div>`:'';
  let bar='';
  if(o.mode==='view'&&!o.locked) bar=`<div class="m-fixed-pad"></div><div class="m-fixed"><button class="btn btn-secondary btn-lg" data-acts aria-haspopup="dialog">${icon('more')}할 일</button>${o.done?`<a class="btn btn-secondary btn-lg grow" href="sc06.html?state=default">이야기 덧붙이기</a>`:o.retired?`<a class="btn btn-secondary btn-lg grow" href="sc04.html">질문 리스트로</a>`:`<button class="btn btn-primary btn-lg grow">작성 완료</button>`}</div>`;
  if(o.mode==='hidden') bar=`<div class="m-fixed-pad"></div><div class="m-fixed"><a class="btn btn-primary btn-lg grow" href="sc08.html">${icon('eye')}다시 펼치기</a></div>`;
  return `<div class="page narrow">
   ${APP.crumb(o.mode==='hidden'?0:3)}
   ${APP.qhead(tag)}
   ${o.top||''}
   ${head}
   <div class="sec-hd"><h2>내 답변 <span class="help-line" style="font-weight:500">${count()}문장</span></h2>${acts}</div>
   ${o.mode==='view'&&!o.locked&&!o.retired?'<p class="help-line m-only" style="margin:-4px 0 8px">문장을 누르면 그 문장으로 면접 연습을 할 수 있어요</p>':''}
   <section class="card" aria-label="내 답변">${body}</section>
   ${left}${foot}${bar}
  </div>`;
}
function copyText(){
  return `[${DATA.q.title}]\n`+DATA.answer.map((ss,i)=>ss.length?`\n${S[i]}\n`+ss.map(t=>'- '+t).join('\n'):'').join('\n');
}
function copyModal(opener){
  modal({sheet:true,wide:true,label:'복사하기',html:`<div class="sheet-grab" aria-hidden="true"></div><h2 id="mdT">복사하기</h2><p class="desc">칸 이름과 내 문장을 그대로 복사해요.</p><pre class="copy-pre" tabindex="0">${esc(copyText())}</pre><div class="btns end"><button class="btn btn-secondary" data-close>닫기</button><button class="btn btn-primary" data-close data-toast="복사했어요. 공용 PC라면 다 쓴 뒤 다른 글을 복사해 덮어 주세요.">${icon('copy')}복사하기</button></div>`},opener);
}
function actsSheet(opener,o={}){
  modal({sheet:true,label:'할 일',html:`<div class="sheet-grab" aria-hidden="true"></div><h2 id="mdT">할 일</h2><div class="stack">
   <a class="btn btn-secondary btn-block" href="sc10.html">${icon('eyeoff')}가리고 말해 보기</a>
   <button class="btn btn-secondary btn-block" data-copy>${icon('copy')}복사하기</button>
   <a class="btn btn-secondary btn-block" href="sc11.html?state=result">AI 검토 받기</a>
   <a class="btn btn-secondary btn-block" href="sc09.html">${icon('pencil')}고치기</a>
   ${o.done||o.retired?'':'<a class="btn btn-secondary btn-block" href="sc06.html?state=resume">이어서 이야기하기</a>'}
   <a class="btn btn-secondary btn-block" href="sc04.html">질문 리스트로</a>
   <button class="btn btn-text gray btn-block" data-close>닫기</button></div>`},opener);
}
function sentSheet(opener,t){
  modal({sheet:true,label:'이 문장',html:`<div class="sheet-grab" aria-hidden="true"></div><h2 id="mdT" style="font-size:var(--fs-16)">“${esc(t)}”</h2><div class="stack">
   <a class="btn btn-secondary btn-block" href="sc12.html">이 문장으로 면접 연습</a><a class="btn btn-secondary btn-block" href="sc09.html?state=mobile">고치기</a><a class="btn btn-secondary btn-block" href="sc09.html?state=confirm">빼기</a><button class="btn btn-text gray btn-block" data-close>닫기</button></div>`},opener);
}
function wire(o={}){
  document.addEventListener('click',e=>{
    const c=e.target.closest('[data-copy]');if(c){if(document.querySelector('.scrim'))document.querySelector('.scrim').remove();copyModal(c);return}
    const a=e.target.closest('[data-acts]');if(a){actsSheet(a,o);return}
    const s=e.target.closest('[data-sent]');if(s&&matchMedia('(max-width:767px)').matches&&!e.target.closest('a')){sentSheet(s,s.textContent);return}
  });
}
window.ANS={page,rows,copyModal,actsSheet,sentSheet,wire,copyText,count};
})();
