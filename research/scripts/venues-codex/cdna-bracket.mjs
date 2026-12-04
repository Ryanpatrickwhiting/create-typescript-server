// Use the same historical fill and fee arithmetic for the exploratory and
// held-out CDNA/Kalshi comparisons. Binary searches use fractional UTC ms.
export const usd = x => Math.round(x * 100) / 100;

export function lowerBound(data, ms) {
  let lo=0, hi=data.length;
  while (lo<hi) {
    const mid=Math.floor((lo+hi)/2);
    if (data[mid].ms<ms) lo=mid+1;
    else hi=mid;
  }
  return lo;
}
export function marketTape(chron) {
  return (start,end,side) => chron.slice(lowerBound(chron,start),lowerBound(chron,end))
    .filter(k=>k.taker_side===side).map(k=>({size:Number(k.count_fp),
      price:Number(k[side+"_price_dollars"]),time:k.created_time})).sort((a,b)=>a.price-b.price);
}

export function bracketPricer({ offered, timeMs, closeMs, feeModel, multiplier, cWinner, kWinner }) {
  return (t,buyCdnaYes,span,maxKalshiPrice=1,earliestKalshiMs=-Infinity) => {
    const ms = timeMs(t.time);
    const side = buyCdnaYes ? "no" : "yes";
    const cPrice = buyCdnaYes ? t.price : 1-t.price;
    const before=offered(Math.max(ms-span,earliestKalshiMs),ms,side);
    const after=offered(Math.max(ms,earliestKalshiMs),ms+span,side);
    const fills=[];
    let amount=0, i=0, j=0;
    while(i<before.length && j<after.length && amount<t.qty-1e-8) {
      const price=Math.max(before[i].price,after[j].price);
      if (price>maxKalshiPrice+1e-9 || 1-cPrice-.04-price-.07*multiplier*price*(1-price)<=0) break;
      const size=Math.min(before[i].size,after[j].size,t.qty-amount);
      fills.push({price,size,before:before[i].time,after:after[j].time});
      before[i].size-=size; after[j].size-=size; amount+=size;
      if (before[i].size<=1e-8) i++;
      if (after[j].size<=1e-8) j++;
    }
    const count=Math.floor(amount+1e-8);
    let trim=amount-count;
    while (trim>1e-8 && fills.length) {
      const f=fills.at(-1), cut=Math.min(trim,f.size);
      f.size-=cut; trim-=cut;
      if (f.size<1e-8) fills.pop();
    }
    const kFees=feeModel.feeOfFills(fills,"taker");
    const kCost=fills.reduce((n,x)=>n+x.price*x.size,0);
    const cWins = cWinner === buyCdnaYes;
    const kWins = kWinner !== buyCdnaYes;
    const kCash=kCost+kFees;
    const cCash=count*(cPrice+.02);
    const cash=kCash+cCash;
    const netRaw=count*(1-cPrice-.04)-kFees-kCost;
    const net=usd(netRaw);
    const realized=usd(count*(Number(cWins)+Number(kWins)-cPrice-.02-(cWins ? .02 : 0))-kFees-kCost);
    const settleSeconds=(closeMs-ms)/1000;
    const returnPct=cash ? 100*netRaw/cash : null;
    return {...t,buyCdnaYes,cPrice,count,kFees,kAvg:count?kCost/count:null,net,
      wins:[cWins,kWins],realized,kCash,cCash,cash,returnPct,settleSeconds,
      annualPctAtClose:cash ? returnPct*365*86400/settleSeconds : null,
      annualPctOneDayLater:cash ? returnPct*365*86400/(86400+settleSeconds) : null,
      beforeRange:count?fills.map(x=>x.before).sort().filter((_,i,a)=>i===0||i===a.length-1):[],
      afterRange:count?fills.map(x=>x.after).sort().filter((_,i,a)=>i===0||i===a.length-1):[]};
  };
}
