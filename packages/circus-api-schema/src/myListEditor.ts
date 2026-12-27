import { z } from 'zod';
import { num } from './formats.ts';

export const myListEditor = z
  .discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('user').describe('Share with one user.'),
      userEmail: z.string().describe('Email address of the editor.')
    }),
    z.strictObject({
      type: z.literal('group').describe('Share with a group.'),
      groupId: num().describe('ID of the group allowed to edit the list.')
    })
  ])
  .describe('Represents an editor of my list.');
