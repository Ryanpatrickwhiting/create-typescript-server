import fs from 'node:fs';
import path from 'node:path';
import {get, directory, step} from './public.mjs';
const mode = process.argv[2];
const benchmark = 'https://benchmarks.pyth.network/v1/shims/tradingview/';
const hermes = 'https://hermes.pyth.network/v2/price_feeds?query=';
const end = Math.floor(Date.parse('2026-12-08T16:30:00Z')/1000);
const hist = (sym, res='1', from=end-300, to=end)=>benchmark+'history?'+new URLSearchParams({symbol:sym,resolution:res,from,to});
const tasks = {
  first:{
    'pyth-xau.json':hist('Metal.XAU/USD'),
    'pyth-eur.json':hist('FX.EUR/USD'),
    'pyth-gold-search.json':benchmark+'search?query=GOLD&limit=15',
    'pyth-wti-search.json':benchmark+'search?query=WTI&limit=15',
    'pyth-10y-search.json':benchmark+'search?query=10Y&limit=15',
    'pyth-metals.json':hermes+'XAU',
    'pyth-oil.json':hermes+'WTI',
    'pyth-refs.html':'https://docs.pyth.network/price-feeds/core/use-historical-price-data',
    'pyth-chart.html':'https://docs.pyth.network/price-feeds/core/use-historical-price-data/tradingview-integration',
    'pyth-pro.html':'https://docs.pyth.network/price-feeds/pro',
    'ust-2026.xml':'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=2026',
    'sp500.csv':'https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500&cosd=2026-11-01',
  },
};
if (mode in tasks) {
 step('reference feeds '+mode+' probing');
 for (const [name,url] of Object.entries(tasks[mode])) {
   const row = await get('references-'+name,url);
   console.log(name,row.status,row.error || row.bytes,row.location||'');
 }
 step('reference feeds '+mode+' fetched');
} else if (mode==='inspect') {
 for (const name of fs.readdirSync(directory).filter(n=>n.startsWith('references-'))) {
   const body=fs.readFileSync(path.join(directory,name),'utf8');
   console.log(name,body.startsWith('<')?body.slice(0,190):body.slice(0,1380));
 }
}
