---
title: "I added a second database node. Why didn't my slowest searches get faster?"
description: Replicate when you can, shard when you must. Why splitting an index hurt p99 tail latency and left throughput flat in Milvus and OpenSearch.
published: 2026-12-18
tags: [Performance, Distributed Systems]
---

*Replicate when you can, shard when you must.*

When you stand up a database cluster, [sizing tools](https://milvus.io/tools/sizing) can get you surprisingly far on capacity. You plug in your data counts, dimensions, and index type, and out comes a rough spec for RAM, CPU and node count. You spin it up, fire off a test query, and it comes back under 30 milliseconds. Feels solid.

Then you launch and production traffic shoots up. Throughput hits a ceiling, p99 spikes from milliseconds to seconds, and now you're staring at the questions the sizing calculator never answered. Do you add more machines to split the index further? Adding replicas means paying 2x the memory, and isn't replication mostly for failover anyway?

So you reach for the obvious fix: add nodes and shard the index. Splitting the data across more machines *feels* like it should make searches faster, so it's frustrating when p99 barely improves. And because changing shard layout is painful, plenty of teams over-shard up front just to be safe.

To see what's actually going on under load, forget the 20-node cluster for a minute. Assume your data already fits on one machine, and you get a second one. What actually happens when you spend that machine on splitting the index versus keeping a second copy?

![Two two-node index layouts: a split index where Search 1 fans out to Node 1 (A, B) and Node 2 (C, D) and merges results, versus two full copies where Search 1 hits Node 1 and Search 2 hits Node 2 independently.](/images/replicate-vs-shard/layout-comparison.png)

I tested both layouts in Milvus with one million vectors at 1,440 searches per second:

- 1 machine (1M vectors): 19.55 ms p99
- 2 machines, split (2 x 500k): 20.17 ms p99
- 2 machines, full copies (2 x 1M): 9.10 ms p99

Adding a second machine to split the index did nothing for tail latency, and in fact it got slightly slower than staying on one box. Worse, when I pushed traffic higher under a fixed p99 target, splitting the index barely moved Milvus' sustainable throughput (and in OpenSearch, actually lowered it). Keeping two full copies cut p99 in half, and had significant headroom to spare.

On paper, that feels backwards. Splitting an index in half means each machine searches half as many vectors, so why did adding a whole machine hurt tail latency and leave peak throughput flat or lower?

## Splitting makes each search do more total work

Let's start with a made-up example. Say a search takes 10 ms on one machine, where 2 ms are spent setting up the search and collecting results, and 8 ms are spent searching the index.

When I split the index in half, each machine spends just 4 ms searching its half. But each still needs those 2 milliseconds for setup and result handling.

Both machines work in parallel, so the query returns in 6 ms of wall-clock time (40% faster). Added together, though, they worked 12 ms of CPU time instead of 10 ms (20% more compute), before even counting the extra network hop and top-k merge.

In a real vector database, the penalty is steeper than the toy example, because HNSW does not scale linearly like a brute-force scan. Graph traversal scales roughly as O(log N), so cutting one million vectors in half barely shortens the graph depth. Even after I lowered the search budget (`ef`) from 95 on one machine to 67 on each half-sized shard to keep recall matched, the two halves still ran a combined budget of 134 instead of 95.

Running isolated searches one at a time in Milvus (using Prometheus `process_cpu_seconds_total` to find CPU time) showed both sides of that tradeoff:

| Isolated Milvus Search (1 at a time) | 1 Machine p50 | Split (2 Halves) p50 | Worker CPU / Search |
| --- | --- | --- | --- |
| Heavy budget (99.9% recall@10) | 8.20 ms | 6.71 ms <span class="delta-good">(-18%)</span> | 5.90 → 8.34 ms <span class="delta-bad">(+41%)</span> |
| Ordinary budget (~98.6% recall@10) | 3.86 ms | 4.35 ms <span class="delta-bad">(+13%)</span> | 2.17 → 3.72 ms <span class="delta-bad">(+71%)</span> |

On heavy queries run alone, sharding works as advertised and median latency drops, at least when the cluster is empty. The catch is the last column: getting that speedup costs 41% more worker CPU (and on ordinary queries, both p50 and worker CPU get worse).

## Extra CPU turns into queueing delay under concurrency

On an idle cluster, extra CPU just looks like an efficiency tax. Under real traffic, burning roughly 70% more total CPU on ordinary queries eats up most of the compute headroom the second machine was supposed to buy you. Go back to the 10-millisecond example, this time with two searches arriving together and one worker per machine.

![Timeline comparing two concurrent searches: one machine finishes both in 20 ms sequentially, a split index across two nodes finishes both in 12 ms because Search 2 waits on both nodes, and two full copies run in parallel and finish both in 10 ms.](/images/replicate-vs-shard/concurrency-timeline.png)

Splitting finishes Search 1 fastest (6 ms), but Search 2 still has to wait because Search 1 uses both machines. Two full copies run them in parallel and finish both in 10 ms instead of 12. Under a steady line of requests, that gap sets the ceiling: 200 QPS max for two copies versus 167 for the split index.

That CPU gap explains the result in the introduction. On one machine, the search worker ran around 81% CPU (19.55 ms p99). Splitting across two machines added so much work per search that both workers still sat near 72% CPU (20.17 ms p99). Two full copies dropped each worker to 45% CPU, cutting p99 in half to 9.10 ms.

Turning traffic up under a 28 ms p99 target made the gap unmistakable:

![Line chart of Milvus 3.0.5 p99 latency versus throughput against a 28 ms target on 1M vectors at roughly 98.5% recall@10: one node passes up to 1,800 QPS before crossing 28 ms at 1,900 QPS, two split nodes pass up to 1,900 QPS (+5%) before crossing at 2,000 QPS, and two full copies stay at 10.2 ms at 2,000 QPS and pass up to 4,000 QPS (2.2x capacity) before crossing at 4,100 QPS.](/images/replicate-vs-shard/throughput-latency-curve.png)

Adding a second machine and splitting the index bought only 5% more capacity (1,800 to 1,900 QPS) because both search workers saturated on duplicated work. Giving that same second machine a full copy more than doubled capacity to 4,000 QPS. OpenSearch showed a similar gulf: splitting the index lowered its passing rate under the target, while two full copies doubled it relative to the split index.

## Every split query waits for the slower machine

Suppose one machine pauses for garbage collection. With two full copies, a search that goes to the other machine can still finish. With the index split, the best match could be on either machine, so I have to wait for both.

Pauses from garbage collection, OS scheduling, or queueing contention do not automatically shrink when an index is split. If each node has an independent 0.6% chance of exceeding 100 ms, a search waiting on both nodes misses that mark roughly twice as often (about 1.2%), pushing p99 past 100 ms even if median latency dropped. Splitting only wins at p99 if it cuts per-node tail risk by more than the fan-out penalty adds.

Tail latencies can amplify much further than that. In [*The Tail at Scale*](https://people.csail.mit.edu/matei/courses/2015/6.S897/readings/tail-at-scale.pdf#page=3), Jeffrey Dean and Luiz André Barroso describe a Google service fanning across hundreds of leaf servers where one leaf took 10 ms at p99, hearing from 95% took 70 ms, and waiting for the slowest 5% doubled that to 140 milliseconds.

## Under mixed traffic, splitting loses even on expensive searches

In production, you do not need rare garbage collection pauses to trigger these queueing and fan-out problems. A small slice of searches can simply take much longer because of a higher `ef` budget, a selective filter, or a larger top-k. Earlier, isolated heavy queries were the one case where splitting the index won. Under realistic mixed traffic, that advantage flips.

To test this, I replayed the same request streams in Milvus and gave 5% of arrivals a 16x larger HNSW search budget.

At light traffic (342 searches per second), all three layouts absorbed the heavy slice easily.

At 1,440 QPS, the advantage flipped. Two full copies beat the split index on both the remaining 95% of ordinary queries and the expensive 5%:

| Milvus at 1,440 QPS (5% expensive) | Ordinary p99 | Expensive p99 | Worker CPU / Search |
| --- | --- | --- | --- |
| One machine | 25.65 ms | 30.08 ms | 1.24 ms |
| Split index (2 halves) | 22.65 ms | 25.87 ms | 2.19 ms |
| **Two full copies (vs. split)** | **10.42 ms** <span class="delta-good">(-54%)</span> | **14.97 ms** <span class="delta-good">(-42%)</span> | **1.44 ms** <span class="delta-good">(-34%)</span> |

Once expensive queries saturated a single node, splitting did beat one machine. But compared to the split index, two full copies cut ordinary-search p99 by more than half, lowered expensive p99 by 42%, and used a third less total worker CPU.

The bigger surprise was what happened to the expensive searches themselves. When I ran one expensive search at a time, splitting the index won as expected. Under busy mixed traffic, two full copies beat the split index on the expensive searches as well. If I had picked sharding based on that isolated test, I would have shipped the slower setup for every query.

![Slopegraph comparing p99 latency on heavy 16x ef queries in Milvus 3.0.5 between an idle cluster (one query at a time) and real mixed traffic at 1,440 QPS (5% heavy): on an idle cluster, a split index is faster (7.89 ms vs. 9.48 ms for two full copies), but under mixed traffic the lines cross and two full copies finish 42% lower at p99 (14.97 ms vs. 25.87 ms).](/images/replicate-vs-shard/mixed-traffic-crossover.png)

Repeating the same mixed-traffic test in OpenSearch produced the same reversal, only sharper. Splitting had won for isolated expensive queries there too, but under mixed load both one machine and the split index missed the 28 ms target in every run. Two full copies stayed well under the target, finishing expensive searches more than 3× faster at p99 than the split index.

## When queries don't need to scan every partition

Up to this point, every search has needed to cover the entire index. The math changes when your application can prune queries to a small slice of the data. Suppose I'm building a search engine for internal company documents. My application restricts every search to the employee's own company ID.

In Milvus, I can designate company ID as the [partition key](https://milvus.io/docs/use-partition-key.md). When a search includes a filter on that key, Milvus can skip entire partitions of irrelevant documents. This is called partition pruning, and it can reduce both the query time and the total work.

![Partition pruning across two nodes: a company ID filter directs both Node 1 and Node 2 to search only Partition B while skipping Partitions A and C.](/images/replicate-vs-shard/partition-pruning.png)

Of course, pruning doesn't erase traffic skew. One tenant can hold 5% of my documents and 80% of my searches. Even if I've narrowed each search down to a small fraction of the index, I may still need additional replicas to handle the hot-tenant concurrency.

## Replicate when you can, shard when you must

If the index is outgrowing one machine, I need to split it. I'd also try splitting it if a search takes too long on an idle machine or one machine can't keep up with writes.

For a read-heavy workload, I'd start with the fewest shards that comfortably fit the data, sustain the write workload, and meet my single-query latency requirement. Then I'd add replicas for concurrent reads and availability (say, four shards with two replicas instead of eight shards with one).

There's a practical reason to get that order right. In many search engines, including Milvus, changing the number of shards can involve redistributing or rebuilding the index. Adding and removing replicas is a more manageable operation.

Replication has real costs. Each copy holds the full index in memory, which is cheap for our 1 million vector experiment, but isn't for doubling hundreds of millions of 1,536-dimensional embeddings in RAM. Replicas also do not scale write throughput, since every copy still absorbs updates.

For the problem I started with, where the index fits on one machine and searches only slow down when the traffic picks up, I'd try a replica first.

---

*All tests ran on 1M SIFT1M vectors (HNSW, matched ~98.5% recall@10) across two-vCPU AWS workers in Milvus 3.0.5 and OpenSearch 3.6.0, with separate load-generator and support hosts. I work at Zilliz (the team behind Milvus), so I tested OpenSearch too to check whether this was engine-specific. Full methodology, hardware specs, scripts, and raw results (including all OpenSearch runs) are in the [benchmark repo](https://github.com/philipchen32/search-node-replication-vs-sharding).*

If you're running search in production and working through sizing, memory, or latency tradeoffs, I'd love to compare notes. Reach out on [LinkedIn](https://www.linkedin.com/in/philipchen32/) or email me at [philip.chen@zilliz.com](mailto:philip.chen@zilliz.com).
