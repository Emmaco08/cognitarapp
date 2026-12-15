import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { deleteRosterMember, updateRosterMember } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TextField,
  TopBar,
} from '../../src/components/ui';

export default function AdminMemberDetailScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id?: string; role?: string; name?: string; username?: string }>();
  const showToast = useUiStore((s) => s.showToast);

  const [newPassword, setNewPassword] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const memberId = Number(params.id || 0);
  const role = params.role || 'student';

  const handleResetPassword = async () => {
    if (newPassword.length < 6) {
      showToast('Enter a temporary password (6+ chars).');
      return;
    }
    setBusy(true);
    try {
      await updateRosterMember({
        action: 'reset_password',
        id: memberId,
        role,
        password: newPassword,
      });
      setNewPassword('');
      setResetOpen(false);
      showToast('Password reset');
    } catch (err: any) {
      showToast(err?.message || 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteRosterMember({ id: memberId, role });
      setDeleteOpen(false);
      showToast('Account removed');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame header={<TopBar title="Account details" />}>
      <View style={[styles.card, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Avatar name={params.name || 'Member'} size={58} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.ink }]}>{params.name || 'School member'}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            @{params.username || 'user'} · {role.toUpperCase()}
          </Text>
        </View>
      </View>

      <Gap size={18} />
      <PrimaryButton
        title="Reset password"
        icon="lock"
        onPress={() => setResetOpen(true)}
      />
      <Gap size={10} />
      <SecondaryButton
        title="Remove account"
        icon="trash"
        onPress={() => setDeleteOpen(true)}
      />

      <BottomSheet
        visible={resetOpen}
        title="Reset password"
        medallionIcon="lock"
        onClose={() => setResetOpen(false)}
      >
        <TextField
          label="New temporary password"
          isPassword
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="At least 6 characters"
          autoCapitalize="none"
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Resetting...' : 'Update password'}
          icon="check"
          loading={busy}
          onPress={handleResetPassword}
        />
      </BottomSheet>

      <BottomSheet
        visible={deleteOpen}
        title="Remove account?"
        medallionIcon="trash"
        onClose={() => setDeleteOpen(false)}
      >
        <Note plain text={`This removes ${params.name || 'this user'} from your school portal directory.`} />
        <PrimaryButton
          title={busy ? 'Removing...' : 'Confirm removal'}
          icon="trash"
          loading={busy}
          onPress={handleDelete}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setDeleteOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 19,
  },
  sub: {
    fontFamily: fonts.monoRegular,
    fontSize: 12,
    marginTop: 3,
  },
});
