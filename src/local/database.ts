import { openDatabaseAsync } from 'expo-sqlite';
import { local_schema } from './repository';
let database: ReturnType<typeof openDatabaseAsync> | null = null;
export function openLocalDatabase() {
    if (!database) {
        database = (async () => {
            const db = await openDatabaseAsync('no-name-local.db');
            const version = await db.getFirstAsync<{
                user_version: number;
            }>('PRAGMA user_version');
            if (version && version.user_version > 1) {
                await db.closeAsync();
                throw new Error('This app version cannot open the newer local database.');
            }
            await db.execAsync(local_schema);
            return db;
        })().catch(error => { database = null; throw error; });
    }
    return database;
}
