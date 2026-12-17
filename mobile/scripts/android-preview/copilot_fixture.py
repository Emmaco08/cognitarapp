"""Only used on a private test branch. Never publish a QA APK, use a real school, or send network traffic off runner."""
import json, os, re, subprocess, sys, threading, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT=8399; BASE='http://127.0.0.1:8399'; PKG='net.cognitara.mobile.preview'
S={'school_code':'CT-TEST1','school_name':'Synthetic School','current_term':'First term','academic_session':'2026/27','classes':['SS 2'],'specialisations':['General'],'allow_student_login':True,'allow_teacher_login':True,'portal_enabled':True}
U={'id':10,'username':'teacherfixture','full_name':'Teacher Fixture','assigned_classes':['SS 2'],'school_name':S['school_name'],'school_code':S['school_code'],'role':'teacher'}
P={'id':81,'name':'Fixture calculus','class_name':'SS 2','active':False,'sections':[{'id':7,'name':'Section A'}]}
PROFILE={**U,'accessible_exams':[P],'accessible_ce_exams':[],'available_classes':['SS 2'],'active_exam_count':0,'pending_approvals_count':0}
T='a7a57576-c246-4234-8980-c6410386355e'; MID='3fd5af97-c246-4234-8980-c6410386355f'
MSG='Change the duration of that exam to 20 mins and create 20 tough questions on that topic and add it to it'
TH={'id':T,'title':'Fixture calculus chat','message_count':2}
OPS=[{'op':'add','question':{'question':'Item %d: Evaluate $\\int_0^1 x^{%d}\\,dx$.'%(i+1,i+1),'option1':'$\\frac{1}{%s}$'%(i+2),'option2':'$x^2$','option3':'$\\sqrt{3}$','option4':'0','answer':'A','explanation':'Use a power antiderivative.','section':'Section A','bloom_level':'apply','mandatory':True}} for i in range(20)]
CREATE={'id':'a7a57576-c247-4234-8980-c6410386355f','prompt':'Create a calculus exam for SS 2','reply_markdown':'Created fixture paper.','actions':[{'action_type':'create_exam','title':'Create exam','params':{'name':P['name'],'duration':60},'persisted_state':'applied'}]}
TURN={'id':MID,'prompt':MSG,'reply_markdown':'Review both changes to the existing exam.','actions':[{'action_type':'update_exam_settings','title':'Update exam duration','summary':'Set the existing exam duration to 20 minutes.','params':{'exam_id':81,'duration':20,'exam_name':P['name']},'reversible':True}], 'patch':{'target_mode':'live','target_exam_kind':'exam','target_exam_id':81,'target_section_id':7,'exam_name':P['name'],'section_name':'Section A','ops':OPS},'visual_blocks':[{'type':'bar_chart','unit':'Qs','title':'Synthetic Bloom balance','rows':[{'label':'Apply','max':2,'value':2}]}]}
STAT={'generations':0,'details':0,'writes':0,'session_gets':0,'events':[]}
def require_qa():
    if os.getenv('GITHUB_ACTIONS')!='true' or os.getenv('GITHUB_REF_NAME')!='qa/mobile-copilot-synthetic-20261217' or os.getenv('EXPO_PUBLIC_API_BASE_URL')!=BASE:
        raise SystemExit('This fixture may run only in its disposable QA branch, with a loopback endpoint.')
