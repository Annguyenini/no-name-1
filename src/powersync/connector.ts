import type {
  AbstractPowerSyncDatabase,
  Authenticator,
  CrudEntry,
  MutationUploader,
} from '@powersync/react-native';
import { ApiError, refreshSession, request } from '@/backend/api/client';
import { getAuthState, subscribeAuth } from '@/backend/auth.store';
import { mapCrudEntryToBackend, type BackendMutationContext } from './backend-mutation-mapper';

let needs_refresh = false;
let last_access_token: string | null = null;

// Reset cached refresh flags whenever the user signs out so a future session starts clean.
subscribeAuth(() => {
  if (getAuthState().status !== 'authenticated') {
    needs_refresh = false;
    last_access_token = null;
  }
});

export const powersync_authenticator: Authenticator = {
  async resolveCredentials() {
    const auth_state = getAuthState();
    if (auth_state.status !== 'authenticated') {
      needs_refresh = false;
      last_access_token = null;
      throw new Error('PowerSync authentication requires an active session.');
    }

    if (needs_refresh) {
      needs_refresh = false;
      await refreshSession(last_access_token ?? auth_state.access_token ?? undefined);
    }

    const access_token = getAuthState().access_token;
    if (!access_token) {
      throw new Error('PowerSync authentication requires an active access token.');
    }

    last_access_token = access_token;
    return access_token;
  },

  invalidateCredentials() {
    if (getAuthState().status === 'authenticated') {
      needs_refresh = true;
    }
  },
};

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isNonRetryableBackendStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
}

async function resolveMutationContext(
  database: AbstractPowerSyncDatabase,
  entry: CrudEntry,
  card_trip_map: Map<string, string>,
): Promise<BackendMutationContext> {
  if (entry.table === 'trip_content_card') {
    const known =
      nonEmptyString(entry.opData?.trip_id) ??
      nonEmptyString(entry.previousValues?.trip_id) ??
      card_trip_map.get(entry.id) ??
      null;
    if (known) {
      card_trip_map.set(entry.id, known);
      return { trip_id: known };
    }
    const row = await database.getOptional<{ trip_id: string | null }>(
      'SELECT trip_id FROM trip_content_card WHERE id = ?',
      [entry.id],
    );
    const trip_id = nonEmptyString(row?.trip_id);
    if (trip_id) {
      card_trip_map.set(entry.id, trip_id);
    }
    return { trip_id };
  }

  if (entry.table === 'trip_content_files') {
    let content_id =
      nonEmptyString(entry.opData?.content_id) ??
      nonEmptyString(entry.previousValues?.content_id) ??
      null;
    if (!content_id) {
      const file_row = await database.getOptional<{ content_id: string | null }>(
        'SELECT content_id FROM trip_content_files WHERE id = ?',
        [entry.id],
      );
      content_id = nonEmptyString(file_row?.content_id);
    }
    if (!content_id) {
      return { content_id: null, trip_id: null };
    }

    let trip_id = card_trip_map.get(content_id) ?? null;
    if (!trip_id) {
      const card_row = await database.getOptional<{ trip_id: string | null }>(
        'SELECT trip_id FROM trip_content_card WHERE id = ?',
        [content_id],
      );
      trip_id = nonEmptyString(card_row?.trip_id);
      if (trip_id) {
        card_trip_map.set(content_id, trip_id);
      }
    }
    return { content_id, trip_id };
  }

  return {};
}

const upload_batch_limit = 50;

export const uploadMutations: MutationUploader = async ({
  database,
  abort,
}) => {
  let last_op: CrudEntry | null = null;

  try {
    if (!getAuthState().access_token) {
      throw new Error('Cannot upload PowerSync mutations without an access token.');
    }

    // Drain queued CRUD ops in bounded 50-op batches so 1,000+ queued writes
    // (e.g. from GPS tracking or offline sync) never stall memory or restart from 0.
    while (!abort?.aborted) {
      const batch = await database.getCrudBatch(upload_batch_limit);
      if (!batch || batch.crud.length === 0) {
        return;
      }

      // Pre-index card -> trip_id from this batch so child file deletes
      // (which run before the parent card delete) still resolve :trip_id.
      const card_trip_map = new Map<string, string>();
      for (const entry of batch.crud) {
        if (entry.table === 'trip_content_card') {
          const trip_id =
            nonEmptyString(entry.opData?.trip_id) ??
            nonEmptyString(entry.previousValues?.trip_id);
          if (trip_id) {
            card_trip_map.set(entry.id, trip_id);
          }
        }
      }

      for (const entry of batch.crud) {
        if (abort?.aborted) return;
        last_op = entry;
        const context = await resolveMutationContext(database, entry, card_trip_map);
        const mapped = mapCrudEntryToBackend(
          {
            table: entry.table,
            op: entry.op,
            id: entry.id,
            opData: entry.opData,
            previousValues: entry.previousValues,
          },
          context,
        );

        if (!mapped.handled) {
          console.warn('Skipping unmapped PowerSync mutation table:', entry.table, entry.op, entry.id);
          continue;
        }

        if (mapped.requests.length === 0 && mapped.skipped_reason?.startsWith('missing_')) {
          console.warn('Skipping mutation missing parent identifier:', mapped.skipped_reason, entry.table, entry.op, entry.id);
          continue;
        }

        for (const req of mapped.requests) {
          try {
            await request<unknown>(req.path, {
              method: req.method,
              body: req.body,
              authenticated: true,
              signal: abort,
            });
          } catch (error: unknown) {
            if (
              error instanceof ApiError &&
              req.ignore_statuses?.includes(error.status)
            ) {
              continue;
            }
            if (
              entry.table === 'user_references' &&
              error instanceof ApiError &&
              isNonRetryableBackendStatus(error.status)
            ) {
              console.error(
                'Skipping failed user_references backend sync so trip sync is not blocked:',
                entry,
                error,
              );
              continue;
            }
            if (error instanceof ApiError && isNonRetryableBackendStatus(error.status)) {
              console.error('Data upload error - discarding:', last_op, {
                method: req.method,
                path: req.path,
                status: error.status,
                code: error.code,
              });
              break;
            }
            throw error;
          }
        }
      }

      await batch.complete();
      if (!batch.haveMore) {
        return;
      }
    }
  } catch (error: unknown) {
    console.error('PowerSync backend upload failed (will retry):', last_op, error);
    throw error;
  }
};
