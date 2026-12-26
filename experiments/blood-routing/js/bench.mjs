// JS half of the paired benchmark in bench.blood. It prints the same line
// format so future Blood runs can be compared field-by-field.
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
  const offsetsCopy = graph.offsets.slice();
  const edgeToCopy = graph.edgeTo.slice();
  const edgeCostCopy = graph.edgeCost.slice();
  const transferNs = nanosecondDelta(transferStart);
  const searchStart = process.hrtime.bigint();
  const checksum = benchChecksum(graph, queries);
  const totalChecksum =
    checksum + BigInt(offsetsCopy.length) + BigInt(edgeToCopy.length) + BigInt(edgeCostCopy.length);
  const searchNs = nanosecondDelta(searchStart);
  process.stdout.write(
    `round ${round} transfer_ns ${transferNs} search_ns ${searchNs} checksum ${totalChecksum}\n`,
  );
}
