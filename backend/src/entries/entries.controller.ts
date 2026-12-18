import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentAgent, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Agent } from '../auth/verify-token';
import { EntriesService } from './entries.service';
import { parseEntryInput, parseEntryUpdate, parseRange } from './entry-input';
import { EntryDto } from './entry.types';

@Controller('api/entries')
@UseGuards(JwtAuthGuard)
export class EntriesController {
  constructor(private readonly entries: EntriesService) {}

  @Get()
  list(@CurrentAgent() agent: Agent, @Query('from') from: string, @Query('to') to: string): Promise<EntryDto[]> {
    const range = parseRange(from, to);
    return this.entries.list(agent, range.from, range.to);
  }

  @Post()
  create(@CurrentAgent() agent: Agent, @Body() body: unknown): Promise<EntryDto> {
    return this.entries.create(agent, parseEntryInput(body));
  }

  @Patch(':id')
  update(@CurrentAgent() agent: Agent, @Param('id') id: string, @Body() body: unknown): Promise<EntryDto> {
    return this.entries.update(agent, id, parseEntryUpdate(body));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentAgent() agent: Agent, @Param('id') id: string): Promise<void> {
    return this.entries.remove(agent, id);
  }
}
