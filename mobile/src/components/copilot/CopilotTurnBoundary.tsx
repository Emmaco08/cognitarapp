import React from 'react';
import { Text, View } from 'react-native';

/** A bad rich answer must not make an entire saved thread inaccessible. Never mutate history here. */
export class CopilotTurnBoundary extends React.Component<{
  children: React.ReactNode; color: string;
}, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <View accessibilityRole="alert" style={{paddingVertical:12}}>
      <Text style={{color:this.props.color}}>This reply couldn’t be displayed. The conversation is still available. You can send another message.</Text>
    </View>;
  }
}
