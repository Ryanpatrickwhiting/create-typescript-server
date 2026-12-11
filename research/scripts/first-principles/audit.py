"""Exploratory only. Uses finished studies' saved inputs and fills. No database or HTTP."""
import datetime as dt
import gzip
import json
import math
from pathlib import Path
from statistics import mean, stdev

root = Path(r"C:\Users\Ryanp\Projects\research-ideas-data")
def read(path):
    return json.loads((root / path).read_bytes())

stamp = dt.datetime.fromisoformat
rates = {r["effectiveDate"]:r["percentRate"]/100 for r in read("funding-carry/effr.json")["refRates"]}
def lagged(t):
    return rates[max(d for d in rates if d < t.date().isoformat())]

# K3. Insist on exact Tuesday hedge bars and complete daily marks in the exploratory sample.
daily = sorted((stamp(r["funding_time"]),float(r["mark_price"]),r["funding_rate"])
               for r in read("kalshi-perps/kalshi-funding.json")["funding_rates"]
               if r["market_ticker"]=="KXGOLDPERP" and "2026-09-15" <= r["funding_time"][:10] <= "2026-12-08")
assert len(daily)==85 and len(set(t.date() for t,p,r in daily))==85
chart = read("kalshi-perps/hedge-GCG27.CMX.json")["reply"]["chart"]["result"][0]
quote = chart["indicators"]["quote"][0]
bars = {dt.datetime.fromtimestamp(t,dt.UTC):(o,c,l) for t,o,c,l in
        zip(chart["timestamp"],quote["open"],quote["close"],quote["low"]) if None not in (o,c,l)}
t0,p0,_ = daily[0]
t1,p1,_ = daily[-1]
h0,h1 = bars[t0][0],bars[t1][0]
print("K3 entry and exit",t0,p0,h0,t1,p1,h1)
N = 10_000
fund = sum(N*p/p0*r for t,p,r in daily[1:])
basis = N*(h1/h0-p1/p0)
print("funding, hedge less perp, maximum perp ratio",fund,basis,max(p/p0 for t,p,r in daily))
unit = float(next(m["contract_size"] for m in read("kalshi-perps/markets.json")["markets"]
                  if m["ticker"] == "KXGOLDPERP"))
same_ounces = N*unit/p0
equal_basis = same_ounces*(h1-h0) - N*(p1/p0-1)
print("future ounces, perpetual ounces, equal ounces price result, change",
      N/h0,same_ounces,equal_basis,equal_basis-basis)
for reserve in [.2,.30]:
    cash = N*(2/3+reserve)
    for label in ["flat7","flat3.5","none","dated"]:
        weeks = [-19]+[0]*10+[-19]
        credit = charge = 0
        for i,(t,p,r) in enumerate(daily[1:],1):
            w = (i-1)//7
            prev = daily[i-1][0]
            days = (t-prev).total_seconds()/86400
            drag = days * cash * lagged(t)/365.25
            if label=="dated":
                # Sensitivity only: 3.5 on all unallocated balance, start after Oct 15 mark.
                fraction = min(1,p/p0) if str(prev.date()) >= "2026-10-15" else 0
                interest = days * N * (2/3)*.035*(1+fraction)/360
            else:
                interest = days * N * (2/3)*{"flat7":.07,"flat3.5":.035,"none":0}[label]/365.25
            charge += drag
            credit += interest
            weeks[w] += N*p/p0*r + interest - drag
            if t.weekday()==1:
                old,op,_ = daily[i-7]
                weeks[w] += N*((bars[t][0]-bars[old][0])/h0-(p-op)/p0)
        assert abs(sum(weeks)-(fund+basis+credit-charge-38)) < 1e-7
        print("broker",reserve,label,"credit, drag, excess, annual %, t",
              *[round(x,5) for x in (credit,charge,sum(weeks),mean(weeks)/cash*365.25/7*100,
                                      mean(weeks)*math.sqrt(12)/stdev(weeks))])
for k in [1,2]:
    points = sorted((t,b[k]) for t,b in bars.items() if t0<=t<t1)
    low_t,low = min(points,key=lambda x:x[1])
    print("hourly",["","close","low"][k],len(points),low_t,low,
          "broker equity",N*(.2+low/h0-1),"required start at 6%",1-.94*low/h0)
    for mm in [0,.06,.08]:
        breach = [(t,p) for t,p in points if .2+p/h0-1 < mm*p/h0]
        print("threshold",mm,"counts, first",len(breach),breach[:1])

# M. Re-add primary fills from prices and recorded fees, independent of verdict and net columns.
fills = [f for f in read("maker-taker/score.json")["fills"] if f["scenario"]=="primary"]
for f in fills:
    assert f["unhedgedSize"] < 1e-9
    f["profit"] = f["size"]*(f["hedgePrice"]-f["entryPrice"])-f["makerFee"]-f["hedgeFee"]
    assert abs(f["profit"]-f["net"]) < 1e-7
    f["time"] = stamp(f["fillTime"]).astimezone(dt.UTC)
    f["capital"] = f["size"]-f["profit"]
for name,group in [("all",fills),("through",[f for f in fills if f["rule"]=="through"]),
                   ("oversized",[f for f in fills if f["size"]>f["tradeSize"]+1e-8]),
                   ("btc",[f for f in fills if "-btc-" in f["pair"]]),
                   ("btc70",[f for f in fills if f["pair"].endswith("70k-75k")]),
                   ("other",[f for f in fills if not f["pair"].endswith("70k-75k")]),
                   ("btc70 K yes",[f for f in fills if f["pair"].endswith("70k-75k") and
                                   ((f["strategy"]=="A")==(f["side"]=="YES"))])]:
    print("M",name,len(group),*(round(sum(f[k] for f in group),6) for k in ["size","profit","capital"]))
    if name=="btc":
        print("standalone BTC to Jan 1 at 4.14%",sum(f["capital"]*(stamp("2027-01-01T00:00:00Z")-f["time"]).total_seconds()
                                                      *.0414/(86400*365) for f in group))

