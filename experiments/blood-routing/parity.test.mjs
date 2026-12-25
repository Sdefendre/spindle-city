import test from 'node:test';
import assert from 'node:assert/strict';
import {loadFixtures,runFixtures,shortestPath} from './baseline.mjs';

test('JS baseline matches every synthetic fixture case',()=>{
 const fixture=loadFixtures();
 assert.equal(fixture.version,1);
 assert.ok(fixture.cases.length>=20);
 const report=runFixtures();
 assert.deepEqual(report.failures,[]);
 assert.equal(report.passed,report.total);
});

test('JS baseline preserves directed edges and deterministic tie-breaking',()=>{
 const spec={edges:[
  {from:'A',to:'C',weight:1},
  {from:'C',to:'D',weight:1},
  {from:'A',to:'B',weight:1},
  {from:'B',to:'D',weight:1},
 ]};
 assert.deepEqual(shortestPath(spec,'A','D'),{distance:2,path:['A','B','D']});
 assert.equal(shortestPath(spec,'D','A'),null);
});

test('JS baseline enforces positive safe-integer weights',()=>{
 for(const weight of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(
   ()=>shortestPath({edges:[{from:'A',to:'B',weight}]},'A','B'),
   /weight must be a positive safe integer/
  );
 }
});

test('JS baseline validates node IDs and graph shape',()=>{
 assert.throws(()=>shortestPath({},'A','B'),/edges must be an array/);
 assert.throws(()=>shortestPath({edges:[{from:'',to:'B',weight:1}]},'A','B'),/from must be a non-empty string/);
 assert.throws(()=>shortestPath({edges:[]},'A',''),/goal must be a non-empty string/);
});
