import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  const { colors } = useTheme();
  if (totalPages <= 1 || totalItems === 0) return null;

  const handlePrev = () => {
    if (onPrev) onPrev();
    else onPageChange?.(Math.max(1, page - 1));
  };

  const handleNext = () => {
    if (onNext) onNext();
    else onPageChange?.(Math.min(totalPages, page + 1));
  };

  const handleGoTo = (num: number) => {
    if (onGoToPage) onGoToPage(num);
    else onPageChange?.(num);
  };

  const pageNumbers: number[] = [];
  if (totalPages <= 5) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  } else {
    const startP = Math.max(1, Math.min(page - 1, totalPages - 3));
    const endP = Math.min(totalPages, startP + 3);
    for (let i = startP; i <= endP; i++) pageNumbers.push(i);
  }

  return (
    <View style={[styles.wrap, { borderColor: colors.rule, backgroundColor: colors.wash }]}>
      <Text style={[styles.meta, { color: colors.muted }]}>
        Showing {startIndex}-{endIndex} of {totalItems} {itemLabel}
      </Text>
      <View style={styles.controls}>
        <Pressable
          onPress={handlePrev}
          disabled={page <= 1}
          accessibilityRole="button"
          accessibilityLabel="Previous page"
          style={({ pressed }) => [
            styles.navBtn,
            {
              backgroundColor: pressed ? colors.shade : colors.paper,
              borderColor: colors.rule,
              opacity: page <= 1 ? 0.38 : 1,
            },
          ]}
        >
          <Icon name="chevron-left" size={15} color={colors.ink} />
          <Text style={[styles.navBtnText, { color: colors.ink }]}>Prev</Text>
        </Pressable>

        <View style={styles.pagesRow}>
          {pageNumbers.map((num) => {
            const active = num === page;
            return (
              <Pressable
                key={num}
                onPress={() => handleGoTo(num)}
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
          {totalPages > 5 && pageNumbers[pageNumbers.length - 1] < totalPages ? (
            <Text style={[styles.ellipsis, { color: colors.muted }]}>/{totalPages}</Text>
          ) : null}
        </View>

        <Pressable
          onPress={handleNext}
          disabled={page >= totalPages}
          accessibilityRole="button"
          accessibilityLabel="Next page"
          style={({ pressed }) => [
            styles.navBtn,
            {
              backgroundColor: pressed ? colors.shade : colors.paper,
              borderColor: colors.rule,
              opacity: page >= totalPages ? 0.38 : 1,
            },
          ]}
        >
          <Text style={[styles.navBtnText, { color: colors.ink }]}>Next</Text>
          <Icon name="chevron-right" size={15} color={colors.ink} />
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
    gap: 8,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  navBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  pagesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pagePill: {
    minWidth: 30,
    height: 30,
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
  ellipsis: {
    fontFamily: fonts.monoMedium,
    fontSize: 11.5,
    marginLeft: 2,
  },
});
