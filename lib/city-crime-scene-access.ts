// City Crime Scene access: the two accounts entitled to it (biscoe1972, the
// creator, and ladylovelace0627, Jessica's admin account for testing and
// repair). One list, used everywhere — the byte-locked story file keeps its
// own copy, this is the single source for the rest of the app.
export const CITY_CRIME_SCENE_ENTITLED_EMAILS = [
  "biscoe1972@gmail.com",
  "ladylovelace0627@gmail.com",
] as const;

export function canUseCityCrimeScene(email: string | null | undefined): boolean {
  if (!email) return false;
  return (CITY_CRIME_SCENE_ENTITLED_EMAILS as readonly string[]).includes(
    email.trim().toLowerCase()
  );
}
