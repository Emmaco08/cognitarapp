import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import Svg, { Ellipse } from 'react-native-svg';
import { fetchPortalControl } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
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

  const { data: control } = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
  });

  const serverOnline = control?.portal_enabled !== false;
  const schoolName = school?.school_name || user?.school_name || 'School Portal';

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
      {/* Dark .adIdentity banner with white 54dp avatar (admin.css lines 51-53) */}
      <Pressable
        onPress={() => router.push('/(admin)/edit-me' as any)}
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
        <View style={styles.rippleDecor} pointerEvents="none">
          <Svg width={200} height={160} viewBox="0 0 200 160">
            {Array.from({ length: 8 }, (_, idx) => (
              <Ellipse
                key={idx}
                cx={145}
                cy={40}
                rx={24 + idx * 14}
                ry={18 + idx * 11}
                fill="none"
                stroke="rgba(255,255,255,0.11)"
                strokeWidth={1}
              />
            ))}
          </Svg>
        </View>
        <View style={styles.whiteAvatar}>
          <Text style={styles.whiteAvatarText}>
            {getInitials(user?.full_name || 'Admin')}
          </Text>
        </View>
        <View style={styles.grow}>
          <Text style={styles.idName} numberOfLines={1}>
            {user?.full_name || 'Administrator'}
          </Text>
          <Text style={styles.idSub} numberOfLines={1}>
            {`@${user?.username || 'admin'} · Administrator`}
          </Text>
        </View>
        <Icon name="edit" size={18} color="#ffffff" />
      </Pressable>

      <TourReplayCard role="admin" originRoute="/(admin)/(tabs)/profile" />

      <Subtitle title="School management" style={styles.sectionHead} />
      <Deck style={styles.adList}>
        <TourTarget id="admin.profile.settings">
          <Cell
            left={adIcon('settings')}
            title="School settings"
            subtitle={schoolName}
            compact
            onPress={() => router.push('/(admin)/settings' as any)}
          />
        </TourTarget>
        <Cell
          left={adIcon('server')}
          title="Manage access"
          compact
          right={<AdminStatePill active={serverOnline} label={serverOnline ? 'Online' : 'Paused'} />}
          borderTop
          onPress={() => router.push('/(admin)/cloud' as any)}
        />
        <Cell
          left={adIcon('grad')}
          title="Common Entrance"
          compact
          borderTop
          onPress={() => router.push('/(admin)/entrance' as any)}
        />
        <Cell
          left={adIcon('activity')}
          title="Live support"
          compact
          borderTop
          onPress={() => router.push('/(admin)/live' as any)}
        />
        <Cell
          left={adIcon('clock')}
          title="Exam attempts"
          compact
          borderTop
          onPress={() => router.push('/(admin)/reports' as any)}
        />
      </Deck>

      <Subtitle title="Insights" style={styles.sectionHead} />
      <Deck style={styles.adList}>
        <Cell
          left={adIcon('trophy')}
          title="Results & grades"
          compact
          onPress={() => router.push('/(admin)/reports' as any)}
        />
        <Cell
          left={adIcon('chart')}
          title="School analytics"
          compact
          borderTop
          onPress={() => router.push('/(admin)/analytics' as any)}
        />
        <Cell
          left={adIcon('trend')}
          title="Usage insights"
          compact
          borderTop
          onPress={() => router.push('/(admin)/usage' as any)}
        />
        <Cell
          left={adIcon('shield')}
          title="Warning logs"
          compact
          borderTop
          onPress={() => router.push('/(admin)/warnings' as any)}
        />
        <Cell
          left={adIcon('book')}
          title="Audit log"
          compact
          borderTop
          onPress={() => router.push('/(admin)/logs' as any)}
        />
      </Deck>

      <Subtitle title="Account" style={styles.sectionHead} />
      <Deck style={styles.adList}>
        <Cell
          left={adIcon('key')}
          title="Licence & payments"
          compact
          onPress={() => router.push('/(admin)/cloud' as any)}
        />
        <Cell
          left={adIcon('server')}
          title="Cloud backups"
          compact
          borderTop
          onPress={() => router.push('/(admin)/cloud' as any)}
        />
        <Cell
          left={adIcon('lock')}
          title="Password"
          compact
          borderTop
          onPress={() => router.push('/(admin)/password' as any)}
        />
        <Cell
          left={adIcon('sparkle')}
          title="Copilot preferences"
          compact
          borderTop
          onPress={() => router.push('/(admin)/copilot-memory' as any)}
        />
        <Cell
          left={adIcon('wifi')}
          title="Connection & updates"
          compact
          borderTop
          onPress={() => router.push('/(admin)/system' as any)}
        />
      </Deck>

      <ToggleRow
        title="Dark appearance"
        value={isDark}
        onChange={() => toggleTheme()}
      />

      <Gap size={16} />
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
