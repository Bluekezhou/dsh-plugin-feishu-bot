import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../client.js',import.meta.url),'utf8');
const mod={exports:{}};runInNewContext(source,{module:mod,URL});
const {request,makeFlow}=mod.exports;
const reply=data=>async()=>new Response(JSON.stringify(data));
const seed={bindingId:'b',qr:'data:image/png;base64,AAAA',expiresAt:10000};

test('settings panel uses host fonts', () => {
  assert.match(source,/\.fbot-admin\{[^}]*font:var\(--dsw-font-s-14\)/);
  assert.match(source,/\.fbot-admin h2\{[^}]*font:var\(--dsw-font-base-strong-16\)/);
});
test('owner-only route; status keeps only display fields and never a secret', async () => {
  const {state}=await request(async(path,opts)=>{assert.equal(path,'/_vpn-admin/feishu-bot');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'same-origin');assert.deepEqual(JSON.parse(opts.body),{action:'test'});
    return new Response(JSON.stringify({bot:{state:'ok',appId:'cli_x',openId:'ou_1…abcd',fingerprint:'f',source:'scan',boundAt:1,appSecret:'discard'}}));},'test');
  assert.deepEqual(JSON.parse(JSON.stringify(state)),{state:'ok',appId:'cli_x',openId:'ou_1…abcd',fingerprint:'f',source:'scan',boundAt:1});
  await assert.rejects(request(reply({bot:{state:'weird'}})),/error/);
  await assert.rejects(request(reply({bot:{state:'unbound'},extra:{...seed,qr:'https://other/image'}}),'start'),/error/);
  await assert.rejects(request(async()=>new Response('{}',{status:403})),/denied/);
  await assert.rejects(request(async()=>new Response(JSON.stringify({error:'feishu_credentials_rejected'}),{status:502}),'test'),/rejected/);
});
test('scan enters code confirmation before committing; disposal cancels', async () => {
  const calls=[],screens=[],timers=new Map();let n=0;
  const f=makeFlow({rpc:async(action,fields)=>{calls.push([action,fields]);return {extra:action==='start'?seed:{phase:'confirm',expiresAt:20000},state:{state:'unbound'}};},show:s=>screens.push(s),fail:assert.fail,visible:()=>true,now:()=>0,later:(fn,ms)=>{timers.set(++n,{fn,ms});return n;},clear:id=>timers.delete(id)});
  await f.start();await f.confirm('000000');assert.equal(calls.length,1);
  await [...timers.values()].find(t=>t.ms===2000).fn();assert.equal(screens.at(-1).qr,'');
  await f.confirm('123456');assert.equal(calls.at(-1)[0],'confirm');assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1)[1])),{bindingId:'b',code:'123456'});assert.equal(screens.at(-1),null);
  await f.dispose();assert.equal(timers.size,0);
});
