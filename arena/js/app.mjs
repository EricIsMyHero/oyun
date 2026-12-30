import { loadSeparation } from './separation.mjs';
import { buildCatalog, loadCatalog } from './catalog.mjs';
import { BOT_STYLES } from './bot.mjs';
import { recordMatch, Playback } from './replay.mjs';
import { ArenaRenderer } from './renderer.mjs';
import { statusIconSVG, statusVisual, nativeCharge } from './visuals.mjs';
import { RULES, STAT_KEYS, num, RAY_CHARGE } from './rules.mjs';
import { MAP, ARENAS, distance } from './map.mjs';
import { isEntityVisible, isPointVisible } from './vision.mjs';
import { CAMERA } from './camera.mjs';
import { statusMagnitude, effectDefinition } from './statuses.mjs';
import { resolveDeckCard } from './ascension.mjs';
import { isArenaNight } from './environment.mjs';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'clash-a-mana.arena.deck.v1';
const SPELL_RARITY_COLORS = {common:'#9ca3af',epic:'#a78bfa',mystic:'#f87171',legendary:'#facc15'};
const RARITY_COLORS = {mundane:'#8da093',familiar:'#6eaa8e',arcane:'#6ba4bd',relic:'#a189c2',ascendant:'#bd9565',apex:'#d18a74',emergent:'#b2aa68',ethereal:'#8bbac1',...SPELL_RARITY_COLORS};
const STAT_LABELS = {health:'Health',shield:'Shield',damage:'Damage',sps:'DPS',attackSpeed:'Attack Speed',delay:'Delay',mana:'Mana',number:'Count',range:'Range',speed:'Speed',criticDamage:'Critical Damage',criticalChance:'Critical Chance',lifesteal:'Lifesteal',lifestealChance:'Lifesteal Chance',dodge:'Dodge Chance',vision:'Vision',healBonus:'Healing Bonus',healrecovery:'Rejuvenation',shieldrecovery:'Fortification',damageminimiser:'Damage Reduction',criticdamageminimiser:'Critical Resistance',flexibility:'Flexibility',shieldtakendamage:'Shield Depletion',life:'Life'};
const STAT_ORDER = ['health','shield','damage','sps','attackSpeed','delay','mana','number','range','speed','criticDamage','criticalChance','lifesteal','lifestealChance','dodge','vision','healBonus','healrecovery','shieldrecovery','damageminimiser','criticdamageminimiser','flexibility','shieldtakendamage','life'];
const state = {catalog:null,renderer:null,engine:null,deck:[],spellDeck:[],formChoices:{},tab:'troops',selection:null,pointer:null,drag:null,pauseReasons:new Set(),selectedUnitId:null,toastTimer:0,frame:0,lastFrame:0,lastHUD:0,handSignature:'',spellSignature:'',resultShown:false,seed:Date.now()>>>0,inspectorDefinition:null};
const cameraKeys=new Set();
const deckCard=id=>resolveDeckCard(state.catalog.byId,id,state.deck,state.formChoices);
const cameraDirections=new Set(['arrowleft','arrowright','arrowup','arrowdown','w','a','s','d']);

function escapeHTML(value='') { return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function label(value='') { return String(value).replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase()); }
function initials(name='') { return name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase(); }
function rarityColor(def) { return RARITY_COLORS[String(def?.rarity||def?.raw?.rarity||'').toLowerCase()]||'#8da093'; }
function nativeHTML(value) {
  const template=document.createElement('template');
  template.innerHTML=String(value??'');
  const allowed=new Set(['B','I','STRONG','EM','BR']);
  for (const element of [...template.content.querySelectorAll('*')].reverse()) {
    if (['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH'].includes(element.tagName)) element.remove();
    else if (!allowed.has(element.tagName)) element.replaceWith(...element.childNodes);
    else for (const attr of [...element.attributes]) element.removeAttribute(attr.name);
  }
  return template.innerHTML;
}
function formatValue(key,value) {
  if (value==null||String(value).trim()===''||/^[-—–]$/.test(String(value).trim())) return '—';
  if (['range','speed','vision'].includes(key)) {
    const rectangle=key==='range'&&String(value).match(/^(\d+)\s*[x×]\s*(\d+)$/i);
    if(rectangle)return `${Number(rectangle[1])/1000} × ${Number(rectangle[2])/1000} tiles`;
    const segments=String(value).split('/').map(x=>Number(x.replace(',','.')));
    if (segments.every(Number.isFinite)) return `${segments.map(x=>Number((x/1000).toFixed(3))).join(' / ')} ${segments.length===1&&segments[0]===1000?'tile':'tiles'}${key==='speed'?'/s':''}`;
  }
  return String(value);
}
function imageMarkup(def,className='card-art',fallbackClass='art-fallback',lazy=true) {
  const fallback=`<span class="${fallbackClass}"${def.image?' hidden':''}>${escapeHTML(initials(def.name))}</span>`;
  return (def.image?`<img class="${className}" src="${escapeHTML(def.image)}" alt="" ${lazy?'loading="lazy" ':''}draggable="false">`:'')+fallback;
}
function portraitFrame(def) {
  const rarity=String(def.rarity||def.raw?.rarity||'').toLowerCase();
  return `court-frame frame-${escapeHTML(rarity)}`;
}
function toast(message,error=false) {
  clearTimeout(state.toastTimer);
  $('toast').textContent=message;
  $('toast').dataset.error=String(error);
  $('toast').hidden=false;
  state.toastTimer=setTimeout(()=>{$('toast').hidden=true;},error?4600:2800);
}
function sourceValues(def) {return {...def.raw?.additionalStats,...def.raw?.stats,...def.starValues};}
function spellCharge() { return state.spellDeck.reduce((sum,id)=>sum+(state.catalog.spellById.get(id)?.charge||0),0); }
function canStart() { return state.deck.length===RULES.deckSize&&state.spellDeck.length>0&&spellCharge()<=RULES.spellBudget&&state.deck.every(id=>deckCard(id)?.ready&&(!deckCard(id).choiceRequired||deckCard(id).ethereal))&&state.spellDeck.every(id=>state.catalog.spellById.get(id)?.ready); }
function saveDeck() {try {localStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,deck:state.deck,spells:state.spellDeck,forms:state.formChoices,botStyle:$('bot-style').value}));}catch {/* Storage is optional. */}}
function restoreDeck() {
  try {
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    if (!saved||saved.version!==1||!Array.isArray(saved.deck)||!Array.isArray(saved.spells)) return;
    if(Object.hasOwn(BOT_STYLES,saved.botStyle))$('bot-style').value=saved.botStyle;
    state.formChoices={};
    for(const [id,key] of Object.entries(saved.forms||{}))if(state.catalog.byId.get(id)?.typeVariants.some(form=>form.ready&&form.id===`${id}/${key}`))state.formChoices[id]=key;
    state.deck=[...new Set(saved.deck.filter(id=>typeof id==='string'&&state.catalog.cards.some(c=>c.id===id&&c.ready)))].slice(0,8);
    state.spellDeck=[];
    for (const id of [...new Set(saved.spells)]) {
      const spell=state.catalog.spellById.get(id);
      if (spell?.ready&&spellCharge()+spell.charge<=5) state.spellDeck.push(id);
    }
  } catch {/* A corrupt or unavailable saved deck must not prevent play. */}
}
function toggleCard(id) {
  const card=state.catalog.byId.get(id);
  if (!card) return;
  if (!card.ready) {openInspector(card);return;}
  const index=state.deck.indexOf(id);
  if(index>=0)state.deck.splice(index,1);
  else if(card.choiceRequired&&!deckCard(id).ethereal){openInspector(card);return;}
  else if(state.deck.length<8)state.deck.push(id);
  else {toast('Your unit deck is full. Remove a card before adding another.',true);return;}
  updateDeck();
}
function toggleSpell(id) {
  const spell=state.catalog.spellById.get(id);
  if (!spell) return;
  if (!spell.ready) {openInspector(spell,'spell');return;}
  const index=state.spellDeck.indexOf(id);
  if(index>=0)state.spellDeck.splice(index,1);
  else if(spellCharge()+spell.charge<=5)state.spellDeck.push(id);
  else {toast(`That spell exceeds your 5-charge loadout. ${5-spellCharge()} charge remaining.`,true);return;}
  updateDeck();
}
function reorder(array,id,direction) {
  const from=array.indexOf(id),to=from+direction;
  if(from<0||to<0||to>=array.length)return;
  [array[from],array[to]]=[array[to],array[from]];
  updateDeck();
}
function quickBuild() {
  if (!state.catalog) return;
  const ready=state.catalog.cards.filter(c=>c.ready&&!c.choiceRequired);
  const preferred=['hammies','scrapy','venomora','soldier','henry','hailey','nyra','aegis-guard'];
  state.deck=preferred.filter(id=>ready.some(c=>c.id===id));
  const cheapest=[...ready].sort((a,b)=>(a.stats.mana-b.stats.mana)||a.name.localeCompare(b.name));
  for(const card of cheapest)if(state.deck.length<8&&!state.deck.includes(card.id))state.deck.push(card.id);
  state.spellDeck=[];
  const spells=[...state.catalog.spells.filter(s=>s.ready)].sort((a,b)=>(a.energy-b.energy)||(a.charge-b.charge)||a.name.localeCompare(b.name));
  for (const spell of spells) if(state.spellDeck.length<3&&spellCharge()+spell.charge<=5)state.spellDeck.push(spell.id);
  updateDeck();
  if (!canStart()) toast('The source data does not yet contain a complete playable deck.',true);
  else toast('Your starter deck is ready. Reorder it to choose your opening hand.');
}
function updateDeck() {
  saveDeck();
  $('deck-count').textContent=`${state.deck.length} / 8`;
  $('average-mana').textContent=state.deck.length?(state.deck.reduce((sum,id)=>sum+deckCard(id).stats.mana,0)/state.deck.length).toFixed(1):'—';
  $('spell-load').textContent=`${spellCharge()} / 5 charge`;
  $('selected-deck').innerHTML=Array.from({length:8},(_,i)=>{
    const def=deckCard(state.deck[i]);
    if(!def)return `<div class="deck-slot empty"><strong>${String(i+1).padStart(2,'0')}</strong><span>UNIT SLOT</span></div>`;
    return `<article class="deck-slot" style="--rarity:${rarityColor(def)}"><div class="deck-art ${portraitFrame(def)}">${imageMarkup(def,'','slot-art-fallback')}</div><span class="slot-mana">${def.stats.mana}</span><button type="button" class="slot-remove" data-remove-card="${escapeHTML(def.id)}" aria-label="Remove ${escapeHTML(def.name)}">×</button><div class="slot-content"><strong>${escapeHTML(def.name)}</strong><span>${def.ethereal?`FORM ${def.ethereal.formNumber} · `:def.ascension?.active?'ASCENDED · ':''}${i<4?'OPENING HAND':'NEXT IN CYCLE'}</span></div><div class="slot-reorder">${def.choiceRequired?`<button type="button" data-inspect-card="${escapeHTML(def.id)}" aria-label="Change form for ${escapeHTML(def.name)}">${def.ethereal?(def.ethereal.formNumber===1?'I':'II'):'?'}</button>`:''}<button type="button" data-move-card="${escapeHTML(def.id)}" data-direction="-1" aria-label="Move ${escapeHTML(def.name)} earlier" ${i===0?'disabled':''}>←</button><button type="button" data-move-card="${escapeHTML(def.id)}" data-direction="1" aria-label="Move ${escapeHTML(def.name)} later" ${i===state.deck.length-1?'disabled':''}>→</button></div></article>`;
  }).join('');
  $('selected-spells').innerHTML=state.spellDeck.length?state.spellDeck.map((id,i)=>{
    const def=state.catalog.spellById.get(id);
    return `<article class="spell-slot"><button type="button" class="slot-remove" data-remove-spell="${escapeHTML(id)}" aria-label="Remove ${escapeHTML(def.name)}">×</button><strong>${escapeHTML(def.name)}</strong><span>${def.charge} charge · ${def.energy} energy</span><div class="spell-order"><button type="button" data-move-spell="${escapeHTML(id)}" data-direction="-1" aria-label="Move ${escapeHTML(def.name)} earlier" ${i===0?'disabled':''}>←</button><button type="button" data-move-spell="${escapeHTML(id)}" data-direction="1" aria-label="Move ${escapeHTML(def.name)} later" ${i===state.spellDeck.length-1?'disabled':''}>→</button></div></article>`;
  }).join(''):'<div class="spell-empty">Add spells from the registry below.</div>';
  $('start-match').disabled=!canStart();
  const missingForms=state.deck.filter(id=>state.catalog.byId.get(id)?.choiceRequired&&!deckCard(id).ethereal);
  $('start-hint').textContent=missingForms.length?`Choose a form for ${missingForms.map(id=>state.catalog.byId.get(id).name).join(', ')}.`:canStart()?'Ready for a fair battle against the bot.':`Choose ${8-state.deck.length} more unit${8-state.deck.length===1?'':'s'}${state.spellDeck.length?'':' and at least 1 spell'}.`;
  renderCatalog();
}
function libraryRoles(def) {
  const choices=def.typeVariants?.length?def.typeVariants:[def];
  return [...new Set(choices.map(c=>c.class||c.raw?.class||c.raw?.type).filter(x=>typeof x==='string'))];
}
function populateFilters() {
  const isSpell=state.tab==='spells';
  const entries=isSpell?state.catalog.spells:state.catalog.cards;
  const rarities=isSpell?Object.keys(SPELL_RARITY_COLORS):[...new Set(entries.map(c=>String(c.rarity||c.raw?.rarity||'').toLowerCase()).filter(Boolean))];
  $('rarity-filter').innerHTML='<option value="all">All rarities</option>'+rarities.map(x=>`<option value="${escapeHTML(x)}">${escapeHTML(label(x))}</option>`).join('');
  const classes=[...new Set(entries.flatMap(libraryRoles))].sort();
  $('class-filter').innerHTML='<option value="all">All roles</option>'+classes.map(x=>`<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`).join('');
}
function setTab(tab) {
  state.tab=tab;
  $('troop-tab').setAttribute('aria-selected',String(tab==='troops'));
  $('spell-tab').setAttribute('aria-selected',String(tab==='spells'));
  $('catalog-grid').setAttribute('aria-labelledby',tab==='troops'?'troop-tab':'spell-tab');
  populateFilters();renderCatalog();
}
function renderCatalog() {
  if (!state.catalog) return;
  const isSpell=state.tab==='spells',entries=isSpell?state.catalog.spells:state.catalog.cards;
  const query=$('card-search').value.trim().toLowerCase(),readiness=$('readiness-filter').value,rarity=$('rarity-filter').value,role=$('class-filter').value;
  const shown=entries.filter(def=>{
    const haystack=[def.name,def.raw?.localizedName,def.raw?.class,def.raw?.subclass,...(def.typeVariants||[]).flatMap(c=>[c.class,c.subclass]),...(Array.isArray(def.type)?def.type:[def.type||'']),def.raw?.group].join(' ').toLowerCase();
    return (!query||haystack.includes(query))&&(readiness==='all'||def.ready===(readiness==='ready'))&&(rarity==='all'||String(def.rarity||def.raw?.rarity).toLowerCase()===rarity)&&(role==='all'||libraryRoles(def).includes(role));
  }).sort((a,b)=>Number(b.ready)-Number(a.ready));
  $('catalog-summary').textContent=`${shown.length} ${isSpell?'spells':'units'} · ${entries.filter(c=>c.ready).length} battle-ready`;
  $('catalog-grid').innerHTML=shown.length?shown.map(entry=>{const def=isSpell?entry:deckCard(entry.id);
    const roleChoices=entry.typeVariants?.length&&!def.ethereal?entry.typeVariants:[def];
    const selected=(isSpell?state.spellDeck:state.deck).includes(def.id),roleText=isSpell?`${label(def.rarity)} · ${label(def.kind||def.spellkind||def.raw?.type)} · ${def.charge} charge`:[...new Set(roleChoices.map(c=>[c.class||c.raw?.class,c.subclass||c.raw?.subclass].filter(Boolean).join(' / ')))].join(' · ');
    const reason=def.reasons?.[0]||'Required battle information is missing.';
    return `<article class="library-card ${def.ready?'':'locked'} ${selected?'selected':''} ${isSpell?'spell-card':''}" style="--rarity:${rarityColor(def)}"><button type="button" class="card-pick" data-add-${isSpell?'spell':'card'}="${escapeHTML(def.id)}" aria-label="${def.ready?(selected?'Remove':'Add'):'Inspect locked'} ${escapeHTML(def.name)}" aria-pressed="${selected}"><div class="catalog-art ${isSpell?'':portraitFrame(def)}">${imageMarkup(def)}</div><div class="card-tile-body"><strong>${escapeHTML(def.name)}</strong><span class="card-role">${escapeHTML(roleText||label(def.rarity))}</span><div class="card-footer"><span>${escapeHTML(def.ready?(def.choiceRequired&&!def.ethereal?'CHOOSE FORM':`${def.ethereal?`FORM ${def.ethereal.formNumber} · `:''}${selected?'IN YOUR DECK':'BATTLE-READY'}`):reason)}</span><span class="card-cost ${isSpell?'spell-cost':''}">${isSpell?`${def.energy} E`:`${def.stats.mana} M`}</span></div></div>${selected?'<span class="card-selected-mark"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg></span>':!def.ready?'<span class="card-locked-mark"><i class="small-lock" aria-hidden="true"></i> NEEDS DATA</span>':''}</button><button type="button" class="card-info" data-inspect-${isSpell?'spell':'card'}="${escapeHTML(def.id)}" aria-label="Inspect ${escapeHTML(def.name)}">i</button></article>`;
  }).join(''):'<div class="empty-catalog"><strong>No entries found.</strong>Try another search or clear a filter.</div>';
}

