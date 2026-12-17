import { fetchPortalControl, updatePortalControl } from '../src/api/admin';
import { apiRequest } from '../src/api/client';

jest.mock('../src/api/client', () => ({ apiRequest: jest.fn() }));
const request = jest.mocked(apiRequest);

const school = {
  online_portal_enabled: true,
  online_teachers_enabled: true,
  online_students_enabled: false,
  online_synced_at: '2026-11-01T09:45:00.000Z',
};

const counts = {
  unsynced_submissions: 3,
  online_submissions: 29,
  online_created_exams: 2,
  online_created_questions: 17,
  online_created_teachers: 0,
  online_created_students: 5,
};

describe('Desktop import from the mobile Cloud panel', () => {
  beforeEach(() => request.mockReset());

  it('matches Desktop categories without fetching or acknowledging any individual records', async () => {
    request.mockResolvedValueOnce({
      ok: true,
      school,
      counts: { ...counts, pullable_total: 27 },
      recent_changes: [{ local_id: 17, name: 'Physics', exam_class: 'SS3' }],
      backups: [{ id: 'b1', filename: 'school.db', compressed_bytes: 1048576 }],
    });
    const summary = await fetchPortalControl();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/api/v1/portal/control', { method: 'GET' });
    expect(summary).toMatchObject({
      allow_student_login: false,
      last_sync_at: school.online_synced_at,
      pending_desktop_imports: 27,
      desktop_changes: { submissions: 3, exams: 2, questions: 17, teachers: 0, students: 5 },
      backups: [{ id: 'b1', label: 'school.db', size_label: '1.00 MB' }],
    });
    expect(summary.sync_events?.[0]?.imported).toBeUndefined();
  });

  it('can derive the total when all five counters and no total are available', async () => {
    request.mockResolvedValueOnce({ school, counts: { ...counts, online_created_questions: '17' } });
    expect((await fetchPortalControl()).pending_desktop_imports).toBe(27);
  });

  it('preserves an explicit zero total, including legacy summaries with no breakdown', async () => {
    request.mockResolvedValueOnce({ school, counts: { pullable_total: 0 } });
    const summary = await fetchPortalControl();
    expect(summary.pending_desktop_imports).toBe(0);
    expect(summary.desktop_changes?.submissions).toBeUndefined();
  });

  it('never turns malformed or missing counters into zero or a partial total', async () => {
    request.mockResolvedValueOnce({
      school,
      counts: { ...counts, unsynced_submissions: '', online_created_exams: -1, online_created_questions: null },
    });
    const summary = await fetchPortalControl();
    expect(summary.pending_desktop_imports).toBeUndefined();
    expect(summary.desktop_changes?.submissions).toBeUndefined();
    expect(summary.desktop_changes?.exams).toBeUndefined();
    expect(summary.desktop_changes?.questions).toBeUndefined();
  });

  it('does not show the portal as enabled on malformed or unsuccessful responses', async () => {
    request.mockResolvedValueOnce({ ok: false, school }).mockResolvedValueOnce({ raw: '<html>' });
    await expect(fetchPortalControl()).rejects.toThrow('Unable to confirm');
    await expect(fetchPortalControl()).rejects.toThrow('Unable to confirm');
  });

  it('only sends known access changes and requires an explicit acknowledgement', async () => {
    await expect(updatePortalControl({})).rejects.toThrow('No access change');
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ ok: false });
    await expect(updatePortalControl({ allow_student_login: false })).rejects.toThrow('Unable to confirm');
    expect(request).toHaveBeenCalledWith('/api/v1/portal/control', {
      method: 'PATCH',
      body: { online_students_enabled: false },
    });
  });
});
