"""Extract one screen as a compact layer list or expand a control with its actual styles."""
import json,argparse
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('screen',nargs='?')
p.add_argument('--theme',choices=['light','dark'],default='light')
p.add_argument('--width',type=int,choices=[320,390,430],default=390)
sel=p.add_mutually_exclusive_group()
sel.add_argument('--layer',type=int)
sel.add_argument('--action')
sel.add_argument('--field')
a=p.parse_args()
root=Path(__file__).resolve().parent/'handoff'
def read(path):return json.loads((root/path).read_text())
screens=read('replication.json')['screens']
if not a.screen:
 print('\n'.join(screens))
 raise SystemExit
if a.screen not in screens:p.error('Unknown screen. Run with no arguments to list all IDs.')
var=a.theme+'-'+str(a.width)
if var not in screens[a.screen]['variants']:p.error('Dark captures available at 390 only')
meta=screens[a.screen]['variants'][var]
src=read(meta['layout'])
nodes=src['nodes']
def enrich(n):
 styles={k:src['styles'][n[k]] for k in ('styles','before','after') if k in n}
 candidates=read('actions.json')['candidates'].get(n.get('action','').split(':')[0],[])
 return {**n,**styles,'actionSources':candidates,'children':[c['i'] for c in nodes if c['parent']==n['i']]}
if a.action is not None or a.layer is not None or a.field is not None:
 items=[enrich(n) for n in nodes if (a.layer is not None and a.layer==n['i']) or (a.action and a.action==n.get('action')) or (a.field and a.field==n.get('id'))]
 if not items:p.error('Nothing matched. Run with the screen ID only to see layers.')
 print(json.dumps(dict(id=a.screen,variant=var,reference=meta.get('reference'),matches=items),indent=2,ensure_ascii=False))
else:
 print(a.screen,var,src['viewport'],src['units'])
 print('index | parent | element | bounds | id | class | action | text')
 for n in nodes:
  print(' | '.join(str(x) for x in (n['i'],n['parent'],n['tag'],n['bounds'],n.get('id',''),n.get('classes',''),n.get('action',''),' '.join(t['text'] for t in n.get('text',[]))[:90])))
