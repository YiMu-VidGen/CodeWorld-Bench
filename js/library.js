// Keys are setting IDs. A/B are distinct experiments even when the scene is shared.
(()=>{
const titles=`A34|Dance in suspension|定格舞步
A35|At the apex|腾越与悬停
C100-003|Dolly zoom|地库变焦
CAM-004|Under four chairs|穿过四把椅子
M02|Return to the sushi table|寿司盘回程
M03|Kitchen drawers|厨房抽屉
M07|Planters in the old town|古镇花盆
M11|The case file|前台取卷
P03|Coasting fan|吊扇停转
P04|Clear the passage|移椅通行
P06|At the bakery|面包店台面
P11|The smallest weight|最小的砝码
P13|Chain of contact|台球传递
P14|The bookshelf|书架支承
S09|Lift and release|叉车装卸
S30|Wait for clearance|等待通行
S31|Still dancer, moving eye|舞停镜动
S32|Office choreography|办公室时序
S34|Pour and replace|厨房倾倒
S35|Behind the lockers|储物柜揭示
S42|The falling city|城市连锁倒塌
S43|Leaves in suspension|落叶悬停
S44|Smoke in reverse|烟雾倒流
S47|Power interrupted|断电重置
SP-BB-01|Set the screen|篮球掩护
SP-BB-02|Backdoor cut|反切与击地
SP-CAR-01-A|The overtake|港口超车
SP-FB-01|Three against two|三打二
SP-FB-02|Give and go|前插回传
SP-RUN-01-A|Trading places|赛道反超
SP-TN-01|Down the line|直线回球
SP-TN-02|Cross court|斜线回击
UE50-001|Turn on the court|球馆回身
UE50-002|Count the pillars|地库绕柱
UE50-006|Along the pool|泳池运镜
UE50-012|Sushi bar service|寿司吧摆杯
UE50-015|An unseen swap|画外换衣
UE50-020|Autumn parallax|秋径视差
UE50-029|Passing in the garage|地库会车
UE50-030|Across the gallery|展墙遮挡
UE50-033|Where did the tray go?|托盘去向
UE50-034|Shot in suspension|投篮定格
UE50-040|A change of color|座椅换色
UE50-042|Flip one sign|只翻一块牌
UE50-044|Replace the handle|水壶换柄
UE50-045|The parking barrier|停车场闸杆
UE50-046-A|Access granted|授权通行
UE50-046-B|Access denied|拒绝通行
UE50-049|Paper in transit|纸张传送`;
const names=new Map(titles.split('\n').map(s=>{const [k,...v]=s.split('|');return [k,v]}));
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const root=$('#library'),modal=$('#screening'),zh=()=>document.documentElement.lang==='zh',L=(a,b)=>zh()?b:a;
const title=c=>L(...names.get(c.id));
const labels={Seedance:'Seedance 2.5',Kling:'Kling v4',H3:'MiniMax H3',Wan:'Wan 3.0'};
const coderLabels={'gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.2-astra':'GPT-6.2 Astra','gpt-6.1-sol':'GPT-6.1 Sol',
 'deepseek-v4.1-flash-1017':'DeepSeek 1017','kimi-k3.1-pro':'Kimi K3.1 Pro','qwen4-max':'Qwen4-Max','glm-5.4':'GLM-5.4'};
const coderName=k=>coderLabels[k]||k;
const spotlight=['A34','SP-CAR-01-A','UE50-006','P13','SP-TN-01','S43','S32','CAM-004','UE50-042'];
const cases=[...spotlight.map(k=>REVIEW.find(c=>c.id===k)),...REVIEW.filter(c=>!spotlight.includes(c.id))];
const agents=c=>AGENTS.filter(a=>a.id===c.id);
const available=c=>!!c.movies.Seedance.guided;
let mode='study',query='',shown=9,filter='all',backend='Seedance',coder='gpt-6.2-sol',edition='v04',selected,list=[],vf=0;
// The pointer reveals the actual input. Direct-only tiles keep the full film.
function addWipe(button,proxy){
 if(!proxy)return;
 const frame=button.querySelector('div');
 let overlay;
 button.onpointerenter=e=>{
  if(e.pointerType!=='mouse')return;
  if(!overlay){
    overlay=document.createElement('img');overlay.alt='';overlay.className='wipe';
    overlay.src=src(proxy,'jpg');frame.append(overlay);
  }
  frame.classList.add('wipe-on');
 };
 button.onpointermove=e=>{
  if(!overlay)return;
  const box=frame.getBoundingClientRect();
  frame.style.setProperty('--wipe',Math.max(0,Math.min(100,(e.clientX-box.left)/box.width*100))+'%');
 };
 button.onpointerleave=()=>frame.classList.remove('wipe-on');
}
const src=(tag,ext='mp4')=>'assets/review/'+tag+'.'+ext;
const heading=()=>mode==='study'?L('Direct & author','直生与作者引导'):L('Agent guides','智能体引导');
function build(){
 root.innerHTML=`<div class="lib-tools"><div class="lib-modes">
 <button data-bank="study">${L("Direct & author","直生与作者引导")} <b>360</b></button>
 <button data-bank="coding">${L("Agent guides","智能体引导")} <b>${AGENTS.length}</b></button></div>
 <select id="catalogFilter" aria-label="${L('Filter','筛选')}"></select>
 <input type="search" id="catalogSearch" aria-label="${L("Search settings","搜索设置")}" placeholder="${L("Search by scene name","搜索场景名")}">
 </div><div class="lib-meta"><span id="bankNote"></span><output id="matches"></output></div>
 <div id="contactSheet"></div><button id="moreFilms"></button>`;
 $('#catalogSearch').value=query;
 $('#catalogSearch').oninput=e=>{query=e.target.value;shown=9;refresh()};
 $('#catalogFilter').onchange=e=>{filter=e.target.value;shown=9;refresh()};
 all('[data-bank]').forEach(b=>b.onclick=()=>{mode=b.dataset.bank;filter='all';shown=9;configure()});
 $('#moreFilms').onclick=()=>{
   const collapse=shown>=list.length;
   shown=collapse?9:shown+9;refresh();
   if(collapse)root.scrollIntoView({block:'start'});
 };
 configure();
}
function configure(){
 const study=mode==='study';
 all('[data-bank]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bank===mode)));
 const options=study?[['all',L('All settings','全部设置')],['paired',L('Paired only','仅配对')],['solo',L('Direct only','仅直生')]]:
 [['all',L('All agents','全部智能体')],...[...new Set(AGENTS.map(a=>a.agent))].map(k=>[k,coderName(k)])];
 const select=$('#catalogFilter');select.replaceChildren(...options.map(([value,text])=>new Option(text,value)));select.value=filter;
 $('#bankNote').textContent=study?L('Four models · 196 direct films across 49 settings, with 164 author-guided films in 41 of them.','4 个模型 · 49 组设置有 196 条直生成片，其中 41 组另有 164 条作者引导成片。'):L('Seedance 2.5 · Fine white guides from eight agents across 48 settings.','Seedance 2.5 · 8 个智能体在 48 组设置中的精细白模引导。');
 refresh();
}
function refresh(){
 const study=mode==='study',needle=query.trim().toLowerCase();
 list=cases.filter(c=>{
  if(![c.id,...names.get(c.id)].join(' ').toLowerCase().includes(needle))return false;
  return study?(filter==='all'||(filter==='paired')===available(c)):agents(c).some(a=>filter==='all'||a.agent===filter);
 });
 const total=list.reduce((n,c)=>n+(study?available(c)?8:4:agents(c).filter(a=>filter==='all'||a.agent===filter).length),0);
 $('#matches').textContent=L(`${list.length} settings  /  ${total} films`,`${list.length} 组设置  /  ${total} 条成片`);
 $('#contactSheet').replaceChildren(...list.slice(0,shown).map(c=>{
  const b=document.createElement('button');b.className='still-card';b.dataset.setting=c.id;
  const a=agents(c).find(r=>r.agent===(filter==='all'?coder:filter))||agents(c)[0];
  const tag=study?(c.movies.Seedance.guided||c.movies.Seedance.direct).file:a.file;
  const caption=study?available(c)?L('4 pairs','4 组配对'):L('Direct only','仅直生'):filter==='all'?L(agents(c).length+' agents',agents(c).length+' 个智能体'):coderName(a.agent);
  b.innerHTML=`<div><img alt="" src="${src(tag,'jpg')}" loading="lazy"><i>↗</i></div><strong>${title(c)}</strong><small>${caption}</small>`;
  addWipe(b,study?c.movies.Seedance.guided?.proxy:a.proxy);
  b.onclick=()=>{selected=c;if(!study&&filter!=='all')coder=filter;modal.showModal();show()};return b;
 }));
 if(!list.length){
   const clear=document.createElement('button');clear.textContent=L('No match · Reset filters ↺','没有匹配结果 · 重置筛选 ↺');clear.onclick=()=>{filter='all';query='';build()};$('#contactSheet').append(clear)
 }
 const more=$('#moreFilms');more.hidden=list.length<=9;
 more.textContent=shown>=list.length?L('Show fewer  −','收起  −'):L('Show more','继续浏览')+'   '+shown+' / '+list.length+'   +';
}
const vids=()=>all('#watchGrid video');
function pause(){
 cancelAnimationFrame(vf);vids().forEach(v=>v.pause());
 if($('#runFilms'))$('#runFilms').textContent=L('Play','播放');
}
function stop(){
 pause();vids().forEach(v=>{v.removeAttribute('src');v.load()});
}
function clock(t){$('#filmClock').textContent=t.toFixed(2)+' s';$('#filmSeek').value=t}
function seek(t){
 pause();vids().forEach(v=>{v.currentTime=Math.min(t,Math.max(0,(v.duration||99)-.035))});clock(t)
}
function toggle(){
 const media=vids(),leader=media[0],end=+$('#filmSeek').max;
 if(!leader.paused){seek(leader.currentTime);return}
 if(+$('#filmSeek').value>=end-.05)seek(0);
 media.forEach(v=>v.play().catch(()=>{}));$('#runFilms').textContent=L('Pause','暂停');
 const tick=()=>{
  const t=leader.currentTime;if(t>=end||leader.ended){seek(Math.min(t,end));return}
  for(const v of media.slice(1))if(!v.seeking&&Math.abs(t-v.currentTime)>.09&&t<v.duration)v.currentTime=t;
  clock(t);vf=requestAnimationFrame(tick);
 };vf=requestAnimationFrame(tick);
}
function show(start=0){
 stop();const c=selected,study=mode==='study',tracks=c.movies[backend],pos=list.indexOf(c);
 const group=agents(c),agent=group.find(a=>a.agent===coder)||group[0];
 const clips=study?[[tracks.direct.file,L('Direct','直生'),tracks.direct]]:[[agent.proxy,L('Agent guide','智能体引导')],[agent.file,'Seedance 2.5']];
 if(study&&tracks.guided)clips.push([tracks.guided.proxy,L('Author guide','作者引导')],[tracks.guided.file,L('Guided film','引导成片'),tracks.guided]);
 const choices=study?Object.keys(labels):group.map(a=>a.agent);
 const seconds=study?c.seconds:agent.seconds;
 const switcher=choices.map(k=>`<button data-pick="${k}" aria-pressed="${k===(study?backend:agent.agent)}">${labels[k]||coderName(k)}</button>`).join('');
 const prev=L('Previous','上一组'),next=L('Next','下一组');
 modal.innerHTML=`<div class="lib-top"><span>${heading()}</span><button id="filmBack" aria-label="${prev}">←</button>${pos+1} / ${list.length}<button id="filmNext" aria-label="${next}">→</button><button id="filmClose" aria-label="${L("Close","关闭")}">×</button></div>
 <h2 id="filmName">${title(c)}</h2><div class="lib-picks">${switcher}</div>
 <div id="watchGrid" style="--cols:${clips.length}">${clips.map(([tag,name])=>`<figure><video src="${src(tag)}" poster="${src(tag,'jpg')}" muted preload="auto" playsinline></video><figcaption>${name}</figcaption></figure>`).join('')}</div>
 <div class="lib-clock"><button id="runFilms"></button><input id="filmSeek" aria-label="${L('Timeline','时间轴')}" type="range" min="0" max="${seconds}" step=".001"><output id="filmClock"></output></div>
 <div id="paperReadout" class="paper-score" hidden></div>
 <section id="reading"></section>
 <details><summary>${study?L('Seedance direct prompt · Chinese','Seedance 直生提示词原文'):L('Seedance guided prompt · Chinese','Seedance 引导输入原文')}</summary><p id="filmAsk" lang="zh"></p></details>`;
 $('#filmAsk').textContent=study?c.ask:AGENT_PROMPTS[c.id];
 $('#filmClose').onclick=()=>modal.close();
 $('#filmBack').onclick=()=>{selected=list[(pos+list.length-1)%list.length];show()};
 $('#filmNext').onclick=()=>{selected=list[(pos+1)%list.length];show()};
 all('[data-pick]').forEach(b=>b.onclick=()=>{if(study)backend=b.dataset.pick;else coder=b.dataset.pick;show(+$('#filmSeek').value)});
 $('#filmSeek').oninput=e=>seek(e.target.valueAsNumber);$('#runFilms').onclick=toggle;
 vids().forEach(v=>{v.onclick=toggle;v.onerror=()=>{if(v.hasAttribute('src'))v.nextElementSibling.textContent=L('Playback unavailable','无法播放')}});
 seek(Math.min(start,seconds));
 const scores = clips.flatMap(([tag,name])=>{
   const value=window.paperFilmScore('review/'+tag);
   return value ? [name+' '+value] : [];
 });
 const paper=$('#paperReadout');
 if(scores.length){
   paper.hidden=false;
   const title=document.createElement('b');
   title.textContent=L('Paper Task · weighted','论文任务分 · 加权');
   paper.append(title,document.createTextNode(scores.join('　/　')));
   if(scores.some(v=>v.includes('['))){
     const note=document.createElement('small');
     note.textContent=L('Brackets give bounds for unresolved checks.','方括号内为未决项上下界。');
     paper.append(note);
   }
 }
 if(study)reading(tracks);
 else $('#reading').textContent=L('Fine white guide · coding attempt '+agent.draw,'精细白模引导 · 第 '+agent.draw+' 次编程尝试')+(agent.retry?L(' · video retry',' · 视频补跑'):'')+(scores.length?'':L(' · Playback only.',' · 仅供回放。'));
 modal.scrollTop=0;
}
// The two archive editions store item verdicts and task sample times. They do
// not carry the paper's new weighting or guide timing scores.
function reading(tracks){
 const marks={PASS:'✓',FAIL:'×',UNKNOWN:'?', 'N/A':'—'};
 const verdict={PASS:L('Pass','通过'),FAIL:L('Fail','失败'),UNKNOWN:L('Unresolved','未决'),'N/A':L('Not applicable','不适用')};
 const entry=(label,clip,fidelity=false)=>{
  const items=Object.entries(clip[edition]).sort(([a],[b])=>a.localeCompare(b));
  let n=0,passes=0;
  const chips=items.map(([, [task,times,condition]], index)=>{
   const status=fidelity?condition:task;
   if(status!=='N/A')n++;
   if(status==='PASS')passes++;
   const at=!fidelity&&times?.length?times[Math.floor(times.length/2)]:null;
   const item=L('Check '+(index+1),'第 '+(index+1)+' 项');
   const tip=item+' · '+verdict[status]+(at==null?'':' · '+at+' s');
   const content=(index+1)+' '+marks[status];
   return at==null?`<span class="check-still ${status}" title="${tip}">${content}</span>`:
    `<button class="${status}" data-at="${at}" aria-label="${tip}" title="${tip}">${content}</button>`;
  });
  return `<div class="checks5"><b>${label}</b><span class="pass-count">${n?passes+' / '+n+' '+L('pass','通过'):'N/A'}</span>${chips.join('')}</div>`;
 };
 $('#reading').innerHTML=`<div class="readTop"><b>${L('Archive review','存档复核')}</b><button data-ed="v01">${L('Initial review','初评')}</button><button data-ed="v04">${L('Follow-up review','复评')}</button></div>
 ${entry(L('Direct · task','直生 · 任务'),tracks.direct)}
 ${tracks.guided?entry(L('Guided · task','引导 · 任务'),tracks.guided)+entry(L('Guided · fidelity','引导 · 保真'),tracks.guided,true):L('This archive contains only direct films for this setting.','本组设置在存档中只有直生成片。')}
 <p>${L('✓ Pass　× Fail　? Unresolved　— Not applicable. Select an outlined check to pause at a recorded sample.','✓ 通过　× 失败　? 未决　— 不适用。点击带边框的判项，可暂停在对应采样时刻。')}</p>
 <p>${L('Both reviews cover the same films. Counts here use the archived checks. The paper reports weighted scores separately.','两轮复核针对同一批影片。此处按存档判项计数，论文另按权重汇总。')}
 ${tracks.guided?L('Fidelity compares the guided film with its actual input. Direct has no guide.','保真度对照实际输入的引导视频，直生没有此项。'):''}</p>`;
 all('#reading [data-at]').forEach(b=>b.onclick=()=>seek(Math.min(+b.dataset.at,+$('#filmSeek').max)));
 all('#reading [data-ed]').forEach(b=>{b.setAttribute('aria-pressed',String(edition===b.dataset.ed));b.onclick=()=>{edition=b.dataset.ed;reading(tracks)}});
}
let resumeLibrary;
modal.onclose=()=>{
 stop();modal.replaceChildren();
 if(resumeLibrary){({mode,backend,list,edition}=resumeLibrary);resumeLibrary=null}
};
modal.addEventListener('keydown',e=>{if(e.target.matches('input'))return;if(e.key==='ArrowLeft')$('#filmBack').click();if(e.key==='ArrowRight')$('#filmNext').click()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&modal.open)pause()});
new MutationObserver(build).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
build();
// The cover opens a matched study clip without resetting a reader’s gallery filters.
document.addEventListener('cw:preview', e => {
 const shot = cases.find(q => q.id === e.detail?.id);
 if (!shot?.movies.Seedance.guided || modal.open) return;
 resumeLibrary = {mode, backend, list, edition};
 mode = 'study'; backend = 'Seedance'; edition = 'v04';
 list = [...document.querySelectorAll('[data-paper-scene]')].map(b => cases.find(q => q.id === b.dataset.paperScene));
 selected = shot;
 modal.showModal();
 show();
 $('#filmClose').focus({preventScroll:true});
 if (e.detail.play && !matchMedia('(prefers-reduced-motion: reduce)').matches) toggle();
});
// Direct links from the three examples in the evaluation repository.
const example = new URLSearchParams(location.search).get('example');
if (['SP-FB-01', 'CAM-004', 'UE50-046-A'].includes(example)) {
  document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(() => {
    const item = cases.find(c => c.id === example);
    const agent = 'gpt-6.2-astra';
    if (!item || !agents(item).some(a => a.agent === agent) || modal.open) return;
    mode = 'coding'; coder = agent; query = ''; filter = 'all';
    selected = item; build();
    modal.addEventListener('close', () => {
      const url = new URL(location.href);
      url.searchParams.delete('example');
      history.replaceState(null,'',url);
    }, {once:true});
    modal.showModal(); show();
  }), {once:true});
}
installReel({cases,title,L,src,inspect(c,t){
 resumeLibrary={mode,backend,list,edition};
 mode='study';backend='Seedance';list=cases;selected=c;edition='v04';
 modal.showModal();show(t);
}});
})();
