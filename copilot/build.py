from pathlib import Path
import base64,json,os
os.chdir(Path(__file__).resolve().parent)
src=Path('app')
assets=Path('../design-reference/assets')
font=''
for family,name in [('Jakarta','PlusJakartaSans'),('Mono','GeistMono')]:
 data=base64.b64encode((assets/f'fonts/ui/{name}-Variable.woff2').read_bytes()).decode()
 font+=f"@font-face{{font-family:{family};font-weight:100 900;src:url(data:font/woff2;base64,{data}) format('woff2')}}"
sprite=(assets/'icons/cognitara-icons.svg').read_text()
icons={
 'robot':'M6 6h12q3 0 3 3v8q0 3-3 3H6q-3 0-3-3V9q0-3 3-3M12 6V2M10 2h4M8 11v2M16 11v2M9 16q3 2 6 0M1 11v4M23 11v4',
 'pages':'M12 7Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 2v13M5 9l4 1m6 0 4-1m-14 4 4 1m6 0 4-1',
 'camera':'M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 'image':'M3 3h18v18H3Z M3 17l7-7 6 6 2-2 3 3 M17 7a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 'scan':'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M2 12h20',
 'globe':'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20M12 2q-8 10 0 20 8-10 0-20Z',
 'up':'M12 20V4M5 11l7-7 7 7',
 'brain':'M12 5c-2-5-8-2-7 2-3 1-4 6-1 8-1 4 3 6 5 5l3-2 3 2c2 1 6-1 5-5 3-2 2-7-1-8 1-4-5-7-7-2v13 M5 7l2 2m12-2-2 2M4 15l3-1m13 1-3-1'}
sprite=sprite.replace('</svg>',''.join(f'<symbol id="i-{k}" viewBox="0 0 24 24"><path d="{v}"/></symbol>' for k,v in icons.items())+'</svg>')
js='\n;\n'.join((src/(n+'.js')).read_text() for n in ['particles','catalogue','ui','answers','panels','extended','actions','scenes'])
Path('index.html').write_text((src/'frame.html').read_text().replace('SPRITE',sprite).replace('/*CSS*/',font+(src/'design.css').read_text()).replace('/*JS*/',js))
groups={
'Welcome':'start settings privacy web '+' '.join('shape-'+str(i) for i in range(1,13)),
'Find & revisit':'library search empty chatMenu rename delete saved playbook tools generate examTools toolSearch',
'Personalisation':'memory memoryOff resume preference why learn remembered forget',
'Attach & extract':'plus scanStart upload mixed checking failure unsupported attached preview work-scan scan inspect review corrected blocked imported',
'Discuss':'short long dialogue revision general clarify work-general message reply feedback remediate guide no',
'Research & results':'work-research research sources source noSource simple work-table table expand decline chart',
'Plan & act':'work-draft draft details made patch patched undo print ready parallel brief support work-student student policy confirm conflict pending work-saving created handover reveal expired uncertain',
'Admin':'start short table tools library approval approve principal reportCard partial revoked school ce restricted',
'Recovery':'error offline stopped waiting stale'}
gallery='<meta name="viewport" content="width=device-width,initial-scale=1"><title>Copilot · Interaction atlas</title><style>body{margin:40px auto;max-width:920px;padding:0 18px;font:16px/1.5 system-ui}section{display:flex;gap:8px;flex-wrap:wrap}a,button{font:inherit;background:#eee;color:#141414;padding:10px 17px;border-radius:22px;text-decoration:none;border:none;cursor:pointer}h1,h2{letter-spacing:-.05em}small{color:#666}a:hover,button{background:#111;color:white}</style><h1>Copilot / Interaction atlas</h1><p>Design study · Fictional school data. Files stay in this browser. Responses, uploads and changes are simulated.</p><button onclick="document.querySelectorAll(\'a\').forEach(a=>a.href=a.href.replace(\'theme=light\',\'theme=dark\'))">Dark</button> <button onclick="location.reload()">Light</button>'
scenes=[]
for group,keys in groups.items():
 gallery+=f'<h2>{group}</h2><section>'
 for k in keys.split():
  role='admin' if group=='Admin' else 'teacher'
  link=f'index.html?role={role}&theme=light#{k}'
  scenes.append(dict(group=group,role=role,state=k,link=link))
  gallery+=f'<a href="{link}">{k.replace("-"," ").title()}</a>'
 gallery+='</section>'
Path('screens.html').write_text(gallery)
Path('scenes.json').write_text(json.dumps(scenes,indent=2)+'\n')
print(len(scenes),'scenarios')
