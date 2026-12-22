import { batchChanges, emitChange, onChange } from '../events';

test('a batch tells listeners once per topic, at the end', async () => {
  const got: string[] = [];
  const off = onChange((t) => got.push(t));
  await batchChanges(async () => {
    for (let i = 0; i < 500; i++) emitChange('user');
    emitChange('profile');
    expect(got).toEqual([]);
  });
  expect(got.sort()).toEqual(['profile', 'user']);
  emitChange('user');
  expect(got).toHaveLength(3);
  off();
});

test('changes still go out when the job fails', async () => {
  const got: string[] = [];
  const off = onChange((t) => got.push(t));
  await expect(
    batchChanges(async () => {
      emitChange('user');
      throw new Error('boom');
    }),
  ).rejects.toThrow('boom');
  expect(got).toEqual(['user']);
  off();
});
