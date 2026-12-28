import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { components, fonts } from '../../theme/tokens';
import { BottomSheet, Icon, TextField } from '../ui';

interface Props {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

/** Keep long class names legible and make the entire list accessible without a horizontal swipe. */
export function RegistrationChoice({ label, options, value, onChange, disabled }: Props) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const canChoose = !disabled && options.length > 1;
  const matches = options.filter((option) => option.toLowerCase().includes(filter.trim().toLowerCase()));
  const close = () => {
    setFilter('');
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <Pressable
        accessibilityLabel={`${label}: ${value}`}
        accessibilityRole={canChoose ? 'button' : 'text'}
        accessibilityState={canChoose ? { expanded: open } : undefined}
        disabled={!canChoose}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: colors.wash, borderColor: pressed ? colors.ink : colors.rule },
        ]}
      >
        <Text style={[styles.value, { color: colors.ink }]}>{value}</Text>
        {canChoose ? <Icon name="chevron-down" size={17} color={colors.ink} /> : null}
      </Pressable>
      <BottomSheet visible={open} onClose={close} title={`Choose ${label.toLowerCase()}`}>
        {options.length > 6 ? (
          <TextField
            accessibilityLabel={`Search ${label.toLowerCase()}`}
            value={filter}
            onChangeText={setFilter}
            placeholder="Search"
            icon="search"
            autoCorrect={false}
            containerStyle={styles.search}
          />
        ) : null}
        <View>
          {matches.length === 0 ? (
            <Text style={[styles.empty, { color: colors.muted }]}>No matches. Try a shorter search.</Text>
          ) : null}
          {matches.map((choice) => {
            const selected = choice === value;
            return (
              <Pressable
                key={choice}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  onChange(choice);
                  close();
                }}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: selected || pressed ? colors.wash : colors.paper },
                ]}
              >
                <Text style={[styles.value, { color: colors.ink }]}>{choice}</Text>
                {selected ? <Icon name="check" size={19} color={colors.ink} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16 },
  label: { fontFamily: fonts.semibold, fontSize: 13, marginBottom: 7, letterSpacing: -0.15 },
  field: {
    borderRadius: components.field.radius,
    borderWidth: 1,
    minHeight: components.field.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  value: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, letterSpacing: -0.2, flex: 1 },
  search: { marginTop: 0, marginBottom: 8 },
  empty: { fontFamily: fonts.medium, fontSize: 14, paddingVertical: 16 },
  option: {
    minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14,
    paddingVertical: 12, borderRadius: 14,
  },
});
