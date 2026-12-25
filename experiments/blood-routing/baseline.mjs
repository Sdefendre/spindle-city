// JavaScript parity baseline for the standalone Blood routing experiment.
// Semantics match routing.blood: positive integer weights, directed closures,
// and lexicographic tie-breaking by UTF-8 node-ID bytes. Not for production use.

import {Buffer} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

function requireNodeId(value, label) {
 if(typeof value!=='string'||value.length===0)throw new TypeError(`${label} must be a non-empty string`);
 return value;
}

function normalizeGraph(spec) {
 if(!spec||typeof spec!=='object')throw new TypeError('graph spec must be an object');
 if(!Array.isArray(spec.edges))throw new TypeError('graph spec edges must be an array');
 const edges=spec.edges.map((edge,index)=>{
  if(!edge||typeof edge!=='object')throw new TypeError(`edge ${index} must be an object`);
  const from=requireNodeId(edge.from,`edge ${index} from`);
  const to=requireNodeId(edge.to,`edge ${index} to`);
  if(!Number.isSafeInteger(edge.weight)||edge.weight<=0){
   throw new RangeError(`edge ${index} weight must be a positive safe integer`);
  }
  return {from,to,weight:edge.weight};
 });
 const rawClosedEdges=spec.closed_edges??[];
 if(!Array.isArray(rawClosedEdges))throw new TypeError('closed_edges must be an array');
 const closedEdges=rawClosedEdges.map((edge,index)=>{
  if(!edge||typeof edge!=='object')throw new TypeError(`closed edge ${index} must be an object`);
  return {
   from:requireNodeId(edge.from,`closed edge ${index} from`),
   to:requireNodeId(edge.to,`closed edge ${index} to`),
  };
 });
 const rawClosedNodes=spec.closed_nodes??[];
 if(!Array.isArray(rawClosedNodes))throw new TypeError('closed_nodes must be an array');
 const closedNodes=new Set(rawClosedNodes.map((node,index)=>requireNodeId(node,`closed node ${index}`)));
 return {edges,closedEdges,closedNodes};
}

function compareText(a,b) {
 return Buffer.compare(Buffer.from(a,'utf8'),Buffer.from(b,'utf8'));
}

function comparePath(a,b) {
 const common=Math.min(a.length,b.length);
 for(let i=0;i<common;i++){
  const order=compareText(a[i],b[i]);
  if(order!==0)return order;
 }
 return a.length-b.length;
}

function candidatePrecedes(a,b) {
 if(a.cost!==b.cost)return a.cost<b.cost;
 return comparePath(a.path,b.path)<0;
}

function isClosedEdge(closedEdges,from,to) {
 return closedEdges.some(edge=>edge.from===from&&edge.to===to);
}

export function shortestPath(spec,start,goal) {
 const {edges,closedEdges,closedNodes}=normalizeGraph(spec);
 requireNodeId(start,'start');
 requireNodeId(goal,'goal');
 if(closedNodes.has(start)||closedNodes.has(goal))return null;
 if(start===goal)return {distance:0,path:[start]};
 const queue=[{node:start,cost:0,path:[start]}];
 const settled=new Set();
 while(queue.length>0){
  let best=0;
  for(let i=1;i<queue.length;i++){
   if(candidatePrecedes(queue[i],queue[best]))best=i;
  }
  const last=queue.length-1;
  [queue[best],queue[last]]=[queue[last],queue[best]];
  const current=queue.pop();
  const {node,cost,path}=current;
  if(settled.has(node))continue;
  settled.add(node);
  if(node===goal)return {distance:cost,path};
  for(const edge of edges){
   if(edge.from!==node)continue;
   if(isClosedEdge(closedEdges,edge.from,edge.to))continue;
   if(closedNodes.has(edge.to)||settled.has(edge.to))continue;
   const nextCost=cost+edge.weight;
   if(!Number.isSafeInteger(nextCost))throw new RangeError('path cost exceeds the safe integer range');
   queue.push({node:edge.to,cost:nextCost,path:[...path,edge.to]});
  }
 }
 return null;
}

export function evaluateCase(testCase) {
 return shortestPath(testCase,testCase.start,testCase.goal);
}

export function loadFixtures(url=new URL('./fixtures/cases.json',import.meta.url)) {
 return JSON.parse(readFileSync(url,'utf8'));
}

export function runFixtures(url) {
 const fixture=loadFixtures(url);
 let passed=0;
 const failures=[];
 for(const testCase of fixture.cases){
  const got=evaluateCase(testCase);
  const ok=JSON.stringify(got)===JSON.stringify(testCase.expected);
  if(ok)passed+=1;
  else failures.push({name:testCase.name,expected:testCase.expected,got});
 }
 return {total:fixture.cases.length,passed,failures};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const report=runFixtures();
 for(const failure of report.failures){
  console.error(`FAIL ${failure.name}: expected ${JSON.stringify(failure.expected)}, got ${JSON.stringify(failure.got)}`);
 }
 console.log(`${report.passed}/${report.total} fixture cases passed`);
 process.exitCode=report.failures.length?1:0;
}
