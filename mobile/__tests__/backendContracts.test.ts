import { logoutSession, fetchMe, loginWithAutoRole, resolveSchool, updateMyProfile } from '../src/api/auth';
import { apiRequest, getStoredToken, setStoredToken, setUnauthorizedHandler } from '../src/api/client';
import { deleteExamQuestion } from '../src/api/exams';
import { mutateSubject } from '../src/api/admin';

const originalFetch = global.fetch;
const request = jest.fn();
const unauthorized = jest.fn();
const school = { school_code: 'CT-TEST1', school_name: 'Test school' };
const credentials = { school_code: 'cttest1', username: 'learner', password: 'fixture' };
const login = {
  ok: true, role: 'student', token: 'next-token', school,
  user: { local_id: 4, username: 'learner', role: 'student', school_code: school.school_code },
};

function reply(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    text: async () => typeof value === 'string' ? value : JSON.stringify(value) };
}

beforeEach(async () => {
  global.fetch = request.mockReset();
  setUnauthorizedHandler(unauthorized.mockReset());
  await setStoredToken('first-token');
});
afterEach(async () => {
  global.fetch = originalFetch;
  setUnauthorizedHandler(null);
  await setStoredToken(null);
});

test('school lookup confirms a canonical code, never a gateway page or a different school', async () => {
  request.mockResolvedValueOnce(reply({ ok: true, school }))
    .mockResolvedValueOnce(reply('<html>Gateway</html>'))
    .mockResolvedValueOnce(reply({ ok: true, school }));
  await expect(resolveSchool('test1')).resolves.toMatchObject({ school });
  await expect(resolveSchool('test1')).rejects.toMatchObject({ code: 'invalid_school' });
  await expect(resolveSchool('other')).rejects.toMatchObject({ code: 'invalid_school' });
});

test.each([
  { ok: false }, { token: '' }, { school: { school_code: 'CT-OTHER' } },
  { role: 'teacher' }, { user: { ...login.user, school_code: 'CT-OTHER' } },
])('an unconfirmed sign-in does not replace the saved session: %p', async patch => {
  request.mockResolvedValueOnce(reply({ ...login, ...patch }));
  await expect(loginWithAutoRole(credentials)).rejects.toMatchObject({ code: 'invalid_session_payload' });
  expect(await getStoredToken()).toBe('first-token');
});

test('valid owner ID zero and short school code still sign in with the server-assigned role', async () => {
  request.mockResolvedValueOnce(reply({ ...login, role: 'admin',
    user: { ...login.user, role: 'admin', local_id: 0, is_super_admin: true } }));
  await expect(loginWithAutoRole(credentials)).resolves.toMatchObject({
    user: { role: 'admin', id: 0, school_code: school.school_code },
  });
  expect(request.mock.calls[0][1].headers.Authorization).toBeUndefined();
  expect(await getStoredToken()).toBe('next-token');
});

test('a restored profile must match the portal session role and school', async () => {
  request.mockResolvedValueOnce(reply({ ...login, authenticated: true,
    session: { role: 'teacher', schoolCode: school.school_code } }));
  await expect(fetchMe()).rejects.toMatchObject({ code: 'invalid_session' });
});

test.each([200, 401])('a late %d from the previous account cannot populate or clear this one', async status => {
  let finish!: (response: ReturnType<typeof reply>) => void;
  const pending = new Promise<ReturnType<typeof reply>>(resolve => { finish = resolve; });
  request.mockReturnValueOnce(pending);
  const session = fetchMe();
  await Promise.resolve();
  expect(request.mock.calls[0][1].headers.Authorization).toBe('Bearer first-token');
  await setStoredToken('second-token');
  finish(reply({ ...login, authenticated: true }, status));
  await expect(session).rejects.toMatchObject({ code: 'session_changed' });
  expect(unauthorized).not.toHaveBeenCalled();
});

test.each(['', '<html>Gateway</html>', {}, { ok: false }, { ok: 'true' }])(
  'a staff mutation does not report success on HTTP 200 without a positive receipt: %p', async body => {
    request.mockResolvedValue(reply(body));
    await expect(mutateSubject('POST', { name: 'Maths' })).rejects.toMatchObject({ code: 'unconfirmed_write' });
    await expect(deleteExamQuestion(8, 2, 'teacher')).rejects.toMatchObject({ code: 'unconfirmed_write' });
  },
);

test('profile failure never replaces a token; expired session and bad password remain distinct', async () => {
  request.mockResolvedValueOnce(reply({ ok: false, token: 'ignored' }))
    .mockResolvedValueOnce(reply({ message: 'Wrong password' }, 401))
    .mockResolvedValueOnce(reply({ message: 'Session expired' }, 401));
  await expect(updateMyProfile({ full_name: 'Learner' })).rejects.toMatchObject({ code: 'unconfirmed_write' });
  expect(await getStoredToken()).toBe('first-token');
  await expect(updateMyProfile({ current_password: 'fixture' })).rejects.toThrow('Wrong password');
  expect(unauthorized).not.toHaveBeenCalled();
  await expect(fetchMe()).rejects.toMatchObject({ status: 401 });
  expect(unauthorized).toHaveBeenCalledTimes(1);
});

test('valid staff receipts, HTTP failures, and unrelated empty replies retain their contracts', async () => {
  request.mockResolvedValueOnce(reply({ ok: true, local_id: 6 }))
    .mockResolvedValueOnce(reply({ message: 'Service busy' }, 503))
    .mockResolvedValueOnce(reply('', 204));
  await expect(mutateSubject('POST', { name: 'Maths' })).resolves.toMatchObject({ ok: true, local_id: 6 });
  await expect(mutateSubject('POST', { name: 'Maths' })).rejects.toMatchObject({ status: 503, message: 'Service busy' });
  await expect(apiRequest('/api/v1/portal/auth/logout', { method: 'POST' })).resolves.toBeNull();
});

test('local sign-out never waits for a slow portal or revokes the next token', async () => {
  let finish!: (response: ReturnType<typeof reply>) => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await logoutSession();
  expect(await getStoredToken()).toBeNull();
  expect(request.mock.calls[0][1].headers.Authorization).toBe('Bearer first-token');
  await setStoredToken('second-token');
  finish(reply({}, 401));
  await Promise.resolve();
  await Promise.resolve();
  expect(await getStoredToken()).toBe('second-token');
  expect(unauthorized).not.toHaveBeenCalled();
});

test('cancelled sign-in cannot revive an abandoned school', async () => {
  request.mockResolvedValueOnce(reply(login));
  await expect(loginWithAutoRole(credentials, () => false)).rejects.toMatchObject({code: 'session_changed'});
  expect(await getStoredToken()).toBe('first-token');
});

test('cancel before dispatch, reject HTML, and do not replay a timed-out write', async () => {
  const signal = new AbortController();
  signal.abort();
  await expect(apiRequest('/data', {signal: signal.signal})).rejects.toMatchObject({code: 'ABORTED'});
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(reply('<html>Gateway</html>')).mockRejectedValueOnce(new Error('timeout'));
  await expect(apiRequest('/data')).rejects.toMatchObject({code: 'invalid_response'});
  await expect(apiRequest('/write', {method: 'POST', retries: 2})).rejects.toMatchObject({isNetwork: true});
  expect(request).toHaveBeenCalledTimes(2);
});
