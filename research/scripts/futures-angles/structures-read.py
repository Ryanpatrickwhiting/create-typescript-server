from pathlib import Path
from html.parser import HTMLParser
import sys, re, json, subprocess
base = Path(r'C:\Users\Ryanp\Projects\research-ideas-data\futures-angles')
class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.links = [], []
        self.skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script','style','noscript'): self.skip += 1
        if tag == 'a':
            d = dict(attrs)
            self.links.append(d.get('href','') or '')
        if not self.skip and tag in ('p','tr','div','h1','h2','td','li'): self.parts.append(' ')
    def handle_endtag(self, tag):
        if tag in ('script','style','noscript') and self.skip: self.skip -= 1
    def handle_data(self, data):
        if not self.skip: self.parts.append(data)
for name in sys.argv[1].split(','):
    file = base / ('structures-' + name)
    if not file.is_file(): print(name, 'no evidence file'); continue
    b = file.read_bytes()
    if b.startswith(b'%PDF'):
        s = subprocess.check_output(['pdftotext','-layout',str(file),'-'],encoding='utf-8',errors='replace')
        links = []
    elif b.lstrip().startswith(b'{'):
        obj = json.loads(b.decode())
        if 'items' in obj.get('message',{}):
            for item in obj['message']['items']: print(name,item.get('title'),item.get('DOI'),re.sub(r'<[^>]*>',' ',item.get('abstract',''))[:3800])
            continue
        s = b.decode(); links=[]
    elif b.lstrip().startswith(b'<'):
        p = Page()
        p.feed(b.decode('utf-8',errors='replace')); s = ''.join(p.parts); links=p.links
    else:
        s=b.decode('utf-8',errors='replace'); links=[]
    s = re.sub(r'\s+', ' ', s)
    print(name,len(b), s[:340])
    if len(sys.argv)==2: continue
    for pattern in sys.argv[2:]:
        matches=list(re.finditer(pattern,s,re.I))
        for m in matches[:5]: print('  ',s[max(0,m.start()-60):m.end()+240])
        ls=[u for u in dict.fromkeys(links) if re.search(pattern,u,re.I)]
        for u in ls[:7]: print('  link',u)

