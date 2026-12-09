import type { Internship, SourceRunResult } from '../types/internship.ts';

export interface DbPreferencesResponse {
  hideExpired: boolean;
  pinNewFirst: boolean;
  excludedCompanies: string[];
  recentNewIds: string[];
  enabledSourceIds: string[] | null;
}

export interface DbStateResponse {
  internships: Internship[];
  preferences: DbPreferencesResponse;
  lastParsedAt: string | null;
  lastRunResults: SourceRunResult[];
}

export interface UpsertApiResponse {
  item: Internship;
  internships: Internship[];
  addedCount: number;
  updatedCount: number;
  addedIds: string[];
  recentNewIds: string[];
}

export interface ExcludeApiResponse {
  excludedCompanies: string[];
  addedNames: string[];
  removedItems: Internship[];
  internships: Internship[];
  recentNewIds: string[];
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function fetchDbState(): Promise<DbStateResponse> {
  return requestJson<DbStateResponse>('/api/state', { method: 'GET' });
}

export function migrateLocalStorageToDb(payload: {
  internships: Internship[];
  preferences: {
    hideExpired: boolean;
    pinNewFirst: boolean;
    excludedCompanies: string[];
    recentNewIds: string[];
  };
}): Promise<{ migrated: boolean; importedCount: number; state: DbStateResponse }> {
  return requestJson('/api/migrate-local', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiCreateInternship(item: Internship): Promise<UpsertApiResponse> {
  return requestJson<UpsertApiResponse>('/api/internships', {
    method: 'POST',
    body: JSON.stringify({ item }),
  });
}

export function apiUpdateInternship(
  id: string,
  patch: Partial<Internship>
): Promise<{ item: Internship }> {
  return requestJson<{ item: Internship }>(`/api/internships/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function apiDeleteInternship(
  id: string
): Promise<{ deleted: boolean; id: string; recentNewIds: string[] }> {
  return requestJson(`/api/internships/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function apiRestoreInternships(
  items: Internship[]
): Promise<{ internships: Internship[]; recentNewIds: string[] }> {
  return requestJson('/api/internships/restore', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export function apiUpdatePreferences(
  patch: Partial<{
    hideExpired: boolean;
    pinNewFirst: boolean;
    enabledSourceIds: string[];
  }>
): Promise<{ preferences: DbPreferencesResponse }> {
  return requestJson('/api/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function apiClearNewMarkers(): Promise<{ recentNewIds: string[] }> {
  return requestJson('/api/new-markers', {
    method: 'DELETE',
  });
}

export function apiAddExcludedCompanies(rawInput: string): Promise<ExcludeApiResponse> {
  return requestJson<ExcludeApiResponse>('/api/excluded-companies', {
    method: 'POST',
    body: JSON.stringify({ rawInput }),
  });
}

export function apiRemoveExcludedCompany(
  name: string
): Promise<{ excludedCompanies: string[] }> {
  return requestJson(`/api/excluded-companies?name=${encodeURIComponent(name)}`, {
    method: 'DELETE',
  });
}

export function apiClearExcludedCompanies(): Promise<{ excludedCompanies: string[] }> {
  return requestJson('/api/excluded-companies?all=1', {
    method: 'DELETE',
  });
}
