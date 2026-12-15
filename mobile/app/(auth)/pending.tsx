import React from 'react';
import { useRouter } from 'expo-router';
import { Gap, PrimaryButton, ScreenFrame, TileIcon, TitleBlock, TopBar } from '../../src/components/ui';

export default function PendingApprovalScreen() {
  const router = useRouter();
  return (
    <ScreenFrame
      header={<TopBar title="Registration" onBack={() => router.replace('/(auth)/login')} />}
      footer={
        <PrimaryButton
          title="Back to sign in"
          onPress={() => router.replace('/(auth)/login')}
        />
      }
    >
      <Gap size={24} />
      <TileIcon icon="clock" size={50} />
      <TitleBlock
        title="Awaiting approval"
        subtitle="Your registration is with the school administrator. Sign in once your account has been approved."
      />
    </ScreenFrame>
  );
}
