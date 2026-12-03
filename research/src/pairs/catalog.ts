import type { ContractPair, Venue } from "../types.js";

/**
 * Curated cross-venue contract pairs (Kalshi vs Polymarket, plus a few vs PredictIt).
 *
 * Built from the live public APIs on 2026-12-01T22:40:43Z (Kalshi trade-api v2, Polymarket gamma, PredictIt).
 * Every rule clause cited in `resolutionDifferences` was read from the market/event rules text returned by those APIs.
 * Kalshi contract-terms PDFs (assets.kalshi.com) were NOT reachable from the research container, so Kalshi
 * clauses come from rules_primary / rules_secondary only.
 *
 * Conventions
 * - `a` is always the Kalshi leg; `b` is the Polymarket (or PredictIt) leg.
 * - Kalshi: marketId = market ticker, groupId = SERIES ticker (for candlestick URLs).
 * - Polymarket: marketId = YES clob token id (outcomes[0] verified to be "Yes"), groupId = conditionId.
 * - PredictIt: marketId = contract id, groupId = market id.
 * - `b.inverted = true` means b's YES pays when a's YES does NOT (e.g. Polymarket "≤3.3%" vs Kalshi "above 3.3%").
 * - settlesAt = the later of Kalshi expected_expiration_time and the Polymarket market endDate (PredictIt dateEnd, ET).
 *   Polymarket UMA resolution adds >= 2h after the event (days if disputed); not included.
 * - resolution: "identical" is used for nothing here — every pair has at least one documented divergence path.
 *   "materially_different" pairs are kept deliberately as controls / traps; do not treat them as arbitrage.
 */
