/* 모티베이션 그래프 공용 (SC-20·SC-21) — D-052(기본 기능, 교수님과 이야기하며 채움)·D-053-4(장면 이름)·D-054(마음을 묻는다)·D-055·D-056, 모듈8, BR-209·210·418·715·716·808·810
   - 높이는 1~5 정수만(BR-715), 학생이 고른다. 선은 저장하지 않고 계산(BR-808): 시기순, 앞 점보다 높으면 오름·같으면 그대로·낮으면 내려감.
   - 시기는 고르기(자유 글 아님) — D-055-10 시기 14개. D-071: 순서 없이 학생이 고름, 칩은 네 묶음(PGROUPS), 가로축은 14칸 전부. 장면 이름·글은 [내 글 보이기]를 켜거나 점을 눌러야 보인다(BR-810). 스위치가 꺼져 있으면 점 위 꼬리표는 시기·높이만(루프 3회차 R7).
   - 장면 칸 4개(D-054): ① 무슨 일이 있었나(= 장면 한 줄) ② 그때 기분 ③ 왜 그렇게 느꼈나 ④ 높이 1~2 "어떻게 지나왔나" / 3~5 "무엇이 힘이 됐나"(BR-418) */
window.GR=(function(){
const PERIODS=['초등학교','중학교','고1','고2','고3','대학 1-1','대학 1-2','대학 2-1','대학 2-2','대학 3-1','대학 3-2','군 복무·휴학','일했던 때','지금'];
/* D-071 시기 칩 네 묶음(가까운 때부터). 칩 글은 짧게, 읽기 글(aria-label)은 시기 이름 그대로 */
const PGROUPS=[['대학·지금',['대학 1-1','대학 1-2','대학 2-1','대학 2-2','대학 3-1','대학 3-2','지금']],['고등학교',['고1','고2','고3']],['그 전',['초등학교','중학교']],['그 밖',['군 복무·휴학','일했던 때']]];
/* D-071 "기억이 안 나요" 단서 칩(교수님 방식 파일 `graph.cues`, 시기 묶음마다) — 누르면 입력창에 들어가 학생 말로 보내짐 */
const CUES={'대학·지금':['수업·과제','시험','동아리','친구','아르바이트','가족','게임','취미','자취·이사'],'고등학교':['반·친구','동아리','시험','학원','가족','게임','취미','이사','전학'],'그 전':['반·친구','동아리','학원','가족','게임','취미','이사','전학'],'그 밖':['같이 지낸 사람','맡은 일','쉬는 날','가족','게임','취미','이사']};
const LV=['아주 낮았어요','낮았어요','보통이었어요','높았어요','아주 높았어요'];
const LVS=['아주 낮음','낮음','보통','높음','아주 높음'];
const SLOTS=['그때 기분','왜 그렇게 느꼈나','무엇이 힘이 됐나'];
const supportLabel=lv=>lv==null?'무엇이 힘이 됐나 / 어떻게 지나왔나':lv<=2?'어떻게 지나왔나':'무엇이 힘이 됐나';
const slotNames=lv=>['무슨 일이 있었나','그때 기분','왜 그렇게 느꼈나',supportLabel(lv)];
/* 기분 낱말(04_AI설계/03 9-1 교수님 방식 파일 목록) — 학생이 고름, 여러 개·직접 쓰기 가능, AI가 고르지 않음(BR-322) */
const FEEL=['뿌듯했다','재밌었다','인정받았다','편했다','설렜다','답답했다','불안했다','외로웠다','지쳤다','억울했다','잘 모르겠다'];
/* 예시: 정보계 3년제 2학년 학생. 장면 이름·칸 글은 모두 학생 말 그대로라고 가정 */
const SCENES=[
 {scene_id:'maze',p:'초등학교',lv:4,name:'블록 코딩 미로',l:'방과후 수업에서 블록 코딩으로 미로 게임을 만들었어요.',s:['재밌었다','내가 만든 캐릭터가 바로 움직였어요.','선생님이 다른 반에도 보여 줬어요.']},
 {scene_id:'academy',p:'중학교',lv:2,name:'학원만 다닌 때',l:'학교 끝나면 학원만 왔다 갔다 했어요.',s:['답답했다','하고 싶은 게 따로 없었어요.','']},
 {scene_id:'festival',p:'고1',lv:5,name:'축제 안내 페이지',l:'정보 동아리에서 학교 축제 안내 웹페이지를 친구들이랑 만들었어요.',s:['뿌듯했다, 인정받았다','친구들이 축제 날 그 페이지를 보고 다녔어요.','같이 만든 동아리 친구들이 있었어요.']},
 {scene_id:'shop',p:'고2',lv:1,name:'가게 일 돕던 주말',l:'아버지 가게가 어려워져서 주말마다 가게 일을 도왔어요.',s:['지쳤다, 외로웠다','친구들은 학원 가는데 저만 가게에 있었어요.','']},
 {scene_id:'debug',p:'대학 1-1',lv:4,name:'과제 에러 3일',l:'자바 과제에서 같은 에러를 3일 동안 붙잡고 있다가 결국 풀었어요.',s:['뿌듯했다','줄 번호부터 하나씩 따라가서 결국 내가 찾았어요.','풀리기 전날까지 같이 남아 있던 동기가 있었어요.']},
 {scene_id:'team',p:'대학 1-2',lv:2,name:'역할 못 정한 팀 과제',l:'팀 과제에서 아무도 역할을 안 정해서 마감 전날까지 헤맸어요.',s:['답답했다, 불안했다','누가 뭘 할지 아무도 말을 안 했어요.','']},
 {scene_id:'study',p:'대학 2-1',lv:4,name:'일본어 스터디',l:'친구 셋이랑 매주 일본어 스터디를 했어요.',s:['재밌었다, 편했다','매주 같이 푸니까 빠지지 않게 됐어요.','같이 하는 친구들이 있어서 오래 갔어요.']}
];
const sortP=a=>[...a].sort((x,y)=>PERIODS.indexOf(x.p)-PERIODS.indexOf(y.p)); /* 원래 배열은 바꾸지 않음(BR-808) */
function segs(a){const s=sortP(a);const r=[];for(let i=1;i<s.length;i++)r.push({from:s[i-1],to:s[i],dir:s[i].lv>s[i-1].lv?'up':s[i].lv<s[i-1].lv?'down':'flat'});return r}
/* D-071: 가로축은 시기 14개 전부(빈 시기에도 칸이 있고, 누르면 그 시기 이야기가 열림). 점은 그 시기 칸에 놓인다.
   칸이 좁으면(휴대폰·태블릿) 세로 눈금은 고정, 시기 칸만 옆으로 밀어 본다(본문 가로 스크롤 없음). 옛 임시 점(o.tmp)은 F11로 없앰 */
const AX=[['초등'],['중학'],['고1'],['고2'],['고3'],['1-1'],['1-2'],['2-1'],['2-2'],['3-1'],['3-2'],['군·','휴학'],['일했던','때'],['지금']];
function svg(el,pts,o={}){
  const W=Math.max(260,el.clientWidth), H=o.h||280, L=W<480?58:76, R=10, T=26, B=60, N=PERIODS.length, CM=W<480?40:36;
  // API-27의 시기 안 생성 순서를 유지하고, 점마다 별도의 터치 영역을 둔다.
  const groups=PERIODS.map(period=>pts.filter(p=>p.p===period));
  const widths=groups.map(g=>Math.max(CM,(W-L-R)/N,g.length*36));
  const left=k=>widths.slice(0,k).reduce((x,w)=>x+w,0), mid=k=>left(k)+widths[k]/2;
  const PW=left(N), scroll=PW>W-L-R+.01, ys=v=>T+(5-v)*((H-T-B)/4);
  const pk=p=>PERIODS.indexOf(p.p);
  const xs=p=>{const k=pk(p),g=groups[k];return mid(k)+(g.indexOf(p)-(g.length-1)/2)*36};
  const has=new Set(pts.map(p=>p.p)), cur=o.cur?PERIODS.indexOf(o.cur):-1;
  let y='',g='';
  for(let v=1;v<=5;v++)y+=`<text x="${L-10}" y="${ys(v)+4}" text-anchor="end" class="gl">${LVS[v-1]}</text>`;
  PERIODS.forEach((p,k)=>{g+=`<rect class="gcol${k===cur?' cur':''}" data-period="${p}" x="${left(k)+1}" y="${T-16}" width="${widths[k]-2}" height="${H-T-8}" rx="6"/>`});
  for(let v=1;v<=5;v++)g+=`<line x1="0" x2="${PW}" y1="${ys(v)}" y2="${ys(v)}" stroke="#e3e6eb" ${v===3?'':'stroke-dasharray="3 4"'} pointer-events="none"/>`;
  PERIODS.forEach((p,k)=>{const cls=k===cur?'gx cur':has.has(p)?'gx':'gx e';g+=`<text x="${mid(k)}" y="${H-B+20}" text-anchor="middle" class="${cls}" pointer-events="none">${AX[k].map((t,j)=>`<tspan x="${mid(k)}" dy="${j?15:0}">${t}</tspan>`).join('')}</text>`});
  g+=`<line x1="${left(5)+6}" x2="${left(11)-6}" y1="${H-10}" y2="${H-10}" stroke="#c9ced8" pointer-events="none"/><text x="${(left(5)+left(11))/2}" y="${H-14}" text-anchor="middle" class="gg" pointer-events="none">대학 (학년-학기)</text>`;
  if(!pts.length)g+=`<text x="${PW/2}" y="${(T+H-B)/2-6}" text-anchor="middle" class="ge" pointer-events="none">아직 점이 없어요</text><text x="${PW/2}" y="${(T+H-B)/2+16}" text-anchor="middle" class="ge2" pointer-events="none">떠오르는 때 하나부터 시작해요</text>`;
  const solid=sortP(pts);
  for(let i=1;i<solid.length;i++)g+=`<line x1="${xs(solid[i-1])}" y1="${ys(solid[i-1].lv)}" x2="${xs(solid[i])}" y2="${ys(solid[i].lv)}" stroke="#3f5bd8" stroke-width="2.5" pointer-events="none"/>`;
  solid.forEach(p=>{const sel=p.scene_id===o.sel?.scene_id;g+=`<circle data-scene-id="${APP.esc(p.scene_id)}" data-p="${p.p}" style="cursor:pointer" cx="${xs(p)}" cy="${ys(p.lv)}" r="${sel?8:7}" fill="${sel?'#3f5bd8':'#fff'}" stroke="#3f5bd8" stroke-width="2.5"/><circle data-scene-id="${APP.esc(p.scene_id)}" cx="${xs(p)}" cy="${ys(p.lv)}" r="16" fill="transparent" style="cursor:pointer"/>`});
  /* 루프 3회차 R7(BR-810): [내 글 보이기]가 꺼져 있으면(o.mine 없음) 꼬리표는 "고1 · 의욕 5"처럼 시기·높이만. 장면 이름은 스위치를 켰을 때만 */
  const lab=o.sel&&o.showName&&o.sel.lv!=null&&pts.includes(o.sel)?o.sel:null;
  if(lab){const t=o.mine&&lab.name?lab.name:`${lab.p} · 의욕 ${lab.lv}`;const x=xs(lab),y0=ys(lab.lv)-16,yy=y0-22<2?ys(lab.lv)+40:y0,tw=t.length*12+20,cx=Math.min(Math.max(x,tw/2+2),PW-tw/2-2);g+=`<rect x="${cx-tw/2}" y="${yy-22}" width="${tw}" height="24" rx="6" fill="#191d27" pointer-events="none"/><text x="${cx}" y="${yy-5}" text-anchor="middle" class="gt" pointer-events="none">${APP.esc(t)}</text>`}
  if(!scroll){el.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${y}<g transform="translate(${L},0)">${g}</g></svg>`;return}
  el.innerHTML=`<div class="g-ax"><svg class="g-y" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}" aria-hidden="true">${y}</svg><div class="g-scroll"><svg width="${PW}" height="${H}" viewBox="0 0 ${PW} ${H}" aria-hidden="true">${g}</svg></div></div>`;
  /* 처음 보이는 곳: 지금 이야기하는 시기 → 고른 점 → 맨 오른쪽(가까운 때) */
  const sc=el.querySelector('.g-scroll'), k=cur>=0?cur:o.sel?pk(o.sel):N-1;
  sc.scrollLeft=Math.max(0,(lab?xs(lab):mid(k))-sc.clientWidth/2);
}
function srList(pts){return `<table class="sr"><caption>모티베이션 그래프를 글로 읽기</caption><tr><th>시기</th><th>의욕 높이</th></tr>${sortP(pts).map(p=>`<tr><td><button data-scene-id="${APP.esc(p.scene_id)}">${p.p} · 장면 ${pts.indexOf(p)+1}</button></td><td>${p.lv} ${LVS[p.lv-1]}</td></tr>`).join('')}</table>`}
function summary(pts){const s=segs(pts);const c=d=>s.filter(x=>x.dir===d).length;return `점 ${pts.length}개 · 오른 구간 ${c('up')} · 내려간 구간 ${c('down')} · 그대로 ${c('flat')}`}
function tabs(k){return `<div class="g-tabs" role="tablist" aria-label="모티베이션 그래프 보기"><a role="tab" href="sc20.html?state=many" aria-selected="${k==='draw'}">그래프 그리기</a><a role="tab" href="sc21.html" aria-selected="${k==='common'}">공통점 찾기</a></div>`}
function intro(k){return `<div class="g-intro"><h1 class="hw-title">모티베이션 ${APP.mk.cs('그래프')}</h1><p class="g-lead">보여 주는 게 아니라 나를 알기 위한 그림이에요.</p><p>떠오르는 때를 고르면 교수님이 그때 장면을 같이 찾아 줘요. 의욕이 어느 정도였는지는 내가 골라요.</p>${tabs(k)}</div>`}
/* [내 글 보이기] 스위치 하나(BR-810): 화면을 떠나면 꺼진다 · 마지막 인터뷰 F5: 그래프 탭은 "꺼도 지금 이야기하는 장면은 보여요"를 함께(UC-20 11, 동작은 그대로) */
function mineSwitch(on,href,talkNote){return `<label class="g-sw"><span>내 글 보이기<small>${talkNote?'꺼도 지금 이야기하는 장면은 보여요 · ':''}화면을 떠나면 꺼져요</small></span><input type="checkbox" class="switch" ${on?'checked':''} ${href?`onchange="location.href='${href}'"`:''}></label>`}
return {PERIODS,PGROUPS,CUES,LV,LVS,SLOTS,FEEL,SCENES,supportLabel,slotNames,sortP,segs,svg,srList,summary,intro,mineSwitch};
})();
