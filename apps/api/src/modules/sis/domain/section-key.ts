/** A section of the SIS: one `offeredcourse` row in EduMetrics. */
export interface SectionRef {
  key: string;
  courseCode: string;
  semester: string;
  year: number;
  sectionId: number;
}

/** Both sides build the key the same way (sis-integration §2). */
export function sectionKey(
  courseCode: string,
  semester: string,
  year: number,
  sectionId: number,
): string {
  return `${courseCode}|${semester}|${year}|${sectionId}`;
}

export function parseSectionKey(key: string): SectionRef | null {
  const parts = key.split('|');
  if (parts.length !== 4) return null;
  const [courseCode, semester, year, sectionId] = parts;
  if (
    !courseCode ||
    !semester ||
    !/^\d+$/.test(year) ||
    !/^\d+$/.test(sectionId)
  )
    return null;
  return {
    key,
    courseCode,
    semester,
    year: Number(year),
    sectionId: Number(sectionId),
  };
}

/** Code of the course a section becomes by default, e.g. `COMP4902-01`. */
export function courseCodeFor(section: {
  courseCode: string;
  sectionId: number;
}): string {
  return `${section.courseCode}-${String(section.sectionId).padStart(2, '0')}`;
}
