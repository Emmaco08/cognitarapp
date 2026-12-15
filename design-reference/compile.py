from pathlib import Path
from base64 import b64encode as b64
import json
P=Path
repo=P('assets')
def encode(p,m):
 return 'data:'+m+';base64,'+b64(p.read_bytes()).decode()
style=''
for name,path,weight in [('Jakarta','PlusJakartaSans-Variable','200 800'),('Mono','GeistMono-Variable','100 900')]:
 style+='@font-face{font-family:'+name+';font-weight:'+weight+';src:url('+encode(repo/('fonts/ui/'+path+'.woff2'),'font/woff2')+') format("woff2");font-display:swap}'
assets={p.stem:encode(p,'image/png') for p in P('art').glob('*.png')}
sprite=(repo/'icons/cognitara-icons.svg').read_text()
scripts='\n'.join(P(f+'.js').read_text() for f in ['mobile','student','staff','studio','motion','commands','experience','assistant','work','room','invigilation','pocket','campus','faculty','builder','maths','mentor','imports','particles','conversation','visual','principal','oversight','directory','admission','records','school','personal','tour','actions'])
s=P('prototype.html').read_text().replace('STYLES',style+P('style.css').read_text()+P('v5.css').read_text()+P('student.css').read_text()+P('faculty.css').read_text()+P('v9.css').read_text()+P('admin.css').read_text()+P('welcome.css').read_text()).replace('SPRITE',sprite).replace('ASSETS',json.dumps(assets)).replace('SCRIPTS',scripts)
vendor=repo/'vendor/katex'
mathjs=(vendor/'katex.min.js').read_bytes()+b';\n'+(vendor/'contrib/mhchem.min.js').read_bytes()
P('public/equations.js').write_bytes(mathjs)
s=s.replace('</head>','<script src="equations.js"></script></head>')
P('public/index.html').write_text(s)
s=s.replace('src="equations.js"','src="'+encode(P('public/equations.js'),'text/javascript')+'"')
P('CogniTara-Mobile-v11.html').write_text(s)
