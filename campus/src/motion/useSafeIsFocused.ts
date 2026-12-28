import { useContext, useEffect, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';

/**
 * Focus hook that safely returns `true` when rendered outside a React Navigation
 * screen (e.g., root overlays like LaunchOverlay / ArtworkBridgeOverlay or Jest tests),
 * and accurately pauses heavy animations when a tab or stack screen loses focus.
 */
export function useSafeIsFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState<boolean>(() =>
    navigation ? navigation.isFocused() : true
  );

  useEffect(() => {
    if (!navigation) {
      setFocused(true);
      return;
    }
    setFocused(navigation.isFocused());
    const unsubFocus = navigation.addListener('focus', () => setFocused(true));
    const unsubBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  return focused;
}
