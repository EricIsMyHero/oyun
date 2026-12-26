const charmHall=(()=>{
  const root=document.getElementById('charms-section');
  const names={gain:'Kupa qazancı',guard:'Kupa qoruması',loot:'Sandıq bərəkəti'};
  let type='gain';
  const colors=[['#79ffff','#0672e6'],['#fff080','#ff7617'],['#ff99ff','#8912d9'],['#ff796e','#c60032']];
  const symbols={
    gain:'<path d="M-13-12H-21Q-21 2-10 3M13-12H21Q21 2 10 3M0 7V16M-10 17H10" fill="none" stroke-width="4"/><path d="M-14-16H14Q14 7 0 9Q-14 7-14-16Z"/>',
    guard:'<path d="M0-20L17-13L15 5Q11 15 0 21Q-11 15-15 5L-17-13Z"/><path d="M0-15L12-10L10 4Q8 10 0 15Z" fill="#372344" stroke="none"/>',
    loot:'<path d="M-19-3V-8Q-19-15-11-15H11Q19-15 19-8V-3ZM-19 1H19V15H-19Z"/><path d="M-5-6H5V6H-5Z" fill="#412037"/>'
  };
  function art(tier,level){
    const [light,dark]=colors[tier],id='gem'+tier;
    const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
    const spikes=repeat(tier?8:4,i=>{
      const tip=tier===3?78:tier===2&&i%2===0?73:59+level;
      const edge=tier===3?'Q-17 -60 0 -78 Q17 -60 12 -38':'L0 -'+tip+' L12 -38';
      return '<g transform="rotate('+i*(tier?45:90)+')"><path d="M-12 -38 '+edge+'Z" fill="#0a0b19" stroke="#d5a565" stroke-width="1.3"/><path d="M-8 -40L0 -'+(tip-6)+'V-39Z" fill="url(#'+id+')" opacity=".73"/></g>';
    });
    return `<svg viewBox="-100 -110 200 238" aria-hidden="true">
      <defs>
        <linearGradient id="${id}" x2=".8" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
        <radialGradient id="core${tier}" cx=".36" cy=".25" r=".78"><stop stop-color="${dark}"/><stop offset="1" stop-color="#0a081e"/></radialGradient>
        <linearGradient id="gold${tier}" x2="0" y2="1"><stop stop-color="#fffcdc"/><stop offset=".65" stop-color="#ffda7b"/><stop offset="1" stop-color="#b86124"/></linearGradient>
      </defs>
      ${[-1,1].map(s=>`<g transform="scale(${s} 1)">
        <path d="M72-118 Q67-47 21-34" stroke="#633d25" stroke-width="6" fill="none"/>
        <path d="M72-118 Q67-47 21-34" stroke="#ffcf78" stroke-dasharray="2 2" stroke-width="4" fill="none"/>
        <path d="M0 24 H34 Q29 65 54 100 L24 92 L0 123Z" fill="url(#core${tier})" stroke="#d69952"/>
        <path d="M22 33 Q31 77 43 91L25 84L0 112Z" fill="url(#${id})" opacity=".72"/>
        <path d="M12 38L24 84L0 111" fill="none" stroke="#ffe19c"/>
        <path d="M35 46Q49 85 63 62" stroke="#eabb6b" stroke-width="2" fill="none"/>
        <path d="M63 57L67 63L63 71L59 63Z" fill="url(#${id})"/>
      </g>`).join('')}
      ${spikes}
      <circle r="45" fill="#0b0919" stroke="#d69e55" stroke-width="2"/>
      <circle r="37" fill="url(#core${tier})" stroke="url(#${id})" stroke-width="8"/>
      <circle r="31" fill="none" stroke="#fedc8c"/>
      ${repeat(4+tier*4,i=>`<path transform="rotate(${i*360/(4+tier*4)})" d="M0-41L3-37L0-33L-3-37Z" fill="#fff3bd"/>`)}
      <g fill="url(#gold${tier})" stroke="#fff3bd" transform="scale(${.78+level*.055})">${symbols[type]}</g>
      ${tier>0?'<path d="M-5-22L-8-29L-3-26L0-31L3-26L8-29L5-22Z" fill="#ffdd82"/>':''}
      ${tier>1?'<path d="M-19 17L-10 22L0 23L10 22L19 17L13 24L0 29L-13 24Z" fill="#ffdc88"/>':''}
      ${tier===3?'<path d="M0-9L5-3L0 3L-5-3Z" fill="#cf1433" stroke="#fff8e0"/>':''}
    </svg>`;
  }
  const label=i=>(i.type==='guard'?'−':'+')+i.percent+'%';
  function render(){
    const data=Charms.read();
    const active=slot=>{
      const item=Charms.items.find(i=>i.id===data[slot]);
      return item?names[item.type]+' '+label(item)+' · '+data.stock[item.id]+' '+(slot==='battle'?'oyun':'sandıq'):'Tılsım seçilməyib';
    };
    const cards=Charms.rarities.map((rarity,tier)=>{
      const group=Charms.items.filter(i=>i.type===type&&i.tier===tier);
      if(!group.length)return '';
      const selected=group.find(i=>i.id===data[i.slot])||group[group.length-1];
      return `<article style="--jewel:${colors[tier][0]};--shade:${colors[tier][1]}">
        ${art(tier,selected.uses)}<h3>${rarity}</h3>
        ${group.map(i=>`<button data-use="${i.id}" aria-pressed="${data[i.slot]===i.id}" ${data.stock[i.id]?'':'disabled'}>
          <span><strong>${label(i)}</strong> · ${i.uses} ${i.slot==='battle'?'oyun':'sandıq'}</span>
          <small>${data[i.slot]===i.id?'Aktiv · ':''}${data.stock[i.id]} istifadə</small></button>`).join('')}
      </article>`;
    }).join('');
    root.innerHTML=`<div class="section-wrap charm-room">
      <p class="section-eyebrow">Charms · ${data.trophies} kupa</p><h2 class="section-title">Tılsımlar</h2>
      <div class="charm-slots"><a href="arena/">Arena › <span>${active('battle')}</span></a>
        <a href="#chests">Sandıqlar › <span>${active('chest')}</span></a></div>
      <div class="charm-types">${Object.entries(names).map(([id,name])=>`<button data-kind="${id}" aria-pressed="${type===id}">${name}</button>`).join('')}</div>
      <p>${type==='loot'?'Sandıqdan çıxan qızıl və kart parçalarını artırır.':type==='gain'?'Qələbədə qazandığın 20 kupaya bonus əlavə edir.':'Məğlubiyyətdə itirdiyin 20 kupanı azaldır.'}
      ${type==='loot'?'Hər açılan sandıq':'Nəticədən asılı olmayaraq hər bitən Arena oyunu'} bir istifadə sərf edir.</p>
      <div class="charm-grid">${cards}</div>
      <p>Aktivləşdirmək üçün bonusu seç. Yenidən basaraq dayandır. Qalan istifadələr saxlanılır.</p>
      <p>Növbəti təsadüfi tılsıma ${3-data.matches%3} Arena oyunu qalıb. Eyni tılsımın istifadələri toplanır.</p>
      ${Charms.temporary()?'<p role="alert">Brauzer yaddaşı bağlıdır. Dəyişikliklər yalnız bu səhifədə qalacaq.</p>':''}</div>`;
  }
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const {kind,use}=button.dataset;
    if(kind)type=kind;
    if(use)Charms.toggle(use);
    render();
    root.querySelector(kind?'[data-kind="'+kind+'"]':'[data-use="'+use+'"]').focus({preventScroll:true});
  });
  return render;
})();

function refreshCharmProgress(){
  if(currentSection==='charms') charmHall();
  if(currentSection==='trophyroad') initTrophyRoad();
}
window.addEventListener('pageshow',event=>{if(event.persisted)refreshCharmProgress();});
window.addEventListener('storage',refreshCharmProgress);
