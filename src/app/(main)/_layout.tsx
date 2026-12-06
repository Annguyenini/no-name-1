import { Redirect, Stack } from 'expo-router';
import { useAuthSession } from '@/backend/AuthProvider';
import { ProfileHome } from '@/profile/ProfileHome';
import { LocalDataProvider } from '@/local/LocalDataProvider';
export default function MainLayout() {
    const session = useAuthSession();
    if (session.status !== 'authenticated')
        return <Redirect href="/"/>;
    return <ProfileHome><LocalDataProvider><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff1db' } }}/></LocalDataProvider></ProfileHome>;
}
