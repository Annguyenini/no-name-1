import {
  PowerSyncContext,
  SyncStreamConnectionMethod,
} from '@powersync/react-native';
import { useEffect, useRef } from 'react';
import type { PropsWithChildren } from 'react';
import { useAuthSession } from '@/backend/AuthProvider';
import { powersync_url } from './config';
import { powersync_authenticator, uploadMutations } from './connector';
import { powersync_db } from './db';
import { PowerSyncStatusBanner } from './PowerSyncStatusBanner';

export function PowerSyncProvider({ children }: PropsWithChildren) {
  const session = useAuthSession();
  const is_authenticated =
    session.status === 'authenticated' && Boolean(session.access_token);
  const was_authenticated = useRef(false);

  useEffect(() => {
    let active = true;

    async function syncConnection() {
      if (is_authenticated) {
        was_authenticated.current = true;
        await powersync_db.init();
        if (!active) return;

        await powersync_db.connect({
          powerSyncEndpoint: powersync_url,
          authenticator: powersync_authenticator,
          upload: uploadMutations,
          connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
        });
      } else if (was_authenticated.current) {
        was_authenticated.current = false;
        await powersync_db.disconnectAndClear();
      }
    }

    void syncConnection().catch((error: unknown) => {
      console.error('PowerSync connection error:', error);
    });

    return () => {
      active = false;
    };
  }, [is_authenticated]);

  useEffect(() => {
    return () => {
      void powersync_db.disconnect().catch(() => {});
    };
  }, []);

  return (
    <PowerSyncContext.Provider value={powersync_db}>
      {children}
      <PowerSyncStatusBanner />
    </PowerSyncContext.Provider>
  );
}
