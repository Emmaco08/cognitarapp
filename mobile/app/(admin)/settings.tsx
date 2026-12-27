import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import {
  fetchSchoolSettings,
  fetchSubjects,
  mutateSubject,
  updateSchoolSettings,
} from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassFormSkeleton,
  GlassListSkeleton,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  SelectField,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

export default function AdminSchoolSettingsScreen() {
  const queryClient = useQueryClient();
  const school = useAuthStore((s) => s.school);
  const updateLocalSchool = useAuthStore((s) => s.updateLocalSchool);
  const showToast = useUiStore((s) => s.showToast);

  const settingsQ = useQuery({ queryKey: ['admin-settings'], queryFn: fetchSchoolSettings });
  const subjectsQ = useQuery({ queryKey: ['admin-subjects'], queryFn: fetchSubjects });

  const [tab, setTab] = useState(0);
  const [schoolName, setSchoolName] = useState(school?.school_name || '');
  const [motto, setMotto] = useState(school?.school_motto || '');
  const [logoUri, setLogoUri] = useState<string | null>(school?.school_logo_url || null);
  const [sessionYear, setSessionYear] = useState(school?.academic_session || '2026/2027');
  const [term, setTerm] = useState(school?.current_term || 'First Term');
  const [selfReg, setSelfReg] = useState(school?.allow_student_self_registration !== false);
  const [teacherRegMode, setTeacherRegMode] = useState<string>(
    school?.teacher_student_registration_mode || 'approval'
  );
  const [teachersRelease, setTeachersRelease] = useState(Boolean(school?.teachers_can_release_results));
  const [allowStudentReview, setAllowStudentReview] = useState(true);

  const [classes, setClasses] = useState<string[]>(school?.classes ?? []);
  const [newClass, setNewClass] = useState('');
  const [selected,setSelected]=useState<{id:number,name:string}|null>(null);
  const [rename,setRename]=useState('');
  const [destination,setDestination]=useState('');
  const [review,setReview]=useState<'remove'|'merge'|null>(null);
  const [newSubject, setNewSubject] = useState('');
  const [gradingPreset, setGradingPreset] = useState('waec');
  const [confirmBulkRelease, setConfirmBulkRelease] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const s = settingsQ.data?.settings ?? settingsQ.data;
    if (!s) return;
    if (s.school_name) setSchoolName(s.school_name);
    if (s.school_motto !== undefined) setMotto(s.school_motto || '');
    if (s.school_logo_b64) setLogoUri(s.school_logo_b64);
    if (s.academic_session) setSessionYear(s.academic_session);
    if (s.current_term) setTerm(s.current_term);
    if (s.allow_student_self_registration !== undefined) setSelfReg(Boolean(s.allow_student_self_registration));
    if (s.teacher_student_registration_mode) setTeacherRegMode(s.teacher_student_registration_mode);
    if (s.teachers_can_release_results !== undefined) setTeachersRelease(Boolean(s.teachers_can_release_results));
    if (s.allow_student_review !== undefined) setAllowStudentReview(Boolean(s.allow_student_review));
    if (Array.isArray(s.classes_json)) setClasses(s.classes_json.map(String));
    else if (Array.isArray(s.classes)) setClasses(s.classes.map(String));
  }, [settingsQ.data]);

  const handlePickCrest = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      const a = res.assets[0];
      const dataUrl = `data:${a.mimeType || 'image/png'};base64,${a.base64}`;
      setLogoUri(dataUrl);
      setSaving(true);
      try {
        await updateSchoolSettings({ action: 'update_logo', school_logo_b64: dataUrl });
        updateLocalSchool({ school_logo_url: dataUrl });
        showToast('School crest updated');
      } catch (err: any) {
        showToast(err?.message || 'Unable to save crest.');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSaveGeneral = async () => {
    setSaving(true);
    try {
      await updateSchoolSettings({
        action: 'update_general',
        school_name: schoolName.trim(),
        school_motto: motto.trim(),
        academic_session: sessionYear.trim(),
        current_term: term,
        allow_student_self_registration: selfReg,
        teacher_student_registration_mode: teacherRegMode,
        teachers_can_release_results: teachersRelease,
        allow_student_review: allowStudentReview,
      });
      updateLocalSchool({
        school_name: schoolName.trim() || school?.school_name,
        school_motto: motto.trim(),
        academic_session: sessionYear.trim(),
        current_term: term,
        allow_student_review: allowStudentReview,
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
      showToast('School settings saved');
      settingsQ.refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPreset = async (preset: 'nigerian_secondary' | 'primary' | 'british' | 'american') => {
    setSaving(true);
    try {
      const res = await updateSchoolSettings({ action: 'apply_class_preset', preset });
      if (Array.isArray(res?.classes)) setClasses(res.classes);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-settings'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-roster'] }),
      ]);
      showToast('Class structure applied');
      settingsQ.refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to apply class preset.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddClass = async () => {
    if (!newClass.trim()) return;
    setSaving(true);
    try {
      const res = await updateSchoolSettings({ action: 'add_class', class_name: newClass.trim() });
      if (Array.isArray(res?.classes)) setClasses(res.classes);
      setNewClass('');
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      showToast('Class added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add class.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClass = async (cls: string) => {
    setSaving(true);
    try {
      const res = await updateSchoolSettings({ action: 'delete_class', class_name: cls });
      if (Array.isArray(res?.classes)) setClasses(res.classes);
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      showToast(`Removed ${cls}`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove class.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubject = async () => {
    if (!newSubject.trim()) return;
    setSaving(true);
    try {
      await mutateSubject('POST', { name: newSubject.trim() });
      setNewSubject('');
      subjectsQ.refetch();
      showToast('Subject added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedSubjects = async () => {
    setSaving(true);
    try {
      await mutateSubject('POST', { action: 'seed_standard' });
      subjectsQ.refetch();
      showToast('Subject catalogue updated');
    } catch (err: any) {
      showToast(err?.message || 'Could not seed subjects.');
    } finally {
      setSaving(false);
    }
  };

  const subjects = subjectsQ.data?.subjects ?? [];
  const alternatives=subjects.filter(sub=>sub.id!==selected?.id);
  const mergeInto=alternatives.find(sub=>sub.name===destination);
  async function changeSubject(){
    if(!selected || saving || (review==='merge'&&!mergeInto))return;
    setSaving(true);
    try {
      if(review==='remove') await mutateSubject('DELETE',{id:selected.id});
      else if(review==='merge')await mutateSubject('POST',{action:'merge',source_id:selected.id,target_id:mergeInto!.id});
      else await mutateSubject('PATCH',{id:selected.id,name:rename.trim()});
      setSelected(null);
      showToast(review==='remove'?'Subject removed':review==='merge'?'Subjects merged':'Subject updated');
      await subjectsQ.refetch();
    }catch(e:any){showToast(e?.message||'Could not update this subject.');}
    finally{setSaving(false)}
  }

  return (
    <ScreenFrame
      header={<TopBar title="School settings" />}
      refreshing={settingsQ.isFetching}
      onRefresh={() => {
        settingsQ.refetch();
        subjectsQ.refetch();
      }}
      footer={
        settingsQ.data && !settingsQ.isError && !settingsQ.isPaused && (tab === 0 || tab === 2) ? (
          <PrimaryButton
            title={saving ? 'Saving...' : 'Save settings'}
            icon="check"
            loading={saving}
            onPress={handleSaveGeneral}
          />
        ) : undefined
      }
      keyboardAware
    >
      <SegmentedTabs
        options={['Identity', 'Classes', 'Policies']}
        selectedIndex={tab}
        onChange={setTab}
      />
      <Gap size={10} />

      {settingsQ.isLoading && !settingsQ.data ? (
        tab === 1 || tab === 2 ? (
          <GlassListSkeleton leading={tab === 1 ? 'icon' : 'none'} label="Loading school settings" />
        ) : (
          <GlassFormSkeleton label="Loading school settings" />
        )
      ) : settingsQ.isError || settingsQ.isPaused || !settingsQ.data ? (
        <AdminRetry title="School settings unavailable" retry={settingsQ.refetch} busy={settingsQ.isFetching} />
      ) : tab === 0 ? (
        <>
          <View style={styles.crestRow}>
            <Avatar name={schoolName || 'School'} photoUrl={logoUri} size={64} />
            <View style={{ flex: 1 }}>
              <TitleBlock
                title="School identity"
                subtitle="Syncs across mobile, web portal, and desktop."
                style={{ marginBottom: 4 }}
              />
            </View>
            <SecondaryButton title="Crest" icon="camera" compact onPress={handlePickCrest} />
          </View>

          <TextField label="School name" value={schoolName} onChangeText={setSchoolName} />
          <TextField label="School motto" value={motto} onChangeText={setMotto} placeholder="Optional motto" />
          <TextField label="Academic session" value={sessionYear} onChangeText={setSessionYear} />
          <SelectField
            label="Current term"
            value={term}
            options={['First Term', 'Second Term', 'Third Term']}
            onChange={setTerm}
          />
        </>
      ) : tab === 1 ? (
        <>
          <RiseView>
            <TitleBlock
              title="Classes & subjects"
              subtitle="Only real classes configured here appear in exam creation and student forms."
            />
          </RiseView>

          <Subtitle title="Quick class presets" />
          <View style={styles.presetRow}>
            <SecondaryButton
              title="NERDC JSS/SS"
              compact
              onPress={() => handleApplyPreset('nigerian_secondary')}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              title="Primary 1-6"
              compact
              onPress={() => handleApplyPreset('primary')}
              style={{ flex: 1 }}
            />
          </View>
          <Gap size={8} />
          <View style={styles.presetRow}>
            <SecondaryButton
              title="British Yr 7-13"
              compact
              onPress={() => handleApplyPreset('british')}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              title="US Grade 6-12"
              compact
              onPress={() => handleApplyPreset('american')}
              style={{ flex: 1 }}
            />
          </View>

          <Subtitle title={`Active classes (${classes.length})`} />
          <TextField
            label="Add class"
            value={newClass}
            onChangeText={setNewClass}
            placeholder="e.g. SS 3 Science"
          />
          <Gap size={8} />
          <SecondaryButton title="Add class" icon="plus" onPress={handleAddClass} />
          <Gap size={10} />
          {classes.length > 0 ? (
            <Deck>
              {classes.map((cls, idx) => (
                <Cell
                  key={cls}
                  icon="grad"
                  title={cls}
                  borderTop={idx > 0}
                  right={
                    <CircleButton
                      icon="trash"
                      size={32}
                      iconSize={15}
                      transparent
                      accessibilityLabel={`Remove ${cls}`}
                      onPress={() => handleDeleteClass(cls)}
                    />
                  }
                />
              ))}
            </Deck>
          ) : null}

          <Subtitle
            title={`Subjects (${subjects.length})`}
            actionLabel="Add standard subjects"
            onAction={handleSeedSubjects}
          />
          <TextField
            label="Add subject"
            value={newSubject}
            onChangeText={setNewSubject}
            placeholder="e.g. Further Mathematics"
          />
          <Gap size={8} />
          <SecondaryButton title="Add to subject catalogue" icon="plus" onPress={handleAddSubject} />
          <Gap size={10} />
          {subjectsQ.isLoading ? (
            <GlassListSkeleton rows={3} leading="icon" label="Loading subjects" />
          ) : subjectsQ.isError || subjectsQ.isPaused ? (
            <AdminRetry title="Subjects unavailable" retry={subjectsQ.refetch} busy={subjectsQ.isFetching} />
          ) : subjects.length === 0 ? (
            <Note text="Add a subject or use the standard list." />
          ) : (
            <Deck>
              {subjects.map((sub, idx) => (
                <Cell
                  key={sub.id}
                  icon="book"
                  title={sub.name}
                  borderTop={idx > 0}
                  subtitle={sub.code}
                  onPress={()=>{setSelected(sub);setRename(sub.name);setReview(null);setDestination('')}}
                />
              ))}
            </Deck>
          )}
          <Gap size={20} />
        </>
      ) : (
        <>
          <Subtitle title="Registration & exam rules" />
          <StaggerItem family="admin" index={0}>
            <Panel bordered style={{ paddingHorizontal: 14 }}>
              <ToggleRow
                title="Student self-registration"
                subtitle="Allow students to request accounts from sign-in"
                value={selfReg}
                onChange={setSelfReg}
              />
              <ToggleRow
                title="Teachers can release results"
                subtitle="Allow teachers to release scores for their own papers"
                value={teachersRelease}
                onChange={setTeachersRelease}
                borderTop
              />
              <ToggleRow
                title="Allow student script review"
                subtitle="Students can review answers on released regular exams (JAMB stays teacher-only)"
                value={allowStudentReview}
                onChange={setAllowStudentReview}
                borderTop
              />
            </Panel>
          </StaggerItem>

          <SelectField
            label="Teacher student registration policy"
            value={teacherRegMode}
            options={['disabled', 'approval', 'direct']}
            onChange={setTeacherRegMode}
          />

          <Subtitle title="Grading & releases" />
          <SelectField
            label="Grading scheme"
            value={gradingPreset}
            options={['waec', 'percentage', 'gpa']}
            onChange={async (val) => {
              setGradingPreset(val);
              try {
                await updateSchoolSettings({ action: 'save_grading', preset: val });
                showToast(`Grading scheme set to ${val.toUpperCase()}`);
              } catch {
                // Keep local selection
              }
            }}
          />
          <Gap size={10} />
          <SecondaryButton
            title="Bulk release all pending results"
            icon="eye"
            onPress={() => setConfirmBulkRelease(true)}
          />
        </>
      )}

      <BottomSheet visible={!!selected} title={selected?.name || 'Subject'} onClose={()=>{if(!saving)setSelected(null)}}>
        {review ? <>
          <Note plain text={review==='merge'?`Merge “${selected?.name}” into “${destination}”? The original subject will no longer appear separately.`:`Remove “${selected?.name}” from the school catalogue?`}/>
          <PrimaryButton title={review==='merge'?'Confirm merge':'Confirm removal'} loading={saving} onPress={changeSubject}/>
          <SecondaryButton title="Back" disabled={saving} onPress={()=>setReview(null)}/>
        </> : <>
          <TextField label="Subject name" value={rename} onChangeText={setRename} maxLength={80}/>
          <PrimaryButton title="Save name" disabled={!rename.trim() || rename.trim()===selected?.name} loading={saving} onPress={changeSubject}/>
          {selected?.name.toLowerCase()!=='general' && <>
            <Gap size={18}/>
            {alternatives.length>0 && <>
              <SelectField label="Combine with another subject" value={destination} options={alternatives.map(s=>s.name)} onChange={setDestination}/>
              <SecondaryButton title="Review merge" disabled={saving||!mergeInto} onPress={()=>setReview('merge')}/>
            </>}
            <Gap size={12}/>
            <SecondaryButton icon="trash" title="Remove subject" disabled={saving} onPress={()=>setReview('remove')}/>
          </>}
        </>}
      </BottomSheet>

      <BottomSheet
        visible={confirmBulkRelease}
        title="Release all results?"
        medallionIcon="eye"
        adminSeal
        onClose={() => setConfirmBulkRelease(false)}
      >
        <Note plain text="This releases all graded exam scores across your school so students can see them immediately." />
        <Gap size={10} />
        <PrimaryButton
          title={saving ? 'Releasing...' : 'Release all results'}
          icon="eye"
          loading={saving}
          onPress={async () => {
            setSaving(true);
            try {
              await updateSchoolSettings({ action: 'bulk_release_results', release: true });
              setConfirmBulkRelease(false);
              showToast('All pending results released');
            } catch (err: any) {
              showToast(err?.message || 'Unable to release results.');
            } finally {
              setSaving(false);
            }
          }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmBulkRelease(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  crestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
});
