from pathlib import Path
import json,os
os.chdir(Path(__file__).resolve().parent)
scenes=json.loads(Path('scenes.json').read_text())
ids=[s['role']+'-'+s['state'] for s in scenes]
assert len(set(ids))==len(scenes)
for theme in ['light','dark']:
 base=Path('reference',theme)
 frames=json.loads((base/'frames.json').read_text())
 assert [s['id'] for s in frames]==ids
 assert all(s['layers'] for s in frames)
 assert set(p.stem for p in base.glob('*.png'))==set(ids)
 for key in ids:
  data=(base/(key+'.png')).read_bytes()
  assert data[:4]==b'\x89PNG' and int.from_bytes(data[16:20],'big')==390 and int.from_bytes(data[20:24],'big')==844
gallery=Path('screens.html').read_text()
lines=['# Copilot screen pairs','', '[Implementation brief](../copilot.md) · [Interactive atlas](https://appdesign.cognitara.net/copilot/screens.html) · [Motion](MOTION.md) · [Service behaviour](INTELLIGENCE.md)','',f'{len(ids)} scenarios, two themes each. Select a state name for its interactive view. The PNGs are the resting visual targets. Run through the links from the [offline atlas](screens.html) when working locally.','']
last=''
for s,key in zip(scenes,ids):
 assert s['link'] in gallery
 if last!=s['group']:
  last=s['group']
  lines.extend(['','## '+last,'','| Role | Interactive state | Screenshots |','|---|---|---|'])
 lines.append(f"| {s['role']} | [{s['state']}](https://appdesign.cognitara.net/copilot/{s['link']}) | [Light](reference/light/{key}.png) · [Dark](reference/dark/{key}.png) |")
Path('SCREENS.md').write_text('\n'.join(lines)+'\n')
print(len(ids),'scenarios,',len(ids)*2,'screenshots and two sets of frame data verified')
