import React from 'react';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import { hasTeacherCommonEntranceAccess } from '../../src/utils/rbac';
import { Cell, Deck, ScreenFrame, TopBar } from '../../src/components/ui';

export default function TeacherWorkspaceScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const hasCe = hasTeacherCommonEntranceAccess(user);

  return (
    <ScreenFrame header={<TopBar title="School tools" />}>
      <Deck>
        <Cell
          icon="plus"
          title="Create a paper"
          onPress={() => router.push('/(teacher)/create' as any)}
        />
        <Cell
          icon="upload"
          title="Import questions"
          borderTop
          onPress={() => router.push('/(teacher)/import' as any)}
        />
        <Cell
          icon="layers"
          title="JAMB builder"
          borderTop
          onPress={() => router.push('/(teacher)/jamb' as any)}
        />
        {hasCe ? (
          <Cell
            icon="grad"
            title="Common Entrance"
            borderTop
            onPress={() => router.push('/(teacher)/entrance' as any)}
          />
        ) : null}
        <Cell
          icon="activity"
          title="Monitor attempts"
          borderTop
          onPress={() => router.push('/(teacher)/live' as any)}
        />
        <Cell
          icon="trophy"
          title="Grade release"
          borderTop
          onPress={() => router.push('/(teacher)/reports' as any)}
        />
        <Cell
          icon="chart"
          title="Performance & usage"
          borderTop
          onPress={() => router.push('/(teacher)/analytics' as any)}
        />
        <Cell
          icon="users"
          title="School directory"
          borderTop
          onPress={() => router.push('/(teacher)/(tabs)/classes')}
        />
      </Deck>
    </ScreenFrame>
  );
}
