import React from 'react';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { BottomSheet, Cell, Gap, PrimaryButton } from '../ui';

export const NotificationSheet: React.FC = () => {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const open = useUiStore((s) => s.notificationsOpen);
  const setOpen = useUiStore((s) => s.setNotificationsOpen);

  if (!user) return null;

  const closeAndGo = (path: string) => {
    setOpen(false);
    router.push(path as any);
  };

  return (
    <BottomSheet visible={open} title="Notifications" onClose={() => setOpen(false)}>
      {user.role === 'student' ? (
        <>
          <Cell
            icon="trophy"
            title="Results updated"
            subtitle="Check your academic transcript"
            onPress={() => closeAndGo('/(student)/(tabs)/results')}
          />
          <Cell
            icon="doc"
            title="Exam room"
            subtitle="Check available papers for your class"
            borderTop
            onPress={() => closeAndGo('/(student)/(tabs)/exams')}
          />
        </>
      ) : user.role === 'teacher' ? (
        <>
          <Cell
            icon="doc"
            title="Papers & drafts"
            subtitle="Review your active and draft assessments"
            onPress={() => closeAndGo('/(teacher)/(tabs)/papers')}
          />
          <Cell
            icon="activity"
            title="Live support"
            subtitle="Review active sittings and resume requests"
            borderTop
            onPress={() => closeAndGo('/(teacher)/live')}
          />
        </>
      ) : (
        <>
          <Cell
            icon="users"
            title="Pending approvals"
            subtitle="Review new student registration requests"
            onPress={() => closeAndGo('/(admin)/pending-list')}
          />
          <Cell
            icon="activity"
            title="Live support"
            subtitle="Monitor active school-wide exam sittings"
            borderTop
            onPress={() => closeAndGo('/(admin)/live')}
          />
          <Cell
            icon="server"
            title="School cloud"
            subtitle="Check access controls and desktop imports"
            borderTop
            onPress={() => closeAndGo('/(admin)/cloud')}
          />
        </>
      )}
      <Gap size={12} />
      <PrimaryButton title="Close" icon="" onPress={() => setOpen(false)} />
    </BottomSheet>
  );
};
