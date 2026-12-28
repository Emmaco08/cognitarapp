import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CopilotActorProfile } from '../../api/types';
import {
  auditPrompt, focusLabel, readPaperAudit,
  type CopilotFocus, type FocusChoice, type PaperAudit, type PaperFocus, type StaffRole,
} from '../../api/copilotContext';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { BottomSheet, GlassBox, GlassSkeletonScope, Icon } from '../ui';

type Props = {
  role: StaffRole;
  profile: CopilotActorProfile | null;
  papers: FocusChoice[];
  classes: string[];
  focus: CopilotFocus | null;
  loading: boolean;
  onRefresh: () => void;
  onClose: () => void;
  onPick: (focus: CopilotFocus | null, draft?: string) => void;
};

/** Render only while open: closing always drops search, review data and pending reads. */
export function CopilotFocusSheet({ role, profile, papers, classes, focus, loading, onRefresh, onClose, onPick }: Props) {
  const { colors } = useTheme();
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState<PaperFocus | null>(focus && focus.kind !== 'class' ? focus : null);
  const [audit, setAudit] = useState<PaperAudit | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const request = useRef(0);
  const resetReview = () => {
    request.current++;
    pending.current?.abort();
    setChecking(false); setAudit(null); setError('');
  };
  useEffect(() => () => { request.current++; pending.current?.abort(); }, []);
  const runCheck = async (paper: PaperFocus) => {
    if (checking || pending.current) return;
    const run = ++request.current;
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true); setError('');
    try {
      const report = await readPaperAudit(paper, role, controller.signal);
      if (request.current === run) setAudit(report);
    } catch {
      if (request.current === run) setError('Could not verify this paper. Check your connection and access, then try again.');
    } finally {
      if (pending.current === controller) pending.current = null;
      if (request.current === run) setChecking(false);
    }
  };
  const action = (title: string, icon: string, handler: () => void, strong = false, subtitle?: string) =>
    <Pressable accessibilityLabel={title} accessibilityRole="button" onPress={handler}
      style={({ pressed }) => [s.action, { backgroundColor: strong ? colors.ink : colors.wash, opacity: pressed ? 0.76 : 1 }]}>
      <Icon name={icon} size={17} color={strong ? colors.paper : colors.ink} />
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { color: strong ? colors.paper : colors.ink }]}>{title}</Text>
        {!!subtitle && <Text style={[s.note, { color: colors.muted }]}>{subtitle}</Text>}
      </View>
    </Pressable>;

  const heading = (text: string) => <Text style={[s.kicker, {color: colors.muted}]}>{text}</Text>;
  const caption = (text: string) => <Text accessibilityLiveRegion="polite" style={[s.note, {color: colors.muted}]}>{text}</Text>;
  const search = filter.toLowerCase().trim();
  const matching = papers.filter(p => focusLabel(p).toLowerCase().includes(search));
  const classList = classes.filter(c => c.toLowerCase().includes(search));
  const paper = picked ? papers.find(p => p.examId === picked.examId && p.kind === picked.kind && p.name === picked.name) : null;
  const selected = picked && paper ? picked : null;
  const active = profile?.active_exam_count;
  const waiting = role === 'admin' ? profile?.pending_approvals_count : undefined;
  const brief = [
    Number.isSafeInteger(active) && active! >= 0 ? active + ' active ' + (active === 1 ? 'paper' : 'papers') : '',
    Number.isSafeInteger(waiting) && waiting! >= 0 ? waiting + ' pending ' + (waiting === 1 ? 'registration' : 'registrations') : '',
  ].filter(Boolean).join(' · ');
  const placeholder = <GlassSkeletonScope style={{ gap: 12, marginVertical: 14 }}>
    <GlassBox width="65%" height={16} /><GlassBox width="100%" height={14} /><GlassBox width="82%" height={14} />
  </GlassSkeletonScope>;

  return (
    <BottomSheet visible title={selected ? 'Paper focus' : 'Focus this chat'} onClose={onClose}>
      <View style={{gap: 10}}>
        {selected && paper ? <>
          <Pressable accessibilityRole="button" onPress={() => { resetReview(); setPicked(null); }} style={s.back}>
            <Icon name="chevron-left" size={16} color={colors.muted} />
            <Text style={[s.note, {color: colors.muted}]}>All classes and papers</Text>
          </Pressable>
          <Text style={[s.title, { color: colors.ink }]}>{paper.name}</Text>
          {caption([paper.className, paper.kind === 'ce_exam' ? 'Common Entrance' : 'Exam', '#' + paper.examId, paper.active ? 'Active' : 'Not active'].filter(Boolean).join(' · '))}
          {paper.sections.length > 0 && <View style={s.chips}>
            {[undefined, ...paper.sections].map(section => {
              const chosen = section?.id === selected.section?.id;
              return <Pressable key={section?.id ?? 'all'} accessibilityRole="radio" accessibilityState={{checked: chosen}}
                onPress={() => {resetReview(); setPicked({...paper, section});}}
                style={[s.chip, { backgroundColor: chosen ? colors.ink : colors.wash }]}>
                <Text style={[s.label, {color: chosen ? colors.paper : colors.ink}]}>{section?.name ?? 'Whole paper'}</Text>
              </Pressable>;
            })}
          </View>}
          {action('Use in this chat', 'target', () => onPick(selected), true)}
          {checking ? placeholder : !audit ? <>
            {action('Check paper', 'check-circle', () => void runCheck(selected), false, 'Check keys, options and repeated questions on this device.')}
            {!!error && caption(error)}
          </> : <>
            {heading('On-device check')}
            <Text accessibilityLiveRegion="polite" style={[s.title, {color: colors.ink}]}>
              {!audit.total ? 'No questions here yet' : audit.flagged + ' of ' + audit.total + ' to review'}
            </Text>
            {audit.checks.map(row => <View key={row.label} style={[s.finding,{borderColor: colors.rule}]}>
              <Text style={[s.label, {color: colors.ink}]}>{row.label}</Text>
              {caption(row.items.slice(0, 12).map(n => 'Q' + n).join(', ') + (row.items.length > 12 ? ' + ' + (row.items.length - 12) + ' more' : ''))}
            </View>)}
            {caption('Numbered in saved order' + (selected.section ? ' within this section' : '') + '. These checks cannot verify that an answer is factually correct.')}
            {action('Draft a follow-up', 'edit', () => onPick(selected, auditPrompt(audit)), false, 'Review the draft before sending. No question text is copied.')}
          </>}
        </> : <>
          {caption('Choose a class or paper for follow-up questions. New chats start without a focus.')}
          {focus && action('Clear focus', 'x', () => onPick(null))}
          {loading ? placeholder : !profile ? <>
            {caption('Could not load your school context. You can still ask a general question.')}
            {action('Try again', 'refresh', onRefresh)}
          </> : <>
            <View style={s.line}>
              <Text style={[s.label, { color: colors.ink, flex: 1 }]}>{brief || 'Your school'}</Text>
              <Pressable accessibilityLabel="Refresh school context" accessibilityRole="button" onPress={onRefresh} style={s.refresh}>
                <Icon name="refresh" color={colors.ink} size={16}/>
              </Pressable>
            </View>
            {papers.length + classes.length > 4 && <TextInput accessibilityLabel="Find a class or paper" value={filter}
              autoCorrect={false} onChangeText={setFilter} placeholder="Find a class or paper" placeholderTextColor={colors.placeholder}
              style={[s.search, { backgroundColor: colors.wash, color: colors.ink }]} />}
            {!!classList.length && <>
              {heading('Classes')}
              <View style={s.chips}>
                {classList.map(c => <Pressable key={c} accessibilityRole="button"
                  onPress={() => onPick({ kind: 'class', className: c })} style={[s.chip,{backgroundColor: colors.wash}]}>
                  <Text style={[s.label, {color: colors.ink}]}>{c}</Text>
                </Pressable>)}
              </View>
            </>}
            {!!matching.length && <>
              {heading(role === 'admin' ? 'Common Entrance papers' : 'Your papers')}
              {matching.map(p => <Pressable key={p.examId} accessibilityRole="button" onPress={() => setPicked(p)}
                style={({pressed}) => [s.line, s.paper, {borderColor: colors.rule, opacity: pressed ? 0.62 : 1}]}>
                <View style={{flex:1}}>
                  <Text style={[s.label,{color: colors.ink}]}>{p.name}</Text>
                  {caption([p.className, '#' + p.examId, p.active ? 'Active' : 'Not active'].filter(Boolean).join(' · '))}
                </View>
                <Icon name="chevron-right" color={colors.muted} size={16}/>
              </Pressable>)}
            </>}
            {!matching.length && !classList.length && caption(search ? 'Nothing matches that search.' : 'No classes or papers are available for this account yet.')}
          </>}
        </>}
      </View>
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  finding: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 3 },
  back: { flexDirection: 'row', gap:4, alignItems: 'center', minHeight: 44 },
  paper: { paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 52 },
  chips: { gap: 7, flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderRadius: 24, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', maxWidth:'100%' },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 21 },
  note: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  kicker: { fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginTop: 6 },
  action: { flexDirection:'row', gap: 10, alignItems:'center', paddingHorizontal: 15, paddingVertical: 12, minHeight: 48, borderRadius: 18 },
  refresh: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  search: { borderRadius: 16, minHeight: 46, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.medium },
});
