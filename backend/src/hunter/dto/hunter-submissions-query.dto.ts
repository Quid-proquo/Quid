import { IsIn, IsOptional } from 'class-validator';
import { CursorPageQueryDto } from '../../common/pagination/pagination';

const SUBMISSION_FILTERS = [
  'PENDING',
  'APPROVED',
  'PAID',
  'REJECTED',
  'DISPUTED',
] as const;

export type HunterSubmissionFilter = (typeof SUBMISSION_FILTERS)[number];

export class HunterSubmissionsQueryDto extends CursorPageQueryDto {
  @IsOptional()
  @IsIn(SUBMISSION_FILTERS)
  status?: HunterSubmissionFilter;
}
