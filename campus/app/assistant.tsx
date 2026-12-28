import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { CopilotWorkspace } from '../src/components/copilot/CopilotWorkspace';
import { useAuthStore } from '../src/stores/authStore';
import { studio } from '../src/api/studio';

export default function StudioAssistant() {
  const user = useAuthStore(s=>s.user);
  const id = Number(useLocalSearchParams().examId);
  if (!studio) return <Redirect href="/" />;
  if (!user || user.role === 'student') return <View style={{margin:36}}><Text style={{color:'#888'}}>Sign in to Studio again to open Copilot.</Text></View>;
  return <CopilotWorkspace roleScope={user.role} examId={Number.isSafeInteger(id) && id>0?id:null} />;
}
