// JS half of the paired benchmark in bench.blood. It prints the same line
// format so Blood runs can be compared field-by-field.
import { BENCH, buildBenchGraph, benchQueries, searchAfterValidation } from './kernel.mjs';

function nanosecondDelta(start) {
  return process.hrtime.bigint() - start;
}

function benchChecksum(graph, queries) {
  let checksum = 0n;
  const closed = [];
  for (const query of queries) {
    const result = searchAfterValidation(
      graph.nodeCount,
      graph.offsets,
      graph.edgeTo,
      graph.edgeCost,
      query.source,
      query.dest,
      closed,
    );
    if (result.status === 'found') {
      checksum += BigInt(result.route.cost) + BigInt(result.route.nodes.length);
    } else if (result.status === 'unreachable') {
      checksum += 1000000000n;
    } else {
      checksum += 4000000000n;
    }
  }
  return checksum;
}

const prepStart = process.hrtime.bigint();
const graph = buildBenchGraph();
const queries = benchQueries();
const prepNs = nanosecondDelta(prepStart);
process.stdout.write(
  `prep_ns ${prepNs} nodes ${BENCH.nodes} edges ${BENCH.edges} queries ${BENCH.queries} rounds ${BENCH.rounds}\n`,
);

for (let round = 0; round < BENCH.rounds; round += 1) {
  const transferStart = process.hrtime.bigint();
  const copy = {
    nodeCount: graph.nodeCount,
    offsets: graph.offsets.slice(),
    edgeTo: graph.edgeTo.slice(),
    edgeCost: graph.edgeCost.slice(),
  };
  const transferNs = nanosecondDelta(transferStart);
  const searchStart = process.hrtime.bigint();
  const checksum = benchChecksum(copy, queries);
  const totalChecksum =
    checksum + BigInt(copy.offsets.length) + BigInt(copy.edgeTo.length) + BigInt(copy.edgeCost.length);
  const searchNs = nanosecondDelta(searchStart);
  process.stdout.write(
    `round ${round} transfer_ns ${transferNs} search_ns ${searchNs} checksum ${totalChecksum}\n`,
  );
}
