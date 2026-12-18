import { Module } from '@nestjs/common';
import { AgentsController } from './agents/agents.controller';
import { AgentsService } from './agents/agents.service';
import { AppController } from './app.controller';
import { AppConfig, loadConfig } from './config';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { DatabaseService } from './database/database.service';
import { EntriesController } from './entries/entries.controller';
import { EntriesRepository } from './entries/entries.repository';
import { EntriesService } from './entries/entries.service';
import { HolidaysController } from './holidays/holidays.controller';
import { HolidaysRepository } from './holidays/holidays.repository';
import { HolidaysService } from './holidays/holidays.service';
import { ChatwootClient } from './tickets/chatwoot.client';
import { TicketsController } from './tickets/tickets.controller';

@Module({
  controllers: [AppController, EntriesController, TicketsController, AgentsController, HolidaysController],
  providers: [
    { provide: AppConfig, useFactory: () => loadConfig() },
    {
      provide: ChatwootClient,
      useFactory: (config: AppConfig) => new ChatwootClient({ baseUrl: config.chatwootInternalUrl, token: config.chatwootApiToken }),
      inject: [AppConfig],
    },
    JwtAuthGuard,
    DatabaseService,
    EntriesRepository,
    EntriesService,
    AgentsService,
    HolidaysRepository,
    HolidaysService,
  ],
})
export class AppModule {}
