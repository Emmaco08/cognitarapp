import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { recoverSchoolId } from '../../src/api';
import {
  BottomSheet,
  CircleButton,
  Gap,
  LinkButton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TextField,
} from '../../src/components/ui';
import { GateArt } from '../../src/components/art/GateArt';

export default function SchoolLookupScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme, edge, isCompactWidth } = useTheme();
  const lookupAndBindSchool = useAuthStore((s) => s.lookupAndBindSchool);
  const showToast = useUiStore((s) => s.showToast);

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notFoundOpen, setNotFoundOpen] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [showRecoverForm, setShowRecoverForm] = useState(false);

  const handleLookup = async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      setNotFoundOpen(true);
      return;
    }
    setSubmitting(true);
    try {
      await lookupAndBindSchool(trimmed);
      router.replace('/(auth)/login');
    } catch {
      setNotFoundOpen(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async () => {
    if (!recoverEmail.trim()) return;
    setRecovering(true);
    try {
      await recoverSchoolId(recoverEmail);
      showToast('If an account matches, your School ID has been sent.');
      setShowRecoverForm(false);
      setRecoverEmail('');
      setHelpOpen(false);
    } catch {
      showToast('Unable to recover School ID right now.');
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
      <CircleButton
        icon={isDark ? 'sun' : 'moon'}
        accessibilityLabel="Change appearance"
        onPress={toggleTheme}
      />
    </View>
  );

  return (
    <ScreenFrame header={header} keyboardAware contentStyle={{ paddingHorizontal: isCompactWidth ? 18 : 27 }}>
      <GateArt variant="school" />

      <View style={styles.gateTitle}>
        <Text style={[styles.h1, { color: colors.ink, fontSize: isCompactWidth ? 33 : 41 }]}>
          Find your <Text style={[styles.accent, { fontSize: isCompactWidth ? 37 : 46 }]}>school.</Text>
        </Text>
        <Text style={[styles.desc, { color: colors.muted }]}>
          Enter the School ID from your administrator to connect to your school.
        </Text>
      </View>

      <TextField
        label="School ID"
        icon="grad"
        gateStyle
        mono
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        placeholder="Enter school ID"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={22}
        returnKeyType="go"
        onSubmitEditing={handleLookup}
        testID="school-code-input"
      />

      <PrimaryButton
        title={submitting ? 'Finding school...' : 'Continue'}
        variant="gate"
        loading={submitting}
        onPress={handleLookup}
        style={{ marginTop: 23 }}
        testID="school-continue-btn"
      />

      <LinkButton
        title="Where do I find my ID?"
        onPress={() => setHelpOpen(true)}
        style={{ marginTop: 13, alignSelf: 'center' }}
      />

      {/* Help Sheet */}
      <BottomSheet
        visible={helpOpen}
        title="Your School ID"
        medallionIcon="grad"
        onClose={() => {
          setHelpOpen(false);
          setShowRecoverForm(false);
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
              onChangeText={setRecoverEmail}
              placeholder="name@school.edu"
              keyboardType="email-address"
              autoCapitalize="none"
            />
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
          onPress={() => setNotFoundOpen(false)}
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
  gateTitle: {
    marginBottom: 8,
  },
  h1: {
    fontFamily: fonts.bold,
    letterSpacing: -2.6,
    lineHeight: 49,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    letterSpacing: -2.2,
  },
  desc: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 23,
    marginTop: 9,
    marginBottom: 16,
  },
});
