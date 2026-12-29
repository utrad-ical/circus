export const up = async db => {
  await db.collection('projects').updateMany(
    { revisionStatus: { $exists: false } },
    {
      $set: {
        allowedLabelTypes: null,
        revisionStatus: {
          enabled: false,
          options: ['draft', 'review', 'approved']
        }
      }
    }
  );
};
