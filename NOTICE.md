# Notice and attribution

## Data

Charts rendered here display statistics collected by
[siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats), published
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) per its
[data license](https://github.com/TCOTC/siyuan-bazaar-stats/blob/main/data/LICENSE)
(upstream [`8c071f8`](https://github.com/TCOTC/siyuan-bazaar-stats/commit/8c071f8e1f72b5bc0a00b509cb1fdd892c78ad79)).

### Fields used

Read at request time from the upstream package JSON and summary JSON, with raw snapshots as
fallback for package charts. Package charts read the abbreviated history keys (`d` downloads,
`a` average rating, `c` rating count, `x` the five-star histogram), plus `owner/repo` and the
newest observation time shown as the update line. Developer profile cards read `summary.json`
fields (`name`, `displayName`, `type`, `repo`, `iconURL`, `downloads`, `downloadDelta24h`,
`rating`, `ratingCountDelta24h`, and `publishedAt` / `updatedAt`) to aggregate totals, weighted
ratings, category counts and top packages (with package icons inlined as `data:` URIs when
available, falling back to category dots), plus localized `displayName` entries from the
official SiYuan bazaar catalog (`stage/<type>.json`) when available. Structured JSON data
endpoints (`/api/data/chart/{owner}/{repo}` and `/api/data/developer/{owner}`) additionally
surface `author`, `description`, `sparklineDownloads`, `sparklineAverage`, `updatedAt`,
`generation`, and five-star rating distributions (`x` / `rating.distribution`) together with
localized `displayName` and `description` entries from `stage/<type>.json` and computed range
and category aggregates. No other field is returned.

### Modifications

- No dataset is mirrored; copies exist only in the edge cache, as the 30-minute chart
  entry and as a 24-hour copy that an upstream outage may replay.
- A five-star histogram, when present, is aggregated into an average and count.
- Points use their real timestamps (`t`, Unix seconds); missing samples break the
  line rather than being interpolated, except in the snapshot fallback, where a
  missing rating carries the previous value forward.
- A window starting after the first observation repeats the last earlier value.
- The update line reports the newest upstream observation in UTC, to the second.

## Fonts

The PNG route rasterises text with glyph subsets of
[Noto Sans](https://fonts.google.com/noto/specimen/Noto+Sans) and
[Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC), fetched at
request time from Google Fonts and cached at the edge. Both are licensed under the
SIL Open Font License 1.1; no font binary is stored in this repository.

### Re-publishing charts

A README embed needs nothing further. If you redistribute a chart image
elsewhere, keep its source note or add:

> Data source: [siyuan-bazaar-stats](https://github.com/TCOTC/siyuan-bazaar-stats)
> (CC BY 4.0). Chart rendered by
> [siyuan-bazaar-stats-graph](https://github.com/wmy2981/siyuan-bazaar-stats-graph).

## Scope

- Source code: [MIT](./LICENSE).
- Files and icons served from `bazaar.b3logfile.com`, `oss.b3logfile.com` and
  `siyuan-sync.b3logfile.com` belong to their providers, under neither license.
- Developer profile avatars are fetched at request time from GitHub (`github.com/{owner}.png`),
  cached at the edge and embedded inline; rights remain with their respective owners.
- Not affiliated with or endorsed by SiYuan Note or the SiYuan bazaar; data is as-is.
