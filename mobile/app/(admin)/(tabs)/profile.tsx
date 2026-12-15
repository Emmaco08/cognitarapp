import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchPortalControl } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  Gap,
  Icon,
  Note,
  PageHead,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  ToggleRow,
  TourTarget,
} from '../../../src/components/ui';
import { TourReplayCard } from '../../../src/components/tour/AppTourOverlay';

export default function AdminProfileScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const signOut = useAuthStore((s) => s.signOut);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const { data: control } = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
  });

  const serverOnline = control?.portal_enabled !== false;
  const schoolName = school?.school_name || user?.school_name || 'School Portal';

  return (
    <ScreenFrame hasBottomNav header={<PageHead title="Profile" />}>
      <Pressable
        onPress={() => router.push('/(admin)/edit-me' as any)}
        style={[styles.identity, { backgroundColor: colors.wash, borderColor: colors.rule }]}
      >
        <Avatar name={user?.full_name || 'Admin'} photoUrl={user?.photo_url} size={50} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.ink }]}>{user?.full_name || 'Administrator'}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            @{user?.username} · Administrator
          </Text>
        </View>
        <Icon name="edit" size={18} color={colors.muted} />
      </Pressable>

      <TourReplayCard role="admin" originRoute="/(admin)/(tabs)/profile" />

      <Subtitle title="School management" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <TourTarget id="admin.profile.settings">
          <Cell
            icon="settings"
            title="School settings"
            subtitle={schoolName}
            onPress={() => router.push('/(admin)/settings' as any)}
          />
        </TourTarget>
        <Cell
          icon="server"
          title="Manage access"
          right={<Tag label={serverOnline ? 'Online' : 'Paused'} inverted={serverOnline} />}
          borderTop
          onPress={() => router.push('/(admin)/cloud' as any)}
        />
        <Cell
          icon="grad"
          title="Common Entrance"
          borderTop
          onPress={() => router.push('/(admin)/entrance' as any)}
        />
        <Cell
          icon="activity"
          title="Live support"
          borderTop
          onPress={() => router.push('/(admin)/live' as any)}
        />
      </Panel>

      <Subtitle title="Insights" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell icon="trophy" title="Results & grades" onPress={() => router.push('/(admin)/reports' as any)} />
        <Cell
          icon="chart"
          title="School analytics"
          borderTop
          onPress={() => router.push('/(admin)/analytics' as any)}
        />
        <Cell
          icon="trend"
          title="Usage insights"
          borderTop
          onPress={() => router.push('/(admin)/usage' as any)}
        />
        <Cell
          icon="shield"
          title="Warning logs"
          borderTop
          onPress={() => router.push('/(admin)/warnings' as any)}
        />
        <Cell
          icon="book"
          title="Audit log"
          borderTop
          onPress={() => router.push('/(admin)/logs' as any)}
        />
      </Panel>

      <Subtitle title="Account" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="book"
          title="Copilot preferences"
          onPress={() => router.push('/(admin)/copilot-memory' as any)}
        />
        <Cell
          icon="lock"
          title="Password"
          borderTop
          onPress={() => router.push('/(admin)/password' as any)}
        />
        <Cell
          icon="wifi"
          title="Connection & updates"
          borderTop
          onPress={() => router.push('/(admin)/system' as any)}
        />
        <ToggleRow
          title="Dark appearance"
          subtitle="Monochrome theme"
          value={isDark}
          onChange={() => toggleTheme()}
          borderTop
        />
      </Panel>

      <Gap size={18} />
      <SecondaryButton title="Sign out" icon="logout" onPress={() => setLogoutOpen(true)} />

      <BottomSheet
        visible={logoutOpen}
        title="Sign out?"
        medallionIcon="logout"
        onClose={() => setLogoutOpen(false)}
      >
        <Note plain text={`You can sign back in to ${schoolName} with your school account.`} />
        <PrimaryButton
          title="Sign out"
          icon="logout"
          onPress={async () => {
            setLogoutOpen(false);
            await signOut();
            router.replace('/(auth)/login');
          }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setLogoutOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 2,
  },
});
