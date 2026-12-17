import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync('mobile/assets/vworld-map.html','utf8');
const {consensus,edgeScores}=new Function(html.slice(html.indexOf('function edgeScores'),html.indexOf('async function tileScore'))+';return {consensus,edgeScores}')();
test('recover a known satellite offset without modifying footprints',()=>{
 const rgba=new Uint8Array(256*256*4),rings=[];
 for(const x of [30,100,170]){
  for(let i=x+5;i<=x+45;i++)for(let j=62;j<=162;j++)rgba[(j*256+i)*4]=200;
  rings.push([[x,60],[x+40,60],[x+40,160],[x,160],[x,60]].map(([x,y])=>({x,y,distanceTo(p){return Math.hypot(x-p.x,y-p.y)}})));
 }
 const row=edgeScores({x:0,y:0,rings},rgba);
 const [dx,dy]=consensus(Array(8).fill(row));
 assert.ok(Math.abs(dx-5)<=1&&Math.abs(dy-2)<=1);
 assert.equal(rings[0][0].x,30);
 assert.equal(consensus(Array(4).fill(row)),null);
 assert.equal(consensus(Array(6).fill(Array(441).fill(0))),null);
 assert.equal(consensus([...Array(4).fill(row),...Array(4).fill([...row].reverse())]),null);
});