function profileMarkup(def) {
  const p=def.raw?.combatStats||def.combat||{},distanceValue=p.attackDistanceMatchesRange?num(def.raw?.additionalStats?.range):p.attackDistance;
  const shapeLabel=shape=>shape==='square'?'Area':shape==='single'?'Single target':label(shape)||'—';
  const pairs=[['Attack Distance',formatValue('range',distanceValue)],['Projectile Width',formatValue('range',def.starValues?.attackWidth??p.attackWidth??(p.multiTarget===false?500:null))],['Attack Arc',p.attackSequence?p.attackSequence.map(x=>x.attackAngle?`${x.attackAngle}°`:'—').join(' / '):p.attackAngle!=null?`${p.attackAngle}°`:'—'],['Attack Shape',p.attackSequence?p.attackSequence.map(hit=>shapeLabel(hit.attackShape)).join(' / '):shapeLabel(p.attackShape)],['Attack Type',label(p.attackType)||'—'],['Multiple Targets',p.attackSequence?'Conditional':p.multiTarget?(p.maxTargets?`Up to ${p.maxTargets}`:'Targets in area'):'Single target'],['Targets',p.targets==='both'?'Ground & air':label(p.targets)||'—'],['Movement',label(p.movementType)||'—'],['Ground Effect Immunity',p.groundEffectImmune?'Yes':'No'],['Weight',label(p.weight)||'—'],['Creature Type',(Array.isArray(def.type)?def.type:[def.type||'']).join(' / ')||'—'],['Impact Area',p.attackSequence?p.attackSequence.map(hit=>hit.impactSize||'—').join(' / '):p.impactSize||'—'],['End of Attack',p.projectileEndEffect==='explode'?'Explodes':'—']];
  return pairs.map(([name,value])=>`<div class="profile-item"><span>${name}</span><strong>${escapeHTML(value)}</strong>${name==='Attack Distance'&&p.refreshStatsOnTransform?'<small data-copy-stats-note>Base form. Stats and combat profile refresh from the copied enemy after transformation.</small>':''}</div>`).join('');
}
function openInspector(def,kind='card',unit=null) {
  if(!def)return;
  if(!unit&&kind==='card'&&state.catalog.cards.some(c=>c.id===def.id))def=deckCard(def.id);
  const choiceRoot=kind==='card'&&state.catalog.cards.find(card=>card.choiceRequired&&(card.id===def.id||card.typeVariants.some(form=>form.id===def.id)));
  if(!unit&&choiceRoot&&!def.ethereal){
    const preview=choiceRoot.typeVariants.find(form=>form.id===def.id)||choiceRoot.typeVariants.find(form=>form.ready)||choiceRoot.typeVariants[0];
    def={...preview,id:choiceRoot.id,rootId:choiceRoot.id,variantId:preview.id,choiceRequired:true,typeVariants:choiceRoot.typeVariants};
  }
  if(unit&&state.engine&&state.engine.state.phase!=='ended'&&!isEntityVisible(state.engine.state,0,unit))return;
  state.inspectorDefinition={def,kind,unit};
  if(unit)state.selectedUnitId=unit.id;
  const raw=def.raw||{},values=sourceValues(def),locked=!def.ready,canAdd=kind==='spell'||state.catalog.cards.some(c=>c.id===def.id);
  const selected=(kind==='spell'?state.spellDeck:state.deck).includes(def.id);
  const image=def.image?`<img src="${escapeHTML(def.image)}" alt="" draggable="false"><span class="art-initials" hidden>${escapeHTML(initials(def.name))}</span>`:`<span class="art-initials">${escapeHTML(initials(def.name))}</span>`;
  const stats=kind==='spell'?Object.entries(raw.stats||{}).map(([key,value])=>`<div class="inspector-stat" data-spell-stat="${escapeHTML(key)}"><span>${escapeHTML(({damageToCard:'Unit Damage',damageToCastle:'Castle Damage',timeBetweenDamage:'Hit Interval',energy:'Energy',charge:'Charge',lifetime:'Lifetime',attackSpeed:'Attack Speed'})[key]||label(key))}</span><strong>${escapeHTML(formatValue(key,value))}</strong></div>`).join(''):STAT_ORDER.map(key=>{
    let value=values[key];
    if(unit){
      const base=num(def.stats?.[key],num(unit.stats[key])),blind=['range','vision'].includes(key)?statusMagnitude(unit,'blind',state.engine.time):0;
      const attack=state.engine._attackDefinition(unit),variable=unit.def.attack?.sequence||unit.def.attack?.modes;
      let effective=state.engine.statValue(unit,key)*(1-blind);
      if(variable&&key==='damage')effective=state.engine.statValue({...unit,stats:{...unit.stats,damage:attack.damage}},key);
      if(variable&&key==='attackSpeed')effective=state.engine.attackInterval(unit);
      if(variable&&key==='delay')effective=state.engine.statValue({...unit,stats:{...unit.stats,delay:attack.delay}},key);
      if(variable&&key==='range')effective=state.engine._range(unit)*1000;
      if(key==='range'&&['r-1','scrapy'].includes(unit.def.id))effective=state.engine._range(unit)*1000;
      if(key==='damage'&&unit.def.id==='r-1')effective*=state.engine._burstBoost(unit)?.damage||1;
      if(Math.abs(effective-base)>1e-7){
        const number=Number(effective.toFixed(3));
        const suffix=String(values[key]??'').match(/(%|x|\/s|s)$/)?.[0]||'';
        value=`${key==='damage'&&unit.def?.attack?.count>1?`${unit.def.attack.count} × `:''}${number}${suffix}`;
      }
    }
    if(unit&&key==='health')value=unit.healthless?'—':`${Math.ceil(unit.hp)} / ${Math.ceil(state.engine.maxHealth(unit))}`;
    if(unit&&key==='shield')value=unit.healthless?'—':`${Math.ceil(unit.shield)} / ${Math.ceil(state.engine.maxShield(unit))}`;
    if(unit&&key==='life'&&Number.isFinite(unit.expiresAt))value=`${Math.max(0,unit.expiresAt-state.engine.time).toFixed(1)}s`;
    return `<div class="inspector-stat" data-stat="${key}"><span>${STAT_LABELS[key]}</span><strong>${escapeHTML(formatValue(key,value))}</strong></div>`;
  }).join('');
  const ability=raw.trait??raw.treat??'';
  const liveEffects=unit?(unit.statuses||[]).filter(s=>s.until>state.engine.time+1e-7).map(s=>{
    const names={regen:'Heal',invisible:'Invisibility',bleed:'Bleeding',statReduction:'Stat Reduction'};
    const name=names[s.kind]||label(s.kind.replace(/([a-z])([A-Z])/g,'$1 $2'));
    const definition=effectDefinition(s.kind,{area:s.category==='crowd-control'}),category={control:'Control','crowd-control':'Crowd Control',stacking:'Stacking up status effects'}[definition.category];
    const description=`${definition.polarity==='negative'?'Negative':'Positive'} · ${category}${definition.singleTargetOnly?' · Single target only':''}`;
    return `<span class="live-status" title="${escapeHTML(description)}" data-polarity="${definition.polarity}" data-category="${definition.category}" style="--status-color:${statusVisual(s.kind).color}" data-status="${escapeHTML(s.kind)}">${statusIconSVG(s.kind)}${escapeHTML(name)} <small>${s.kind==='ink'?`${s.stacks} / 21 · ${Math.round(s.magnitude*100)}% slow`:Number.isFinite(s.until)?`${Math.max(.1,s.until-state.engine.time).toFixed(1)}s`:'Ongoing'}</small></span>`;
  }).join(''):'';
  const forms=[...(def.forms||[]),...(!choiceRoot?(def.typeVariants||[]):[])];
  $('inspector').style.setProperty('--rarity',rarityColor(def));
  $('inspector-content').innerHTML=`<div class="inspector-layout"><div class="inspector-art${kind==='card' ? ' '+portraitFrame(def) : ''}">${image}<div class="inspector-identity"><span class="identity-class">${escapeHTML([def.class||raw.class,def.subclass||raw.subclass].filter(Boolean).join(' / ')||label(raw.type||kind))}</span><h2 id="inspector-name">${escapeHTML(def.name)}</h2><span class="identity-faction">${escapeHTML(label(def.group||raw.group||'The Stagnantia Project'))}</span></div></div><div class="inspector-body"><div class="inspector-status ${locked?'locked':''}"><i></i>${locked?'Battle data incomplete':'Battle-ready'}${unit?' · Battle paused for inspection':''}</div>${locked?`<ul class="readiness-list">${(def.reasons||['Required battle data is missing.']).map(reason=>`<li>${escapeHTML(reason)}</li>`).join('')}</ul>`:''}<h3>${kind==='spell'?'Spell Parameters':'All Statistics'}</h3><div class="inspector-stat-grid">${stats}</div>${kind==='card'?`<h3>Combat Profile</h3><div class="profile-grid">${profileMarkup(def)}</div>`:''}<h3>Ability</h3>${raw.abilityName?`<strong class="ability-name" lang="en">${escapeHTML(raw.abilityName)}</strong>`:''}<div class="native-ability" lang="az">${ability&&ability!=='-'?nativeHTML(ability):'<span>No additional ability is specified.</span>'}</div><p class="inspector-native-note">Original Codex ability text. Source DPS is informational.</p>${forms.length?`<h3>Forms</h3><div>${forms.map(form=>`<button type="button" class="inspector-form-button" data-inspect-card="${escapeHTML(form.id)}">${escapeHTML(form.name)}</button>`).join('')}</div>`:''}${raw.showlevels?`<details><summary>Star levels</summary><ol class="inspector-levels" lang="az">${Object.values(raw.showlevels).map(x=>`<li>${nativeHTML(x)}</li>`).join('')}</ol><p>Active for both teams · ${def.starLevel?'★ '+def.starLevel:'Base'}</p></details>`:''}${raw.story&&raw.story!=='-'?`<details><summary>Lore</summary><p>${escapeHTML(raw.story).replace(/\n/g,'<br>')}</p></details>`:''}<div class="inspector-actions">${canAdd&&!state.engine?`<button type="button" class="primary-button" data-add-${kind==='spell'?'spell':'card'}="${escapeHTML(def.id)}" ${locked?'disabled':''}>${selected?'Remove from deck':'Add to deck'}</button>`:''}<button type="button" class="text-button" data-close-inspector>Close details</button></div></div></div>`;
  if(!$('inspector').open)$('inspector').showModal();
  if(choiceRoot&&!state.engine){
    const picker=`<section class="live-status-section" data-ethereal-picker><h3>Choose Your Form</h3><p>Choose one form for this deck. It remains fixed throughout the match.</p><div class="ethereal-choices">${choiceRoot.typeVariants.map((form,i)=>`<button type="button" class="ethereal-choice" data-choose-form="type${i+1}" data-form-root="${escapeHTML(choiceRoot.id)}" aria-pressed="${state.formChoices[choiceRoot.id]===`type${i+1}`}" ${form.ready?'':'disabled'}><strong>Form ${i+1} · ${escapeHTML(form.class)} / ${escapeHTML(form.subclass)}</strong><span>${form.stats.mana} Mana · ${form.stats.health} Health · ${escapeHTML(label(form.combat.attackType))}</span>${form.ready?'':`<small>${escapeHTML(form.reasons[0])}</small>`}</button>`).join('')}</div></section>`;
    $('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',picker);
    const add=$('inspector-content').querySelector('[data-add-card]');if(add&&!state.formChoices[choiceRoot.id])add.disabled=true;
  }
  if(unit?.def.ethereal)$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',`<section class="live-status-section" data-ethereal-locked><h3>Form ${unit.def.ethereal.formNumber} · Locked for This Match</h3></section>`);
  if(kind==='card')$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',globalThis.ClashCardPower.markup(raw));
  if(kind==='spell'&&raw.forms?.length){
    const names={damageToCard:'Unit Damage',...STAT_LABELS};
    const summons=raw.forms.map(form=>`<section class="live-status-section" data-spell-summon><h3>${escapeHTML(form.name)}</h3><p>${
      Object.entries(form.stats||{}).map(([key,value])=>`${escapeHTML(names[key]||label(key))} ${escapeHTML(formatValue(key,value))}`).join(' · ')
    }</p></section>`).join('');
    $('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('beforeend',summons);
  }
  if(liveEffects)$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',`<section class="live-status-section"><h3>Active Effects</h3><div class="live-status-list">${liveEffects}</div></section>`);
  if(def.ascension?.active)$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',`<section class="live-status-section" data-ascended><h3>Partner Bonus Active</h3><p>${def.ascension.partners.map(id=>escapeHTML(state.catalog.byId.get(id)?.name||id)).join(' · ')} in this deck.<br>Mana: ${def.ascension.baseMana} → ${def.stats.mana}. The bonus remains active for the match.</p></section>`);
  else if(raw.ascension?.partnerIds)$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',`<section class="live-status-section" data-partner-ready><h3>Partner Bonus Available</h3><p>Add ${raw.ascension.partnerIds.map(id=>escapeHTML(state.catalog.byId.get(id)?.name||id)).join(' or ')} to the same deck.</p></section>`);
  if(unit){
    const notes=[];
    const vulnerability=(unit.statuses||[]).find(s=>s.kind==='absoluteWeakness'&&s.until>state.engine.time)||(unit.statuses||[]).find(s=>s.kind==='weakness'&&s.until>state.engine.time);
    if(vulnerability){const absolute=vulnerability.kind==='absoluteWeakness';notes.push(`<section class="live-status-section" data-vulnerability="${vulnerability.kind}"><h3>${absolute?'Absolute Weakness':'Weakness'}</h3><p>Incoming negative Control / Crowd Control lasts ${absolute?'33':'25'}% longer. Burn, Poison, Bleeding, Slow and Frozen last ${absolute?'50':'33'}% longer.${absolute?'<br>Cannot apply status effects. Active and new buff bonuses are 30% weaker; permanent native passive gains remain unchanged.':''}</p></section>`);}
    if(unit.def.rarity==='Emergent')notes.push(`<section class="live-status-section" data-emergent-deployment="${unit.deploymentNumber}"><h3>Deployment ${unit.deploymentNumber}</h3><p>Successful placements are counted separately for each card and player, and reset each match.</p></section>`);
    if(unit.def.id==='xii-josh')notes.push(`<section class="live-status-section" data-josh-flight><h3>${unit.temporaryFlight?'Flying':'Hovering'} · ${unit.deploymentNumber%3===0?'Empowered':'Standard'}</h3><p>Enemy Mana in 2 × 2 tiles: ${unit.memory.joshMana||0}<br>${unit.temporaryFlight?`Landing in ${Math.max(0,unit.temporaryFlight.until-state.engine.time).toFixed(1)}s · `:''}Landing: 24 Damage · 1.5 × 1.5 tiles</p></section>`);
    if(unit.def.id==='dumpsy')notes.push(`<section class="live-status-section" data-dumpsy-items><h3>Orbiting Objects · 3 + ${(unit.memory.dumpLoot||[]).length} / 12</h3><p>Inner weapons: 0.90s · Collected throws: 1.15s<br>Consecutive hits: ${unit.memory.dumpCombo?.count||0} · +5% per same-target hit, uncapped.</p></section>`);
    if(unit.def.id==='blesser')notes.push(`<section class="live-status-section" data-blesser-stage><h3>Blessing Tier ${Math.min(3,unit.deploymentNumber)}</h3><p>${unit.memory.blessed?'Blessing delivered.':unit.memory.blessingChannel?`Channeling: ${Math.max(0,3-unit.memory.blessingChannel.progress).toFixed(1)}s remaining`:'Seeking the highest-Power ally within 12 tiles.'}<br>Stationary: ${Math.max(0,12-(state.engine.time-(unit.memory.preparationBorn??unit.born))).toFixed(1)}s remaining<br>One blessing per deployment · Tier three is the maximum.</p></section>`);
    if(unit.def.id==='mimic')notes.push(`<section class="live-status-section" data-mimic-clones><h3>Mimic Clones</h3><p>At most two per enemy: one shield break and one 20% Health-loss trigger.<br>Clones retain native abilities; Health, Shield and Damage are reduced by 30%.</p></section>`);
    if(unit.def.id==='stella')notes.push(`<section class="live-status-section" data-stella-glider><h3>Glider Bonus · +${Math.round((unit.memory.gliderBonus||0)*100)}% / +50%</h3><p>Landing: 20 Damage in 1.5 × 1.5 tiles. Glider: ${Number((12*(1+(unit.memory.gliderBonus||0))).toFixed(2))} Damage · ${Number((3*(1+(unit.memory.gliderBonus||0))).toFixed(2))} tiles.</p></section>`);
    if(unit.memory.envyWeapon)notes.push(`<section class="live-status-section" data-envy-weapon><h3>Copied Weapon</h3><p>${unit.memory.envyWeapon.attack.count} × ${unit.memory.envyWeapon.attack.damage} Damage · ${unit.memory.envyWeapon.attack.interval}s · ${unit.memory.envyWeapon.attack.delay}s Delay · ${unit.memory.envyWeapon.attack.range/1000} tiles</p></section>`);
    const charge=nativeCharge(unit,state.engine.time);
    if(charge)notes.push(`<section class="live-status-section" data-native-charge="${charge.key}"><h3>${charge.label} · ${charge.caption}</h3><div class="native-charge-track" role="progressbar" aria-label="${charge.segmented?'Next flock bonus':charge.label}" aria-valuemin="0" aria-valuemax="${charge.max}" aria-valuenow="${Math.min(charge.max,charge.value)}" style="--charge-color:${charge.ready?'#ffdc88':charge.color}"><i style="width:${charge.ratio*100}%"></i></div>${charge.segmented?`<p>${Math.floor(charge.total)} total · next flock bonus at ${(Math.floor(charge.total/20)+1)*20}.</p>`:''}</section>`);
    if((unit.def.variantId||unit.def.id).startsWith('mr-and-mrs-ray/'))notes.push(`<section class="live-status-section" data-ray-charge data-ray-fusion="${unit.rayFusion?.mode||0}"><h3>Twin Link</h3><p>${RAY_CHARGE.perSecond} charge per second while partners are within ${RAY_CHARGE.range} tiles. Full charge waits for a visible enemy unit in attack range.${unit.rayFusion?.mode===1?'<br>Fused 360° pulse: 5 damage and 3 healing every 0.25s.':''}${unit.rayDash?'<br>Fused dash: up to a 2 × 5-tile corridor in 3.75s · 75 damage per enemy · stops at arena edges.':''}${unit.sharedVitalsId?'<br>Fused into one body with shared Health; shields remain individual.':''}</p></section>`);

    if(unit.theftState?.used)notes.push(`<section class="live-status-section" data-thief-stolen><h3>${unit.def.rootId==='thief'?'Stolen Ability':'Theft Attempt Used'}</h3><p>${escapeHTML(unit.theftState.donorName)} · One attempt per deployment. The victim loses the stolen passive.</p></section>`);
    if(unit.passiveDisabled)notes.push('<section class="live-status-section" data-passive-stolen><h3>Passive Stolen</h3><p>This card retains its combat stats and attacks, but its native passive is disabled.</p></section>');
    if(unit.parasiteIds?.length)notes.push(`<section class="live-status-section" data-parasite-host><h3>Sushu Inside · ${unit.parasiteIds.length}</h3><p>Each Sushu deals its Damage every second and cannot be targeted inside this host. It vanishes when this host dies.</p></section>`);
    if(unit.def.id==='r-1'){const boost=unit.memory.burstBoost;notes.push(`<section class="live-status-section" data-r1-boost="${boost?.active?'active':boost?.queued?'queued':'none'}"><h3>${boost?.active?'Enhanced Series Active':boost?.queued?'Enhanced Series Ready':'Burst Weapon'}</h3><p>3% chance after a complete series to enhance all three bullets of the next series.<br>+10% Damage · 3× projectile width · 2× Range<br>Progress: ${unit.burstIndex} / 3 · ${boost?.active||boost?.queued?'1.5':'0.5'}-tile projectile width</p></section>`);}
    if(unit.def.id==='laura')notes.push(`<section class="live-status-section" data-laura-charge><h3>Ally Bonuses</h3><p>8 charge each second. Nearby allies gain +25% Damage, Attack Speed and Movement Speed for 30s. Reapplication refreshes the duration.</p></section>`);
    if(unit.def.id==='void-wraith')notes.push(`<section class="live-status-section" data-void-links><h3>Damage Drain · +${(unit.memory.voidBonus||0).toFixed(1)} / 16</h3><p>${Object.keys(unit.memory.voidLinks||{}).length} linked enemies · Each loses 20% Damage.<br>Links break at a distance of 6 tiles.</p></section>`);
    if(unit.def.id==='mixela')notes.push(`<section class="live-status-section" data-mixela-growth><h3>Permanent Health Growth · +${Math.round(unit.memory.mixelaGrowth||0)}</h3><p>Nearby allied and enemy deaths grant 60% of their maximum Health to both current and maximum Health.</p></section>`);
    if(unit.def.id==='rotlings'){
      const souls=(unit.memory.rotlingSouls||[]).filter(until=>until>state.engine.time+1e-7);
      notes.push(`<section class="live-status-section" data-rotlings-bonus="${souls.length}"><h3>Enemy Death Bonus · +${souls.length} Damage</h3><p>Each enemy death grants +1 Damage for its own 20-second duration.${souls.length?`<br>Next stack expires in ${Math.max(0,Math.min(...souls)-state.engine.time).toFixed(1)}s.`:''}<br>Deploys with 3 Rotlings and 3 Mini Rotters.</p></section>`);
    }
    if(unit.def.id==='rotlings/mini-rotters'){
      const mist=unit.def.raw.mechanicStats.deathMist;
      notes.push(`<section class="live-status-section" data-rotter-mist><h3>Death Mist</h3><p>${mist.size} × ${mist.size} tiles · Lasts ${mist.duration}s<br>Enemies inside lose ${mist.blind}% Range and Vision. The effect ends on exit.<br>Deploys with 3 Rotlings and 3 Mini Rotters.</p></section>`);
    }
    if(unit.def.id==='stormblade')notes.push('<section class="live-status-section" data-stormblade-chain><h3>Chain Strike</h3><p>One primary target and up to three additional enemies. Bounces deal 50% Damage within 3 tiles of the primary target.</p></section>');
    if(unit.def.id.split('/')[0]==='reacher')notes.push(`<section class="live-status-section" data-reacher-mode="${unit.memory.combatMode===0?'melee':'ranged'}"><h3>${unit.memory.combatMode===0?'Melee':'Ranged'} Mode</h3><p>Nearby allies: ${unit.memory.nearbyFriends||0} · 3 × 3 tiles<br>Conditional damage reduction: ${Math.max(0,unit.stats.damageminimiser-unit.def.stats.damageminimiser)}%</p></section>`);
    if(unit.def.id.split('/')[0]==='bastra')notes.push(`<section class="live-status-section" data-bastra-allies="${unit.memory.nearbyFriends||0}"><h3>Nearby Allies · ${unit.memory.nearbyFriends||0}</h3><p>3 × 3 tiles · Shield-piercing shots<br>Attack interval: ${state.engine.attackInterval(unit).toFixed(3)}s</p></section>`);
    if(unit.def.id.split('/')[0]==='maapp')notes.push('<section class="live-status-section" data-maapp-pulse><h3>Radial Pulse</h3><p>360° · 5-tile radius · Light weight</p></section>');
    if(unit.def.id.split('/')[0]==='john-reynolds')notes.push(`<section class="live-status-section" data-john-calls="${unit.memory.johnWhinnies||0}"><h3>Horse Call · ${unit.memory.johnWhinnies||0}</h3><p>Health loss toward next call: ${((unit.memory.johnHealthLoss||0)*100).toFixed(2)}% / 8%<br>Critical attacks bypass shields · 180° ground strike<br>Taunt: 1.25 tiles · ${unit.def.ascension?.active||unit.def.id.endsWith('/ascended')?'5s · 30%':'3s · 25%'} damage reduction</p></section>`);
    if(unit.def.id.split('/')[0]==='avara'){const next=state.engine._attackDefinition(unit);notes.push(`<section class="live-status-section" data-avara-step="${unit.sequenceIndex%4+1}"><h3>Next Attack · ${unit.sequenceIndex%4+1} / 4</h3><p>${next.damage} damage · ${next.range/1000} tiles<br>Interval: ${next.interval}s · Delay after every attack: ${next.delay}s</p><p>1: Front 2.5 × 5 area + Slow<br>2: Raspberry + Knockback<br>3: Avocado seed + Stun<br>4: Target 5 × 2.5 area</p></section>`);}
    if(unit.sharedVitalsId)notes.push(`<section class="live-status-section" data-shared-vitals><h3>Shared Reserve</h3><p>${state.engine.units.filter(t=>t.sharedVitalsId===unit.sharedVitalsId).map(t=>escapeHTML(t.def.name)).join(' · ')}</p><p>${state.engine.vitalPools.get(unit.sharedVitalsId)?.healthOnly?'Health is shared during fusion; shields remain individual.':'Health and shield are shared.'} When shared health reaches zero, every linked card falls.</p></section>`);
    if(unit.def.id==='artist'){
      const charge=unit.memory.artistCharge||0,bonus=Math.floor(charge/20);
      notes.push(`<section class="live-status-section" data-artist-charge="${charge}"><h3>Raven Flock</h3><p>On death: ${6+bonus*2} ravens for ${7+bonus} seconds.</p></section>`);
    }
    if(unit.def.id==='magma')notes.push('<section class="live-status-section" data-magma-trail><h3>Flame Trail</h3><p>1.5 tiles wide · Lasts 10 seconds · 3 damage each second. Affects grounded enemies.</p></section>');
    if(unit.def.id==='angels'){
      const stream=state.engine.state.spawnStreams.find(s=>s.id===unit.memory.spawnStreamId),total=unit.memory.spawnTotal||1;
      const emitted=stream?.emitted??total,bonus=unit.memory.angelDeaths||0;
      notes.push(`<section class="live-status-section" data-angel-stream="${emitted}"><h3>Reinforcements · ${emitted} / ${total}</h3><p>${stream?`Next Angel in ${Math.max(0,stream.nextAt-state.engine.time).toFixed(2)}s. Each interval grows by 0.05s.`:'All scheduled Angels have arrived.'}</p><p>Death Rally: +${bonus} damage from fallen allies.</p></section>`);
    }
    if(unit.def.id==='boomix')notes.push(`<section class="live-status-section" data-boomix-flight="${!!unit.memory.returningShotId}"><h3>${unit.memory.returningShotId?'Weapon in Flight':'Weapon Ready'}</h3><p>${unit.memory.returningShotId?(unit.def.starLevel===4?'Flight protection: 40% less incoming damage.':'Flight protection: 20% less incoming damage.'):'The weapon damages one target on each leg.'} Attack interval starts at launch; the weapon must return before another throw.</p></section>`);
    if(unit.def.id==='albert')notes.push(`<section class="live-status-section" data-albert-growth="${unit.memory.albertGrowth||0}"><h3>Target Bonus · +${unit.memory.albertGrowth||0} / +3</h3><p>Damage: ${Number(state.engine.statValue(unit,'damage').toFixed(3))} · Base: ${unit.def.stats.damage}</p></section>`);
    if(unit.def.id==='chicken')notes.push('<section class="live-status-section" data-chicken-detonation><h3>Explosion Parameters</h3><p>100 damage · 2 × 2 tiles<br>80%: 500 damage · 3.5 × 3.5 tiles</p></section>');
    if(unit.def.id==='corsair-crew'){
      const crew=state.engine.units.filter(t=>t.alive&&t.side===unit.side&&t.groupId===unit.groupId&&['corsair-crew','corsair-crew/pirate-girls'].includes(t.def.id));
      const chance=Math.min(100,Math.max(0,5+state.engine.statValue(unit,'dodge')+state.engine.statValue(unit,'criticalChance')));
      notes.push(`<section class="live-status-section" data-corsair-crew="${crew.length}"><h3>Crew · ${crew.length} / 3</h3><p>Projectile Reflection: ${Number(chance.toFixed(2))}%<br>Reflected shots: ${unit.memory.reflectedShots||0}</p></section>`);
    }
    if(unit.def.id==='corsair-crew/pirate-girls')notes.push(`<section class="live-status-section" data-pirate-distance><h3>Distance Bonus · +${Number(((unit.memory.distanceBonus||0)*100).toFixed(2))}%</h3><p>0 tiles: +0% · 2.75 tiles: +75%</p></section>`);
    if(unit.def.id==='whisper')notes.push(`<section class="live-status-section" data-whisper-bonus="${unit.whisperState?.bonusSeconds||0}"><h3>Critical Conversion · +${unit.whisperState?.bonusSeconds||0}s</h3><p>Base control: 14s · Critical damage: Disabled</p></section>`);
    if(unit.def.id==='sunrise')notes.push(`<section class="live-status-section" data-sunrise-growth="${unit.memory.sunriseGrowth||0}"><h3>Movement Growth · +${unit.memory.sunriseGrowth||0} / +210 Health</h3><p>Moving: +1 current and Max Health every 0.6s. Time spent standing still does not count.</p></section>`);
    if(unit.def.id==='wong')notes.push(`<section class="live-status-section" data-wong-burst="${unit.attackMode?.remaining??0}"><h3>${unit.attackMode?'Firearm Burst':unit.wongBurstUsed?'Melee · Burst Used':'Melee · Burst Ready'}</h3><p>Firearm: ${unit.memory.wongShots||0} / 8 shots · 8 damage · 0.4s interval<br>One burst per deployment. Returns to melee after the final shot.</p></section>`);
    if(unit.possessedBy){
      const controller=state.engine.units.find(u=>u.id===unit.possessedBy),control=controller?.whisperState;
      if(control)notes.push(`<section class="live-status-section" data-whisper-control><h3>Whisper Control · ${Math.max(0,control.until-state.engine.time).toFixed(1)}s</h3><p>Critical conversion: +${control.bonusSeconds}s${control.penalized?' · Duration penalty: 25%':''}</p><p>Locked control · Restores the previous owner at the current health and shield.</p></section>`);
    }
    if(unit.def.id==='tornado'){
      const captives=state.engine.captivesOf(unit);
      const damage=state.engine.statValue(unit,'damage');
      notes.push(`<section class="live-status-section" data-tornado-captives="${captives.length}"><h3>Vortex · ${captives.length} / 1</h3><p>${captives.length?captives.map(t=>escapeHTML(t.def.name)).join(', '):'No target held.'}</p><p>Center: ${damage} damage · Surrounding: ${damage/2} damage<br>Radius: 1.2 tiles · Burst: ${unit.burstIndex} / 10<br>Interval: 0.25s · Delay: 1.25s · Knockback: 3.5 tiles</p></section>`);
    }
    if(unit.def.id==='tphoenix/fire-egg')notes.push(`<section class="live-status-section" data-phoenix-egg><h3>Hatching · ${Math.max(0,(unit.memory.rebirth?.hatchAt??unit.born+10)-state.engine.time).toFixed(1)}s</h3><p>Tphoenix restoration: 25% Max Health</p></section>`);
    if(unit.def.id==='tphoenix'&&unit.memory.rebirth)notes.push(`<section class="live-status-section" data-phoenix-cycles="${unit.memory.rebirth.cycles}"><h3>Rebirth Cycle · ${unit.memory.rebirth.cycles} / 1</h3><p>Restoration: 25% Max Health · Rebirth used</p></section>`);
    if(unit.def.id==='nortex'){
      const damage=state.engine.statValue(unit,'damage');
      notes.push(`<section class="live-status-section" data-nortex-burst><h3>Progressive Burst</h3><p>${[1,1.4,1.8].map(scale=>Number((damage*scale).toFixed(3))).join(' → ')} damage. Resets after each three-shot series.</p></section>`);
    }
    if(unit.def.id==='nightprowler'){
      const last=Math.max(unit.born,unit.memory.lastDamageDealt??0,unit.memory.lastDamageReceived??0),remaining=Math.max(0,2-(state.engine.time-last));
      const hidden=(unit.statuses||[]).some(s=>s.kind==='invisible'&&s.until>state.engine.time);
      notes.push(`<section class="live-status-section" data-nightprowler-stealth><h3>${hidden?'Invisibility Active':'Stealth Recovery'}</h3><p>${hidden?'The next successful attack applies 10% Misfortune for 8 seconds.':`${remaining.toFixed(1)}s until eligible for invisibility. Dealing or taking damage restarts the timer.`}</p></section>`);
    }
    if(unit.def.id==='fallen-angel'){
      const target=state.engine.units.find(t=>t.id===unit.memory.fallenTargetId&&t.alive&&state.engine.canSee(unit,t));
      const stacks=unit.memory.fallenStacks||0;
      notes.push(`<section class="live-status-section" data-fallen-stacks="${stacks}"><h3>Marked Target · ${target?escapeHTML(target.def.name):'None'}</h3><p>Attack Speed +${stacks}% · ${stacks} / 80 stacks. Resets when the target changes.</p></section>`);
    }
    if(unit.healthless)notes.push('<section class="live-status-section" data-healthless><h3>Timed Form</h3><p>No health. Flying and untargetable. Reveals a 4-tile radius; the violet bar shows remaining lifetime.</p></section>');
    if(unit.memory.format&&!unit.memory.format.transformed)notes.push(`<section class="live-status-section" data-format-channel><h3>Transformation</h3><p>${unit.memory.format.targetId?`${Math.max(0,unit.memory.format.remaining).toFixed(1)}s remaining`:'Waiting for a visible enemy ahead.'}</p><p>Chooses by Codex Power. Cannot deal damage before transforming.</p></section>`);
    if(notes.length)$('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',notes.join(''));
  }
  if(unit&&def.id==='gloop'){
    const captives=state.engine.captivesOf(unit);
    $('inspector-content').querySelector('.inspector-body').insertAdjacentHTML('afterbegin',`<section class="live-status-section" data-engulfed-count="${captives.length}"><h3>Engulfed Cards · ${captives.length}</h3><p>${captives.length?captives.map(t=>escapeHTML(t.def.name)).join(', '):'No cards held.'}</p><p>Survivors are released when Gloop falls.</p></section>`);
  }
  setPause('inspector',true);
}
function closeInspector() {
  $('inspector').close();
  state.inspectorDefinition=null;
  setPause('inspector',false);
}
function setPause(reason,on) {
  if(on){cameraKeys.clear();cancelDrag();}
  if(on)state.pauseReasons.add(reason);else state.pauseReasons.delete(reason);
  if(!state.engine)return;
  state.engine.setPaused(state.pauseReasons.size>0);
  const manual=state.pauseReasons.has('manual')||state.pauseReasons.has('visibility');
  $('pause-overlay').hidden=!manual||state.engine.state.phase==='ended';
  $('pause-message').textContent=state.pauseReasons.has('visibility')?'The battle paused while this page was hidden. Resume when you are ready.':'The arena is paused. Neither side can act.';
  $('pause-button').textContent=manual?'Resume':'Pause';
}
function resumeMatch() {setPause('manual',false);setPause('visibility',false);}
function togglePause() {
  if(playback){
    if(playback.finished){setPause('playback',false);seekReplay(0);return;}
    if(state.pauseReasons.has('visibility'))resumeMatch();
    else setPause('playback',!state.pauseReasons.has('playback'));
    replayHUD();
    return;
  }
  if(!state.engine||state.engine.state.phase==='ended')return;
  if(state.pauseReasons.has('manual')||state.pauseReasons.has('visibility'))resumeMatch();else setPause('manual',true);
}
function previewArena(id='verdant') {
  if(state.engine||!state.renderer)return;
  const map=ARENAS[id]||MAP,index=Object.keys(ARENAS).indexOf(map.id);
  state.renderer.setMap(map);state.renderer.setBattleView(false);
  $('preview-arena-number').textContent=`ARENA ${String(index+1).padStart(2,'0')}`;
  $('preview-arena-name').textContent=map.name;
  $('preview-arena-theme').textContent=map.id==='waterfall'?'THE ENCHANTED CASCADE':map.id==='lava'?'THE VOLCANIC FRONTIER':map.id==='swamp'?'THE HOLLOW MARSH':map.id==='prison'?'THE SHIFTING CELLBLOCKS':'THE MANA FRONTIER';
  $('arena-stage').dataset.preview=map.id;
  $('preview-objective-legend').innerHTML='<i class="legend-dot neutral"></i> '+(map.id==='lava'?'MANA ORB':map.id==='prison'?'WELLS &amp; ORB':'MANA WELLS');
  document.querySelectorAll('[data-preview-arena]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.previewArena===map.id)));
  state.renderer.resize();
}
function startMatch(options={}) {
  if(!canStart()){toast('Complete your 8-card deck and a valid spell loadout first.',true);return false;}
  clearTimeout(state.toastTimer);
  $('toast').hidden=true;
  try {
    if($('inspector').open)closeInspector();
    state.pauseReasons.clear();
    playback=null;
    state.engine=recordMatch({cards:state.catalog.cards,spells:state.catalog.spells,deck:[...state.deck],spellDeck:[...state.spellDeck],formChoices:{...state.formChoices},seed:state.seed++,bot:true,absoluteEffects:$('absolute-effects').checked,botStyle:$('bot-style').value,arenaId:options.arenaId||new URLSearchParams(location.search).get('arena')||'random'});
    beginBattle();
    return true;
  } catch (error) {toast(`Unable to start this deck: ${error.message}`,true);return false;}
}
// The last completed battle stays available until this page is closed.
let lastBattle=null,playback=null;
function stamp(time){
  const seconds=Math.floor(time+1e-7);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
const teamName=side=>side===0?'Azure':'Crimson';
const teamTag=side=>`<strong class="${side===0?'azure':'crimson'}">${teamName(side)}</strong>`;

function showReport(){
  if(!lastBattle)return;
  const {mana,stats,mvp,totals,actions,moments,duration}=lastBattle;
  const scale=Math.max(20,...mana.flatMap(sample=>sample.values).map(Math.ceil));
  const graph=totals.map((_,side)=>{
    const points=mana.map(m=>[1000*m.time/Math.max(.01,duration),100-100*m.values[side]/scale].join(',')).join(' ');
    return `<polyline fill="none" stroke="${side?'#ffa1a8':'#89d9ff'}" stroke-width="2" vector-effect="non-scaling-stroke" points="${points}"/>`;
  }).join('');
  const timeline=items=>`<ol class="report-scroll">${items.map(item=>`<li><button class="jump-replay" data-jump="${item.time}" title="Watch from this moment">${stamp(item.time)}</button>${item.content}</li>`).join('')}</ol>`;
  $('report-content').innerHTML=`
    <p>${stamp(duration)} · ${lastBattle.winner==='draw'?'Draw':teamName(lastBattle.winner)+' won'} · ${lastBattle.hp.map(n=>Math.ceil(n)).join(' – ')} HP</p>
    <h3>${mvp?'MVP · '+escapeHTML(mvp.name)+' · '+teamName(mvp.side):'Card performance'}</h3>
    <div class="report-scroll"><table><thead><tr><th>Card / form</th><th>Plays</th><th>Damage</th><th>Citadel</th><th>Healing</th><th>Kills</th><th>Score</th></tr></thead>
    <tbody>${stats.map(r=>`<tr><td>${teamTag(r.side)} · ${escapeHTML(r.name)}</td>${[r.plays,r.damage,r.castle,r.healing,r.kills,r.score].map(n=>'<td>'+Math.round(n)+'</td>').join('')}</tr>`).join('')}</tbody></table></div>
    <p>Score counts damage and direct healing, double credit for citadel damage and 25 points per unit kill.</p>
    <h3>Mana history · 0–${scale}</h3>
    <p>${totals.map((t,i)=>teamTag(i)+' · '+t.spent+' mana spent · '+t.plays+' plays').join(' &nbsp; ')}</p>
    <svg role="img" aria-label="Available mana for both teams by second" viewBox="0 0 1000 100" preserveAspectRatio="none">${graph}</svg>
    <div class="replay-row">0:00 — ${stamp(duration)}</div>
    <h3>Turning points</h3>
    ${timeline(moments.map(m=>({time:m.time,content:escapeHTML(m.text)})))}
    <h3>Deployments &amp; spells</h3>
    ${timeline(actions.map(a=>({time:a.tick*RULES.fixedStep,content:teamTag(a.side)+' · '+(a.kind==='cast'?'Cast ':'')+escapeHTML(a.name)})))}`;
  setPause('report',true);
  $('report-dialog').showModal();
  $('report-dialog').scrollTop=0;
}

function replayHUD(){
  const e=playback.engine;
  $('replay-toggle').textContent=playback.finished?'Replay':e.state.paused?'Play':'Pause';
  $('replay-time').textContent=(playback.seeking?'Seeking · ':'')+stamp(e.time)+' / '+stamp(lastBattle.duration);
  $('replay-mana').innerHTML=e.teams.map((t,i)=>teamTag(i)+' '+t.mana.toFixed(1)).join(' · ')+' mana';
  if(!scrubbing){
    $('replay-seek').value=e.time;
    $('replay-seek').setAttribute('aria-valuetext',stamp(e.time));
  }
  const action=lastBattle.actions.findLast(a=>a.tick<=playback.position);
  if(action===playback.lastAction)return;
  playback.lastAction=action;
  if(action)stageMessage(stamp(action.tick*RULES.fixedStep)+' · '+teamName(action.side)+(action.kind==='cast'?' cast ':' deployed ')+action.name);
  else stageMessage('Replay · Drag to explore the entire battlefield.');
}

let scrubbing=false;
function watchReplay(){
  if(!lastBattle)return;
  playback=new Playback(lastBattle);
  state.engine=playback.engine;
  state.pauseReasons.clear();
  scrubbing=false;
  $('replay-speed').value='1';
  $('replay-seek').max=lastBattle.duration;
  beginBattle();
}

function seekReplay(seconds){
  playback.seek(seconds);
  playback.lastAction=null;
  state.engine=playback.engine;
  state.engine.setPaused(state.pauseReasons.size>0);
  state.renderer.shotTimes.clear();
  state.lastHUD=-1;
  updateHUD(true);
}
$('replay-seek').addEventListener('input',event=>{
  scrubbing=true;
  $('replay-time').textContent=stamp(+event.target.value)+' / '+stamp(lastBattle.duration);
});
$('replay-seek').addEventListener('change',event=>{
  scrubbing=false;
  seekReplay(+event.target.value);
});
$('replay-speed').addEventListener('change',event=>{playback.speed=Number(event.target.value);});
$('replay-toggle').addEventListener('click',togglePause);
$('replay-exit').addEventListener('click',returnToLobby);
for(const id of ['match-report','replay-report'])$(id).addEventListener('click',showReport);
$('report-dialog').addEventListener('close',()=>setPause('report',false));
$('report-content').addEventListener('click',event=>{
  const jump=event.target.closest('[data-jump]');
  if(!jump)return;
  $('report-dialog').close();
  if(!playback)watchReplay();
  setPause('playback',false);
  seekReplay(Math.max(0,Number(jump.dataset.jump)-2));
  $('arena-canvas').focus({preventScroll:true});
});
for(const id of ['watch-replay','last-replay'])$(id).addEventListener('click',watchReplay);

function updateCharmLabel(){
  const data=Charms.read(),item=Charms.items.find(i=>i.id===data.battle);
  $('arena-charms').textContent=data.trophies+' trophies · '+(item
    ? item.rarity+' '+(item.type==='gain'?'+'+item.percent+'% gain':'−'+item.percent+'% loss')+' · '+data.stock[item.id]+' left'
    : 'Equip charms ›');
}
updateCharmLabel();
window.addEventListener('pageshow',updateCharmLabel);
window.addEventListener('storage',updateCharmLabel);
function beginBattle(){
    if(!playback)state.battleCharm=Charms.read().battle;
    document.body.toggleAttribute('data-replay',!!playback);
    $('replay-console').hidden=!playback;
    $('bot-label').textContent=BOT_STYLES[state.engine.botState.style].name.toUpperCase()+' · BOT';
    state.renderer.setMap(state.engine.map);
    state.renderer.shotTimes.clear();
    state.selection=null;state.pointer=null;state.drag=null;state.selectedUnitId=null;state.resultShown=false;state.handSignature='';state.spellSignature='';state.lastHUD=0;
    document.body.dataset.mode='battle';
    document.querySelectorAll('.battle-only').forEach(el=>{el.hidden=false;});
    $('pause-overlay').hidden=true;$('result-overlay').hidden=true;
    $('stage-message').textContent=playback?'Replay · Drag to explore the entire battlefield.':'Choose a road or courtyard within 7.5 tiles of your citadel.';
    $('stage-message').classList.remove('warning');
    cameraKeys.clear();cancelDrag();
    state.renderer.setBattleView(true);
    state.renderer.resize();
    updateCameraControls();
    updateHUD(true);
    window.scrollTo({top:0,behavior:'instant'});
    $('arena-canvas').focus({preventScroll:true});
}
function returnToLobby() {
  playback=null;
  document.body.removeAttribute('data-replay');
  $('replay-console').hidden=true;
  cameraKeys.clear();cancelDrag();
  if(state.engine)state.engine.setPaused(true);
  state.engine=null;state.selection=null;state.pointer=null;state.pauseReasons.clear();state.selectedUnitId=null;state.drag=null;
  document.body.dataset.mode='lobby';
  document.querySelectorAll('.battle-only').forEach(el=>{el.hidden=true;});
  $('pause-overlay').hidden=true;$('result-overlay').hidden=true;
  if($('inspector').open)closeInspector();
  previewArena('verdant');
  window.scrollTo({top:0,behavior:'instant'});
}
function selectedDefinition() {
  if(!state.engine||!state.selection)return null;
  const team=state.engine.state.teams[0];
  return state.selection.kind==='spell'?state.catalog.spellById.get(team.spellIds[team.spellIndex]):state.engine.cardFor(0,team.hand[state.selection.handIndex]);
}
function selectHand(index) {
  if(playback)return;
  if(!state.engine||state.engine.state.phase==='ended'||state.engine.state.paused)return;
  if(!state.engine.state.teams[0].hand[index])return;
  state.selection={kind:'card',handIndex:index};
  state.pointer=null;
  const def=selectedDefinition();
  stageMessage(`Place ${def.name} on a road or courtyard within 7.5 tiles of your citadel. ${def.stats.mana} mana.`);
  state.handSignature='';updateHUD(true);
}
function selectSpell() {
  if(playback)return;
  if(!state.engine||state.engine.state.phase==='ended'||state.engine.state.paused)return;
  state.selection={kind:'spell'};state.pointer=null;
  const def=selectedDefinition();
  if(!def){state.selection=null;return;}
  stageMessage(`${def.name} · Choose ${def.kind==='building'||def.spellkind==='building'?'a road or courtyard within your citadel’s 7.5-tile range':'a target area'}. ${def.energy} energy.`);
  state.spellSignature='';updateHUD(true);
}
function clearSelection() {
  cancelDrag();state.selection=null;
  stageMessage('Select a card, then place it in the highlighted deployment area.');
  state.handSignature='';state.spellSignature='';updateHUD(true);
}
function stageMessage(message,warning=false) { $('stage-message').textContent=message;$('stage-message').classList.toggle('warning',warning); }
function updateCameraControls() {
  const zoom=state.renderer?.camera.zoom||1;
  $('camera-zoom').textContent=`${Math.round(zoom*100)}%`;
  $('camera-zoom-in').disabled=zoom>=CAMERA.maxZoom-1e-6;
  $('camera-zoom-out').disabled=zoom<=CAMERA.minZoom+1e-6;
}
function homeCamera() {
  if(!state.engine)return;
  cancelDrag();state.renderer.home();updateCameraControls();
  $('arena-canvas').focus({preventScroll:true});
}
function zoomCamera(direction,anchor) {
  if(!state.engine)return;
  state.pointer=null;state.renderer.zoomStep(direction,anchor);updateCameraControls();
}
function cancelDrag() {
  const drag=state.drag;state.drag=null;state.pointer=null;
  $('arena-canvas').classList.remove('is-panning');
  try {if(drag?.captureTarget?.hasPointerCapture(drag.pointerId))drag.captureTarget.releasePointerCapture(drag.pointerId);}catch {/* A removed hand button may have already released capture. */}
}
function focusMinimap(event) {
  state.renderer.focusAt(state.renderer.minimapWorldAt($('arena-minimap'),event.clientX,event.clientY));
  state.pointer=null;
}
function isValidPlacement(point) {
  if(!state.engine||!state.selection||!point)return false;
  const def=selectedDefinition(),team=state.engine.state.teams[0];
  if(!def)return false;
  if(state.selection.kind==='card')return state.engine.deploymentPlan(0,state.selection.handIndex,point,{preview:true}).ok;
  const visibleBuildings=state.engine.state.units.filter(u=>u.alive&&u.isBuilding&&isEntityVisible(state.engine.state,0,u));
  if(team.energy+1e-6<def.energy)return false;
  if(def.kind==='building'||def.spellkind==='building')return state.engine.isDeployable(point,0,visibleBuildings);
  return point.x>=0&&point.x<=state.engine.map.width&&point.y>=0&&point.y<=state.engine.map.height;
}
function commitPlacement(point) {
  if(playback)return;
  if(!state.engine||state.engine.state.paused||state.engine.state.phase==='ended')return;
  if(!state.selection){inspectAt(point);return;}
  const def=selectedDefinition();
  const result=state.selection.kind==='spell'?state.engine.cast(0,point):state.engine.deploy(0,state.selection.handIndex,point);
  if(result?.ok){const wasSpell=state.selection.kind==='spell';clearSelection();stageMessage(`${def.name} ${def.kind==='building'||def.spellkind==='building'?'placed':wasSpell?'cast':'deployed'}.`);updateHUD(true);}
  else {const message=result?.error||'Choose an open path on your side of the arena.';stageMessage(message,true);toast(message,true);}
}
function inspectAt(point) {
  const battle=state.engine.state;
  if(battle.phase!=='ended'&&!isPointVisible(battle,0,point))return;
  const candidates=[...battle.units,...battle.castles].filter(u=>u.alive!==false&&!u.possessingId&&!u.parasitizingId&&!u.fusedInto&&u.hp>0&&(battle.phase==='ended'||isEntityVisible(battle,0,u)));
  const unit=candidates.map(u=>({u,d:distance(u,point)})).filter(x=>x.d<Math.max(.65,(x.u.radius||0)+.25)).sort((a,b)=>a.d-b.d)[0]?.u;
  if(!unit)return;
  if(unit.def){openInspector(unit.def,unit.isBuilding?'spell':'card',unit);return;}
  if(unit.isCastle){
    const range=RULES.castleRange*1000;
    const def={id:`castle-${unit.side}`,name:unit.side===0?'Azure Citadel':'Crimson Citadel',ready:true,type:['Citadel'],rarity:'mundane',stats:unit.stats||{},raw:{class:'Citadel',subclass:'Defender',stats:{health:RULES.castleHealth,shield:0,damage:RULES.castleDamage,attackSpeed:`${RULES.castleInterval.toFixed(2)}s`,sps:RULES.castleDamage/RULES.castleInterval,mana:'—',number:1},additionalStats:{range,speed:0,vision:range},combatStats:{attackType:'ranged',attackDistance:range,attackWidth:500,targets:'both',movementType:'ground',multiTarget:false,weight:'very-heavy'},trait:'',story:'The heart of your command. Its destruction ends the battle.'}};
    openInspector(def,'card',unit);
  }
}
function updateHUD(force=false) {
  if(!state.engine)return;
  const s=state.engine.state,team=s.teams[0];
  if(!playback&&s.phase==='ended'&&!state.resultShown)force=true;
  if(!force&&s.time-state.lastHUD<.09&&!(playback?.finished&&state.lastHUD!==s.time))return;
  state.lastHUD=s.time;
  const mana=Math.max(0,team.mana),energy=Math.max(0,team.energy);
  $('mana-value').innerHTML=`${Math.floor(mana)}<span>/${state.engine.manaCap(0)}</span>`;
  $('mana-fill').style.width=`${Math.min(100,mana/state.engine.manaCap(0)*100)}%`;
  $('energy-value').textContent=energy.toFixed(2);
  const owned=(s.nodes||[]).filter(n=>n.owner===0).length;
  $('mana-bonus').textContent=`+${(team.managerBonus||0)+owned*2+(s.arena.orb?.bonusUntil[0]>s.time?2:0)}%`;
  $('match-seed').textContent=state.engine.map.name.toUpperCase();
  const arena=s.arena,left=Math.max(0,Math.ceil((arena.nextPhaseAt||0)-s.time-1e-7));
  const condition=$('arena-condition');
  const hasMoonBlade=s.teams[0].deck.includes('blade-of-the-crimson-moon'),night=hasMoonBlade&&isArenaNight(s.time);
  condition.hidden=arena.id==='verdant'&&!hasMoonBlade;
  condition.dataset.active=String(arena.surge||arena.lavaActive||arena.gatePhase===1||night);
  const terrain=arena.id==='waterfall'?`WATER · ${arena.surge?'33':'15'}% MOVEMENT SLOW · ${arena.surge?'SURGE ENDS':'SURGE IN'} ${left}s`:arena.id==='lava'?`LAVA ${arena.lavaActive?'ACTIVE · ENDS':'IN'} ${left}s · GROUND CARDS ONLY`:arena.id==='swamp'?'HOLLOW PORTALS · TOUCH A STUMP TO TRAVEL':arena.id==='prison'?`CENTER ${arena.gatePhase===1?'SEALED':'OPEN'} · GATES SWITCH IN ${left}s`:'';
  condition.textContent=[terrain,hasMoonBlade?(night?'NIGHT · CRIMSON MOON':'DAY · CRIMSON MOON'):''].filter(Boolean).join(' · ');
  condition.title=state.engine.map.description;
  const remaining=Math.max(0,Math.ceil(s.remaining||0));
  $('match-clock').textContent=`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  $('match-phase').textContent=s.phase==='overtime'?'OVERTIME · 2× MANA':s.phase==='ended'?'BATTLE COMPLETE':'REGULATION';
  $('match-phase').parentElement.classList.toggle('overtime',s.phase==='overtime');
  for(const [side,prefix] of [[0,'player'],[1,'enemy']]){
    const castle=s.castles.find(c=>c.side===side)||s.castles[side];
    const visible=!!playback||side===0||s.phase==='ended'||!!castle&&isEntityVisible(s,0,castle);
    const element=$(`${prefix}-castle-hp`);
    element.textContent=visible?Math.ceil(Math.max(0,castle?.hp||0)).toLocaleString('en-US'):'?';
    element.setAttribute('aria-label',visible?`${prefix==='player'?'Your':'Enemy'} citadel: ${Math.ceil(Math.max(0,castle?.hp||0))} health`:'Enemy citadel health is hidden in the fog');
    element.closest('.citadel-status').dataset.visible=String(visible);
    $(`${prefix}-castle-bar`).style.width=visible?`${Math.max(0,(castle?.hp||0)/1000*100)}%`:'0%';
  }
  $('node-hud').innerHTML=(s.nodes||MAP.nodes).map(n=>{
    const visible=!!playback||s.phase==='ended'||isPointVisible(s,0,n);
    const owner=visible?(n.owner===0?'0':n.owner===1?'1':'neutral'):'unknown';
    return `<span class="node-indicator ${visible?(n.owner===0?'azure':n.owner===1?'crimson':''):'unknown'}" data-owner="${owner}" aria-label="${escapeHTML(n.name||n.id)}: ${visible?(n.owner===0?'Azure Core':n.owner===1?'Crimson Crown':'Neutral'):'Unseen'}"><i></i><span>${escapeHTML((n.name||n.id).toUpperCase())}</span><b style="width:${visible?Math.max(0,Math.min(100,(n.progress||0)/5*100)):0}%"></b></span>`;
  }).join('');
  if(arena.orb){
    const orb=arena.orb,remaining=Math.max(0,Math.ceil((orb.respawnAt||0)-s.time-1e-7)),visible=!!playback||s.phase==='ended'||orb.pickedBy===0||isPointVisible(s,0,orb);
    $('node-hud').innerHTML+=`<span class="node-indicator orb-indicator"><i></i><span>${orb.gateSuppressed?'ORB SEALED':!visible?'MANA ORB · UNSEEN':orb.available?'MANA ORB · +5 MANA':`ORB RETURNS IN ${remaining}s`}</span></span>`;
    $('node-hud').setAttribute('aria-label','Mana objectives');
  }else $('node-hud').setAttribute('aria-label','Mana well ownership');
  if(playback){replayHUD();return;}
  const handKey=JSON.stringify([team.hand,team.hand.map(id=>mana>=(state.engine.cardFor(0,id)?.stats.mana||0)),state.selection]);
  if(force||handKey!==state.handSignature){
    state.handSignature=handKey;
    $('hand-cards').innerHTML=team.hand.map((id,i)=>{
      const def=state.engine.cardFor(0,id);if(!def)return '';
      return `<button type="button" class="hand-card ${portraitFrame(def)} ${mana<def.stats.mana?'unaffordable':''} ${state.selection?.kind==='card'&&state.selection.handIndex===i?'selected':''}" data-hand-index="${i}" aria-label="${escapeHTML(def.name)}, ${def.stats.mana} mana, key ${i+1}" aria-pressed="${state.selection?.kind==='card'&&state.selection.handIndex===i}">${imageMarkup(def,'','hand-placeholder',false)}<span class="hand-cost">${def.stats.mana}</span><span class="hand-key">${i+1}</span><span class="hand-name">${escapeHTML(def.name)}${def.ethereal?`<small>FORM ${def.ethereal.formNumber}</small>`:def.rarity==='Emergent'?`<small>DEPLOY ${(team.cardDeployments[id]||0)+1}</small>`:''}</span></button>`;
    }).join('');
    const next=state.engine.cardFor(0,team.queue?.[0]);
    $('next-card').innerHTML=next?`<span class="micro-label">UP NEXT</span><div class="next-card-art ${portraitFrame(next)}">${imageMarkup(next,'','hand-placeholder',false)}</div><span>${escapeHTML(next.name)}</span>`:'';
  }
  const spellId=team.spellIds[team.spellIndex],spell=state.catalog.spellById.get(spellId),spellKey=JSON.stringify([spellId,energy>=(spell?.energy||0),state.selection?.kind]);
  if(force||spellKey!==state.spellSignature){
    state.spellSignature=spellKey;
    const next=state.catalog.spellById.get(team.spellIds[(team.spellIndex+1)%team.spellIds.length]);
    $('spell-command').innerHTML=spell?`<span class="micro-label">ACTIVE SPELL <kbd>Q</kbd></span><button type="button" id="active-spell" class="spell-button ${energy<spell.energy?'unaffordable':''} ${state.selection?.kind==='spell'?'selected':''}" aria-pressed="${state.selection?.kind==='spell'}" aria-label="${escapeHTML(spell.name)}, ${spell.energy} energy"><strong>${escapeHTML(spell.name)}</strong><span>${spell.energy} ENERGY · ${spell.charge} CHARGE</span></button><span>${team.spellIds.length>1?`NEXT: ${escapeHTML(next?.name||'')}`:'CAST TO REUSE'}</span>`:'';
  }
  if(!playback&&s.phase==='ended'&&!state.resultShown)showResult();
}
function showResult() {
  lastBattle=state.engine.recorder.finish();
  $('last-replay').hidden=false;
  state.resultShown=true;state.selection=null;state.drag=null;state.pointer=null;
  const s=state.engine.state,winner=s.winner;
  const result=winner===0?'victory':winner===1?'defeat':'draw';
  $('result-overlay').dataset.result=result;
  $('result-title').textContent=result==='victory'?'The crown is yours.':result==='defeat'?'A citadel has fallen.':'Neither crown yields.';
  $('result-eyebrow').textContent=result==='victory'?'AZURE CORE VICTORY':result==='defeat'?'CRIMSON CROWN VICTORY':'DRAW';
  const reward=Charms.battle(winner,state.battleCharm);
  updateCharmLabel();
  $('result-summary').textContent=[
    (reward.delta>0?'+':'')+reward.delta+' trophies ('+reward.total+' total)',
    reward.item&&reward.item.rarity+' charm · '+reward.remaining+' uses left',
    reward.drop&&'Earned '+reward.drop.rarity+' '+({gain:'trophy gain',guard:'protection',loot:'chest'})[reward.drop.type]+' charm'
  ].filter(Boolean).join(' · ');
  $('result-player-hp').textContent=Math.ceil(Math.max(0,s.castles.find(c=>c.side===0)?.hp||0));
  $('result-enemy-hp').textContent=Math.ceil(Math.max(0,s.castles.find(c=>c.side===1)?.hp||0));
  $('pause-overlay').hidden=true;$('result-overlay').hidden=false;
  $('play-again').focus({preventScroll:true});
}
function animationFrame(now) {
  const dt=state.lastFrame?Math.min(.1,(now-state.lastFrame)/1000):0;
  state.lastFrame=now;
  if(state.engine){
    if(playback){
      if(!state.engine.state.paused||playback.seeking){
        try{playback.advance(dt,10);}
        catch(error){returnToLobby();toast(error.message,true);}
      }
    }else if(!state.engine.state.paused&&state.engine.state.phase!=='ended')state.engine.step(dt);
    if(!state.engine){state.frame=requestAnimationFrame(animationFrame);return;}
    const battle=state.engine.state;
    if(state.selectedUnitId&&battle.phase!=='ended') {
      const selected=[...battle.units,...battle.castles].find(unit=>unit.id===state.selectedUnitId);
      if(!selected||!isEntityVisible(battle,0,selected)){
        state.selectedUnitId=null;
        if(state.inspectorDefinition?.unit)closeInspector();
      }
    }
    updateHUD();
  }
  if(state.renderer){
    if(state.engine&&!state.resultShown&&cameraKeys.size&&!$('inspector').open&&!$('guide-dialog').open) {
      const dx=Number(cameraKeys.has('arrowright')||cameraKeys.has('d'))-Number(cameraKeys.has('arrowleft')||cameraKeys.has('a'));
      const dy=Number(cameraKeys.has('arrowdown')||cameraKeys.has('s'))-Number(cameraKeys.has('arrowup')||cameraKeys.has('w'));
      const length=Math.hypot(dx,dy)||1;
      state.renderer.panBy(-dx/length*dt*600,-dy/length*dt*600);state.pointer=null;
    }
    const def=selectedDefinition();
    $('arena-canvas').dataset.placing=String(!!state.selection);
    state.renderer.draw(state.engine?.state||null,{spectator:!!playback,placement:state.pointer&&state.selection?{...state.pointer,valid:isValidPlacement(state.pointer)}:null,selectedCard:def,selectedUnitId:state.selectedUnitId,spellSelected:state.selection?.kind==='spell'});
    if(state.engine)state.renderer.drawMinimap($('arena-minimap'),state.engine.state,0,!!playback);
  }
  state.frame=requestAnimationFrame(animationFrame);
}
function inCanvas(x,y) {const r=$('arena-canvas').getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}

document.addEventListener('error',event=>{
  const img=event.target;if(!(img instanceof HTMLImageElement))return;
  img.hidden=true;const fallback=img.nextElementSibling;if(fallback)fallback.hidden=false;
},true);
document.addEventListener('click',event=>{
  const target=event.target.closest('button');if(!target)return;
  if(target.dataset.chooseForm&&!state.engine){
    const id=target.dataset.formRoot,key=target.dataset.chooseForm,root=state.catalog.byId.get(id);
    if(root?.typeVariants.some(form=>form.ready&&form.id===`${id}/${key}`)){state.formChoices[id]=key;updateDeck();openInspector(root);}return;
  }
  if(target.dataset.addCard){toggleCard(target.dataset.addCard);if($('inspector').open&&state.inspectorDefinition){const {def,kind,unit}=state.inspectorDefinition;openInspector(def,kind,unit);}return;}
  if(target.dataset.addSpell){toggleSpell(target.dataset.addSpell);if($('inspector').open&&state.inspectorDefinition){const {def,kind,unit}=state.inspectorDefinition;openInspector(def,kind,unit);}return;}
  if(target.dataset.inspectCard){openInspector(state.catalog.byId.get(target.dataset.inspectCard));return;}
  if(target.dataset.inspectSpell){openInspector(state.catalog.spellById.get(target.dataset.inspectSpell),'spell');return;}
  if(target.dataset.removeCard){state.deck=state.deck.filter(id=>id!==target.dataset.removeCard);updateDeck();return;}
  if(target.dataset.removeSpell){state.spellDeck=state.spellDeck.filter(id=>id!==target.dataset.removeSpell);updateDeck();return;}
  if(target.dataset.moveCard){reorder(state.deck,target.dataset.moveCard,Number(target.dataset.direction));return;}
  if(target.dataset.moveSpell){reorder(state.spellDeck,target.dataset.moveSpell,Number(target.dataset.direction));return;}
  if(target.hasAttribute('data-close-inspector')){closeInspector();return;}
  if(target.hasAttribute('data-hand-index')&&event.detail===0){selectHand(Number(target.dataset.handIndex));return;}
  if(target.id==='active-spell'){selectSpell();return;}
});
$('quick-build').addEventListener('click',quickBuild);
$('clear-deck').addEventListener('click',()=>{state.deck=[];state.spellDeck=[];updateDeck();});
document.querySelectorAll('[data-preview-arena]').forEach(button=>button.addEventListener('click',()=>previewArena(button.dataset.previewArena)));
const botSelect=$('bot-style');
for(const [id,style] of Object.entries(BOT_STYLES))botSelect.add(new Option(style.name,id));
function showBotHint(){
  $('bot-hint').textContent=BOT_STYLES[botSelect.value].hint;
}
botSelect.addEventListener('change',()=>{showBotHint();saveDeck();});
$('star-level').addEventListener('change',event=>{
  if(!state.catalog||state.engine)return;
  const {cards,spells}=state.catalog;
  state.catalog=buildCatalog(cards.map(c=>c.raw),spells.map(s=>s.raw),Number(event.target.value));
  updateDeck();
});
$('start-match').addEventListener('click',startMatch);
$('troop-tab').addEventListener('click',()=>setTab('troops'));
$('spell-tab').addEventListener('click',()=>setTab('spells'));
for(const id of ['card-search','readiness-filter','rarity-filter','class-filter'])$(id).addEventListener(id==='card-search'?'input':'change',renderCatalog);
$('pause-button').addEventListener('click',togglePause);
$('resume-button').addEventListener('click',resumeMatch);
$('restart-button').addEventListener('click',startMatch);
$('camera-home').addEventListener('click',homeCamera);
$('camera-zoom-in').addEventListener('click',()=>zoomCamera(1));
$('camera-zoom-out').addEventListener('click',()=>zoomCamera(-1));
$('play-again').addEventListener('click',startMatch);
for(const id of ['return-lobby','pause-edit-deck','result-edit-deck'])$(id).addEventListener('click',returnToLobby);
$('inspector-close').addEventListener('click',closeInspector);
$('inspector').addEventListener('cancel',event=>{event.preventDefault();closeInspector();});
$('inspector').addEventListener('click',event=>{if(event.target===$('inspector')){const r=$('inspector').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeInspector();}});
$('guide-button').addEventListener('click',()=>{$('guide-dialog').showModal();setPause('guide',true);});
function closeGuide(){$('guide-dialog').close();setPause('guide',false);}
$('guide-close').addEventListener('click',closeGuide);$('guide-done').addEventListener('click',closeGuide);$('guide-dialog').addEventListener('cancel',event=>{event.preventDefault();closeGuide();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.engine&&state.engine.state.phase!=='ended')setPause('visibility',true);});
document.addEventListener('keydown',event=>{
  if($('report-dialog').open||['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)||event.target.isContentEditable||event.ctrlKey||event.metaKey||event.altKey||$('inspector').open||$('guide-dialog').open)return;
  if(!state.engine)return;
  const key=event.key.toLowerCase();
  if(cameraDirections.has(key)){event.preventDefault();cameraKeys.add(key);}
  else if(event.key==='Home'||event.code==='Space'&&['arena-canvas','arena-minimap'].includes(event.target.id)){event.preventDefault();homeCamera();}
  else if(event.key==='+'||event.key==='='){event.preventDefault();zoomCamera(1);}
  else if(event.key==='-'){event.preventDefault();zoomCamera(-1);}
  else if(/^[1-4]$/.test(event.key)){event.preventDefault();selectHand(Number(event.key)-1);}
  else if(event.key.toLowerCase()==='q'){event.preventDefault();selectSpell();}
  else if(event.key==='Escape'){event.preventDefault();state.selection?clearSelection():togglePause();}
  else if(event.key.toLowerCase()==='p'){event.preventDefault();togglePause();}
});
window.addEventListener('keyup',event=>cameraKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>{cameraKeys.clear();cancelDrag();});
document.addEventListener('pointerdown',event=>{
  if(!state.engine||(!playback&&state.engine.state.phase==='ended')||$('report-dialog').open||$('inspector').open||$('guide-dialog').open||state.drag&&state.drag.pointerId!==event.pointerId)return;
  const canvas=$('arena-canvas'),minimap=$('arena-minimap');
  if(event.target===minimap) {
    if(event.button!==0)return;
    event.preventDefault();state.drag={pointerId:event.pointerId,kind:'minimap',captureTarget:minimap};
    minimap.setPointerCapture(event.pointerId);focusMinimap(event);return;
  }
  if(event.target===canvas) {
    if(![0,1,2].includes(event.button))return;
    event.preventDefault();canvas.focus({preventScroll:true});
    state.drag={pointerId:event.pointerId,kind:'map',x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,threshold:event.pointerType==='touch'?12:6,panning:event.button!==0,captureTarget:canvas};
    canvas.setPointerCapture(event.pointerId);state.pointer=state.renderer.worldAt(event.clientX,event.clientY);return;
  }
  if(state.engine.state.paused)return;
  const hand=event.target.closest('[data-hand-index]');
  if(hand){selectHand(Number(hand.dataset.handIndex));state.drag={pointerId:event.pointerId,kind:'hand',captureTarget:hand};try{hand.setPointerCapture(event.pointerId);}catch{}return;}
});
window.addEventListener('pointermove',event=>{
  if(!state.engine)return;
  const drag=state.drag;
  if(drag&&drag.pointerId!==event.pointerId)return;
  if(drag?.kind==='minimap'){focusMinimap(event);return;}
  if(drag?.kind==='map') {
    if(!drag.panning&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>drag.threshold)drag.panning=true;
    if(drag.panning){
      state.renderer.panBy(event.clientX-drag.lastX,event.clientY-drag.lastY);
      drag.lastX=event.clientX;drag.lastY=event.clientY;state.pointer=null;
      $('arena-canvas').classList.add('is-panning');return;
    }
  }
  if(!state.selection||state.engine.state.paused)return;
  if(inCanvas(event.clientX,event.clientY))state.pointer=state.renderer.worldAt(event.clientX,event.clientY);
  else state.pointer=null;
});
window.addEventListener('pointerup',event=>{
  const drag=state.drag;if(!drag||drag.pointerId!==event.pointerId)return;
  const place=drag.kind!=='minimap'&&!drag.panning&&inCanvas(event.clientX,event.clientY);
  cancelDrag();
  if(place)commitPlacement(state.renderer.worldAt(event.clientX,event.clientY));
});
window.addEventListener('pointercancel',event=>{if(state.drag?.pointerId===event.pointerId)cancelDrag();});
$('arena-canvas').addEventListener('lostpointercapture',event=>{if(state.drag?.pointerId===event.pointerId)cancelDrag();});
$('arena-minimap').addEventListener('lostpointercapture',event=>{if(state.drag?.pointerId===event.pointerId)cancelDrag();});
$('arena-canvas').addEventListener('contextmenu',event=>{if(state.engine)event.preventDefault();});
$('arena-canvas').addEventListener('wheel',event=>{
  if(!state.engine||$('inspector').open||$('guide-dialog').open||$('report-dialog').open)return;
  event.preventDefault();cancelDrag();
  const rect=$('arena-canvas').getBoundingClientRect();
  if(event.ctrlKey||event.metaKey)zoomCamera(-Math.sign(event.deltaY),{x:event.clientX-rect.left,y:event.clientY-rect.top});
  else {
    const unit=event.deltaMode===1?16:event.deltaMode===2?rect.height:1;
    state.renderer.panBy(-event.deltaX*unit,-event.deltaY*unit);
  }
},{passive:false});
window.addEventListener('resize',()=>state.renderer?.resize());
window.addEventListener('pagehide',()=>{if(state.engine)setPause('visibility',true);});

async function load() {
  $('loading-state').hidden=false;$('error-state').hidden=true;$('app-content').hidden=true;
  try {
    state.catalog=await loadCatalog();
    $('star-level').value='0';
    if(!state.catalog.cards?.length||!state.catalog.spells?.length)throw new Error('The registry returned no cards or spells. Serve this page over HTTP and try again.');
    $('app-content').hidden=false;$('loading-state').hidden=true;
    state.renderer?.destroy();state.renderer=new ArenaRenderer($('arena-canvas'));
    previewArena(new URLSearchParams(location.search).get('preview')||'verdant');
    $('troop-total').textContent=state.catalog.cards.length;$('spell-total').textContent=state.catalog.spells.length;
    const ready=state.catalog.cards.filter(c=>c.ready).length;
    $('roster-summary').textContent=`${state.catalog.cards.length} Codex units. ${ready} ready for battle. Complete data comes first.`;
    restoreDeck();showBotHint();populateFilters();updateDeck();
    if(!state.frame)state.frame=requestAnimationFrame(animationFrame);
  } catch(error) {
    console.error('Arena registry load failed:',error);
    $('loading-state').hidden=true;$('app-content').hidden=true;$('error-state').hidden=false;
    $('load-error-message').textContent=error.message||'Check your connection and try again.';
  }
}
$('retry-load').addEventListener('click',load);
void loadSeparation();
window.arenaApp={
  get catalog(){return state.catalog;},get engine(){return state.engine;},get renderer(){return state.renderer;},get deck(){return [...state.deck];},get spellDeck(){return [...state.spellDeck];},get formChoices(){return {...state.formChoices};},get selection(){return state.selection;},
  startMatch,returnToLobby,previewArena,quickBuild,selectHand,selectSpell,clearSelection,
};
load();
