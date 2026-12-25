import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hardDeleteMember } from '../src/app/api/admin/users/[userId]/hardDeleteMember';

type FakeMember = { id: string };

function fakeRepository(target: FakeMember | null, memberships: FakeMember[]) {
  const deleted: string[] = [];
  return {
    deleted,
    repo: {
      getByUid: async () => target,
      getAllByUid: async () => memberships,
      delete: async (memberId: string) => { deleted.push(memberId); },
    },
  };
}

async function rejectsAnotherSiteBeforeAnyDelete() {
  const { repo, deleted } = fakeRepository(null, []);
  let authDeletes = 0;
  const result = await hardDeleteMember({
    memberRepo: repo,
    siteId: 'admin-site',
    userId: 'other-site-user',
    deleteAuthUser: async () => { authDeletes += 1; },
  });

  assert.deepEqual(result, { kind: 'not_found' });
  assert.deepEqual(deleted, []);
  assert.equal(authDeletes, 0);
}

async function preservesLoginWithAnotherMembership() {
  const { repo, deleted } = fakeRepository({ id: 'member-in-admin-site' }, [{ id: 'member-in-admin-site' }, { id: 'member-in-other-site' }]);
  let authDeletes = 0;
  const result = await hardDeleteMember({
    memberRepo: repo,
    siteId: 'admin-site',
    userId: 'shared-user',
    deleteAuthUser: async () => { authDeletes += 1; },
  });

  assert.deepEqual(result, { kind: 'deleted', memberId: 'member-in-admin-site', firebaseAuth: false });
  assert.deepEqual(deleted, ['member-in-admin-site']);
  assert.equal(authDeletes, 0);
}

async function deletesLoginWithOnlyOneMembership() {
  const { repo, deleted } = fakeRepository({ id: 'only-member' }, [{ id: 'only-member' }]);
  const authDeleted: string[] = [];
  const result = await hardDeleteMember({
    memberRepo: repo,
    siteId: 'admin-site',
    userId: 'single-user',
    deleteAuthUser: async (uid) => { authDeleted.push(uid); },
  });

  assert.deepEqual(result, { kind: 'deleted', memberId: 'only-member', firebaseAuth: true });
  assert.deepEqual(deleted, ['only-member']);
  assert.deepEqual(authDeleted, ['single-user']);
}

function confirmsRemovedMemberInfoRouteHasNoCallers() {
  const route = path.resolve(__dirname, '../src/app/api/user/[id]/member-info/route.ts');
  assert.equal(fs.existsSync(route), false, 'obsolete member-info route must stay absent');

  const sourceRoot = path.resolve(__dirname, '../src');
  const stack = [sourceRoot];
  const callers: string[] = [];
  while (stack.length) {
    const dir = stack.pop()!;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (/\.(ts|tsx)$/.test(entry.name) && /['"`]\/api\/user\/[^'"`\s]*\/member-info\b/.test(fs.readFileSync(full, 'utf8'))) callers.push(full);
    }
  }
  assert.deepEqual(callers, [], `obsolete member-info route still named by: ${callers.join(', ')}`);
}

function confirmsUnauthenticatedSignupRouteStaysAbsent() {
  const route = path.resolve(__dirname, '../src/app/api/site/[siteId]/pending-members/request-signup/route.ts');
  assert.equal(fs.existsSync(route), false, 'unauthenticated sign-up route must stay absent');
}

async function run() {
  await rejectsAnotherSiteBeforeAnyDelete();
  await preservesLoginWithAnotherMembership();
  await deletesLoginWithOnlyOneMembership();
  confirmsRemovedMemberInfoRouteHasNoCallers();
  confirmsUnauthenticatedSignupRouteStaysAbsent();
  console.log('hardDelete.test: ok');
}

run();
