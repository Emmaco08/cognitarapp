import {
  canAccessCopilot,
  canAuthorCommonEntrance,
  canAuthorRegularOrJamb,
  canReleaseResults,
  canRoleVisitPath,
  canTeacherRegisterStudent,
  hasTeacherCommonEntranceAccess,
  scopedPrefKey,
} from '../src/utils/rbac';
import {
  bulkImportQuestions,
  createJambExam,
  createRegularExam,
  deleteExamQuestion,
  saveExamQuestion,
} from '../src/api/exams';
import { executeCopilotAction, fetchCopilotWelcome, sendCopilotMessage } from '../src/api/copilot';

describe('RBAC & Admin Common-Entrance-Only Isolation', () => {
  test('Student cannot access Copilot or author exams', async () => {
    expect(canAccessCopilot('student')).toBe(false);
    expect(canAuthorRegularOrJamb('student')).toBe(false);
    expect(canRoleVisitPath('student', '/(teacher)/(tabs)/copilot')).toBe(false);
    expect(canRoleVisitPath('student', '/(admin)/(tabs)/copilot')).toBe(false);
    expect(canRoleVisitPath('student', '/(student)/(tabs)/home')).toBe(true);

    await expect(fetchCopilotWelcome('student')).rejects.toThrow(/only available to teachers/i);
    await expect(sendCopilotMessage({ message: 'hi' }, 'student')).rejects.toThrow(/only available to teachers/i);
  });

  test('Admin is strictly blocked from regular & JAMB exam creation and question writes', async () => {
    expect(canAccessCopilot('admin')).toBe(true);
    expect(canAuthorRegularOrJamb('admin')).toBe(false);
    expect(canAuthorCommonEntrance({ id: 1, username: 'admin', full_name: 'Ife', role: 'admin', school_code: 'CT-1', school_name: 'S' })).toBe(true);
    expect(canRoleVisitPath('admin', '/(admin)/create')).toBe(false);
    expect(canRoleVisitPath('admin', '/(admin)/jamb')).toBe(false);
    expect(canRoleVisitPath('admin', '/(admin)/import')).toBe(false);
    expect(canRoleVisitPath('admin', '/(admin)/entrance')).toBe(true);
    expect(canRoleVisitPath('admin', '/(admin)/ce-compose')).toBe(true);

    await expect(
      createRegularExam({ title: 'Bio', subject: 'Bio', target_class: 'SS 3', duration_minutes: 30 }, 'admin')
    ).rejects.toThrow(/Common Entrance/i);

    await expect(
      saveExamQuestion(1, { question_text: 'Q', option_a: 'A', option_b: 'B' }, 'admin')
    ).rejects.toThrow(/Common Entrance/i);

    await expect(deleteExamQuestion(1, 2, 'admin')).rejects.toThrow(/Common Entrance/i);

    await expect(bulkImportQuestions(1, { questions: [] }, 'admin')).rejects.toThrow(/Common Entrance/i);

    await expect(
      createJambExam({ title: 'JAMB', target_class: 'SS 3', mode: 'full_mock', subjects: ['Biology'] }, 'admin')
    ).rejects.toThrow(/Common Entrance/i);

    await expect(
      executeCopilotAction(
        { action_type: 'create_regular_exam', action_payload: {}, confirmed: true },
        'admin'
      )
    ).rejects.toThrow(/Common Entrance/i);
  });

  test('Teacher permissions obey CE grants, registration mode, and result release policy', () => {
    const teacherNoGrants = {
      id: 2,
      username: 'chidi',
      full_name: 'Chidi Eze',
      role: 'teacher' as const,
      school_code: 'CT-1',
      school_name: 'Cedar',
      ce_grants: [],
      teachers_can_release_results: false,
      teacher_student_registration_mode: 'disabled' as const,
    };

    expect(canAuthorRegularOrJamb('teacher')).toBe(true);
    expect(hasTeacherCommonEntranceAccess(teacherNoGrants)).toBe(false);
    expect(canAuthorCommonEntrance(teacherNoGrants)).toBe(false);
    expect(canTeacherRegisterStudent(teacherNoGrants)).toBe(false);
    expect(canReleaseResults(teacherNoGrants)).toBe(false);

    const teacherWithGrant = {
      ...teacherNoGrants,
      ce_grants: [{ exam_id: 9, access_level: 'editor' as const }],
      teachers_can_release_results: true,
      teacher_student_registration_mode: 'approval' as const,
    };
    expect(hasTeacherCommonEntranceAccess(teacherWithGrant)).toBe(true);
    expect(canAuthorCommonEntrance(teacherWithGrant)).toBe(true);
    expect(canTeacherRegisterStudent(teacherWithGrant)).toBe(true);
    expect(canReleaseResults(teacherWithGrant)).toBe(true);
  });

  test('Account preference keys isolate by schoolCode, role, and username', () => {
    const k1 = scopedPrefKey('tour', 'CT-4829A', 'student', 'Ada');
    const k2 = scopedPrefKey('tour', 'CT-4829A', 'teacher', 'Ada');
    const k3 = scopedPrefKey('tour', 'CT-9999Z', 'student', 'Ada');
    expect(k1).not.toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1).toBe('ct-v11-tour-CT-4829A-student-ada');
  });
});
