const otherPrompts={patch:'Improve question 2',patched:'Apply the new wording.',undo:'Undo my last change',reportCard:'Prepare a report for the principal.',partial:'Register the 3 approved students.',stale:'Update my exam settings.',waiting:'Check my paper.',blocked:'Make questions from this photo.',chart:'How is SS 3 doing?',resume:'Continue where we left off.',clarify:'Show me the results.',revoked:'Open the admission report.',print:'Prepare a handout.'}
Object.assign(promptFor,otherPrompts)
function special(k){
 switch(k){
 case 'patch':return card('Question 2','Suggested change',section('Original')+'<p class="dim">What gas is released?</p>'+section('Replacement')+'<p>Which gas is released during the light reactions of photosynthesis?</p>'+note('Key A · Oxygen. Choices and marks stay the same.')+gap+pair('no','Keep original','applyPatch','Apply change'))
 case 'patched':return card('Saved','Question updated','<p>Cell biology · Question 2</p>'+act('undo','Undo change',true))
 case 'undo':return card('Undo change','Restore question 2?','<p>The wording will revert to “What gas is released?”</p>'+pair('no','Cancel','restored','Restore'))
 case 'restored':return para('The original wording has been restored.')
 case 'reportCard':case 'print':return card('Printable · 1 page',admin?'Principal’s briefing':'Biology revision',report()+act('print','Preview document'))
 case 'partial':return card('Needs attention','2 of 3 registered',steps(['Registration 1 · Active','Registration 2 · Active','Registration 3 · Username taken'],2).replace('dot spin','dot')+gap+act('fixOne','Fix remaining record'))
 case 'stale':return card('Draft changed','Check the latest version',note('Another teacher updated the duration to 30 minutes. Review the plan again.')+gap+act('tool:draft','Refresh plan'))
 case 'waiting':return card('Taking longer','Still checking your draft','<p>You can leave this chat and return later.</p>'+act('pauseWork','Stop request',true))
 case 'blocked':return card('Couldn’t read the image','Try a clearer photo','<p>Keep the whole page in frame and avoid shadows over the answers.</p>'+act('scan','Choose another file'))
 case 'chart':return para('The class average rose by 8 percentage points.')+card('SS 3 · 36 students','Biology',[[62,'Test 1'],[70,'Test 2']].map(([v,t])=>`<div class="spread"><b>${t}</b>${v}%</div><div class="chart"><span style="width:${v}%"></span><span style="flex:1"></span></div>`).join('')+note('Summary of released scores only.'))
 case 'resume':return card('From your last chat','Continue the Biology draft?','<p>SS 3 · 5 questions · Last edited today</p>'+pair('no','Start fresh','tool:draft','Review draft')+line('memory','brain','Why this appeared','Recent chats are on'))
 case 'clarify':return para('Which results do you mean?')+follow(['tool:table','SS 3 · Biology tests','chart'],['showChart','SS 3 · Class averages','users'],['change','Choose another class','edit'])
 case 'revoked':return card('Access changed','Report unavailable','<p>Your current school permissions no longer include this report.</p>'+act('tools','View available tools'))
 }
}
function report(){return `<div class="paper"><b>CEDAR HEIGHTS COLLEGE</b><p>${admin?'Principal’s briefing':'Biology · Revision guide'}</p><hr><p>${admin?'One registration is awaiting review. Check class capacity before approval.':'Explain why a plant needs sunlight. Label the chloroplast and trace the path of water through the plant.'}</p><hr><small>School copy &nbsp; · &nbsp; 01</small></div>`}

