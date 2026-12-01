
import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CalculationsService } from './calculations.service';
import { CreateCalculationDto } from './dto/create-calculation.dto';
import { UpdateCalculationDto } from './dto/update-calculation.dto';
import { CompareCalculationDto } from './dto/compare-calculation.dto';

import {
  CurrentUser,
  JwtUser,
} from '../../commons/decorators/current-user.decorator';

import { JwtAuthGuard } from '../../commons/guards/jwt-auth.guard';

@ApiTags('Calculations')
@ApiBearerAuth() // phải khớp tên trong main.ts
@UseGuards(JwtAuthGuard)
@Controller('calculations')
export class CalculationsController {
  constructor(
    private readonly calcService: CalculationsService,
  ) {}

  // Tính toán xem trước, không lưu DB
  @Post('design/preview')
  @ApiOperation({
    summary: 'Tính toán xem trước, KHÔNG lưu phương án (không tạo lịch sử)',
  })
  @ApiBody({ type: CreateCalculationDto })
  async preview(@Body() dto: CreateCalculationDto) {
    return this.calcService.preview(dto);
  }

  // So sánh hai lần tính toán xem trước, không lưu DB
  @Post('compare')
  @ApiOperation({
    summary: 'So sánh hai lần tính toán xem trước, KHÔNG lưu DB',
  })
  @ApiBody({ type: CompareCalculationDto })
  async compare(@Body() dto: CompareCalculationDto) {
    return this.calcService.comparePreview(
      dto.previous,
      dto.current,
    );
  }

  // Tính toán và lưu phương án thiết kế
  @Post('design')
  @ApiOperation({
    summary: 'Tính toán và lưu phương án thiết kế buồng lắng bụi',
  })
  @ApiBody({
    type: CreateCalculationDto,
    examples: {
      vd1Design: {
        summary: 'Ví dụ 1 trong PDF (chế độ DESIGN, chỉ nhập dữ liệu bắt buộc)',
        description:
          'Chỉ cần Q, t, ρb, d_min và một kích thước. Không có Cb và phân bố hạt nên các kết quả về bụi, ống, quạt trả về null. Kỳ vọng: B×L ≈ 26,3 m², B ≈ 2,63 m, uMS = 0,18.',
        value: {
          name: 'Ví dụ 1 - buồng lắng bụi (DESIGN)',
          flowRateM3H: 5000,
          temperatureC: 200,
          dustDensityKgM3: 1000,
          dMinTargetUm: 50,
          chamberLengthM: 10,
        },
      },
      vd2Check: {
        summary: 'Ví dụ 2 trong PDF (chế độ CHECK)',
        description:
          'Cho sẵn H, L, B: tính d_min, hiệu suất và nồng độ bụi ra. Kết quả kỳ vọng: dLimitUm = 50, etaTotalPercent ≈ 72,05.',
        value: {
          name: 'Ví dụ 2 - buồng lắng bụi (CHECK)',
          flowRateM3H: 20000,
          temperatureC: 40,
          dustConcentrationGM3: 15,
          dustDensityKgM3: 3000,
          chamberHeightM: 2,
          chamberLengthM: 8,
          chamberWidthM: 4,
          localResistanceSum: 2.5,
          particleFractions: [
            { diameterFromMicron: 0, diameterMicron: 5, weightPercent: 10 },
            { diameterFromMicron: 5, diameterMicron: 10, weightPercent: 6.5 },
            { diameterFromMicron: 10, diameterMicron: 20, weightPercent: 9.5 },
            { diameterFromMicron: 20, diameterMicron: 30, weightPercent: 5 },
            { diameterFromMicron: 30, diameterMicron: 40, weightPercent: 7 },
            { diameterFromMicron: 40, diameterMicron: 50, weightPercent: 24 },
            { diameterFromMicron: 50, diameterMicron: 60, weightPercent: 21 },
            { diameterFromMicron: 60, diameterMicron: 70, weightPercent: 10 },
            { diameterFromMicron: 70, diameterMicron: 80, weightPercent: 7 },
          ],
        },
      },
    },
  })
  async runDesign(
    @Body() dto: CreateCalculationDto,
    @CurrentUser() user: JwtUser,
  ) {
    const userId = Number(user.id);

    return this.calcService.calculateAndSave(userId, dto);
  }

  @Patch('design/:id')
  @ApiOperation({
    summary:
      'Sửa phương án đã lưu: trường không gửi giữ nguyên, trường gửi null thì xóa, particleFractions gửi thì thay toàn bộ. Tính lại bằng công thức hiện tại và giữ nguyên ID',
  })
  @ApiBody({ type: UpdateCalculationDto })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCalculationDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.calcService.update(id, Number(user.id), dto);
  }

  // @Get('history')
  // @ApiOperation({
  //   summary: 'Lấy danh sách lịch sử tính toán của người dùng',
  // })
  // async getHistory(@CurrentUser() user: JwtUser) {
  //   const userId = Number(user.id);
  //
  //   return this.calcService.findAllByUser(userId);
  // }
  //
  // @Get('history/:id')
  // @ApiOperation({
  //   summary: 'Xem chi tiết một phương án tính toán theo ID',
  // })
  // async getDetail(
  //   @Param('id', ParseIntPipe) id: number,
  //   @CurrentUser() user: JwtUser,
  // ) {
  //   return this.calcService.findOne(id, Number(user.id));
  // }
  //
  // @Delete('history/:id')
  // @ApiOperation({
  //   summary: 'Xóa lịch sử tính toán theo ID',
  // })
  // async deleteHistory(
  //   @Param('id', ParseIntPipe) id: number,
  //   @CurrentUser() user: JwtUser,
  // ) {
  //   return this.calcService.remove(id, Number(user.id));
  // }
}
