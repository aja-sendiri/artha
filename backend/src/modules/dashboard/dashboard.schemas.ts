import { z } from 'zod';
import { nullableTimestampSchema, timestampSchema } from '../../lib/db-helpers.js';

export const approvalActionTypeSchema = z.enum([
  'record_purchase',
  'record_sale',
  'stock_adjustment',
  'purchase_order_draft',
  'invoice_draft',
  'followup_message',
]);

export const approvalStatusSchema = z.enum([
  'pending_review',
  'approved',
  'executing',
  'rejected',
  'executed',
  'failed',
]);

export const rawDraftEventSchema = z.object({
  status: approvalStatusSchema,
  action_type: approvalActionTypeSchema,
  created_at: timestampSchema,
  executed_at: nullableTimestampSchema.optional(),
});

export const rawFileEventSchema = z.object({
  source_type: z.string(),
  created_at: timestampSchema,
});

export const rawChatEventSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  created_at: timestampSchema,
});

export const rawPendingDraftSchema = z.object({
  id: z.string(),
  title: z.string(),
  action_type: approvalActionTypeSchema,
  status: approvalStatusSchema,
  total_amount: z.union([z.number(), z.string()]).nullable(),
  duplicate_warning: z.string().nullable(),
  confidence_score: z.union([z.number(), z.string()]).nullable().optional(),
  created_at: timestampSchema,
});

export const rawActivitySchema = z.object({
  id: z.string(),
  entity_type: z.string(),
  entity_id: z.string().nullable(),
  event: z.string(),
  created_at: timestampSchema,
});
