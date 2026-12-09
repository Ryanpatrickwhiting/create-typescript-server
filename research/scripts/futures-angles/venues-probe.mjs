import {get,step} from './public.mjs';
import fs from 'node:fs';
const batch = JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
for(const [label,url] of Object.entries(batch)) { console.log(JSON.stringify(await get('venues-'+label,url))); }
step('CME and ForecastEx source group '+process.argv[2]+' checked');
