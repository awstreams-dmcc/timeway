export const resolvePersonalDefaults = (
  stored: { name: string; bio: string },
  ownerId: number | null,
  userId: number,
  userName?: string
) => {
  const own = ownerId === userId;
  return { name: (own && stored.name) || userName || "", bio: (own && stored.bio) || "" };
};
