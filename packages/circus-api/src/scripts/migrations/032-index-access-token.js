export const up = async db => {
  try {
    await db
      .collection('tokens')
      .createIndex({ accessToken: 1 }, { unique: true });
  } catch (error) {
    // MongoDB includes the duplicate token in its error message.
    if (error.code === 11000)
      throw new Error(
        'Cannot index tokens.accessToken because duplicate values exist.'
      );
    throw error;
  }
};
