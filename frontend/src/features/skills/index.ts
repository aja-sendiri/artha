export { SkillsPage } from '@/features/skills/pages/skills.page';
export { SkillIcon, type SkillIconProps } from '@/features/skills/components/skill-icon';
export { SKILL_ICON_META } from '@/features/skills/components/skill-icon-meta';
export { listSkills, createSkill, updateSkill, deleteSkill } from '@/features/skills/api/skills-api';
export {
  DEFAULT_SKILL_ICON,
  MAX_SKILLS_PER_MESSAGE,
  SKILL_ICON_ALLOWLIST,
  buildDuplicateSkillSlug,
  isSkillResource,
  isSkillsListResource,
  skillIconSchema,
  skillResourceSchema,
  skillsListResourceSchema,
  slugifySkillName,
  type CreateSkillPayload,
  type SkillIconName,
  type SkillResource,
  type SkillsListResource,
  type UpdateSkillPayload,
} from '@/features/skills/types/schema';
