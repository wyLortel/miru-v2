/* 안내판(SC-04·SC-05) 상태 전환 — 로드맵 A안(D-037) 위에 앱 상태만 얹는다.
   상태: first / back / rest / left / wiped / wipe(지금 지우기 확인) / saved / clear / retired / error / e404 / side · ?more=1 쉬는 대화 목록 펼침(D-064) · ?sheet=1 카드 상태 시트(계절 4 × 상태 5) 보이기 */
(function(){
const M=window.MIRU, S=M.S, st=APP.STATE==='default'?'first':APP.STATE;
const mob=document.body.classList.contains('rm-mobile');
const DEL=APP.DATA.deleteDate;
/* 마지막 인터뷰 F7(D-062): 질문 리스트(sc04 예시 진행)와 같은 학생 데이터 — 작성 완료 ↔ 클리어, 답변이 있는 작성 중 ↔ 저장됨, 칸 수 같게 */
const SAMPLE={job_hunting_axis:{s:'saved',n:2,t:3.5},why_japan:{s:'clear',n:4,t:1},why_engineer:{s:'saved',n:3,t:2},why_japanese_language:{s:'clear',n:4,t:3},how_you_solve_unknowns:{s:'talk',n:1,t:4},learning_struggle:{s:'talk',n:2,t:9},engineer_vision:{s:'talk',n:1,t:6}};
const progress=['back','rest','left','wiped','wipe','saved','clear','retired','e404','side'].includes(st);
const hasRest=['rest','left','wipe'].includes(st);
/* D-064: SC-04와 같은 규칙·같은 모양 — 쉬는 대화 = [문항, 지워지는 날, 칸에 담긴 말 문장 수, 지워지는 순서]. [이어서 하기]는 가장 먼저 지워질 것(continueQ), 2개 이상이면 [이어 하던 대화 N개 더 보기 ▾] */
const RESTS=hasRest?[['learning_struggle',DEL,5,1],['why_engineer','12월 31일(목)',4,2],['how_you_solve_unknowns','1월 1일(금)',1,3]]:[];
const showMore=APP.Q.get('more')==='1';
document.head.insertAdjacentHTML('beforeend',`<style>
.rest-more{margin:6px 0 0 auto;max-width:520px;border:1px solid #e3e6eb;border-radius:10px;background:#fff;text-align:left}
.rest-more summary{display:flex;align-items:center;gap:4px;min-height:40px;padding:0 12px;cursor:pointer;font-weight:700;font-size:13.5px;color:#3049b8;list-style:none}
.rest-more summary::-webkit-details-marker{display:none}
.rest-more ul{list-style:none;margin:0;padding:0 12px 6px}
.rest-more li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 0;border-top:1px solid #e3e6eb;font-size:13.5px}
.rest-more .t{flex:1 1 100%;min-width:0;font-weight:700;color:#191d27;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rest-more .d{color:#6b7180;font-size:12.5px}
.rest-more .b{display:flex;gap:4px;margin-left:auto}
.rest-more .b a,.rest-more .b button{min-height:36px;padding:0 10px;border-radius:8px;border:1px solid #c9ced8;background:#fff;color:#191d27;font:inherit;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;cursor:pointer}
.rest-more .b button{border-color:transparent;color:#3049b8;text-decoration:underline;text-underline-offset:3px}
${APP.Q.get('sheet')==='1'?'#sheet{display:block!important}':''}
</style>`);

/* 카드를 누르면 실제 화면으로 간다 (학생 글은 카드에 없다, BR-109) */
window.APP_GO=c=>{
  const v=M.st(c);
  QuestionFlow.open(c,!v.rest&&['saved','clear','edited'].includes(v.s)?8:6);
};
document.addEventListener('questionchange',({detail:d})=>{
 if(!M.QM[d.code])return;
 S.st[d.code]={s:d.done?'clear':d.count?'saved':d.drafts?'talk':'none',n:d.filled,t:Date.now(),rest:d.rest};
 const index=RESTS.findIndex(([code])=>code===d.code);
 if(index>=0&&!d.rest)RESTS.splice(index,1);
 M.render();restNote();
});

function apply(){
  if(progress){const p=document.querySelector('.proto [data-mode="progress"]');p&&p.click()}
  if(progress)S.st.learning_struggle={s:'talk',n:2,t:20};
  RESTS.forEach(([c,,,ex])=>{if(S.st[c])Object.assign(S.st[c],{rest:1,ex})});
  if(st==='saved')S.st.learning_struggle={s:'saved',n:4,t:20};
  if(st==='clear')S.st.learning_struggle={s:'clear',n:4,t:20};
  M.render();
  restNote();
  if(st==='side'||st==='retired'){M.openSide(true);if(st==='retired')retired();if(mob&&st==='side'){const o=document.getElementById('openSide');o&&o.click()}}
  if(st==='error')errorView();
  const T={left:'이야기는 그대로 있어요. 이어 타기로 돌아올 수 있어요.',wiped:'대화는 지웠어요. 칸에 담긴 말 5문장은 남아 있어요.',saved:'‘막혔던 때’를 저장했어요. 작성 완료를 누르면 클리어예요.',clear:'‘막혔던 때’ 클리어. 작성 완료한 내 답변이 생겼어요.',e404:'찾을 수 없어요. 질문 리스트로 돌아갈게요.'}[st];
  if(T)setTimeout(()=>{M.toast(T);clearTimeout(window.__tt)},50);
  if(st==='wipe')setTimeout(()=>wipeModal(),80);
  document.documentElement.dataset.ready='1';
}
function restNote(){
  const box=document.getElementById(mob?'mcta':'restNote');if(!box)return;
  let h='';
  if(mob){const c=M.continueQ();if(c){const x=M.QM[c];h+=`<a class="m-cta" data-question="${c}" href="#sc06"><b>이어서 하기</b><span>${M.tagOf(x)} ${x.s} · ${M.st(c).n}/4칸</span><i aria-hidden="true">›</i></a>`}}
  const more=RESTS.length>1?`<details class="rest-more" ${showMore?'open':''}><summary>이어 하던 대화 ${RESTS.length-1}개 더 보기 ▾</summary><ul>${RESTS.slice(1).map(([c,d])=>{const x=M.QM[c];return `<li><span class="t">${x.core?M.tagOf(x)+' ':''}${APP.esc(x.t)}</span><span class="d">${d}까지</span><span class="b"><a data-question="${c}" href="#sc06">이어 하기</a><button type="button" data-wipe="${c}">지금 지우기</button></span></li>`}).join('')}</ul></details>`:'';
  if(RESTS.length)h+=`<div class="rest-note"><p class="rest1"><span>이 대화는 <b>${RESTS[0][1]} 밤 12시</b>에 지워져요<small>더 이야기하면 그날부터 다시 7일 남아요</small></span><button type="button" class="rest-del" data-wipe="${RESTS[0][0]}">지금 지우기</button></p>${more}<p class="rest2">칸에 담긴 말은 정리해 저장하거나 직접 뺄 때까지 남아요</p></div>`;
  box.innerHTML=h;
}
function wipeModal(opener,code){ /* D-064·D-065: 그 대화 하나만, 문항 제목 + 두 줄 표 + [대화만 지우기] */
  const r=RESTS.find(x=>x[0]===code)||RESTS[0]||['learning_struggle',DEL,5],x=M.QM[r[0]];
  const dlg=APP.modal({label:'대화 지우기 확인',desc:true,html:`<div class="ov"><h2 id="mdT">교수님과 나눈 대화를 지울까요?</h2><p style="margin-top:6px;font-weight:700">${x.core?M.tagOf(x)+' ':''}${APP.esc(x.t)}</p><div id="mdD">${APP.keepTable({talk:`[대화만 지우기]면 지금 지워져요 · 취소하면 ${r[1]} 밤 12시까지 남아요`,n:r[2]})}</div><div class="btns"><button class="btn btn-secondary" data-close>취소</button><button class="btn btn-primary" data-erase>대화만 지우기</button></div></div>`},opener);
  dlg.s.querySelector('[data-erase]').onclick=()=>{dlg.close();QuestionFlow.wipe(code)};
}
document.addEventListener('click',e=>{const w=e.target.closest('[data-wipe]');if(w){e.stopImmediatePropagation();wipeModal(w,w.dataset.wipe)}},true);
function retired(){
  const body=document.getElementById('sideBody');if(!body)return;
  body.insertAdjacentHTML('beforeend',`<section class="sl-sec sl-old" aria-labelledby="slh-old"><div class="sl-hd"><span class="sl-badge" aria-hidden="true">·</span><h3 id="slh-old" tabindex="-1">지난 문항<small>以前の駅</small></h3><span class="sl-from">이제 새로 이야기할 수 없지만, 내 답변은 볼 수 있어요</span></div><ul class="sl-list"><li><button class="sl-it s-saved" onclick="QuestionFlow.open('old_plan',8)" aria-label="지난 문항 공부 계획 세우기. 상태: 저장됨. 누르면 내 답변으로 가요."><span class="sl-dot" aria-hidden="true"></span><span class="sl-t">공부 계획</span><span class="sl-q">일본어 공부 계획은 어떻게 세웠나요?</span><span class="sl-meta"><span class="chip s-saved">저장됨 · 작성 완료 전</span></span></button></li></ul></section>`);
}
function errorView(){
  const b=document.getElementById(mob?'msel':'board');
  const html=`<div class="banner error rm-err" role="alert"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg><div class="bd"><b>안내판을 불러오지 못했어요.</b>내 글은 그대로 있어요. 잠시 뒤 다시 불러와 주세요.<div class="act ov"><button class="btn btn-secondary" onclick="location.reload()">다시 불러오기</button></div></div></div>`;
  if(mob){const mb=document.querySelector('.mboard');if(mb){mb.insertAdjacentHTML('beforebegin',html);mb.hidden=true;mb.style.display='none'}['bar','how'].forEach(id=>{const e=document.getElementById(id);if(e)e.innerHTML=''})}
  else{b.outerHTML=html;['cta','how','side'].forEach(id=>{const e=document.getElementById(id);if(e)e.innerHTML=''});document.querySelector('.kbd').remove()}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else setTimeout(apply,0);
})();
