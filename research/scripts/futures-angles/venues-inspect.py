import sys,re,csv,collections,html,pathlib
from html.parser import HTMLParser
import fitz
d=pathlib.Path('C:/Users/Ryanp/Projects/research-ideas-data/futures-angles')
class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts=[]
        self.skip=0
        self.links=[]
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style'): self.skip+=1
        if tag=='a': self.links.append(dict(attrs).get('href',''))
    def handle_endtag(self,tag):
        if tag in ('script','style'): self.skip=max(0,self.skip-1)
    def handle_data(self,data):
        if not self.skip: self.parts.append(data)
if sys.argv[1]=='tape':
    out=collections.defaultdict(list)
    for row in csv.DictReader((d/'venues-fex-tape').open(encoding='utf8')):
        out[row['event_contract'].split('_')[0]].append(row)
    for key in 'FES FNQ METLG COMCO COMCP METLS CFBTC JPUSD USEUR USAUD INBDI'.split():
        r=out[key]
        if not r: continue
        mins=collections.Counter(x['pair_time'][:16] for x in r)
        print(key,len(r),'prints',len(mins),'active minutes',sum(int(x['quantity']) for x in r),'pairs',r[0])
else:
    for label in sys.argv[2:]:
        path=d/('venues-'+label)
        if not path.is_file() or path.stat().st_size==0: continue
        if path.read_bytes()[:4]==b'%PDF': t=' '.join(x.get_text() for x in fitz.open(path))
        else:
            doc=Page();doc.feed(path.read_text(encoding='utf8',errors='replace'))
            if sys.argv[1]=='links': print(label,' '.join(x for x in doc.links if re.search('fees|commission|event-contract|settle|rulebook|fee-schedule|prediction-market',x,re.I))[-5000:]);continue
            t=' '.join(doc.parts)
        t=re.sub(r'\s+',' ',t)
        if sys.argv[1]=='start': print(label,t[:9800])
        elif sys.argv[1]=='find':
            expr=sys.argv[2]
            snips=[t[max(0,m.start()-70):m.end()+140] for m in re.finditer(expr,t,re.I)]
            print(label,' // '.join(snips[:20]))

