import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../mocks/test-harness.mjs';

async function loadMapper() {
  const h = await createHarness();
  try {
    return await h.load('src/powersync/backend-mutation-mapper.ts');
  } finally {
    h.dispose();
  }
}

test('SYNC-01 maps trip PUT to POST /trip and omits null optionals', async () => {
  const m = await loadMapper();
  const result = m.mapCrudEntryToBackend({
    table: 'trip',
    op: 'PUT',
    id: 'trip-1',
    opData: {
      trip_name: 'Tokyo',
      created_time: '2026-12-27T08:30:22.977Z',
      ended_time: null,
      image_cover_key: null,
      privacy: 'private',
    },
  });
  assert.equal(result.handled, true);
  assert.equal(result.requests.length, 1);
  assert.equal(result.requests[0].method, 'POST');
  assert.equal(result.requests[0].path, '/trip');
  assert.deepEqual(result.requests[0].body, {
    trip_id: 'trip-1',
    trip_name: 'Tokyo',
    created_time: '2026-12-27T08:30:22.977Z',
    privacy: 'private',
  });
  assert.deepEqual(result.requests[0].ignore_statuses, [409]);
});

test('SYNC-02 maps trip PATCH fields to /trip/name and /trip/end', async () => {
  const m = await loadMapper();
  const result = m.mapCrudEntryToBackend({
    table: 'trip',
    op: 'PATCH',
    id: 'trip-1',
    opData: {
      trip_name: 'Kyoto',
      ended_time: '2026-12-30T10:00:00.000Z',
    },
  });
  assert.equal(result.handled, true);
  assert.equal(result.requests.length, 2);
  assert.deepEqual(result.requests[0], {
    method: 'PATCH',
    path: '/trip/name',
    body: { trip_id: 'trip-1', trip_name: 'Kyoto' },
  });
  assert.deepEqual(result.requests[1], {
    method: 'PATCH',
    path: '/trip/end',
    body: { trip_id: 'trip-1', ended_time: '2026-12-30T10:00:00.000Z' },
  });
});

test('SYNC-03 maps trip DELETE and skips redundant owner trip_members ops', async () => {
  const m = await loadMapper();
  const del = m.mapCrudEntryToBackend({
    table: 'trip',
    op: 'DELETE',
    id: 'trip-1',
  });
  assert.equal(del.handled, true);
  assert.deepEqual(del.requests, [
    { method: 'DELETE', path: '/trip/trip-1', ignore_statuses: [404] },
  ]);

  const owner_put = m.mapCrudEntryToBackend({
    table: 'trip_members',
    op: 'PUT',
    id: 'mem-1',
    opData: { trip_id: 'trip-1', user_id: 'u-1', role: 'owner' },
  });
  assert.equal(owner_put.handled, true);
  assert.equal(owner_put.requests.length, 0);

  const member_del = m.mapCrudEntryToBackend({
    table: 'trip_members',
    op: 'DELETE',
    id: 'mem-1',
  });
  assert.equal(member_del.handled, true);
  assert.equal(member_del.requests.length, 0);
});

test('SYNC-04 forwards dynamic user_references keys and drops invalid known fields', async () => {
  const m = await loadMapper();
  const result = m.mapCrudEntryToBackend({
    table: 'user_references',
    op: 'PATCH',
    id: 'u-1',
    opData: {
      reference: JSON.stringify({
        tutorial_completed: true,
        tutorial_completed_at: '2026-12-27T00:00:00.000Z',
        announced_update_2026_12_29: true,
        announced_update_2026_12_29_at: '2026-12-29T12:08:00.000Z',
        custom_flag: 'keep-me',
        map_tools_tutorial_completed: 'not-a-bool',
      }),
    },
  });
  assert.equal(result.handled, true);
  assert.deepEqual(result.requests, [
    {
      method: 'PATCH',
      path: '/users/reference',
      body: {
        tutorial_completed: true,
        tutorial_completed_at: '2026-12-27T00:00:00.000Z',
        announced_update_2026_12_29: true,
        announced_update_2026_12_29_at: '2026-12-29T12:08:00.000Z',
        custom_flag: 'keep-me',
      },
    },
  ]);
});

