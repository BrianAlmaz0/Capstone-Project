import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import usersRouter from '../routes/users.js';

const userId = new ObjectId();
const postIds = [new ObjectId(), new ObjectId()];

// Records every delete as { name, method, filter }, in call order
function setup() {
  const calls = [];
  const passwordHash = bcrypt.hashSync('right-password', 4);
  const posts = postIds.map((_id) => ({ _id }));
  const db = {
    collection(name) {
      return {
        findOne: async () => ({ _id: userId, passwordHash }),
        find: () => ({ project: () => ({ toArray: async () => posts }) }),
        deleteOne: async (filter) => calls.push({ name, method: 'deleteOne', filter }),
        deleteMany: async (filter) => calls.push({ name, method: 'deleteMany', filter }),
      };
    },
  };
  const layer = usersRouter(db).stack.find(
    (item) => item.route?.path === '/me' && item.route.methods.delete,
  );
  return { calls, handler: layer.route.stack.at(-1).handle };
}

async function deleteAccount(handler, body) {
  const req = { user: { userId: userId.toString() }, body };
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; },
    end() {},
  };
  await handler(req, res, (error) => { throw error; });
  return res;
}

test('correct password deletes all of the student data, then the user', async () => {
  const { calls, handler } = setup();
  const res = await deleteAccount(handler, { password: 'right-password' });
  assert.equal(res.code, 204);
  const id = userId.toString();
  assert.deepEqual(calls, [
    { name: 'roomUpdateLikes', method: 'deleteMany', filter: { postId: { $in: postIds } } },
    { name: 'roomUpdateReports', method: 'deleteMany', filter: { postId: { $in: postIds } } },
    { name: 'roomUpdateLikes', method: 'deleteMany', filter: { userId: id } },
    { name: 'roomUpdateReports', method: 'deleteMany', filter: { userId: id } },
    { name: 'roomUpdates', method: 'deleteMany', filter: { authorId: id } },
    { name: 'plannedSessions', method: 'deleteMany', filter: { userId: id } },
    { name: 'checkins', method: 'deleteOne', filter: { _id: id } },
    { name: 'users', method: 'deleteOne', filter: { _id: userId } },
  ]);
});

test('wrong password returns 401 and deletes nothing', async () => {
  const { calls, handler } = setup();
  const res = await deleteAccount(handler, { password: 'wrong-password' });
  assert.equal(res.code, 401);
  assert.equal(calls.length, 0);
});

test('missing password returns 400 and deletes nothing', async () => {
  const { calls, handler } = setup();
  const res = await deleteAccount(handler, {});
  assert.equal(res.code, 400);
  assert.equal(calls.length, 0);
});
