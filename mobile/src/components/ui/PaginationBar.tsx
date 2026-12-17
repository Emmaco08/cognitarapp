import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Icon } from './Icon';

export interface PaginationSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginateSlice<T>(
  allItems: readonly T[],
  page: number,
  pageSize: number
): PaginationSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize || 12));
  const totalItems = allItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page || 1)));
  const start = (safePage - 1) * safeSize;
  const end = Math.min(totalItems, start + safeSize);
  return {
    items: allItems.slice(start, end),
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex: totalItems === 0 ? 0 : start + 1,
    endIndex: end,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
  };
}

export function usePagination<T>(
  allItems: readonly T[],
  pageSize = 12,
  resetKey?: string | number
) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const slice = useMemo(
    () => paginateSlice(allItems, page, pageSize),
    [allItems, page, pageSize]
  );

  useEffect(() => {
    if (page !== slice.page) {
      setPage(slice.page);
    }
  }, [page, slice.page]);

  const prevPage = () => setPage((p) => Math.max(1, p - 1));
  const nextPage = () => setPage((p) => Math.min(slice.totalPages, p + 1));
  const goToPage = (target: number) =>
    setPage(Math.max(1, Math.min(slice.totalPages, Math.floor(target))));

  return {
    ...slice,
    setPage: goToPage,
    prevPage,
    nextPage,
  };
}

const target = 44;
const controlsGap = 8;
const pageGap = 5;

// Reserve both arrows before fitting full-sized targets around the selected page.
// Geist Mono has a 0.6em advance; round up for device scaling.
export function pageWindow(page: number, total: number, width: number, fontScale = 1) {
  const digits = String(total).length;
  const pillWidth = Math.max(target, Math.ceil(8 * digits * Math.max(1, fontScale)) + 14);
  const room = width - 2 * (target + controlsGap);
  const slots = Math.floor((room + pageGap) / (pillWidth + pageGap));
  if (slots < 1 || total <= 1) return [];
  const size = Math.min(total, slots >= 5 ? 5 : slots >= 3 ? 3 : 1);
  const start = Math.max(1, Math.min(total - size + 1, page - Math.floor(size / 2)));
  return Array.from({ length: size }, (_, index) => start + index);
}

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  itemLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onGoToPage?: (page: number) => void;
  onPageChange?: (page: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  itemLabel = 'items',
  onPrev,
  onNext,
  onGoToPage,
  onPageChange,
}) => {
  const { colors, width, edge } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [controlsWidth, setControlsWidth] = useState(0);
  if (totalPages <= 1 || totalItems === 0) return null;

  const goTo = onGoToPage ?? onPageChange;
  const canPrev = page > 1 && !!(onPrev || goTo);
  const canNext = page < totalPages && !!(onNext || goTo);
  const pageNumbers = goTo
    ? pageWindow(page, totalPages, controlsWidth || width - 2 * edge - 30, fontScale)
    : [];

  return (
    <View style={[styles.wrap, { borderColor: colors.rule, backgroundColor: colors.wash }]}>
      <Text
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Page ${page} of ${totalPages}. Showing ${startIndex} to ${endIndex} of ${totalItems} ${itemLabel}`}
        style={[styles.meta, { color: colors.muted }]}
      >
        {startIndex} to {endIndex} of {totalItems} {itemLabel} · {page}/{totalPages}
      </Text>
      <View
        onLayout={(event) => setControlsWidth(event.nativeEvent.layout.width)}
        style={styles.controls}
      >
        <Pressable
          onPress={onPrev ?? (() => goTo?.(page - 1))}
          disabled={!canPrev}
          accessibilityState={{ disabled: !canPrev }}
          accessibilityRole="button"
          accessibilityLabel="Previous page"
          style={({ pressed }) => [
            styles.navBtn,
            {
              backgroundColor: pressed ? colors.shade : colors.paper,
              borderColor: colors.rule,
              opacity: canPrev ? 1 : 0.38,
            },
          ]}
        >
          <Icon name="chevron-left" size={18} color={colors.ink} />
        </Pressable>

        <View style={styles.pagesRow}>
          {pageNumbers.map((num) => {
            const active = num === page;
            return (
              <Pressable
                key={num}
                onPress={() => goTo?.(num)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Page ${num}`}
                style={[
                  styles.pagePill,
                  {
                    backgroundColor: active ? colors.ink : colors.paper,
                    borderColor: active ? colors.ink : colors.rule,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pagePillText,
                    { color: active ? colors.paper : colors.ink },
                  ]}
                >
                  {num}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={onNext ?? (() => goTo?.(page + 1))}
          disabled={!canNext}
          accessibilityState={{ disabled: !canNext }}
          accessibilityRole="button"
          accessibilityLabel="Next page"
          style={({ pressed }) => [
            styles.navBtn,
            {
              backgroundColor: pressed ? colors.shade : colors.paper,
              borderColor: colors.rule,
              opacity: canNext ? 1 : 0.38,
            },
          ]}
        >
          <Icon name="chevron-right" size={18} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 9,
  },
  meta: {
    fontFamily: fonts.monoMedium,
    fontSize: 11.5,
    textAlign: 'center',
    letterSpacing: -0.1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: controlsGap,
  },
  navBtn: {
    width: target,
    height: target,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
  },
  pagesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: pageGap,
  },
  pagePill: {
    minWidth: target,
    minHeight: target,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  pagePillText: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 12,
  },
});
