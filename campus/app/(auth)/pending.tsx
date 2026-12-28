import React from 'react';
import { useRouter } from 'expo-router';
import { Gap, PrimaryButton, ScreenFrame, TileIcon, TitleBlock, TopBar } from '../../src/components/ui';
import { RiseView } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function PendingApprovalScreen() {
  const router = useRouter();
  const goLogin = () => {
    setNextNavIntent('push');
    router.replace('/(auth)/login');
  };
  return (
    <ScreenFrame
      header={<TopBar title="Registration" onBack={goLogin} />}
      footer={
        <PrimaryButton
          title="Back to sign in"
          onPress={goLogin}
        />
      }
    >
      <Gap size={24} />
      <TileIcon icon="clock" size={50} />
      <RiseView y={15} duration={450} delay={80} curve="css">
        <TitleBlock
          title="Awaiting approval"
          subtitle="Your registration is with the school administrator. Sign in once your account has been approved."
        />
      </RiseView>
    </ScreenFrame>
  );
}
