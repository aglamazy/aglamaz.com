type HardDeleteMemberRepository = {
  getByUid(siteId: string, uid: string): Promise<{ id: string } | null>;
  getAllByUid(uid: string): Promise<unknown[]>;
  delete(memberId: string): Promise<void>;
};

export type HardDeleteResult =
  | { kind: 'not_found' }
  | { kind: 'deleted'; memberId: string; firebaseAuth: boolean };

/**
 * Deletes exactly the membership in the administrator's site. The caller supplies
 * the Firebase-auth deletion because it is only permitted once no other site owns
 * a membership for the user; keeping that dependency explicit makes this boundary
 * testable without a database or Firebase Admin.
 */
export async function hardDeleteMember({
  memberRepo,
  siteId,
  userId,
  deleteAuthUser,
}: {
  memberRepo: HardDeleteMemberRepository;
  siteId: string;
  userId: string;
  deleteAuthUser: (uid: string) => Promise<void>;
}): Promise<HardDeleteResult> {
  const targetMember = await memberRepo.getByUid(siteId, userId);
  if (!targetMember) return { kind: 'not_found' };

  const memberships = await memberRepo.getAllByUid(userId);
  await memberRepo.delete(targetMember.id);

  if (memberships.length === 1) {
    await deleteAuthUser(userId);
  }

  return {
    kind: 'deleted',
    memberId: targetMember.id,
    firebaseAuth: memberships.length === 1,
  };
}
