import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BENCH,
  benchQueries,
  buildBenchGraph,
  connectionKey,
  searchAfterValidation,
  shortestPath,
  validateRoute,
  validateQuery,
} from './kernel.mjs';
import {
  FIXTURE_FILE,
  buildFixtures,
  parseFixtureText,
} from '../tools/build-public-fixtures.mjs';

function graph3() {
  return {
    nodeCount: 3,
    offsets: [0, 2, 2, 3],
    edgeTo: [1, 2, 1],
    edgeCost: [5, 2, 3],
  };
}

function find(graph, source, dest, closed = []) {
  return shortestPath(
    graph.nodeCount,
    graph.offsets,
    graph.edgeTo,
    graph.edgeCost,
    source,
    dest,
    closed,
  );
}

test('finds a route with deterministic tie breaking', () => {
  const graph = graph3();
  const result = find(graph, 0, 1);
  assert.equal(result.status, 'found');
  assert.deepEqual(result.route, { cost: 5, nodes: [0, 1], edges: [0] });
});

test('parallel edges keep the cheapest edge', () => {
  const graph = { nodeCount: 2, offsets: [0, 2, 2], edgeTo: [1, 1], edgeCost: [4, 2] };
  const result = find(graph, 0, 1);
  assert.equal(result.status, 'found');
  assert.deepEqual(result.route, { cost: 2, nodes: [0, 1], edges: [1] });
});

test('closed connections reroute, same-node works, and blocked routes are unreachable', () => {
  const graph = graph3();
  const rerouted = find(graph, 0, 1, [connectionKey(0, 1)]);
  assert.equal(rerouted.status, 'found');
  assert.deepEqual(rerouted.route, { cost: 5, nodes: [0, 2, 1], edges: [1, 2] });
  const blocked = find(graph, 0, 1, [connectionKey(0, 1), connectionKey(0, 2)]);
  assert.deepEqual(blocked, { status: 'unreachable' });
  const same = find(graph, 0, 0, [connectionKey(0, 1), connectionKey(0, 2)]);
  assert.deepEqual(same, { status: 'found', route: { cost: 0, nodes: [0], edges: [] } });
});

test('closed keys accept decimal strings and bigint values', () => {
  const graph = graph3();
  const key = connectionKey(0, 1);
  assert.equal(find(graph, 0, 1, [key.toString()]).route.cost, 5);
  assert.equal(find(graph, 0, 1, [key]).route.cost, 5);
});

test('rejects invalid graphs, costs, endpoints, and closure keys', () => {
  const zero = find({ nodeCount: 2, offsets: [0, 1, 1], edgeTo: [1], edgeCost: [0] }, 0, 1);
  assert.equal(zero.status, 'invalid');
  assert.equal(zero.error.code, 'zero_length_edge');
  assert.equal(zero.error.edge, 0);

  const negative = find({ nodeCount: 2, offsets: [0, 1, 1], edgeTo: [1], edgeCost: [-1] }, 0, 1);
  assert.equal(negative.error.code, 'invalid_cost');

  const fractional = find({ nodeCount: 2, offsets: [0, 1, 1], edgeTo: [1], edgeCost: [1.5] }, 0, 1);
  assert.equal(fractional.error.code, 'invalid_cost');

  const badOffsets = find({ nodeCount: 3, offsets: [0, 2, 1, 3], edgeTo: [1, 2, 1], edgeCost: [5, 2, 3] }, 0, 1);
  assert.equal(badOffsets.error.code, 'bad_offsets');

  const badStart = find({ nodeCount: 3, offsets: [1, 2, 2, 3], edgeTo: [1, 2, 1], edgeCost: [5, 2, 3] }, 0, 1);
  assert.equal(badStart.error.code, 'bad_offsets');

  const badTarget = find({ nodeCount: 2, offsets: [0, 1, 1], edgeTo: [2], edgeCost: [1] }, 0, 1);
  assert.equal(badTarget.error.code, 'edge_target_out_of_range');
  assert.equal(badTarget.error.edge, 0);

  const unknownNode = find(graph3(), 3, 1);
  assert.equal(unknownNode.error.code, 'unknown_node');
  assert.equal(unknownNode.error.node, 3);

  const unknownClosed = find(graph3(), 0, 1, [connectionKey(3, 1)]);
  assert.equal(unknownClosed.error.code, 'unknown_closed');
  assert.equal(unknownClosed.error.key, connectionKey(3, 1).toString());

  const malformedClosed = find(graph3(), 0, 1, ['not-a-key']);
  assert.equal(malformedClosed.error.code, 'unknown_closed');

  const badSource = find(graph3(), -1, 1);
  assert.equal(badSource.error.code, 'unknown_node');
});

test('route validation catches tampering', () => {
  const graph = graph3();
  const base = find(graph, 0, 1);
  assert.equal(base.status, 'found');
  const args = [graph.nodeCount, graph.offsets, graph.edgeTo, graph.edgeCost, 0, 1];
  assert.equal(validateRoute(...args, [], base.route).ok, true);
  const badCost = validateRoute(...args, [], { ...base.route, cost: 99 });
  assert.equal(badCost.ok, false);
  assert.equal(badCost.error.code, 'cost_mismatch');
  const closed = validateRoute(...args, [connectionKey(0, 1)], base.route);
  assert.equal(closed.ok, false);
  assert.equal(closed.error.code, 'closed_edge');
  const wrongEdge = validateRoute(...args, [], { ...base.route, edges: [1] });
  assert.equal(wrongEdge.ok, false);
  assert.equal(wrongEdge.error.code, 'path_mismatch');
  const outOfRange = validateRoute(...args, [], { ...base.route, edges: [999] });
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.error.code, 'edge_out_of_range');
  const mismatchNodes = validateRoute(...args, [], { ...base.route, nodes: [1, 0] });
  assert.equal(mismatchNodes.ok, false);
  assert.equal(mismatchNodes.error.code, 'path_mismatch');
});

