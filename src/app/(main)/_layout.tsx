import { Stack } from 'expo-router';
import { ProfileHome } from '@/profile/ProfileHome';
import { LocalDataProvider } from '@/local/LocalDataProvider';
import { CurrentTripProvider } from '@/trips/CurrentTripProvider';
import { LocationTrackingProvider } from '@/map/LocationTrackingProvider';
export default function MainLayout() {
  return <ProfileHome>
    <LocalDataProvider>
      <CurrentTripProvider>
        <LocationTrackingProvider>
          <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: '#fff6e9' } }} />
        </LocationTrackingProvider>
      </CurrentTripProvider>
    </LocalDataProvider>
  </ProfileHome>;
}
