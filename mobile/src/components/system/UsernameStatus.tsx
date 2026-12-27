import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { apiRequest } from '../../api/client';
import { UserRole } from '../../api/types';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';

interface Check {
  username: string;
  kind: UserRole;
  id?: number;
}
export async function checkUsername({ username, kind, id }: Check) {
  const value = username.trim();
  if (value.length < 3 || value.length > 80)
    throw new Error('Choose a username with 3 to 80 characters.');
  const query = { check_username: value, kind, exclude_local_id: id || 0 };
  const result = await apiRequest<{ available: boolean; scope?: string }>(
    '/api/v1/portal/roster',
    { query },
  );
  if (result.available !== true) return false;
  // Older portal deployments only check the requested role.
  if (result.scope === 'school') return true;
  const rest = await Promise.all(
    ['teacher', 'student', 'admin']
      .filter((r) => r !== kind)
      .map((role) =>
        apiRequest<{ available: boolean }>('/api/v1/portal/roster', {
          query: { check_username: value, kind: role },
        }),
      ),
  );
  return rest.every((r) => r.available === true);
}
export async function requireUsername(input: Check) {
  if (!(await checkUsername(input)))
    throw new Error(
      'This username is already used at your school. Choose another.',
    );
}
export function UsernameStatus({ username, kind, id }: Check) {
  const { colors } = useTheme();
  const value = username.trim();
  const [result, set] = useState({ value: '', text: '' });
  useEffect(() => {
    if (!value) return;
    let active = true;
    const timer = setTimeout(() => {
      checkUsername({ username: value, kind, id })
        .then((ok) => {
          if (active)
            set({
              value,
              text: ok
                ? '✓ Available at this school'
                : 'Already taken. Try a different username.',
            });
        })
        .catch(() => {
          if (active)
            set({
              value,
              text: 'Couldn’t check right now. Check your connection.',
            });
        });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, kind, id]);
  if (!value) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={{
        color: colors.muted,
        fontSize: 13,
        fontFamily: fonts.medium,
        marginTop: 6,
        marginBottom: 8,
      }}
    >
      {value.length < 3 || value.length > 80
        ? 'Choose 3 to 80 characters.'
        : result.value !== value
          ? 'Checking availability…'
          : result.text}
    </Text>
  );
}
