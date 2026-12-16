import fs from 'fs';
import path from 'path';
import {
  buildV12PointField,
  createShuffledV12Bag,
  normalizeV12ParticleKey,
  V12_ART_NAMES,
  V12_PARTICLE_SEED,
  V12_WORK_GLYPHS,
} from '../src/components/art/particleMath';
import {
  createNdjsonStreamState,
  detectAccidentalCredentialClient,
  feedNdjsonChunk,
  interpretExecuteResponse,
  normalizeQuestionPatch,
} from '../src/api/copilot';
import {
  getCopilotGreeting,
  getV12HeadlinePair,
  isCopilotSendBlocked,
  useCopilotStore,
  V12_HEADLINE_PAIRS,
} from '../src/stores/copilotStore';
import type { CopilotUploadAttachment } from '../src/api/types';

describe('Copilot V12 / V12.1 Mobile Engine, Protocol & Security', () => {
  test('Particle engine uses seed 714, starts robot-first, and builds finite geometry for all 13 idle forms and 15 work glyphs', () => {
    expect(V12_PARTICLE_SEED).toBe(714);
    expect(V12_ART_NAMES).toHaveLength(13);
    expect(V12_ART_NAMES[0]).toBe('robot');
    expect(V12_WORK_GLYPHS).toHaveLength(15);

    const n = 220;
    const allKeys = Array.from(new Set([...V12_ART_NAMES, ...V12_WORK_GLYPHS]));
    for (const key of allKeys) {
      const a = buildV12PointField(key, n);
      const b = buildV12PointField(key, n);
      expect(a.length).toBe(n * 6);
      // Seed 714 determinism: identical arrays across invocations
      expect(a[0]).toBe(b[0]);
      expect(a[11]).toBe(b[11]);
      expect(a[a.length - 1]).toBe(b[b.length - 1]);
      let finiteNonZero = 0;
      for (let i = 0; i < a.length; i++) {
        expect(Number.isFinite(a[i])).toBe(true);
        if (Math.abs(a[i]) > 0.0001) finiteNonZero++;
      }
      expect(finiteNonZero).toBeGreaterThan(n);
    }

    // Legacy alias normalization works seamlessly
    expect(normalizeV12ParticleKey('lens')).toBe('search');
    expect(normalizeV12ParticleKey('tick')).toBe('verify');
    expect(normalizeV12ParticleKey('chart')).toBe('analyse');
  });

  test('Shuffled bag visits all remaining 12 shapes without repeating the current shape, and newChat advances +5 mod 13', () => {
    const bag = createShuffledV12Bag('robot', 714);
    expect(bag).toHaveLength(12);
    expect(bag).not.toContain('robot');
    expect(new Set(bag).size).toBe(12);

    useCopilotStore.getState().resetAccountSession();
    expect(useCopilotStore.getState().welcomeShapeIndex).toBe(0);
    expect(V12_ART_NAMES[useCopilotStore.getState().welcomeShapeIndex]).toBe('robot');

    useCopilotStore.getState().startNewChat();
    expect(useCopilotStore.getState().welcomeShapeIndex).toBe(5);
    useCopilotStore.getState().startNewChat();
    expect(useCopilotStore.getState().welcomeShapeIndex).toBe(10);
    useCopilotStore.getState().startNewChat();
    expect(useCopilotStore.getState().welcomeShapeIndex).toBe(2);
  });

  test('Strict NDJSON chunk parser handles split lines, trailing line flush, duplicate seq drop, and stale run_id rejection', () => {
    const state = createNdjsonStreamState();
    const seenStatuses: Array<{ label: string; glyph?: string; seq?: number }> = [];

    // Chunk 1: valid run-1 seq 1, plus half of seq 2
    const chunk1 =
      JSON.stringify({ run_id: 'run-1', turn_id: 't-1', seq: 1, type: 'status', phase: 'searching', glyph: 'search', label: 'Searching sources...' }) +
      '\n' +
      '{"run_id":"run-1","turn_id":"t-1","seq":2,"type":"status","glyph":"write';

    feedNdjsonChunk(state, chunk1, false, (label, meta) => {
      seenStatuses.push({ label, glyph: meta?.glyph, seq: meta?.seq });
    });
    expect(seenStatuses).toHaveLength(1);
    expect(seenStatuses[0].glyph).toBe('search');

    // Chunk 2: completes seq 2, duplicates seq 2 (must drop), injects stale run-old (must drop), and sends done without trailing newline
    const chunk2 =
      '","label":"Drafting answer..."}\n' +
      JSON.stringify({ run_id: 'run-1', turn_id: 't-1', seq: 2, type: 'status', glyph: 'robot', label: 'Duplicate seq 2' }) +
      '\n' +
      JSON.stringify({ run_id: 'run-old', turn_id: 't-0', seq: 99, type: 'status', glyph: 'robot', label: 'Stale run' }) +
      '\n' +
      JSON.stringify({ run_id: 'run-1', turn_id: 't-1', seq: 3, type: 'done', payload: { reply_markdown: 'Verified answer.' } });

    feedNdjsonChunk(state, chunk2, true, (label, meta) => {
      seenStatuses.push({ label, glyph: meta?.glyph, seq: meta?.seq });
    });

    expect(seenStatuses).toHaveLength(2);
    expect(seenStatuses[1].label).toBe('Drafting answer...');
    expect(state.donePayload?.reply_markdown).toBe('Verified answer.');
  });

  test('interpretExecuteResponse never infers success on missing ok and suppresses handover on pending_approval', () => {
    const missingOk = interpretExecuteResponse({ message: '200 response with no ok field' }, 'op-missing');
    expect(missingOk.ok).toBe(false);
    expect(missingOk.status).toBe('unknown');
    expect(missingOk.receipt?.status).toBe('unknown');

    const pending = interpretExecuteResponse(
      {
        ok: true,
        status: 'pending_approval',
        message: 'Queued for School Administrator approval.',
        receipt: {
          operation_id: 'op-pend',
          status: 'pending_approval',
          public_summary: 'Queued for approval.',
          handover_available: true,
          handover_id: 'should-be-blocked',
        },
      },
      'op-pend'
    );
    expect(pending.status).toBe('pending_approval');
    expect(pending.receipt?.handover_available).toBe(false);
    expect(pending.receipt?.handover_id).toBeUndefined();

    const conflict = interpretExecuteResponse(
      {
        ok: false,
        status: 'conflict',
        message: 'Duplicate idempotency key with different payload.',
      },
      'op-conf'
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.status).toBe('conflict');
  });

  test('isCopilotSendBlocked strictly enforces ready-only attachment gate', () => {
    const readyAtt: CopilotUploadAttachment = {
      local_id: 'l1',
      upload_id: 'u1',
      name: 'sheet.png',
      mime_type: 'image/png',
      kind: 'image',
      state: 'ready',
      progress: 100,
    };
    const uploadingAtt: CopilotUploadAttachment = {
      ...readyAtt,
      local_id: 'l2',
      state: 'uploading',
      progress: 40,
    };
    const checkingAtt: CopilotUploadAttachment = {
      ...readyAtt,
      local_id: 'l3',
      state: 'checking',
      progress: 100,
    };
    const failedAtt: CopilotUploadAttachment = {
      ...readyAtt,
      local_id: 'l4',
      state: 'failed',
      error_message: 'Network timeout',
    };

    expect(isCopilotSendBlocked('', []).blocked).toBe(true);
    expect(isCopilotSendBlocked('Hello', []).blocked).toBe(false);
    expect(isCopilotSendBlocked('', [readyAtt]).blocked).toBe(false);
    expect(isCopilotSendBlocked('Extract questions', [readyAtt, uploadingAtt]).blocked).toBe(true);
    expect(isCopilotSendBlocked('Extract questions', [readyAtt, checkingAtt]).blocked).toBe(true);
    expect(isCopilotSendBlocked('Extract questions', [readyAtt, failedAtt]).blocked).toBe(true);
  });

  test('Client credential input guard blocks accidental passwords without false positives', () => {
    expect(detectAccidentalCredentialClient('Add student with password: Secret99!')).toBe(true);
    expect(detectAccidentalCredentialClient('temp_password=Pass1234!')).toBe(true);
    expect(detectAccidentalCredentialClient('Add Ada Obi to SS 2 Biology')).toBe(false);
  });

  test('normalizeQuestionPatch flags unknown OCR answers instead of silently guessing A and preserves page provenance', () => {
    const patch = normalizeQuestionPatch({
      summary: 'OCR scan',
      ops: [
        {
          question: 'Blurred scan question without answer key',
          option1: 'Alpha',
          option2: 'Beta',
          option3: 'Gamma',
          option4: 'Delta',
          answer: '',
          source_page: 2,
        },
      ],
    });
    expect(patch).not.toBeNull();
    expect(patch!.ops[0].answer).toBe('');
    expect(patch!.ops[0].flagged).toBe(true);
    expect(patch!.ops[0].source_page).toBe(2);
    expect(patch!.ops[0].flag_reason).toBeTruthy();
  });

  test('V12 local welcome rotates 4 greeting templates and 8 headline pairs cleanly', () => {
    expect(V12_HEADLINE_PAIRS).toHaveLength(8);
    expect(getV12HeadlinePair(0)).toEqual({ line1: 'What shall we', line2: 'explore?' });
    expect(getV12HeadlinePair(1)).toEqual({ line1: 'Where do we', line2: 'begin?' });

    expect(getCopilotGreeting('Chidi Eze', 9, 'teacher', 0)).toBe('Good morning, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 9, 'teacher', 1)).toBe('Welcome back, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 9, 'teacher', 2)).toBe('Hello, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 9, 'teacher', 3)).toBe('Hi, Chidi.');
  });

  test('Zero em-dashes, en-dashes, Haptics, or Vibration anywhere in mobile/app or mobile/src', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const dirs = [path.join(mobileRoot, 'app'), path.join(mobileRoot, 'src')];
    const dashOffenders: string[] = [];
    const hapticOffenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/[—–]/.test(text)) {
            dashOffenders.push(path.relative(mobileRoot, full));
          }
          if (/\b(?:Haptics|Vibration)\b|expo-haptics/.test(text)) {
            hapticOffenders.push(path.relative(mobileRoot, full));
          }
        }
      }
    };

    dirs.forEach(walk);
    expect(dashOffenders).toEqual([]);
    expect(hapticOffenders).toEqual([]);
  });
});
