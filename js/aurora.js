// Decorative, non-data contours. They are independent of the score plots.
(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const heads=document.querySelectorAll('#gap, #results, #footer');
 const patterns=[
  (u,v)=>.58+.26*Math.sin(8*u+v*2.8)+.055*Math.cos(u*17-v*3)+v*.23,
  (u,v)=>.52+.32*Math.sin(6*u+v*2.1)+.10*Math.sin(18*u-3*v)+.16*v
 ];
 heads.forEach((el,j)=>{
   const draw=patterns[j%2], paths=[];
   for(let i=0;i<52;i++){
     const pts=[];
     for(let x=0;x<=1600;x+=10)pts.push(x+','+Math.round(365*draw(x/1600,i/52)));
     paths.push('<path d="M'+pts.join(' ')+'"/>');
   }
   el.insertAdjacentHTML('afterbegin','<svg class="contours6" aria-hidden="true" viewBox="0 0 1600 420" preserveAspectRatio="none" fill="none" stroke="url(#aurora'+j+')" stroke-width=".85"><defs><linearGradient id="aurora'+j+'"><stop stop-color="#308afa"/><stop offset=".5" stop-color="#988bff"/><stop offset=".76" stop-color="#75b7ff"/><stop offset="1" stop-color="#ff9d6e"/></linearGradient></defs>'+paths.join('')+'</svg>');
 });
 const head=document.querySelector('#gallery .section-head');
 const clips=['UE50-020','UE50-006','SP-CAR-01-A','P13','A34','M07','SP-TN-01','S31','UE50-012','UE50-034','UE50-030','P06'];
 const art=document.createElement('div');art.className='stills';art.ariaHidden='true';
 clips.forEach(id=>{
   const c=REVIEW.find(c=>c.id===id);
   const img=new Image();img.alt='';img.loading='lazy';img.src='assets/review/'+c.movies.Seedance.guided.file+'.jpg';art.append(img);
 });
 head.prepend(art);
 if(reduced)return;
 const live=new Set(), anchors=[...heads,head];
 function drift(){
   for(const el of live){
     const rect=el.getBoundingClientRect();
     el.style.setProperty('--travel',Math.min(1,Math.max(-1,(rect.top+160-innerHeight*.5)/innerHeight)).toFixed(3));
   }
 }
 const io=new IntersectionObserver(entries=>{
   entries.forEach(e=>e.isIntersecting?live.add(e.target):live.delete(e.target));drift();
 });
 anchors.forEach(el=>io.observe(el));
 document.addEventListener('scroll',drift,{passive:true});
})();
