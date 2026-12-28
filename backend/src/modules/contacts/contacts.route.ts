import { Hono } from 'hono';
import { requireAuth } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  handleCreateContact,
  handleListContacts,
  handleUpdateContact,
} from './contacts.controller.js';

export const contactsRoute = new Hono<{ Variables: WorkspaceVariables }>();

contactsRoute.use('*', requireAuth, requireWorkspace);

contactsRoute.get('/', handleListContacts);
contactsRoute.post('/', handleCreateContact);
contactsRoute.put('/:id', handleUpdateContact);
