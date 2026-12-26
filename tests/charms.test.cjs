const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../js/core/charms.js'),'utf8');
function load(storage=new Map()){
  const context={localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
  vm.runInNewContext(source,context);
  return context.Charms;
}

test('All battle variants change only the appropriate outcome',()=>{
  for(const item of load().items.filter(i=>i.slot==='battle')){
    for(const winner of [0,1,'draw']){
      const c=load();
      c.battle(0,null);
      c.toggle(item.id);
      const result=c.battle(winner,c.read().battle);
      const pct=item.tier===3?(item.type==='gain'?50:100):5*item.uses;
      const expected=winner===0?20+(item.type==='gain'?pct/5:0):
        winner===1?-20+(item.type==='guard'?pct/5:0):0;
      assert.equal(result.delta,expected);
      assert.equal(result.remaining,item.uses-1);
      assert.equal(c.read().battle,item.uses===1?null:item.id);
    }
  }
});
test('Chest bonuses affect only present gold and card pieces and expire',()=>{
  for(const [tier,n] of [2,3,5].entries()){
    const c=load();
    c.toggle('loot-'+tier+'-'+n);
    c.toggle('guard-3-1');
    for(let i=0;i<n;i++){
      const roll={cardPiece:100,rubyPiece:10,...(i?{gold:200}:{})};
      const result=c.chest(roll);
      assert.equal(result.remaining,n-i-1);
      assert.equal(roll.cardPiece,110+5*tier);
      assert.equal(roll.gold,i?220+10*tier:undefined);
      assert.equal(roll.rubyPiece,10);
    }
    assert.equal(c.chest({gold:100}).item,null);
    assert.equal(c.read().battle,'guard-3-1');
  }
});
test('Slots persist, switching preserves uses, trophies have a floor and every third match grants a charm',()=>{
  const store=new Map(),c=load(store);
  c.toggle('gain-1-3');
  c.toggle('loot-0-2');
  const next=load(store);
  assert.equal(next.read().battle,'gain-1-3');
  next.toggle('guard-3-2');
  assert.equal(next.battle(0,'gain-1-3').total,23);
  assert.equal(next.read().battle,'guard-3-2');
  next.toggle('guard-3-2');
  assert.equal(next.battle(1,null).total,3);
  const before=next.read(),result=next.battle(1,null);
  assert.equal(result.total,0);
  assert.equal(next.read().stock[result.drop.id],before.stock[result.drop.id]+result.drop.uses);
});
