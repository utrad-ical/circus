import { compareSync, hashSync } from 'bcryptjs';

// Keep the PHP bcrypt format used by CIRCUS and the hash-password command.
export const hashPassword = (password: string) =>
  hashSync(password, 10).replace('$2b$', '$2y$');

// The previous verifier treated legacy $2x$ hashes as $2a$.
export const verifyPassword = (password: string, hash: string) =>
  compareSync(password, hash.replace('$2x$', '$2a$'));
