import { useEffect, useState } from 'react';
import { useLocalData, useLocalRevision } from '@/local/LocalDataProvider';
import type { TripRepository } from '@/local/repository';
export function useLocalQuery<T>(query: (repo: TripRepository) => Promise<T>, initial: T) {
    const repo = useLocalData();
    const revision = useLocalRevision();
    const [value, setValue] = useState(initial);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => { let active = true; query(repo).then(result => { if (active) {
        setValue(result);
        setError('');
    } }).catch(() => { if (active)
        setError('Unable to read saved data. Return to this screen to retry.'); }).finally(() => { if (active)
        setLoading(false); }); return () => { active = false; }; }, [repo, revision, query]);
    return { value, loading, error };
}
