import { Stack } from 'expo-router';
import { ProfileHome } from '@/profile/ProfileHome';
import { LocalDataProvider } from '@/local/LocalDataProvider';
export default function MainLayout() {
  return <ProfileHome>
    <LocalDataProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff1db' } }} />
    </LocalDataProvider>
  </ProfileHome>;
}
