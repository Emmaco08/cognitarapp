function scene(s){
 reset(false)
 if(s.startsWith('shape-')){chosen=+s.slice(6);greeting=chosen;suggestionSet=chosen;return welcome()}
 if(s==='start'||!s)return
 if(s==='short')return append('Hu','general')
 if(s==='long')return append('Could you compare the last two Biology tests for my class? Please include a table and show me which scores changed.','table')
 if(s==='dialogue'){append(promptFor.remediate,'remediate');return append('Yes','guide')}
 if(s==='revision'){append(promptFor.remediate,'remediate');return append('Yes, but change the topic','clarifyGuide')}
 if(['plus','settings','tools','library','memory','saved','playbook','scanStart','preference','forget','privacy','delete','rename','why'].includes(s))return s==='scanStart'?scanStart():action(s)
 if(s==='generate'||s==='principal')return action('tool:'+s)
 if(s==='memoryOff'){allowLearn=allowRecall=false;noMemory=true;return memory()}
 if(s==='mixed'){files=[sample(),{...sample('Upload failed'),name:'Worksheet page 2.pdf'}];draft=promptFor.scan;return composer()}
 if(s==='corrected'){unclear='Carbon dioxide';append(promptFor.scan,'scan');return reviewQuestions()}
 if(s==='examTools'){cat='Exams';return palette()}
 if(s==='chatMenu')return action('chatMenu:0')
 if(s==='search'||s==='empty')return library(s==='empty'?'zzzz':'Biology')
 if(s==='toolSearch'){query='paper';return palette()}
 if(s==='web'){web=true;return setDraft(promptFor.research)}
 if(['upload','checking','attached','failure','preview','unsupported'].includes(s)){
 draft=promptFor.scan;files=[sample(({upload:'Uploading',checking:'Checking',failure:'Upload failed',unsupported:'Unsupported file'})[s])];composer();if(s==='preview')preview(0);return
 }
 if(s.startsWith('work-')){busy=true;sendState();return append(promptFor[s.slice(5)]||'Confirm registration',s,1,1)}
 const base=({details:'draft',message:'research',reply:'research',feedback:'research',sources:'research',source:'research',expand:'table',inspect:'scan',review:'scan',policy:'student',handover:'created',reveal:'created',expired:'created',approve:'approval'})[s]||s
 if(base==='ce')subject='Common Entrance'
 append(promptFor[base]||(['pending','confirm','created','uncertain','conflict'].includes(base)?'Register Amara Obi in SS 3':base==='restricted'?'Create a regular paper':base==='imported'?'Add both to Cell biology':base==='made'?'Prepare the draft':base==='guide'?'Yes, make the guide.':base==='no'?'No':'Compare my class results'),base)
 if(s==='inspect')inspect(1)
 else if(s==='reveal'||s==='expired'){handed=s==='expired';revealed=s==='reveal';handover()}
 else if(s!==base)action(s+':0')
}
scene(demoKey)
window.addEventListener('hashchange',()=>location.reload())
