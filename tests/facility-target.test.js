import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveFacilityTarget} from '../admin/facility-target.js';
test('roadview registration keeps candidate identity and rejects stale, excluded and registered selections',()=>{
 const feature={id:'b1',properties:{review:'미확인'}},context={project:'p1',analysis:{id:'a1',features:[feature]},current:{points:[{id:'saved'}]}},point={latitude:37,longitude:127,facilityId:'b1',analysisId:'a1',projectId:'p1'};
 assert.equal(resolveFacilityTarget(point,context).kind,'candidate');assert.equal(resolveFacilityTarget({...point,projectId:'other'},context).kind,'stale');assert.equal(resolveFacilityTarget({...point,analysisId:'old'},context).kind,'stale');
 feature.properties.review='제외';assert.equal(resolveFacilityTarget(point,context).kind,'excluded');feature.properties.point_id='saved';assert.equal(resolveFacilityTarget(point,context).kind,'registered');
 assert.equal(resolveFacilityTarget({latitude:37,longitude:127},context).kind,'manual');assert.equal(resolveFacilityTarget({id:'saved',latitude:37,longitude:127},context).kind,'registered');
});
