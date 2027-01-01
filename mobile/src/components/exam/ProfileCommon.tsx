import React, { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { AndroidRelease, checkAndroidRelease } from '../../api/mobileRelease';
import { updateMyProfile } from '../../api';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { runWithExternalIntent } from '../system/externalIntent';
import {
  Avatar,
  Cell,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
} from '../ui';
import { RiseView, SealView, StaggerItem } from '../../motion/v11Motion';

export const EditProfileScreenView: React.FC = () => {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const updateLocalUser = useAuthStore((s) => s.updateLocalUser);
  const updateLocalSchool = useAuthStore((s) => s.updateLocalSchool);
  const showToast = useUiStore((s) => s.showToast);

  const isDesktopSuperadmin = user?.role === 'admin' && Boolean(user?.is_super_admin);
  const initialName = isDesktopSuperadmin
    ? school?.school_name || user?.full_name || ''
    : user?.full_name || '';

  const [fullName, setFullName] = useState(initialName);
  const [photoUri, setPhotoUri] = useState<string | null>(user?.photo_url ?? null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickPhoto = async () => {
    const res = await runWithExternalIntent(() =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.55,
        base64: true,
      })
    );
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = asset.base64 ? `data:${mime};base64,${asset.base64}` : asset.uri;
      setPhotoUri(dataUrl);
      setPhotoChanged(true);
      showToast('Photo ready. Tap Save changes to upload.');
    }
  };

  const handleSave = async () => {
    const trimmed = fullName.trim();
    if (!trimmed) {
      showToast(isDesktopSuperadmin ? 'Enter your school name.' : 'Enter your full name.');
      return;
    }
    setSaving(true);
    try {
      const res = await updateMyProfile({
        full_name: trimmed,
        ...(photoChanged && photoUri?.startsWith('data:image/') ? { photo: photoUri } : {}),
      });
      if (isDesktopSuperadmin) {
        updateLocalSchool({ school_name: res.school?.school_name ?? trimmed });
      }
      updateLocalUser({
        full_name: res.user?.full_name ?? trimmed,
        photo_url: res.user?.photo_url ?? photoUri,
        ...(isDesktopSuperadmin ? { school_name: res.school?.school_name ?? trimmed } : {}),
      });
      showToast(isDesktopSuperadmin ? 'School profile updated' : 'Profile updated');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title={isDesktopSuperadmin ? 'School profile' : 'Edit profile'} />}
      footer={
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save changes'}
          icon="check"
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <View style={styles.identityCenter}>
        <SealView duration={570}>
          <Avatar name={fullName || user?.full_name || 'User'} photoUrl={photoUri} size={86} />
        </SealView>
        <Gap size={12} />
        <SecondaryButton title="Choose photo" icon="camera" compact onPress={pickPhoto} />
      </View>

      <TextField
        label={isDesktopSuperadmin ? 'School name' : 'Full name'}
        value={fullName}
        onChangeText={setFullName}
        placeholder={isDesktopSuperadmin ? 'Official school name' : 'Your full name'}
      />
      <Note
        text={
          isDesktopSuperadmin
            ? 'This is the primary desktop-registered superadmin account. Updating this name updates the school name across mobile, desktop, and web portal.'
            : user?.role === 'admin'
            ? `Signed in as @${user.username || 'admin'} (${school?.school_name || user.school_name}). Updating your name changes your personal admin display name without renaming the school.`
            : 'Your username and role are managed by your school administrator.'
        }
      />
    </ScreenFrame>
  );
};

