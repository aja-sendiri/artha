export interface ProfileRowDto {
  readonly id: string;
  readonly full_name: string | null;
  readonly business_name: string | null;
  readonly avatar_url: string | null;
  readonly notify_in_app: boolean;
  readonly notify_email: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface UpdateProfileDto {
  readonly full_name?: string | undefined;
  readonly business_name?: string | undefined;
  readonly notify_in_app?: boolean | undefined;
  readonly notify_email?: boolean | undefined;
}

export interface ProfileUpdatePayloadDto {
  readonly full_name?: string;
  readonly business_name?: string;
  readonly notify_in_app?: boolean;
  readonly notify_email?: boolean;
}

export interface ProfileResource {
  readonly id: string;
  readonly full_name: string | null;
  readonly business_name: string | null;
  readonly avatar_url: string | null;
  readonly notify_in_app: boolean;
  readonly notify_email: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface SessionResource {
  readonly id: string;
  readonly email: string | null;
  readonly role: string;
}

export interface AuthConfigResource {
  readonly no_login_mode: boolean;
}

export interface DemoSessionDto {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly expires_in: number;
  readonly expires_at: number | null;
}

export interface DemoSessionResource {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly expires_in: number;
  readonly expires_at: number | null;
}

export interface DemoAuthProvider {
  signInWithPassword(email: string, password: string): Promise<DemoSessionDto>;
}

export interface AuthAuditLogInputDto {
  readonly user_id: string;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly event: string;
  readonly metadata: Record<string, unknown>;
}

export interface AuthRepository {
  findProfileById(userId: string): Promise<ProfileRowDto | null>;
  updateProfileById(
    userId: string,
    updates: ProfileUpdatePayloadDto,
  ): Promise<ProfileRowDto | null>;
  recordAuditLog(entry: AuthAuditLogInputDto): Promise<void>;
  signOutUser(accessToken: string): Promise<void>;
}
