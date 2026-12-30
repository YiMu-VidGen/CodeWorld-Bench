// Only the two central videos decode. The wings use each film's own poster.
function installReel({cases, title, L, src, inspect}){
 const root=document.querySelector('#reel'), $=s=>root.querySelector(s);
 const Films=['SP-CAR-01-A','S31','P13','M07','UE50-006','S42','UE50-020','A34','SP-TN-01']
   .map(id=>cases.find(c=>c.id===id));
 const [film,proxy]=root.querySelectorAll('video'), both=[film,proxy];
 const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
 let active=0, visible=false, auto=!still, frame=0, loaded=false;
 const current=()=>Films[active].movies.Seedance.guided;
 const wrap=i=>(i+Films.length)%Films.length;
 function caption(){
   $('#mix6').setAttribute('aria-label',L('Compare author guide and film','对照作者引导与成片'));
   $('#back6').setAttribute('aria-label',L('Previous setting','上一组设置'));
   $('#next6').setAttribute('aria-label',L('Next setting','下一组设置'));
   $('#inspect6').setAttribute('aria-label',L('Review the three views · ','查看三路对照 · ')+title(Films[active]));
   $('#inspect6 strong').textContent=title(Films[active]);
   $('#inspect6 small').textContent=L('Compare films','对比成片');
   $('output').textContent='0'+(active+1)+'  /  09';
   $('#run6').textContent=auto?'Ⅱ':'▶';
   $('#run6').setAttribute('aria-label',auto?L('Pause','暂停'):L('Play','播放'));
   for(const side of $('#wings').children)side.setAttribute('aria-label',title(Films[+side.dataset.index]));
 }
 function track(){
  if(!proxy.seeking&&Math.abs(proxy.currentTime-film.currentTime)>.08)proxy.currentTime=film.currentTime;
  frame=requestAnimationFrame(track);
 }
 function playback(){
   cancelAnimationFrame(frame);
   const show=visible&&!document.hidden&&!document.querySelector('dialog[open]');
   if(show&&!loaded){
    both.forEach((v,i)=>v.src=src(i?current().proxy:current().file));
    loaded=true;
   }
   if(show&&auto){
    both.forEach(v=>v.play().catch(e=>{if(e.name==='NotAllowedError'){auto=false;playback();caption()}}));
    track();
   }else both.forEach(v=>v.pause());
 }
 function select(i){
   active=wrap(i);loaded=false;
   both.forEach((v,i)=>{
     v.pause();v.removeAttribute('src');v.poster=src(i?current().proxy:current().file,'jpg');v.load();
   });
   $('#wings').replaceChildren(...[-1,1].map(n=>{
     const j=wrap(active+n), button=document.createElement('button');
     button.dataset.index=j;button.style.setProperty('--dir',Math.sign(n));
     button.className='inner';
     const img=document.createElement('img');img.src=src(Films[j].movies.Seedance.guided.file,'jpg');img.alt='';
     button.append(img);button.onclick=()=>select(j);return button;
   }));
   root.style.setProperty('--back','url("../'+src(current().file,'jpg')+'")');
   if(!still&&visible)$('.screen6').animate([{opacity:.25,transform:'scale(.965)'},{opacity:1,transform:'scale(1)'}],{duration:420,easing:'ease-out'});
   caption();playback();
 }
 $('#mix6').oninput=e=>root.style.setProperty('--split',e.target.value+'%');
 $('#back6').onclick=()=>select(active-1);
 $('#next6').onclick=()=>select(active+1);
 $('#run6').onclick=()=>{auto=!auto;playback();caption()};
 $('#inspect6').onclick=()=>inspect(Films[active],film.currentTime);
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;playback()},{threshold:.08}).observe($('.screen6'));
 document.addEventListener('visibilitychange',playback);
 new MutationObserver(caption).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 const dialogState=new MutationObserver(playback);
 document.querySelectorAll('dialog').forEach(d=>dialogState.observe(d,{attributes:true,attributeFilter:['open']}));
 select(0);
}
