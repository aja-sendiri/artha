import { z } from 'zod';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import { closeJobQueue } from '../../jobs/job-queue.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import { supabaseContactsRepository } from '../../modules/contacts/contacts.service.js';
import { defaultProductsRepository } from '../../modules/products/products.repository.js';
import { seedDemoInventory } from '../lib/demo-inventory.js';

const DEFAULT_FULL_NAME = 'Artha Test Owner';
const DEFAULT_BUSINESS_NAME = 'Artha Test Store';
const DEFAULT_WORKSPACE_SLUG = 'workspace-utama';

const seededWorkspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export interface SeedCredentials {
  readonly email: string;
  readonly password: string;
}

export function resolveSeedCredentials(source: NodeJS.ProcessEnv = process.env): SeedCredentials {
  const email = source.SEED_TEST_EMAIL?.trim().toLowerCase() ?? '';
  const password = source.SEED_TEST_PASSWORD?.trim() ?? '';
  if (email === '' || password === '') {
    throw new Error('Set SEED_TEST_EMAIL and SEED_TEST_PASSWORD in backend/.env before seeding.');
  }
  if (password.length < 6) {
    throw new Error('SEED_TEST_PASSWORD must be at least 6 characters.');
  }
  return { email, password };
}

export async function runSeed(): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { email, password } = resolveSeedCredentials();

  const { data: listData, error: listError } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listError !== null) {
    throw new Error(`Failed to list auth users: ${listError.message}`);
  }

  const existingUser = listData.users.find((user) => user.email?.toLowerCase() === email);
  let userId: string;
  let action: 'created' | 'updated';

  if (existingUser !== undefined) {
    const { data: updatedData, error: updateError } = await supabase.auth.admin.updateUserById(
      existingUser.id,
      {
        password,
        email_confirm: true,
        user_metadata: {
          full_name: DEFAULT_FULL_NAME,
          business_name: DEFAULT_BUSINESS_NAME,
        },
      },
    );
    if (updateError !== null || updatedData.user === null) {
      throw new Error(`Failed to update test user: ${updateError?.message ?? 'Unknown error'}`);
    }
    userId = updatedData.user.id;
    action = 'updated';
  } else {
    const { data: createdData, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: DEFAULT_FULL_NAME,
        business_name: DEFAULT_BUSINESS_NAME,
      },
    });
    if (createError !== null || createdData.user === null) {
      throw new Error(`Failed to create test user: ${createError?.message ?? 'Unknown error'}`);
    }
    userId = createdData.user.id;
    action = 'created';
  }

  const { error: profileError } = await supabase.from('profiles').upsert(
    {
      id: userId,
      full_name: DEFAULT_FULL_NAME,
      business_name: DEFAULT_BUSINESS_NAME,
    },
    { onConflict: 'id' },
  );
  if (profileError !== null) {
    throw new Error(`Failed to upsert test profile: ${profileError.message}`);
  }

  let defaultWorkspace = await supabase
    .from('workspaces')
    .select('id, name')
    .eq('owner_id', userId)
    .eq('is_default', true)
    .maybeSingle();

  if (defaultWorkspace.error !== null) {
    throw new Error(`Failed to read default workspace: ${defaultWorkspace.error.message}`);
  }

  if (defaultWorkspace.data === null) {
    const inserted = await supabase
      .from('workspaces')
      .insert({
        owner_id: userId,
        name: DEFAULT_BUSINESS_NAME,
        slug: DEFAULT_WORKSPACE_SLUG,
        is_default: true,
      })
      .select('id, name')
      .single();

    if (inserted.error !== null) {
      if (!isUniqueViolation(inserted.error)) {
        throw new Error(`Failed to create default workspace: ${inserted.error.message}`);
      }
      defaultWorkspace = await supabase
        .from('workspaces')
        .select('id, name')
        .eq('owner_id', userId)
        .eq('is_default', true)
        .maybeSingle();
      if (defaultWorkspace.error !== null || defaultWorkspace.data === null) {
        throw new Error('Failed to load default workspace after conflict.');
      }
    } else {
      defaultWorkspace = inserted;
    }
  }

  const parsedWorkspace = seededWorkspaceSchema.safeParse(defaultWorkspace.data);
  if (!parsedWorkspace.success) {
    throw new Error('Seeded workspace row failed validation.');
  }

  let added: Awaited<ReturnType<typeof seedDemoInventory>>;
  try {
    added = await seedDemoInventory(
      userId,
      parsedWorkspace.data.id,
      defaultProductsRepository,
      supabaseContactsRepository,
    );
  } finally {
    await closeJobQueue();
  }

  console.log(`Test user ${action}:`);
  console.log(`  ID:        ${userId}`);
  console.log(`  Email:     ${email}`);
  console.log(`  Workspace: ${parsedWorkspace.data.name} (${parsedWorkspace.data.id})`);
  console.log(`  Added:     ${added.products} products, ${added.contacts} contacts`);
}
