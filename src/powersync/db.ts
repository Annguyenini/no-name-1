import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from './schema';

export const powersync_db = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: 'powersync.db',
  },
});
