import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { backend_url } from '@/backend/config';
import { useProfile } from '@/profile/ProfileProvider';
import { openLocalDatabase } from './database';
import { TripRepository } from './repository';
import { cleanupOrphanPhotos, saveErrorMessage } from './media';
const local_context = createContext<TripRepository | null>(null);
export function useLocalData() { const value = useContext(local_context); if (!value)
    throw new Error('Local database is not ready.'); return value; }
export function useLocalRevision() { const repo = useLocalData(); return useSyncExternalStore(repo.subscribe, repo.getRevision, repo.getRevision); }
export function LocalDataProvider({ children }: PropsWithChildren) {
    const { profile } = useProfile();
    const user_id = profile?.id;
    const username = profile?.username;
    const display_name = profile?.display_name;
    const [repo, setRepo] = useState<TripRepository | null>(null);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        async function initialize() {
            if (!user_id)
                return;
            try {
                const db = await openLocalDatabase();
                const scope = `${backend_url.replace(/\/+$/, '')}|${user_id}`;
                const next = new TripRepository(db, scope, user_id, randomUUID);
                const referenced = await next.referencedFiles();
                // Only app-owned files without a committed SQL reference can be removed.
                try {
                    cleanupOrphanPhotos(scope, new Set(referenced.map(row => row.file_name)));
                }
                catch { /* Optional cleanup cannot block access to saved trips. */ }
                if (active) {
                    setRepo(next);
                    setError('');
                }
            }
            catch (failure) {
                if (active)
                    setError(saveErrorMessage(failure));
            }
        }
        void initialize();
        return () => { active = false; };
    }, [user_id, attempt]);
    useEffect(() => { if (repo && username !== undefined && display_name !== undefined)
        void repo.saveOwnProfile(username, display_name).catch(() => { }); }, [repo, username, display_name]);
    if (!repo)
        return <View style={{ flex: 1, backgroundColor: '#fff1db', padding: 28, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
    {error ? <><Text accessibilityRole="alert" style={{ color: '#211644', textAlign: 'center' }}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={{ padding: 16, backgroundColor: '#ffe36b', borderRadius: 24 }}><Text>Retry local storage</Text></Pressable></> : <><ActivityIndicator color="#8b80ff"/><Text>Opening your trips…</Text></>}
  </View>;
    return <local_context.Provider value={repo}>{children}</local_context.Provider>;
}
