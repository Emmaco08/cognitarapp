// From mobile/src/stores/copilotStore.ts, 49069ca
const catalogue=[
  { id: 'web', label: 'Search the web', description: 'Search live internet sources, curricula, and policy references', roles: ['admin', 'teacher'], icon: 'search' },
  { id: 'brief', label: 'Daily briefing', description: 'Active exams, live attempts, alerts, and priorities', roles: ['admin', 'teacher'], icon: 'activity' },
  { id: 'audit-school', label: '360 school operations audit', description: 'Whole-school readiness score, coverage gaps, and pending queues', roles: ['admin'], icon: 'shield' },
  { id: 'principal', label: 'Principal board report', description: 'Export printable Principal & Board Executive Operations Report', roles: ['admin'], icon: 'chart' },
  { id: 'ce', label: 'Create Common Entrance', description: 'Create a new Common Entrance admissions exam', roles: ['admin'], icon: 'grad' },
  { id: 'ce-questions', label: 'Generate Entrance questions', description: 'Draft Common Entrance multiple-choice questions', roles: ['admin'], icon: 'edit' },
  { id: 'cutoff', label: 'Admissions cutoff simulator', description: 'Simulate Common Entrance pass rates and merit cutoffs', roles: ['admin'], icon: 'target' },
  { id: 'new-term', label: 'New term rollover plan', description: 'Stage a safe end-of-term rollover plan with Undo support', roles: ['admin'], icon: 'calendar' },
  { id: 'coverage', label: 'Curriculum & teacher matrix', description: 'Audit class form teachers, subjects covered, and exam gaps', roles: ['admin'], icon: 'doc' },
  { id: 'broadsheet', label: 'Class master broadsheet', description: 'Export printable A4 Class Master Broadsheet for any class', roles: ['admin'], icon: 'doc' },
  { id: 'approvals', label: 'Pending student approvals', description: 'Review students waiting for registration approval', roles: ['admin'], icon: 'users' },
  { id: 'teachers', label: 'Teacher workload & staffing', description: 'Inspect teacher assignments, form classes, and exam counts', roles: ['admin'], icon: 'teacher' },
  { id: 'students', label: 'Bulk student onboarding', description: 'Register or manage students across classes', roles: ['admin'], icon: 'users' },
  { id: 'classes', label: 'Academic class presets', description: 'Manage school classes or apply JSS/SS/Primary presets', roles: ['admin'], icon: 'layers' },
  { id: 'admins', label: 'Co-administrator accounts', description: 'View or manage school administrator accounts', roles: ['admin'], icon: 'shield' },
  { id: 'usage-insights', label: 'Feature usage insights', description: 'Automatic report on adoption score, most used, and unused features', roles: ['admin'], icon: 'trend' },
  { id: 'subjects', label: 'Subject catalog registry', description: 'Inspect, add, rename, merge, or seed official school subjects', roles: ['admin'], icon: 'book' },
  { id: 'ce-staff', label: 'Common Entrance staff delegation', description: 'Grant or revoke tiered Common Entrance access for teachers', roles: ['admin'], icon: 'key' },
  { id: 'handover', label: 'Exam handover & co-teachers', description: 'Transfer exam ownership or assign co-teachers and editors', roles: ['admin'], icon: 'arrow-right' },
  { id: 'settings', label: 'School & portal settings', description: 'Inspect or update school calendar, anti-cheating, and portal config', roles: ['admin'], icon: 'settings' },
  { id: 'logs', label: 'Security & audit logs', description: 'Review live proctoring warnings and administrative audit trail', roles: ['admin'], icon: 'clock' },
  { id: 'blueprint', label: 'Exam blueprint builder', description: "Generate a Bloom's-balanced multi-section MCQ exam", roles: ['teacher'], icon: 'file-plus' },
  { id: 'forms', label: 'Generate Form B', description: 'Create an isomorphic parallel version of an exam', roles: ['teacher'], icon: 'copy' },
  { id: 'remediate', label: 'Class remediation plan', description: 'Build tiered student groups and a printable reteach sheet', roles: ['teacher'], icon: 'book' },
  { id: 'brief-parent', label: 'Parent progress summary', description: "Draft a clear, constructive update for a student's parents", roles: ['teacher'], icon: 'mail' },
  { id: 'remarks', label: 'Report card remarks', description: 'Draft concise report card remarks for a student or class', roles: ['teacher'], icon: 'edit' },
  { id: 'generate', label: 'Generate MCQ questions', description: 'Draft exam-ready multiple-choice questions on any topic', roles: ['teacher'], icon: 'edit' },
  { id: 'doctor', label: 'Item & distractor doctor', description: 'Analyze item accuracy, discrimination, and dead distractors', roles: ['admin', 'teacher'], icon: 'search' },
  { id: 'forensics', label: 'Exam integrity forensics', description: 'Detect rapid guessing, collusion pairs, and answer anomalies', roles: ['admin', 'teacher'], icon: 'shield' },
  { id: 'readiness', label: 'Exam readiness check', description: 'Audit question quality, answer keys, duplicates, and pacing', roles: ['admin', 'teacher'], icon: 'check-circle' },
  { id: 'at-risk', label: 'At-risk students', description: 'Find struggling students below the pass threshold', roles: ['admin', 'teacher'], icon: 'target' },
  { id: 'invigilate', label: 'Live invigilation', description: 'Check live exam sessions, resume requests, and warnings', roles: ['admin', 'teacher'], icon: 'activity' },
  { id: 'compare', label: 'Compare classes', description: 'Side-by-side class performance and average scores', roles: ['admin', 'teacher'], icon: 'chart' },
  { id: 'promote', label: 'Promote class students', description: 'Stage a student or Form Class promotion with Undo support', roles: ['admin', 'teacher'], icon: 'trend' },
]
const aliases={web:'research',blueprint:'draft',forms:'parallel',approvals:'approval',readiness:'ready',compare:'table',invigilate:'support'}
const toolGroup=id=>['admins','teachers','students','handover','promote','classes','brief-parent','remarks','at-risk'].includes(id)?'People':['doctor','generate','ce-questions','ce-staff','forensics','cutoff','readiness'].includes(id)?'Exams':'Insights'
function extras(){
 for(const t of catalogue){
  if(!t.roles.includes(role)||tool(aliases[t.id]||t.id))continue
  tools.push([t.id,t.icon,t.label,toolGroup(t.id),t.description,role])
 }
}
function prepare(t){
 sheet(t.label,note(t.description)+gap+input('scope','Focus',t.id.startsWith('ce-')?'Common Entrance':'SS 3')+input('extra','Instructions','','Optional details')+gap+act('composeTool:'+t.id,'Add to message'),false,'tools')
}
function examplePlan(t){
 return para('Let’s check the scope before going further.')+card('Review request',t.label,'<p>'+text(t.description)+'</p>'+note('School records stay unchanged until you review the action.')+gap+pair('editTurn','Revise','no','Dismiss'))
}