test('does not mutate graph or closure inputs', () => {
  const graph = graph3();
  const offsets = graph.offsets.slice();
  const edgeTo = graph.edgeTo.slice();
  const edgeCost = graph.edgeCost.slice();
  const closed = [connectionKey(0, 1)];
  const closedSnapshot = closed.slice();
  find(graph, 0, 1, closed);
  assert.deepEqual(graph.offsets, offsets);
  assert.deepEqual(graph.edgeTo, edgeTo);
  assert.deepEqual(graph.edgeCost, edgeCost);
  assert.deepEqual(closed, closedSnapshot);
});

test('benchmark graph and queries are deterministic and valid', () => {
  const graph = buildBenchGraph();
  assert.equal(graph.nodeCount, BENCH.nodes);
  assert.equal(graph.offsets.length, BENCH.nodes + 1);
  assert.equal(graph.edgeTo.length, BENCH.edges);
  assert.equal(graph.edgeCost.length, BENCH.edges);
  assert.equal(graph.offsets[0], 0);
  assert.equal(graph.offsets[BENCH.nodes], BENCH.edges);
  for (let i = 0; i < BENCH.nodes; i += 1) {
    assert.equal(graph.offsets[i + 1] - graph.offsets[i], BENCH.outDegree);
  }
  for (let e = 0; e < BENCH.edges; e += 1) {
    assert.ok(graph.edgeTo[e] >= 0 && graph.edgeTo[e] < BENCH.nodes);
    assert.ok(graph.edgeCost[e] > 0);
  }
  const queries = benchQueries();
  assert.equal(queries.length, BENCH.queries);
  let found = 0;
  let checksum = 0n;
  for (const query of queries) {
    const first = searchAfterValidation(
      graph.nodeCount,
      graph.offsets,
      graph.edgeTo,
      graph.edgeCost,
      query.source,
      query.dest,
      [],
    );
    assert.notEqual(first.status, 'invalid');
    if (first.status === 'found') {
      found += 1;
      checksum += BigInt(first.route.cost) + BigInt(first.route.nodes.length);
    }
  }
  assert.equal(found, BENCH.queries);
  const rerun = benchQueries();
  assert.deepEqual(rerun, queries);
  let checksum2 = 0n;
  for (const query of rerun) {
    const again = searchAfterValidation(
      graph.nodeCount,
      graph.offsets,
      graph.edgeTo,
      graph.edgeCost,
      query.source,
      query.dest,
      [],
    );
    if (again.status === 'found') {
      checksum2 += BigInt(again.route.cost) + BigInt(again.route.nodes.length);
    }
  }
  assert.equal(checksum2, checksum);
});

test('checked-in map fixtures match generator output', () => {
  const generated = buildFixtures();
  const onDisk = fs.readFileSync(FIXTURE_FILE, 'utf8');
  assert.equal(onDisk, generated.text);
  assert.equal(generated.summaries.length, 2);
  assert.deepEqual(
    generated.summaries.map((s) => [s.name, s.nodes, s.edges, s.roads, s.queries]),
    [
      ['city-map', 9417, 17893, 2227, 11],
      ['new-bedford', 6870, 13572, 1445, 11],
    ],
  );
  for (const summary of generated.summaries) {
    assert.ok(summary.minRaw > 0);
  }
});

test('JS kernel replays every public map fixture query', () => {
  const text = fs.readFileSync(FIXTURE_FILE, 'utf8');
  const fixtures = parseFixtureText(text);
  assert.equal(fixtures.length, 2);
  assert.deepEqual(fixtures.map((f) => f.name), ['city-map', 'new-bedford']);
  for (const fixture of fixtures) {
    assert.equal(fixture.queries.length, 11);
    let foundCount = 0;
    let unreachableCount = 0;
    for (const query of fixture.queries) {
      const result = shortestPath(
        fixture.nodeCount,
        fixture.offsets,
        fixture.edgeTo,
        fixture.edgeCost,
        query.source,
        query.dest,
        query.closed,
      );
      assert.equal(result.status, query.expect.status);
      if (query.expect.status === 'found') {
        foundCount += 1;
        assert.equal(result.route.cost, query.expect.route.cost);
        assert.deepEqual(result.route.nodes, query.expect.route.nodes);
        assert.equal(result.route.edges.length + 1, result.route.nodes.length);
        const checked = validateRoute(
          fixture.nodeCount,
          fixture.offsets,
          fixture.edgeTo,
          fixture.edgeCost,
          query.source,
          query.dest,
          query.closed,
          result.route,
        );
        assert.equal(checked.ok, true);
      } else {
        unreachableCount += 1;
      }
    }
    assert.equal(foundCount, 10);
    assert.equal(unreachableCount, 1);
  }
});

test('prevalidated graphs still check both endpoints and every closure', () => {
  assert.equal(validateQuery(3, 0, 1, [connectionKey(0, 1)]).ok, true);
  assert.equal(validateQuery(3, -1, 1).error.code, 'unknown_node');
  assert.equal(validateQuery(3, 1, 3).error.code, 'unknown_node');
  assert.equal(validateQuery(3, 1, 1, [connectionKey(0, 1), connectionKey(2, 3)]).error.code, 'unknown_closed');
});
