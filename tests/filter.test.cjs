const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const path = require('node:path');
const script = fs.readFileSync(process.env.TEST_SCRIPT || path.join(__dirname, '../src/filter.js'),'utf8');
const sample='3707048460028009', uid2='3648373537373535', uid3='2967891234567890';
const wait = (ms=5) => new Promise(resolve=>setTimeout(resolve,ms));
let count = 0, ids = 0;
const video = (uid, title='耳机 国补好价', len='00:37', id='BV1UT' + (++ids), name='我的分享')=>
  `<div class="col_3 col_xs_1_5 col_md_2 col_xl_1_7 mb_x40">
    <div class="bili-video-card"><div class="bili-video-card__wrap">
      <a href="//www.bilibili.com/zh-Hans/video/${id}/"><div class="bili-video-card__stats"><span class="bili-video-card__stats__duration">${len}</span></div></a>
      <div class="bili-video-card__info"><div class="bili-video-card__info--right">
        <a href="//www.bilibili.com/video/${id}/"><h3 class="bili-video-card__info--tit" title="${title}">${title}</h3></a>
        <div class="bili-video-card__info--bottom">${uid?`<a class="bili-video-card__info--owner" href="//space.bilibili.com/zh-Hans/${uid}?spm_id=1234"><span class="bili-video-card__info--author">${name}</span> · 12月14日</a>`:''}</div>
      </div></div>
    </div></div></div>`;
