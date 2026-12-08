import test from 'node:test';
import assert from 'node:assert/strict';
import {layerNearSurvey} from '../admin/report-extent.js';
const layer=coords=>({geojson:{features:[{geometry:{coordinates:coords}}]}});
test('report defaults exclude distant and nationwide CAD layers but keep nearby boundaries',()=>{
 const seoul=[{longitude:127.12,latitude:37.48},{longitude:127.13,latitude:37.49}];
 assert.equal(layerNearSurvey(layer([[127.11,37.47],[127.14,37.50]]),seoul),true);
 assert.equal(layerNearSurvey(layer([[127.74,34.93],[127.78,34.96]]),seoul),false);
 assert.equal(layerNearSurvey(layer([[124,32],[131,39]]),seoul),false);
 assert.equal(layerNearSurvey(layer([]),seoul),false);
 assert.equal(layerNearSurvey(layer([[127,37]]),[]),true);
});