def prepare():
    # Only the checked-out CI working copy is altered. The real APK contains no seed and no endpoint switch.
    p=Path('src/stores/authStore.ts');s=p.read_text()
    anchor='      const [introFlag, rawSchool, rawUser, token] = await Promise.all(['
    if s.count(anchor)!=1:raise RuntimeError('Expected auth hydration seam is missing.')
    seed='''      if (!(await AsyncStorage.getItem('fixture-seeded-once'))) {
        await AsyncStorage.multiSet([[INTRO_SEEN_KEY,'yes'],[SCHOOL_KEY,JSON.stringify(SCHOOL)],[USER_CACHE_KEY,JSON.stringify(USER)],['ct-v11-tour-CT-TEST1-teacher-teacherfixture','complete']]);
        await setStoredToken('fixture-test-only'); await AsyncStorage.setItem('fixture-seeded-once','yes');
      }
'''
    p.write_text(s.replace(anchor,seed.replace('stringify(SCHOOL)','stringify('+json.dumps(S)+')').replace('stringify(USER)','stringify('+json.dumps(U)+')')+anchor))
    # Run the very same mobile handlers that the Chat menu and Send button call. These additions exist only during QA compilation.
    home=Path('app/(teacher)/(tabs)/home.tsx');s=home.read_text()
    anchor='  const isFocused = useIsFocused();'
    assert s.count(anchor)==1
    home.write_text(s.replace(anchor,anchor+"""
  useEffect(() => { if (!isFocused) return; const t=setTimeout(()=>router.replace('/(teacher)/(tabs)/copilot'), 900); return ()=>clearTimeout(t); }, [isFocused]);
"""))
    web=Path('src/components/copilot/CopilotWorkspace.tsx');s=web.read_text()
    anchor='  if (!scopeMatches) return <View style={{ flex:1, backgroundColor:colors.paper }} />;'
    assert s.count(anchor)==1
    driver="""
  const fixtureGate = useRef({opening:false,sent:false});
  useEffect(() => {
    if (!isFocused || !scopeMatches || profileLoading || isBusy || opening) return;
    if (activeThreadId !== THREAD) {
      if (fixtureGate.current.opening) return;
      fixtureGate.current.opening=true;
      void fetch('http://127.0.0.1:8399/fixture-event?e=opening').catch(()=>{});
      void handleSelectThread(THREAD); return;
    }
    if (messages.some(m => m.id === TURNID || m.question_patch?.ops.length === 20)) return;
    if (!messages.length || fixtureGate.current.sent) return;
    fixtureGate.current.sent=true;
    void handleSend({overrideText:PROMPT});
  }, [isFocused,scopeMatches,profileLoading,isBusy,opening,activeThreadId,messages]);
""".replace('THREAD',json.dumps(T)).replace('TURNID',json.dumps(MID)).replace('PROMPT',json.dumps(MSG))
    web.write_text(s.replace(anchor,driver+anchor))
    cards=Path('src/components/copilot/CopilotCards.tsx');s=cards.read_text()
    def sub(old,new):
        nonlocal s
        if s.count(old)!=1:raise RuntimeError('Cannot identify QA-only native layout marker: '+old[:65])
        s=s.replace(old,new)
    s="const qaNativeMarked = new Set<string>();\nfunction qaNativeMark(k:string){if(qaNativeMarked.has(k))return;qaNativeMarked.add(k);void fetch('http://127.0.0.1:8399/fixture-event?e='+k).catch(()=>{});}\n"+s
    sub('  const [page, setPage] = useState(0);', '''  const [page, setPage] = useState(0);''')
    a='  const [expanded, setExpanded] = useState(false);'
    sub(a,a+"""
  useEffect(()=>{
    if(patch.target_exam_id!==81 || patch.ops.length!==20)return;
    const a=setTimeout(()=>setExpanded(true),800);
    const b=setTimeout(()=>setPage(4),1950);
    return ()=>{clearTimeout(a);clearTimeout(b);};
  },[patch.target_exam_id,patch.ops.length]);
""")
    sub('<Text style={[styles.proposalTitle, { color: colors.ink }]}>{proposal.title}</Text>',
        '<Text onLayout={()=>{if(proposal.title==="Update exam duration")qaNativeMark("duration")}} style={[styles.proposalTitle, { color: colors.ink }]}>{proposal.title}</Text>')
    a='const maxVal = Math.max(1, ...b.rows.map((r) => Number(r.max ?? r.value ?? 0)));'
    b=s.index(a);end=s.index('return (',b)+len('return (');s=s[:end]+s[end:].replace('<View key={idx} style={[styles.visualBox','<View key={idx} collapsable={false} onLayout={()=>qaNativeMark("chart")} style={[styles.visualBox',1)
    b=s.index('const idx = window.start + localIndex;')
    s=s[:b]+s[b:].replace('<View key={idx}>','<View key={idx} collapsable={false} onLayout={()=>{if(idx===0||idx===19)qaNativeMark("item"+idx)}}>',1)
    assert 'qaNativeMark("item"+idx)' in s
    cards.write_text(s)
    boundary=Path('src/components/copilot/CopilotTurnBoundary.tsx');s=boundary.read_text()
    boundary.write_text(s.replace('  render() {', """  componentDidCatch(err:Error) { console.error('QA rich turn fallback',err.message);void fetch('http://127.0.0.1:8399/fixture-event?e=fallback').catch(()=>{}); }
  render() {"""))
