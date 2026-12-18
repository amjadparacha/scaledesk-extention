import { Attendee } from '../entries/entry.types';

export interface HolidayInput {
  name: string;
  startDate: string; // YYYY-MM-DD, a calendar day (not a moment in time)
  endDate: string; // YYYY-MM-DD, inclusive
  agentIds: number[];
}

export interface Holiday {
  id: string;
  accountId: number;
  name: string;
  startDate: string;
  endDate: string;
  agents: Attendee[]; // the agents who are on holiday
  createdBy: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type HolidayDto = Omit<Holiday, 'accountId'>;

export const toHolidayDto = ({ accountId: _accountId, ...dto }: Holiday): HolidayDto => dto;
