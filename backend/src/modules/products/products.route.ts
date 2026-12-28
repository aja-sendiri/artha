import { Hono } from 'hono';
import { requireAuth } from '../../middleware/auth.js';
import { requireWorkspace, type WorkspaceVariables } from '../../middleware/workspace.js';
import {
  handleCreateProduct,
  handleListProducts,
  handleUpdateProduct,
} from './products.controller.js';

export const productsRoute = new Hono<{ Variables: WorkspaceVariables }>();

productsRoute.use('*', requireAuth, requireWorkspace);

productsRoute.get('/', handleListProducts);
productsRoute.post('/', handleCreateProduct);
productsRoute.put('/:id', handleUpdateProduct);