def manifest():
    p=Path('android/app/src/main/AndroidManifest.xml');s=p.read_text()
    if 'android:networkSecurityConfig=' in s:raise RuntimeError('Unexpected preexisting network rule')
    p.write_text(s.replace('<application ', '<application android:networkSecurityConfig="@xml/qa_copilot_network" ',1))
    xml=Path('android/app/src/main/res/xml/qa_copilot_network.xml');xml.parent.mkdir(parents=True,exist_ok=True)
    xml.write_text('<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config></network-security-config>')
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,data,status=200):
        data=json.dumps(data).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def do_GET(self):
        path=urllib.parse.urlsplit(self.path).path
        if path=='/fixture-next-round':STAT['events']=[];return self.reply({'ok':True})
        if path=='/fixture-event':
            label=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get('e',[''])[0]
            if label in {'duration','chart','item0','item19','opening','fallback'} and label not in STAT['events']:STAT['events'].append(label)
            return self.reply({'ok':True})
        if path=='/health':return self.reply({'ok':True})
        if path=='/fixture-state':return self.reply(STAT)
        if path.endswith('/auth/me'):
            STAT['session_gets']+=1;return self.reply(dict(ok=True,authenticated=True,role='teacher',school=S,user=U))
        if path.endswith('/copilot-threads/'+T):
            STAT['details']+=1;return self.reply({'ok':True,'thread':TH,'messages':[CREATE]+([TURN] if STAT['generations'] else [])})
        if path.endswith('/copilot-threads'):return self.reply({'ok':True,'items':[TH],'threads':[TH],'profile':PROFILE})
        if path.endswith('/copilot-memories'):return self.reply({'ok':True,'settings':{'allow_recent_context':False},'memories':[]})
        if path.endswith('/copilot-welcome'):return self.reply({'ok':True,'starters':[]})
        return self.reply({'ok':True,'school':S,'user':U,'items':[],'exams':[P],'classes':[],'students':[]})
    def do_POST(self):
        n=int(self.headers.get('Content-Length','0'))
        if n>16384:return self.reply({'ok':False},413)
        body=json.loads(self.rfile.read(n) or b'{}');path=urllib.parse.urlsplit(self.path).path
        if path.endswith('/copilot-agent'):
            if body.get('message','').strip()!=MSG or body.get('thread_id')!=T:return self.reply({'ok':False,'error':'Unexpected synthetic request'},400)
            STAT['generations']+=1
            # Native transport (XHR/NDJSON) must cross thinking → response while the Skia loader is mounted.
            self.send_response(200);self.send_header('Content-Type','application/x-ndjson');self.end_headers()
            self.wfile.write((json.dumps({'type':'status','label':'Preparing questions','phase':'thinking','seq':1})+'\n').encode());self.wfile.flush()
            time.sleep(5)
            data=dict(TURN,ok=True,thread_id=T,message_id=MID,turn_id=body['client_turn_id'])
            self.wfile.write((json.dumps({'type':'done','payload':data})+'\n').encode());self.wfile.flush();return
        if path.endswith('/copilot-execute'):STAT['writes']+=1
        return self.reply({'ok':False},403)
