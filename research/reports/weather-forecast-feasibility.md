# Can an archived forecast be tested against Kalshi’s evening temperature markets?

Use NOAA’s National Blend of Models probabilistic station bulletin (NBP) as the primary forecast, taking the previous day’s 19:00 UTC run for the 00:00 decision and the event day’s 07:00 UTC run for 10:00, with the NBS short-range bulletin at 18:00 and 06:00 UTC respectively as the fallback. Require an archive timestamp before each decision and pre-declare how to handle a missing price minute, because only 4 of 20 sampled markets had both YES closes at exactly 00:00 and 8 of 20 at 10:00.

## 1. Forecast archives and stations

The September 1–December 9, 2026 window contains 100 event dates. Below, **D** is the calendar date in the Kalshi event ticker and **Z** means UTC. All 24 series named the same station throughout the window. The city label alone is insufficient to choose an airport. Chicago uses Midway, New York City uses Central Park, Dallas uses DFW, and Houston uses Hobby. The two local inputs were `weather-lag/series.json` and `weather-lag/events.json`. The separate full-period market inventory checked the station in all 14,394 primary rules. [Station audit](../scripts/weather-forecast/stations.py) · [Full-period inventory probe](../scripts/weather-forecast/candle_probe.py)

| Series | City | CLI / station | Series | City | CLI / station |
|---|---|---|---|---|---|
| KXHIGHAUS | Austin | CLIAUS / KAUS | KXHIGHTHOU | Houston | CLIHOU / KHOU |
| KXHIGHCHI | Chicago | CLIMDW / KMDW | KXHIGHTLV | Las Vegas | CLILAS / KLAS |
| KXHIGHDEN | Denver | CLIDEN / KDEN | KXHIGHTMIN | Minneapolis | CLIMSP / KMSP |
| KXHIGHLAX | Los Angeles | CLILAX / KLAX | KXHIGHTNOLA | New Orleans | CLIMSY / KMSY |
| KXHIGHMIA | Miami | CLIMIA / KMIA | KXHIGHTOKC | Oklahoma City | CLIOKC / KOKC |
| KXHIGHNY | New York City | CLINYC / KNYC | KXHIGHTPHX | Phoenix | CLIPHX / KPHX |
| KXHIGHPHIL | Philadelphia | CLIPHL / KPHL | KXHIGHTSAN | San Diego | CLISAN / KSAN |
| KXHIGHTATL | Atlanta | CLIATL / KATL | KXHIGHTSATX | San Antonio | CLISAT / KSAT |
| KXHIGHTBOS | Boston | CLIBOS / KBOS | KXHIGHTSDF | Louisville | CLISDF / KSDF |
| KXHIGHTDAL | Dallas | CLIDFW / KDFW | KXHIGHTSEA | Seattle | CLISEA / KSEA |
| KXHIGHTDC | Washington, DC | CLIDCA / KDCA | KXHIGHTSFO | San Francisco | CLISFO / KSFO |
| KXHIGHTEWR | Newark | CLIEWR / KEWR | KXHIGHTTTN | Trenton | CLITTN / KTTN |

### National Blend of Models

