import { useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError } from '@/backend/api/client';
import { ProfileError, profileErrorMessage, users_api } from '@/backend/api/users';
import type { Profile } from '@/backend/api/users';
import { useTheme } from '@/hooks/use-theme';
import { AvatarError, AvatarPermissionError, chooseAvatar, discardAvatar, uploadAvatar } from './avatar-upload';
import type { AvatarUpload } from './avatar-upload';

interface ProfileScreenProps extends PropsWithChildren {
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}

export function ProfileScreen({ disabled = false, onBusyChange, children }: ProfileScreenProps) {
  const theme = useTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [load_error, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [username, setUsername] = useState('');
  const [display_name, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [avatar_url, setAvatarUrl] = useState<string | null>(null);
  const [avatar_message, setAvatarMessage] = useState('');
  const [avatar_reload, setAvatarReload] = useState(0);
  const [upload, setUpload] = useState<AvatarUpload | null>(null);
  const [show_photo_settings, setShowPhotoSettings] = useState(false);
  const mounted = useRef(false);
  const action_lock = useRef(false);
  const selected_upload = useRef<AvatarUpload | null>(null);
  const profile_id = profile?.id;
  const blocked = disabled || busy || loading;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (selected_upload.current) discardAvatar(selected_upload.current);
    };
  }, []);

  function showProfile(value: Profile) {
    setProfile(value);
    setUsername(value.username);
    setDisplayName(value.display_name);
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    users_api.getMe(controller.signal).then((result) => {
      if (active) showProfile(result);
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 404) setProfile(null);
      else setLoadError(profileErrorMessage(error));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [reload]);

  useEffect(() => {
    setAvatarUrl(null);
    setAvatarMessage('');
    if (!profile_id) return;
    let active = true;
    const controller = new AbortController();
    users_api.getMyAvatar(controller.signal).then((url) => {
      if (active) setAvatarUrl(url);
    }).catch(() => {
      if (active) setAvatarMessage('No avatar could be loaded. Add a photo or try reloading.');
    });
    return () => { active = false; controller.abort(); };
  }, [profile_id, avatar_reload]);

  async function runAction(action: () => Promise<void>) {
    if (action_lock.current || blocked) return;
    action_lock.current = true;
    setBusy(true);
    setMessage('');
    onBusyChange?.(true);
    try { await action(); }
    catch (error) {
      if (mounted.current) {
        if (error instanceof AvatarPermissionError) setShowPhotoSettings(error.can_open_settings);
        setMessage(error instanceof AvatarError ? error.message : profileErrorMessage(error));
      }
    } finally {
      action_lock.current = false;
      if (mounted.current) setBusy(false);
      onBusyChange?.(false);
    }
  }

  async function createProfile() {
    const clean_username = username.trim();
    if (!/^[A-Za-z0-9]{6,10}$/.test(clean_username)) {
      throw new ProfileError('Username must be 6–10 ASCII letters or digits.');
    }
    try {
      const result = await users_api.createProfile(clean_username, display_name);
      if (mounted.current) { showProfile(result); setMessage('Profile created. You can now add an avatar.'); }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      try {
        const result = await users_api.getMe();
        if (mounted.current) { showProfile(result); setMessage('Your existing profile was loaded.'); }
      } catch (lookup_error) {
        if (lookup_error instanceof ApiError && lookup_error.status === 404) {
          throw new ProfileError('Creation conflicted but no current profile was found. Try another username or retry later.');
        }
        throw lookup_error;
      }
    }
  }

  async function saveDisplayName() {
    const result = await users_api.updateDisplayName(display_name);
    if (mounted.current) { showProfile(result); setMessage('Display name saved.'); }
  }

  async function selectAvatar() {
    setShowPhotoSettings(false);
    const selected = await chooseAvatar();
    if (!selected) return;
    if (!mounted.current) { discardAvatar(selected); return; }
    if (selected_upload.current) discardAvatar(selected_upload.current);
    selected_upload.current = selected;
    setUpload(selected);
    setMessage('JPEG ready to upload.');
  }

  async function openPhotoSettings() {
    try {
      await Linking.openSettings();
      if (mounted.current) setMessage('After allowing selected photos in Settings, return here and choose your avatar again.');
    } catch {
      if (mounted.current) setMessage('Unable to open Settings. Open your device settings manually and allow photo access for this app.');
    }
  }

  async function sendAvatar() {
    if (!profile || !upload) return;
    const result = await uploadAvatar(upload, profile.avatar_properties);
    if (mounted.current) {
      showProfile(result);
      selected_upload.current = null;
      setUpload(null);
      setAvatarReload((value) => value + 1);
      setMessage('Avatar confirmed by the server.');
    }
    discardAvatar(upload);
  }

  async function reloadProfileAndAvatar() {
    const result = await users_api.getMe();
    if (mounted.current) {
      showProfile(result);
      setAvatarReload((value) => value + 1);
      setMessage('Current profile loaded. Check the saved avatar below; a reload does not identify which upload completed.');
    }
  }

  function discardSelection() {
    if (!upload || blocked) return;
    discardAvatar(upload);
    selected_upload.current = null;
    setUpload(null);
    setMessage('Local selection cleared. A server upload may stay pending until its five-minute expiry.');
  }

  function Action({ label, onPress, secondary = false, unavailable = false }: {
    label: string; onPress: () => void; secondary?: boolean; unavailable?: boolean;
  }) {
    const is_disabled = blocked || unavailable;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: is_disabled }}
      disabled={is_disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: secondary ? theme.background : theme.text,
        borderColor: theme.text_secondary, borderWidth: secondary ? 1 : 0, opacity: is_disabled || pressed ? 0.5 : 1 }]}>
      <Text style={{ color: secondary ? theme.text : theme.background, fontWeight: '600' }}>{label}</Text>
    </Pressable>;
  }

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {loading ? <View style={styles.center}>
        <ActivityIndicator color={theme.text} /><Text style={{ color: theme.text }}>Loading your profile…</Text>
      </View> : load_error ? <View style={styles.section}>
        <Text accessibilityRole="alert" style={{ color: theme.text }}>{load_error}</Text>
        <Action label="Retry profile" secondary onPress={() => setReload((value) => value + 1)} />
      </View> : <>
        <View style={styles.intro}>
          <Text style={[styles.eyebrow, { color: theme.text_secondary }]}>{profile ? 'YOUR SPACE' : 'LET’S GET ACQUAINTED'}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{profile ? profile.display_name || profile.username : 'Create your profile'}</Text>
          <Text style={[styles.description, { color: theme.text_secondary }]}>{profile
            ? 'Manage your name and the photo people see.' : 'Choose a username and tell us what you’d like to be called. You can add a photo next.'}</Text>
        </View>
        <View style={[styles.section, styles.panel, { backgroundColor: theme.background_element }]}>
          <Text accessibilityRole="header" style={[styles.subtitle, { color: theme.text }]}>Profile details</Text>
          <Text style={{ color: theme.text }}>Username</Text>
          <TextInput accessibilityLabel="Username" value={username} onChangeText={setUsername} editable={!profile && !blocked}
            autoCapitalize="none" autoCorrect={false} maxLength={10} placeholder="e.g. nam123" placeholderTextColor={theme.text_secondary}
            style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.text_secondary, opacity: profile ? 0.65 : 1 }]} />
          <Text style={[styles.hint, { color: theme.text_secondary }]}>{profile ? 'Your username cannot be changed here.' : '6–10 ASCII letters or numbers. No spaces or symbols.'}</Text>
          <Text style={{ color: theme.text }}>Display name</Text>
          <TextInput accessibilityLabel="Display name" value={display_name} onChangeText={setDisplayName} editable={!blocked}
            placeholder="Your display name" placeholderTextColor={theme.text_secondary}
            style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.text_secondary }]} />
          <Action label={profile ? 'Save display name' : 'Create profile'} onPress={() => { void runAction(profile ? saveDisplayName : createProfile); }} />
          {profile && <Text style={[styles.hint, { color: theme.text_secondary }]}>Profile status: {profile.status}</Text>}
        </View>
        {profile && <View style={[styles.section, styles.panel, { backgroundColor: theme.background_element }]}>
          <Text accessibilityRole="header" style={[styles.subtitle, { color: theme.text }]}>Your avatar</Text>
          {avatar_url ? <Image accessibilityLabel="Saved avatar" source={{ uri: avatar_url }} style={styles.avatar}
            onError={() => { setAvatarUrl(null); setAvatarMessage('The image could not be loaded. Reload to request a fresh URL.'); }} />
            : <View style={[styles.avatar, styles.center, { backgroundColor: theme.background_selected }]}>
              <Text style={[styles.initial, { color: theme.text }]}>{(profile.display_name || profile.username).slice(0, 1).toUpperCase()}</Text>
            </View>}
          {!!avatar_message && <Text style={[styles.hint, { color: theme.text_secondary }]}>{avatar_message}</Text>}
          <Text style={[styles.hint, { color: theme.text_secondary }]}>JPEG, up to 5 MiB. Selected photos are converted before uploading.</Text>
          {show_photo_settings && <Action label="Open Settings" secondary onPress={() => { void runAction(openPhotoSettings); }} />}
          {!upload ? <Action label="Choose a photo" onPress={() => { void runAction(selectAvatar); }} /> : <>
            <Text style={{ color: theme.text }}>Selected photo · not yet confirmed</Text>
            <Image accessibilityLabel="Selected avatar preview" source={{ uri: upload.uri }} style={styles.preview} />
            <Action label={upload.confirmation_attempted ? 'Retry confirmation / upload' : 'Upload avatar'} onPress={() => { void runAction(sendAvatar); }} />
            <Action label="Discard local selection" secondary onPress={discardSelection} />
            {upload.confirmation_attempted && <Text style={[styles.hint, { color: theme.text_secondary }]}>If confirmation failed, reload and check the saved avatar first. The backend may already have completed the update.</Text>}
          </>}
          <Action label="Reload profile and avatar" secondary onPress={() => { void runAction(reloadProfileAndAvatar); }} />
        </View>}
        {!profile && <Action label="Check for an existing profile" secondary onPress={() => setReload((value) => value + 1)} />}
      </>}
      {busy && <ActivityIndicator color={theme.text} />}
      {!!message && <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: theme.text }]}>{message}</Text>}
      <View style={[styles.section, styles.account, { borderTopColor: theme.background_selected }]}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: theme.text }]}>Account</Text>
        {children}
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { flexGrow: 1, padding: 24, gap: 24, width: '100%', maxWidth: 600, alignSelf: 'center' },
  intro: { gap: 10 }, eyebrow: { fontSize: 11, letterSpacing: 2, fontWeight: '600' },
  title: { fontSize: 32, fontWeight: '700' }, subtitle: { fontSize: 18, fontWeight: '600' },
  description: { fontSize: 15, lineHeight: 23 }, section: { gap: 12 }, panel: { padding: 20, borderRadius: 22 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 12 },
  hint: { fontSize: 13, lineHeight: 20 }, center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  avatar: { width: 112, height: 112, borderRadius: 56, alignSelf: 'center' }, initial: { fontSize: 40, fontWeight: '600' },
  preview: { width: 112, height: 112, borderRadius: 16, alignSelf: 'center' },
  account: { borderTopWidth: 1, paddingTop: 24 }, feedback: { fontSize: 14, lineHeight: 22 },
});
