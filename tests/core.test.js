import test from 'node:test';
import assert from 'node:assert/strict';
import XLSX from 'xlsx';
import {pointRows,parseLayer,quarterAt,distance,surveyPeriod} from '../server/core.js';
test('quarter uses Korea time across UTC boundary',()=>{assert.deepEqual(quarterAt('2026-03-31T15:00:00Z'),{year:2026,quarter:2});assert.deepEqual(quarterAt('2026-12-31T15:00:00Z'),{year:2027,quarter:1});});
test('selected investigation period overrides the calendar quarter without changing capture time',()=>{
 const time='2026-12-07T01:00:00Z';assert.deepEqual(surveyPeriod({year:2026,quarter:3},time),{year:2026,quarter:3});assert.deepEqual(surveyPeriod({year:2025,quarter:1},time),{year:2025,quarter:1});assert.deepEqual(surveyPeriod({},time),{year:2026,quarter:4});assert.throws(()=>surveyPeriod({quarter:3},time));assert.throws(()=>surveyPeriod({year:2026,quarter:5},time));assert.throws(()=>surveyPeriod({year:2026,quarter:0},time));
});
const workbook=rows=>{const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet(rows),'지점');return XLSX.write(b,{type:'buffer',bookType:'xlsx'});};
test('Excel imports coordinates, rejects blanks and duplicates before writing',()=>{const row={'지점명':'A-1','주소':'서울','위도':37.5,'경도':127};assert.equal(pointRows(workbook([row]))[0].name,'A-1');assert.throws(()=>pointRows(workbook([{...row,'위도':''}])));assert.throws(()=>pointRows(workbook([row,row])));assert.throws(()=>pointRows(workbook([{...row,'경도':181}])));});
test('distance in meters',()=>{assert.equal(distance({latitude:37,longitude:127},{latitude:37,longitude:127}),0);assert.ok(Math.abs(distance({latitude:0,longitude:0},{latitude:0,longitude:1})-111195)<2);});
test('KML parses point and boundary, rejects entities and invalid coordinates',()=>{const g=parseLayer('<kml><Placemark><Point><coordinates>127,37,0</coordinates></Point></Placemark><LinearRing><coordinates>127,37 128,38 127,37</coordinates></LinearRing></kml>','kml');assert.equal(g.features.length,2);assert.throws(()=>parseLayer('<!DOCTYPE kml><kml/>','kml'));assert.throws(()=>parseLayer('<kml><Point><coordinates>300,37</coordinates></Point></kml>','kml'));});
test('DXF converts Korean central belt CRS to WGS84',()=>{const dxf='0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n200000\n20\n600000\n11\n200100\n21\n600100\n0\nENDSEC\n0\nEOF\n';const c=parseLayer(dxf,'dxf','EPSG:5186').features[0].geometry.coordinates[0];assert.ok(Math.abs(c[0]-127)<.00001);assert.ok(Math.abs(c[1]-38)<.00001);});
