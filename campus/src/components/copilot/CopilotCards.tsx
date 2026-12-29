import { reviewPage, REVIEW_PAGE_SIZE } from '../../api/copilotDraftReview';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import Svg, { Circle, Path, Polyline, SvgXml } from 'react-native-svg';
import {
  CopilotActorProfile,
  CopilotFollowupItem,
  CopilotInputCard,
  CopilotMemoryEvent,
  CopilotPlanCard,
  CopilotPrintableCard,
  CopilotProposal,
  CopilotQuestionPatch,
  CopilotQuestionPatchOp,
  CopilotV12Receipt,
  CopilotVisualBlock,
} from '../../api/types';
import { needsReview, questionIssue, reviewSelection } from '../../api/copilotReview';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Icon, PrimaryButton, ProgressBar, SecondaryButton, Tag } from '../ui';
import { CopilotParticles } from '../art/CopilotParticles';
import { InlineMathText } from '../exam/InlineMathText';
import { EASE_CSS, RiseView } from '../../motion/v11Motion';

/**
 * V12 Verified Operation Receipt Banner:
 * Truthfully distinguishes succeeded, pending_approval, partial, failed, denied, conflict, unknown.
 * Never shows handover for pending_approval; exposes Check status for unknown operations.
 */
function DismissedAction({title}:{title?:string}){
  const {colors}=useTheme();
  return <RiseView><View style={{padding:16,borderRadius:20,borderWidth:1,borderColor:colors.rule,flexDirection:'row',gap:12,alignItems:'center'}}>
    <View style={{backgroundColor:colors.wash,padding:10,borderRadius:22}}><Icon name="x" size={19} color={colors.ink}/></View>
    <View style={{flex:1,gap:3}}><Text style={{fontFamily:fonts.bold,color:colors.ink,fontSize:16}}>Declined</Text>
    <Text style={{fontFamily:fonts.medium,color:colors.muted}}>{title || 'Proposal'} · No changes made</Text></View>
  </View></RiseView>;
}

