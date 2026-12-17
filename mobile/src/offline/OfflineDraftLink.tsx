import React from 'react';
import { useRouter } from 'expo-router';
import { Cell, Deck } from '../components/ui';
import { setNextNavIntent } from '../motion/navigationIntent';
import type { StaffRole } from './draft';

export function OfflineDraftLink({ role }: { role: StaffRole }) {
  const router = useRouter();
  return (
    <Deck style={{ marginVertical: 10 }}>
      <Cell
        icon="folder" title="Offline drafts"
        subtitle={role === 'teacher' ? 'Write questions · Test a paper' : 'Prepare Common Entrance questions'}
        onPress={() => {
          setNextNavIntent('push');
          router.push(role === 'teacher' ? '/(teacher)/offline-drafts' : '/(admin)/offline-drafts');
        }}
      />
    </Deck>
  );
}
