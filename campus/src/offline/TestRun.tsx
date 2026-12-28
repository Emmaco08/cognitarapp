import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { InlineMathText } from '../components/exam/InlineMathText';
import { BottomSheet, Gap, Note, PrimaryButton, ScreenFrame, SecondaryButton, Tag, TopBar } from '../components/ui';
import { useTheme } from '../theme/ThemeContext';
import { fonts } from '../theme/tokens';
import { PaperDraft, scoreRun } from './draft';

export function TestRun({ paper, close, done }: { paper: PaperDraft; close: () => void; done: () => void }) {
  const { colors } = useTheme();
  const [deadline] = useState(() => Date.now() + paper.minutes * 60000);
  const [seconds, setSeconds] = useState(paper.minutes * 60);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { questions } = paper;
  const q = questions[index];
  const left = questions.length - Object.keys(answers).length;
  const isLast = index === questions.length - 1;
  const finish = () => { setConfirm(false); setFinished(true); setIndex(0); };
  useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(next);
      if (next === 0) finish();
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline, finished]);
  const label = finished ? 'Answer review' : 'Test run';
  return (
    <ScreenFrame
      key={label + index}
      header={<TopBar title={label} onBack={finished ? done : close} />}
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <SecondaryButton style={{ flex: 1 }} title="Previous" disabled={index === 0} onPress={() => setIndex(index - 1)} />
          <PrimaryButton style={{ flex: 1 }} title={isLast ? finished ? 'Done' : 'Finish' : 'Next'}
            onPress={() => !isLast ? setIndex(index + 1) : finished ? done() : setConfirm(true)} />
        </View>
      }
    >
      {finished ? <Note title={scoreRun(questions, answers) + ' of ' + questions.length + ' correct'}
        text={(seconds ? '' : 'Time’s up. ') + 'Practice only. No attempt or result was sent.'} /> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 14 }}>
        <Tag label={'Question ' + (index + 1) + ' of ' + questions.length} />
        <Text style={{ fontFamily: fonts.monoMedium, fontSize: 15, color: colors.ink }}>
          {finished ? 'Key ' + q.correct_option : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: 4, backgroundColor: colors.rule, marginBottom: 20 }}>
        <View style={{ height: 4, borderRadius: 4, backgroundColor: colors.ink, width: ((index + 1) / questions.length * 100) + '%' as `${number}%` }} />
      </View>
      {q.passage_text ? <Note text={q.passage_text} /> : null}
      <InlineMathText text={q.question_text} style={{ fontFamily: fonts.semibold, fontSize: 20, lineHeight: 30, color: colors.ink }} />
      <Gap size={16} />
      {[q.option_a, q.option_b, q.option_c, q.option_d].map((text, i) => {
        if (!text) return null;
        const key = 'ABCD'[i], chosen = answers[index] === key;
        const ink = chosen ? colors.paper : colors.ink;
        return (
          <Pressable key={key} accessibilityLabel={key + '. ' + text} accessibilityRole="radio"
            accessibilityState={{ checked: chosen, disabled: finished }} disabled={finished}
            onPress={() => { if (Date.now() < deadline) setAnswers(prev => ({ ...prev, [index]: key })); else finish(); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginBottom: 10,
              borderRadius: 18, padding: 14, backgroundColor: chosen ? colors.ink : colors.wash }}>
            <Text style={{ color: ink, fontFamily: fonts.monoSemiBold }}>{key}</Text>
            <View style={{ flex: 1 }}><InlineMathText text={text} style={{ color: ink, fontFamily: fonts.medium, fontSize: 15 }} /></View>
          </Pressable>
        );
      })}
      {finished ? <Note title={answers[index] === q.correct_option ? 'Correct' :
        (answers[index] ? 'You chose ' + answers[index] : 'Unanswered') + ' · Correct answer: ' + q.correct_option}
        text={q.explanation || undefined} /> : null}
      <BottomSheet visible={confirm} title="Finish test run?" onClose={() => setConfirm(false)}>
        <Note text={left ? left + ' unanswered. Review your score and explanations now?' : 'Check your score and review the answer key.'} />
        <PrimaryButton title="Review answers" onPress={finish} />
        <Gap size={8} />
        <SecondaryButton title="Keep going" onPress={() => setConfirm(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}
