"""Build the optional school-preview shell into a separate directory.
Pass a directory containing the unchanged public V11 deployment and a fresh output path.
The signed V11 design-reference tree is left alone.
"""
import sys,shutil,hashlib
from pathlib import Path
src,dst=map(Path,sys.argv[1:])
here=Path(__file__).resolve().parent
assert hashlib.sha256((src/'index.html').read_bytes()).hexdigest()=='cfe14c8473f6e3506cef938aa9d82fe8ce99916e94abcde89fb61d3fc615e19e'
dst.mkdir(exist_ok=True)
for f in ['book.webp','dna.webp','equations.js','paper.webp','pass.webp','pdf.min.js','pdf.worker.min.js','server.webp']:
 shutil.copy(src/f,dst/f)
(dst/'copilot').mkdir(exist_ok=True)
for f in ['index.html','screens.html']:
 shutil.copy(here/f,dst/'copilot'/f)
s=(src/'index.html').read_text()
flower=(here/'app/ui.js').read_text().split('const flower=')[1].splitlines()[0]
s=s.replace("class=\"copNav\">' + waveIcon()", "class=\"copNav\">' + "+flower)
s=s.replace('</style>', '''.nav .copNav{width:44px;height:44px;border-radius:50%}.copNav svg{stroke:currentColor;fill:none;stroke-linecap:round}.copNav ellipse{animation:cpPetal .8s var(--ease) backwards}@keyframes cpPetal{from{stroke-dasharray:1 80;opacity:.1}to{stroke-dasharray:60 80}}
@media(prefers-reduced-motion:reduce){.copNav ellipse{animation:none}}</style>''',1)
s=s.replace("function nav() {",'''function staffPreview(){
 const pane=document.createElement('iframe');
 pane.src='/copilot/?role='+(admin()?'admin':'teacher')+'&theme='+(theme?'dark':'light');
 pane.title='Copilot';
 pane.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:none;z-index:99;background:var(--paper)';
 app.appendChild(pane);
 pane.onload=()=>{if(!reduce.matches)pane.animate([{opacity:.2,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:365,easing:'cubic-bezier(.18,.84,.22,1)'})}
 const exit=e=>{
   if(e.origin!==location.origin||e.source!==pane.contentWindow||!navLinks().find(([k])=>k===e.data?.copilotNav&&k!=='copilot'))return;
   window.removeEventListener('message',exit);
   pane.remove();
   if(theme!==e.data.theme)changeTheme();
   go(e.data.copilotNav,'','root')
 };
 window.addEventListener('message',exit);
}
function nav() {''')
s=s.replace("case 'nav':\n            go(x, '', 'root');","""case 'nav':
            if (x==='copilot' && !student() && !tour && !location.search.includes('classic=1')) {staffPreview();break;}
            go(x, '', 'root');""")
assert 'staffPreview();break' in s and 'cpPetal' in s
(dst/'index.html').write_text(s)
