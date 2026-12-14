import test from 'node:test';
import assert from 'node:assert/strict';
import {roadviewUrl,validPosition} from '../admin/roadview-links.js';
test('roadview links preserve latitude-longitude order and reject invalid values',()=>{
 assert.equal(roadviewUrl(37.3952969470752,127.110449292622),'https://map.kakao.com/link/roadview/37.3952969470752,127.110449292622');
 for(const p of [[NaN,127],[37,Infinity],[91,127],[37,181],[null,127],['37',127]]){assert.equal(validPosition(...p),false);assert.throws(()=>roadviewUrl(...p));}
});