const lv2path='M24.3302 1C24.6689'.padEnd(1512-'23.0608 2.3506Z'.length,'0')+'23.0608 2.3506Z';
const lv2badge=`<svg width="26" height="14" viewBox="0 0 26 14" class="level-icon ml_sm"><path fill="#8BD29B" d="${lv2path}"/></svg>`;
const userCard = (uid, badge=lv2badge) => `<div class="col_6 col_md_4 mb_x60"><div class="b-user-info-card flex_start"><div class="user-content pr_md"><h2><a href="//space.bilibili.com/zh-Hans/${uid}" class="text1 p_relative">示例</a>${badge}</h2></div></div></div>`;
const group = (uid, inner)=>`<div class="user-list search-all-list"><div><div class="b-user-video-card p_relative not_100">
<div class="user-content"><h2><a class="user-name" href="//space.bilibili.com/${uid}">作者</a></h2></div>
<div class="video-list row">${inner}</div></div><div class="i_wrapper p_relative"><a class="watch-more" href="https://space.bilibili.com/zh-Hans/${uid}/video">查看TA的所有稿件</a></div></div></div>`;
async function fixture(s, rules={}, {ext=false, cache={}, response}={}) {
  const dom=new JSDOM(`<!doctype html><meta charset="utf-8"><body><div class="video-list row" id="list">${s}</div></body>`,{
    url:'https://search.bilibili.com/zh-Hans/all?keyword=example',runScripts:'outside-only',pretendToBeVisual:true
  });
  const w=dom.window,d=w.document, calls=[], errors=[];
  const data = {'bqs-rules-1':rules,'bqs-levels-1':cache};
  w.console.error=(...args)=>errors.push(args);
  if(ext)w.chrome={storage:{local:{get:async k=>({[k]:data[k]}), set:async v=>{Object.assign(data,v)}},onChanged:{addListener:()=>{}}}};
  else { w.GM_getValue=k=>data[k]; w.GM_setValue=(k,v)=>{data[k]=v}; w.GM_addValueChangeListener=()=>{}; }
  w.fetch=async (url,options)=>{
    calls.push({url, options});
    assert.equal(options.method,'GET');assert.equal(options.credentials,'include');
    if(!response) throw new Error('No request expected');
    return response(url,options);
  };
  await w.eval(script);
  assert.deepEqual(errors,[]);
  const ui=d.querySelector('#bqs-tools-v1').shadowRoot;
  const get=id=>ui.getElementById(id);
  const hidden=()=>[...d.querySelectorAll('#list > *')].map(e=>e.hasAttribute('data-bqs-hidden'));
  const check=(expect)=>assert.deepEqual(hidden(),expect);
  const done=()=>{w.close();assert.deepEqual(errors,[]);count++};
  return {d,w,ui,get,calls,data,check,done};
}
const success=json=>({ok:true,json:async()=>json});
(async()=>{
  {
    const x=await fixture(group(sample,video(null)+video(null,'非促销','10:00'))+video(sample,'普通视频','10:00')+video(uid3,'正常视频','00:30'));
    assert(x.d.querySelector('.b-user-video-card').hasAttribute('data-bqs-hidden'));
    assert(x.d.querySelector('a.watch-more').parentElement.hasAttribute('data-bqs-hidden'));
    x.check([false,true,false]);assert.equal(x.calls.length,0);
    x.get('open').click(); x.get('peek').click();x.check([false,false,false]);
    assert(!x.d.querySelector('[data-bqs-hidden]'));
    x.get('peek').click(); x.check([false,true,false]);
    x.get('results').querySelector('button').click();await wait();
    x.check([false,false,false]);assert.equal(x.data['bqs-rules-1'].allow[0],sample);x.done();
  }
  {
    const x=await fixture(userCard(sample)+userCard(uid2,'<span class="level-icon" title="Lv1"></span>')+userCard(uid3,'<span class="level-icon" data-level="3"></span>')+
      userCard('500','<span class="level-icon">Lv0</span>')+userCard('502','<span class="level-icon">Lv2</span>')+userCard('503','')+userCard('504','<span>Lv2</span>'), {block:[],mode:'level',source:'page'});
    x.check([true,false,false,false,true,false,false]);await wait(320);
    assert.deepEqual(x.calls,[]);assert.equal(x.data['bqs-levels-1'][sample][0],2);x.done();
  }
  {
    const x=await fixture(video(uid2,'国补好 价')+video(uid2,'正常评测','00:37')+video(uid2,'限时好价','01:01')+
      video(uid2,'券后','01:00')+video(uid3,'历史低价')+video('100','好价','--:--')+video('404','好价','00:00')+video('200','自用好物实测','00:37'), {},
      {response:url=>success({code:0,data:{card:{mid:uid2,level_info:{current_level:2}}}}),cache:{[uid3]:[3,Date.now()+10000]}});
    x.check([false,false,false,false,false,false,false,false]);await wait(310);
    x.check([true,false,false,true,false,false,false,false]);assert.equal(x.calls.length,1);
    assert.equal(x.calls[0].url,'https://api.bilibili.com/x/web-interface/card?mid='+uid2);x.done();
  }
  {
    const x=await fixture(video(uid2)+video(uid3)+video('3')+video('4')+video('5')+video('6'), {mode:'level',source:'batch',allow:['6']},
      {response:()=>success({code:0,data:[{mid:Number(uid3),level:1},{mid:uid2,level:2},{mid:3,level:0},{mid:4,level:6},{mid:5,level:null},{mid:'6',level:2},{mid:'unexpected',level:2}]})});
    await wait(350);x.check([true,false,false,false,false,false]);assert.equal(x.calls.length,1);assert(!x.calls[0].url.endsWith('6'));x.done();
  }
  {
    const x=await fixture(video(uid2)+video(uid2)+video(uid2)+video(uid2,'普通','12:00')+
      video(uid3,'券后','00:31','BV1A')+video(uid3,'券后','00:31','BV1A')+video(uid3,'券后','00:31','BV1A')+video(uid3,'普通','12:00'),{mode:'promo'});
    x.check([true,true,true,true,true,true,true,false]);await wait(245);assert.equal(x.calls.length,0);x.done();
  }
  {
    const x=await fixture(video(sample,'散步','05:00'),{mode:'list'},{ext:true}); x.check([true]);
    const a=x.d.querySelector('.bili-video-card__info--owner');
    a.href='//space.bilibili.com/en/'+uid3;
    x.w.history.pushState({},'','/all?keyword=another');await wait(210);x.check([false]);
    x.d.querySelector('#list').insertAdjacentHTML('beforeend',video(sample));await wait(220);x.check([false,true]);
    assert.equal(x.d.querySelectorAll('.bqs-hide-up').length,1);x.d.querySelector('button.bqs-hide-up').click();await wait();x.check([true,true]);
    x.get('open').click();x.get('edit').click();
    x.get('block').value='123, 123，https://space.bilibili.com/zh-Hans/44123?test=100\n9007199254740993\n'+sample;
    x.get('allow').value='//space.bilibili.com/'+sample;x.get('save').click();await wait();
    assert.deepEqual([...x.data['bqs-rules-1'].block],['123','44123','9007199254740993']);x.check([false,false]);
    x.get('edit').click();x.get('block').value='https://invalid.site/123';x.get('save').click();await wait();
    assert.match(x.get('notice').textContent,/无法识别/);assert.equal(x.data['bqs-rules-1'].block.length,3);x.done();
  }
  for(const response of [()=>({ok:false,status:412}),()=>success({code:-352}),()=>success({code:-101}),()=>success({code:0,data:{card:{mid:'456',level_info:{current_level:2}}}}),()=>{throw new TypeError('network')}]) {
    const x=await fixture(video(uid2)+video(uid3),{mode:'level'},{response});x.get('open').click();await wait(410);
    x.check([false,false]);assert.equal(x.calls.length,1);assert.match(x.get('status').textContent,/暂停/);x.done();
  }
  {
    const x=await fixture(video(uid2,'完全无关','00:35')+video(uid3,'好价','01:10'),{mode:'combo'});
    await wait(245);assert.deepEqual(x.calls,[]);x.check([false,false]);x.done();
  }
  {
    const x=await fixture(video(uid2)+video(uid3,'开箱','00:08'),{mode:'level',source:'page'},
      {cache:{[uid2]:[2,Date.now()-1],[uid3]:[2,Date.now()+99999]}});x.check([false,true]);assert.equal(x.calls.length,0);x.done();
  }
  // 旧版设置没有 maxLevel，切换模式后保留已有名单、关键词和查询方式。
  for (const ext of [false, true]) {
    const cards = Array.from({length:7}, (_,lv) =>
      userCard(String(100+lv), '<span class="level-icon" data-level="'+lv+'"></span>')).join('') +
      userCard('800','') + userCard('801','<span class="level-icon" data-level="3"></span>') +
      userCard('802','<span class="level-icon" data-level="5"></span>');
    const old = {mode:'level',source:'page',allow:['801'],block:['802'],words:['限时'],seconds:42};
    const x = await fixture(cards,old,{ext});
    x.check([false,false,true,false,false,false,false,false,false,true]);
    x.get('open').click(); x.get('edit').click();
    assert.equal(x.get('mode').value,'level');
    assert.equal(x.get('upto-label').textContent,'Lv3 及以下');
    x.get('mode').value='upto';x.get('mode').dispatchEvent(new x.w.Event('change'));
    assert.equal(x.get('max-level-options').hidden,false);
    assert.equal(x.get('maxLevel').value,'3');
    assert.equal(x.get('promo-options').hidden,true);
    assert.equal(x.get('level-options').hidden,false);
    x.get('save').click();await wait();
    x.check([true,true,true,true,false,false,false,false,false,true]);
    assert.match(x.get('status').textContent,/Lv3 及以下/);
    assert.match(x.get('status').textContent,/1 位等级未知/);
    assert.match(x.get('results').textContent,/Lv0 ≤ Lv3/);
    const saved=JSON.parse(JSON.stringify(x.data['bqs-rules-1']));
    assert.deepEqual(saved,{...old,mode:'upto',maxLevel:3});x.done();
    const y = await fixture(cards,saved,{ext});
    y.check([true,true,true,true,false,false,false,false,false,true]);
    y.get('open').click();y.get('peek').click();
    y.check(Array(10).fill(false)); y.get('peek').click();
    for (const limit of [0,1,2,3,4,5,6]) {
      y.get('edit').click();
      y.get('maxLevel').value=String(limit);
      y.get('maxLevel').dispatchEvent(new y.w.Event('change'));
      assert.equal(y.get('mode').value,'upto');
      y.get('save').click();await wait();
      assert.equal(y.data['bqs-rules-1'].maxLevel,limit);
      y.check([...Array.from({length:7}, (_,lv)=>lv<=limit),false,false,true]);
    }
    y.get('edit').click();y.get('mode').value='level';y.get('mode').dispatchEvent(new y.w.Event('change'));
    y.get('save').click();await wait();
    y.check([false,false,true,false,false,false,false,false,false,true]);y.done();
  }
  {
    const vals=[0,'1',2,3,4,'5',6,null,undefined,'',false,-1,7,3.5];
    const tiles=vals.map((_,i)=>video(String(i+10),'长视频，不含促销词','20:48')).join('');
    const x=await fixture(tiles,{mode:'upto',source:'batch'},{
      response:()=>success({code:0,data:vals.map((level,i)=>({mid:String(i+10),level})).reverse()})});
    x.check(vals.map(()=>false));
    await wait(340);
    assert.equal(x.calls.length,1);x.check(vals.map((_,i)=>i<4));x.done();
  }
  {
    const x=await fixture(video(uid3,'教程','42:10')+group(uid3,video(null,'教程','42:10')),
      {mode:'upto',source:'card',maxLevel:3},
      {response:()=>success({code:0,data:{card:{mid:uid3,level_info:{current_level:'3'}}}})});
    await wait(320);
    assert.equal(x.calls.length,1);x.check([true,false]);
    assert(x.d.querySelector('.b-user-video-card').hasAttribute('data-bqs-hidden'));
    assert(x.d.querySelector('a.watch-more').parentElement.hasAttribute('data-bqs-hidden'));x.done();
  }
  {
    const x=await fixture(video('110')+video('111')+video('112'),{mode:'upto',source:'card',maxLevel:3},
      {cache:{'110':[0,Date.now()+99999],'111':[3,Date.now()-1]},response:()=>({ok:false,status:412})});
    await wait(300);x.check([true,false,false]);assert.equal(x.calls.length,1);x.done();
  }
  console.log(count+' scenarios passed.');
})().catch(err=>{console.error(err);process.exit(1)});
