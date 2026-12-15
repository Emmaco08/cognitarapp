import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import { Avatar, CircleButton } from './Button';

export const TopBar: React.FC<{
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
  bordered?: boolean;
}> = ({ title, onBack, right, bordered = false }) => {
  const { colors, edge } = useTheme();
  const router = useRouter();
  const handleBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
  };

  return (
    <View
      style={[
        styles.topBar,
        {
          paddingHorizontal: edge,
          backgroundColor: colors.paper,
          borderBottomWidth: bordered ? 1 : 0,
          borderBottomColor: colors.rule,
        },
      ]}
    >
      <CircleButton icon="chevron-left" onPress={handleBack} accessibilityLabel="Back" />
      <Text numberOfLines={1} style={[styles.topTitle, { color: colors.ink }]}>
        {title}
      </Text>
      <View style={styles.rightSlot}>{right ?? <View style={{ width: 42 }} />}</View>
    </View>
  );
};

export const PageHead: React.FC<{
  title: string;
  description?: string;
  right?: React.ReactNode;
}> = ({ title, description, right }) => {
  const { colors, edge, isCompactWidth } = useTheme();
  const unreadAlerts = useUiStore((s) => s.unreadAlerts);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);

  return (
    <View
      style={[
        styles.pageHead,
        {
          paddingHorizontal: edge,
          minHeight: isCompactWidth ? 88 : components.topBar.pageHeadMinHeight,
          backgroundColor: colors.paper,
        },
      ]}
    >
      <View style={styles.grow}>
        <Text style={[styles.pageTitle, { color: colors.ink, fontSize: isCompactWidth ? 27 : 31 }]}>
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.pageDesc, { color: colors.muted }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'flex-start', marginTop: 2 }}>
        {right ?? (
          <CircleButton
            icon="bell"
            accessibilityLabel="Notifications"
            showDot={unreadAlerts}
            onPress={() => setNotificationsOpen(true)}
          />
        )}
      </View>
    </View>
  );
};

export const DashHead: React.FC<{
  userName: string;
  photoUrl?: string | null;
  schoolName: string;
  subtitle: string;
  onProfilePress: () => void;
}> = ({ userName, photoUrl, schoolName, subtitle, onProfilePress }) => {
  const { colors, edge } = useTheme();
  const unreadAlerts = useUiStore((s) => s.unreadAlerts);
  const setNotificationsOpen = useUiStore((s) => s.setNotificationsOpen);

  return (
    <View style={[styles.dashTop, { paddingHorizontal: edge, backgroundColor: colors.paper }]}>
      <Pressable onPress={onProfilePress} accessibilityRole="button" accessibilityLabel="Profile">
        <Avatar name={userName} photoUrl={photoUrl} size={42} />
      </Pressable>
      <View style={styles.grow}>
        <Text numberOfLines={1} style={[styles.dashSchool, { color: colors.ink }]}>
          {schoolName}
        </Text>
        <Text numberOfLines={1} style={[styles.dashSub, { color: colors.muted }]}>
          {subtitle}
        </Text>
      </View>
      <CircleButton
        icon="bell"
        accessibilityLabel="Notifications"
        showDot={unreadAlerts}
        onPress={() => setNotificationsOpen(true)}
      />
    </View>
  );
};

export interface ScreenFrameProps {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  hasBottomNav?: boolean;
  noPadding?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAware?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  scrollRef?: React.RefObject<ScrollView>;
}

export const ScreenFrame: React.FC<ScreenFrameProps> = ({
  header,
  footer,
  children,
  scroll = true,
  hasBottomNav = false,
  noPadding = false,
  refreshing = false,
  onRefresh,
  keyboardAware = false,
  contentStyle,
  scrollRef,
}) => {
  const { colors, edge } = useTheme();
  const insets = useSafeAreaInsets();

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={[
        {
          paddingHorizontal: noPadding ? 0 : edge,
          paddingBottom: footer || hasBottomNav ? 22 : Math.max(24, insets.bottom + 18),
        },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.ink}
            colors={[colors.ink]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        styles.nonScrollBody,
        {
          paddingHorizontal: noPadding ? 0 : edge,
          paddingBottom: footer || hasBottomNav ? 0 : insets.bottom,
        },
        contentStyle,
      ]}
    >
      {children}
    </View>
  );

  const inner = (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.paper,
          paddingTop: insets.top,
        },
      ]}
    >
      {header}
      {body}
      {footer ? (
        <View
          style={[
            styles.foot,
            {
              backgroundColor: colors.paper,
              borderTopColor: colors.rule,
              paddingHorizontal: edge,
              paddingBottom: hasBottomNav ? 12 : Math.max(20, insets.bottom + 12),
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );

  if (keyboardAware) {
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {inner}
      </KeyboardAvoidingView>
    );
  }

  return inner;
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  nonScrollBody: {
    flex: 1,
  },
  topBar: {
    minHeight: components.topBar.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: -0.35,
  },
  rightSlot: {
    minWidth: 42,
    alignItems: 'flex-end',
  },
  pageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 18,
    paddingBottom: 16,
  },
  pageTitle: {
    fontFamily: fonts.bold,
    lineHeight: 37,
    letterSpacing: -1.45,
  },
  pageDesc: {
    fontFamily: fonts.medium,
    fontSize: 14,
    marginTop: 5,
    lineHeight: 20,
  },
  dashTop: {
    minHeight: components.topBar.dashMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    paddingBottom: 12,
  },
  dashSchool: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    letterSpacing: -0.25,
    lineHeight: 18,
  },
  dashSub: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    lineHeight: 16,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
});
