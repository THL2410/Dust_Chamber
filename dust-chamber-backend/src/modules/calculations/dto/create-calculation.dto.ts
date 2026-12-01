import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsNumber, IsOptional, IsPositive, IsString, Max, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { CompareCalculationDto } from './compare-calculation.dto';
export class ParticleFractionDto {
  @ApiPropertyOptional({ example: 40, description: 'Cận dưới của dải hạt (μm). Bỏ trống thì lấy cận trên của dải liền trước (dải đầu tiên: 0)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  diameterFromMicron?: number;

  @ApiPropertyOptional({ example: 50, description: 'Cận trên của dải hạt (μm). Ví dụ dải 40–50 μm thì nhập 50. Bỏ trống khi openEnded = true' })
  @ValidateIf((o: ParticleFractionDto) => !o.openEnded)
  @Type(() => Number) @IsNumber() @IsPositive()
  diameterMicron?: number;

  @ApiPropertyOptional({ example: true, description: 'Dải không giới hạn trên, ví dụ "> 60 μm" (nhập diameterFromMicron = 60). Đường kính đại diện lấy bằng cận dưới.' })
  @IsOptional() @IsBoolean()
  openEnded?: boolean;

  @ApiProperty({ example: 24, description: 'Phần trăm khối lượng của dải (0–100)' })
  @Type(() => Number) @IsNumber() @Min(0) @Max(100)
  weightPercent!: number;
}

export class CreateCalculationDto {
  @ApiPropertyOptional({ example: 'Phương án buồng lắng bụi số 1' })
  @IsOptional() @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Phương án thử nghiệm', description: 'Ghi chú cho phương án' })
  @IsOptional() @IsString()
  note?: string;

  @ApiProperty({ example: 5000, description: 'Lưu lượng khí Q (m³/h)' })
  @Type(() => Number) @IsNumber() @IsPositive()
  flowRateM3H!: number;

  @ApiProperty({ example: 35, description: 'Nhiệt độ khí t (°C), -50 đến 1000' })
  @Type(() => Number) @IsNumber() @Min(-50) @Max(1000)
  temperatureC!: number;

  @ApiPropertyOptional({
    example: 12.5,
    description:
      'Nồng độ bụi vào Cb (g/m³). Bắt buộc ở chế độ CHECK; chế độ DESIGN có thể bỏ trống, khi đó các kết quả cần Cb (Gv, Gs, Qs, khối lượng bụi thu, ống, quạt) trả về null',
  })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  dustConcentrationGM3?: number;

  @ApiProperty({ example: 2000, description: 'Khối lượng riêng bụi ρb (kg/m³)' })
  @Type(() => Number) @IsNumber() @IsPositive()
  dustDensityKgM3!: number;

  @ApiPropertyOptional({ example: 40, description: 'd_min cần lắng (μm). Cần cho chế độ DESIGN. Nhỏ hơn 40 μm vẫn tính nhưng kèm cảnh báo buồng rất lớn' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  dMinTargetUm?: number;

  @ApiPropertyOptional({ example: 2, description: 'Chiều cao buồng H (m)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  chamberHeightM?: number;

  @ApiPropertyOptional({ example: 6, description: 'Chiều dài buồng L (m)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  chamberLengthM?: number;

  @ApiPropertyOptional({ example: 1, description: 'Chiều rộng buồng B (m)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  chamberWidthM?: number;

  @ApiPropertyOptional({ example: 0.18, description: 'Vận tốc khí trong buồng v (m/s). Chỉ dùng ở chế độ DESIGN; chế độ CHECK tự tính từ Q/(B·H)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  gasVelocityMS?: number;

  @ApiPropertyOptional({ example: 16, description: 'Số giờ làm việc/ngày (0-24)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(24)
  operatingHoursPerDay?: number;

  @ApiPropertyOptional({ example: 15, description: 'Vận tốc khí trong ống (m/s), thường 10–20' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  pipeVelocityMS?: number;

  @ApiPropertyOptional({ example: 1, description: 'Đường kính ống d0 (m). Bỏ trống thì tự tính (B26)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  pipeDiameterM?: number;

  @ApiPropertyOptional({ example: 32, description: 'Chiều dài ống ld (m)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  pipeLengthM?: number;

  @ApiPropertyOptional({ example: 4.05, description: 'Tổn thất ma sát đơn vị R (Pa/m)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  frictionRPaM?: number;

  @ApiPropertyOptional({ example: 1, description: 'Hệ số nhám β' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  roughnessBeta?: number;

  @ApiPropertyOptional({ example: 0, description: 'Tổng hệ số trở lực cục bộ Σξ' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  localResistanceSum?: number;

  @ApiPropertyOptional({ example: 245, description: 'Tổn thất áp suất buồng lắng (Pa)' })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  chamberPressureDropPa?: number;

  @ApiPropertyOptional({ example: 0.6, description: 'Hiệu suất quạt (0 < η ≤ 1)' })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive() @Max(1)
  fanEfficiency?: number;

  @ApiPropertyOptional({
    type: [ParticleFractionDto],
    description:
      'Phân bố cỡ hạt (tổng % nên bằng 100), dùng để tính hiệu suất tổng và nồng độ bụi ra; có thể bỏ trống ở chế độ DESIGN. Dải nằm hoàn toàn dưới 40 μm không tính trong buồng lắng; dải vắt qua mốc 40 μm bị từ chối, cần tách thành "a–40" và "40–b" (hoặc "> 40")',
    example: [{ diameterMicron: 20, weightPercent: 30 }, { diameterMicron: 60, weightPercent: 70 }],
  })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ParticleFractionDto)
  particleFractions?: ParticleFractionDto[];
}