import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { CreateCalculationDto } from './create-calculation.dto';

export class CompareCalculationDto {
  @ApiProperty({ type: CreateCalculationDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CreateCalculationDto)
  previous: CreateCalculationDto;

  @ApiProperty({ type: CreateCalculationDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CreateCalculationDto)
  current: CreateCalculationDto;
}