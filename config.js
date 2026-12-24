// Pega aquí los datos de tu proyecto (Supabase > Project Settings > API Keys)
// Usa SOLO la llave publishable (o anon). NUNCA la secret / service_role.
const SUPABASE_URL = 'https://gpgduglvsyzpeefackyn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_7DJlwgRrvihJGCZiYJ_JVg_HPicNUQL';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const urlImagen = ruta => db.storage.from('proyectos').getPublicUrl(ruta).data.publicUrl;
