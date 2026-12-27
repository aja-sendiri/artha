export type ContactType = 'supplier' | 'customer';

export interface ContactInputDto {
  readonly type: ContactType;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly notes: string | null;
}

export interface ContactRowDto extends ContactInputDto {
  readonly id: string;
}

export interface ContactsRepository {
  list(userId: string, workspaceId: string): Promise<ContactRowDto[]>;
  create(userId: string, workspaceId: string, input: ContactInputDto): Promise<ContactRowDto>;
  update(
    id: string,
    userId: string,
    workspaceId: string,
    input: ContactInputDto,
  ): Promise<ContactRowDto | null>;
}
