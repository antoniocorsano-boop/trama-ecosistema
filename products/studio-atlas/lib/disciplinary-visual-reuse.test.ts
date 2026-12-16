import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reuseDisciplinaryVisual,requireDisciplinaryVisualBudget} from './disciplinary-visual-reuse';
import sharp from 'sharp';
import {makeSceneIllustration} from './scene-media';
import type {VisualSlot} from './disciplinary-media-delivery';
const technical:VisualSlot={stage:0,role:'technical',source:'Visual Factory · reference',sha256:'a'.repeat(64),pixelWidth:720,pixelHeight:1280,base64:'YWJj',alt:'Diagramma di processo'};
const narrative:VisualSlot={...technical,stage:1,role:'narrative',alt:'Illustrazione'};
test('new destination retains exact source, bytes, role, alt and dimensions',()=>assert.deepEqual(reuseDisciplinaryVisual([],technical,2,3),[{...technical,stage:2}]));
test('no mutation of current list or donor',()=>{const current=Object.freeze([Object.freeze(narrative)]);const donor=Object.freeze(technical);const before=JSON.stringify({current,donor});const next=reuseDisciplinaryVisual(current,donor,0,3);assert.equal(JSON.stringify({current,donor}),before);assert.equal(next[0],current[0]);assert.notEqual(next[1],donor);});
test('occupied destination requires explicit replacement',()=>assert.throws(()=>reuseDisciplinaryVisual([narrative],technical,1,3),/conferma/));
test('confirmed replacement preserves unrelated slots and their ordering',()=>{const other={...narrative,stage:2};const out=reuseDisciplinaryVisual([other,narrative],technical,1,3,true);assert.equal(out[0],other);assert.deepEqual(out[1],{...technical,stage:1});});
test('technical cover is forbidden even when replacement is authorized',()=>assert.throws(()=>reuseDisciplinaryVisual([{...narrative,stage:3}],technical,3,3,true),/copertina/));
test('narrative cover allowed',()=>assert.deepEqual(reuseDisciplinaryVisual([],narrative,3,3),[{...narrative,stage:3}]));
test('invalid stages and scene counts fail closed',()=>{for(const [target,count] of [[-1,3],[4,3],[0.5,3],[0,0],[0,31],[0,1.5],[NaN,3]])assert.throws(()=>reuseDisciplinaryVisual([],technical,target,count));});
test('unknown role fails closed',()=>assert.throws(()=>reuseDisciplinaryVisual([],{...technical,role:'x' as never},0,3)));

// Valid WebP generated losslessly from a uniform 4000×2500 test image; no content rights implicated.
const tenMP:VisualSlot={...technical,base64:'UklGRsoBAABXRUJQVlA4TL0BAAAvn89wAgdQ85rXvP8BA2nbzL/97U9E/zP85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///O8/AA==',sha256:'df52edca08412b63b2118192589b0dbd5570e232225ea52b5f50770541790d57',pixelWidth:4000,pixelHeight:2500};
test('two 10 MP images permitted, third refused even below byte budget',()=>{const slots=[tenMP,{...tenMP,stage:1}];assert.doesNotThrow(()=>requireDisciplinaryVisualBudget(slots));const next=reuseDisciplinaryVisual(slots,tenMP,2,5);assert.throws(()=>requireDisciplinaryVisualBudget(next),/Budget/);assert.equal(slots.length,2);});
test('budget validation rejects malformed media, without mutating slots',()=>{const invalid=[{...tenMP,pixelWidth:1}];const before=JSON.stringify(invalid);assert.throws(()=>requireDisciplinaryVisualBudget(invalid));assert.equal(JSON.stringify(invalid),before);});

// Real WebP data: the producer's per-edge maximum must also apply before association.
for(const axis of ['width','height'] as const){
 test(`association rejects ${axis} beyond producer maximum, accepts exact boundary`,async()=>{
  for(const edge of [8192,8193]){
   const width=axis==='width'?edge:100,height=axis==='height'?edge:100;
   const bytes=await sharp({create:{width,height,channels:3,background:'#537a54'}}).webp({lossless:true}).toBuffer();
   const image=await makeSceneIllustration(new Uint8Array(bytes));
   const raw=await sharp(bytes,{failOn:'warning'}).raw().toBuffer({resolveWithObject:true});
   assert.equal(raw.info.width,width);assert.equal(raw.info.height,height);
   const slot:VisualSlot={...image,stage:0,role:'technical',source:'Synthetic boundary check',alt:'Synthetic image'};
   const next=reuseDisciplinaryVisual([],slot,0,1);
   if(edge===8192)assert.doesNotThrow(()=>requireDisciplinaryVisualBudget(next));
   else assert.throws(()=>requireDisciplinaryVisualBudget(next),/Dimensione dichiarata non ammessa/);
  }
 });
}
