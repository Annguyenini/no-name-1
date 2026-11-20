import { useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError } from '@/backend/api/client';
import { ProfileError, profileErrorMessage, users_api } from '@/backend/api/users';
import type { Profile } from '@/backend/api/users';
import { useTheme } from '@/hooks/use-theme';
import { AvatarError, AvatarPermissionError, chooseAvatar, discardAvatar, uploadAvatar } from './avatar-upload';
import type { AvatarUpload } from './avatar-upload';
import { CenteredDialog } from '@/components/ui/CenteredDialog';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { GlobeBackdrop } from '@/components/GlobeBackdrop';

interface ProfileScreenProps extends PropsWithChildren {
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onboarding?: boolean;
  onComplete?: () => void;
}

export function ProfileScreen({ disabled = false, onBusyChange, children, onboarding = false, onComplete }: ProfileScreenProps) {
  const completion = useRef(onComplete);
  useEffect(() => { completion.current = onComplete; }, [onComplete]);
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
    users_api.getMe(controller.signal).then((result) => {
      if (active) {
        showProfile(result);
        if (onboarding) completion.current?.();
      }
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 404) setProfile(null);
      else setLoadError(profileErrorMessage(error));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [reload, onboarding]);

  useEffect(() => {
    if (!profile_id) return;
    let active = true;
    const controller = new AbortController();
    users_api.getMyAvatar(controller.signal).then((url) => {
      if (active) { setAvatarUrl(url); setAvatarMessage(''); }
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

  function retryProfile() {
    setLoading(true); setLoadError(''); setReload(value => value + 1);
  }


  if (onboarding) return <View style={{ flex: 1, backgroundColor: '#c9edff', justifyContent: 'center' }}>
    <GlobeBackdrop expanded />
    <CenteredDialog>
      {loading ? <><ActivityIndicator color="#3155ef" /><Text style={onboarding_styles.copy}>Getting your profile…</Text></>
        : load_error ? <><Text accessibilityRole="alert" style={onboarding_styles.copy}>{load_error}</Text><PrimaryButton label="Retry profile" onPress={retryProfile} /></>
        : !profile ? <>
          <Text style={onboarding_styles.emoji}>👋</Text><Text style={onboarding_styles.kicker}>YOUR PROFILE · 1 OF 2</Text>
          <Text accessibilityRole="header" style={onboarding_styles.title}>Hey, what’s your name?</Text>
          <Text style={onboarding_styles.copy}>Let’s make this little world yours.</Text>
          <Text style={onboarding_styles.label}>Your name</Text>
          <TextInput accessibilityLabel="Display name" placeholder="e.g. Jamie" placeholderTextColor="#747e96" value={display_name} onChangeText={setDisplayName} editable={!blocked} style={onboarding_styles.input} />
          <Text style={onboarding_styles.label}>Username</Text>
          <TextInput accessibilityLabel="Username" placeholder="e.g. jamie01" placeholderTextColor="#747e96" value={username} onChangeText={setUsername} editable={!blocked} autoCapitalize="none" autoCorrect={false} maxLength={10} style={onboarding_styles.input} />
          <Text style={onboarding_styles.hint}>6–10 letters or numbers. No spaces.</Text>
          <PrimaryButton label="That’s me →" busy={busy} disabled={blocked || !display_name.trim()} onPress={() => { void runAction(createProfile); }} />
        </> : <>
          <Text style={onboarding_styles.kicker}>YOUR PROFILE · 2 OF 2</Text>
          {upload || avatar_url ? <Image accessibilityLabel="Avatar preview" source={{ uri: upload?.uri ?? avatar_url! }} style={onboarding_styles.avatar} />
            : <View style={onboarding_styles.avatar}><Text style={onboarding_styles.initial}>{(profile.display_name || profile.username).slice(0, 1).toUpperCase()}</Text></View>}
          <Text accessibilityRole="header" style={onboarding_styles.title}>Put a face to it.</Text>
          <Text style={onboarding_styles.copy}>Add a photo, or keep your initial. Both look good on you.</Text>
          {show_photo_settings && <PrimaryButton label="Open Settings" secondary disabled={blocked} onPress={() => { void runAction(openPhotoSettings); }} />}
          {upload ? <>
            <PrimaryButton label={upload.confirmation_attempted ? 'Retry saving photo' : 'Save photo'} busy={busy} disabled={blocked} onPress={() => { void runAction(async () => { await sendAvatar(); if (mounted.current) completion.current?.(); }); }} />
            <PrimaryButton label="Choose another photo" secondary disabled={blocked} onPress={discardSelection} />
          </> : <PrimaryButton label="Choose a photo 📸" busy={busy} disabled={blocked} onPress={() => { void runAction(selectAvatar); }} />}
          <PrimaryButton label="Skip for now" secondary disabled={blocked} onPress={() => completion.current?.()} />
        </>}
      {!!message && <Text accessibilityLiveRegion="polite" style={onboarding_styles.hint}>{message}</Text>}
    </CenteredDialog>
  </View>;

  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {loading ? <View style={styles.center}>
        <ActivityIndicator color={theme.text} /><Text style={{ color: theme.text }}>Loading your profile…</Text>
      </View> : load_error ? <View style={styles.section}>
        <Text accessibilityRole="alert" style={{ color: theme.text }}>{load_error}</Text>
        <Action blocked={blocked} label="Retry profile" secondary onPress={retryProfile} />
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
          <Action blocked={blocked} label={profile ? 'Save display name' : 'Create profile'} onPress={() => { void runAction(profile ? saveDisplayName : createProfile); }} />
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
          {show_photo_settings && <Action blocked={blocked} label="Open Settings" secondary onPress={() => { void runAction(openPhotoSettings); }} />}
          {!upload ? <Action blocked={blocked} label="Choose a photo" onPress={() => { void runAction(selectAvatar); }} /> : <>
            <Text style={{ color: theme.text }}>Selected photo · not yet confirmed</Text>
            <Image accessibilityLabel="Selected avatar preview" source={{ uri: upload.uri }} style={styles.preview} />
            <Action blocked={blocked} label={upload.confirmation_attempted ? 'Retry confirmation / upload' : 'Upload avatar'} onPress={() => { void runAction(sendAvatar); }} />
            <Action blocked={blocked} label="Discard local selection" secondary onPress={discardSelection} />
            {upload.confirmation_attempted && <Text style={[styles.hint, { color: theme.text_secondary }]}>If confirmation failed, reload and check the saved avatar first. The backend may already have completed the update.</Text>}
          </>}
          <Action blocked={blocked} label="Reload profile and avatar" secondary onPress={() => { void runAction(reloadProfileAndAvatar); }} />
        </View>}
        {!profile && <Action blocked={blocked} label="Check for an existing profile" secondary onPress={retryProfile} />}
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

const onboarding_styles = StyleSheet.create({
  emoji: { fontSize: 40, textAlign: 'center' }, kicker: { fontFamily: 'Nunito', fontSize: 11, fontWeight: '800', letterSpacing: 1, color: '#79748f', textAlign: 'center' },
  title: { fontFamily: 'Nunito', fontSize: 26, fontWeight: '900', color: '#202b53', textAlign: 'center' },
  copy: { fontFamily: 'Nunito', fontSize: 14, lineHeight: 20, color: '#626b86', textAlign: 'center' }, label: { fontFamily: 'Nunito', fontSize: 12, color: '#535d79', fontWeight: '800' },
  input: { backgroundColor: '#f2f4fb', borderRadius: 12, borderWidth: 1, borderColor: '#e1e4f1', minHeight: 46, paddingHorizontal: 12, color: '#202b53', fontFamily: 'Nunito', fontSize: 16 },
  hint: { fontSize: 12, color: '#626b86', textAlign: 'center' }, avatar: { width: 82, height: 82, borderRadius: 29, backgroundColor: '#ffe57a', alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: 'Nunito', fontSize: 38, fontWeight: '900', color: '#735500' },
});

function Action({ label, onPress, secondary = false, unavailable = false, blocked = false }: {
    label: string; onPress: () => void; secondary?: boolean; unavailable?: boolean; blocked?: boolean;
  }) {
    const theme = useTheme();
    const is_disabled = blocked || unavailable;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: is_disabled }}
      disabled={is_disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: secondary ? theme.background : theme.text,
        borderColor: theme.text_secondary, borderWidth: secondary ? 1 : 0, opacity: is_disabled || pressed ? 0.5 : 1 }]}>
      <Text style={{ color: secondary ? theme.text : theme.background, fontWeight: '600' }}>{label}</Text>
    </Pressable>;
  }
