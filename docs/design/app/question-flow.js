/* 연결 시안 전용. 글과 선택 문항은 이 문서의 메모리에서만 유지한다. */
window.QuestionFlow=(()=>{
'use strict';
const {esc,STATE}=APP;
/* 예시 답변(학생 글, 지어낸 예시). SC-04 진행 예시와 문장 수를 맞춤: why_japan 6 · why_engineer 4 · job_hunting_axis 3 · why_japanese_language 5 */
const ANS=[
 {code:'why_japan',done:1,s:[['고1 때 동아리 선배가 일본에서 일하는 이야기를 해 줬어요.'],['2학년부터 일본어 스터디를 매주 하고 있어요.','일본어 능력 시험 N2를 준비하고 있어요.'],['문서로 꼼꼼히 정리하고 같이 확인하는 방식이 나랑 맞는다고 느꼈어요.'],['처음엔 작은 기능부터 맡아서, 3년 안에 한 화면을 혼자 맡고 싶어요.','같이 일하는 사람이 믿고 맡길 수 있는 개발자가 되고 싶어요.']]},
 {code:'why_engineer',s:[['초등학교 방과후 수업에서 블록 코딩으로 미로 게임을 만들었어요.'],['고1 때 동아리에서 축제 안내 웹페이지를 만들었어요.','대학에서 자바로 도서 대출 프로그램 과제를 했어요.'],['내가 만든 걸 친구들이 실제로 쓰는 게 좋았어요.'],[]]},
 {code:'job_hunting_axis',s:[['팀 과제에서 역할을 안 정해서 마감 전날까지 헤맨 적이 있어요.'],[],['같이 하는 사람이 있을 때 오래 할 수 있었어요.','혼자 두지 않고 같이 만드는 팀이 저한테 맞아요.'],[]]},
 {code:'why_japanese_language',done:1,s:[['대학 1학년 겨울방학에 친구 셋이랑 스터디를 시작했어요.'],['매주 한 단원씩 정해서 같이 풀었어요.','모르는 문법은 각자 찾아와서 설명했어요.'],['같이 하니까 빠지지 않게 됐어요.'],['꾸준히 하는 방법을 하나 알게 됐어요.']]},
 /* 은퇴 문항 예시(BR-417): 문항 파일에서 빠진 질문의 답변도 그대로 보인다 */
 {code:'old',retired:1,title:'5년 뒤 어떤 일을 하고 있고 싶나요?',slots:['그렇게 생각하게 된 장면','지금 하고 있는 것','기준·이유','앞으로'],s:[[],['매일 30분씩 일본어로 된 기술 문서를 읽고 있어요.'],[],['5년 뒤에는 후배에게 설명해 줄 수 있는 개발자가 되고 싶어요.']]}
];
const file=location.pathname.split('/').pop();
const roadmap=file.startsWith('sc05');
const existing=file==='sc17.html'?STATE!=='empty':!['sc20.html','sc21.html'].includes(file)&&!['default','first','empty'].includes(STATE);
const answers=existing?ANS:[];
const plan={code:'old_plan',retired:true,title:'일본어 공부 계획은 어떻게 세웠나요?',slots:['시작한 때','해 본 것','이유','다음 계획'],s:[[],['매주 일요일에 다음 주에 읽을 분량을 정했어요.'],[],[]]};
if(roadmap&&['saved','clear'].includes(STATE))answers.push({code:'learning_struggle',done:STATE==='clear',s:[...APP.DATA.answer.slice(0,3),['그 뒤로는 오류가 난 줄부터 확인해요.']]});
const records=new Map();
const blank=()=>[[],[],[],[]];
function record(code){
 if(records.has(code))return records.get(code);
 const q=Object.hasOwn(QS.BY,code)?QS.BY[code]:null;
 let a=code===plan.code?plan:answers.find(v=>v.code===code);
 if(!q&&!a?.retired)return null;
 if(!a){a={code,s:blank()};answers.push(a)}
 const drafts=blank();
 if(existing&&!a.retired){
  if(code==='learning_struggle'&&!a.s.flat().length)drafts.splice(0,2,...APP.DATA.answer.slice(0,2).map(x=>x.slice()));
  if(code==='how_you_solve_unknowns')drafts[0].push('배열을 정렬하는 방법이 기억나지 않았어요.');
  if(code==='engineer_vision')drafts[0].push('동아리 친구들이 제가 만든 화면을 쓰는 걸 봤어요.');
  if(code==='job_hunting_axis')drafts[2].push('막혔을 때 함께 고민해 주는 분위기가 중요해요.');
 }
 const r={q:q||a,a,drafts,input:'',slot:0,messages:[],practice:new Map()};
 if(['rest','left','wipe'].includes(STATE)){
  const lines=code==='why_engineer'?a.s.flat():['how_you_solve_unknowns','learning_struggle'].includes(code)?drafts.flat():[];
  r.messages=lines.map(text=>({text}));
 }
 records.set(code,r);return r;
}
function notify(r){
 const {a,drafts}=r;
 document.dispatchEvent(new CustomEvent('questionchange',{detail:{
  code:a.code,done:a.done,count:a.s.flat().length,drafts:drafts.flat().length,
  filled:a.s.filter((s,i)=>s.length||drafts[i].length).length,rest:r.messages.length>0
 }}));
}
let box,root,r,view,fromCollection=false,chosen;
function init(){
 if(box)return;
 box=document.createElement('dialog');box.setAttribute('aria-label','자기분석');
 box.style.cssText='position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:white;overflow:auto;overscroll-behavior:contain';
 document.body.append(box);
 root=document.createElement('div');box.append(root);
 const tree=root.attachShadow({mode:'open'});
 tree.innerHTML='<link rel="stylesheet" href="question-flow.css"><main></main>';
 root=tree.querySelector('main');
 root.addEventListener('click',act);
 root.addEventListener('input',e=>{
  if(e.target.id==='reply')r.input=e.target.value;
  if(e.target.id==='slot')r.slot=Number(e.target.value);
 });
 box.addEventListener('cancel',e=>{e.preventDefault();exit()});
 window.addEventListener('popstate',()=>{if(box.open)box.close()});
}
function begin(){
 init();
 if(!box.open){
  history.pushState(null,'','#question');
  box.showModal();
 }
}
function exit(){
 box.close();
 if(location.hash==='#question')history.back();
}
function open(code,n){
 const next=record(code);
 if(!next){APP.toast('이 질문을 찾을 수 없어요.');return}
 begin();r=next;chosen=null;
 render(r.a.retired?8:n===8&&!r.a.s.flat().length?6:n);
}
const btn=(key,text,primary=false)=>`<button type="button" data-act="${key}" class="${primary?'primary':''}">${text}</button>`;
const speech=(t,mine=false)=>`<p class="say${mine?' mine':''}">${esc(t)}</p>`;
const nav=()=>btn('8','내 답변으로');
function frame(title,body){
 root.innerHTML=`<header><button data-act="back">‹ ${fromCollection&&view!==17?'답변 모아 보기':'돌아가기'}</button><small>MIRU · 자기분석</small></header>
 <article><small>${view===17?'저장한 문장만 모았어요':r.a.retired?'지난 질문':(r.q.road?QS.ROAD[r.q.road-1]+' ':'')+QS.AREAS.find(x=>x[0]===r.q.area)[1]}</small>
 <h1 tabindex="-1">${esc(title)}</h1><p class="notice">연결 시안 · 이 페이지를 새로 열면 연습한 내용은 사라져요.</p>${body}</article>`;
 root.querySelector('h1').focus({preventScroll:true});box.scrollTop=0;
}
function overview(){
 begin();view=17;fromCollection=true;
 const order=a=>QS.BY[a.code]?QS.LIST.indexOf(QS.BY[a.code]):QS.LIST.length;
 const list=answers.filter(a=>a.s.flat().length).sort((a,b)=>order(a)-order(b));
 frame('내 답변 모아 보기',list.map(a=>{
  const q=QS.BY[a.code]||a;
  return `<section><h2>${esc(q.title)}</h2>${q.slots.map((s,i)=>a.s[i].length?`<h3>${esc(s)}</h3>${a.s[i].map(t=>`<p>${esc(t)}</p>`).join('')}`:'').join('')}${btn('open:'+a.code,'이 문항 열기')}</section>`;
 }).join('')||'<section>아직 저장한 답변이 없어요.</section>');
}
function render(n){
 view=n;
 const {a,q,drafts,messages}=r, count=a.s.flat().length,total=drafts.flat().length;
 const steps=['이야기하기','정리 확인','내 답변'];
 const prompt=r.slot===0?q.first:'‘'+q.slots[r.slot]+'’에 대해 기억나는 게 있나요?';
 let html=`<nav>${steps.map((t,i)=>`<span class="${i===Math.min(n-6,2)?'on':''}">${i+1} ${t}</span>`).join('')}</nav>`;
 if(n===6){
  html+=`<section>${speech(q.first)}${messages.map(m=>speech(m.text,true)).join('')}${messages.length||r.slot?speech(prompt):''}
  <label>내 말을 담을 칸<select id="slot">${q.slots.map((s,i)=>`<option value="${i}" ${i===r.slot?'selected':''}>${esc(s)} · ${drafts[i].length}</option>`).join('')}</select></label>
  <textarea id="reply" aria-label="내 말" placeholder="떠오르는 대로 적어 주세요">${esc(r.input)}</textarea>
  <div>${btn('add','이 칸에 담기',true)}${btn('skip','다른 칸 이야기하기')}</div></section>
  <footer>${total?btn('7','정리 확인 · '+total+'문장',true):''}${count?nav():''}${messages.length?btn('clear','대화만 지우기'):''}</footer>`;
 }else if(n===7){
  html+='<p>저장할 말을 골라 주세요. 체크를 푼 말은 저장할 때 사라져요. 기존 답변은 남아요.</p>';
  html+=drafts.map((ss,i)=>ss.length?`<section><h2>${esc(q.slots[i])}</h2>${ss.map((t,j)=>`<label><input type="checkbox" data-row="${i}:${j}" checked> ${esc(t)}</label>`).join('')}</section>`:'').join('');
  html+='<footer>'+btn('6','이어서 이야기하기')+btn('save','고른 문장 저장하기',true)+'</footer>';
 }else if(n===12){
  const [i,j]=chosen, text=a.s[i][j];
  const prompts=['이 답변을 조금 더 구체적으로 설명해 주시겠어요?','그때 그렇게 하신 이유는 무엇인가요?','그래서 무엇이 달라졌나요?'];
  const turns=r.practice.get(chosen.join(':'))||[];
  html+=`<section><h2>면접 연습 · ${esc(q.slots[i])}</h2><blockquote>${esc(text)}</blockquote>
   ${turns.map((t,k)=>speech(prompts[k])+speech(t,true)).join('')}
   ${turns.length===3?'<p>세 번의 연습을 마쳤어요.</p>':speech(prompts[turns.length])+'<textarea id="practice" aria-label="연습 답변" placeholder="내 말로 연습해 보세요"></textarea>'+btn('say','말해 보기',true)+btn('pass','넘길게요')}
   </section><footer>${nav()}${btn('edit:'+i+':'+j,'이 문장 고치기')}</footer>`;
 }else if(n===11){
  html+='<section><h2>AI 검토 전 확인</h2><p>시안에서는 AI를 호출하지 않아요. 검토할 문장을 확인하고 연습해 보세요.</p></section>'+a.s.map((ss,i)=>`<section><h2>${esc(q.slots[i])} · ${ss.length}문장</h2>${ss.map((t,j)=>'<p>'+esc(t)+'</p>'+btn('edit:'+i+':'+j,'이 문장 고치기')+(a.retired?'':btn('practice:'+i+':'+j,'면접 연습'))).join('')}</section>`).join('')+nav();
 }else{
  if(n===8)html+=`<footer>${btn('10','가리고 말해 보기')}${btn('copy','복사하기')}${btn('9','고치기')+btn('11','AI 검토')}</footer>`;
  html+=a.s.map((ss,i)=>`<section><h2>${esc(q.slots[i])}</h2>${ss.map((t,j)=>{
   const id=i+':'+j;
   if(n===10)return '<p class="mask">가린 문장</p>';
   if(n===9)return `<textarea aria-label="${esc(q.slots[i])} ${j+1}" data-edit="${id}">${esc(t)}</textarea><label><input type="checkbox" data-drop="${id}"> 이 문장 빼기</label>`;
   return `<div class="line"><p>${esc(t)}</p>${a.retired?'':btn('practice:'+id,'이 문장으로 면접 연습')}</div>`;
  }).join('')||(!a.retired&&n===8?btn('slot:'+i,'이 칸 이야기하기'):'<small>아직 비어 있어요</small>')}</section>`).join('');
  html+='<footer>'+(n===9?btn('8','취소')+btn('update','고치기 저장',true):n===10?nav():a.retired?'':btn('6','이어서 이야기하기')+(total?btn('7','정리 확인 · '+total+'문장'):'')+btn('done',a.done?'작성 완료 풀기':'작성 완료',true))+'</footer>';
 }
 frame(q.title,html+'<p role="status"></p>');
}
function act(e){
 const key=e.target.closest('[data-act]')?.dataset.act;if(!key)return;
 const [action,x,y]=key.split(':'),i=Number(x),j=Number(y);
 const status=t=>root.querySelector('[role=status]').textContent=t;
 if(action==='back')return fromCollection&&view!==17?overview():exit();
 if(action==='open')return open(x,8);
 const {a,q}=r;
 if(view===12&&['8','edit'].includes(action))r.practice.delete(chosen.join(':'));
 if(/^\d+$/.test(action))return render(Number(action));
 if(a.retired&&!['copy','update','edit'].includes(action))return;
 if(action==='slot'){r.slot=i;return render(6)}
 if(action==='skip'){r.slot=(r.slot+1)%4;return render(6)}
 if(action==='add'){
  if(!r.input.trim())return status('담을 말을 먼저 적어 주세요.');
  r.drafts[r.slot].push(r.input);r.messages.push({text:r.input});r.input='';r.slot=(r.slot+1)%4;
  notify(r);render(6);root.querySelector('#reply').focus();return;
 }
 if(action==='clear'&&confirm('대화만 지울까요? 칸에 담은 말은 남아요.')){
  r.messages=[];r.input='';notify(r);return render(6);
 }
 if(action==='save'){
  const selected=[...root.querySelectorAll('[data-row]:checked')];
  if(!selected.length)return status('저장할 문장을 하나 이상 골라 주세요.');
  for(const b of selected){const [u,v]=b.dataset.row.split(':');a.s[u].push(r.drafts[u][v])}
  r.drafts=blank();r.messages=[];r.input='';r.slot=0;notify(r);return render(8);
 }
 if(action==='done'){a.done=!a.done;notify(r);return render(8)}
 if(action==='practice'&&r.messages.length){
  status('이 문항에서 이어 하던 대화가 있어요. 먼저 이어서 이야기하거나 정리해 주세요.');return;
 }
 if(action==='practice'){chosen=[i,j];return render(12)}
 if(action==='say'||action==='pass'){
  const text=action==='pass'?'넘길게요':root.querySelector('#practice').value;if(!text.trim())return;
  const id=chosen.join(':');r.practice.set(id,[...(r.practice.get(id)||[]),text]);return render(12);
 }
 if(action==='edit'){render(9);root.querySelector('[data-edit="'+x+':'+y+'"]').focus();return}
 if(action==='update'){
  const next=blank();
  for(const input of root.querySelectorAll('[data-edit]')){
   const id=input.dataset.edit;
   if(root.querySelector('[data-drop="'+id+'"]').checked)continue;
   if(!input.value.trim()){input.focus();return status('빈 문장은 빼기를 선택해 주세요.')}
   next[Number(id.split(':')[0])].push(input.value);
  }
  if(next.flat().length<a.s.flat().length&&!confirm('선택한 문장을 답변에서 뺄까요?'))return;
  a.s=next;r.practice.clear();if(!next.flat().length)a.done=false;
  notify(r);if(!next.flat().length&&a.retired)return fromCollection?overview():exit();
  return render(next.flat().length?8:6);
 }
 if(action==='copy'){
  const text=[q.title,...a.s.flatMap((ss,k)=>ss.length?[q.slots[k],...ss]:[])].join('\n');
  navigator.clipboard?.writeText(text).then(()=>status('복사했어요.')).catch(()=>status('복사 권한을 확인해 주세요.'));
 }
}
function send(code,slot,lines){
 const target=record(code);
 if(!target||target.a.retired||!target.drafts[slot]||!lines.length)return;
 target.drafts[slot].push(...lines);target.slot=slot;notify(target);
 fromCollection=false;open(code,7);
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-question],[data-collection]');if(!b)return;
 e.preventDefault();e.stopPropagation();
 if(b.hasAttribute('data-collection'))return overview();
 fromCollection=false;open(b.dataset.question,b.hash==='#sc08'?8:6);
},true);
function wipe(code){
 const rec=record(code);if(!rec)return;
 rec.messages=[];rec.input='';rec.practice.clear();notify(rec);
}
return {answers,open,send,wipe};
})();
