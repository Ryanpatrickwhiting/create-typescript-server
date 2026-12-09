import {get,step} from './public.mjs';
const sources = {
  bis: 'https://www.bis.org/publ/work1087.htm',
  vix: 'https://www.cboe.com/tradable_products/vix/vix_futures/',
  vxhistory: 'https://www.cboe.com/us/futures/market_statistics/historical_data/',
  micro: 'https://www.cmegroup.com/markets/cryptocurrencies/bitcoin/micro-bitcoin.contractSpecs.html',
  fees: 'https://www.interactivebrokers.com/en/pricing/commissions-futures.php',
  cmefees: 'https://portal.interactivebrokers.com/en/accounts/fees/CME.php',
  roll: 'https://api.crossref.org/works?query.bibliographic=Limits%20to%20Arbitrage%20and%20Commodity%20Index%20Investment%20Front%20Running%20the%20Goldman%20Roll&rows=3&select=title,DOI,abstract,URL,author',
  counter: 'https://api.crossref.org/works?query.bibliographic=commodity%20index%20roll%20returns%20pressure%20in%20futures%20markets%20index%20trader%20Irwin%20roll&rows=4&select=title,DOI,abstract,URL,author',
  vixstudy: 'https://api.crossref.org/works?query.bibliographic=the%20vix%20futures%20basis%20evidence%20and%20trading%20strategies&rows=3&select=title,DOI,abstract,URL,author',
  fixing: 'https://api.crossref.org/works?query.bibliographic=Griffin%20Shams%20Manipulation%20in%20the%20VIX&rows=2&select=title,DOI,abstract,URL,author',
  fair: 'https://www.cmegroup.com/trading/equity-index/fairvalue.html',
  margins: 'https://www.interactivebrokers.com/en/trading/margin-futures-fops.php',
  btcfaq: 'https://www.cmegroup.com/articles/faqs/frequently-asked-questions-micro-bitcoin-futures.html',
  microequity: 'https://www.cmegroup.com/markets/equities/sp/micro-e-mini-sandp-500.contractSpecs.html',
  ether: 'https://www.cmegroup.com/markets/cryptocurrencies/ether/micro-ether.contractSpecs.html',
  carry: 'https://www.cmegroup.com/education/courses/introduction-to-grains-and-oilseeds/learn-about-grain-convergence.html',
  bulletin: 'https://www.cmegroup.com/market-data/daily-bulletin.html',
  notice:'https://www.cmegroup.com/content/dam/cmegroup/notices/clearing/2023/12/Chadv23-364.pdf',
  dailyquotes: 'https://www.cmegroup.com/market-data/terms-of-use.html'
};
for (const arg of process.argv.slice(2)) {
 const cut = arg.indexOf('=');
 const key = cut < 0 ? arg : arg.slice(0, cut);
 const target = cut < 0 ? sources[key] : arg.slice(cut + 1);
 if (!target) throw Error('Unknown label ' + key);
 const row = await get('structures-' + key, target);
 console.log(row.label,row.status,row.bytes,row.location??'',row.error??'');
 step('traditional futures source ' + key + ' ' + (row.status??row.error));
}
