# Hosting the data ourselves: the plan, on hold

Decided on 30 December 2026: both games keep streaming from the ICGC, the IGN and Mapterhorn, as before. The packers here
work and are kept for the day we want to stop depending on them. Nothing in the published games uses them.

## Sizes, for Falcó & Foc

| Data | Now | Packed | |
|---|---|---|---|
| 3D cities (ICGC) | 59 GB | about 5.4 GB | estimate from the first towns packed |
| Aerial photos (IGN) | 2.4 GB | about 0.8 GB | estimate from 60 samples, AVIF quality 40; packer not written |
| Ground heights (Mapterhorn) | 1.6 GB | about 0.7 GB | estimate from 60 samples, to the nearest 0.5 m; packer not written |

The flight sim streams photos of the whole of Catalonia, which nobody has measured.

## Where

- **GitHub Pages**: about 1 GB for each site and a soft limit of 100 GB of traffic a month. Without the 3D cities it would
  take two sites, one for the photos and one for the heights.
- **Cloudflare R2**: 10 GB, 10 million reads a month and all traffic free, so everything fits. After that $0.36 per million reads.

## Keeping the cost at nothing

R2 has no spending limit (December 2026); budget alerts only send an email. So:

1. The bucket stays private: no r2.dev address and no domain of its own. A Worker is the only way in.
2. Workers' free plan stops at 100,000 requests a day, some 3 million a month: fewer than the reads that R2 gives away.
   The paid plan, from $5 a month, has a spending limit that can be set.
3. A view over Barcelona loads about 2,500 tiles, so neighbouring ones must be bundled, ten or more to a request.
   One by one, the free plan is enough for only some 40 views a day.
4. When the limit is reached, the games go back to streaming from the ICGC.

## Before doing it

- Ask the ICGC whether its 3D cities may be hosted elsewhere, and under which licence.
- Write the packers for photos and heights, the bundles, the Worker and the way back to the ICGC.
- Look up the prices and limits again.
