import { GuideButton } from '../../src/components/tour/GuideTargets';
import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { EntryFeedback, GateHeading } from '../../src/components/entry/EntryFeedback';
import { EntryIssue, portalIssue } from '../../src/utils/entry';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { ApiError, recoverSchoolId } from '../../src/api';
import {
  BottomSheet,
  Gap,
  LinkButton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TextField,
  ThemeSpinButton,
} from '../../src/components/ui';
import { GateArt } from '../../src/components/art/GateArt';
import { StaggerItem } from '../../src/motion/v11Motion';
import {
  setNextNavIntent,
  useMotionNavStore,
} from '../../src/motion/navigationIntent';

export default function SchoolLookupScreen() {
  const router = useRouter();
  const { isDark, reduceMotion, edge, isCompactWidth } = useTheme();
  const lookupAndBindSchool = useAuthStore((s) => s.lookupAndBindSchool);
  const showToast = useUiStore((s) => s.showToast);
  const bootComplete = useMotionNavStore((s) => s.bootComplete);
  const gateFamily = bootComplete ? 'gate' : 'gateBoot';

  const artRef = useRef<View>(null);

  const codeRef = useRef<TextInput>(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [issue, setIssue] = useState<EntryIssue | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notFoundOpen, setNotFoundOpen] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoveryIssue, setRecoveryIssue] = useState<EntryIssue | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [showRecoverForm, setShowRecoverForm] = useState(false);

  const launchSchoolBridge = (onReady: () => void) => {
    if (reduceMotion) {
      setNextNavIntent('tab');
      onReady();
      return;
    }
    const fallbackRect = useMotionNavStore.getState().anchors.gateArt;
    const commit = (rect?: { x: number; y: number; width: number; height: number }) => {
      if (rect && rect.width > 0 && rect.height > 0) {
        useMotionNavStore.getState().startBridge({
          from: 'school',
          to: 'login',
          rect,
          isDark,
        });
      }
      setNextNavIntent('tab');
      onReady();
    };
    if (artRef.current) {
      artRef.current.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) commit({ x, y, width, height });
        else commit(fallbackRect);
      });
    } else {
      commit(fallbackRect);
    }
  };

  const handleLookup = async () => {
    if (submitting) return;
    const trimmed = code.trim();
    if (!trimmed) {
      setIssue({ title: 'Enter your School ID', icon: 'grad' });
      codeRef.current?.focus();
      return;
    }
    setIssue(null);
    setSubmitting(true);
    try {
      await lookupAndBindSchool(trimmed);
      launchSchoolBridge(() => router.replace('/(auth)/login'));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
        setNotFoundOpen(true);
      } else {
        setIssue(portalIssue(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async () => {
    if (recovering) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recoverEmail.trim())) {
      setRecoveryIssue({ title: 'Enter a valid email address', icon: 'mail' });
      return;
    }
    setRecoveryIssue(null);
    setRecovering(true);
    try {
      await recoverSchoolId(recoverEmail);
      showToast('If an account matches, your School ID has been sent.');
      setShowRecoverForm(false);
      setRecoverEmail('');
      setHelpOpen(false);
    } catch (err) {
      setRecoveryIssue(portalIssue(err));
    } finally {
      setRecovering(false);
    }
  };

  const header = (
    <View style={[styles.top, { paddingHorizontal: edge }]}>
      <LinkButton
        title="Help"
        icon="help"
        iconPosition="left"
        onPress={() => setHelpOpen(true)}
      />
      <View style={{flexDirection:"row",alignItems:"center"}}><GuideButton /><ThemeSpinButton /></View>
    </View>
  );

  return (
    <ScreenFrame
      header={header}
      keyboardAware
      transitionKind="gate"
      contentStyle={{ paddingHorizontal: isCompactWidth ? 18 : 27 }}
    >
      <StaggerItem family={gateFamily} index={0}>
        <GateArt variant="school" containerRef={artRef} />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={1}>
        <GateHeading
          title="Find your"
          accent="school."
          detail="Enter the School ID from your administrator to connect to your school."
        />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={2}>
        <TextField
          label="School ID"
          icon="grad"
          gateStyle
          mono
          value={code}
          inputRef={codeRef}
          invalid={Boolean(issue && !code.trim())}
          editable={!submitting}
          onChangeText={(t) => {
            setCode(t.toUpperCase());
            setIssue(null);
          }}
          placeholder="Enter school ID"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={22}
          returnKeyType="go"
          onSubmitEditing={handleLookup}
          testID="school-code-input"
        />
      </StaggerItem>

      {issue ? <EntryFeedback {...issue} testID="school-issue" /> : null}

      <StaggerItem family={gateFamily} index={4}>
        <PrimaryButton
          title={submitting ? 'Finding school...' : 'Continue'}
          variant="gate"
          loading={submitting}
          onPress={handleLookup}
          style={{ marginTop: 23 }}
          testID="school-continue-btn"
        />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={5}>
        <LinkButton
          title="Where do I find my ID?"
          onPress={() => setHelpOpen(true)}
          style={{ marginTop: 13, alignSelf: 'center' }}
        />
      </StaggerItem>

      {/* Help Sheet */}
      <BottomSheet
        visible={helpOpen}
        title="Your School ID"
        dismissible={!recovering}
        medallionIcon="grad"
        onClose={() => {
          setHelpOpen(false);
          setShowRecoverForm(false);
          setRecoveryIssue(null);
          setRecoverEmail('');
        }}
      >
        <Note
          plain
          text="Enter the ID supplied by your school administrator. Your school must enable online access before you can sign in."
        />
        {showRecoverForm ? (
          <>
            <TextField
              label="Administrator email"
              icon="mail"
              value={recoverEmail}
              onChangeText={(v) => {
                setRecoverEmail(v);
                setRecoveryIssue(null);
              }}
              onSubmitEditing={handleRecover}
              editable={!recovering}
              returnKeyType="send"
              autoComplete="email"
              autoCorrect={false}
              placeholder="name@school.edu"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            {recoveryIssue ? <EntryFeedback {...recoveryIssue} /> : null}
            <Gap size={14} />
            <PrimaryButton
              title={recovering ? 'Sending...' : 'Send School ID'}
              loading={recovering}
              onPress={handleRecover}
            />
          </>
        ) : (
          <>
            <PrimaryButton title="Got it" icon="" onPress={() => setHelpOpen(false)} />
            <Gap size={10} />
            <SecondaryButton
              title="Recover School ID by email"
              icon="mail"
              onPress={() => setShowRecoverForm(true)}
            />
          </>
        )}
      </BottomSheet>

      {/* School Not Found Sheet */}
      <BottomSheet
        visible={notFoundOpen}
        title="School not found"
        medallionIcon="search"
        onClose={() => setNotFoundOpen(false)}
      >
        <Note
          plain
          text="Check the ID with your school administrator and try again."
        />
        <PrimaryButton
          title="Try again"
          icon="refresh"
          onPress={() => {
            setNotFoundOpen(false);
            codeRef.current?.focus();
          }}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  top: {
    minHeight: 63,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
});
