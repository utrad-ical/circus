export const up = async db => {
  await db
    .collection('groups')
    .updateMany({ writeProjects: { $exists: true } }, [
      {
        $set: {
          editProjects: { $setUnion: ['$writeProjects', '$moderateProjects'] },
          updatedAt: '$$NOW'
        }
      },
      { $unset: ['writeProjects', 'addSeriesProjects'] }
    ]);
};
