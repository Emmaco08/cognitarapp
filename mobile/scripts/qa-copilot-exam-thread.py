from playwright.sync_api import sync_playwright
import os, json, urllib.parse, re, time, argparse
from pathlib import Path
parser=argparse.ArgumentParser(description="Open a local Expo web export with a synthetic teacher account. No production requests.")
parser.add_argument('dist',type=Path,help='Location of local Expo web export')
parser.add_argument('--chromium',default=os.environ.get('CHROME'),help='Playwright browser override')
args=parser.parse_args()
base='http://localhost:8399'; origin=args.dist.resolve()
school=dict(school_code='CT-TEST1',school_name='Synthetic School',current_term='First term',academic_session='2026/27',classes=['SS 2'],specialisations=['General'],allow_student_self_registration=True)
user=dict(id=10,username='teacherfixture',full_name='Teacher Fixture',assigned_classes=['SS 2'],school_name=school['school_name'],school_code=school['school_code'],role='teacher')
paper=dict(id=81,name='Fixture calculus',class_name='SS 2',active=False,sections=[{'id':7,'name':'Section A'}])
profile=dict(**user,accessible_exams=[paper],accessible_ce_exams=[],active_exam_count=0,pending_approvals_count=0,available_classes=['SS 2'])
mem={'ct-mobile-v11-intro-seen':'yes','ct_mobile_school_binding':json.dumps(school),'ct-mobile-v11-user-cache':json.dumps(user),'ct_mobile_session_token':'fixture'}
prompt='Change the duration of that exam to 20 mins and create 20 tough questions on that topic and add it to it'
action=dict(action_type='update_exam_settings',title='Update exam duration',summary='Set the existing paper to 20 minutes.',params=dict(exam_id=81,duration=20,exam_name='Fixture calculus'),reversible=True)
q=[{'op':'add','question':dict(question='Fixture item %d: Evaluate $\\int_0^1 x^{%d}\\,dx$.'%(i+1,i+1),option1='$\\frac{1}{%s}$'%(i+2),option2='$x^2$',option3='$\\sqrt{3}$',option4='0',answer='A',explanation='Integrate.',section='Section A',bloom_level='apply',mandatory=True)} for i in range(20)]
turn=dict(id='fixture-turn-2',prompt=prompt,reply_markdown='Here are the two reviews for the existing paper.',actions=[action],patch=dict(target_mode='live',target_exam_kind='exam',target_exam_id=81,target_section_id=7,exam_name='Fixture calculus',section_name='Section A',ops=q),visual_blocks=[dict(type='bar_chart',unit='Qs',title='Synthetic Bloom balance',rows=[dict(label='Apply',max=2,value=2)])])
previous=dict(id='fixture-turn-1',prompt='Create a calculus exam for SS 2',reply_markdown='Created fixture paper.',actions=[dict(action_type='create_exam',title='Create exam',params={'name':'Fixture calculus','duration':60},persisted_state='applied')])
threads=[dict(id='fixture-chat',title='My calculus conversation',message_count=2)]
errors=[];writes=[];sent=[];reads=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844})
    page.set_default_timeout(9000);page.add_init_script('Object.entries('+json.dumps(mem)+').forEach(([k,v])=>localStorage.setItem(k,v))')
    page.on('pageerror',lambda e: errors.append(str(e)))
    def route(r):
        u=urllib.parse.urlsplit(r.request.url);path=u.path
        if u.netloc!='localhost:8399':return r.abort()
        if '/api/' not in path:
            f=origin/path.lstrip('/')
            if f.is_file():return r.fulfill(path=str(f))
            if r.request.resource_type=='document':return r.fulfill(path=str(origin/'index.html'))
            return r.abort()
        if r.request.method=='POST':
            body=r.request.post_data_json
            if path.endswith('/copilot-agent'):
                sent.append(body['message'])
                time.sleep(5)
                return r.fulfill(json=dict(turn,ok=True,thread_id='fixture-chat',message_id=turn['id'],turn_id=body['client_turn_id']))
            writes.append(path);return r.fulfill(status=403,json={'ok':False})
        reads.append(path)
        if path.endswith('/copilot-threads/fixture-chat'):return r.fulfill(json=dict(ok=True,thread=threads[0],messages=[previous,turn]))
        if path.endswith('/copilot-threads'):return r.fulfill(json=dict(ok=True,items=threads,threads=threads,profile=profile))
        if path.endswith('/copilot-memories'):return r.fulfill(json=dict(ok=True,settings={'allow_recent_context':False},memories=[]))
        if path.endswith('/copilot-welcome'):return r.fulfill(json=dict(ok=True,starters=[]))
        return r.fulfill(json=dict(ok=True,school=school,user=user))
    page.route('**/*',route)
    def btn(s):return page.get_by_role('button',name=s,exact=True).last
    def txt(s):return page.get_by_text(s,exact=True).last
    def check(label):
        txt('Update exam duration').wait_for();txt('Synthetic Bloom balance').wait_for()
        show=txt('Preview 20 questions');show.wait_for()
        assert page.get_by_label('Review question 1',exact=True).count()==0
        show.click();page.get_by_label('Review question 1',exact=True).wait_for()
        for i in range(1,5):
            txt('Next').click();page.get_by_label('Review question '+str(i*4+1),exact=True).wait_for()
            assert page.get_by_label('Review question '+str(i*4),exact=True).count()==0
        page.get_by_label('Review question 20',exact=True).click()
        assert page.get_by_text(re.compile('Fixture item 20')).count()>=1
        print('PASS',label,'duration confirmation + 20 generated maths + chart; paged to item 20 and opened review', flush=True)
    try:
        page.goto(base+'/(teacher)/(tabs)/copilot')
        box=page.get_by_label('Message Copilot',exact=True);box.wait_for();box.fill(prompt);btn('Send message').click()
        check('live')
        page.reload();page.get_by_role('tab',name='Copilot',exact=True).click();btn('Chat menu').click();txt('My calculus conversation').click()
        check('cold reload + persisted thread')
        assert not errors and len(sent)==1 and not writes,(errors,sent,writes)
        assert any(i.endswith('/copilot-threads/fixture-chat') for i in reads)
        print('PASS: no duplicate generation, no mutation on display or reopen, no UI exceptions')
    except Exception:
        print('Visible content:',page.locator('body').inner_text()[:2500], 'errors:',errors, 'calls:',reads[-6:],flush=True);raise
    finally:browser.close()