export const PAIRS: ContractPair[] = [
  {
    id: "fed-2026dec-c26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-26DEC-C26", groupId: "KXFEDDECISION", label: "Fed decision in Dec 2026? — Cut >25bps" },
    b: { venue: "polymarket", marketId: "17640596861394454242836532536014033416733783473450136742726948856144855149507", groupId: "0xb9aee520bf51ac5f00b5c43e54ef9245bc9fcdef866ce8a33025f9a441cc651d", label: "Will the Fed decrease interest rates by 50+ bps after the December 2026 meeting?" },
    settlesAt: 1796860740000, // 2026-12-09T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the December 2026 meeting: Kalshi KXFEDDECISION-26DEC-C26 and the Polymarket '50+ bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the December 2026 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a December 2026-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Cut >25bps' = any cut of more than 25bp; Polymarket '50+ bps decrease' = any cut of 26bp or more after rounding up. These agree on the 25bp grid and for a 37.5bp cut.",
    ],
  },
  {
    id: "fed-2026dec-c25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-26DEC-C25", groupId: "KXFEDDECISION", label: "Fed decision in Dec 2026? — Cut 25bps" },
    b: { venue: "polymarket", marketId: "77367448845023382525249480243608609306658725883285195065573683809293972009019", groupId: "0xf17ad24eb4ad57926495b114149c765b9b95bc286eadc91cbbfa901ceb10d0b8", label: "Will the Fed decrease interest rates by 25 bps after the December 2026 meeting?" },
    settlesAt: 1796860740000, // 2026-12-09T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the December 2026 meeting: Kalshi KXFEDDECISION-26DEC-C25 and the Polymarket '25 bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the December 2026 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a December 2026-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp cut is '25 bps decrease' on Polymarket (rounded up) but is not clearly 'Cut 25bps' on Kalshi. This is the main divergence for this bucket.",
    ],
  },
  {
    id: "fed-2026dec-h0",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-26DEC-H0", groupId: "KXFEDDECISION", label: "Fed decision in Dec 2026? — Fed maintains rate" },
    b: { venue: "polymarket", marketId: "42865728742506860386768556888821101266630139112044622335353850919229585308601", groupId: "0x723822eb2b143cee54c0bd7c1efba322b21f0051984c266df8879c394f1011c0", label: "Will there be no change in Fed interest rates after the December 2026 meeting?" },
    settlesAt: 1796860740000, // 2026-12-09T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the December 2026 meeting: Kalshi KXFEDDECISION-26DEC-H0 and the Polymarket 'No change' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the December 2026 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a December 2026-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "The cancellation/postponement clause above favours this bucket on Kalshi: an unscheduled delay resolves Kalshi H0 YES immediately, while Polymarket waits for a late statement.",
    ],
  },
  {
    id: "fed-2026dec-h25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-26DEC-H25", groupId: "KXFEDDECISION", label: "Fed decision in Dec 2026? — Hike 25bps" },
    b: { venue: "polymarket", marketId: "111662129652828266889360374468657435151479595863413519836161861837506140152890", groupId: "0x8a4196617dcb703e49d9bb36d3847bf6a75fd364dbd19f8d408ac944bf1a03d8", label: "Will the Fed increase interest rates by 25 bps after the December 2026 meeting?" },
    settlesAt: 1796860740000, // 2026-12-09T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the December 2026 meeting: Kalshi KXFEDDECISION-26DEC-H25 and the Polymarket '25 bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the December 2026 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a December 2026-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp hike is '25 bps increase' on Polymarket (rounded up) but is not clearly 'Hike 25bps' on Kalshi.",
    ],
  },
  {
    id: "fed-2026dec-h26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-26DEC-H26", groupId: "KXFEDDECISION", label: "Fed decision in Dec 2026? — Hike >25bps" },
    b: { venue: "polymarket", marketId: "35090254409399344650860070211816464534198960801264823587796928404808383727584", groupId: "0xa5f8a44504de30fa36fff2406b2b27b3d15476ed50448e4fc3ead4861d8a5e3e", label: "Will the Fed increase interest rates by 50+ bps after the December 2026 meeting?" },
    settlesAt: 1796860740000, // 2026-12-09T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the December 2026 meeting: Kalshi KXFEDDECISION-26DEC-H26 and the Polymarket '50+ bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the December 2026 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a December 2026-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Hike >25bps' vs Polymarket '50+ bps increase'. They agree on the grid. Kalshi rules_secondary: a 50bp hike resolves 'Hike >25bps' YES and 'Hike 25bps' NO.",
    ],
  },
  {
    id: "fed-2027jan-c26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27JAN-C26", groupId: "KXFEDDECISION", label: "Fed decision in Jan 2027? — Cut >25bps" },
    b: { venue: "polymarket", marketId: "45053521911672808043600263178798111402897730682087979734684574823004307023433", groupId: "0xfd0fb47daa40f79ed1bd8a0645d028c4583391b70860e4447f93b3b9fe797865", label: "Will the Fed decrease interest rates by 50+ bps after the January 2027 meeting?" },
    settlesAt: 1801112340000, // 2027-01-28T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the January 2027 meeting: Kalshi KXFEDDECISION-27JAN-C26 and the Polymarket '50+ bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the January 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a January 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Cut >25bps' = any cut of more than 25bp; Polymarket '50+ bps decrease' = any cut of 26bp or more after rounding up. These agree on the 25bp grid and for a 37.5bp cut.",
    ],
  },
  {
    id: "fed-2027jan-c25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27JAN-C25", groupId: "KXFEDDECISION", label: "Fed decision in Jan 2027? — Cut 25bps" },
    b: { venue: "polymarket", marketId: "55531205670373260499988385930313327116586167390725681551489621136380793885916", groupId: "0x0bbe79a986a3f84ea82ebe714159fcfaa488f80df878599e2cd9297ea57ee60f", label: "Will the Fed decrease interest rates by 25 bps after the January 2027 meeting?" },
    settlesAt: 1801112340000, // 2027-01-28T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the January 2027 meeting: Kalshi KXFEDDECISION-27JAN-C25 and the Polymarket '25 bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the January 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a January 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp cut is '25 bps decrease' on Polymarket (rounded up) but is not clearly 'Cut 25bps' on Kalshi. This is the main divergence for this bucket.",
    ],
  },
  {
    id: "fed-2027jan-h0",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27JAN-H0", groupId: "KXFEDDECISION", label: "Fed decision in Jan 2027? — Fed maintains rate" },
    b: { venue: "polymarket", marketId: "63563009510989471204377539732457086916124654411092982704760023438039220215330", groupId: "0xf6e7c89ec4b5d3c887ed9b70dfbcac9392e287367783ce475d32e8c16ed9f61c", label: "Will there be no change in Fed interest rates after the January 2027 meeting?" },
    settlesAt: 1801112340000, // 2027-01-28T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the January 2027 meeting: Kalshi KXFEDDECISION-27JAN-H0 and the Polymarket 'No change' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the January 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a January 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "The cancellation/postponement clause above favours this bucket on Kalshi: an unscheduled delay resolves Kalshi H0 YES immediately, while Polymarket waits for a late statement.",
    ],
  },
  {
    id: "fed-2027jan-h25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27JAN-H25", groupId: "KXFEDDECISION", label: "Fed decision in Jan 2027? — Hike 25bps" },
    b: { venue: "polymarket", marketId: "58421987972100586826330616250690474504359298033602990223828098109695719571344", groupId: "0x50642b28be893e8752649e9ae6d687558fc5dcfeeecd10713cf59ef6ea0edce4", label: "Will the Fed increase interest rates by 25 bps after the January 2027 meeting?" },
    settlesAt: 1801112340000, // 2027-01-28T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the January 2027 meeting: Kalshi KXFEDDECISION-27JAN-H25 and the Polymarket '25 bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the January 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a January 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp hike is '25 bps increase' on Polymarket (rounded up) but is not clearly 'Hike 25bps' on Kalshi.",
    ],
  },
  {
    id: "fed-2027jan-h26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27JAN-H26", groupId: "KXFEDDECISION", label: "Fed decision in Jan 2027? — Hike >25bps" },
    b: { venue: "polymarket", marketId: "42452047366442275682382090045397807109079755041679563479952649068752467853296", groupId: "0x21cd6160d9de634104b719d50afa4a8ebfa3d0cd10609bf752c77b66f7bbd6a7", label: "Will the Fed increase interest rates by 50+ bps after the January 2027 meeting?" },
    settlesAt: 1801112340000, // 2027-01-28T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the January 2027 meeting: Kalshi KXFEDDECISION-27JAN-H26 and the Polymarket '50+ bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the January 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a January 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Hike >25bps' vs Polymarket '50+ bps increase'. They agree on the grid. Kalshi rules_secondary: a 50bp hike resolves 'Hike >25bps' YES and 'Hike 25bps' NO.",
    ],
  },
  {
    id: "fed-2027mar-c26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27MAR-C26", groupId: "KXFEDDECISION", label: "Fed decision in Mar 2027? — Cut >25bps" },
    b: { venue: "polymarket", marketId: "72612704312923885299068186217617859425932305660495725868557341241641879185967", groupId: "0x7bb48add7156e9b385622245a0a6f6e816d34e746ca76a99b07e25b73b416aa6", label: "Will the Fed decrease interest rates by 50+ bps after the March 2027 meeting?" },
    settlesAt: 1805342340000, // 2027-03-18T03:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the March 2027 meeting: Kalshi KXFEDDECISION-27MAR-C26 and the Polymarket '50+ bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the March 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a March 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Cut >25bps' = any cut of more than 25bp; Polymarket '50+ bps decrease' = any cut of 26bp or more after rounding up. These agree on the 25bp grid and for a 37.5bp cut.",
    ],
  },
  {
    id: "fed-2027mar-c25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27MAR-C25", groupId: "KXFEDDECISION", label: "Fed decision in Mar 2027? — Cut 25bps" },
    b: { venue: "polymarket", marketId: "19781804393258198177641863164505049882400842598385213026395188425100058155396", groupId: "0x8139036a2e0b369bc65e1f85c7857e22b0b9345964f1fa225b772a82f555c0b5", label: "Will the Fed decrease interest rates by 25 bps after the March 2027 meeting?" },
    settlesAt: 1805342340000, // 2027-03-18T03:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the March 2027 meeting: Kalshi KXFEDDECISION-27MAR-C25 and the Polymarket '25 bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the March 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a March 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp cut is '25 bps decrease' on Polymarket (rounded up) but is not clearly 'Cut 25bps' on Kalshi. This is the main divergence for this bucket.",
    ],
  },
  {
    id: "fed-2027mar-h0",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27MAR-H0", groupId: "KXFEDDECISION", label: "Fed decision in Mar 2027? — Fed maintains rate" },
    b: { venue: "polymarket", marketId: "67062128334253757212001792228718415922525358311513927326764955603971264172359", groupId: "0x473aa7f3b03f4bcb2fec9481ab6116e25e0a2cfbfb6781c01386e611427efc92", label: "Will there be no change in Fed interest rates after the March 2027 meeting?" },
    settlesAt: 1805342340000, // 2027-03-18T03:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the March 2027 meeting: Kalshi KXFEDDECISION-27MAR-H0 and the Polymarket 'No change' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the March 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a March 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "The cancellation/postponement clause above favours this bucket on Kalshi: an unscheduled delay resolves Kalshi H0 YES immediately, while Polymarket waits for a late statement.",
    ],
  },
  {
    id: "fed-2027mar-h25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27MAR-H25", groupId: "KXFEDDECISION", label: "Fed decision in Mar 2027? — Hike 25bps" },
    b: { venue: "polymarket", marketId: "13476507927314734838219675133168494984211470927473653618849401778599658635351", groupId: "0xb1a8312921fde446e0a20c3c0a4f84add9b481e9ea720a638205fe3ebc94f581", label: "Will the Fed increase interest rates by 25 bps after the March 2027 meeting?" },
    settlesAt: 1805342340000, // 2027-03-18T03:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the March 2027 meeting: Kalshi KXFEDDECISION-27MAR-H25 and the Polymarket '25 bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the March 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a March 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp hike is '25 bps increase' on Polymarket (rounded up) but is not clearly 'Hike 25bps' on Kalshi.",
    ],
  },
  {
    id: "fed-2027mar-h26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27MAR-H26", groupId: "KXFEDDECISION", label: "Fed decision in Mar 2027? — Hike >25bps" },
    b: { venue: "polymarket", marketId: "115114969196966667519205977980706789734017669094663501947524890722319165940471", groupId: "0x68c657018c77e98e182e92faf4c6d28a4bff2cf603a9ba8bf94f2a03c26d05e7", label: "Will the Fed increase interest rates by 50+ bps after the March 2027 meeting?" },
    settlesAt: 1805342340000, // 2027-03-18T03:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the March 2027 meeting: Kalshi KXFEDDECISION-27MAR-H26 and the Polymarket '50+ bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the March 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a March 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Hike >25bps' vs Polymarket '50+ bps increase'. They agree on the grid. Kalshi rules_secondary: a 50bp hike resolves 'Hike >25bps' YES and 'Hike 25bps' NO.",
    ],
  },
  {
    id: "fed-2027apr-c26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27APR-C26", groupId: "KXFEDDECISION", label: "Fed decision in Apr 2027? — Cut >25bps" },
    b: { venue: "polymarket", marketId: "40975492362534065384445375184930755740276665733716606910761176570257872622431", groupId: "0x29bac54c808714e8cd14cb6f3624e7c37540709069cb942264b56b874ec3c0cc", label: "Will the Fed decrease interest rates by 50+ bps after the April 2027 meeting?" },
    settlesAt: 1808956740000, // 2027-04-28T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the April 2027 meeting: Kalshi KXFEDDECISION-27APR-C26 and the Polymarket '50+ bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the April 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a April 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Cut >25bps' = any cut of more than 25bp; Polymarket '50+ bps decrease' = any cut of 26bp or more after rounding up. These agree on the 25bp grid and for a 37.5bp cut.",
    ],
  },
  {
    id: "fed-2027apr-c25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27APR-C25", groupId: "KXFEDDECISION", label: "Fed decision in Apr 2027? — Cut 25bps" },
    b: { venue: "polymarket", marketId: "91364641252886208641596192895959608205022780880573644957377258156593193729304", groupId: "0xc863296c2162d2a51fc609d50b919364abafb9d6c05e7f6b39d7a052873bf22f", label: "Will the Fed decrease interest rates by 25 bps after the April 2027 meeting?" },
    settlesAt: 1808956740000, // 2027-04-28T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the April 2027 meeting: Kalshi KXFEDDECISION-27APR-C25 and the Polymarket '25 bps decrease' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the April 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a April 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp cut is '25 bps decrease' on Polymarket (rounded up) but is not clearly 'Cut 25bps' on Kalshi. This is the main divergence for this bucket.",
    ],
  },
  {
    id: "fed-2027apr-h0",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27APR-H0", groupId: "KXFEDDECISION", label: "Fed decision in Apr 2027? — Fed maintains rate" },
    b: { venue: "polymarket", marketId: "92199856198491275974466415643782357799240104314088671664656875045136906216387", groupId: "0xa55e6d0a127dc7f882b95cc8aa3027dc4846ba8a08a06a358f637cc03a6002ac", label: "Will there be no change in Fed interest rates after the April 2027 meeting?" },
    settlesAt: 1808956740000, // 2027-04-28T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the April 2027 meeting: Kalshi KXFEDDECISION-27APR-H0 and the Polymarket 'No change' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the April 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a April 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "The cancellation/postponement clause above favours this bucket on Kalshi: an unscheduled delay resolves Kalshi H0 YES immediately, while Polymarket waits for a late statement.",
    ],
  },
  {
    id: "fed-2027apr-h25",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27APR-H25", groupId: "KXFEDDECISION", label: "Fed decision in Apr 2027? — Hike 25bps" },
    b: { venue: "polymarket", marketId: "66397584046016765630746682613716092787022624785319248883504748528086365032455", groupId: "0x69032c7492764e828a8ed90122aacb1a768ff155811e1c34a056e07d4a58dbcd", label: "Will the Fed increase interest rates by 25 bps after the April 2027 meeting?" },
    settlesAt: 1808956740000, // 2027-04-28T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the April 2027 meeting: Kalshi KXFEDDECISION-27APR-H25 and the Polymarket '25 bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the April 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a April 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: a 1-24bp hike is '25 bps increase' on Polymarket (rounded up) but is not clearly 'Hike 25bps' on Kalshi.",
    ],
  },
  {
    id: "fed-2027apr-h26",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFEDDECISION-27APR-H26", groupId: "KXFEDDECISION", label: "Fed decision in Apr 2027? — Hike >25bps" },
    b: { venue: "polymarket", marketId: "87111392629200251821241512983323141112564029898919169563335739701658247628265", groupId: "0xaaf1a74fa134a36e8ea4c4bf927081d63d4d3900b18b626368217c03696143c0", label: "Will the Fed increase interest rates by 50+ bps after the April 2027 meeting?" },
    settlesAt: 1808956740000, // 2027-04-28T23:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Both are buckets of the FOMC rate decision at the April 2027 meeting: Kalshi KXFEDDECISION-27APR-H26 and the Polymarket '50+ bps increase' bracket. Both source the FOMC statement. Both bucket sets are mutually exclusive.",
    resolutionDifferences: [
      "Off-grid move: Polymarket rounds any change UP to the nearest 25bp before bucketing (a 12.5bp move counts as 25bp; 37.5bp counts as '50+'). Kalshi's buckets are 'Cut/Hike 25bps' (exact) and '>25bps'; the API rules do not say where a 1-24bp move goes, so the Kalshi set is not provably exhaustive for sub-25bp moves.",
      "Cancelled/postponed meeting: Kalshi resolves 'Fed maintains rate' YES if the April 2027 meeting 'is canceled and does not occur on its scheduled date'. Polymarket waits until the end date of the NEXT scheduled meeting for a April 2027-meeting statement and only then defaults to 'No change'. A one-day postponement followed by a move resolves the venues differently.",
      "Reference quantity: Polymarket explicitly uses the change in the UPPER bound of the target range versus the level prior to the meeting. Kalshi's rules_primary only says 'does a Cut/Hike of Xbps on <date>' (the contract-terms PDF on assets.kalshi.com was not reachable from this environment). A change in the width of the range, or a move of only one bound, could be treated differently.",
      "Kalshi's API rules text for the '>25bps' buckets has the '>' stripped ('Cut of   25bps'). The yes_sub_title and the rules_secondary example ('a 50bp hike resolves Hike >25bps to Yes') make the intent clear, but the literal rules_primary text is malformed.",
      "Timing: Kalshi stops trading at 1:59pm ET, before the 2:00pm statement, and expects to settle at 2:05pm ET. Polymarket keeps trading through the statement until the market is resolved, so post-statement Polymarket prints have no live Kalshi counterpart.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Bucket mapping: Kalshi 'Hike >25bps' vs Polymarket '50+ bps increase'. They agree on the grid. Kalshi rules_secondary: a 50bp hike resolves 'Hike >25bps' YES and 'Hike 25bps' NO.",
    ],
  },
  {
    id: "fed-2026dec-anyhike",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFED-26DEC-T4.00", groupId: "KXFED", label: "Fed funds rate after Dec 2026 meeting? — Above 4.00%" },
    b: { venue: "polymarket", marketId: "834988939366537589681339435844742816680296103724655311351481456389958777625", groupId: "0x9b1a03b41a1a68c209e9c3caf3d8af3f878420d6dbe8cb8afffd66049e73b114", label: "Another Fed rate hike in 2026?" },
    settlesAt: 1796878740000, // 2026-12-10T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Polymarket 'Another Fed rate hike in 2026?' (any upper-bound increase from Sep 17, 2026 through the December meeting) vs Kalshi 'upper bound > 4.00% after the Dec 9, 2026 meeting'. As of 2026-12-01 the upper bound is 4.00%: KXFED T4.00 is about 98% and KXFEDDECISION-26DEC H25+H26 is about 98%. Both therefore pay iff the Fed raises the upper bound by the end of the December meeting.",
    resolutionDifferences: [
      "This equivalence depends on the starting level. If the Fed cuts intermeeting before Dec 9 and then hikes back to 4.00% at the meeting, Polymarket resolves YES (a hike occurred) but Kalshi resolves NO (not above 4.00%). An intermeeting hike before Dec 9 resolves Polymarket YES even with a December hold. Kalshi is YES in that case too, because the level stays above 4.00%.",
      "Polymarket allows 'a consensus of credible reporting' as a secondary source. Kalshi uses the upper bound published on federalreserve.gov.",
      "Kalshi KXFED expires at 'the first 2:05 PM ET following the release of a Federal Reserve statement for the Dec 9 meeting OR one week following the last day of that meeting'. Polymarket 'may not resolve NO until the Fed has released its December decision'. Without a statement, Kalshi resolves on the published level a week later, while Polymarket has no hard deadline other than its end date.",
      "Kalshi stops trading at 1:55pm ET on Dec 9.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-endrate-ge450",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXFED-26DEC-T4.25", groupId: "KXFED", label: "Fed funds rate after Dec 2026 meeting? — Above 4.25%" },
    b: { venue: "polymarket", marketId: "44956651579513700220045051729687627381715616102744183825397331989105273067709", groupId: "0x3d20f26deb9b9cc7e24e5e06c10234a722d93bac095ce1105c59b44b503078d7", label: "Will the upper bound of the target federal funds rate be ≥ 4.5% at the end of 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Polymarket 'Fed rate at end of 2026: ≥4.5%' resolves on the upper bound AFTER the December 2026 FOMC meeting, not on Dec 31. Kalshi KXFED-26DEC T4.25 resolves on 'upper bound > 4.25% following the Dec 9 meeting'. On the 25bp grid, >4.25 and ≥4.50 are the same.",
    resolutionDifferences: [
      "Rounding: Polymarket rounds the upper bound to the nearest 25bp, with exact midpoints rounded away from zero (4.375% -> 4.5%). Kalshi compares the raw value to 4.25%. Both say YES for 4.375%. A 4.30% upper bound (off-grid) would be NO on Polymarket (rounds to 4.25%) and YES on Kalshi.",
      "No decision: Polymarket uses the upper bound in effect on Dec 31, 2026 11:59pm ET if no December decision is issued by then. Kalshi expires one week after the meeting date.",
      "Despite its title, the Polymarket market ignores intermeeting moves between the December meeting and Dec 31 (unless the meeting produced no decision).",
      "Polymarket is a negRisk multi-bucket market (15 buckets). The ≥4.5% bucket is the top tail. Kalshi T4.25 is a standalone threshold.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-cutcount-0",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATECUTCOUNT-26DEC31-T0", groupId: "KXRATECUTCOUNT", label: "Number of rate cuts in 2026? — Exactly 0 cuts" },
    b: { venue: "polymarket", marketId: "12403602920039269077597917340921667997547115084613238528792639013246536343316", groupId: "0xd4e77ba6f29fc093509d24f508631abd445ecf506bbdc9c4c80e60256a318527", label: "Will no Fed rate cuts happen in 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 0 25bp rate cut(s) in calendar 2026 on both venues. Each counts a 50bp cut as 2, and emergency cuts count. With no cuts so far in 2026, the only live risk is a Dec 9 or intermeeting cut.",
    resolutionDifferences: [
      "Sub-25bp cuts: Polymarket counts a cut of 1-24bp as one cut. Kalshi defines one cut as 25bp ('25bp cut is 1, 50bp cut is 2') and does not say how an off-grid cut counts.",
      "Window: both cover Jan 1 - Dec 31, 2026 and include emergency cuts. Polymarket stays open until Dec 31 11:59pm ET. Kalshi closes at 11:59pm ET Dec 31 but lists an expected expiration of Dec 31 15:00 UTC (10:00am ET), before its own close time. An emergency cut in the final hours could be handled differently.",
      "Polymarket resolves a strike NO early once more cuts have happened than the strike. Kalshi can close early too (can_close_early).",
      "Neither venue nets hikes against cuts. 2026 already had at least one hike.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-cutcount-1",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATECUTCOUNT-26DEC31-T1", groupId: "KXRATECUTCOUNT", label: "Number of rate cuts in 2026? — Exactly 1 cut" },
    b: { venue: "polymarket", marketId: "113379839734351069617987084078322474966003108854908079701423911002443710490196", groupId: "0x5e082f0b57f47a29044aa35b4c5658393122e659d5feae521c06b57cdd7f905c", label: "Will 1 Fed rate cut happen in 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 1 25bp rate cut(s) in calendar 2026 on both venues. Each counts a 50bp cut as 2, and emergency cuts count. With no cuts so far in 2026, the only live risk is a Dec 9 or intermeeting cut.",
    resolutionDifferences: [
      "Sub-25bp cuts: Polymarket counts a cut of 1-24bp as one cut. Kalshi defines one cut as 25bp ('25bp cut is 1, 50bp cut is 2') and does not say how an off-grid cut counts.",
      "Window: both cover Jan 1 - Dec 31, 2026 and include emergency cuts. Polymarket stays open until Dec 31 11:59pm ET. Kalshi closes at 11:59pm ET Dec 31 but lists an expected expiration of Dec 31 15:00 UTC (10:00am ET), before its own close time. An emergency cut in the final hours could be handled differently.",
      "Polymarket resolves a strike NO early once more cuts have happened than the strike. Kalshi can close early too (can_close_early).",
      "Neither venue nets hikes against cuts. 2026 already had at least one hike.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-cutcount-2",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATECUTCOUNT-26DEC31-T2", groupId: "KXRATECUTCOUNT", label: "Number of rate cuts in 2026? — Exactly 2 cuts" },
    b: { venue: "polymarket", marketId: "72535544017897924722695722172278828562733090748474862987195303914909938482758", groupId: "0xe0d9f508a249e0070db06eb7d1e1fb17eb23c963f6fb722c4c3f81e23240c1cd", label: "Will 2 Fed rate cuts happen in 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 2 25bp rate cut(s) in calendar 2026 on both venues. Each counts a 50bp cut as 2, and emergency cuts count. With no cuts so far in 2026, the only live risk is a Dec 9 or intermeeting cut.",
    resolutionDifferences: [
      "Sub-25bp cuts: Polymarket counts a cut of 1-24bp as one cut. Kalshi defines one cut as 25bp ('25bp cut is 1, 50bp cut is 2') and does not say how an off-grid cut counts.",
      "Window: both cover Jan 1 - Dec 31, 2026 and include emergency cuts. Polymarket stays open until Dec 31 11:59pm ET. Kalshi closes at 11:59pm ET Dec 31 but lists an expected expiration of Dec 31 15:00 UTC (10:00am ET), before its own close time. An emergency cut in the final hours could be handled differently.",
      "Polymarket resolves a strike NO early once more cuts have happened than the strike. Kalshi can close early too (can_close_early).",
      "Neither venue nets hikes against cuts. 2026 already had at least one hike.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-hikecount-1",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATEHIKE-2026-1", groupId: "KXRATEHIKE", label: "Number of rate hikes in 2026? — Exactly 1" },
    b: { venue: "polymarket", marketId: "10794185539938166264529978232135935848891793868408465101932418600198129428212", groupId: "0x9db8905bffc0df478b336591504245614c631976329df65efd7609f32167a693", label: "Will 1 Fed rate hike happen in 2026?" },
    settlesAt: 1798988400000, // 2027-01-03T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 1 rate hike(s) in calendar 2026, counted in 25bp units on both venues. The current state (one hike so far, about 93% chance of a December 25bp hike) makes '2' the favoured bucket on both.",
    resolutionDifferences: [
      "Off-grid hikes: Kalshi defines 1-25bp = 1 hike, 26-50bp = 2 and 51-75bp = 3, which is a ceiling. Polymarket counts 1-24bp as one hike but gives no rule for 26-49bp (for example 37.5bp). Kalshi counts that as 2 hikes; Polymarket is ambiguous.",
      "Top bucket structure differs: Kalshi has 'At least 4' (KXRATEHIKE-2026-4PLUS), while Polymarket has separate '4' and '5+' buckets. Kalshi has no '0' market (Polymarket's '0' already resolved NO).",
      "Kalshi closes and expects to settle on Jan 3, 2027 15:00 UTC. Polymarket's per-market endDate is Dec 31, 2026 23:59 UTC.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-hikecount-2",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATEHIKE-2026-2", groupId: "KXRATEHIKE", label: "Number of rate hikes in 2026? — Exactly 2" },
    b: { venue: "polymarket", marketId: "70385825801885444256285726169277138144171910910615374854814345084550291704671", groupId: "0xff8ae213f43c3c61299bafb0b153b45d6e112f515601b71b59816de6908321f4", label: "Will 2 Fed rate hikes happen in 2026?" },
    settlesAt: 1798988400000, // 2027-01-03T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 2 rate hike(s) in calendar 2026, counted in 25bp units on both venues. The current state (one hike so far, about 93% chance of a December 25bp hike) makes '2' the favoured bucket on both.",
    resolutionDifferences: [
      "Off-grid hikes: Kalshi defines 1-25bp = 1 hike, 26-50bp = 2 and 51-75bp = 3, which is a ceiling. Polymarket counts 1-24bp as one hike but gives no rule for 26-49bp (for example 37.5bp). Kalshi counts that as 2 hikes; Polymarket is ambiguous.",
      "Top bucket structure differs: Kalshi has 'At least 4' (KXRATEHIKE-2026-4PLUS), while Polymarket has separate '4' and '5+' buckets. Kalshi has no '0' market (Polymarket's '0' already resolved NO).",
      "Kalshi closes and expects to settle on Jan 3, 2027 15:00 UTC. Polymarket's per-market endDate is Dec 31, 2026 23:59 UTC.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-hikecount-3",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATEHIKE-2026-3", groupId: "KXRATEHIKE", label: "Number of rate hikes in 2026? — Exactly 3" },
    b: { venue: "polymarket", marketId: "96438150989152816621131326427517681181218251574081190345298122880398707966442", groupId: "0x3a2bbd8defe7f688106ed3d18ce823181d86204f50504c5cfe77342ab826b37f", label: "Will 3 Fed rate hikes happen in 2026?" },
    settlesAt: 1798988400000, // 2027-01-03T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Exactly 3 rate hike(s) in calendar 2026, counted in 25bp units on both venues. The current state (one hike so far, about 93% chance of a December 25bp hike) makes '2' the favoured bucket on both.",
    resolutionDifferences: [
      "Off-grid hikes: Kalshi defines 1-25bp = 1 hike, 26-50bp = 2 and 51-75bp = 3, which is a ceiling. Polymarket counts 1-24bp as one hike but gives no rule for 26-49bp (for example 37.5bp). Kalshi counts that as 2 hikes; Polymarket is ambiguous.",
      "Top bucket structure differs: Kalshi has 'At least 4' (KXRATEHIKE-2026-4PLUS), while Polymarket has separate '4' and '5+' buckets. Kalshi has no '0' market (Polymarket's '0' already resolved NO).",
      "Kalshi closes and expects to settle on Jan 3, 2027 15:00 UTC. Polymarket's per-market endDate is Dec 31, 2026 23:59 UTC.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "fed-2026-anycut",
    topic: "fed",
    a: { venue: "kalshi", marketId: "KXRATECUT-26DEC31", groupId: "KXRATECUT", label: "Fed rate cut before 2027? — Cuts" },
    b: { venue: "polymarket", marketId: "85002355202646770038788297383084634166875614093071220064343011133051368772502", groupId: "0xc60022fe066abd6f96c375adb09f38d92c4931f09c10b805354581b4e5465e93", label: "Fed rate cut by December 2026 meeting?" },
    settlesAt: 1801198740000, // 2027-01-29T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Will the Fed cut at all? Kalshi 'Fed rate cut before 2027' (any cut from Feb 26 to Dec 31, 2026) vs Polymarket 'Fed rate cut by December 2026 meeting' (any upper-bound decrease from Dec 16, 2025 to the end of the Dec 2026 meeting). No cut has happened in either window so far.",
    resolutionDifferences: [
      "Different end dates: an emergency cut between the end of the Dec 9 meeting and Dec 31 resolves Kalshi YES and Polymarket NO.",
      "Different start dates (Dec 16, 2025 vs Feb 26, 2026) no longer matter: both markets are still open, so no cut happened in either window.",
      "Kalshi refers to the 'target federal funds rate range'. Polymarket specifies the upper bound and allows credible reporting as a source.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026nov-mom-le-m0.3",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPI-26NOV-T-0.3", groupId: "KXCPI", label: "CPI in November — Above -0.3%" },
    b: { venue: "polymarket", marketId: "67750187873238459282152606834632934705986622871248084653219749501765349671051", groupId: "0xf814181c2e634ef265ccf2ecadb4989815d364a1efb6d2832e9735de22af7f82", label: "Will November 2026 CPI MoM be -0.3% or lower?", inverted: true },
    settlesAt: 1796965140000, // 2026-12-11T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): headline CPI-U MoM (SA) of -0.3% or lower = NOT(Kalshi 'above -0.3%'). Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Inverted pair: Polymarket YES corresponds to Kalshi NO.",
    ],
  },
  {
    id: "cpi-2026nov-mom-ge0.6",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPI-26NOV-T0.5", groupId: "KXCPI", label: "CPI in November — Above 0.5%" },
    b: { venue: "polymarket", marketId: "6414911763886675489075962975239979727652612372210724125587700105095807756099", groupId: "0x16a6364054e4f3235f58f9d5495d967886d2d59dffc6e555843bc6e68a173f00", label: "Will November 2026 CPI MoM be 0.6% or higher?" },
    settlesAt: 1796965140000, // 2026-12-11T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): headline CPI-U MoM (SA) of 0.6% or higher = Kalshi 'above 0.5%'. Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026nov-yoy-le3.3",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPIYOY-26NOV-T3.3", groupId: "KXCPIYOY", label: "CPI YoY in November — Above 3.3%" },
    b: { venue: "polymarket", marketId: "42598461525817146792953952193813644928334698325321505460685085428993863996611", groupId: "0xf05d0481004c474391723b5d9ef037293706a1cac78209e811214295bbf8a3f8", label: "Will annual inflation be 3.3% or less in November?", inverted: true },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): headline CPI-U 12-month change (NSA) of 3.3% or lower = NOT(Kalshi 'above 3.3%'). Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Inverted pair: Polymarket YES corresponds to Kalshi NO.",
    ],
  },
  {
    id: "cpi-2026nov-yoy-ge4.4",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPIYOY-26NOV-T4.3", groupId: "KXCPIYOY", label: "CPI YoY in November — Above 4.3%" },
    b: { venue: "polymarket", marketId: "42216614686180139158534522895261674263700810353377112459299892120812130247194", groupId: "0xe841732b7c131eba80755db22d6935d5fbf45db4370160b6076854394b8001a3", label: "Will annual inflation be 4.4% or more in November?" },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): headline CPI-U 12-month change of 4.4% or more = Kalshi 'above 4.3%'. Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026nov-coremom-le0.1",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPICORE-26NOV-T0.1", groupId: "KXCPICORE", label: "Core CPI in November — Above 0.1%" },
    b: { venue: "polymarket", marketId: "16010037087561490538815707700295477873438978282901256896007485814268384206473", groupId: "0x694c122cbbe70ab7dbb1766533cf379bfb320bb7ed7979434d8a39192e52d972", label: "Will November 2026 Core CPI MoM be 0.1% or lower?", inverted: true },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): core CPI MoM (SA) of 0.1% or lower = NOT(Kalshi 'above 0.1%'). Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Inverted pair: Polymarket YES corresponds to Kalshi NO.",
    ],
  },
  {
    id: "cpi-2026nov-coremom-ge0.7",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPICORE-26NOV-T0.6", groupId: "KXCPICORE", label: "Core CPI in November — Above 0.6%" },
    b: { venue: "polymarket", marketId: "80361294430303560679610574454575007906540125713125594583082964566257994573099", groupId: "0x034c27c15b5637c6a54aa1809780f862e585ed48107fdd1030bce3ec2fdd27ec", label: "Will November 2026 Core CPI MoM be 0.7% or higher?" },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): core CPI MoM of 0.7% or more = Kalshi 'above 0.6%'. Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026nov-coreyoy-le2.3",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPICOREYOY-26NOV-T2.3", groupId: "KXCPICOREYOY", label: "Core CPI YoY in November — Above 2.3%" },
    b: { venue: "polymarket", marketId: "5184399289502067999701119910850180259581544375717620370647171034503551484303", groupId: "0x06718412d94544a5e6f4b81e2396d39de85fdaa7e4dad4d615cf6dd83b2860e6", label: "Will November 2026 Core CPI YoY be 2.3% or lower?", inverted: true },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): core CPI 12-month change of 2.3% or lower = NOT(Kalshi 'above 2.3%'). Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Inverted pair: Polymarket YES corresponds to Kalshi NO.",
    ],
  },
  {
    id: "cpi-2026nov-coreyoy-ge3.2",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXCPICOREYOY-26NOV-T3.1", groupId: "KXCPICOREYOY", label: "Core CPI YoY in November — Above 3.1%" },
    b: { venue: "polymarket", marketId: "67126055993879375905398532247813719037441183857529609487027849856668188536601", groupId: "0x7cc5be9d526c86438c7f3486fcdf895b5476ba6d0869c21b07f2ca4b7f0edec7", label: "Will November 2026 Core CPI YoY be 3.2% or higher?" },
    settlesAt: 1796914800000, // 2026-12-10T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 CPI (BLS release scheduled Dec 10, 2026 8:30am ET): core CPI 12-month change of 3.2% or more = Kalshi 'above 3.1%'. Only the Polymarket TAIL buckets map one-to-one onto a single Kalshi threshold. Inner Polymarket buckets equal differences of two Kalshi strikes, so they are spreads rather than pairs.",
    resolutionDifferences: [
      "Same series and precision on both venues: the BLS initial-release value at one decimal. Later revisions are ignored by both.",
      "Delayed or cancelled release: Kalshi extends expiration to the sooner of the release or six months after a federal shutdown ends. Polymarket stays open until the next scheduled CPI release and then resolves using the MOST RECENT PREVIOUS MONTH with data. A cancelled print (as happened with October 2025 CPI) would resolve the venues on different numbers.",
      "Kalshi stops trading at 8:29am ET (8:25am for core CPI) on release day. Polymarket keeps trading until resolution.",
      "Liquidity: Polymarket CPI bucket books are thin (about $2k-$15k liquidity per bucket), while Kalshi strikes carry $10k-$300k of open interest.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026max-gt4.5",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXHIGHINFLATION-26DEC-T4.5", groupId: "KXHIGHINFLATION", label: "How high will CPI get this year? — Above 4.5%" },
    b: { venue: "polymarket", marketId: "74673761985513157199971989678705947308950428080518161992747749503329915181832", groupId: "0xf4a457c3a455917897fd89aa7d1cea256a8b325eded3c05c7ff771c948fbeaad", label: "Will inflation reach more than 4.5% in 2026?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Max 12-month CPI in 2026 above 4.5%. The strike inclusivity matches (strictly above 4.5%, i.e. a one-decimal print of 4.6% or more), but the set of prints covered differs.",
    resolutionDifferences: [
      "Coverage: Polymarket covers reference months Jan-Dec 2026, including the December 2026 CPI released in mid-January 2027, and waits for it. Kalshi KXHIGHINFLATION ('any CPI YoY report ... for 2026') closes on Jan 1, 2027 13:29 UTC and expects to settle the same day. It cannot include the December 2026 print and plausibly counts reports released during 2026 (Dec 2025 - Nov 2026 data). A 4.6%+ December 2026 print resolves Polymarket YES and Kalshi NO.",
      "Polymarket ignores revisions once the December report is out, and resolves on available data if the December report is not out by Jan 31, 2027.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "cpi-2026max-ge4.5-vs-gt4.5",
    topic: "cpi",
    a: { venue: "kalshi", marketId: "KXLCPIMAXYOY-27-P4.5", groupId: "KXLCPIMAXYOY", label: "How high will inflation get this year? — At least 4.5%" },
    b: { venue: "polymarket", marketId: "74673761985513157199971989678705947308950428080518161992747749503329915181832", groupId: "0xf4a457c3a455917897fd89aa7d1cea256a8b325eded3c05c7ff771c948fbeaad", label: "Will inflation reach more than 4.5% in 2026?" },
    settlesAt: 1802617200000, // 2027-02-14T15:00:00Z
    resolution: "materially_different",
    rationale: "Control pair: the titles look identical ('how high will inflation get in 2026') but the strikes differ. Kalshi's is AT LEAST 4.5%, Polymarket's is GREATER THAN 4.5%.",
    resolutionDifferences: [
      "Strike inclusivity: a maximum one-decimal print of exactly 4.5% resolves Kalshi 'At least 4.5%' YES and Polymarket 'Above 4.5%' NO. With the max print so far around 4.1-4.2%, 4.5% is the next print to watch, so this boundary carries real probability mass.",
      "Kalshi KXLCPIMAXYOY closes Feb 14, 2027, so it includes the December 2026 print. Coverage matches Polymarket better than KXHIGHINFLATION does.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "jobs-2026nov-nfp-ge150k",
    topic: "jobs",
    a: { venue: "kalshi", marketId: "KXPAYROLLS-26NOV-T150000", groupId: "KXPAYROLLS", label: "Jobs numbers in Nov 2026? — Above 150,000" },
    b: { venue: "polymarket", marketId: "42000379868164033957985464284537855152988431229764114579985338498707501888755", groupId: "0xd1c3097702a0ff54e12c5edbaa232d63212982c9f495e797ab699e46d7be5618", label: "Will the US add at least 150k jobs in November?" },
    settlesAt: 1796396400000, // 2026-12-04T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 nonfarm payroll change of at least 150k (Employment Situation release Dec 4, 2026 8:30am ET).",
    resolutionDifferences: [
      "Both venues use the BLS Employment Situation initial release. Revisions are ignored by Polymarket explicitly; Kalshi implicitly uses the first published value.",
      "Delayed release: Polymarket resolves on the LAST AVAILABLE MONTH if the November data are not out by the time the next month's report is scheduled. Kalshi's API rules have no such fallback (KXU3 rules_secondary is empty; KXPAYROLLS only says it closes at 8:29am ET on the expected release date), so a delayed or cancelled report can resolve the venues differently. A government-shutdown market for Dec 12 trades at about 22%.",
      "Kalshi stops trading at 8:29am ET on release day. Polymarket trades until resolution.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Boundary: Polymarket resolves an exact boundary value to the higher bracket, so exactly +150,000 is '150k+' YES. Kalshi requires 'above 150000', so exactly 150,000 is NO. BLS publishes the headline in thousands, so an exact 150k print is possible, with roughly 0.5-1% probability.",
    ],
  },
  {
    id: "jobs-2026nov-u3-le3.8",
    topic: "jobs",
    a: { venue: "kalshi", marketId: "KXU3-26NOV-T3.8", groupId: "KXU3", label: "Unemployment in November — Above 3.8%" },
    b: { venue: "polymarket", marketId: "16892811207851052043580172189214901406359027284725130305499062034369997604912", groupId: "0x05c8f1a8220b850db592a4bedc6424f704096fd624d5fbee86beda78becb9e73", label: "Will the November 2026 unemployment rate be ≤3.8%?", inverted: true },
    settlesAt: 1796396400000, // 2026-12-04T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 U-3 unemployment rate (SA, one decimal) of 3.8% or lower = NOT(Kalshi 'above 3.8%').",
    resolutionDifferences: [
      "Both venues use the BLS Employment Situation initial release. Revisions are ignored by Polymarket explicitly; Kalshi implicitly uses the first published value.",
      "Delayed release: Polymarket resolves on the LAST AVAILABLE MONTH if the November data are not out by the time the next month's report is scheduled. Kalshi's API rules have no such fallback (KXU3 rules_secondary is empty; KXPAYROLLS only says it closes at 8:29am ET on the expected release date), so a delayed or cancelled report can resolve the venues differently. A government-shutdown market for Dec 12 trades at about 22%.",
      "Kalshi stops trading at 8:29am ET on release day. Polymarket trades until resolution.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Inverted pair: Polymarket YES corresponds to Kalshi NO.",
    ],
  },
  {
    id: "jobs-2026nov-u3-ge4.6",
    topic: "jobs",
    a: { venue: "kalshi", marketId: "KXU3-26NOV-T4.5", groupId: "KXU3", label: "Unemployment in November — Above 4.5%" },
    b: { venue: "polymarket", marketId: "51237916473358386006895102978580948028155383500983340386648939052284306881293", groupId: "0xb198f68d01327a02f2b2afb5e67b93c4cd7da34955912faf4efff2e1ae25b987", label: "Will the November 2026 unemployment rate be ≥4.6%?" },
    settlesAt: 1796396400000, // 2026-12-04T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "November 2026 U-3 unemployment rate of 4.6% or higher = Kalshi 'above 4.5%'.",
    resolutionDifferences: [
      "Both venues use the BLS Employment Situation initial release. Revisions are ignored by Polymarket explicitly; Kalshi implicitly uses the first published value.",
      "Delayed release: Polymarket resolves on the LAST AVAILABLE MONTH if the November data are not out by the time the next month's report is scheduled. Kalshi's API rules have no such fallback (KXU3 rules_secondary is empty; KXPAYROLLS only says it closes at 8:29am ET on the expected release date), so a delayed or cancelled report can resolve the venues differently. A government-shutdown market for Dec 12 trades at about 22%.",
      "Kalshi stops trading at 8:29am ET on release day. Polymarket trades until resolution.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "jobs-2026-u3max-5.0",
    topic: "jobs",
    a: { venue: "kalshi", marketId: "KXU3MAX-27-5", groupId: "KXU3MAX", label: "How high will unemployment get in 2026? — Above 5%" },
    b: { venue: "polymarket", marketId: "108683340244272797423903928139400863604636305580987691842877673995933500284505", groupId: "0xf7cb64502151bde17648b90f53abc3e5338b4193d14a636e225dffcb245b5c16", label: "Will US unemployment reach at least 5.0% in 2026?" },
    settlesAt: 1801457940000, // 2027-02-01T04:59:00Z
    resolution: "materially_different",
    rationale: "Control pair: 'how high will unemployment get in 2026' at 5%. Kalshi requires ABOVE 5% (a print of 5.1% or more). Polymarket requires 'greater than or equal to' 5.0%.",
    resolutionDifferences: [
      "Strike inclusivity: a maximum monthly U-3 print of exactly 5.0% resolves Polymarket YES and Kalshi NO. None of Kalshi's KXU3MAX strikes (4.5, 4.8, 5, 5.5, ...) lines up with a Polymarket strike under matching inclusivity.",
      "Both cover reference months Jan-Dec 2026. The December report is due Jan 8, 2027. Polymarket resolves on available reports if the December report is not out by Jan 31, 2027.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "gdp-2026q4-lt1.5",
    topic: "other",
    a: { venue: "kalshi", marketId: "KXGDP-27JAN28-T1.5", groupId: "KXGDP", label: "US real GDP growth in Q4 2026? — Above 1.5%" },
    b: { venue: "polymarket", marketId: "61417402314939856901253269226720313823944777313665834108500211280759566160038", groupId: "0x89cd8fe528778f10755051d59509130c79a081fb1d63d431540f5aa97e11ccee", label: "Will US GDP growth in Q4 2026 be less than 1.5%?", inverted: true },
    settlesAt: 1801198740000, // 2027-01-29T04:59:00Z
    resolution: "materially_different",
    rationale: "Control pair: Q4 2026 real GDP (BEA advance estimate, SAAR, due Jan 28, 2027) below 1.5% vs NOT(Kalshi 'above 1.5%'). This looks like a clean complement, but it fails at the boundary.",
    resolutionDifferences: [
      "Boundary hole: a print of exactly 1.5% resolves Kalshi 'above 1.5' NO, so the inverted leg pays, while Polymarket '<1.5%' is NO (exact boundary values go to the higher bracket, '1.5% to 2.0%'). BEA publishes one decimal, so P(exactly 1.5) is roughly 3-6%. That is far too large to call this equivalent.",
      "Missing advance estimate: Polymarket falls back to the first official estimate, then to the previous quarter. Kalshi expires 3 months after the expected release date.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "gdp-2026q4-ge4.0",
    topic: "other",
    a: { venue: "kalshi", marketId: "KXGDP-27JAN28-T4.0", groupId: "KXGDP", label: "US real GDP growth in Q4 2026? — Above 4.0%" },
    b: { venue: "polymarket", marketId: "15791869181628167495650373808119172170254873042135197751375289086261352710412", groupId: "0xd2b5700c63fc04639f33041c0e635a890ec32365502e2b7c3eef80383e622235", label: "Will US GDP growth in Q4 2026 be greater than 4.0%?" },
    settlesAt: 1801198740000, // 2027-01-29T04:59:00Z
    resolution: "materially_different",
    rationale: "Control pair: Q4 2026 GDP at or above 4.0% (Polymarket) vs strictly above 4.0% (Kalshi).",
    resolutionDifferences: [
      "Boundary: an advance estimate of exactly 4.0% resolves Polymarket '≥4.0%' YES (exact boundaries go to the higher bracket; the question text says 'greater than 4.0%' but the bucket label and tie rule say ≥) and Kalshi 'above 4.0%' NO. P(exactly 4.0) is roughly 3-6%.",
      "The Polymarket question wording ('greater than 4.0%') conflicts with its bucket label ('≥4.0%'), so there is UMA interpretation risk at the boundary.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "recession-2026",
    topic: "other",
    a: { venue: "kalshi", marketId: "KXRECSSNBER-26", groupId: "KXRECSSNBER", label: "Recession this year? — Starts" },
    b: { venue: "polymarket", marketId: "100379208559626151022751801118534484742123694725746262280150222742563282755057", groupId: "0xfdc73f10edf0266756686f35b5712cffa828b0940fc015e0426c76c934c2105d", label: "US recession by end of 2026?" },
    settlesAt: 1801407600000, // 2027-01-31T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "US recession by end of 2026. Both venues resolve primarily on two consecutive negative BEA real-GDP quarters, and both run until the Q4 2026 advance estimate (late January 2027).",
    resolutionDifferences: [
      "NBER clause: Polymarket ALSO resolves YES if NBER announces a 2025/2026 recession before the Q4 2026 advance GDP release. Kalshi's rules mention only BEA GDP. NBER typically dates recessions 6-12 months after the fact, so this rarely bites, but it is one-sided (Polymarket YES, Kalshi NO).",
      "Quarter window: Polymarket counts Q2 2025 - Q4 2026. Kalshi says 'in 2025 or 2026' (Q1 2025 could pair with Q2 2025). Both venues have already passed those quarters without a YES.",
      "Vintage: Polymarket explicitly mixes the advance estimate of the new quarter with the latest estimate of the prior quarter. Kalshi's wording does not specify the vintage.",
      "Fallback: Polymarket resolves on available releases if the Q4 2026 advance estimate is not out by Jun 30, 2027.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "ust10y-2026dec-below4.8",
    topic: "other",
    a: { venue: "kalshi", marketId: "KX10YRDIRLM-26DEC31L-T4.80", groupId: "KX10YRDIRLM", label: "How low will the 10-year US Treasury yield get by Dec 31, 2026? — 4.79% or below" },
    b: { venue: "polymarket", marketId: "46392425875322659455120659140993711053391546329063839911326661297654105525456", groupId: "0xdaae829981042e7b447e86c0b5fff90364d2d8fed19c06c2fe0fa7e8a703b0ec", label: "Will the 10-year Treasury yield dip below 4.8% before 2027?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "10Y Treasury par yield (Treasury Daily Par Yield Curve, '10 Yr') below 4.8% on any business day through Dec 31, 2026. Both venues use the same Treasury table and a strict 'below' comparison.",
    resolutionDifferences: [
      "Window: Kalshi covers Dec 1-31, 2026. Polymarket's per-market description says 'from market creation' (created Sep-Oct 2026) to Dec 31, while the EVENT-level description says Nov 11, 2025. Because the Polymarket market is still open, the yield has not been below the strike since its creation, so the remaining windows coincide. Read the market-level text, not the event-level text.",
      "Data gaps: Polymarket resolves on available data if data for all days are not out within 14 days of period end. Kalshi defers to Rule 7.1 if no expiration value can be determined.",
      "Liquidity: the Kalshi strikes are market-maker quotes with a 10c spread and little open interest. The Polymarket 'Below 4.8%' book has about $350 of liquidity.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "ust10y-2026dec-below4.7",
    topic: "other",
    a: { venue: "kalshi", marketId: "KX10YRDIRLM-26DEC31L-T4.70", groupId: "KX10YRDIRLM", label: "How low will the 10-year US Treasury yield get by Dec 31, 2026? — 4.69% or below" },
    b: { venue: "polymarket", marketId: "105575247226199211851144666383079625619226355982423363763955341652109592949985", groupId: "0x2e752b255c47874ce91a6c7aa4ecde625d19b6314cb7b65fd8560b4434dbf0e9", label: "Will the 10-year Treasury yield dip below 4.7% before 2027?" },
    settlesAt: 1798749000000, // 2026-12-31T20:30:00Z
    resolution: "equivalent_with_caveats",
    rationale: "10Y Treasury par yield (Treasury Daily Par Yield Curve, '10 Yr') below 4.7% on any business day through Dec 31, 2026. Both venues use the same Treasury table and a strict 'below' comparison.",
    resolutionDifferences: [
      "Window: Kalshi covers Dec 1-31, 2026. Polymarket's per-market description says 'from market creation' (created Sep-Oct 2026) to Dec 31, while the EVENT-level description says Nov 11, 2025. Because the Polymarket market is still open, the yield has not been below the strike since its creation, so the remaining windows coincide. Read the market-level text, not the event-level text.",
      "Data gaps: Polymarket resolves on available data if data for all days are not out within 14 days of period end. Kalshi defers to Rule 7.1 if no expiration value can be determined.",
      "Liquidity: the Kalshi strikes are market-maker quotes with a 10c spread and little open interest. The Polymarket 'Below 4.8%' book has about $350 of liquidity.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "shutdown-2026dec12",
    topic: "other",
    a: { venue: "kalshi", marketId: "KXGOVTSHUTDOWN-26DEC12", groupId: "KXGOVTSHUTDOWN", label: "Government shutdown on Dec 12, 2026? — Yes" },
    b: { venue: "polymarket", marketId: "106618226234420575464925687803810655149328378581404930412306724975458754634939", groupId: "0x914f77b6298fd736d6f477303de84c27fd5fef104fb3e81c1fbbce0cdd001b4e", label: "Government shutdown by December 12?" },
    settlesAt: 1797174000000, // 2026-12-13T15:00:00Z
    resolution: "materially_different",
    dominance: {
      implies: "a_implies_b",
      excludedState: "The reverse (Kalshi YES, Polymarket NO) needs a shutdown in effect at 10am Dec 12 that Polymarket does not count, which is essentially impossible under both definitions.",
    },
    rationale: "US federal government shutdown around Dec 12, 2026. The underlying events differ: Kalshi asks whether the government is shut down AT 10:00am ET on Dec 12, while Polymarket asks whether a shutdown starts BY 11:59pm ET on Dec 12.",
    resolutionDifferences: [
      "Point-in-time vs by-date: a shutdown that begins after 10:00am ET Dec 12, or that begins and ends before 10:00am Dec 12, resolves Polymarket YES and Kalshi NO. The reverse (Kalshi YES, Polymarket NO) needs a shutdown in effect at 10am Dec 12 that Polymarket does not count, which is essentially impossible under both definitions. Polymarket YES is therefore (nearly) a superset of Kalshi YES.",
      "Both use OMB 'execute plans for an orderly shutdown' directives or OPM operating-status notices as evidence, and both exclude a technical lapse where agencies keep operating.",
      "Because Polymarket's event is broader, Polymarket YES should trade at or above Kalshi YES. At the 2026-12-01 snapshot it was BELOW (Polymarket 0.19/0.20 vs Kalshi 0.22/0.23): buying Polymarket YES plus Kalshi NO cost about 0.97-0.98 for a payoff of at least $1 in every state but the edge case above. That is a dominance trade, not an equivalence, and fees and capital lock-up until mid-December apply.",
      "Settlement: Kalshi expects Dec 13 15:00 UTC. The Polymarket market ends Dec 13 04:59 UTC, then UMA.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "spx-2026eoy-gt8000",
    topic: "equity_index",
    a: { venue: "kalshi", marketId: "KXINXDIRY-26DEC31H1600-T8000", groupId: "KXINXDIRY", label: "S&P price at year-end?  — 8,000 or above" },
    b: { venue: "polymarket", marketId: "35722338205853802518085116814984659124732900520664344115044744032497983004870", groupId: "0xfbc623fb186ea1a331a5d8d0dbb5064865a86feca44361dea42bdfaf09e445df", label: "Will S&P 500 (SPX) close at >$8,000 in December?" },
    settlesAt: 1798750800000, // 2026-12-31T21:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "S&P 500 above 8,000 at the end of 2026 (last trading day, Dec 31, 2026).",
    resolutionDifferences: [
      "Print definition: Kalshi uses 'the S&P 500 index value on Dec 31, 2026 at 4pm EST'; its index markets carry a rulebook note that the Source Agency and Underlying were modified. Polymarket uses the official closing price as shown by Yahoo Finance (^GSPC 'Close'), falling back to the last valid regular-session trade if no official close is published. The official close can differ by a few points from the 4:00:00pm tick, which matters only within about 0.1% of 8,000.",
      "Boundary: Polymarket assigns an exact 8,000.00 close to the higher bracket ('>$8,000' YES). Kalshi requires above 8000 (floor 8000.0001), so 8,000.00 is NO. This has negligible probability.",
      "Shortened sessions: Polymarket uses the published close of a shortened session. Kalshi is pinned to 4pm EST.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "btc-2026dec01-1800et-gt60000",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCD-26DEC0118-T59999.99", groupId: "KXBTCD", label: "BTC price on Dec 1, 2026 at 6pm EST? — $60,000 or above" },
    b: { venue: "polymarket", marketId: "489409714082353947387940725271905806259986890460785495433989588323624026112", groupId: "0x0114feff37807e2d3ecb627b4e6c3d1a31000000000000000000000000000000", label: "Bitcoin above 60,000 on December 1, 6PM ET?" },
    settlesAt: 1796166300000, // 2026-12-01T23:05:00Z
    resolution: "equivalent_with_caveats",
    rationale: "BTC above $60,000 at 6pm ET on Dec 1, 2026. Both venues fix at the same instant but on different price sources.",
    resolutionDifferences: [
      "Different index: Kalshi uses the simple average of the 60 one-second CF Benchmarks BRTI (USD, multi-exchange) values in the minute before 6pm ET. Polymarket uses the 'Close' of the Binance BTC/USDT 1-hour candle ending at 6pm ET, which is the last trade in USDT on one venue. USDT/USD basis (typically 1-10bp), Binance-vs-composite dislocations and averaging vs last-trade can put the two fixings on opposite sides of a strike within roughly ±0.1% (about $60) of it.",
      "Inclusivity: Kalshi 'above $X-0.01' means at least $X. Polymarket requires the close to be 'higher than' $X. A 1-cent difference, negligible.",
      "Kalshi settles about 5 minutes after the fix. Polymarket hourly markets resolve via UMA afterwards.",
      "Polymarket hourly books are nearly empty (about $50-$125 liquidity per strike), while Kalshi carries $30k-$50k open interest per strike.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "btc-2026dec01-1800et-gt60400",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCD-26DEC0118-T60399.99", groupId: "KXBTCD", label: "BTC price on Dec 1, 2026 at 6pm EST? — $60,400 or above" },
    b: { venue: "polymarket", marketId: "764429847253980819923663779962503328496654182296790229499018237599318802432", groupId: "0x01b0a6e6e97b2228111455cd88ff8cb55a000000000000000000000000000000", label: "Bitcoin above 60,400 on December 1, 6PM ET?" },
    settlesAt: 1796166300000, // 2026-12-01T23:05:00Z
    resolution: "equivalent_with_caveats",
    rationale: "BTC above $60,400 at 6pm ET on Dec 1, 2026. Both venues fix at the same instant but on different price sources.",
    resolutionDifferences: [
      "Different index: Kalshi uses the simple average of the 60 one-second CF Benchmarks BRTI (USD, multi-exchange) values in the minute before 6pm ET. Polymarket uses the 'Close' of the Binance BTC/USDT 1-hour candle ending at 6pm ET, which is the last trade in USDT on one venue. USDT/USD basis (typically 1-10bp), Binance-vs-composite dislocations and averaging vs last-trade can put the two fixings on opposite sides of a strike within roughly ±0.1% (about $60) of it.",
      "Inclusivity: Kalshi 'above $X-0.01' means at least $X. Polymarket requires the close to be 'higher than' $X. A 1-cent difference, negligible.",
      "Kalshi settles about 5 minutes after the fix. Polymarket hourly markets resolve via UMA afterwards.",
      "Polymarket hourly books are nearly empty (about $50-$125 liquidity per strike), while Kalshi carries $30k-$50k open interest per strike.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "btc-2026dec02-gt60000-noon-vs-5pm",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCD-26DEC0217-T59999.99", groupId: "KXBTCD", label: "BTC price on Dec 2, 2026 at 5pm EST? — $60,000 or above" },
    b: { venue: "polymarket", marketId: "32527019223763387118367892828118372558313625960438761974914760598773226811949", groupId: "0xfc9ecde58293f806f80fe01abd223d953f93062d6a8018f93661d52c7dd87892", label: "Will the price of Bitcoin be above $60,000 on December 2?" },
    settlesAt: 1796249100000, // 2026-12-02T22:05:00Z
    resolution: "materially_different",
    rationale: "Control pair: 'BTC above $60,000 on Dec 2' looks the same on both venues but fixes at different TIMES and on different SOURCES.",
    resolutionDifferences: [
      "Different fixing time: Polymarket fixes on the close of the Binance BTC/USDT 1-minute candle at 12:00pm ET. Kalshi fixes on the 60-second BRTI average before 5:00pm ET. Five hours of BTC volatility separate them, so these are different random variables. Typical 5h BTC move is about 1%, comparable to the strike distance.",
      "Different source: Binance BTC/USDT last trade vs the CF Benchmarks BRTI USD composite average.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "btc-2026dec02-gt62000-noon-vs-5pm",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCD-26DEC0217-T61999.99", groupId: "KXBTCD", label: "BTC price on Dec 2, 2026 at 5pm EST? — $62,000 or above" },
    b: { venue: "polymarket", marketId: "33183534941963276169467832349614011022246031321087871864462603682406914551210", groupId: "0x76fbd86ee5cf23b6e3debb69d8d6ec5f3b3b0d6ee9e5a97bc2a3b7f4e0ffc4be", label: "Will the price of Bitcoin be above $62,000 on December 2?" },
    settlesAt: 1796249100000, // 2026-12-02T22:05:00Z
    resolution: "materially_different",
    rationale: "Control pair: 'BTC above $62,000 on Dec 2' looks the same on both venues but fixes at different TIMES and on different SOURCES.",
    resolutionDifferences: [
      "Different fixing time: Polymarket fixes on the close of the Binance BTC/USDT 1-minute candle at 12:00pm ET. Kalshi fixes on the 60-second BRTI average before 5:00pm ET. Five hours of BTC volatility separate them, so these are different random variables. Typical 5h BTC move is about 1%, comparable to the strike distance.",
      "Different source: Binance BTC/USDT last trade vs the CF Benchmarks BRTI USD composite average.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "eth-2026dec02-gt1700-noon-vs-5pm",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXETHD-26DEC0217-T1699.99", groupId: "KXETHD", label: "ETH price on Dec 2, 2026 at 5pm EST? — $1,700 or above" },
    b: { venue: "polymarket", marketId: "82725722136585061544225595414141516064284710750591449788966646476358703265124", groupId: "0x6fa44f3ae3e971c981853cc0dd1b2501b0fa63937b526de8e2d9e2e4b1654aa8", label: "Will the price of Ethereum be above $1,700 on December 2?" },
    settlesAt: 1796249100000, // 2026-12-02T22:05:00Z
    resolution: "materially_different",
    rationale: "Control pair: 'ETH above $1,700 on Dec 2'. Polymarket fixes at 12:00pm ET on Binance ETH/USDT (1m close); Kalshi fixes at 5:00pm ET on a 60s CF ERTI average.",
    resolutionDifferences: [
      "Five-hour fixing-time gap: these are different underlyings.",
      "Different source: Binance ETH/USDT vs the CF Benchmarks Ether Real-Time Index (USD).",
      "The Kalshi ETH daily strikes are thin (open interest under $30 at the snapshot).",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "btc-2026-dip55k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMINY-27JAN01-55000.00", groupId: "KXBTCMINY", label: "How low will Bitcoin get in 2026? — Below $55,000.00" },
    b: { venue: "polymarket", marketId: "115462087336983275104521488923966022755348986822352694745153736621832003960847", groupId: "0x752fa61c93f16c4b15e85b0bd438d9c684176b0ea7b319a84c8aca34616e8a8c", label: "Will Bitcoin dip to $55,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC trade down to $55,000 before the end of 2026? These are among the most liquid crypto pairs: millions of dollars traded on each venue.",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle Low <= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Start of window: Kalshi from Feb 5, 2026; Polymarket from market creation. Both are still open, so neither has been triggered and the remaining windows match (through Dec 31, 2026 11:59pm ET).",
    ],
  },
  {
    id: "btc-2026-dip50k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMINY-27JAN01-50000.00", groupId: "KXBTCMINY", label: "How low will Bitcoin get in 2026? — Below $50,000.00" },
    b: { venue: "polymarket", marketId: "13887983551129862992605123088744175927084435631400400451585519366058907542147", groupId: "0xce3c54c3e773e8b3bf73e4c12af93205b21195d03b9c386e22f274b9acfc2c56", label: "Will Bitcoin dip to $50,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC trade down to $50,000 before the end of 2026? These are among the most liquid crypto pairs: millions of dollars traded on each venue.",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle Low <= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Start of window: Kalshi from Feb 5, 2026; Polymarket from market creation. Both are still open, so neither has been triggered and the remaining windows match (through Dec 31, 2026 11:59pm ET).",
    ],
  },
  {
    id: "btc-2026-dip45k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMINY-27JAN01-45000.00", groupId: "KXBTCMINY", label: "How low will Bitcoin get in 2026? — Below $45,000.00" },
    b: { venue: "polymarket", marketId: "9894510651052373088408067031031513212801618531203062911959630395716258202132", groupId: "0x024b68f77bfc019341ee3db8f57c103334e4b9430bba4746d8c94aafd8b36fee", label: "Will Bitcoin dip to $45,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC trade down to $45,000 before the end of 2026? These are among the most liquid crypto pairs: millions of dollars traded on each venue.",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle Low <= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Start of window: Kalshi from Feb 5, 2026; Polymarket from market creation. Both are still open, so neither has been triggered and the remaining windows match (through Dec 31, 2026 11:59pm ET).",
    ],
  },
  {
    id: "btc-2026-dip40k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMINY-27JAN01-40000.00", groupId: "KXBTCMINY", label: "How low will Bitcoin get in 2026? — Below $40,000.00" },
    b: { venue: "polymarket", marketId: "4255890554350661695724949176183233033027635903850796430457642328613772591960", groupId: "0x1e5564c1a2a6839cc2780a889437c63786a2c2ec5e95569b710ee659a3e8baa2", label: "Will Bitcoin dip to $40,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC trade down to $40,000 before the end of 2026? These are among the most liquid crypto pairs: millions of dollars traded on each venue.",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle Low <= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Start of window: Kalshi from Feb 5, 2026; Polymarket from market creation. Both are still open, so neither has been triggered and the remaining windows match (through Dec 31, 2026 11:59pm ET).",
    ],
  },
  {
    id: "btc-2026-reach100k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMAXY-26DEC31-99999.99", groupId: "KXBTCMAXY", label: "How high will Bitcoin get in 2026? — Above $99,999.99" },
    b: { venue: "polymarket", marketId: "56078938060096976448086754249497300447360333783952000147427828224794011030104", groupId: "0xdaa4866bae18be58c5a79d2aeeffd035ec78f1bb49dbd88f72993997778a990f", label: "Will Bitcoin reach $100,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC reach $100,000 before the end of 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle High >= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Window: Kalshi from Jan 2, 2026 6pm ET to Dec 31, 2026 11:59pm ET; Polymarket from market creation to Dec 31 11:59pm ET. Neither has triggered.",
    ],
  },
  {
    id: "btc-2026dec-dip55k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMINMON-BTC-26DEC31-5500000", groupId: "KXBTCMINMON", label: "How low will BTC get in December? — Below $55,000.00" },
    b: { venue: "polymarket", marketId: "730617716873812282689819685902034696188848616293935537611752698176606306304", groupId: "0x019d83d54ad3dffd8d64ae96e29c2226c5000000000000000000000000000000", label: "Will Bitcoin dip to $55,000 in December?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC dip to $55,000 during December 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle Low <= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Window start: Polymarket from 00:00 ET Dec 1. The Kalshi market was issued at 00:10 ET Dec 1 (open_time 05:10 UTC), a 10-minute gap that has already passed without a trigger.",
    ],
  },
  {
    id: "btc-2026dec-reach65k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMAXMON-BTC-26DEC31-6500000", groupId: "KXBTCMAXMON", label: "How high will BTC get in December? — Above $65,000.00" },
    b: { venue: "polymarket", marketId: "526296780063401261365478533379393769923666313880247924764908331195145650176", groupId: "0x0129df9889779f1e5aa5ae86d3eb160e9a000000000000000000000000000000", label: "Will Bitcoin reach $65,000 in December?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC reach $65,000 during December 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle High >= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Window start: Polymarket from 00:00 ET Dec 1. The Kalshi market was issued at 00:10 ET Dec 1 (open_time 05:10 UTC), a 10-minute gap that has already passed without a trigger.",
    ],
  },
  {
    id: "btc-2026dec-reach70k",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXBTCMAXMON-BTC-26DEC31-7000000", groupId: "KXBTCMAXMON", label: "How high will BTC get in December? — Above $70,000.00" },
    b: { venue: "polymarket", marketId: "804333567434568117901185024691928631558150782381849335060711262470096814080", groupId: "0x01c73c9627c37b3a4a59e75e98a3573908000000000000000000000000000000", label: "Will Bitcoin reach $70,000 in December?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will BTC reach $70,000 during December 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on ANY Binance BTC/USDT 1-minute candle High >= strike (a single wick on one exchange, quoted in USDT). Kalshi uses the CF Benchmarks BRTI (USD composite) with a 20%/20% trimmed-mean calculation designed to ignore spikes. A Binance-only flash wick through the strike resolves Polymarket YES while Kalshi stays NO. Barrier probabilities are therefore not equal, and Polymarket's touch probability should be systematically at or above Kalshi's.",
      "Ambiguous Kalshi methodology: the yearly-market rules_secondary describes a trimmed mean over 'all BRTI values for each minute from market issuance until the specified time', which read literally is a cumulative average, but it also says the market resolves immediately 'if the BRTI crosses the threshold at any point'. The monthly-market text is equally ambiguous ('top 20% and bottom 20% of the cumulative dataset'). The full contract terms (assets.kalshi.com PDF) were not reachable from this environment. Treat Kalshi's exact trigger as uncertain.",
      "Inclusivity: Polymarket uses 'equal to or lower/greater'; Kalshi uses strictly below/above. Negligible next to the index difference.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
      "Window start: Polymarket from 00:00 ET Dec 1. The Kalshi market was issued at 00:10 ET Dec 1 (open_time 05:10 UTC), a 10-minute gap that has already passed without a trigger.",
    ],
  },
  {
    id: "eth-2026-dip1500",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXETHMINY-27JAN01-1500", groupId: "KXETHMINY", label: "How low will Ethereum get in 2026? — Below $1,500.00" },
    b: { venue: "polymarket", marketId: "101639751789549589765350117072740510018809594718571111931328241076831078702528", groupId: "0xcf25ccc8360f3952139fb5e3f14cb9bb0636cb53d0e30e947321ceccab7e9780", label: "Will Ethereum dip to $1,500 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will ETH trade down to $1,500 before the end of 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on any Binance ETH/USDT 1-minute candle Low <= strike, while Kalshi uses the CF Ether Real-Time Index (USD) with a 20%/20% trimmed mean. A Binance-only wick resolves Polymarket YES and Kalshi NO.",
      "Ambiguous Kalshi wording: 'trimmed mean ... of minute-by-minute values between market issuance and the target time ... resolves based on whether the trimmed mean price reaches the specified level by the deadline'. Read literally, that is a cumulative average and would make the strike much harder to hit than a touch. Kalshi's price (0.41 vs Polymarket 0.44 at $1,500) suggests traders treat it as touch-like, but this needs the full contract terms, which were not reachable.",
      "Kalshi deadline: 'by Jan 1, 2027 at 12:00AM ET'; Polymarket: through Dec 31 11:59pm ET.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "eth-2026-dip1250",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXETHMINY-27JAN01-1250", groupId: "KXETHMINY", label: "How low will Ethereum get in 2026? — Below $1,250.00" },
    b: { venue: "polymarket", marketId: "27649489444549776237545541977549844348288139387147015807064757325433660937185", groupId: "0x766996108017c3b6452c23db79ab1c714d8d9d9da846a4c316f5e047754a229d", label: "Will Ethereum dip to $1,250 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will ETH trade down to $1,250 before the end of 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on any Binance ETH/USDT 1-minute candle Low <= strike, while Kalshi uses the CF Ether Real-Time Index (USD) with a 20%/20% trimmed mean. A Binance-only wick resolves Polymarket YES and Kalshi NO.",
      "Ambiguous Kalshi wording: 'trimmed mean ... of minute-by-minute values between market issuance and the target time ... resolves based on whether the trimmed mean price reaches the specified level by the deadline'. Read literally, that is a cumulative average and would make the strike much harder to hit than a touch. Kalshi's price (0.41 vs Polymarket 0.44 at $1,500) suggests traders treat it as touch-like, but this needs the full contract terms, which were not reachable.",
      "Kalshi deadline: 'by Jan 1, 2027 at 12:00AM ET'; Polymarket: through Dec 31 11:59pm ET.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "eth-2026-dip1000",
    topic: "crypto",
    a: { venue: "kalshi", marketId: "KXETHMINY-27JAN01-1000", groupId: "KXETHMINY", label: "How low will Ethereum get in 2026? — Below $1,000.00" },
    b: { venue: "polymarket", marketId: "111461019317477869113562870983413193129710955692959493083133606404494525367686", groupId: "0xacb33346b59a2a3770e2391b7d1b0e77d8dcdcf840a66f5fa01d28db43c4e369", label: "Will Ethereum dip to $1,000 by December 31, 2026?" },
    settlesAt: 1798779600000, // 2027-01-01T05:00:00Z
    resolution: "equivalent_with_caveats",
    unsafeDirections: ["yesA_noB"], // Kalshi YES + Polymarket NO loses both legs on a Binance-only wick
    rationale: "Will ETH trade down to $1,000 before the end of 2026?",
    resolutionDifferences: [
      "Different barrier observable: Polymarket triggers on any Binance ETH/USDT 1-minute candle Low <= strike, while Kalshi uses the CF Ether Real-Time Index (USD) with a 20%/20% trimmed mean. A Binance-only wick resolves Polymarket YES and Kalshi NO.",
      "Ambiguous Kalshi wording: 'trimmed mean ... of minute-by-minute values between market issuance and the target time ... resolves based on whether the trimmed mean price reaches the specified level by the deadline'. Read literally, that is a cumulative average and would make the strike much harder to hit than a touch. Kalshi's price (0.41 vs Polymarket 0.44 at $1,500) suggests traders treat it as touch-like, but this needs the full contract terms, which were not reachable.",
      "Kalshi deadline: 'by Jan 1, 2027 at 12:00AM ET'; Polymarket: through Dec 31 11:59pm ET.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-trump-out-2026",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXTRUMPOUT27-27-DJT", groupId: "KXTRUMPOUT27", label: "Donald Trump out as President? (Excluding death) — Before 2027" },
    b: { venue: "polymarket", marketId: "59252515735652674747158950210016502214756531287333895140318848923768750410355", groupId: "0x48b0b0bca515f68fccf95af4793dbd0edbfec1f8ec6e8df2c0f69ba74f8c4722", label: "Trump out as President before 2027?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Trump out as President before 2027. The headline event is the same, but death is treated differently, and death is a material share of the probability.",
    resolutionDifferences: [
      "Death: Kalshi's title says '(Excluding death)'. If Trump dies, Kalshi settles both sides at the LAST TRADED PRICE before death (or an Outcome Review Committee fair value). Polymarket resolves YES ('otherwise ceases to be the President'). With an actuarial one-month death risk of roughly 0.3-0.5% for an 80-year-old man, against prices around 1.5%, a large fraction of Polymarket's YES value comes from a state where Kalshi pays about 1.5c.",
      "Announcements: both count an announced resignation or removal. Kalshi counts an announcement of leaving within the next year. Polymarket resolves YES immediately on announcement regardless of the effective date.",
      "25th Amendment: Polymarket excludes temporary Section 3 or unsustained Section 4 transfers. Kalshi's 'leaves office' is silent.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-hegseth-out-2026",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXHEGSETHOUT-26APR-27JAN01", groupId: "KXHEGSETHOUT", label: "Pete Hegseth out as Secretary of Defense? — Before Jan 1, 2027" },
    b: { venue: "polymarket", marketId: "21275820052009278915970165572803516066396758597545413537036789986793691057073", groupId: "0x0fcfcfc35d71424c0693c717d2e3bc9b8992910835d124d80cd2f01498f1d3dc", label: "Pete Hegseth out as Secretary of Defense by December 31?" },
    settlesAt: 1799420400000, // 2027-01-08T15:00:00Z
    resolution: "materially_different",
    rationale: "Pete Hegseth out as Secretary of Defense before 2027. Both priced around 6-7%, but they trigger on different facts.",
    resolutionDifferences: [
      "Announcement vs departure: Polymarket resolves YES IMMEDIATELY on an announcement of resignation or removal, 'regardless of when the announced resignation/removal goes into effect'. Kalshi requires 'an actual departure date and vacate the role within the time period'. An announcement on Dec 20 effective Jan 15 resolves Polymarket YES and Kalshi NO.",
      "Death: Kalshi 'may resolve to the last fair price'. Polymarket resolves YES (ceases to be Secretary).",
      "Window: Kalshi from issuance (Nov 5, 2026) to before Jan 1, 2027; Polymarket from market creation to Dec 31 11:59pm ET.",
      "Kalshi expects to settle Jan 8, 2027.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-hegseth-out-2026-predictit",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXHEGSETHOUT-26APR-27JAN01", groupId: "KXHEGSETHOUT", label: "Pete Hegseth out as Secretary of Defense? — Before Jan 1, 2027" },
    b: { venue: "predictit", marketId: "34409", groupId: "8697", label: "Will Pete Hegseth leave office in 2026? — Will Pete Hegseth leave office in 2026?" },
    settlesAt: 1799420400000, // 2027-01-08T15:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Kalshi vs PredictIt on Hegseth leaving office in 2026. Both require the departure to be EFFECTIVE by the end date (PredictIt: 'Any resignation or removal that is not effective as of the End Date shall not be sufficient').",
    resolutionDifferences: [
      "Death: Kalshi may settle at the last fair price. PredictIt's 'otherwise vacates' would plausibly resolve YES.",
      "PredictIt decisions are 'at PredictIt's sole discretion'.",
      "PredictIt has an $850 per-contract position cap and charges 10% of profits plus a 5% withdrawal fee, which changes the arbitrage arithmetic.",
    ],
  },
  {
    id: "pol-powell-board-2026",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXLEAVEPOWELLGOV-26AUG01-27", groupId: "KXLEAVEPOWELLGOV", label: "Jerome Powell out as Fed Governor? — Before Jan 1, 2027" },
    b: { venue: "polymarket", marketId: "22801850234146882171623964647122386741389461559306988855789494206399090605744", groupId: "0xbb1e75fe2a97b994a0f1b20b8107330f575a752893b3c525439466d64f898463", label: "Jerome Powell out from Fed Board by December 31?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Jerome Powell leaving the Fed Board of Governors before 2027. The asymmetry runs the opposite way to the Hegseth pair.",
    resolutionDifferences: [
      "Announcement: Kalshi resolves YES on an official ANNOUNCEMENT of intent to leave (unless the departure is more than a year out, or solely due to term expiry) OR on actual departure. Polymarket requires that Powell actually 'ceases to hold a position on the Board'. A December announcement of a February departure resolves Kalshi YES and Polymarket NO.",
      "Both exclude merely ceasing to be Chair. The Board seat is what counts.",
      "Kalshi expects to settle Jan 1, 2027 15:00 UTC.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-clarity-act-2026",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXCRYPTOSTRUCTURE-26JAN-27", groupId: "KXCRYPTOSTRUCTURE", label: "Will the Clarity Act become law? — Before Jan 1, 2027" },
    b: { venue: "polymarket", marketId: "35198549486569600595408965368290795524428922595732253580266052028158040373233", groupId: "0x9cb23d04b2ded06147482076688b69b487a8d982c63ebdda2ab3678cf27cf390", label: "Clarity Act (H.R.3633) signed into law in 2026?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Crypto market-structure law in 2026. Kalshi's contract is functional (any qualifying bill); Polymarket's names one bill (H.R.3633).",
    resolutionDifferences: [
      "Bill identity: Kalshi pays on ANY bill that becomes law and (a) creates a comprehensive digital-asset framework, (b) splits SEC/CFTC authority and (c) defines security/commodity classifications. Polymarket requires H.R.3633 itself to pass both chambers and be signed. A Senate-originated or renumbered market-structure bill resolves Kalshi YES and Polymarket NO.",
      "'Becomes law' (Kalshi, which also covers a veto override or law without signature) vs 'signed into law' (Polymarket).",
      "Kalshi window: after issuance and before Jan 1, 2027. Polymarket: by Dec 31, 2026 11:59pm ET.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-clarity-act-2026-predictit",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXCRYPTOSTRUCTURE-26JAN-27", groupId: "KXCRYPTOSTRUCTURE", label: "Will the Clarity Act become law? — Before Jan 1, 2027" },
    b: { venue: "predictit", marketId: "34867", groupId: "8804", label: "Will crypto regulation (Clarity Act) be enacted in 2026? — Will crypto regulation (Clarity Act) be enacted in 2026?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Kalshi vs PredictIt on the Clarity Act. PredictIt pays on H.R.3633 OR any federal law whose title includes 'Clarity Act', enacted after May 19, 2026 and by Dec 31, 2026.",
    resolutionDifferences: [
      "Name-based (PredictIt: the title must contain 'Clarity Act') vs function-based (Kalshi: any comprehensive market-structure law). A market-structure law with a different short title resolves Kalshi YES and PredictIt NO. A narrow law titled '... Clarity Act' that lacks Kalshi's three elements resolves PredictIt YES and Kalshi NO.",
      "PredictIt is at its sole discretion, with an $850 cap and 10% profit plus 5% withdrawal fees.",
    ],
  },
  {
    id: "pol-pahlavi-leads-iran-2026",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXPAHLAVIHEAD-27JAN-RPAH", groupId: "KXPAHLAVIHEAD", label: "Will Reza Pahlavi lead Iran in 2026? — Reza Pahlavi" },
    b: { venue: "polymarket", marketId: "104932610032177696635191871147557737718087870958469629338467406422339967452218", groupId: "0xaa5cdb6830cbfa2ca711b7cf93bd42cf4f8e062d44ea188c0b8ec1fb2924c083", label: "Will Reza Pahlavi lead Iran in 2026?" },
    settlesAt: 1798815600000, // 2027-01-01T15:00:00Z
    resolution: "materially_different",
    rationale: "Reza Pahlavi leading Iran in 2026. Kalshi asks about formal title; Polymarket asks about de facto control.",
    resolutionDifferences: [
      "Kalshi: Pahlavi is 'appointed, elected, named, designated, or succeeded to the position as head of state or government', and interim or acting appointments do NOT count. Polymarket: he 'de facto holds and exercises the powers of the head of state' (army, ministries, capital) regardless of title, while symbolic or exile leadership does not count.",
      "Divergent states: being named head of a transitional government without control resolves Kalshi YES (unless it is labelled interim) and Polymarket NO. Effective control under an 'interim' label resolves Polymarket YES and Kalshi NO.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-venezuela-leader-2026-maduro",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXVENEZUELALEADER-26DEC31-NMAD", groupId: "KXVENEZUELALEADER", label: "Who will officially lead Venezuela at the end of 2026? — Nicolás Maduro" },
    b: { venue: "polymarket", marketId: "37090128566507509913630589460372620352013766554886380785463533062224343545231", groupId: "0x67f3f8d0a0ecdfc008c99650284a4674388a8c3029b0eb7ca0abd65dde8d996f", label: "Will Nicolás Maduro be the leader of Venezuela end of 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Who officially holds the office of head of state of Venezuela on Dec 31, 2026: Nicolás Maduro. Both venues use an 'officially holds' definition with nearly identical exclusion lists. Kalshi clarified on 04/15/26 that Maduro currently qualifies (sworn in Jan 10, 2025 and still listed by state institutions) while Delcy Rodríguez is only acting president.",
    resolutionDifferences: [
      "Observation time: Kalshi at 10:00am ET Dec 31; Polymarket at 12:00pm ET Dec 31.",
      "Criteria: Kalshi accepts ANY of (i) appointed and sworn in, (ii) listed in official directories, or (iii) actively serving with full authority (not acting or interim). Polymarket accepts formal appointment and swearing-in 'or otherwise confirmed by official government information'. If that is unclear, it uses the UN Protocol head-of-state list. If several people are listed, it takes the one with 'primary status', and otherwise the first to assume office. There is also a 'No Head of State' outcome, which Kalshi lacks.",
      "Source: Polymarket names 'the UN-recognized government of Venezuela' as primary source. With Maduro in US custody and Rodríguez acting, a change in UN listing or recognition could move Polymarket without moving Kalshi's directory test.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-venezuela-leader-2026-rodriguez",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXVENEZUELALEADER-26DEC31-DROD", groupId: "KXVENEZUELALEADER", label: "Who will officially lead Venezuela at the end of 2026? — Delcy Rodríguez" },
    b: { venue: "polymarket", marketId: "38667196958602416137463628517439560119304765709104570192447644733106171420112", groupId: "0xa01d48a973e40770719dab42faf1aeae5da4376d9eca46e77265c7551d1be0f7", label: "Will Delcy Rodríguez be the leader of Venezuela end of 2026?" },
    settlesAt: 1798779540000, // 2027-01-01T04:59:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Who officially holds the office of head of state of Venezuela on Dec 31, 2026: Delcy Rodríguez. Both venues use an 'officially holds' definition with nearly identical exclusion lists. Kalshi clarified on 04/15/26 that Maduro currently qualifies (sworn in Jan 10, 2025 and still listed by state institutions) while Delcy Rodríguez is only acting president.",
    resolutionDifferences: [
      "Observation time: Kalshi at 10:00am ET Dec 31; Polymarket at 12:00pm ET Dec 31.",
      "Criteria: Kalshi accepts ANY of (i) appointed and sworn in, (ii) listed in official directories, or (iii) actively serving with full authority (not acting or interim). Polymarket accepts formal appointment and swearing-in 'or otherwise confirmed by official government information'. If that is unclear, it uses the UN Protocol head-of-state list. If several people are listed, it takes the one with 'primary status', and otherwise the first to assume office. There is also a 'No Head of State' outcome, which Kalshi lacks.",
      "Source: Polymarket names 'the UN-recognized government of Venezuela' as primary source. With Maduro in US custody and Rodríguez acting, a change in UN listing or recognition could move Polymarket without moving Kalshi's directory test.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-france-pres-2027-lepen",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXFRENCHPRES-27-MLEP", groupId: "KXFRENCHPRES", label: "Next French presidential election winner? — Marine Le Pen" },
    b: { venue: "polymarket", marketId: "55764212211467781322980371912612507865974994976253196346176314491480419639168", groupId: "0x8126317d621047fb13d508a2651eecc8d38305904671822a62309c5aabd353aa", label: "Will Marine Le Pen win the 2027 French presidential election?" },
    settlesAt: 1811772000000, // 2027-05-31T14:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Winner of the next French presidential election (expected April 2027): Marine Le Pen.",
    resolutionDifferences: [
      "Kalshi rules_primary is only 'If <candidate> wins the next French presidential election' (rules_secondary is empty). Polymarket adds: an early election counts, the second round counts, a credible-reporting consensus is used with the Interior Ministry as tiebreak, and the market resolves 'Other' if the result is not known by Dec 31, 2027.",
      "Long horizon: Kalshi expects expiration May 31, 2027 (latest May 30, 2028). Polymarket's endDate is Apr 19, 2027 (first-round date) but resolution follows the runoff. Capital is locked for about 5 months.",
      "Candidate eligibility (for example Le Pen's ineligibility appeal) affects both venues equally: a barred candidate resolves NO on both.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-france-pres-2027-lisnard",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXFRENCHPRES-27-DLIS", groupId: "KXFRENCHPRES", label: "Next French presidential election winner? — David Lisnard" },
    b: { venue: "polymarket", marketId: "55404192439775628931124671719520886657525387168536821457706619003199189099864", groupId: "0xce610556ec78cfd7894f4169d91fe70e31c2fb49f927fffd7fe7d06530f88d56", label: "Will David Lisnard win the 2027 French presidential election?" },
    settlesAt: 1811772000000, // 2027-05-31T14:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Winner of the next French presidential election (expected April 2027): David Lisnard.",
    resolutionDifferences: [
      "Kalshi rules_primary is only 'If <candidate> wins the next French presidential election' (rules_secondary is empty). Polymarket adds: an early election counts, the second round counts, a credible-reporting consensus is used with the Interior Ministry as tiebreak, and the market resolves 'Other' if the result is not known by Dec 31, 2027.",
      "Long horizon: Kalshi expects expiration May 31, 2027 (latest May 30, 2028). Polymarket's endDate is Apr 19, 2027 (first-round date) but resolution follows the runoff. Capital is locked for about 5 months.",
      "Candidate eligibility (for example Le Pen's ineligibility appeal) affects both venues equally: a barred candidate resolves NO on both.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-france-pres-2027-melenchon",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXFRENCHPRES-27-JMEL", groupId: "KXFRENCHPRES", label: "Next French presidential election winner? — Jean-Luc Mélenchon" },
    b: { venue: "polymarket", marketId: "88550326946437280548248031502775629664259630024343210447063397951616199975032", groupId: "0x174ea87d011bfd0b230efc45e0b4d0756d38af91f0ffbab70013a582603c2be8", label: "Will Jean-Luc Mélenchon win the 2027 French presidential election?" },
    settlesAt: 1811772000000, // 2027-05-31T14:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Winner of the next French presidential election (expected April 2027): Jean-Luc Mélenchon.",
    resolutionDifferences: [
      "Kalshi rules_primary is only 'If <candidate> wins the next French presidential election' (rules_secondary is empty). Polymarket adds: an early election counts, the second round counts, a credible-reporting consensus is used with the Interior Ministry as tiebreak, and the market resolves 'Other' if the result is not known by Dec 31, 2027.",
      "Long horizon: Kalshi expects expiration May 31, 2027 (latest May 30, 2028). Polymarket's endDate is Apr 19, 2027 (first-round date) but resolution follows the runoff. Capital is locked for about 5 months.",
      "Candidate eligibility (for example Le Pen's ineligibility appeal) affects both venues equally: a barred candidate resolves NO on both.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-france-pres-2027-hollande",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXFRENCHPRES-27-FHOL", groupId: "KXFRENCHPRES", label: "Next French presidential election winner? — François Hollande" },
    b: { venue: "polymarket", marketId: "35420390481420086914303850503269939905315993511859334440549793606783994509563", groupId: "0xa203cc908da0d417590e01f89fb651a335650d6b797da76ac28726d5f8c7610b", label: "Will François Hollande win the 2027 French presidential election?" },
    settlesAt: 1811772000000, // 2027-05-31T14:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Winner of the next French presidential election (expected April 2027): François Hollande.",
    resolutionDifferences: [
      "Kalshi rules_primary is only 'If <candidate> wins the next French presidential election' (rules_secondary is empty). Polymarket adds: an early election counts, the second round counts, a credible-reporting consensus is used with the Interior Ministry as tiebreak, and the market resolves 'Other' if the result is not known by Dec 31, 2027.",
      "Long horizon: Kalshi expects expiration May 31, 2027 (latest May 30, 2028). Polymarket's endDate is Apr 19, 2027 (first-round date) but resolution follows the runoff. Capital is locked for about 5 months.",
      "Candidate eligibility (for example Le Pen's ineligibility appeal) affects both venues equally: a barred candidate resolves NO on both.",
      "Oracle/settlement risk: Polymarket resolves via a UMA optimistic-oracle proposal (2h liveness by default; a dispute escalates to a DVM vote, typically 2-4 days) and can be mis-resolved or delayed; Kalshi settles centrally, usually within minutes-hours of the source release.",
    ],
  },
  {
    id: "pol-france-pres-2027-lepen-predictit",
    topic: "politics",
    a: { venue: "kalshi", marketId: "KXFRENCHPRES-27-MLEP", groupId: "KXFRENCHPRES", label: "Next French presidential election winner? — Marine Le Pen" },
    b: { venue: "predictit", marketId: "34694", groupId: "8766", label: "Who will win the next French presidential election? — Marine Le Pen" },
    settlesAt: 1811772000000, // 2027-05-31T14:00:00Z
    resolution: "equivalent_with_caveats",
    rationale: "Kalshi vs PredictIt: Marine Le Pen wins the next French presidential election. PredictIt: 'the winner of the first French presidential election held subsequent to the launch of this market on April 29, 2026'.",
    resolutionDifferences: [
      "PredictIt reserves the right to wait for official, party or judicial decisions and to decide 'the fairest course of action' at its sole discretion.",
      "The PredictIt book is very wide (about 0.51 bid / 0.66 ask at the snapshot), and the $850 cap plus fees make it a poor arbitrage leg.",
    ],
  },
];

/** A set of pairs whose underlying buckets are mutually exclusive on both venues (e.g. all outcomes of one FOMC meeting). */
export interface PairGroup {
  name: string;
  description: string;
  pairIds: string[];
  /** At most one bucket in the group can resolve YES (on each venue). */
  mutuallyExclusive: boolean;
  /** True if every bucket listed by the venues is paired in this group. */
  allBucketsIncluded: boolean;
  /** Whether the venue's FULL bucket set (not just the paired subset) is guaranteed to have exactly one YES. */
  exhaustive: Partial<Record<Venue, boolean>>;
  notes: string;
}

export const PAIR_GROUPS: PairGroup[] = [
  {
    name: "fomc-2026dec-decision",
    description: "All five rate-decision buckets of the FOMC meeting concluding Dec 9, 2026.",
    pairIds: ["fed-2026dec-c26", "fed-2026dec-c25", "fed-2026dec-h0", "fed-2026dec-h25", "fed-2026dec-h26"],
    mutuallyExclusive: true,
    allBucketsIncluded: true,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket is exhaustive: off-grid moves are rounded up to the nearest 25bp and a missing statement defaults to 'No change'. Kalshi is exhaustive on the 25bp grid and for a cancelled meeting (-> 'Fed maintains rate'), but its API rules do not place a 1-24bp move, so a sub-25bp change could leave every Kalshi bucket NO. Treat sum(Kalshi YES) = 1 as holding only on the 25bp grid.",
  },
  {
    name: "fomc-2027jan-decision",
    description: "All five rate-decision buckets of the FOMC meeting concluding Jan 27, 2027.",
    pairIds: ["fed-2027jan-c26", "fed-2027jan-c25", "fed-2027jan-h0", "fed-2027jan-h25", "fed-2027jan-h26"],
    mutuallyExclusive: true,
    allBucketsIncluded: true,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket is exhaustive: off-grid moves are rounded up to the nearest 25bp and a missing statement defaults to 'No change'. Kalshi is exhaustive on the 25bp grid and for a cancelled meeting (-> 'Fed maintains rate'), but its API rules do not place a 1-24bp move, so a sub-25bp change could leave every Kalshi bucket NO. Treat sum(Kalshi YES) = 1 as holding only on the 25bp grid.",
  },
  {
    name: "fomc-2027mar-decision",
    description: "All five rate-decision buckets of the FOMC meeting concluding Mar 17, 2027.",
    pairIds: ["fed-2027mar-c26", "fed-2027mar-c25", "fed-2027mar-h0", "fed-2027mar-h25", "fed-2027mar-h26"],
    mutuallyExclusive: true,
    allBucketsIncluded: true,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket is exhaustive: off-grid moves are rounded up to the nearest 25bp and a missing statement defaults to 'No change'. Kalshi is exhaustive on the 25bp grid and for a cancelled meeting (-> 'Fed maintains rate'), but its API rules do not place a 1-24bp move, so a sub-25bp change could leave every Kalshi bucket NO. Treat sum(Kalshi YES) = 1 as holding only on the 25bp grid.",
  },
  {
    name: "fomc-2027apr-decision",
    description: "All five rate-decision buckets of the FOMC meeting concluding Apr 28, 2027.",
    pairIds: ["fed-2027apr-c26", "fed-2027apr-c25", "fed-2027apr-h0", "fed-2027apr-h25", "fed-2027apr-h26"],
    mutuallyExclusive: true,
    allBucketsIncluded: true,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket is exhaustive: off-grid moves are rounded up to the nearest 25bp and a missing statement defaults to 'No change'. Kalshi is exhaustive on the 25bp grid and for a cancelled meeting (-> 'Fed maintains rate'), but its API rules do not place a 1-24bp move, so a sub-25bp change could leave every Kalshi bucket NO. Treat sum(Kalshi YES) = 1 as holding only on the 25bp grid.",
  },
  {
    name: "fed-2026-cut-count",
    description: "Number of 25bp Fed cuts in calendar 2026: only buckets 0, 1 and 2 are paired.",
    pairIds: ["fed-2026-cutcount-0", "fed-2026-cutcount-1", "fed-2026-cutcount-2"],
    mutuallyExclusive: true,
    allBucketsIncluded: false,
    exhaustive: { kalshi: true, polymarket: true },
    notes: "Kalshi lists exact counts T0..T20; Polymarket lists 0..11 and '12+'. Both full sets are exhaustive (on the 25bp grid for Kalshi). Only the live buckets (0-2) are paired here; higher buckets trade at the 0.1c floor.",
  },
  {
    name: "fed-2026-hike-count",
    description: "Number of 25bp Fed hikes in calendar 2026: buckets 1, 2 and 3 are paired.",
    pairIds: ["fed-2026-hikecount-1", "fed-2026-hikecount-2", "fed-2026-hikecount-3"],
    mutuallyExclusive: true,
    allBucketsIncluded: false,
    exhaustive: { kalshi: true, polymarket: true },
    notes: "Kalshi has no '0' market and lumps 4+ into 'At least 4'; Polymarket's '0' already resolved NO and it has separate '4' and '5+'. Kalshi 4+ = Polymarket 4 ∪ 5+ (not a 1:1 pair, so not included).",
  },
  {
    name: "venezuela-head-of-state-2026-12-31",
    description: "Who officially holds the head of state of Venezuela on Dec 31, 2026 (paired names only).",
    pairIds: ["pol-venezuela-leader-2026-maduro", "pol-venezuela-leader-2026-rodriguez"],
    mutuallyExclusive: true,
    allBucketsIncluded: false,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket has many names plus a 'No Head of State' outcome. Kalshi lists names only, so a vacancy resolves every Kalshi name NO. The two paired names carry about 99% of the probability on both venues.",
  },
  {
    name: "france-president-2027",
    description: "Winner of the next French presidential election (top paired candidates).",
    pairIds: ["pol-france-pres-2027-lepen", "pol-france-pres-2027-lisnard", "pol-france-pres-2027-melenchon", "pol-france-pres-2027-hollande"],
    mutuallyExclusive: true,
    allBucketsIncluded: false,
    exhaustive: { kalshi: false, polymarket: true },
    notes: "Polymarket includes an 'Other' fallback (result not known by Dec 31, 2027). Only four high-probability candidates are paired here.",
  },
];

/** Lookup helper. */
export function pairById(id: string): ContractPair | undefined {
  return PAIRS.find((p) => p.id === id);
}
