import test from 'node:test';
import assert from 'node:assert/strict';

test('web GIS initializes one frame, toggles boundaries and removes deleted layers',async()=>{
 const messages=[],listeners=[],frames=[];
 const host={replaceChildren(f){frames.push(f);}},status={textContent:''};
 globalThis.location={origin:'http://local.test'};
 globalThis.window={addEventListener(type,fn){listeners.push(fn);}};
 globalThis.document={querySelector(s){return s==='#pointMap'?host:status;},createElement(){return {style:'',contentWindow:{postMessage(data){messages.push(data);}}};}};
 globalThis.fetch=async()=>{await new Promise(r=>setTimeout(r,5));return {json:async()=>({mapKey:'synthetic-test-key'})};};
 try{
  const {pointMap}=await import('../admin/vworld-point-map.js');
  const boundary={id:'boundary',geojson:{features:[{geometry:{coordinates:[[127.11,37.47],[127.14,37.50]]}}]}};
  pointMap.setRegistered([{id:'point',name:'A-1',latitude:37.48,longitude:127.12}]);pointMap.setLayers([boundary]);
  await new Promise(r=>setTimeout(r,30));assert.equal(frames.length,1,'parallel draws share frame initialization');
  listeners[0]({source:pointMap.frame.contentWindow,origin:location.origin,data:{type:'ready'}});await new Promise(r=>setTimeout(r,0));
  assert.equal(messages.at(-1).data.layers.length,1);
  const remote={id:'ecology',name:'E-1',ecology:true,latitude:35,longitude:128};
  pointMap.setRegistered([{id:'point',name:'A-1',latitude:37.48,longitude:127.12},remote]);await new Promise(r=>setTimeout(r,0));
  assert.equal(messages.at(-1).data.points.length,2,'remote evidence remains on the map');
  assert.deepEqual(messages.at(-1).data.fitPoints,[[37.48,127.12]],'default view fits the survey without distant test captures');
  pointMap.setExtent(true);await new Promise(r=>setTimeout(r,0));assert.equal(messages.at(-1).data.fitPoints,undefined,'all locations can be fitted explicitly');
  pointMap.setExtent(false);
  let picked=null,viewed=null;pointMap.onPick=p=>picked=p;pointMap.onRoadview=p=>viewed=p;
  pointMap.setMode('roadview');await new Promise(r=>setTimeout(r,0));assert.equal(messages.at(-1).data.interaction,'roadview');
  listeners[0]({source:pointMap.frame.contentWindow,origin:location.origin,data:{type:'pick',latitude:37.48,longitude:127.12}});assert.equal(picked.latitude,37.48);
  listeners[0]({source:pointMap.frame.contentWindow,origin:location.origin,data:{type:'select',id:'point'}});assert.equal(viewed.id,'point');
  listeners[0]({source:{},origin:'https://foreign.example',data:{type:'pick',latitude:0,longitude:0}});assert.equal(picked.latitude,37.48,'foreign messages cannot move roadview');
  pointMap.setLayerVisible('boundary',false);await new Promise(r=>setTimeout(r,0));assert.equal(messages.at(-1).data.layers.length,0);
  pointMap.setLayerVisible('boundary',true);await new Promise(r=>setTimeout(r,0));assert.equal(messages.at(-1).data.layers.length,1);
  pointMap.setLayers([]);pointMap.setRegistered([]);await new Promise(r=>setTimeout(r,0));assert.equal(messages.at(-1).data.layers.length,0);assert.equal(messages.at(-1).data.points.length,0);
 }finally{delete globalThis.location;delete globalThis.window;delete globalThis.document;delete globalThis.fetch;}
});
