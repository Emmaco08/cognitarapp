import { requireUsername, UsernameStatus } from '../../src/components/system/UsernameStatus';
import { runWithExternalIntent } from '../../src/components/system/externalIntent';
import { AdminRetry } from '../../src/components/admin/AdminRetry';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { createRosterMember, fetchRoster, updateRosterMember } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  GlassFormSkeleton,
  Gap,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

interface TeachingRow {
  className: string;
  track: string;
}

export default function AdminMemberFormScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ role?: string; mode?: string; id?: string }>();
  const role = (params.role === 'teacher' || params.role === 'admin' ? params.role : 'student') as
    | 'student'
    | 'teacher'
    | 'admin';
  const isEdit = params.mode === 'edit' && Boolean(params.id);
  const memberId = Number(params.id || 0);

  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const rosterQ = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const classes = useMemo(() => {
    if (rosterQ.data?.classes?.length) return rosterQ.data.classes;
    if (school?.classes?.length) return school.classes;
    return [];
  }, [rosterQ.data?.classes, school?.classes]);

  const specByClass = rosterQ.data?.specialisations_by_class ?? {};

  const existingMember = useMemo(() => {
    if (!isEdit || !rosterQ.data) return undefined;
    const pool =
      role === 'student'
        ? [...rosterQ.data.students, ...rosterQ.data.pending]
        : role === 'teacher'
        ? rosterQ.data.teachers
        : rosterQ.data.admins;
    return pool.find((m) => m.id === memberId);
  }, [isEdit, rosterQ.data, role, memberId]);

  const [initialized, setInitialized] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [className, setClassName] = useState('');
  const [track, setTrack] = useState('General');
  const [formClass, setFormClass] = useState('None');
  const [teachingRows, setTeachingRows] = useState<TeachingRow[]>([]);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialized) return;
    if (isEdit && existingMember) {
      setFullName(existingMember.full_name || '');
      setUsername(existingMember.username || '');
      setEmail(existingMember.email || '');
      setClassName(existingMember.class_name || classes[0] || '');
      setTrack(existingMember.specialisation || 'General');
      setFormClass(existingMember.form_class || 'None');
      setPhotoUri(existingMember.photo_url || null);
      if (role === 'teacher') {
        const assigned = existingMember.assigned_classes ?? (existingMember.primary_class ? [existingMember.primary_class] : []);
        const rows: TeachingRow[] = [];
        for (const cls of assigned) {
          const tSpecs = existingMember.specialisations_by_class?.[cls];
          const cleaned = Array.isArray(tSpecs)
            ? Array.from(new Set(tSpecs.map((s) => String(s || '').trim()).filter(Boolean)))
            : [];
          if (cleaned.length > 0) {
            for (const sp of cleaned) {
              rows.push({
                className: cls,
                track: sp.toLowerCase() === 'general' || sp.toLowerCase() === 'all' ? 'All tracks' : sp,
              });
            }
          } else {
            rows.push({ className: cls, track: 'All tracks' });
          }
        }
        setTeachingRows(rows.length ? rows : classes[0] ? [{ className: classes[0], track: 'All tracks' }] : []);
      }
      setInitialized(true);
    } else if (!isEdit && classes.length > 0) {
      setClassName(classes[0]);
      if (role === 'teacher') {
        setTeachingRows([{ className: classes[0], track: 'All tracks' }]);
      }
      setInitialized(true);
    }
  }, [initialized, isEdit, existingMember, classes, role]);

  const studentTrackOptions = useMemo(() => {
    const classSpecs = specByClass[className] ?? [];
    const base = ['General', ...classSpecs.filter((s) => s !== 'General')];
    return Array.from(new Set(base));
  }, [specByClass, className]);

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
      const a = res.assets[0];
      const mime = a.mimeType || 'image/jpeg';
      setPhotoUri(a.base64 ? `data:${mime};base64,${a.base64}` : a.uri);
    }
  };

  const handleSave = async () => {
    if (!fullName.trim() || !username.trim()) {
      showToast('Enter full name and username.');
      return;
    }
    if (!isEdit && password.length < 6) {
      showToast('Enter an initial password (6+ characters).');
      return;
    }
    if (password && role === 'admin' && confirmPassword !== password) {
      showToast('Passwords do not match.');
      return;
    }
    if (role === 'student' && !className) {
      showToast('Choose a class for this student.');
      return;
    }

    const teacherClasses = Array.from(
      new Set(teachingRows.map((r) => r.className).filter(Boolean))
    );
    const teacherSpecsByClass: Record<string, string[]> = {};
    for (const r of teachingRows) {
      if (!r.className) continue;
      const spec = r.track && r.track !== 'All tracks' ? r.track : 'General';
      teacherSpecsByClass[r.className] = Array.from(
        new Set([...(teacherSpecsByClass[r.className] ?? []), spec])
      );
    }

    setSaving(true);
    try {
      await requireUsername({username,kind:role,id:memberId});
      const photoPayload = photoUri && photoUri.startsWith('data:image/') ? { photo: photoUri } : {};
      if (isEdit) {
        await updateRosterMember({
          id: memberId,
          role,
          full_name: fullName.trim(),
          username: username.trim(),
          email: email.trim(),
          ...(password ? { password } : {}),
          ...photoPayload,
          ...(role === 'student'
            ? { student_class: className, specialisation: track || 'General' }
            : {}),
          ...(role === 'teacher'
            ? {
                classes: teacherClasses,
                specialisations_by_class: teacherSpecsByClass,
                class_teacher_of: formClass === 'None' ? '' : formClass,
              }
            : {}),
        });
        showToast('Account updated');
      } else {
        await createRosterMember({
          role,
          full_name: fullName.trim(),
          username: username.trim(),
          email: email.trim(),
          password,
          ...photoPayload,
          ...(role === 'student'
            ? { student_class: className, specialisation: track || 'General' }
            : {}),
          ...(role === 'teacher'
            ? {
                classes: teacherClasses,
                specialisations_by_class: teacherSpecsByClass,
                class_teacher_of: formClass === 'None' ? '' : formClass,
              }
            : {}),
        });
        showToast(`${role.charAt(0).toUpperCase() + role.slice(1)} account created`);
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      setNextNavIntent('back');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  const roleLabel = role === 'student' ? 'student' : role === 'teacher' ? 'teacher' : 'admin';

  if (rosterQ.isError || rosterQ.isPaused || !rosterQ.data || (isEdit && !existingMember)) {
    return (
      <ScreenFrame header={<TopBar title={isEdit ? `Edit ${roleLabel}` : `Add ${roleLabel}`} />}>
        {rosterQ.isLoading ? (
          <GlassFormSkeleton label="Loading account details" />
        ) : isEdit && rosterQ.data && !existingMember ? (
          <Note title="Account not found" text="Go back to People and select an existing account." />
        ) : (
          <AdminRetry title="School directory unavailable" retry={rosterQ.refetch} busy={rosterQ.isFetching} />
        )}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      header={<TopBar title={isEdit ? `Edit ${roleLabel}` : `Add ${roleLabel}`} />}
      footer={
        <PrimaryButton
          title={saving ? 'Saving...' : isEdit ? 'Save changes' : `Create ${roleLabel}`}
          icon={isEdit ? 'check' : 'plus'}
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <View style={styles.photoRow}>
        <Avatar name={fullName || roleLabel} photoUrl={photoUri} size={64} />
        <View style={{ flex: 1 }}>
          <TitleBlock
            title={isEdit ? `Edit ${roleLabel}` : `New ${roleLabel}`}
            subtitle={school?.school_name || 'School directory'}
            style={{ marginBottom: 4 }}
          />
        </View>
        <SecondaryButton title="Photo" icon="camera" compact onPress={pickPhoto} />
      </View>

      <TextField
        label={role === 'admin' && existingMember?.is_super_admin ? 'School display name' : 'Full name'}
        value={fullName}
        onChangeText={setFullName}
        placeholder="Full name"
      />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        placeholder="e.g. ada.okafor"
        autoCapitalize="none"
      />
      <UsernameStatus {...{username,kind:role,id:memberId}} />

      {role === 'student' ? (
        <>
          <TextField
            label="Email (optional)"
            value={email}
            onChangeText={setEmail}
            placeholder="student@school.edu"
            autoCapitalize="none"
            keyboardType="email-address"
          />
          {classes.length > 0 ? (
            <>
              <SelectField
                label="Class"
                value={className || classes[0]}
                options={classes}
                onChange={(val) => {
                  setClassName(val);
                  setTrack('General');
                }}
              />
              <SelectField
                label="Track / specialisation"
                value={track}
                options={studentTrackOptions}
                onChange={setTrack}
              />
            </>
          ) : (
            <Note text="No school classes configured yet. Add classes in School settings first." />
          )}
        </>
      ) : null}

      {role === 'teacher' ? (
        <>
          <Subtitle
            title="Teaching assignments"
            actionLabel={classes.length > 0 ? '+ Add class' : undefined}
            onAction={() => {
              const unused = classes.find((c) => !teachingRows.some((r) => r.className === c)) ?? classes[0];
              if (unused) {
                setTeachingRows((prev) => [...prev, { className: unused, track: 'All tracks' }]);
              }
            }}
          />
          {teachingRows.length === 0 ? (
            <Note text="Assign at least one class so this teacher can author papers and monitor sittings." />
          ) : (
            teachingRows.map((row, idx) => {
              const rowTracks = [
                'All tracks',
                ...Array.from(
                  new Set(
                    [
                      ...(specByClass[row.className] ?? []),
                      ...(row.track && row.track !== 'All tracks' ? [row.track] : []),
                    ].filter((t) => {
                      const low = String(t || '').trim().toLowerCase();
                      return low && low !== 'general' && low !== 'all';
                    })
                  )
                ),
              ];
              return (
                <View
                  key={idx}
                  style={[styles.assignCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}
                >
                  <View style={styles.assignHead}>
                    <Text style={[styles.assignTitle, { color: colors.ink }]}>
                      Assignment {idx + 1}
                    </Text>
                    {teachingRows.length > 1 ? (
                      <Pressable
                        onPress={() =>
                          setTeachingRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        hitSlop={8}
                      >
                        <Icon name="x" size={16} color={colors.muted} />
                      </Pressable>
                    ) : null}
                  </View>
                  <SelectField
                    label="Class"
                    value={row.className}
                    options={classes.length ? classes : [row.className]}
                    onChange={(val) =>
                      setTeachingRows((prev) =>
                        prev.map((r, i) => (i === idx ? { className: val, track: 'All tracks' } : r))
                      )
                    }
                  />
                  {rowTracks.length > 1 ? (
                    <SelectField
                      label="Track"
                      value={row.track}
                      options={rowTracks}
                      onChange={(val) =>
                        setTeachingRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, track: val } : r))
                        )
                      }
                    />
                  ) : null}
                </View>
              );
            })
          )}
          <SelectField
            label="Form teacher of"
            value={formClass}
            options={['None', ...classes]}
            onChange={setFormClass}
          />
        </>
      ) : null}

      <TextField
        label={isEdit ? 'New password (leave blank to keep current)' : 'Initial password'}
        isPassword
        value={password}
        onChangeText={setPassword}
        placeholder="6 or more characters"
        autoCapitalize="none"
      />
      {role === 'admin' && (!isEdit || password.length > 0) ? (
        <TextField
          label="Confirm password"
          isPassword
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter password"
          autoCapitalize="none"
        />
      ) : null}
      {role === 'admin' && !isEdit ? (
        <Note text="Each administrator you add gets their own personal name and username, without changing the school's primary name." />
      ) : null}
      <Gap size={20} />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  assignCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 13,
    marginBottom: 10,
  },
  assignHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  assignTitle: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
});
