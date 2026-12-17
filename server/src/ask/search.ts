import type { Db } from '../db/db.ts';
import { ANSWER_CHARS, ANSWER_PAGES, PAGE_CHARS } from './prompts.ts';

/**
 * Finding the pages for an answer (SPEC, Architecture: Postgres full-text search plus topic
 * labels). Only pages of the files ticked for the question are ever considered (A1, rule 3).
 */

export interface FoundPage {
  id: string;
  material_id: string;
  file: string;
  page_number: number;
  text: string;
}

export interface SearchScope {
  userId: string;
  courseId: string;
  /** The ticked files, already checked to belong to the user and the course. */
  materialIds: string[];
}

/** All text of the ticked files, in characters. */
export async function scopeSize(db: Db, scope: SearchScope): Promise<number> {
  const r = await db.query<{ chars: number }>(
    `select coalesce(sum(least(length(text), $4)), 0)::int as chars from pages
      where user_id = $1 and course_id = $2 and material_id = any($3::uuid[]) and deleted_at is null`,
    [scope.userId, scope.courseId, scope.materialIds, PAGE_CHARS],
  );
  return r.rows[0]!.chars;
}

/** Every page of the ticked files, for files small enough to be given whole. */
export async function allPages(db: Db, scope: SearchScope): Promise<FoundPage[]> {
  const r = await db.query<FoundPage>(
    `select p.id, p.material_id, m.name as file, p.page_number, p.text
       from pages p join materials m on m.id = p.material_id
      where p.user_id = $1 and p.course_id = $2 and p.material_id = any($3::uuid[]) and p.deleted_at is null
        and m.deleted_at is null and length(trim(p.text)) > 0
      order by m.name, p.page_number`,
    [scope.userId, scope.courseId, scope.materialIds],
  );
  return r.rows.map(cut);
}

/** Search terms as one websearch query: any of the terms, each as a phrase. */
export function searchQuery(terms: string[]): string {
  return terms
    .map((t) => t.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 1)
    .slice(0, 20)
    .map((t) => `"${t}"`)
    .join(' or ');
}

/**
 * The best pages for the search terms and topics, at most ANSWER_PAGES and ANSWER_CHARS together,
 * in file and page order. A page the question is about comes first.
 */
export async function findPages(
  db: Db,
  scope: SearchScope,
  search: { terms: string[]; topicIds: string[]; pageId: string | null },
): Promise<FoundPage[]> {
  const query = searchQuery(search.terms);
  const r = await db.query<FoundPage & { rank: number }>(
    `with q as (select websearch_to_tsquery('english', $4) as en, websearch_to_tsquery('german', $4) as de)
     select p.id, p.material_id, m.name as file, p.page_number, p.text,
            greatest(ts_rank_cd(p.search_en, q.en), ts_rank_cd(p.search_de, q.de))
              + case when p.topic_ids && $5::uuid[] then 0.05 else 0 end
              + case when p.id = $6 then 1000 else 0 end as rank
       from pages p join materials m on m.id = p.material_id, q
      where p.user_id = $1 and p.course_id = $2 and p.material_id = any($3::uuid[]) and p.deleted_at is null
        and m.deleted_at is null and length(trim(p.text)) > 0
        and (p.search_en @@ q.en or p.search_de @@ q.de or p.topic_ids && $5::uuid[] or p.id = $6)
      order by rank desc, m.name, p.page_number
      limit 100`,
    [scope.userId, scope.courseId, scope.materialIds, query, search.topicIds, search.pageId],
  );
  const chosen: FoundPage[] = [];
  let chars = 0;
  for (const row of r.rows) {
    const page = cut(row);
    if (chosen.length >= ANSWER_PAGES) break;
    if (chosen.length > 0 && chars + page.text.length > ANSWER_CHARS) continue;
    chosen.push(page);
    chars += page.text.length;
  }
  return chosen.sort((a, b) => a.file.localeCompare(b.file) || a.page_number - b.page_number);
}

function cut(row: FoundPage): FoundPage {
  return {
    id: row.id,
    material_id: row.material_id,
    file: row.file,
    page_number: row.page_number,
    text: row.text.length > PAGE_CHARS ? row.text.slice(0, PAGE_CHARS) : row.text,
  };
}
