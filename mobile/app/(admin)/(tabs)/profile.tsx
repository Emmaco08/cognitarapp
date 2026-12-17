import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchPortalControl } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  AdminRippleOverlay,
  AdminStatePill,
  BottomSheet,
  Cell,
  Deck,
  Gap,
  Icon,
  Note,
  PageHead,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  ToggleRow,
  TourTarget,
} from '../../../src/components/ui';
import { TourReplayCard } from '../../../src/components/tour/AppTourOverlay';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

function getInitials(name: string): string {
  const parts = (name || 'A').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export default function AdminProfileScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const signOut = useAuthStore((s) => s.signOut);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const { data: control, isLoading, isError, isPaused } = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
  });

  const serverOnline = control?.portal_enabled === true && !isError && !isPaused;
  const schoolName = school?.school_name || user?.school_name || 'School Portal';
  const isSuperAdmin = Boolean(user?.is_super_admin);
  const bannerTitle = isSuperAdmin ? schoolName : user?.full_name || user?.username || 'Administrator';
  const bannerSubtitle = isSuperAdmin
    ? `@${user?.username || 'admin'} · Primary superadmin`
    : `@${user?.username || 'admin'} · Administrator · ${schoolName}`;

  const pushRoute = (path: string) => {
    setNextNavIntent('push');
    router.push(path as any);
  };

  const adIcon = (name: string) => (
    <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
      <Icon name={name} size={17} color={colors.ink} />
    </View>
  );

  return (
    <ScreenFrame
      hasBottomNav
      header={<PageHead title="Profile" />}
    >
      {/* Dark .adIdentity banner with white 54dp avatar + M061 adRipple + M063 index 0 */}
      <StaggerItem family="admin" index={0}>
        <Pressable
          onPress={() => pushRoute('/(admin)/edit-me')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.adIdentity,
            {
              backgroundColor: isDark ? '#232323' : '#141414',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'transparent',
              borderWidth: isDark ? 1 : 0,
              opacity: pressed ? 0.92 : 1,
            },
          ]}
        >
          <AdminRippleOverlay />
          <View style={styles.whiteAvatar}>
            <Text style={styles.whiteAvatarText}>
              {getInitials(bannerTitle)}
            </Text>
          </View>
          <View style={styles.grow}>
            <Text style={styles.idName} numberOfLines={1}>
              {bannerTitle}
            </Text>
            <Text style={styles.idSub} numberOfLines={1}>
              {bannerSubtitle}
            </Text>
          </View>
          <Icon name="edit" size={18} color="#ffffff" />
        </Pressable>
      </StaggerItem>

      <TourReplayCard role="admin" originRoute="/(admin)/(tabs)/profile" />

      <Subtitle title="School management" style={styles.sectionHead} />
      <StaggerItem family="admin" index={1}>
        <Deck style={styles.adList}>
          <TourTarget id="admin.profile.settings">
            <Cell
              left={adIcon('settings')}
              title="School settings"
              subtitle={schoolName}
              compact
              onPress={() => pushRoute('/(admin)/settings')}
            />
          </TourTarget>
          <Cell
            left={adIcon('server')}
            title="Manage access"
            compact
            right={<AdminStatePill active={serverOnline} label={isLoading ? 'Checking' : isError || isPaused || !control ? 'Unknown' : serverOnline ? 'Online' : 'Paused'} />}
            borderTop
            onPress={() => pushRoute('/(admin)/cloud')}
          />
          <Cell
            left={adIcon('grad')}
            title="Common Entrance"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/entrance')}
          />
          <Cell
            left={adIcon('activity')}
            title="Live support"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/live')}
          />
          <Cell
            left={adIcon('clock')}
            title="Exam attempts"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/reports')}
          />
        </Deck>
      </StaggerItem>

      <Subtitle title="Insights" style={styles.sectionHead} />
      <StaggerItem family="admin" index={2}>
        <Deck style={styles.adList}>
          <Cell
            left={adIcon('trophy')}
            title="Results & grades"
            compact
            onPress={() => pushRoute('/(admin)/reports')}
          />
          <Cell
            left={adIcon('chart')}
            title="School analytics"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/analytics')}
          />
          <Cell
            left={adIcon('trend')}
            title="Usage insights"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/usage')}
          />
          <Cell
            left={adIcon('shield')}
            title="Warning logs"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/warnings')}
          />
          <Cell
            left={adIcon('book')}
            title="Audit log"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/logs')}
          />
        </Deck>
      </StaggerItem>

      <Subtitle title="Account" style={styles.sectionHead} />
      <StaggerItem family="admin" index={3}>
        <Deck style={styles.adList}>
          <Cell
            left={adIcon('key')}
            title="Licence & payments"
            compact
            onPress={() => pushRoute('/(admin)/cloud')}
          />
          <Cell
            left={adIcon('server')}
            title="Cloud backups"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/cloud')}
          />
          <Cell
            left={adIcon('lock')}
            title="Password"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/password')}
          />
          <Cell
            left={adIcon('sparkle')}
            title="Copilot preferences"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/copilot-memory')}
          />
          <Cell
            left={adIcon('wifi')}
            title="Connection & updates"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/system')}
          />
        </Deck>
      </StaggerItem>

      <StaggerItem family="scroll" index={0}>
        <ToggleRow
          title="Dark appearance"
          value={isDark}
          onChange={() => toggleTheme()}
        />
      </StaggerItem>

      <Gap size={16} />
      <SecondaryButton title="Sign out" icon="logout" onPress={() => setLogoutOpen(true)} />

      <BottomSheet
        visible={logoutOpen}
        title="Sign out?"
        medallionIcon="logout"
        adminSeal
        onClose={() => setLogoutOpen(false)}
      >
        <Note plain text={`You can sign back in to ${schoolName} with your school account.`} />
        <PrimaryButton
          title="Sign out"
          icon="logout"
          onPress={async () => {
            setLogoutOpen(false);
            await signOut();
            setNextNavIntent('tab');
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
  adIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 20,
    borderRadius: 25,
    marginTop: 5,
    overflow: 'hidden',
    position: 'relative',
  },
  rippleDecor: {
    position: 'absolute',
    right: -30,
    top: -15,
  },
  whiteAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteAvatarText: {
    color: '#161616',
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  idName: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 19,
    letterSpacing: -0.75,
  },
  idSub: {
    color: '#cfcfcf',
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  sectionHead: {
    marginTop: 19,
    marginBottom: 4,
  },
  adList: {
    borderRadius: 21,
    paddingVertical: 1,
  },
  adTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