export const ChangePasswordScreenView: React.FC = () => {
  const router = useRouter();
  const showToast = useUiStore((s) => s.showToast);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!currentPassword || newPassword.length < 8 || newPassword === currentPassword) {
      showToast('Check your current password and choose a new one (8+ characters).');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("The passwords don't match.");
      return;
    }
    setSaving(true);
    try {
      await updateMyProfile({
        current_password: currentPassword,
        new_password: newPassword,
      });
      showToast('Password updated');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Could not update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Password" />}
      footer={
        <PrimaryButton
          title={saving ? 'Updating...' : 'Save password'}
          icon="check"
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <RiseView>
        <TitleBlock
          title="Change password"
          subtitle="Use 8 or more characters. Your updated password also syncs with your school desktop server."
        />
      </RiseView>
      <TextField
        label="Current password"
        isPassword
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder="Enter current password"
        autoCapitalize="none"
      />
      <TextField
        label="New password"
        isPassword
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="8 or more characters"
        autoCapitalize="none"
      />
      <TextField
        label="Confirm new password"
        isPassword
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Re-enter new password"
        autoCapitalize="none"
      />
    </ScreenFrame>
  );
};

export const SystemStatusScreenView: React.FC = () => {
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const isOffline = useUiStore((s) => s.isOffline);
  const showToast = useUiStore((s) => s.showToast);
  const [checking, setChecking] = useState(false);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const app = Constants.expoConfig;
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [status, setStatus] = useState<'idle' | 'checking' | 'current' | 'failed'>('idle');

  const checkUpdates = async () => {
    if (status === 'checking') return;
    if (release) {
      try { await Linking.openURL(release.url); }
      catch { showToast('Couldn’t open the download. Check your browser.'); }
      return;
    }
    setStatus('checking');
    try {
      const update = await checkAndroidRelease(app?.version || '');
      setRelease(update);
      setStatus(update ? 'idle' : 'current');
    } catch {
      setStatus('failed');
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      const me = await refreshSession();
      setReachable(Boolean(me));
      showToast(me ? 'School connection verified' : 'Couldn’t verify the school connection. Try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Connection & updates" />}
      footer={
        <PrimaryButton
          title={checking ? 'Checking...' : 'Check connection'}
          icon="refresh"
          loading={checking}
          onPress={handleCheck}
        />
      }
    >
      <RiseView>
        <TitleBlock
          title="Portal status"
          subtitle={school?.school_name || 'Connected school portal'}
        />
      </RiseView>
      <StaggerItem family="scroll" index={0}>
        <Panel>
          <Cell
            icon="wifi"
            title="Portal connection"
            subtitle={isOffline ? 'Waiting for network' : reachable === false ? 'Couldn’t reach your school' : reachable ? 'School connection verified' : 'Ready to check'}
            right={<Tag label={isOffline ? 'Offline' : reachable === false ? 'Retry' : 'Online'} inverted={!isOffline && reachable !== false} />}
          />
          <Cell
            icon="grad"
            title="School ID"
            subtitle={school?.school_code || 'Not connected'}
            borderTop
          />
          <Cell
            icon="check-circle"
            title="App version"
            subtitle={app?.version ? `${app.name || 'CogniTara'} ${app.version}` : 'Version unavailable'}
            borderTop
          />
          {Platform.OS === 'android' && app?.android?.package === 'net.cognitara.app' && (
            <Cell
              borderTop
              icon={release ? 'download' : 'refresh'}
              title={release ? 'Download CogniTara ' + release.version :
                status === 'checking' ? 'Checking for updates…' :
                status === 'failed' ? 'Couldn’t check for updates' :
                status === 'current' ? 'Your app is up to date' : 'Check for updates'}
              subtitle={release ? 'Opens the Android installer download in your browser.' :
                status === 'failed' ? 'Check your connection and tap to retry.' : 'Stable Android releases'}
              onPress={status === 'checking' ? undefined : checkUpdates}
            />
          )}
        </Panel>
      </StaggerItem>
      <Gap size={12} />
      <Text style={[styles.hint, { color: colors.muted }]}>
        Check your school connection before starting a paper. Your school manages desktop sync.
      </Text>
    </ScreenFrame>
  );
};

const styles = StyleSheet.create({
  identityCenter: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 19,
  },
});