test('SYNC-05 maps trip_content_card PUT, PATCH, and DELETE with previousValues', async () => {
  const m = await loadMapper();

  const create_card = m.mapCrudEntryToBackend({
    table: 'trip_content_card',
    op: 'PUT',
    id: 'card-1',
    opData: {
      owner_id: 'ignored-owner',
      trip_id: 'trip-1',
      privacy: 'private',
      meta_data: JSON.stringify({ note: 'Coffee stop' }),
    },
  });
  assert.equal(create_card.handled, true);
  assert.deepEqual(create_card.requests, [
    {
      method: 'POST',
      path: '/trip-content-cards/trip-1/cards',
      body: { id: 'card-1', privacy: 'private', meta_data: { note: 'Coffee stop' } },
      ignore_statuses: [409],
    },
  ]);

  const patch_card = m.mapCrudEntryToBackend({
    table: 'trip_content_card',
    op: 'PATCH',
    id: 'card-1',
    opData: { meta_data: JSON.stringify({ note: 'Updated note' }) },
    previousValues: { trip_id: 'trip-1' },
  });
  assert.deepEqual(patch_card.requests, [
    {
      method: 'PATCH',
      path: '/trip-content-cards/trip-1/cards/card-1',
      body: { meta_data: { note: 'Updated note' } },
    },
  ]);

  const del_card = m.mapCrudEntryToBackend({
    table: 'trip_content_card',
    op: 'DELETE',
    id: 'card-1',
    previousValues: { trip_id: 'trip-1' },
  });
  assert.deepEqual(del_card.requests, [
    {
      method: 'DELETE',
      path: '/trip-content-cards/trip-1/cards/card-1',
      ignore_statuses: [404],
    },
  ]);
});

test('SYNC-06 maps trip_content_files PUT, PATCH (stripping immutable fields), and DELETE', async () => {
  const m = await loadMapper();

  const create_file = m.mapCrudEntryToBackend(
    {
      table: 'trip_content_files',
      op: 'PUT',
      id: 'file-1',
      opData: {
        content_id: 'card-1',
        storage_key: 'pending:file-1',
        upload_time: '2026-12-27T10:00:00.000Z',
        last_modify_time: '2026-12-27T10:00:00.000Z',
        meta_data: JSON.stringify({ local_file_name: 'a.jpg' }),
        upload_status: 'pending',
        file_type: 'image',
        mime_type: 'image/jpeg',
      },
    },
    { trip_id: 'trip-1', content_id: 'card-1' },
  );
  assert.deepEqual(create_file.requests, [
    {
      method: 'POST',
      path: '/trip-content-cards/trip-1/cards/card-1/files',
      body: {
        id: 'file-1',
        storage_key: 'pending:file-1',
        upload_time: '2026-12-27T10:00:00.000Z',
        last_modify_time: '2026-12-27T10:00:00.000Z',
        meta_data: { local_file_name: 'a.jpg' },
        upload_status: 'pending',
        file_type: 'image',
        mime_type: 'image/jpeg',
      },
      ignore_statuses: [409],
    },
  ]);

  const patch_file = m.mapCrudEntryToBackend(
    {
      table: 'trip_content_files',
      op: 'PATCH',
      id: 'file-1',
      opData: {
        id: 'file-1',
        content_id: 'card-1',
        upload_time: '2026-12-27T10:00:00.000Z',
        last_modify_time: '2026-12-27T10:05:00.000Z',
        storage_key: 'trip-1/file-1.jpg',
        upload_status: 'completed',
      },
    },
    { trip_id: 'trip-1', content_id: 'card-1' },
  );
  assert.deepEqual(patch_file.requests, [
    {
      method: 'PATCH',
      path: '/trip-content-cards/trip-1/cards/card-1/files/file-1',
      body: {
        storage_key: 'trip-1/file-1.jpg',
        last_modify_time: '2026-12-27T10:05:00.000Z',
        upload_status: 'completed',
      },
    },
  ]);

  const del_file = m.mapCrudEntryToBackend(
    {
      table: 'trip_content_files',
      op: 'DELETE',
      id: 'file-1',
      previousValues: { content_id: 'card-1' },
    },
    { trip_id: 'trip-1' },
  );
  assert.deepEqual(del_file.requests, [
    {
      method: 'DELETE',
      path: '/trip-content-cards/trip-1/cards/card-1/files/file-1',
      ignore_statuses: [404],
    },
  ]);
});