def run(*args,timeout=18):
    return subprocess.check_output([str(a) for a in args],text=True,timeout=timeout,stderr=subprocess.STDOUT).strip()
def adb(*args,timeout=18):return run('adb',*args,timeout=timeout)
def sh(*args,timeout=18):return adb('shell',*args,timeout=timeout)
def state():return json.load(urllib.request.urlopen(BASE+'/fixture-state',timeout=3))
def device(apk):
    if os.getenv('ANDROID_SERIAL')!='emulator-5554' or sh('getprop','ro.kernel.qemu')!='1':raise RuntimeError('Disposable emulator required')
    if 'Success' not in adb('install','--abi','x86_64',apk,timeout=120):raise RuntimeError('APK not installed')
    uid=re.fullmatch(r'package:'+re.escape(PKG)+r' uid:(\d+)',sh('pm','list','packages','-U',PKG))
    if not uid:raise RuntimeError('UID not verified')
    owner=['-m','owner','--uid-owner',uid[1]]
    for firewall in ['iptables','ip6tables']:
        rule=['-w','5','-I','OUTPUT','1',*owner,'-j','REJECT'];sh(firewall,*rule);sh(firewall,'-w','5','-C','OUTPUT',*owner,'-j','REJECT')
    # The only permitted connection is a local fixture forwarded over the emulated USB bus.
    allow=['-o','lo','-d','127.0.0.1','-p','tcp','--dport',str(PORT),*owner,'-j','ACCEPT']
    sh('iptables','-w','5','-I','OUTPUT','1',*allow);sh('iptables','-w','5','-C','OUTPUT',*allow)
    adb('reverse',f'tcp:{PORT}',f'tcp:{PORT}')
    sh('logcat','-b','crash','-c')
    def open_app():sh('monkey','-p',PKG,'-c','android.intent.category.LAUNCHER','1')
    def until_layout(expected_details,expected_sessions):
        deadline=time.monotonic()+100
        last={}
        while time.monotonic()<deadline:
            last=state();marks=set(last['events'])
            if 'fallback' in marks:raise RuntimeError('Rich turn boundary activated: '+repr(last))
            if {'duration','chart','item0','item19'}<=marks and last['generations']==1 and last['details']>=expected_details and last['session_gets']>=expected_sessions:
                time.sleep(4)
                if not sh('pidof',PKG):raise RuntimeError('Android process exited after layout')
                if PKG in sh('logcat','-b','crash','-d','-t','150'):raise RuntimeError('Native crash buffer contains fixture app')
                return last
            time.sleep(1)
        raise RuntimeError('Did not receive native layouts in time: '+repr(last))
    try:
        open_app()
        first=until_layout(1,1);pid=sh('pidof',PKG)
        print('PASS Android live: native chart, 20-minute action, math items 1 and 20 laid out after 5-second thinking. PID',pid,first,flush=True)
        sh('am','force-stop',PKG)
        urllib.request.urlopen(BASE+'/fixture-next-round',timeout=3).read()
        open_app();second=until_layout(first['details']+1,first['session_gets']+1)
        assert second['writes']==0 and second['generations']==1,second
        print('PASS Android cold reload: real thread loader, duration review, visual and last maths item relaid out. No repeated generation or changes.',second,flush=True)
    except Exception:
        print('Fixture counters:',state(),flush=True)
        print(sh('logcat','-b','crash','-d','-t','150')[-12000:],flush=True)
        # Only synthetic app data exists on this dedicated, network-isolated emulator.
        print(sh('logcat','-d','-s','ReactNativeJS:E','AndroidRuntime:E')[-10000:],flush=True)
        raise
if __name__=='__main__':
    require_qa()
    cmd=sys.argv[1]
    if cmd=='prepare':prepare()
    elif cmd=='manifest':manifest()
    elif cmd=='serve':ThreadingHTTPServer(('127.0.0.1',PORT),Fixture).serve_forever()
    elif cmd=='device':device(sys.argv[2])
    else:raise SystemExit('Unknown command')
