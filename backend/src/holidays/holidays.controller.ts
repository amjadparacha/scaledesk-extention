import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentAgent, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Agent } from '../auth/verify-token';
import { parseDayRange, parseHolidayInput } from './holiday-input';
import { HolidayDto } from './holiday.types';
import { HolidaysService } from './holidays.service';

@Controller('api/holidays')
@UseGuards(JwtAuthGuard)
export class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  @Get()
  list(@CurrentAgent() agent: Agent, @Query('from') from: string, @Query('to') to: string): Promise<HolidayDto[]> {
    const range = parseDayRange(from, to);
    return this.holidays.list(agent, range.from, range.to);
  }

  @Post()
  create(@CurrentAgent() agent: Agent, @Body() body: unknown): Promise<HolidayDto> {
    return this.holidays.create(agent, parseHolidayInput(body));
  }

  @Patch(':id')
  update(@CurrentAgent() agent: Agent, @Param('id') id: string, @Body() body: unknown): Promise<HolidayDto> {
    return this.holidays.update(agent, id, parseHolidayInput(body));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentAgent() agent: Agent, @Param('id') id: string): Promise<void> {
    return this.holidays.remove(agent, id);
  }
}