NOAA’s public archive puts all station cards for one product and one cycle in one text object. Its key is `blend.YYYYMMDD/HH/text/blend_nb{p,s,e,h,x}tx.tHHz`. An individual card has a station header with its run date and UTC hour. The object’s HTTP `Last-Modified` is a separate timestamp. We used this timestamp as the historical availability check for the stored version on NOAA’s public bucket. First public download and historical bucket permissions were unobserved. An earlier copy may have circulated sooner. [Archive and terms](https://registry.opendata.aws/noaa-nbm/) · [Example cycle listing with timestamps](https://noaa-nbm-grib2-pds.s3.amazonaws.com/?list-type=2&prefix=blend.20261209/01/text/) · [NOAA’s station-card guide](https://vlab.noaa.gov/web/mdl/nbm-textcard-v5.0)

| Bulletin | Temperature fields and horizon | Issue cycles relevant to this audit |
|---|---|---|
| **NBP**, probabilistic | `TXNMN`, `TXNSD` and `TXNP1/2/5/7/9`. The last five are the 10th, 25th, 50th, 75th and 90th percentiles in °F. The 00Z column of D+1 labels D’s maximum. | NOAA specifies full-element runs at 01/07/13/19Z. Verified the 19Z and 07Z runs and the target lead, +29 and +17 hours respectively. Other cycles can contain a different set of fields. |
| **NBS**, short range | Three-hourly guidance with `TXN` maximum/minimum and `XND` standard deviation in °F at the designated columns. Both fields were present for D’s maximum. | IEM’s decoded archive returned 00/06/12/18Z. The NOAA 18Z and 06Z objects are verified. |
| **NBE**, extended | Twelve-hourly guidance including `TXN` and `XND`. The target-day maximum was present in the decoded archive. | IEM returned 00/12Z. The public NOAA bucket also has intermediate-cycle objects. |
| **NBH**, hourly | `TMP` and `TSD` for individual hours, normally leads +1 through +25. An hourly series does not supply a daily-high distribution. | Hourly. |
| **NBX**, super-extended | `TXN` and `XND` at long lead. It starts about eight days out, beyond the horizon of this test. The five daily-high percentile rows belong to NBP. | IEM station cards showed 00/12Z. A 01Z national file also existed. |

NOAA’s December 9 01Z files had the following cycle-to-upload delays. NBH took 59m33s, NBP and NBS each took 60m39s, NBX took 60m36s and NBE took 62m39s. NOAA describes hourly station-product generation in its version history, with some elements refreshed only on specified runs. The audit verified the listed issue cycles and did not inventory all 24 national cycles for every product. Section 6 gives the actual ranges at the proposed decision cycles. NOAA’s guide shows forecast hours for an example run. The card’s `FHR` row identifies the target column across cycles. [Cycle listing](https://noaa-nbm-grib2-pds.s3.amazonaws.com/?list-type=2&prefix=blend.20261209/01/text/) · [Station-card guide](https://vlab.noaa.gov/web/mdl/nbm-textcard-v5.0)

Iowa Environmental Mesonet (IEM) exposes two archives with different coverage. Its decoded station CSV includes `runtime`, `ftime` and the NBS/NBE `txn` field and accepts a station, model and run-date interval. Its AFOS text archive accepts station product identifiers such as `NBPNYC`, issuing center `KWNO`, a UTC interval and `fmt=zip`. The raw-card query returned all five products for the last sample date only. Separate NBP catalog queries returned zero products for September 12 and November 28. The national NOAA objects and the IEM decoded station records cover dates the AFOS query missed. The decoded download page describes different NBS cycle hours from the ones actually returned for this period. [IEM decoded station archive](https://mesonet.agron.iastate.edu/mos/fe.phtml) · [AFOS retrieval parameters](https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?help) · [Example dated NBP catalog](https://mesonet.agron.iastate.edu/api/1/nws/afos/list.json?pil=NBP&date=2026-09-12)

### MOS, NWS forecasts and HRRR

| Source and public archive | Preserved issue, fields and cycle | Measured or documented publication |
|---|---|---|
| GFS MOS **MAV**, IEM model `GFS` | CSV `runtime`, `ftime`, `n_x`. Daytime maximum is a point in °F. Runs at 00/06/12/18Z. | December 9 NOAA files appeared at 04:11/10:10/16:10/22:10Z in run order. The 18Z file was stamped 22:10:13Z. |
| GFS MOS **MEX**, IEM model `MEX` | Extended guidance with the same maximum field. Runs at 00/12Z. | December 9 files were stamped 05:26/17:26Z, about 5h26m after the cycle. |
| NAM MOS **MET**, IEM model `NAM` | Same point-high field. Archived 00/12Z cycles through November 3, when NOAA retired the product. | No current file for a lag measurement. A historical receipt time or guaranteed dissemination lag was unconfirmed. |
| NWS **ZFP**, IEM AFOS by office | Issued text, identified by the WMO timestamp and forecast zone. Usually gives a verbal daytime high or range over a zone. | Office schedules vary. Guidance calls for at least two issuances a day and permits updates. A Chicago ZFP on December 10 had WMO time 15:37Z and public-file time 15:37:29Z. |
| NWS **PFM**, same archive | Issued point forecast matrix. MaxT covers 07:00–19:00 local standard time. It can be a whole °F point or a three-number spatial range. | Also issued on office schedules and updated. A Chicago PFM had WMO time 16:15Z and file time 16:15:50Z. Differences are measured from the printed minute. |
| **HRRR BUFKIT**, IEM/MTArchive | Hourly model cycles and hourly `T2MS` at a named station. Two 00Z/18Z files spanned 0–48 h. Hourly temperatures can miss a between-hour peak. | December 9 KLAX 00Z and KDEN 18Z files were stamped 02:09:38Z and 20:12:55Z. The archive times provide samples of delivery lag. |

For MOS, `n_x` at the D+1 00Z valid time is a daytime maximum for 07:00–19:00 local standard time. NOAA’s file clock and IEM’s run clock answer different questions. In particular, the December 9 06Z MAV was published after the 10Z decision. [Example station-range CSV endpoint](https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=KDEN&model=GFS&sts=2026-08-31T12%3A00Z&ets=2026-12-09T00%3A00Z&format=csv) · [MOS field definitions](https://vlab.noaa.gov/web/mdl/weather-elements) · [MAV card](https://vlab.noaa.gov/web/mdl/mav-card) · [MEX card](https://vlab.noaa.gov/web/mdl/mex-card) · [NOMADS publication times](https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs_mos/prod/gfs_mos.20261209/) · [NAM retirement notice](https://www.weather.gov/media/notification/pdf_2026/SCN26-47_Retirement_of_NAM_SREF_HREF_HiresW_NAM_MOS_aad.pdf)

The five ZFP office/zone pairs were LOX/CAZ366, BOU/COZ040, LOT/ILZ104, MFL/FLZ074 and OKX/NYZ072 in the station order below. The PFM includes Miami–Miami Dade at 25.82°N, 80.28°W, near the KMIA instrument. The point names and grid coordinates need individual checks before using other cities. The current weather.gov point API exposes no historical “as of” parameter. NCEI documents the archived NDFD grids, and NOAA’s public MaxT directory lists the study months. Historical point-JSON replay, a station-by-date grid extraction and its request cost were unverified. [AFOS endpoint](https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?help) · [NWS issuance instructions](https://www.weather.gov/media/directives/010_pdfs/pd01005003curr.pdf) · [PFM field specification](https://www.weather.gov/media/notification/dir/PFM_Specifications.pdf) · [Chicago ZFP](https://tgftp.nws.noaa.gov/data/raw/fp/fpus53.klot.zfp.lot.txt) · [Chicago PFM](https://tgftp.nws.noaa.gov/data/raw/fo/fous53.klot.pfm.lot.txt) · [NWS API schema](https://api.weather.gov/openapi.json) · [NCEI archive](https://www.ncei.noaa.gov/products/weather-climate-models/national-digital-forecast-database) · [MaxT directory](https://noaa-ndfd-pds.s3.amazonaws.com/?list-type=2&prefix=wmo/maxt/2026/&delimiter=/)

The station-level HRRR path is `YYYY/MM/DD/bufkit/HH/hrrr/hrrr_<lowercase ICAO>.buf`. Central Park was missing from all ten sampled evening directories. Each of the other 23 settlement stations had an exact filename on all ten dates. [Archived station files](https://mtarchive.geol.iastate.edu/2026/12/09/bufkit/18/hrrr/) · [NOAA HRRR cycle schedule](https://www.nco.ncep.noaa.gov/pmb/products/hrrr/)

**Commercial use.** IEM places its materials in the public domain for lawful use and appreciates attribution. NWS-produced material is generally public domain, subject to exceptions for marked third-party material, logos and endorsement. NOAA’s NBM open-data terms allow reuse, request attribution for unaltered data, and require modified data to be identified accordingly. These terms permit commercial analysis of the forecast products listed above. No account or terms acceptance was needed. [IEM terms](https://mesonet.agron.iastate.edu/disclaimer.php) · [NWS terms](https://www.weather.gov/disclaimer) · [NBM distribution terms](https://registry.opendata.aws/noaa-nbm/)

### Five stations on ten dates

The ten positions correspond, in order, to **Sep 1, Sep 12, Sep 23, Oct 4, Oct 15, Oct 26, Nov 6, Nov 17, Nov 28, Dec 9**. **P** means present and **M** missing. A sequence in the last column applies separately to each of KLAX, KDEN, KMDW, KMIA and KNYC and to both decisions unless specified. The first evening run belongs to August 31.

| Archive and field checked | Cycle for 00Z / 10Z | Sequence for each station |
|---|---|---|
| NOAA NBP, all five target percentiles | D−1 19Z / D 07Z | `PPPPPPPPPP` |
| NOAA NBS, target maximum and SD | D−1 18Z / D 06Z | `PPPPPPPPPP` |
| IEM decoded NBS, target maximum | D−1 18Z / D 06Z | `PPPPPPPPPP` |
| IEM decoded NBE, target maximum | D−1 12Z / D 00Z | `PPPPPPPPPP` |
| IEM AFOS NBP, target percentiles | D−1 19Z / D 07Z | `MMMMMMMMMP` |
| IEM AFOS NBS and NBH, each bulletin and field row | D−1 18Z / D 06Z | `MMMMMMMMMP` |
| IEM AFOS NBE and NBX, each bulletin and field row | D−1 12Z / D 00Z | `MMMMMMMMMP` |
| IEM MAV, target maximum | D−1 18Z / D 00Z | `PPPPPPPPPP` |
| IEM MEX, target maximum | D−1 12Z / D 00Z | `PPPPPPPPPP` |
| IEM MET, target maximum | D−1 12Z / D 00Z | `PPPPPPMMMM` |
| IEM ZFP and PFM, each matching section with a high field | Most recent issue in preceding 24 h, strictly before each decision | `PPPPPPPPPP` |
| HRRR, exact station filename | D−1 18Z only | `PPPPPPPPPP` for four stations, `MMMMMMMMMM` for KNYC |

The NOAA NBP/NBS check also covered the other 19 settlement stations. For AFOS NBX, presence means a long-lead card existed. For ZFP/PFM it means the zone/point section contained a high field. These two checks did not validate an event-day numeric maximum. The HRRR matrix checks filenames, with the hourly field inspected separately in the two December files. The scripts project presence and timestamps without preserving forecast temperatures. [NOAA station probe](../scripts/weather-forecast/blend_cloud.py) · [Decoded IEM probe](../scripts/weather-forecast/blend.py) · [IEM text probe](../scripts/weather-forecast/blend_text.py) · [MOS probe](../scripts/weather-forecast/mos_probe.py) · [NWS text probe](../scripts/weather-forecast/nws_products.py) · [HRRR directory probe](../scripts/weather-forecast/nws_hrrr.py)

## 2. The settlement day and the published high

All 14,394 primary market rules name **The Weather Company** and the CLI identifier for the city. For example, the secondary rule for `KXHIGHNY-26DEC09-T48` says, “Use caution when interpreting preliminary Weather Company readings.” The series links to The Weather Company’s settlement page. The generic contract’s source hierarchy starts with NWS, while the dated market explicitly designates the Weather Company value. The December market permits Kalshi to wait for a material-error correction even after the vendor marks a report final. September 1 New York rules named the same vendor but lacked that later clarification. Use the dated market’s ruling for a subsequent settlement label. A fixed public release time for the vendor’s final value and an identity guarantee between its value and CLI were unconfirmed. [Dated market rules](https://api.elections.kalshi.com/trade-api/v2/events/KXHIGHNY-26DEC09?with_nested_markets=true) · [Series contract](https://assets.kalshi.com/regulatory/product-certifications/GLOBALTEMPERATURE.pdf) · [Settlement source](https://weather.com/kalshi) · [Kalshi weather guidance](https://help.kalshi.com/en/articles/13823837-weather-markets)

The NWS Daily Climate Report covers midnight to midnight **local standard time** at the station. For these stations that means fixed UTC offsets of −5 hours for Eastern, −6 for Central, −7 for Mountain and −8 for Pacific, including dates when the civil clock is on daylight time. The completed daily high is reported in whole degrees Fahrenheit. At ASOS stations the temperature calculation uses a running five-minute temperature. Its rounding rule is nearest whole °F, with half-degree ties toward warmer. The market rules separately flag possible rounding and conversion differences in the vendor’s preliminary readings. [NWS climate reporting instructions, §4.1 and CF6 field table](https://www.weather.gov/media/directives/010_pdfs/pd01010004curr.pdf) · [ASOS User’s Guide, §3.1.2](https://www.weather.gov/media/asos/aum-toc.pdf)

The typical partial CLI goes out at 15:00–17:30 local time on D. The complete operational report goes out at 00:30–05:00 local time on D+1 and is still subject to NCEI quality control. There is no single “final” clock shared by the operational CLI, the certified climate record and Kalshi. For Central Park on December 9 the partial report covered through 16:00 and was issued at 16:32 EST (21:32Z). The complete report followed at 01:16 EST on December 10 (06:16Z). Only report identity, issue and coverage times were inspected. [NWS CLI schedule](https://www.weather.gov/media/directives/010_pdfs/pd01010004curr.pdf) · [NCEI quality-control instructions](https://www.weather.gov/media/directives/010_pdfs/pd01010003curr.pdf) · [Partial CLI](https://api.weather.gov/products/8f76abaf-5822-4cb3-a78f-87d294d75218) · [Complete CLI](https://api.weather.gov/products/0eb77cca-01b2-496b-98d8-13da9a94ab3f)

## 3. Kalshi prices at fixed UTC times

**One-minute YES bid and ask closes exist on both public routes, with gaps at exact snapshot times.** All 20 sampled markets were open at both times and returned at least one minute candle in the request window. Four returned both closes in the minute ending at 00:00Z, eight in the minute ending at 10:00Z, and two at both times. In every missing case the minute candle itself was absent. A populated field establishes presence only. Executable size, quote age within the bar and whether a displayed close would support a fill remain unknown. [Live candle specification](https://docs.kalshi.com/api-reference/market/get-market-candlesticks) · [Per-market probe](../scripts/weather-forecast/candle_probe.py)

The base URL is `https://api.elections.kalshi.com/trade-api/v2`. Query `GET /historical/cutoff` and compare **market settlement time** with the moving `market_settled_ts`. On December 10 the cutoff was `2026-10-11T00:00:00Z`. For markets settled before it use `GET /historical/markets/{ticker}/candlesticks`. For newer settlements use `GET /series/{series_ticker}/markets/{ticker}/candlesticks`. The opposite route returned HTTP 404 for each of two controls. The live and historical market *listings* shared 1,008 tickers near the boundary, so a full inventory needs de-duplication even when candle routing is unambiguous. [Public cutoff](https://api.elections.kalshi.com/trade-api/v2/historical/cutoff) · [Kalshi historical routing guide](https://docs.kalshi.com/getting_started/historical_data)

The endpoints offer `period_interval=1`, `60` or `1440` minutes. The documented single-market limit is 5,000 periods. We requested `period_interval=1`, `start_ts=midnight_UTC(D)-60` and `end_ts=midnight_UTC(D)+36000`, in Unix seconds. We selected only exact **inclusive** `end_period_ts` matches. A 00:00 candle therefore ends at the decision and never incorporates the following minute. The observed live schema used `yes_bid.close_dollars` and `yes_ask.close_dollars`. The historical schema used `yes_bid.close` and `yes_ask.close`. The check recorded field names and non-null flags only. It did not request a synthetic prior candle. [Live candle parameters](https://docs.kalshi.com/api-reference/market/get-market-candlesticks) · [Historical candle specification](https://docs.kalshi.com/api-reference/historical/get-historical-market-candlesticks)

Dates were spaced across the 100 days, cycling through sorted series and sorted finalized market tickers without using prices, volume or outcomes. **P** means both YES closes were populated and **M** means the exact bar was missing. All 20 returned HTTP 200 on the selected route.

| Market | Route | 00:00Z | 10:00Z |
|---|---|---|---|
| KXHIGHAUS-26SEP01-B100.5 | Historical | M | M |
| KXHIGHCHI-26SEP06-B77.5 | Historical | P | P |
| KXHIGHDEN-26SEP11-B91.5 | Historical | M | P |
| KXHIGHLAX-26SEP17-B81.5 | Historical | M | P |
| KXHIGHMIA-26SEP22-T83 | Historical | P | M |
| KXHIGHNY-26SEP27-T72 | Historical | M | M |
| KXHIGHPHIL-26OCT02-B82.5 | Historical | P | P |
| KXHIGHTATL-26OCT07-B79.5 | Historical | M | P |
| KXHIGHTBOS-26OCT13-B64.5 | Live | M | P |
| KXHIGHTDAL-26OCT18-B75.5 | Live | M | M |
| KXHIGHTDC-26OCT23-T62 | Live | P | M |
| KXHIGHTEWR-26OCT28-T68 | Live | M | M |
| KXHIGHTHOU-26NOV03-B80.5 | Live | M | M |
| KXHIGHTLV-26NOV08-B74.5 | Live | M | M |
| KXHIGHTMIN-26NOV13-B41.5 | Live | M | P |
| KXHIGHTNOLA-26NOV18-B73.5 | Live | M | M |
| KXHIGHTOKC-26NOV23-T48 | Live | M | P |
| KXHIGHTPHX-26NOV29-T84 | Live | M | M |
| KXHIGHTSAN-26DEC04-B64.5 | Live | M | M |
| KXHIGHTSATX-26DEC09-B64.5 | Live | M | M |

The saved `candle-sample.json` contains the URL and presence flags for each row and both controls. From the repository root, `python -B research/scripts/weather-forecast/candle_summary.py` reads the saved projections offline.

## 4. Trading hours and concentration

Across all 14,394 markets the scheduled open was **10:00 a.m. Eastern on D−1**, or 14:00Z on daylight time and 15:00Z on standard time. The scheduled close was **01:00 local civil time on D+1** except in Phoenix, which closed at **00:00 MST on D+1** (07:00Z). Closes occurred at 05/06/07/08/09Z in 3,294 / 5,034 / 2,832 / 2,064 / 1,170 markets. The New York October 31 event, for example, closed at the first 01:00 during the November 1 clock change. Both snapshots fall within scheduled trading for the full inventory. At 00:00Z it is still the preceding local evening in every city. At 10:00Z the station’s climate day has already begun. [Market inventory probe](../scripts/weather-forecast/candle_probe.py) · [Schedule and tape-count script](../scripts/weather-forecast/hours.py)

| Existing tape sample | Trade prints | Busiest UTC hour | Concentration |
|---|---:|---|---|
| 1,895 partial market tapes, Oct 25–Dec 5 | 94,798 | 19:00–19:59, 16,902 prints | 67,529 (71.2%) from 17:00 to before 23:00Z |
| 104 full market tapes, Dec 1–5 | 24,507 | 17:00–17:59, 2,867 prints | 13,489 (55.0%) from 14:00 to before 20:00Z |

The partial tapes start one hour before a deciding observation. None requested history back to D 00Z and only 110 reached D 10Z. The full tapes cover one selected market per eligible city-day across all 24 cities. They contained 500 trades in the UTC hour beginning at D 00Z across 55 markets and 562 in the hour beginning at D 10Z across 50 markets. These counts describe recorded prints. The tapes’ selection and contract-size omission prevent a market-wide hourly contract-volume estimate. Reproduce with `python -B research/scripts/weather-forecast/hours.py ../research-ideas-data/weather-lag ../research-ideas-data/weather-forecast/hours.json`. [Partial tape selection](../scripts/weather-lag/tapes.ts) · [Full tape selection](../scripts/weather-lag/lead.ts)

## 5. Requests for a full pull

These are planning counts for **both** decisions over 100 dates, allowing August 31 issue cycles. The feasibility audit itself used exactly **400** HTTP requests, including errors and redirects. The smallest interval between recorded request starts to the same host was **1.367 seconds**. Every request used `research-readonly/1.0`. [Shared request limiter and audit log implementation](../scripts/weather-forecast/wf_http.py)

| Source | HTTP requests for all 24 stations | Basis |
|---|---:|---|
| NOAA national NBP text | 200 | One public object per cycle × two cycles × 100 dates, all stations and publication stamp in the response. |
| NOAA NBS, NBE, NBH or NBX text | 200 **per product** | Same national layout. NBS fallback costs at most 200 additional calls. NBX has no useful day-ahead lead. |
| IEM decoded NBS or NBE | 24 per product | One station/model CSV spanning the full interval, including all available cycles. |
| IEM MOS MAV, MET or MEX | 24 per product, 72 for all three | Same station-range request. These counts include the missing post-retirement MET dates in the query. |
| IEM AFOS raw NBS, NBE, NBH, NBP or NBX | 24 per product, 120 for all five using separate products | One station/PIL per full interval. Even an hourly station product has under 2,500 scheduled records, within the documented 9,999 request limit. This retrieves only the available archive. |
| IEM NWS ZFP or PFM | 100 per product, or 100 for both combined | Submit all needed office/PIL codes in one 34-hour window per event date. Check the returned count against the 9,999 cap. The sample verified the five-office batch. |
| IEM HRRR BUFKIT | 4,800 attempted, or 4,600 omitting KNYC | One station file per cycle, two cycles per date. Using only the previous 18Z cycle costs 2,400 attempts. |
| Kalshi individual market candles | **14,394**, plus 49 discovery calls | One 601-minute span per unique listed market covers both decisions. Six markets per event × 2,399 events. A successful discovery pass requires one cutoff call and two listings per series. The feasibility audit repeated listings after finding the overlap. |
| Kalshi with live batching | **5,860** estimated, plus the same 49 discovery calls | 5,616 historical market requests plus 244 live batches for 8,778 live tickers. Group by UTC date, at most 100 live tickers per call, two short windows per group. Historical single-market and live single-market routes were exercised. The batch saving uses documented limits. |

The counts assume successful requests without retries and the December 10 routing cutoff. A later pull must refresh the cutoff and recalculate the live/historical split. The 2,399 events cover every city-date combination except Houston on December 4. The NDFD grids have no verified station-level request count. [IEM CSV parameters](https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?help) · [AFOS bulk parameters](https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?help) · [Kalshi live batch limits](https://docs.kalshi.com/api-reference/market/batch-get-market-candlesticks) · [Offline cost calculation](../scripts/weather-forecast/candle_summary.py)

## 6. Issue cycles and decisions to fix before testing

| Decision | Primary NBP cycle | Public upload lag on ten dates | Fallback NBS cycle | Public upload lag on ten dates |
|---|---|---|---|---|
| D 00:00Z | D−1 19:00Z | 1h13m18s–1h52m42s, latest 20:52:42Z D−1 | D−1 18:00Z | 39m09s–1h00m04s, latest 19:00:04Z D−1 |
| D 10:00Z | D 07:00Z | 1h13m09s–1h21m37s, latest 08:21:37Z | D 06:00Z | 44m22s–54m14s, latest 06:54:14Z |

For each source, all **20 sampled objects** predated their decision and all **480 station/run combinations** contained the required event-day fields. This establishes availability for those dates. For the other 90 dates, the full pull can establish it at no extra request cost by reading the stored object’s `Last-Modified` on the same GET, verifying the internal issue time, and checking the target fields. Use only an object whose timestamp precedes the decision. The schedules alone cannot guarantee delivery. NBS shares the NBM production system and supplies a point and standard deviation. Its fallback covers loss of the primary percentile field or bulletin and can itself be missing during a production outage. [Publication and field probe](../scripts/weather-forecast/blend_cloud.py) · [NOAA NBP archive example](https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20261209/07/text/blend_nbptx.t07z) · [NOAA NBS archive example](https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.20261209/06/text/blend_nbstx.t06z)

Three choices materially affect what can be tested.

- **Target day.** The NBM “maximum” labelled D+1 00Z covers the 18 hours from D 12Z through D+1 06Z. The CLI covers a full local-standard day. In New York that means 05Z–05Z, and in Los Angeles 08Z–08Z. The windows include different overnight hours. Daylight-saving jurisdictions changed their civil clocks November 1. Phoenix stayed on MST, and the standard-time CLI boundary stayed fixed in every city. Pin the station, timezone and valid column explicitly. No station designation changed during the study. NOAA’s version history lists a scheduled November 3 NBM change. Sampled headers showed V5.0 through October 26 and omitted the version from November 6. [NBM field definitions](https://vlab.noaa.gov/web/mdl/nbm-textcard-v5.0) · [Model history](https://vlab.noaa.gov/web/mdl/nbm-versions) · [NWS climate-day definition](https://www.weather.gov/media/directives/010_pdfs/pd01010004curr.pdf)
- **Distribution.** Five quantiles do not uniquely determine one- or two-degree bucket probabilities. Before seeing outcomes, specify treatment of integer rounding, tied quantiles, interpolation, tails and the transformation of the fallback point and SD. Distinguish missing fields, late uploads, missing city-days and any settlement handled under a material-error rule. [NBM card definitions](https://vlab.noaa.gov/web/mdl/nbm-textcard-v5.0) · [Example market rules](https://api.elections.kalshi.com/trade-api/v2/events/KXHIGHNY-26DEC09?with_nested_markets=true)
- **Benchmark.** An exact-minute rule would discard many sampled quotes, potentially selecting more active markets. If the declaration instead permits an earlier completed bar, specify its maximum age, require both closes, and exclude any bar ending after the decision. The snapshot checks establish the presence of fields. Calibration, executable volume and earnings remain untested. [Candle fields and endpoints](https://docs.kalshi.com/api-reference/market/get-market-candlesticks)

All retained projections, per-market URLs and the request ledger are in `C:\Users\Ryanp\Projects\research-ideas-data\weather-forecast\`. In particular, `blend_cloud_p.json` and `blend_cloud_s.json` record issue, publication, decision and station flags, `candle-sample.json` records price-field presence, and `hours.json` records the hourly counts. From the repository root, `python -B research/scripts/weather-forecast/verify.py` recomputes the headline coverage and request counts offline. Run `python -B research/scripts/weather-forecast/stations.py` and `python -B research/scripts/weather-forecast/candle_summary.py` for the station and market detail. No forecast was compared with a price or a settlement.
