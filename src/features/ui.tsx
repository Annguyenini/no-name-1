import type { PropsWithChildren } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
export const palette = { ink: '#211644', muted: '#75658d', cream: '#fff1db', paper: '#fffdf9', yellow: '#ffe36b', lavender: '#dfd2ff', mint: '#def5d3', peach: '#ffe0d3' };
export function Page({ title, back = false, action, children }: PropsWithChildren<{
    title: string;
    back?: boolean;
    action?: React.ReactNode;
}>) {
    return <SafeAreaView style={ui.screen} edges={['top', 'left', 'right']}>
  <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={ui.header}>
    {back && <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={ui.icon}><Text style={ui.heading}>‹</Text></Pressable>}
    <Text accessibilityRole="header" style={[ui.heading, { flex: 1 }]}>{title}</Text>{action}
  </View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>{children}</ScrollView></KeyboardAvoidingView>
    </SafeAreaView>;
}
export function Button({ title, onPress, secondary = false, disabled = false, busy = false }: {
    title: string;
    onPress: () => void;
    secondary?: boolean;
    disabled?: boolean;
    busy?: boolean;
}) {
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress} style={({ pressed }) => [ui.button, { backgroundColor: secondary ? palette.lavender : palette.yellow, opacity: pressed || disabled || busy ? 0.5 : 1 }]}>{busy && <ActivityIndicator color={palette.ink}/>}<Text style={ui.button_text}>{title}</Text></Pressable>;
}
export function Field({ label, ...props }: TextInputProps & {
    label: string;
}) { return <View style={{ gap: 7 }}><Text style={ui.label}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={palette.muted} {...props} style={[ui.input, props.multiline && { minHeight: 95, textAlignVertical: 'top' }, props.style]}/></View>; }
export function Chip({ text, success = false }: {
    text: string;
    success?: boolean;
}) { return <View style={[ui.chip, { backgroundColor: success ? palette.mint : palette.lavender }]}><Text style={ui.chip_text}>{text}</Text></View>; }
export function Feedback({ text }: {
    text: string;
}) { return text ? <Text accessibilityLiveRegion="polite" style={ui.feedback}>{text}</Text> : null; }
export function Empty({ symbol, title, body }: {
    symbol: string;
    title: string;
    body: string;
}) { return <View style={ui.empty}><Text style={{ fontSize: 42 }}>{symbol}</Text><Text style={ui.title}>{title}</Text><Text style={[ui.copy, { textAlign: 'center' }]}>{body}</Text></View>; }
export function TripPreview() { return <View accessible={false} style={ui.preview}><View style={ui.park}/><View style={ui.river}/>{[0, 1, 2, 3].map(i => <View key={i} style={[ui.road, { left: `${i * 27}%`, transform: [{ rotate: '35deg' }] }]}/>)}<View style={[ui.road, { width: '120%', height: 12, left: -10, top: 60, transform: [{ rotate: '-12deg' }] }]}/><View style={ui.map_pin}><Text style={{ fontSize: 20 }}>⌖</Text></View></View>; }
export const ui = StyleSheet.create({ screen: { flex: 1, backgroundColor: palette.cream }, header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18, flexDirection: 'row', alignItems: 'center', gap: 10 }, heading: { fontFamily: 'Nunito', fontSize: 29, fontWeight: '900', color: palette.ink }, content: { padding: 20, paddingTop: 0, paddingBottom: 40, gap: 18 }, title: { fontFamily: 'Nunito', fontSize: 23, fontWeight: '900', color: palette.ink }, label: { fontFamily: 'Nunito', fontSize: 14, fontWeight: '800', color: palette.ink }, copy: { fontFamily: 'Nunito', fontSize: 14, lineHeight: 21, color: palette.muted }, small: { fontFamily: 'Nunito', fontSize: 12, color: palette.muted, lineHeight: 18 }, card: { padding: 18, borderRadius: 26, backgroundColor: palette.paper, gap: 12, boxShadow: '0px 4px 12px rgba(57,35,70,0.08)' }, row: { flexDirection: 'row', alignItems: 'center', gap: 10 }, button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 20, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, button_text: { fontFamily: 'Nunito', fontSize: 16, fontWeight: '900', color: palette.ink }, input: { minHeight: 52, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 12, backgroundColor: palette.paper, color: palette.ink, fontFamily: 'Nunito', fontSize: 16, borderWidth: 1, borderColor: '#ded4e5' }, icon: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }, chip: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 7, alignSelf: 'flex-start' }, chip_text: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '800', color: palette.ink }, feedback: { fontFamily: 'Nunito', fontSize: 14, lineHeight: 21, color: palette.ink, backgroundColor: palette.peach, padding: 14, borderRadius: 18 }, empty: { paddingVertical: 30, paddingHorizontal: 12, gap: 12, alignItems: 'center' }, preview: { height: 145, borderRadius: 20, overflow: 'hidden', backgroundColor: '#fff0d8' }, park: { position: 'absolute', backgroundColor: '#cce6b7', width: '75%', height: 110, right: 0, borderRadius: 60, top: -20 }, river: { position: 'absolute', backgroundColor: '#a8d9ff', width: 45, height: 230, right: 45, top: -30, transform: [{ rotate: '30deg' }] }, road: { position: 'absolute', backgroundColor: '#fffdf9', width: 11, height: 210, top: -30 }, map_pin: { position: 'absolute', left: '42%', top: 45, width: 44, height: 44, borderRadius: 22, backgroundColor: palette.lavender, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'white' } });
