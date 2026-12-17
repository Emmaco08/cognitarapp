import React, { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';

export function CopilotNavEmblem({busy=false,compact=false,tourRef,onTourLayout}:{busy?:boolean;compact?:boolean;tourRef?:React.Ref<View>;onTourLayout?:()=>void}) {
  const {colors,reduceMotion,isAppActive}=useTheme();
  const flight=useSharedValue(0);
  useEffect(()=>{
    if (!reduceMotion && isAppActive) {
      const duration=busy?390:540;
      flight.value=withRepeat(withSequence(withTiming(1,{duration}),withTiming(0,{duration})),busy?-1:1,false);
    } else flight.value=0;
    return ()=>cancelAnimation(flight);
  },[busy,reduceMotion,isAppActive,flight]);
  const lift=useAnimatedStyle(()=>({transform:[{translateY:-3*flight.value},{rotate:(-9*flight.value)+'deg'}]}));
  const flap=useAnimatedStyle(()=>({transform:[{scaleY:1-.54*flight.value},{translateY:4*flight.value}]}));
  const d=compact?38:44;
  const size=d-11;
  return <View ref={tourRef} onLayout={onTourLayout} collapsable={!tourRef} accessible={false} importantForAccessibility="no-hide-descendants"
    style={{marginTop:-21,marginBottom:-3,padding:5,borderRadius:30,backgroundColor:colors.paper}}>
    <View style={{backgroundColor:colors.ink,borderRadius:17,width:d,height:d,alignItems:'center',justifyContent:'center'}}>
      <Animated.View style={lift}>
        <Svg width={size} height={size} viewBox="0 0 36 36" fill={colors.paper}>
          <Path opacity={0.58} d="M6 6L21 14L17 25Z"/>
          <Path opacity={0.8} d="M3 17L17 21L12 26Z"/>
          <Path d="M23 23L28 14L34 17L29 18L20 28L14 28Z"/>
        </Svg>
        <Animated.View style={[{position:'absolute'},flap]}>
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Path fill={colors.paper} d="M4 12L18 16L29 4L22 22L15 26Z"/>
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  </View>;
}
