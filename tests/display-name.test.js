import test from 'node:test';
import assert from 'node:assert/strict';
import {displayName} from '../admin/display-name.js';
test('multipart names preserve Korean and recover reversible UTF-8 mojibake',()=>{
 const name='구역계_0120.dxf';
 assert.equal(displayName(Buffer.from(name).toString('latin1')),name);
 for(const original of [name,'boundary.dxf','café.dxf','å.dxf'])assert.equal(displayName(original),original);
});