# B. Re-read spot minute closes. The rule's endpoint choice was interval end on both.
for asset,slug in [("BTC","btcur"),("ETH","ethul")]:
    rows = sorted(read("bitnomial-funding/bn-"+slug+".json")["data"],key=lambda x:x["interval_end"])
    assert len(rows)==288 and all(r["funding_rate"]==.0001 for r in rows)
    index = [r["price_index"] for r in rows]
    times = [stamp(r["interval_end"]) for r in rows]
    days = (times[-1]-times[0]).total_seconds()/86400
    charge = sum(lagged(t-dt.timedelta(seconds=1))*(t-s).total_seconds()/86400*15000/365 for s,t in zip(times,times[1:]))
    funding = sum(r["funding_rate"]*N*r["price_index"]/index[0] for r in rows[1:])
    needed = {int(t.timestamp())-offset-60 for t in times for offset in [0,3600]}
    spot = {}
    for d in sorted({dt.datetime.fromtimestamp(t,dt.UTC).date() for t in needed}):
        with gzip.open(root/"funding-carry"/(asset+"-USD")/(str(d)+".jsonl.gz"),"rt") as fp:
            for line in fp:
                a = json.loads(line)
                if a[0] in needed:
                    spot[a[0]]=a[4]
    for shift in [0,3600]:
        prices = [spot[int(t.timestamp())-shift-60] for t in times]
        drift = N*(prices[-1]/prices[0]-index[-1]/index[0])
        good = sum(abs(i/index[0]/(p/prices[0])-1)<=.0025 for i,p in zip(index,prices))
        print("B",asset,shift,good,"payments",len(rows)-1,"days",days,"fund, price, drag, annual % at 1.5 and 1.0, max cost at 1.0",
              *[round(x,5) for x in (funding,drift,charge,
                 (funding+drift-charge-54)/15000*365/days*100,
                 (funding+drift-charge/1.5-54)/N*365/days*100,
                 funding+drift-charge/1.5-N*.04*days/365)])

    # K2. Attribute the published price result to unpaired coin moves and the
    # residual versus each local reference. Neither residual is a tradable price.
    k = sorted((stamp(r["funding_time"]),float(r["mark_price"]),r["funding_rate"])
               for r in read("kalshi-perps/kalshi-funding.json")["funding_rates"]
               if r["market_ticker"]=="KX"+asset+"PERP" and times[0]<=stamp(r["funding_time"])<=times[0]+dt.timedelta(weeks=13))
    b = [(t,v) for t,v in zip(times,index) if t<=times[0]+dt.timedelta(weeks=13)]
    original = read("kalshi-perps/bitnomial-"+str(rows[0]["product_id"])+".json")["data"]
    assert [(stamp(r["interval_end"]),r["price_index"]) for r in original[:len(b)]] == b
    assert all(r["funding_rate"]==.0001 for r in original[:len(b)])
    print("K2",asset,k[0],k[-1],b[0],b[-1], "min relative K mark",min(p for t,p,r in k)/k[0][1])
    extra = {int(t.timestamp())-60 for t,p,r in k}
    for d in sorted({dt.datetime.fromtimestamp(t,dt.UTC).date() for t in extra}):
        with gzip.open(root/"funding-carry"/(asset+"-USD")/(str(d)+".jsonl.gz"),"rt") as fp:
            for line in fp:
                a = json.loads(line)
                if a[0] in extra:
                    spot[a[0]]=a[4]
    kfund = -sum(p*r*N/k[0][1] for t,p,r in k[1:])
    bfund = sum(v*.0001*N/b[0][1] for t,v in b[1:])
    cash = N*(.5+2/3)
    ki = sum((t-s).total_seconds()/86400*.07*N*(2/3)/365.25 for (s,*_),(t,*_) in zip(k,k[1:]))
    # Same dated sensitivity as K3. Here the notional cap is sampled every 8 hours.
    dated = sum((t-s).total_seconds()/86400*.035*N*(2/3)/360 *
                (1+(min(1,p/k[0][1]) if s.date()>=dt.date(2026,10,15) else 0))
                for (s,*_),(t,p,_) in zip(k,k[1:]))
    drag = sum((t-s).total_seconds()/86400*lagged(t)*cash/365.25 for (s,*_),(t,*_) in zip(k,k[1:]))
    marks = N*(k[-1][1]/k[0][1]-b[-1][1]/b[0][1])
    base = kfund + bfund + ki - drag - 48
    scale = 365.25/91*100/cash
    print("K2 funding K B, interest, cash drag, marks, excess $, annual %, annual % excluding marks",
          *[round(x,5) for x in (kfund,bfund,ki,drag,marks,base+marks,scale*(base+marks),scale*base)])
    for off in [0,3600]:
        kc = [spot[int(t.timestamp())-60] for t,p,r in k]
        bc = [spot[int(t.timestamp())-60-off] for t,v in b]
        unmatched = N*(kc[-1]/kc[0]-bc[-1]/bc[0])
        print("K2 spot offset",off,"unmatched, residual, annual % after removing unmatched",
              *[round(x,5) for x in (unmatched,marks-unmatched,scale*(base+marks-unmatched))])
        if off==3600:
            print("K2 dated",asset,"credit and annual %, full and with extra $30 cost",
                  dated,scale*(base+marks-unmatched-ki+dated),scale*(base+marks-unmatched-ki+dated-30))

