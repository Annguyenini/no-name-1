import type { Trip } from '@/local/repository';
import { parseTripDateTime } from './trip-date-time';

export function findActiveTrips(trips: Trip[], now = new Date()): Trip[] {
    return trips
        .filter(trip => {
            const start = parseTripDateTime(trip.start_date);
            const end = parseTripDateTime(trip.end_date, true);
            if (!start || start.getTime() > now.getTime()) return false;
            if (trip.end_date && !end) return false;
            return !end || end.getTime() >= now.getTime();
        })
        .sort((first, second) => second.start_date!.localeCompare(first.start_date!));
}