export const ReceiptBannerView: React.FC<{
  receipt: CopilotV12Receipt;
  busy?: boolean;
  onOpenHandover?: (receipt: CopilotV12Receipt) => void;
  onReconcile?: (operationId: string) => void;
  onUndo?: () => void;
}> = ({ receipt, busy, onOpenHandover, onReconcile, onUndo }) => {
  const { colors } = useTheme();
  const isPending = receipt.status === 'pending_approval';
  const isPartial = receipt.status === 'partial';
  const isUnknown = receipt.status === 'unknown';
  const isConflict = receipt.status === 'conflict';
  const isError = receipt.status === 'failed' || receipt.status === 'denied';
  const statusLabel =
    receipt.status === 'succeeded'
      ? 'Completed'
      : isPending
      ? 'Waiting for approval'
      : isPartial
      ? 'Partially completed'
      : isConflict
      ? 'Conflict'
      : isUnknown
      ? 'Status unverified'
      : receipt.status === 'denied'
      ? 'Not permitted'
      : 'Could not complete';
  const iconName =
    receipt.status === 'succeeded'
      ? 'check-circle'
      : isPending
      ? 'clock'
      : isPartial || isConflict || isUnknown
      ? 'alert'
      : 'x-circle';

  return (
    <RiseView>
    <View
      style={[
        styles.receiptBox,
        {
          backgroundColor: colors.wash,
          borderColor: isConflict || isError ? colors.ink : colors.rule,
        },
      ]}
    >
      <View style={styles.receiptHead}>
        <View style={styles.badgeRow}>
          <View style={{width:36,height:36,alignItems:'center',justifyContent:'center',backgroundColor:colors.ink,borderRadius:18}}>
            <Icon name={iconName} size={20} color={colors.paper} />
          </View>
          <Text style={[styles.receiptStatus, { color: colors.ink }]}>{statusLabel}</Text>
        </View>
      </View>

      <Text style={[styles.receiptSummary, { color: colors.ink }]}>{receipt.public_summary}</Text>

      {receipt.counts && (receipt.counts.requested > 1 || receipt.counts.failed > 0 || receipt.counts.pending > 0) ? (
        <View style={styles.receiptCountsRow}>
          <Tag label={`Applied ${receipt.counts.applied}`} inverted={receipt.counts.applied > 0} />
          {receipt.counts.pending > 0 ? <Tag label={`Pending ${receipt.counts.pending}`} /> : null}
          {receipt.counts.failed > 0 ? <Tag label={`Failed ${receipt.counts.failed}`} /> : null}
        </View>
      ) : null}

      {isPending ? (
        <Text style={[styles.receiptSubNote, { color: colors.muted }]}>
          A school administrator must approve this request before it takes effect.
        </Text>
      ) : null}

      <View style={styles.receiptActionsRow}>
        {!isPending && receipt.handover_available && receipt.handover_id && onOpenHandover ? (
          <Pressable
            onPress={() => onOpenHandover(receipt)}
            accessibilityRole="button"
            accessibilityLabel="Open sign-in details handover"
            style={[styles.receiptPrimaryPill, { backgroundColor: colors.ink }]}
          >
            <Icon name="key" size={14} color={colors.paper} />
            <Text style={[styles.receiptPrimaryPillText, { color: colors.paper }]}>
              {receipt.handover_policy === 'custom' ? 'Set initial password' : 'Sign-in details'}
            </Text>
          </Pressable>
        ) : null}

        {isUnknown && receipt.operation_id && onReconcile ? (
          <Pressable
            onPress={() => onReconcile(receipt.operation_id)}
            disabled={busy}
            accessibilityRole="button"
            style={[styles.receiptPrimaryPill, { backgroundColor: colors.ink, opacity: busy ? 0.6 : 1 }]}
          >
            <Icon name="refresh" size={14} color={colors.paper} />
            <Text style={[styles.receiptPrimaryPillText, { color: colors.paper }]}>
              {busy ? 'Checking...' : 'Check status'}
            </Text>
          </Pressable>
        ) : null}

        {receipt.status === 'succeeded' && receipt.undo_available && onUndo ? (
          <Pressable
            onPress={onUndo}
            disabled={busy}
            accessibilityRole="button"
            style={[styles.undoPill, { borderColor: colors.rule, backgroundColor: colors.paper }]}
          >
            <Icon name="undo" size={13} color={colors.ink} />
            <Text style={[styles.undoText, { color: colors.ink }]}>Undo</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
    </RiseView>
  );
};

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPrintableHtml(card: CopilotPrintableCard, includeAnswers: boolean): string {
  if (card.html && card.html.trim()) return card.html;
  const title = escapeHtml(card.title || card.exam_name || 'CogniTara Report');
  const school = escapeHtml(card.school_name || 'CogniTara School');
  const subtitle = escapeHtml(
    [card.subtitle, card.class_name, card.subject, card.academic_session, card.current_term]
      .filter(Boolean)
      .join(' · ')
  );

  let bodyHtml = '';
  if (Array.isArray(card.kpis) && card.kpis.length) {
    bodyHtml += `<div class="kpis">${card.kpis
      .map(
        (k) =>
          `<div class="kpi"><div class="kpi-l">${escapeHtml(String(k.label))}</div><div class="kpi-v">${escapeHtml(String(k.value))}</div></div>`
      )
      .join('')}</div>`;
  }
  if (Array.isArray(card.columns) && card.columns.length && Array.isArray(card.rows)) {
    bodyHtml += `<table><thead><tr>${card.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody>`;
    for (const r of card.rows) {
      const cells = Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : [];
      bodyHtml += `<tr>${cells.map((c) => `<td>${escapeHtml(String(c ?? ''))}</td>`).join('')}</tr>`;
    }
    bodyHtml += `</tbody></table>`;
  }
  if (Array.isArray(card.sections) && card.sections.length) {
    for (const sec of card.sections) {
      bodyHtml += `<h3>${escapeHtml(sec.section_name || sec.name || 'Section')}</h3>`;
      if (Array.isArray(sec.questions)) {
        bodyHtml += `<ol>${sec.questions
          .map((q) => {
            const opts = [
              q.option1 ? `A. ${escapeHtml(q.option1)}` : '',
              q.option2 ? `B. ${escapeHtml(q.option2)}` : '',
              q.option3 ? `C. ${escapeHtml(q.option3)}` : '',
              q.option4 ? `D. ${escapeHtml(q.option4)}` : '',
            ]
              .filter(Boolean)
              .join(' &nbsp;&nbsp; ');
            const ans = includeAnswers
              ? `<div class="ans">Answer: ${escapeHtml(q.answer_letter || q.answer_text || '')}${
                  q.explanation ? ` (${escapeHtml(q.explanation)})` : ''
                }</div>`
              : '';
            return `<li><div>${escapeHtml(q.question)}</div><div class="opts">${opts}</div>${ans}</li>`;
          })
          .join('')}</ol>`;
      } else if (Array.isArray(sec.items)) {
        bodyHtml += `<ul>${sec.items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>`;
      }
    }
  }
  if (Array.isArray(card.notes) && card.notes.length) {
    bodyHtml += `<div class="notes">${card.notes.map((n) => `<p>${escapeHtml(n)}</p>`).join('')}</div>`;
  }

  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#111;padding:28px;line-height:1.5;}
    .head{border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:18px;}
    .school{font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#555;}
    h1{margin:4px 0 4px;font-size:22px;}
    .sub{font-size:13px;color:#555;}
    .kpis{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0;}
    .kpi{border:1px solid #ddd;border-radius:10px;padding:10px 14px;min-width:110px;}
    .kpi-l{font-size:11px;color:#666;}
    .kpi-v{font-size:18px;font-weight:700;margin-top:2px;}
    table{width:100%;border-collapse:collapse;margin:14px 0;font-size:12px;}
    th,td{border:1px solid #ddd;padding:7px 9px;text-align:left;}
    th{background:#f5f5f5;font-weight:700;}
    li{margin-bottom:10px;}
    .opts{font-size:12.5px;color:#333;margin-top:4px;}
    .ans{font-size:12px;font-weight:700;margin-top:4px;}
    .foot{margin-top:22px;font-size:11px;color:#777;border-top:1px solid #eee;padding-top:10px;}
  </style></head><body>
    <div class="head"><div class="school">${school}</div><h1>${title}</h1><div class="sub">${subtitle}</div></div>
    ${bodyHtml}
    ${card.footer_note ? `<div class="foot">${escapeHtml(card.footer_note)}</div>` : ''}
  </body></html>`;
}

/* ============================================================================
 * 1. QuickFormCard (.quickForm / .closedForm)
 * ==========================================================================*/
export const QuickFormCard: React.FC<{
  card: CopilotInputCard;
  busy?: boolean;
  onSubmit: (values: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
  onUndo?: () => Promise<void>;
  onOpenHandover?: (receipt: CopilotV12Receipt) => void;
  onReconcile?: (operationId: string) => void;
}> = ({ card, busy, onSubmit, onCancel, onUndo, onOpenHandover, onReconcile }) => {
  const { colors, reduceMotion } = useTheme();
  const [values, setValues] = useState<Record<string, string | string[] | boolean>>(() => {
    const init: Record<string, string | string[] | boolean> = {};
    for (const f of card.fields) {
      const seed = f.value !== undefined && f.value !== null ? f.value : f.default;
      const isMulti =
        f.type === 'multiselect' || f.type === 'multi_select' || f.type === 'checkbox_group';
      if (isMulti) {
        if (Array.isArray(seed)) {
          init[f.name] = seed.map((item) => String(item).trim()).filter(Boolean);
        } else if (typeof seed === 'string' && seed.trim()) {
          init[f.name] = seed
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
        } else {
          init[f.name] = [];
        }
      } else if (f.type === 'boolean') {
        init[f.name] = Boolean(seed);
      } else {
        init[f.name] = seed != null ? String(seed) : '';
      }
    }
    return init;
  });
  const [error, setError] = useState('');
  const [selectField, setSelectField] = useState<string | null>(null);

  if (card.state === 'cancelled') return <DismissedAction title={card.title}/>;
  if (card.receipt && card.state !== 'undone' && card.state !== 'applied') {
    return <ReceiptBannerView receipt={card.receipt} busy={busy} onReconcile={onReconcile} />;
  }
  if (card.state === 'applied' || card.state === 'undone') {
    if (card.state === 'applied' && card.receipt) {
      return (
        <ReceiptBannerView
          receipt={card.receipt}
          busy={busy}
          onOpenHandover={onOpenHandover}
          onReconcile={onReconcile}
          onUndo={card.undo_payload && onUndo ? () => { void onUndo(); } : undefined}
        />
      );
    }
    return (
      <View style={[styles.closedCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Icon
          name={card.state === 'applied' ? 'check' : card.state === 'undone' ? 'undo' : 'x'}
          size={15}
          color={colors.ink}
        />
        <Text style={[styles.closedText, { color: colors.ink, flex: 1 }]}>
          {card.result_message ||
            (card.state === 'applied'
              ? `${card.title} completed`
              : card.state === 'undone'
              ? `${card.title} undone`
              : `${card.title} dismissed`)}
        </Text>
        {card.state === 'applied' && card.undo_payload && onUndo ? (
          <Pressable
            onPress={onUndo}
            disabled={busy}
            style={[styles.undoPill, { borderColor: colors.rule, backgroundColor: colors.paper }]}
          >
            <Icon name="undo" size={13} color={colors.ink} />
            <Text style={[styles.undoText, { color: colors.ink }]}>Undo</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const handlePressSubmit = async () => {
    setError('');
    for (const f of card.fields) {
      const isMulti =
        f.type === 'multiselect' || f.type === 'multi_select' || f.type === 'checkbox_group';
      if (isMulti) {
        const list = Array.isArray(values[f.name]) ? (values[f.name] as string[]) : [];
        if (f.required && list.length === 0) {
          setError(`Select at least one option for ${f.label.toLowerCase()}.`);
          return;
        }
      } else if (f.type === 'boolean') {
        continue;
      } else if (f.required && !String(values[f.name] ?? '').trim()) {
        setError(`Enter ${f.label.toLowerCase()}.`);
        return;
      }
    }
    const payload: Record<string, unknown> = { ...(card.preset_params ?? {}) };
    for (const f of card.fields) {
      const isMulti =
        f.type === 'multiselect' || f.type === 'multi_select' || f.type === 'checkbox_group';
      if (isMulti) {
        const list = Array.isArray(values[f.name]) ? (values[f.name] as string[]) : [];
        if (list.length > 0 || f.required) {
          payload[f.name] = list;
        }
      } else if (f.type === 'boolean') {
        payload[f.name] = Boolean(values[f.name]);
      } else {
        const raw = String(values[f.name] ?? '').trim();
        if (f.type === 'number') {
          const num = Number(raw);
          if (raw && Number.isFinite(num)) payload[f.name] = num;
        } else if (raw || f.required) {
          payload[f.name] = raw;
        }
      }
    }
    await onSubmit(payload);
  };

  const activeSelectDef = card.fields.find((f) => f.name === selectField);

  return (
    <View style={[styles.cardShell, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <View style={styles.cardTopRow}>
        <View style={styles.badgeRow}>
          <Icon name="edit" size={15} color={colors.muted} />
          <Text style={[styles.cardKind, { color: colors.muted }]}>Quick form</Text>
        </View>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityLabel="Dismiss form">
          <Icon name="x" size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={[styles.formTitle, { color: colors.ink }]}>{card.title}</Text>
      {card.subtitle ? (
        <Text style={[styles.cardSub, { color: colors.muted }]}>{card.subtitle}</Text>
      ) : null}

      <View style={styles.fieldsWrap}>
        {card.fields.map((f) => {
          const isMulti =
            f.type === 'multiselect' || f.type === 'multi_select' || f.type === 'checkbox_group';
          if (isMulti && Array.isArray(f.options) && f.options.length > 0) {
            const opts = f.options.map((o) =>
              typeof o === 'string'
                ? { value: o, label: o }
                : { value: String(o.value), label: String(o.label) }
            );
            const selectedList = Array.isArray(values[f.name]) ? (values[f.name] as string[]) : [];
            return (
              <View key={f.name} style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                  {f.label}
                  {f.required ? ' *' : ''}
                  {selectedList.length > 0 ? ` (${selectedList.length})` : ''}
                </Text>
                <View style={styles.chipPickRow}>
                  {opts.map((opt) => {
                    const active = selectedList.includes(opt.value);
                    return (
                      <Pressable
                        key={opt.value}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: active }}
                        onPress={() =>
                          setValues((prev) => {
                            const cur = Array.isArray(prev[f.name]) ? (prev[f.name] as string[]) : [];
                            const next = cur.includes(opt.value)
                              ? cur.filter((x) => x !== opt.value)
                              : [...cur, opt.value];
                            return { ...prev, [f.name]: next };
                          })
                        }
                        style={[
                          styles.chipPick,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            backgroundColor: active ? colors.ink : colors.wash,
                            borderColor: active ? colors.ink : colors.rule,
                          },
                        ]}
                      >
                        {active ? <Icon name="check" size={12} color={colors.paper} /> : null}
                        <Text
                          style={[
                            styles.chipPickText,
                            { color: active ? colors.paper : colors.ink },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          }

          if (f.type === 'boolean') {
            const checked = Boolean(values[f.name]);
            return (
              <View key={f.name} style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.muted }]}>{f.label}</Text>
                <View style={styles.chipPickRow}>
                  {[
                    { label: 'Yes', val: true },
                    { label: 'No', val: false },
                  ].map((opt) => {
                    const active = checked === opt.val;
                    return (
                      <Pressable
                        key={opt.label}
                        onPress={() => setValues((prev) => ({ ...prev, [f.name]: opt.val }))}
                        style={[
                          styles.chipPick,
                          {
                            backgroundColor: active ? colors.ink : colors.wash,
                            borderColor: active ? colors.ink : colors.rule,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipPickText,
                            { color: active ? colors.paper : colors.ink },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          }

          const curVal = String(values[f.name] ?? '');
          if (f.type === 'select' && Array.isArray(f.options) && f.options.length > 0) {
            const opts = f.options.map((o) =>
              typeof o === 'string'
                ? { value: o, label: o }
                : { value: String(o.value), label: String(o.label) }
            );
            const matched = opts.find((o) => o.value === curVal);
            return (
              <View key={f.name} style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                  {f.label}
                  {f.required ? ' *' : ''}
                </Text>
                {opts.length <= 4 ? (
                  <View style={styles.chipPickRow}>
                    {opts.map((opt) => {
                      const active = curVal === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => setValues((prev) => ({ ...prev, [f.name]: opt.value }))}
                          style={[
                            styles.chipPick,
                            {
                              backgroundColor: active ? colors.ink : colors.wash,
                              borderColor: active ? colors.ink : colors.rule,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipPickText,
                              { color: active ? colors.paper : colors.ink },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Pressable
                    onPress={() => setSelectField(f.name)}
                    style={[
                      styles.selectTrigger,
                      { backgroundColor: colors.wash, borderColor: colors.rule },
                    ]}
                  >
                    <Text
                      style={[
                        styles.selectTriggerText,
                        { color: matched ? colors.ink : colors.placeholder },
                      ]}
                    >
                      {matched?.label || f.placeholder || `Select ${f.label.toLowerCase()}`}
                    </Text>
                    <Icon name="chevron-right" size={16} color={colors.muted} />
                  </Pressable>
                )}
              </View>
            );
          }

          const isTextarea = f.type === 'textarea';
          return (
            <View key={f.name} style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                {f.label}
                {f.required ? ' *' : ''}
              </Text>
              <TextInput
                value={curVal}
                onChangeText={(txt) => setValues((prev) => ({ ...prev, [f.name]: txt }))}
                placeholder={f.placeholder || f.label}
                placeholderTextColor={colors.placeholder}
                keyboardType={f.type === 'number' ? 'numeric' : 'default'}
                autoCapitalize={
                  f.name.includes('user') || f.name.includes('email') ? 'none' : 'sentences'
                }
                secureTextEntry={f.type === 'password' || f.name.includes('password')}
                multiline={isTextarea}
                numberOfLines={isTextarea ? 3 : 1}
                style={[
                  styles.fieldInput,
                  isTextarea ? { minHeight: 78, textAlignVertical: 'top', paddingTop: 10 } : null,
                  { color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule },
                ]}
              />
            </View>
          );
        })}
      </View>

      {error ? <Text style={[styles.errText, { color: colors.ink }]}>{error}</Text> : null}

      <View style={styles.actionsRow}>
        <SecondaryButton title="Cancel" compact onPress={onCancel} style={{ flex: 0.44 }} />
        <PrimaryButton
          title={busy ? 'Saving...' : card.submit_label || 'Confirm & save'}
          icon="check"
          variant="compact"
          loading={busy}
          onPress={handlePressSubmit}
          style={{ flex: 1 }}
        />
      </View>

      <Modal
        visible={Boolean(activeSelectDef)}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setSelectField(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectField(null)}>
          <View style={[styles.pickerSheet, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
            <Text style={[styles.formTitle, { color: colors.ink, marginBottom: 10 }]}>
              {activeSelectDef?.label}
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {(activeSelectDef?.options ?? []).map((o) => {
                const val = typeof o === 'string' ? o : String(o.value);
                const lbl = typeof o === 'string' ? o : String(o.label);
                const active = values[activeSelectDef?.name ?? ''] === val;
                return (
                  <Pressable
                    key={val}
                    onPress={() => {
                      if (activeSelectDef) {
                        setValues((prev) => ({ ...prev, [activeSelectDef.name]: val }));
                      }
                      setSelectField(null);
                    }}
                    style={[
                      styles.pickerOption,
                      { borderBottomColor: colors.rule, backgroundColor: active ? colors.wash : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.pickerOptText, { color: colors.ink }]}>{lbl}</Text>
                    {active ? <Icon name="check" size={16} color={colors.ink} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

/* ============================================================================
 * 2. ProposedActionCard (Single or multi proposed write action with Undo)
 * ==========================================================================*/
export const ProposedActionCard: React.FC<{
  proposal: CopilotProposal;
  busy?: boolean;
  onApprove: () => void;
  onDiscard: () => void;
  onUndo?: () => void;
  onOpenRoute?: (href: string) => void;
  onOpenHandover?: (receipt: CopilotV12Receipt) => void;
  onReconcile?: (operationId: string) => void;
}> = ({ proposal, busy, onApprove, onDiscard, onUndo, onOpenRoute, onOpenHandover, onReconcile }) => {
  const { colors } = useTheme();
  const isApplied = proposal.state === 'applied' || proposal.executed;
  if (proposal.state === 'cancelled') return <DismissedAction title={proposal.title}/>;
  if (proposal.state === 'readonly') {
    return <Text style={[styles.cardSub, { color: colors.ink }]}>{proposal.summary || proposal.title}</Text>;
  }
  const isClosed = proposal.state === 'undone';

  if (isClosed) {
    return (
      <View style={[styles.closedCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Icon name={proposal.state === 'undone' ? 'undo' : 'x'} size={15} color={colors.muted} />
        <Text style={[styles.closedText, { color: colors.muted, flex: 1 }]}>
          {proposal.result_summary ||
            (proposal.state === 'undone' ? `${proposal.title} undone` : `${proposal.title} discarded`)}
        </Text>
      </View>
    );
  }

  if (proposal.receipt) {
    return (
      <ReceiptBannerView
        receipt={proposal.receipt}
        busy={busy}
        onOpenHandover={onOpenHandover}
        onReconcile={onReconcile}
        onUndo={proposal.undo_payload && onUndo ? onUndo : undefined}
      />
    );
  }

  return (
    <View style={[styles.cardShell, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <View style={styles.cardTopRow}>
        <View style={styles.badgeRow}>
          <Icon name={proposal.destructive ? 'alert' : 'layers'} size={15} color={colors.muted} />
          <Text style={[styles.cardKind, { color: colors.muted }]}>
            {proposal.destructive ? 'Needs confirmation' : 'Proposed action'}
          </Text>
        </View>
        <Tag
          label={isApplied ? 'Applied' : 'For approval'}
          inverted={isApplied}
        />
      </View>
      <Text style={[styles.proposalTitle, { color: colors.ink }]}>{proposal.title}</Text>
      {proposal.result_summary || proposal.summary ? (
        <Text style={[styles.cardSub, { color: colors.muted }]}>
          {proposal.result_summary || proposal.summary}
        </Text>
      ) : null}

      {!isApplied && Array.isArray(proposal.details) && proposal.details.length > 0 ? (
        <View style={styles.detailsList}>
          {proposal.details.slice(0, 6).map((d, idx) => (
            <View key={idx} style={styles.detailRow}>
              <View style={[styles.tinyDot, { backgroundColor: colors.muted }]} />
              <Text style={[styles.detailText, { color: colors.ink }]}>{d}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {!isApplied ? (
        <View style={styles.actionsRow}>
          <SecondaryButton title="Discard" compact disabled={busy} onPress={onDiscard} style={{ flex: 0.44 }} />
          <PrimaryButton
            title={busy ? 'Applying...' : 'Approve & run'}
            icon="arrow-right"
            variant="compact"
            loading={busy}
            onPress={onApprove}
            style={{ flex: 1 }}
          />
        </View>
      ) : (
        <View style={[styles.actionsRow, { marginTop: 12 }]}>
          {proposal.href && onOpenRoute ? (
            <SecondaryButton
              title="Open"
              compact
              onPress={() => onOpenRoute(proposal.href!)}
              style={{ flex: 1 }}
            />
          ) : null}
          {proposal.undo_payload && onUndo ? (
            <SecondaryButton
              title={busy ? 'Undoing...' : 'Undo'}
              compact
              onPress={onUndo}
              style={{ flex: 0.6 }}
            />
          ) : null}
        </View>
      )}
    </View>
  );
};

/* ============================================================================
 * 3. PlanCardView (.aiPlan multi-step autonomous plan card)
 * ==========================================================================*/
export const PlanCardView: React.FC<{
  plan: CopilotPlanCard;
  busy?: boolean;
  isFocused: boolean;
  onExecute: () => void;
  onDiscard: () => void;
  onUndo?: () => void;
  onReconcile?: (operationId: string) => void;
}> = ({ plan, busy, isFocused, onExecute, onDiscard, onUndo, onReconcile }) => {
  const { colors } = useTheme();
  const isApplied = plan.state === 'applied';
  if (plan.state === 'cancelled') return <DismissedAction title={plan.title}/>;
  if (plan.receipt && plan.state !== 'undone') {
    return <ReceiptBannerView receipt={plan.receipt} busy={busy} onReconcile={onReconcile}
      onUndo={plan.receipt.status === 'succeeded' && plan.undo_payload ? onUndo : undefined}/>;
  }
  const isClosed = plan.state === 'undone';

  if (isClosed) {
    return (
      <View style={[styles.closedCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Icon name={plan.state === 'undone' ? 'undo' : 'x'} size={15} color={colors.muted} />
        <Text style={[styles.closedText, { color: colors.muted, flex: 1 }]}>
          {plan.result_message || `${plan.title} ${plan.state}`}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.cardShell, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <View style={styles.cardTopRow}>
        <View style={styles.badgeRow}>
          <Icon name="layers" size={15} color={colors.muted} />
          <Text style={[styles.cardKind, { color: colors.muted }]}>
            {plan.steps.length}-step plan
          </Text>
        </View>
        <Tag label={isApplied ? 'Complete' : 'For approval'} inverted={isApplied} />
      </View>
      <Text style={[styles.proposalTitle, { color: colors.ink }]}>{plan.title}</Text>
      {plan.result_message || plan.subtitle ? (
        <Text style={[styles.cardSub, { color: colors.muted }]}>
          {plan.result_message || plan.subtitle}
        </Text>
      ) : null}

      <View style={styles.stepList}>
        {plan.steps.map((s, idx) => (
          <View key={idx} style={styles.stepRow}>
            <View
              style={[
                styles.stepNum,
                {
                  borderColor: isApplied || s.status === 'done' ? colors.ink : colors.rule,
                  backgroundColor: isApplied || s.status === 'done' ? colors.ink : 'transparent',
                },
              ]}
            >
              {isApplied || s.status === 'done' ? (
                <Icon name="check" size={12} color={colors.paper} />
              ) : (
                <Text style={[styles.stepNumText, { color: colors.ink }]}>{idx + 1}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.stepLabel, { color: colors.ink }]}>{s.label}</Text>
              {s.summary ? (
                <Text style={[styles.stepSub, { color: colors.muted }]}>{s.summary}</Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      {busy ? (
        <>
          <View style={styles.planWorkRow}>
            <CopilotParticles small shape="plan" width={46} height={46} paused={!isFocused} />
            <RiseView y={6} duration={350} curve="js">
              <Text style={[styles.planWorkLabel, { color: colors.ink }]}>Running plan steps...</Text>
            </RiseView>
          </View>
        </>
      ) : null}

      {!isApplied ? (
        <View style={styles.actionsRow}>
          <SecondaryButton title="Discard" compact disabled={busy} onPress={onDiscard} style={{ flex: 0.44 }} />
          <PrimaryButton
            title={busy ? 'Running...' : 'Run plan'}
            icon="arrow-right"
            variant="compact"
            loading={busy}
            onPress={onExecute}
            style={{ flex: 1 }}
          />
        </View>
      ) : plan.undo_payload && onUndo ? (
        <View style={[styles.actionsRow, { marginTop: 12 }]}>
          <SecondaryButton title="Undo plan" compact onPress={onUndo} style={{ flex: 1 }} />
        </View>
      ) : null}
    </View>
  );
};

/* ============================================================================
 * 4. QuestionPatchCard (Regular + Common Entrance Question Picker + OCR Review)
 * ==========================================================================*/
export const QuestionPatchCard: React.FC<{
  patch: CopilotQuestionPatch;
  profile: CopilotActorProfile | null;
  roleScope: 'teacher' | 'admin';
  busy?: boolean;
  onApply: (params: Record<string, unknown>, actionType: string) => Promise<void>;
  onDiscard: () => void;
  onUndo?: () => Promise<void>;
  onOpenHandover?: (receipt: CopilotV12Receipt) => void;
  onReconcile?: (operationId: string) => void;
}> = ({ patch, profile, roleScope, busy, onApply, onDiscard, onUndo, onOpenHandover, onReconcile }) => {
  const { colors, reduceMotion } = useTheme();
  const isCe = patch.target_exam_kind === 'ce_exam';
  const examChoices = useMemo(
    () => (isCe ? profile?.accessible_ce_exams ?? [] : profile?.accessible_exams ?? [])
      .filter(ex => !ex.active && Number.isSafeInteger(Number(ex.id)) && Number(ex.id) > 0),
    [isCe, profile]
  );

  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [ops, setOps] = useState<CopilotQuestionPatchOp[]>(patch.ops);
  const [selected, setSelected] = useState<boolean[]>(() => patch.ops.map((q) => !q.excluded));
  const [targetExamId, setTargetExamId] = useState<string>(() => {
    if (patch.target_exam_id && examChoices.some(ex => Number(ex.id) === patch.target_exam_id)) {
      return String(patch.target_exam_id);
    }
    if (patch.default_target === '__new__') return '__new__';
    return "";
  });
  // The paper may have just been created in this chat, after the staff profile was loaded.
  // Match only the server-proposed ID within the fresh, role-scoped inactive-paper list.
  useEffect(() => {
    if (!patch.target_exam_id || !examChoices.some(ex => Number(ex.id) === patch.target_exam_id)) return;
    setTargetExamId(previous => previous || String(patch.target_exam_id));
  }, [patch.target_exam_id, examChoices]);
  const [newExamName, setNewExamName] = useState(
    patch.requested_new_name || patch.exam_name || (isCe ? 'Common Entrance Paper' : 'New Draft Exam')
  );
  const availableClasses = useMemo(() => {
    const raw = [
      ...(profile?.assigned_classes ?? []),
      ...(profile?.available_classes ?? []),
    ]
      .map((c) => String(c || '').trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [profile]);

  const availableSubjects = useMemo(() => {
    const raw = [
      ...(profile?.registered_subjects ?? []),
      ...(profile?.subjects ?? []),
    ]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [profile]);

  const [newExamClass, setNewExamClass] = useState(
    patch.class_name || availableClasses[0] || (isCe ? 'JSS 1' : '')
  );
  const [newExamSubject, setNewExamSubject] = useState(availableSubjects[0] || '');

  useEffect(() => {
    if (!newExamClass && availableClasses.length > 0) {
      setNewExamClass(availableClasses[0]);
    }
  }, [availableClasses, newExamClass]);

  useEffect(() => {
    if (!newExamSubject && availableSubjects.length > 0) {
      setNewExamSubject(availableSubjects[0]);
    }
  }, [availableSubjects, newExamSubject]);

  const [showTargetPicker, setShowTargetPicker] = useState(false);
  // Keep partial edits local until the teacher explicitly accepts them. Back cancels edits.
  const [editor, setEditor] = useState<{ index: number; draft: CopilotQuestionPatchOp } | null>(null);
  const editingIdx = editor?.index ?? null;
  const editingOp = editor?.draft;
  const editIssue = editingOp ? questionIssue(editingOp) : undefined;
  const beginReview = (index: number) => {
    if (busy) return;
    setExpanded(true);
    setPage(Math.floor(index / REVIEW_PAGE_SIZE));
    const original = ops[index];
    setEditor({ index, draft: { ...original, answer: original.answer } });
  };

  const cardEnter = useSharedValue(0);
  const closedEnter = useSharedValue(0);

  useEffect(() => {
    cardEnter.value = 0;
    cardEnter.value = withTiming(1, { duration: 260, easing: EASE_CSS });
  }, [cardEnter]);

  useEffect(() => {
    if (patch.state === 'applied' || patch.state === 'undone' || patch.state === 'cancelled') {
      closedEnter.value = 0;
      closedEnter.value = withTiming(1, { duration: 240, easing: EASE_CSS });
    }
  }, [patch.state, closedEnter]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardEnter.value,
    transform: [
      { translateY: (1 - cardEnter.value) * 12 },
      { scale: 0.98 + cardEnter.value * 0.02 },
    ],
  }));

  const closedAnimStyle = useAnimatedStyle(() => ({
    opacity: closedEnter.value,
    transform: [{ scale: 0.96 + closedEnter.value * 0.04 }],
  }));

  if (patch.state === "cancelled") return <DismissedAction title="Question review"/>;
  if (patch.receipt) {
    return (
      <ReceiptBannerView
        receipt={patch.receipt}
        busy={busy}
        onOpenHandover={onOpenHandover}
        onReconcile={onReconcile}
        onUndo={patch.state === 'applied' && patch.undo_payload && onUndo ? () => void onUndo() : undefined}
      />
    );
  }

  if (patch.state === 'applied' || patch.state === 'undone') {
    return (
      <Animated.View
        style={[
          styles.closedCard,
          { backgroundColor: colors.wash, borderColor: colors.rule },
          closedAnimStyle,
        ]}
      >
        <Icon
          name={patch.state === 'applied' ? 'check' : patch.state === 'undone' ? 'undo' : 'x'}
          size={15}
          color={colors.ink}
        />
        <Text style={[styles.closedText, { color: colors.ink, flex: 1 }]}>
          {patch.result_message ||
            (patch.state === 'applied'
              ? `Added ${ops.length} questions`
              : patch.state === 'undone'
              ? 'Questions removed (undone)'
              : 'Question draft discarded')}
        </Text>
        {patch.state === 'applied' && patch.undo_payload && onUndo ? (
          <Pressable
            onPress={() => void onUndo()}
            style={[styles.undoPill, { borderColor: colors.rule, backgroundColor: colors.paper }]}
          >
            <Icon name="undo" size={13} color={colors.ink} />
            <Text style={[styles.undoText, { color: colors.ink }]}>Undo</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    );
  }

  if (roleScope === 'admin' && !isCe) {
    return <Text style={[styles.cardSub, { color: colors.ink }]}>Administrators can only add questions to Common Entrance papers.</Text>;
  }

  const window = reviewPage(ops, page);
  const showRows = expanded || ops.length <= REVIEW_PAGE_SIZE;
  const { questions: selectedOps, invalid: unresolvedFlaggedIndices, flagged: advisory } =
    reviewSelection(ops, selected);
  const blockedByFlags = unresolvedFlaggedIndices.length > 0;

  const selectedExam = examChoices.find((e) => String(e.id) === targetExamId);
  const creating = targetExamId === '__new__';
  const incompleteTarget = creating && (!newExamName.trim() || !newExamClass.trim());
  const nextReview = unresolvedFlaggedIndices.find(i => i !== editingIdx);
  const targetLabel =
    targetExamId === '__new__'
      ? `+ Create new: ${newExamName}`
      : selectedExam ? [selectedExam.name, selectedExam.class_name, '#' + selectedExam.id,
          Number(selectedExam.id) === patch.target_exam_id ? patch.section_name : null].filter(Boolean).join(' · ')
        : 'Choose an inactive paper';

  const handleApplyPress = async () => {
    if (busy || incompleteTarget || !selectedOps.length || blockedByFlags || selectedOps.length > 100) return;
    if (!creating && !selectedExam) { setShowTargetPicker(true); return; }
    const actionType = isCe ? 'insert_ce_questions' : 'insert_questions_to_exam';
    const cleanQuestions = selectedOps.map((q) => ({
      section: q.section || patch.section_name || 'Section A',
      question: q.question.trim(),
      option1: q.option1.trim(),
      option2: q.option2.trim(),
      option3: q.option3?.trim() ?? '',
      option4: q.option4?.trim() ?? '',
      answer: q.answer.trim().toUpperCase(),
      difficulty: q.difficulty || 'medium',
      explanation: q.explanation || '',
      mandatory: Boolean(q.mandatory),
      ...(q.source_page !== undefined ? { source_page: q.source_page } : {}),
    }));
    const params: Record<string, unknown> = {
      target_exam_kind: isCe ? 'ce_exam' : 'exam',
      questions: cleanQuestions,
      section_name: patch.section_name || 'Section A',
      ...(patch.passage_group ? { passage_group: patch.passage_group } : {}),
    };
    if (targetExamId === '__new__') {
      const cleanName = newExamName.trim();
      const cleanClass = newExamClass.trim();
      if (isCe) {
        params.create_ce_exam = {
          name: cleanName,
          target_class: cleanClass,
          duration: 60,
          section_name: patch.section_name || 'Section A',
        };
      } else {
        params.create_exam = {
          name: cleanName,
          class_name: cleanClass,
          ...(newExamSubject.trim() ? { subject_tag: newExamSubject.trim() } : {}),
          duration: 45,
          section_name: patch.section_name || 'Section A',
        };
      }
    } else {
      const eid = Number(targetExamId);
      params.exam_id = eid;
      params.exam_local_id = eid;
      if (isCe) params.ce_exam_id = eid;
      if (eid === patch.target_exam_id && patch.target_section_id &&
        selectedExam?.sections?.some(s => Number(s.id) === patch.target_section_id)) {
        params.section_id = patch.target_section_id;
      }
    }
    await onApply(params, actionType);
  };


  return (
    <Animated.View
      style={[
        styles.cardShell,
        { backgroundColor: colors.paper, borderColor: colors.rule },
        cardAnimStyle,
      ]}
    >
      <View style={styles.cardTopRow}>
        <View style={styles.badgeRow}>
          <Icon name="book" size={15} color={colors.muted} />
          <Text style={[styles.cardKind, { color: colors.muted }]}>
            {isCe ? 'Entrance questions' : 'Draft questions'}
          </Text>
        </View>
        <Tag label={`${selectedOps.length}/${ops.length} selected`} />
      </View>

      {patch.summary ? (
        <Text style={[styles.cardSub, { color: colors.muted, marginTop: 6 }]}>{patch.summary}</Text>
      ) : null}

      {patch.research ? (
        <Text style={[styles.cardSub, { color: colors.ink, marginTop: 8 }]}>
          Check the sources before approving the suggested answer keys.
        </Text>
      ) : null}
      <View style={{ backgroundColor: colors.wash, padding: 14, borderRadius: 16, marginTop: 12, gap: 8 }}>
        <Text style={[styles.closedText, { color: colors.ink }]}>
          {blockedByFlags ? `${unresolvedFlaggedIndices.length} need corrections` :
            advisory.length ? `${advisory.length} suggested keys to double-check` :
            selectedOps.length ? 'Ready to add' : 'Choose questions below'}
        </Text>
        <Text style={[styles.cardSub, { color: colors.muted }]}>
          {blockedByFlags ? `Q${unresolvedFlaggedIndices[0]+1} · ${questionIssue(ops[unresolvedFlaggedIndices[0]])}` :
            advisory.length ? 'Approve the selected questions together to accept their proposed answers, or inspect a flagged item first.' :
            'Selection covers every page. You can still edit or exclude individual questions.'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <SecondaryButton compact disabled={busy} title={selectedOps.length === ops.length ? 'Clear all' : 'Select all'}
            onPress={() => setSelected(ops.map(() => selectedOps.length !== ops.length))} />
          {blockedByFlags && selectedOps.length > unresolvedFlaggedIndices.length ?
            <SecondaryButton compact disabled={busy} title="Skip incomplete"
              onPress={() => setSelected(prev => prev.map((v,i) => v && !unresolvedFlaggedIndices.includes(i)))} /> : null}
          {advisory.length > 0 && <SecondaryButton compact disabled={busy} title="Check flagged"
            onPress={() => beginReview(advisory[0])} />}
        </View>
      </View>
      <Pressable
        disabled={busy}
        accessibilityRole="button"
        onPress={() => setShowTargetPicker(true)}
        style={[styles.selectTrigger, { backgroundColor: colors.wash, borderColor: colors.rule, marginTop: 10 }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.tinyLabel, { color: colors.muted }]}>Destination paper</Text>
          <Text numberOfLines={1} style={[styles.selectTriggerText, { color: colors.ink }]}>
            {targetLabel}
          </Text>
        </View>
        <Icon name="chevron-right" size={16} color={colors.muted} />
      </Pressable>

      {targetExamId === '__new__' ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <TextInput
            value={newExamName}
            onChangeText={setNewExamName}
            placeholder="New paper title"
            placeholderTextColor={colors.placeholder}
            style={[styles.fieldInput, { color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule }]}
          />
          {availableClasses.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipPickRow}>
                {availableClasses.map((cls) => {
                  const active = newExamClass === cls;
                  return (
                    <Pressable
                      key={cls}
                      onPress={() => setNewExamClass(cls)}
                      style={[
                        styles.chipPick,
                        {
                          backgroundColor: active ? colors.ink : colors.wash,
                          borderColor: active ? colors.ink : colors.rule,
                        },
                      ]}
                    >
                      <Text style={[styles.chipPickText, { color: active ? colors.paper : colors.ink }]}>
                        {cls}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : (
            <TextInput
              value={newExamClass}
              onChangeText={setNewExamClass}
              placeholder="Target class"
              placeholderTextColor={colors.placeholder}
              style={[styles.fieldInput, { color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule }]}
            />
          )}
          {!isCe && availableSubjects.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipPickRow}>
                {availableSubjects.map((subj) => {
                  const active = newExamSubject === subj;
                  return (
                    <Pressable
                      key={subj}
                      onPress={() => setNewExamSubject(subj)}
                      style={[
                        styles.chipPick,
                        {
                          backgroundColor: active ? colors.ink : colors.wash,
                          borderColor: active ? colors.ink : colors.rule,
                        },
                      ]}
                    >
                      <Text style={[styles.chipPickText, { color: active ? colors.paper : colors.ink }]}>
                        {subj}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {incompleteTarget || selectedOps.length > 100 ? (
        <Text style={[styles.cardSub, { color: colors.ink }]}>
          {incompleteTarget ? 'Enter a paper name and class.' : 'Select at most 100 questions per import.'}
        </Text>
      ) : null}
      {!showRows && <SecondaryButton title={`Preview ${ops.length} questions`} compact onPress={() => setExpanded(true)} />}
      {showRows && window.pages > 1 && (
        <View style={{ flexDirection:'row', gap:8, alignItems:'center', justifyContent:'space-between' }}>
          <SecondaryButton title="Previous" compact disabled={window.current === 0} onPress={() => setPage(window.current - 1)}/>
          <Text accessibilityLiveRegion="polite" style={[styles.cardSub,{color:colors.ink}]}>{window.start + 1} to {window.start + window.items.length} of {ops.length}</Text>
          <SecondaryButton title="Next" compact disabled={window.current + 1 >= window.pages} onPress={() => setPage(window.current + 1)}/>
        </View>
      )}
      {/* Preserve all choices and original indexes; render only a small preview window. */}
      <View style={styles.qList}>
        {showRows && window.items.map((op, localIndex) => {
          const idx = window.start + localIndex;
          const isChecked = selected[idx];
          const needsCheck = needsReview(op);
          return (
            <View key={idx}>
              <View
                style={[
                  styles.qItem,
                  {
                    borderColor: needsCheck && isChecked ? colors.ink : isChecked ? colors.ink : colors.rule,
                    backgroundColor: isChecked ? colors.paper : colors.wash,
                    opacity: isChecked ? 1 : 0.68,
                  },
                ]}
              >
                <View style={styles.qHead}>
                  <Pressable
                    onPress={() =>
                      setSelected((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    accessibilityRole="checkbox"
                    disabled={busy}
                    hitSlop={8}
                    accessibilityLabel={'Include question ' + (idx + 1)}
                    accessibilityState={{ checked: isChecked }}
                    style={({ pressed }) => [
                      styles.checkBox,
                      {
                        borderColor: colors.ink,
                        backgroundColor: isChecked ? colors.ink : 'transparent',
                        transform: [{ scale: pressed ? 0.9 : 1 }],
                      },
                    ]}
                  >
                    {isChecked ? <Icon name="check" size={12} color={colors.paper} /> : null}
                  </Pressable>
                  <Text style={[styles.qMeta, { color: colors.muted, flex: 1 }]}>
                    Q{idx + 1} · {needsCheck && op.answer ? 'Suggested ' + op.answer : op.answer ? `Answer ${op.answer.toUpperCase()}` : 'Answer missing'}
                    {op.source_page !== undefined ? ` · Page ${op.source_page}` : ''}
                    {op.difficulty ? ` · ${op.difficulty}` : ''}
                  </Text>
                  {needsCheck ? <Tag label="Needs check" inverted={isChecked} /> : null}
                  <Pressable
                    onPress={() => beginReview(idx)}
                    accessibilityRole="button"
                    accessibilityLabel={`Review question ${idx + 1}`}
                    hitSlop={8}
                  >
                    <Icon name="edit" size={14} color={colors.ink} />
                  </Pressable>
                </View>
                {needsCheck && (op.flag_reason || op.verification?.note) ? (
                  <Text style={[styles.tinyLabel, { color: colors.ink, marginBottom: 4 }]}>
                    {op.flag_reason || op.verification?.note}
                  </Text>
                ) : null}
                <Pressable onPress={() => beginReview(idx)}>
                  <InlineMathText
                    numberOfLines={3} text={op.question}
                    style={[styles.qStem, { color: colors.ink }]}
                  />
                  <View style={styles.qOpts}>
                    {(['A', 'B', 'C', 'D'] as const).map((letter, oi) => {
                      const val = [op.option1, op.option2, op.option3, op.option4][oi];
                      if (!val) return null;
                      const isAns = String(op.answer || '').toUpperCase() === letter;
                      return (
                        <View key={letter} style={styles.qOptRow}>
                          <Text
                            style={[
                              styles.qOptLetter,
                              { color: isAns ? colors.ink : colors.muted, fontFamily: isAns ? fonts.bold : fonts.monoRegular },
                            ]}
                          >
                            {letter}.
                          </Text>
                          <View style={{ flex: 1 }}>
                            <InlineMathText
                              numberOfLines={2} text={val}
                              style={[
                                styles.qOptText,
                                { color: isAns ? colors.ink : colors.muted, fontFamily: isAns ? fonts.semibold : fonts.medium },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.actionsRow}>
        <SecondaryButton title="Discard" compact disabled={busy} onPress={onDiscard} style={{ flex: 0.4 }} />
        <PrimaryButton
          title={
            busy
              ? creating ? 'Creating...' : 'Adding...'
              : blockedByFlags
              ? 'Review Q' + (unresolvedFlaggedIndices[0] + 1)
              : !selectedExam && !creating ? 'Choose paper'
              : creating
              ? `Create & add ${selectedOps.length}`
              : `Approve & add ${selectedOps.length}`
          }
          icon={blockedByFlags ? 'alert' : 'plus'}
          variant="compact"
          loading={busy}
          disabled={busy || selectedOps.length === 0 || (!blockedByFlags && (incompleteTarget || selectedOps.length > 100))}
          onPress={() => {
            if (blockedByFlags) {
              beginReview(unresolvedFlaggedIndices[0]);
              return;
            }
            void handleApplyPress();
          }}
          style={{ flex: 1 }}
        />
      </View>

      {/* Destination exam picker modal */}
      <Modal
        visible={showTargetPicker}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setShowTargetPicker(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowTargetPicker(false)}>
          <View style={[styles.pickerSheet, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
            <Text style={[styles.formTitle, { color: colors.ink, marginBottom: 10 }]}>
              Choose destination paper
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              <Pressable
                onPress={() => {
                  setTargetExamId('__new__');
                  setShowTargetPicker(false);
                }}
                style={[styles.pickerOption, { borderBottomColor: colors.rule }]}
              >
                <Text style={[styles.pickerOptText, { color: colors.ink, fontFamily: fonts.bold }]}>
                  + Create new paper
                </Text>
                {targetExamId === '__new__' ? <Icon name="check" size={16} color={colors.ink} /> : null}
              </Pressable>
              {examChoices.map((ex) => {
                const active = String(ex.id) === targetExamId;
                return (
                  <Pressable
                    key={ex.id}
                    onPress={() => {
                      setTargetExamId(String(ex.id));
                      setShowTargetPicker(false);
                    }}
                    style={[
                      styles.pickerOption,
                      { borderBottomColor: colors.rule, backgroundColor: active ? colors.wash : 'transparent' },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.pickerOptText, { color: colors.ink }]}>{ex.name}</Text>
                      <Text style={[styles.tinyLabel, { color: colors.muted }]}>
                        {ex.class_name || ex.target_class || 'School'}
                      </Text>
                    </View>
                    {active ? <Icon name="check" size={16} color={colors.ink} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Per-question OCR & draft inspection modal */}
      <Modal
        visible={editingIdx !== null && Boolean(editingOp)}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setEditor(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setEditor(null)}>
          <Pressable
            onPress={() => {}}
            style={[styles.pickerSheet, { backgroundColor: colors.paper, borderColor: colors.rule }]}
          >
            {editingOp && editingIdx !== null ? (
              <ScrollView key={editingIdx} keyboardShouldPersistTaps="handled" style={{ maxHeight: 500 }}>
                <View style={[styles.cardTopRow, { marginBottom: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.formTitle, { color: colors.ink }]}>
                      Review question {editingIdx + 1}
                    </Text>
                    {editingOp.source_page !== undefined ? (
                      <Text style={[styles.tinyLabel, { color: colors.muted }]}>
                        Extracted from page {editingOp.source_page}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() =>
                      setSelected((prev) => prev.map((v, i) => (i === editingIdx ? !v : v)))
                    }
                    style={[
                      styles.chipPick,
                      {
                        backgroundColor: selected[editingIdx] ? colors.ink : colors.wash,
                        borderColor: selected[editingIdx] ? colors.ink : colors.rule,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipPickText,
                        { color: selected[editingIdx] ? colors.paper : colors.ink },
                      ]}
                    >
                      {selected[editingIdx] ? 'Included' : 'Excluded'}
                    </Text>
                  </Pressable>
                </View>

                {needsReview(editingOp) ? (
                  <View
                    style={[
                      styles.closedCard,
                      { backgroundColor: colors.wash, borderColor: colors.ink, marginBottom: 10 },
                    ]}
                  >
                    <Icon name="alert" size={14} color={colors.ink} />
                    <Text style={[styles.tinyLabel, { color: colors.ink, flex: 1 }]}>
                      {ops[editingIdx].answer ? 'Suggested ' + ops[editingIdx].answer + '. ' : ''}
                      {editingOp.flag_reason || 'Check the prompt and choices, then pick the answer.'}
                    </Text>
                  </View>
                ) : null}

                <View style={{ gap: 8 }}>
                  <Text style={[styles.fieldLabel, { color: colors.muted }]}>Question stem</Text>
                  <TextInput
                    multiline
                    value={editingOp.question}
                    onChangeText={(txt) =>
                      setEditor({ index: editingIdx, draft: { ...editingOp, question: txt, answer: '' } })
                    }
                    placeholder="Question text"
                    placeholderTextColor={colors.placeholder}
                    style={[styles.fieldInput, { minHeight: 72, color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule }]}
                  />
                  {(['option1', 'option2', 'option3', 'option4'] as const).map((key, oi) => (
                    <View key={key} style={{ gap: 4 }}>
                      <Text style={[styles.fieldLabel, { color: colors.muted }]}>
                        Option {['A', 'B', 'C', 'D'][oi]}
                      </Text>
                      <TextInput
                        value={editingOp[key] ?? ''}
                        onChangeText={(txt) =>
                          setEditor({ index: editingIdx, draft: { ...editingOp, [key]: txt, answer: '' } })
                        }
                        placeholder={`Option ${['A', 'B', 'C', 'D'][oi]}`}
                        placeholderTextColor={colors.placeholder}
                        style={[styles.fieldInput, { color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule }]}
                      />
                    </View>
                  ))}
                  <Text style={[styles.fieldLabel, { color: colors.muted, marginTop: 4 }]}>Correct answer</Text>
                  <View style={styles.chipPickRow}>
                    {(['A', 'B', 'C', 'D'] as const).map((ltr, i) => {
                      const active = editingOp.answer === ltr;
                      const option = [editingOp.option1, editingOp.option2, editingOp.option3, editingOp.option4][i];
                      if (!option?.trim()) return null;
                      return (
                        <Pressable
                          key={ltr}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          onPress={() => setEditor({ index: editingIdx, draft: { ...editingOp, answer: ltr } })}
                          style={[
                            styles.chipPick,
                            {
                              backgroundColor: active ? colors.ink : colors.wash,
                              borderColor: active ? colors.ink : colors.rule,
                            },
                          ]}
                        >
                          <Text style={[styles.chipPickText, { color: active ? colors.paper : colors.ink }]}>
                            Answer {ltr}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {editIssue ? <Text accessibilityLiveRegion="polite" style={[styles.cardSub, { color: colors.ink }]}>{editIssue}</Text> : null}
                  <View style={styles.actionsRow}>
                    <SecondaryButton
                      title={selected[editingIdx] ? 'Exclude' : 'Include'}
                      compact
                      onPress={() => {
                        setSelected((prev) => prev.map((v, i) => (i === editingIdx ? !v : v)));
                        setEditor(null);
                      }}
                      style={{ flex: 0.45 }}
                    />
                    <PrimaryButton
                      title={nextReview !== undefined ? 'Check & next' : 'Mark checked'}
                      icon="check"
                      variant="compact"
                      disabled={Boolean(editIssue)}
                      onPress={() => {
                        if (editIssue) return;
                        setOps(prev => prev.map((op, index) => index === editingIdx
                          ? { ...editingOp, flagged: false, flag_reason: undefined, verification: { ok: true, status: 'staff_checked' } }
                          : op));
                        if (nextReview === undefined) setEditor(null);
                        else beginReview(nextReview);
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </Animated.View>
  );
};

/* ============================================================================
 * 5. VisualBlocksView (kpi_strip, bar_chart, readiness_ring, diagram_preview, web_sources)
 * ==========================================================================*/
export const VisualBlocksView: React.FC<{ blocks: CopilotVisualBlock[] }> = ({ blocks }) => {
  const { colors } = useTheme();
  if (!blocks || !blocks.length) return null;

  return (
    <View style={{ gap: 10, marginTop: 4 }}>
      {blocks.slice(0, 4).map((b, idx) => {
        if (b.type === 'kpi_strip' && Array.isArray(b.items) && b.items.length > 0) {
          return (
            <View key={idx} style={[styles.visualBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
              {b.title ? <Text style={[styles.visualTitle, { color: colors.muted }]}>{b.title}</Text> : null}
              <View style={styles.kpiGrid}>
                {b.items.slice(0, 6).map((item, ii) => (
                  <View
                    key={ii}
                    style={[styles.kpiTile, { backgroundColor: colors.paper, borderColor: colors.rule }]}
                  >
                    <Text numberOfLines={1} style={[styles.kpiVal, { color: colors.ink }]}>
                      {String(item.value ?? '')}
                    </Text>
                    <Text numberOfLines={1} style={[styles.kpiLbl, { color: colors.muted }]}>
                      {String(item.label ?? '')}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          );
        }

        if (b.type === 'bar_chart' && Array.isArray(b.rows) && b.rows.length > 0) {
          const maxVal = Math.max(1, ...b.rows.map((r) => Number(r.max ?? r.value ?? 0)));
          return (
            <View key={idx} style={[styles.visualBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
              {b.title ? <Text style={[styles.visualTitle, { color: colors.muted }]}>{b.title}</Text> : null}
              <View style={{ gap: 9 }}>
                {b.rows.slice(0, 8).map((r, ri) => {
                  const pct = Math.max(3, Math.min(100, Math.round((Number(r.value) / maxVal) * 100)));
                  return (
                    <View key={ri} style={{ gap: 4 }}>
                      <View style={styles.barRowHead}>
                        <Text numberOfLines={1} style={[styles.barLabel, { color: colors.ink }]}>
                          {r.label}
                        </Text>
                        <Text style={[styles.barVal, { color: colors.muted }]}>
                          {r.value}
                          {b.unit || ''}
                        </Text>
                      </View>
                      <View style={[styles.barTrack, { backgroundColor: colors.paper }]}>
                        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: colors.ink }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        }

        if (b.type === 'readiness_ring') {
          const score = Math.max(0, Math.min(100, Math.round(Number(b.score ?? 0))));
          const size = 76;
          const r = 30;
          const circ = 2 * Math.PI * r;
          const dashOffset = circ * (1 - score / 100);
          return (
            <View key={idx} style={[styles.visualBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
              {b.title ? <Text style={[styles.visualTitle, { color: colors.muted }]}>{b.title}</Text> : null}
              <View style={styles.ringRow}>
                <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={size} height={size}>
                    <Circle
                      cx={size / 2}
                      cy={size / 2}
                      r={r}
                      stroke={colors.rule}
                      strokeWidth={6}
                      fill="none"
                    />
                    <Circle
                      cx={size / 2}
                      cy={size / 2}
                      r={r}
                      stroke={colors.ink}
                      strokeWidth={6}
                      strokeLinecap="round"
                      strokeDasharray={`${circ} ${circ}`}
                      strokeDashoffset={dashOffset}
                      rotation={-90}
                      origin={`${size / 2}, ${size / 2}`}
                      fill="none"
                    />
                  </Svg>
                  <Text style={[styles.ringVal, { color: colors.ink }]}>{score}%</Text>
                </View>
                <View style={{ flex: 1, gap: 5 }}>
                  {(b.checks ?? []).slice(0, 5).map((c, ci) => (
                    <View key={ci} style={styles.checkRow}>
                      <Icon name={c.ok ? 'check' : 'alert-triangle'} size={13} color={c.ok ? colors.ink : colors.muted} />
                      <Text style={[styles.checkText, { color: colors.ink }]}>{c.label}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          );
        }

        if (b.type === 'diagram_preview' && b.svg) {
          return (
            <View key={idx} style={[styles.visualBox, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
              {b.title ? <Text style={[styles.visualTitle, { color: colors.muted }]}>{b.title}</Text> : null}
              <View style={styles.svgWrap}>
                <SvgXml xml={b.svg} width="100%" height={180} />
              </View>
              {b.caption ? <Text style={[styles.tinyLabel, { color: colors.muted }]}>{b.caption}</Text> : null}
            </View>
          );
        }

        if (b.type === 'web_sources' && Array.isArray(b.items) && b.items.length > 0) {
          return (
            <View key={idx} style={[styles.visualBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
              <Text style={[styles.visualTitle, { color: colors.muted }]}>
                {b.title || 'Web sources'}
              </Text>
              <View style={{ gap: 7 }}>
                {b.items.slice(0, 5).map((src, si) => (
                  <Pressable
                    key={si}
                    onPress={() => {
                      if (src.url) Linking.openURL(src.url).catch(() => {});
                    }}
                    style={[styles.sourceItem, { backgroundColor: colors.paper, borderColor: colors.rule }]}
                  >
                    <Text numberOfLines={1} style={[styles.sourceTitle, { color: colors.ink }]}>
                      {src.title || src.domain || src.url}
                    </Text>
                    {src.domain ? (
                      <Text numberOfLines={1} style={[styles.tinyLabel, { color: colors.muted }]}>
                        {src.domain}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </View>
          );
        }

        return null;
      })}
    </View>
  );
};

/* ============================================================================
 * 6. PrintableCardView (Export / Print PDF via expo-print)
 * ==========================================================================*/
export const PrintableCardView: React.FC<{
  card: CopilotPrintableCard;
  onNotify: (msg: string) => void;
}> = ({ card, onNotify }) => {
  const { colors } = useTheme();
  const [printing, setPrinting] = useState(false);

  const title = card.title || card.exam_name || 'Printable report';
  const meta = [
    card.school_name,
    card.class_name,
    card.subject,
    card.total_questions ? `${card.total_questions} questions` : null,
    Array.isArray(card.rows) && card.rows.length ? `${card.rows.length} rows` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const handlePrint = async (includeAnswers: boolean) => {
    setPrinting(true);
    try {
      const html = buildPrintableHtml(card, includeAnswers);
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title });
        } else {
          await Print.printAsync({ html });
        }
      }
      onNotify('PDF ready');
    } catch {
      onNotify('Could not export PDF right now.');
    } finally {
      setPrinting(false);
    }
  };

  const hasQuestions = Array.isArray(card.sections) && card.sections.some((s) => Array.isArray(s.questions));

  return (
    <View style={[styles.cardShell, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <View style={styles.cardTopRow}>
        <View style={styles.badgeRow}>
          <Icon name="doc" size={15} color={colors.muted} />
          <Text style={[styles.cardKind, { color: colors.muted }]}>Printable PDF</Text>
        </View>
        <Tag label="A4 ready" />
      </View>
      <Text style={[styles.formTitle, { color: colors.ink, marginTop: 8 }]}>{title}</Text>
      {meta ? <Text style={[styles.cardSub, { color: colors.muted }]}>{meta}</Text> : null}
      <View style={styles.actionsRow}>
        <PrimaryButton
          title={printing ? 'Preparing...' : 'Export PDF'}
          icon="doc"
          variant="compact"
          loading={printing}
          onPress={() => handlePrint(Boolean(card.include_answers_default))}
          style={{ flex: 1 }}
        />
        {hasQuestions ? (
          <SecondaryButton
            title="With key"
            compact
            onPress={() => handlePrint(true)}
            style={{ flex: 0.6 }}
          />
        ) : null}
      </View>
    </View>
  );
};

/* ============================================================================
 * 7. MemoryEventsStrip & FollowupControls (.followPrompt & .paths)
 * ==========================================================================*/
export const MemoryEventsStrip: React.FC<{ events: CopilotMemoryEvent[] }> = ({ events }) => {
  const { colors } = useTheme();
  if (!events || !events.length) return null;
  return (
    <View style={styles.memoryRow}>
      {events.slice(0, 3).map((ev, i) => (
        <View
          key={i}
          style={[styles.memoryPill, { backgroundColor: colors.wash, borderColor: colors.rule }]}
        >
          <Icon name="star" size={12} color={colors.ink} />
          <Text numberOfLines={1} style={[styles.memoryText, { color: colors.ink }]}>
            {ev.label || ev.content || 'Memory updated'}
          </Text>
        </View>
      ))}
    </View>
  );
};

/** Exact return-arrow icon used on portal.cognitara.net Mode A cards & Mode B Yes pill */
export const ReturnArrowIcon: React.FC<{ size?: number; color: string }> = ({ size = 14, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline
      points="15 10 20 15 15 20"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M4 4v7a4 4 0 0 0 4 4h12"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ThumbUpIcon: React.FC<{ size?: number; color: string; filled?: boolean }> = ({
  size = 16,
  color,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'}>
    <Path
      d="M7 10v12M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ThumbDownIcon: React.FC<{ size?: number; color: string; filled?: boolean }> = ({
  size = 16,
  color,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'}>
    <Path
      d="M17 14V2M9 18.12L10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const DISLIKE_REASONS = [
  'Wrong or inaccurate',
  "Didn't follow instructions",
  'Forgot earlier chat',
  'Wrong exam or action',
  'Incomplete or cut off',
  'Formatting / math issue',
];

/** Exact portal.cognitara.net inline "What went wrong?" dislike feedback card */
export const CopilotFeedbackCard: React.FC<{
  busy?: boolean;
  onSubmit: (reasons: string[], comment: string) => void;
  onSkip: () => void;
}> = ({ busy = false, onSubmit, onSkip }) => {
  const { colors } = useTheme();
  const [selected, setSelected] = useState<string[]>([]);
  const [comment, setComment] = useState('');

  const toggleReason = (reason: string) => {
    setSelected((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]
    );
  };

  return (
    <View style={{gap:15}}>
      <Text style={{fontFamily:fonts.regular,color:colors.muted,lineHeight:21}}>Choose any that apply. Your request and response will be shared with Developer HQ.</Text>
      <View style={{gap:4}}>
        {DISLIKE_REASONS.map((reason) => {
          const active = selected.includes(reason);
          return (
            <Pressable
              key={reason}
              onPress={() => toggleReason(reason)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.dislikeChip,
                {
                  flexDirection:'row',alignItems:'center',gap:12,borderRadius:13,paddingVertical:10,
                  backgroundColor: active ? colors.wash : colors.paper,
                  borderColor: active ? colors.rule : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.dislikeChipText,{flex:1,fontSize:14,color:colors.ink},
                ]}
              >
                {reason}
              </Text>
              <View style={{borderWidth:1,borderColor:active?colors.ink:colors.rule,width:21,height:21,borderRadius:7,alignItems:'center',justifyContent:'center',backgroundColor:active?colors.ink:colors.paper}}>
                {active && <Icon name="check" size={14} color={colors.paper}/>}
              </View>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={comment}
        onChangeText={setComment}
        maxLength={600} placeholder="What did you expect? (optional)"
        placeholderTextColor={colors.placeholder}
        multiline
        style={[
          styles.dislikeInput,
          { color: colors.ink, backgroundColor: colors.wash, borderColor: colors.rule },
        ]}
      />

      <View style={styles.dislikeFoot}>

        <View style={styles.dislikeFootBtns}>
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            style={[styles.dislikeSkipBtn, { borderColor: colors.rule, backgroundColor: colors.paper }]}
          >
            <Text style={[styles.dislikeBtnText, { color: colors.ink }]}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={() => onSubmit(selected.map(r=>['wrong_answer','ignored_instructions','forgot_context','tool_action_issue','incomplete','formatting_math'][DISLIKE_REASONS.indexOf(r)]), comment.trim())}
            accessibilityRole="button"
            style={[
              styles.dislikeSendBtn,
              { backgroundColor: colors.ink, opacity: busy ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.dislikeBtnText, { color: colors.paper }]}>
              {busy ? 'Sending...' : 'Send feedback'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const AnimatedFollowupItem: React.FC<{
  delay?: number;
  style?: any;
  children: React.ReactNode;
}> = ({ delay = 0, style, children }) => {
  const { reduceMotion } = useTheme();
  const prog = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withDelay(delay, withTiming(1, { duration: 240, easing: EASE_CSS }));
  }, [delay, reduceMotion, prog]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: prog.value,
    transform: [
      { translateY: (1 - prog.value) * 10 },
      { scale: 0.97 + prog.value * 0.03 },
    ],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
};

/** Full-sentence next requests and explicit yes/no choices. */
export const FollowupControls: React.FC<{
  mode?: 'yes_no' | 'cards' | 'none';
  closingQuestion?: string;
  followups?: CopilotFollowupItem[];
  postFollowups?: CopilotFollowupItem[];
  choiceResolved?: 'yes' | 'no' | null;
  disabled?: boolean;
  onPickPrompt: (prompt: string) => void;
  onDismissYesNo: () => void;
}> = ({
  mode,
  closingQuestion,
  followups,
  postFollowups,
  choiceResolved = null,
  disabled = false,
  onPickPrompt,
  onDismissYesNo,
}) => {
  const { colors } = useTheme();

  const pills = postFollowups && postFollowups.length > 0 ? postFollowups : followups ?? [];

  // Mode B (yes_no): plain 14.5/22 closing question + right-aligned [↳ Yes] [↳ No] pill pair
  if (mode === 'yes_no' && (closingQuestion || pills.length > 0)) {
    const first = pills[0];
    const yesPrompt = first?.prompt || closingQuestion || 'Yes, proceed';
    const rawLabel = (first?.label || 'Yes').trim();
    const yesLabel = rawLabel.length <= 18 ? rawLabel : 'Yes';
    const retired = Boolean(choiceResolved) || disabled;

    return (
      <View style={styles.portalYesNoWrap}>
        {closingQuestion ? (
          <AnimatedFollowupItem delay={retired ? 0 : 20}>
            <Text style={[styles.portalClosingQ, { color: colors.ink }]}>{closingQuestion}</Text>
          </AnimatedFollowupItem>
        ) : null}
        {!retired ? (
          <AnimatedFollowupItem delay={95} style={styles.portalYesNoChoices}>
            <Pressable
              onPress={() => onPickPrompt(yesPrompt)}
              accessibilityRole="button"
              accessibilityLabel={yesLabel}
              style={({ pressed }) => [
                styles.portalYesPill,
                {
                  backgroundColor: pressed ? colors.shade : colors.wash,
                  borderColor: pressed ? colors.ink : colors.rule,
                  transform: [{ scale: pressed ? 0.975 : 1 }],
                },
              ]}
            >
              <ReturnArrowIcon size={14} color={colors.muted} />
              <Text style={[styles.portalYesPillText, { color: colors.ink }]}>{yesLabel}</Text>
            </Pressable>
            <Pressable
              onPress={onDismissYesNo}
              accessibilityRole="button"
              accessibilityLabel="No"
              style={({ pressed }) => [
                styles.portalYesPill,
                {
                  backgroundColor: pressed ? colors.shade : colors.wash,
                  borderColor: pressed ? colors.ink : colors.rule,
                  transform: [{ scale: pressed ? 0.975 : 1 }],
                },
              ]}
            >
              <ReturnArrowIcon size={14} color={colors.muted} />
              <Text style={[styles.portalYesPillText, { color: colors.ink }]}>No</Text>
            </Pressable>
          </AnimatedFollowupItem>
        ) : null}
      </View>
    );
  }

  if (pills.length === 0 || (mode === 'none' && !postFollowups?.length) || disabled) return null;

  return (
    <View style={styles.portalExploreWrap}>
      <Text accessibilityRole="header" style={[styles.portalExploreLabel, {color:colors.muted}]}>Ask next</Text>
      {pills.slice(0,2).map((item,idx) => (
        <AnimatedFollowupItem key={item.prompt} delay={30 + 55 * idx}>
          <Pressable
            onPress={() => onPickPrompt(item.prompt)}
            accessibilityRole="button"
            accessibilityLabel={item.prompt}
            accessibilityHint="Send this follow-up to Copilot"
            style={({pressed}) => [styles.portalExploreCard, {
              backgroundColor:pressed ? colors.shade : colors.wash,
            }]}>
            <ReturnArrowIcon size={16} color={colors.muted}/>
            <Text style={[styles.portalExploreCardText,{color:colors.ink}]}>{item.prompt}</Text>
          </Pressable>
        </AnimatedFollowupItem>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  cardShell: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    marginVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  closedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginVertical: 4,
  },
  closedText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  undoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  undoText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardKind: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  formTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.4,
    marginTop: 8,
  },
  proposalTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.65,
    marginTop: 12,
  },
  cardSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18.5,
    marginTop: 3,
  },
  fieldsWrap: {
    gap: 11,
    marginTop: 14,
  },
  fieldGroup: {
    gap: 5,
  },
  fieldLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  fieldInput: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  chipPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chipPick: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipPickText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  selectTrigger: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectTriggerText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  tinyLabel: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
  },
  errText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    marginTop: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  detailsList: {
    gap: 6,
    marginTop: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  tinyDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 7,
  },
  detailText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
  },
  stepList: {
    marginTop: 14,
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  stepLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  stepSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  planWorkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  planWorkLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  qList: {
    gap: 9,
    marginTop: 12,
  },
  qItem: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 6,
  },
  qHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qMeta: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
  },
  qStem: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  qOpts: {
    gap: 3,
    paddingLeft: 4,
  },
  qOptRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  qOptLetter: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  qOptText: {
    fontSize: 13,
    lineHeight: 18,
  },
  visualBox: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    gap: 10,
  },
  visualTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiTile: {
    minWidth: '46%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  kpiVal: {
    fontFamily: fonts.bold,
    fontSize: 18,
    letterSpacing: -0.4,
  },
  kpiLbl: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  barRowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  barLabel: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  barVal: {
    fontFamily: fonts.monoMedium,
    fontSize: 12.5,
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  ringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  ringVal: {
    position: 'absolute',
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.4,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  checkText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 17,
  },
  svgWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  sourceItem: {
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 2,
  },
  sourceTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  memoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  memoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  memoryText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  portalExploreWrap: {gap:8, marginTop:2},
  portalExploreLabel: {fontFamily:fonts.semibold, fontSize:13, letterSpacing:-.1},
  portalExploreCard: {
    minHeight:48, borderRadius:17, paddingHorizontal:14, paddingVertical:12,
    alignItems:'center', flexDirection:'row', gap:12,
  },
  portalExploreCardText: {flex:1, fontFamily:fonts.medium, fontSize:14, lineHeight:21},
  portalYesNoWrap: {
    marginTop: 6,
    gap: 10,
  },
  portalClosingQ: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    lineHeight: 22,
  },
  portalYesNoChoices: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
  },
  portalYesPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 8,
  },
  portalYesPillText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    letterSpacing: -0.15,
  },
  receiptBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 15,
    marginVertical: 6,
    gap: 8,
  },
  receiptHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  receiptStatus: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  receiptOpId: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  receiptSummary: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
  receiptCountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  receiptSubNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
  },
  receiptActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  receiptPrimaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 40,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  receiptPrimaryPillText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  dislikeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    marginTop: 6,
    gap: 10,
  },
  dislikeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dislikeTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  dislikeChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  dislikeChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  dislikeChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  dislikeInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 54,
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  dislikeFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dislikeFootHint: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    flexShrink: 1,
  },
  dislikeFootBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dislikeSkipBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  dislikeSendBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  dislikeBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'center',
    padding: 20,
  },
  pickerSheet: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
  },
  pickerOptText: {
    fontFamily: fonts.medium,
    fontSize: 15,
  },
});
