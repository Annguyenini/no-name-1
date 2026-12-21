import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Button, palette, ui } from '@/features/ui';

export function TripDateTimeField({ label, value, onChange, disabled = false }: {
    label: string;
    value: Date | null;
    onChange: (date: Date | null) => void;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<Date>(value ?? new Date());
    const [picker_mode, setPickerMode] = useState<'date' | 'time'>('date');
    const formatted = value ? new Intl.DateTimeFormat(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(value) : 'Choose day and time';

    function showPicker() {
        setDraft(value ?? new Date());
        setPickerMode('date');
        setOpen(true);
    }

    return <View style={{ gap: 7 }}>
        <Text style={ui.label}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${formatted}`} disabled={disabled} onPress={showPicker} style={[ui.input, { flex: 1, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }]}>
                <Text style={{ fontFamily: 'Nunito', fontSize: 16, color: value ? palette.ink : palette.muted }}>{formatted}</Text>
            </Pressable>
            {!!value && <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label.toLowerCase()}`} disabled={disabled} onPress={() => onChange(null)} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}>
                <Text style={ui.small}>Clear</Text>
            </Pressable>}
        </View>
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
            <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#21164488' }}>
                <View style={[ui.card, { backgroundColor: palette.paper }]}>
                    <Text style={ui.title}>{label}</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                        {(['date', 'time'] as const).map(mode => <Pressable key={mode} accessibilityRole="tab" accessibilityState={{ selected: picker_mode === mode }} onPress={() => setPickerMode(mode)} style={{ flex: 1, minHeight: 44, borderRadius: 16, backgroundColor: picker_mode === mode ? palette.lavender : palette.cream, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={ui.label}>{mode === 'date' ? 'Date' : 'Time'}</Text>
                        </Pressable>)}
                    </View>
                    <DateTimePicker value={draft} mode={picker_mode} presentation="inline" accentColor="#8071ff" themeVariant="light" onValueChange={(_event, date) => setDraft(date)} />
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}><Button title="Cancel" secondary onPress={() => setOpen(false)} /></View>
                        <View style={{ flex: 1 }}><Button title="Done" onPress={() => { onChange(draft); setOpen(false); }} /></View>
                    </View>
                </View>
            </View>
        </Modal>
    </View>;
}
