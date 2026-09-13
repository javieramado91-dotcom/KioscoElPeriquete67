-- Make the newly exposed Kiosco tables visible to PostgREST immediately.
NOTIFY pgrst, 'reload schema';
