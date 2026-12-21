import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CursorPageQueryDto } from '../../common/pagination/pagination';
import { MissionQueryStatus } from '../dto/list-missions-query.dto';

export enum MissionSearchSort {
  RELEVANCE = 'relevance',
  NEWEST = 'newest',
  REWARD = 'reward',
}

export class SearchMissionsQueryDto extends CursorPageQueryDto {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() token?: string;
  @IsOptional() @IsNumberString() minReward?: string;
  @IsOptional() @IsNumberString() maxReward?: string;
  @IsOptional() @IsEnum(MissionQueryStatus) status?: MissionQueryStatus;
  @IsOptional() @IsString() network?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  requiresProof?: boolean;

  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) =>
      (Array.isArray(value) ? value : [value]) as string[],
  )
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional() @IsEnum(MissionSearchSort) sort?: MissionSearchSort;
}
