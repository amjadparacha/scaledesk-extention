import { Holiday, HolidayInput } from '../types';
import { request } from './client';

export const listHolidays = (from: string, to: string) =>
  request<Holiday[]>('GET', `/api/holidays?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

export const createHoliday = (input: HolidayInput) => request<Holiday>('POST', '/api/holidays', input);

export const updateHoliday = (id: string, input: HolidayInput) =>
  request<Holiday>('PATCH', `/api/holidays/${encodeURIComponent(id)}`, input);

export const deleteHoliday = (id: string) => request<void>('DELETE', `/api/holidays/${encodeURIComponent(id)}`);
