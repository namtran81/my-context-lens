# Measure Prefix Retention Separately and Detect Cache Breaks Against Prior Cache Reads

Raw Cache Hit Rate drops sharply whenever a Model Request appends a large new tool output (such as reading big files), even when 100% of the prior prompt prefix stayed cached. We decided to track Prefix Retention (`min(100%, curr.cacheRead / prev.context)`) alongside Cache Hit Rate, flag a break/reset only on a full miss (`curr.cacheRead === 0`) or a material shrinkage of the previously cached prefix (`curr.cacheRead < prev.cacheRead * 0.9` with `≥ 1,000` cached tokens lost), and classify compaction checkpoints and model switches as Expected Resets rather than unexpected Cache Breaks.

## Considered Options

- **Alert on low Cache Hit Rate**: Rejected because normal tool-heavy turns produce frequent false alarms whenever newly appended output is large relative to existing context.
- **Alert whenever `curr.cacheRead < prev.context`**: Rejected because small tokenizer-boundary jitter (1–2 tokens) and block-aligned provider caching (where the previously cached prefix stays intact while a new tail block has not yet been promoted) would trigger false positives.
- **Treat all cache drops identically**: Rejected because `/compact` checkpoints and intentional model switches are expected prefix resets and should not be conflated with idle TTL expiry or unexpected prompt/schema invalidation.
